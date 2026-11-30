// Local filesystem + offline Python only. Never import this module into client code.
import {spawn} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {mkdir, readFile, readdir, rename, writeFile} from 'node:fs/promises';
import path from 'node:path';
import { AccessError, accessResponse, authorizeRequest } from './app-access.mjs';

const LIMIT = 512 * 1024;
export class ResearchError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export function requireLocalRequest(request, mutation = false) {
  authorizeRequest(request, { sameOrigin: mutation });
}

export async function readPayload(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new ResearchError('Send a JSON snapshot.', 415);
  const reader = request.body?.getReader();
  if (!reader) throw new ResearchError('Snapshot is required.');
  const chunks = []; let size = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > LIMIT) { await reader.cancel(); throw new ResearchError('Request exceeds 512 KB.', 413); }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'), (_key, value) => {
      if (typeof value === 'number' && !Number.isFinite(value)) {
        throw new ResearchError('Snapshot numbers must be finite.');
      }
      return value;
    });
  } catch (error) {
    if (error instanceof ResearchError) throw error;
    throw new ResearchError('Invalid or deeply nested JSON.');
  }
}

export function validatePayload(payload) {
  if (!payload || !['current', 'replay'].includes(payload.mode)) throw new ResearchError('Choose current or historical replay.');
  if (!payload.snapshot || typeof payload.snapshot !== 'object' || Array.isArray(payload.snapshot)) throw new ResearchError('Snapshot must be an object.');
  if (typeof payload.sourceLabel !== 'string' || !payload.sourceLabel.trim() || payload.sourceLabel.length > 120 || /[\x00-\x1f]/.test(payload.sourceLabel)) throw new ResearchError('Provide a source label of 1–120 characters.');
  if (Buffer.byteLength(JSON.stringify(payload)) > LIMIT) throw new ResearchError('Request exceeds 512 KB.', 413);
  return {mode: payload.mode, sourceLabel: payload.sourceLabel.trim(), snapshot: payload.snapshot};
}

export function evaluatePython(payload, options = {}) {
  const root = options.root || process.cwd();
  const dataset = payload.mode === 'dataset-replay';
  const settlement = payload.mode === 'paper-settlement';
  const states = ['SKIP', 'NO_EDGE', 'PAPER_CANDIDATE'];
  const python = options.python || process.env.POLYBOT_PYTHON || (process.platform === 'win32'
    ? path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python314', 'python.exe') : 'python3');
  return new Promise((resolve, reject) => {
    // The local launcher runs from the checkout, where the Python source already lives.
    const child = spawn(/*turbopackIgnore: true*/ python, ['-I', '-B', path.join(root, 'btc-us/polybot_us/control_center.py')], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      env: {PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, LANG: 'C.UTF-8'},
    });
    let output = '', bytes = 0;
    const timer = setTimeout(() => { child.kill(); reject(new ResearchError('Research timed out. Try a smaller snapshot.', 503)); }, 10000);
    child.on('error', () => { clearTimeout(timer); reject(new ResearchError('Python is unavailable. Set POLYBOT_PYTHON to your Python executable.', 503)); });
    child.stdout.on('data', chunk => {
      bytes += chunk.length;
      if (bytes > LIMIT) { child.kill(); reject(new ResearchError('Research response exceeded its limit.', 503)); }
      else output += chunk;
    });
    child.stderr.resume(); // Never return process paths or diagnostics to the browser.
    child.stdin.on('error', () => {});
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 2) {
        const message = dataset
          ? 'Use distinct snapshots with a market slug and a capture timestamp with a time zone.'
          : settlement ? 'Invalid paper settlement inputs.' : 'Invalid snapshot or replay timestamp.';
        reject(new ResearchError(message));
        return;
      }
      if (code !== 0) { reject(new ResearchError('The local research engine could not finish the assessment.', 503)); return; }
      try {
        const result = JSON.parse(output);
        if (dataset) {
          if (result.ordersEnabled !== false || result.rows?.length !== payload.snapshots.length ||
              !result.rows.every(row => states.includes(row.status))) throw Error();
        } else if (settlement) {
          if (result.stakeLimitExceeded === true) {
            reject(new ResearchError('Entry cost including fees and slippage exceeds this candidate’s paper stake limit.'));
            return;
          }
          if (!['UP', 'DOWN'].includes(result.outcome) || typeof result.wins !== 'boolean' ||
              result.ordersEnabled !== false || result.verifiedOutcome !== false ||
              !['entryCostUsd', 'payoutUsd', 'pnlUsd', 'feeUsd', 'slippageUsd'].every(key => Number.isFinite(result[key]))) throw Error();
        } else if (!states.includes(result.assessment?.status) || result.assessment.real_orders_enabled !== false) throw Error();
        resolve(result);
      } catch { reject(new ResearchError('Research returned an invalid response.', 503)); }
    });
    child.stdin.end(JSON.stringify({
      mode: payload.mode,
      snapshots: dataset ? payload.snapshots : undefined,
      terms: settlement ? payload.terms : undefined,
      snapshot: dataset || settlement ? undefined : payload.snapshot,
    }));
  });
}

