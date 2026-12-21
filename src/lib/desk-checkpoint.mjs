import path from 'node:path';
import fs from 'node:fs';
import {execFile} from 'node:child_process';
import {AccessError, accessResponse, authorizeRequest} from './app-access.mjs';

const stamp = () => new Date().toISOString();
const unknown = (checkedAt, reason) => ({
  schemaVersion: 1, mode: 'paper-only', readOnly: true, ordersEnabled: false,
  checkedAt, processState: 'unknown', available: false, recordedState: null,
  recordedAt: null, revision: null, captures: null, observations: null,
  paperAccount: 'unknown', reason
});
const count = x => Number.isSafeInteger(x) && x >= 0;
// Only zoned ISO timestamps. Date.parse alone can accept extra text and roll invalid days forward.
function time(x) {
  if (typeof x !== 'string' || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(x)) return false;
  if (!Number.isFinite(Date.parse(x))) return false;
  const date = x.slice(0,10);
  return new Date(date).toISOString().slice(0,10) === date;
}
export function parseDeskCheckpoint(raw, checkedAt = stamp()) {
  const fail = reason => unknown(checkedAt, reason);
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 16384) return fail('Invalid checkpoint response.');
  let d; try { d = JSON.parse(raw); } catch { return fail('Invalid checkpoint response.'); }
  if (!d || d.schemaVersion !== 1 || d.mode !== 'paper-only' || d.readOnly !== true ||
      d.ordersEnabled !== false || d.processState !== 'unknown' || typeof d.available !== 'boolean' ||
      !time(d.checkedAt) || !time(checkedAt) || Math.abs(Date.parse(d.checkedAt) - Date.parse(checkedAt)) > 60000)
    return fail('Checkpoint safety or time contract not satisfied.');
  if (!d.available) return fail('No saved checkpoint is available.');
  if (!['stopped','running','paused','halted'].includes(d.recordedState) ||
      !time(d.recordedAt) || Date.parse(d.recordedAt) > Date.parse(d.checkedAt) + 5000 ||
      !count(d.revision) || !count(d.captures) || !count(d.observations) ||
      !['present','not_initialized'].includes(d.paperAccount))
    return fail('Checkpoint fields invalid.');
  // Explicit projection: never forward paths, free-form messages, prices, IDs or account data.
  return {...unknown(checkedAt, null), available:true, recordedState:d.recordedState,
    recordedAt:d.recordedAt, revision:d.revision, captures:d.captures,
    observations:d.observations, paperAccount:d.paperAccount};
}
function runBridge(executable, root, env) {
  return new Promise((resolve,reject)=>execFile(executable,
    ['-E','-s','-B','-m','polybot_us.desk_readonly'],
    {cwd:root, env, shell:false, windowsHide:true, timeout:5000, maxBuffer:16384, encoding:'utf8'},
    (error, stdout)=>error ? reject(error) : resolve(stdout)));
}
export async function readDeskCheckpoint({env=process.env, run=runBridge, exists=fs.existsSync, now=stamp}={}) {
  const checkedAt=now();
  // Require explicit local mode even though the rest of the app defaults to loopback.
  if (env.POLYBOT_ACCESS_MODE !== 'local' || env.RENDER || env.VERCEL || env.POLYBOT_PUBLIC_ORIGIN)
    return unknown(checkedAt,'The desktop reader is available only in a configured local session.');
  const root=env.POLYBOT_DESK_ROOT, executable=env.POLYBOT_DESK_PYTHON;
  if (typeof root!=='string' || typeof executable!=='string' || !path.isAbsolute(root) ||
      !path.isAbsolute(executable) || !/^python(?:3(?:\.\d+)?)?(?:\.exe)?$/i.test(path.basename(executable)) ||
      [root,executable].some(value => /^[\\/]{2}/.test(value)) ||
      !exists(executable) || !exists(path.join(root,'polybot_us','desk_readonly.py')))
    return unknown(checkedAt,'Read-only desk connection is not configured on this computer.');
  const child = {};
  for (const key of ['SystemRoot','WINDIR','TEMP','TMP']) if (env[key]) child[key] = env[key];
  try { return parseDeskCheckpoint(await run(executable,root,child),now()); }
  catch { return unknown(now(),'Read-only checkpoint failed or timed out.'); }
}

// One in-flight read per handler. Check access for every request, including concurrent ones.
export function createCheckpointHandler({env=process.env, read=readDeskCheckpoint}={}) {
  let pending;
  return async function handle(request) {
    const headers = {'Cache-Control':'private, no-store'};
    try {
      authorizeRequest(request, {sameOrigin:true, env});
      if (request.method !== 'POST' || new URL(request.url).search ||
          (request.body && !(await request.body.getReader().read()).done))
        return Response.json({error:'Use an empty checkpoint request.'}, {status:400, headers});
      pending ??= read({env}).finally(() => { pending=undefined; });
      return Response.json(await pending, {headers});
    } catch (error) {
      if (error instanceof AccessError) return accessResponse(error);
      return Response.json({error:'Checkpoint unavailable.'}, {status:503, headers});
    }
  };
}
