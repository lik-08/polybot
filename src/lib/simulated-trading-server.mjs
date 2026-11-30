// Server-side files and the offline Python engine. Keep this out of client bundles.
import { randomUUID } from 'node:crypto';
import { link, mkdir, open, readFile, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { evaluatePython, findRun, ResearchError } from './research-server.mjs';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const requestFields = new Set(['requestId', 'source', 'runId', 'contracts', 'openingBrtiAverage', 'closingBrtiAverage']);

function normalizeSimulationRequest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(field => !requestFields.has(field))) {
    throw new ResearchError('Provide only the simulation source, request ID, contract quantity and BRTI averages.');
  }
  const { requestId, source, runId, contracts, openingBrtiAverage, closingBrtiAverage } = input;
  if (typeof requestId !== 'string' || !uuid.test(requestId)) {
    throw new ResearchError('A valid simulation request ID is required.');
  }
  if (source !== 'example' && source !== 'saved-run') {
    throw new ResearchError('Choose the synthetic example or a saved BTC candidate.');
  }
  if ((source === 'example' && runId !== undefined) ||
      (source === 'saved-run' && (typeof runId !== 'string' || !uuid.test(runId)))) {
    throw new ResearchError('Choose a valid saved BTC candidate for this source.');
  }
  if (!Number.isSafeInteger(contracts) || contracts < 1) {
    throw new ResearchError('Enter a positive whole number of contracts.');
  }
  if (![openingBrtiAverage, closingBrtiAverage].every(value => Number.isFinite(value) && value > 0)) {
    throw new ResearchError('Enter positive, finite opening and closing BRTI averages.');
  }
  return {
    id: requestId.toLowerCase(),
    source,
    runId: source === 'saved-run' ? runId.toLowerCase() : null,
    contracts,
    openingBrtiAverage,
    closingBrtiAverage,
  };
}

function directory(root) {
  return path.join(root, '.local', 'simulated-trading-runs');
}

async function existingSimulation(filename, request) {
  let record;
  try {
    record = JSON.parse(await readFile(filename, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (!Object.entries(request).every(([key, value]) => record[key] === value)) {
    throw new ResearchError('This simulation request ID was already used for different inputs.', 409);
  }
  return record;
}

async function sourceAssessment(request, options, root) {
  if (request.source === 'example') {
    const { exampleSnapshot } = options;
    if (!exampleSnapshot) throw new ResearchError('The synthetic example is unavailable.', 503);
    const { assessment } = await evaluatePython({ mode: 'replay', snapshot: exampleSnapshot }, options);
    return { assessment, sourceLabel: 'Built-in synthetic example', capturedAt: exampleSnapshot.capturedAt };
  }
  const saved = await findRun(request.runId, root);
  if (!saved) throw new ResearchError('The saved BTC assessment could not be found.', 404);
  return saved;
}

export async function createSimulation(input, options = {}) {
  const request = normalizeSimulationRequest(input);
  const root = options.root || process.cwd();
  const dir = directory(root);
  const filename = path.join(dir, request.id + '.json');
  const existing = await existingSimulation(filename, request);
  if (existing) return existing;

  const { assessment, sourceLabel, capturedAt } = await sourceAssessment(request, options, root);
  const selected = assessment?.selected;
  if (assessment?.status !== 'PAPER_CANDIDATE' || assessment.real_orders_enabled !== false || !selected ||
      typeof assessment.market !== 'string' || typeof sourceLabel !== 'string') {
    throw new ResearchError('The settlement requires a saved paper candidate.', 409);
  }
  const { side, ask, assumed_slippage_per_contract_usd: slippage } = selected;
  const feeCoefficient = assessment.fee_coefficient_from_market;
  const result = await evaluatePython({
    mode: 'paper-settlement',
    terms: {
      side,
      entry_ask: ask,
      fee_coefficient: feeCoefficient,
      opening_brti_average: request.openingBrtiAverage,
      closing_brti_average: request.closingBrtiAverage,
      contracts: request.contracts,
      slippage_per_contract: slippage,
      max_paper_stake_usd: assessment.max_paper_stake_usd,
    },
  }, options);
  const simulation = {
    ...request,
    createdAt: new Date().toISOString(),
    sourceLabel,
    market: assessment.market,
    capturedAt: typeof capturedAt === 'string' ? capturedAt : null,
    side,
    entryAsk: ask,
    feeCoefficient,
    ...result,
  };

  await mkdir(dir, { recursive: true });
  const pending = path.join(dir, randomUUID() + '.pending');
  const staged = await open(pending, 'wx', 0o600);
  try {
    try { await staged.writeFile(JSON.stringify(simulation) + '\n'); }
    finally { await staged.close(); }
    // A hard link publishes the completed file atomically and never replaces an earlier result.
    try { await link(pending, filename); }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const winner = await existingSimulation(filename, request);
      if (!winner) throw error;
      return winner;
    }
    return simulation;
  } finally {
    await unlink(pending).catch(() => {}); // This request's temporary file only.
  }
}

export async function listSimulations(root = process.cwd()) {
  const dir = directory(root);
  let files;
  try { files = await readdir(dir); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const simulations = [];
  for (const filename of files) {
    if (filename.endsWith('.json') && uuid.test(filename.slice(0, -5))) {
      simulations.push(JSON.parse(await readFile(path.join(dir, filename), 'utf8')));
    }
  }
  return simulations.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)).slice(0, 50);
}