export async function replaySnapshots(input, options = {}) {
  const snapshots = input?.snapshots;
  if (!Array.isArray(snapshots) || snapshots.length < 1 || snapshots.length > 40 ||
      snapshots.some(snapshot => !snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot))) {
    throw new ResearchError('Provide an array of 1 to 40 BTC snapshots.');
  }
  const payload = { mode: 'dataset-replay', snapshots };
  if (Buffer.byteLength(JSON.stringify(payload)) > LIMIT) throw new ResearchError('Dataset exceeds 512 KB.', 413);
  const result = await evaluatePython(payload, options);
  return {
    schemaVersion: 1,
    sourceVerified: false,
    inputHash: createHash('sha256').update(JSON.stringify(snapshots)).digest('hex'),
    ...result,
  };
}

function directory(root) { return path.join(root, '.local', 'research-runs'); }

async function savedRunFiles(root) {
  try {
    const files = await readdir(directory(root));
    return files.filter(name => /^\d{4}-.*[a-f0-9-]{36}\.json$/.test(name));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

export async function findRun(runId, root = process.cwd()) {
  const files = await savedRunFiles(root);
  const filename = files.find(name => name.endsWith('-' + runId + '.json'));
  if (!filename) return null;
  const { run } = JSON.parse(await readFile(path.join(directory(root), filename), 'utf8'));
  return run?.id === runId ? run : null;
}
export async function createRun(input, options = {}) {
  const payload = validatePayload(input);
  const result = await evaluatePython(payload, options);
  const run = {
    schemaVersion: 1, id: randomUUID(), module: 'btc-analysis', createdAt: new Date().toISOString(),
    mode: payload.mode, sourceLabel: payload.sourceLabel, sourceVerified: false,
    capturedAt: typeof payload.snapshot.capturedAt === 'string' ? payload.snapshot.capturedAt : null,
    inputHash: createHash('sha256').update(JSON.stringify(payload.snapshot)).digest('hex'),
    ...result, ordersEnabled: false,
  };
  const dir = directory(options.root || process.cwd());
  await mkdir(dir, {recursive: true});
  const filename = `${run.createdAt.replaceAll(':', '-')}-${run.id}`;
  await writeFile(path.join(dir, `${filename}.pending`), JSON.stringify({run, snapshot: payload.snapshot}, null, 2), {flag: 'wx', mode: 0o600});
  await rename(path.join(dir, `${filename}.pending`), path.join(dir, `${filename}.json`));
  return run;
}

export async function listRuns(root = process.cwd()) {
  const latest = (await savedRunFiles(root)).sort().reverse().slice(0, 50);
  return Promise.all(latest.map(async name => JSON.parse(await readFile(path.join(directory(root), name), 'utf8')).run));
}

let activeRuns = 0;
export async function handleResearch(request, run) {
  try {
    requireLocalRequest(request, true);
    if (activeRuns >= 2) throw new ResearchError('Two assessments are already running. Try again shortly.', 429);
    activeRuns++;
    try { return Response.json(await run(await readPayload(request)), {headers: {'Cache-Control': 'private, no-store'}}); }
    finally { activeRuns--; }
  } catch (error) { return errorResponse(error); }
}
export const handleAssessment = request => handleResearch(request, createRun);
export const handleReplay = request => handleResearch(request, replaySnapshots);
export function errorResponse(error) {
  if (error instanceof AccessError) return accessResponse(error);
  return Response.json({error: error instanceof ResearchError ? error.message : 'Local research storage is unavailable.'},
    {status: error instanceof ResearchError ? error.status : 503, headers: {'Cache-Control': 'no-store'}});
}
