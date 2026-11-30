import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRun } from '../src/lib/research-server.mjs';
import { createSimulation, listSimulations } from '../src/lib/simulated-trading-server.mjs';

const exampleSnapshot = JSON.parse(await readFile(new URL('../src/lib/btc-demo.json', import.meta.url), 'utf8'));

async function testOptions() {
  // Keep synthetic records separate from the owner's research history.
  const root = await mkdtemp(path.join(os.tmpdir(), 'polybot-simulation-test-'));
  await mkdir(path.join(root, 'btc-us'), { recursive: true });
  await cp(new URL('../btc-us/polybot_us/', import.meta.url), path.join(root, 'btc-us', 'polybot_us'), { recursive: true });
  return { root, exampleSnapshot };
}

function exampleRequest(overrides = {}) {
  return {
    requestId: randomUUID(),
    source: 'example',
    contracts: 1,
    openingBrtiAverage: 75000,
    closingBrtiAverage: 75100,
    ...overrides,
  };
}

function saveAssessment(snapshot, options) {
  return createRun({ snapshot, mode: 'replay', sourceLabel: 'Synthetic settlement test' }, options);
}

test('offline engine settles wins, losses and ties with fees and slippage', async () => {
  const options = await testOptions();
  const scenarios = [
    { close: 75100, side: 'UP', wins: true, payout: 1, pnl: 0.3476 },
    { close: 74999, side: 'DOWN', wins: false, payout: 0, pnl: -0.6524 },
    { close: 75000, side: 'UP', wins: true, payout: 1, pnl: 0.3476 },
  ];
  for (const scenario of scenarios) {
    const simulation = await createSimulation(exampleRequest({ closingBrtiAverage: scenario.close }), options);
    assert.equal(simulation.side, 'UP');
    assert.equal(simulation.outcome, scenario.side);
    assert.equal(simulation.wins, scenario.wins);
    assert.equal(simulation.entryCostUsd, 0.6524);
    assert.equal(simulation.feeUsd, 0.0224);
    assert.equal(simulation.slippageUsd, 0.01);
    assert.equal(simulation.payoutUsd, scenario.payout);
    assert.equal(simulation.pnlUsd, scenario.pnl);
    assert.equal(simulation.verifiedOutcome, false);
    assert.equal(simulation.ordersEnabled, false);
  }
  assert.equal((await listSimulations(options.root)).length, 3);
});

test('all-in stake limit applies before display rounding', async () => {
  const options = await testOptions();
  const saved = await saveAssessment({
    ...exampleSnapshot,
    market: { ...exampleSnapshot.market, feeCoefficient: 0.000001 },
    quotes: { ...exampleSnapshot.quotes, upBuy: 0.615 },
  }, options);
  assert.equal(saved.assessment.status, 'PAPER_CANDIDATE');
  const request = exampleRequest({ source: 'saved-run', runId: saved.id, contracts: 7 });
  const allowed = await createSimulation(request, options);
  assert.equal(allowed.entryCostUsd, 4.375);
  // Eight contracts cost $5 before the fee and still display as $5 after rounding.
  await assert.rejects(
    createSimulation({ ...request, requestId: randomUUID(), contracts: 8 }, options),
    { status: 400, message: /paper stake limit/ },
  );
});

test('a caller cannot override candidate terms or settle a no-edge analysis', async () => {
  const options = await testOptions();
  await assert.rejects(createSimulation(exampleRequest({ entryAsk: 0.01 }), options), { status: 400 });
  const saved = await saveAssessment({
    ...exampleSnapshot,
    reference: { ...exampleSnapshot.reference, price: exampleSnapshot.market.priceToBeat },
  }, options);
  assert.equal(saved.assessment.status, 'NO_EDGE');
  await assert.rejects(
    createSimulation(exampleRequest({ source: 'saved-run', runId: saved.id }), options),
    { status: 409, message: /requires a saved paper candidate/ },
  );
  assert.deepEqual(await listSimulations(options.root), []);
});

test('concurrent identical retries keep one settlement and conflicting retries fail', async () => {
  const options = await testOptions();
  const saved = await saveAssessment(exampleSnapshot, options);
  const request = exampleRequest({ source: 'saved-run', runId: saved.id });
  const [first, second] = await Promise.all([
    createSimulation(request, options),
    createSimulation(request, options),
  ]);
  assert.deepEqual(second, first);
  assert.equal(first.id, request.requestId);
  assert.equal(first.runId, saved.id);
  assert.equal(first.entryAsk, saved.assessment.selected.ask);
  assert.equal(first.feeCoefficient, saved.assessment.fee_coefficient_from_market);
  await assert.rejects(
    createSimulation({ ...request, closingBrtiAverage: 74000 }, options),
    { status: 409, message: /already used for different inputs/ },
  );
  assert.deepEqual(await listSimulations(options.root), [first]);
});
