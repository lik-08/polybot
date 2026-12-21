import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateScenario, example, usd } from '../src/lib/scenario-inputs.mjs';

const run = (changes = {}, confirmed = false) => calculateScenario({ ...example, ...changes }, confirmed);

test('blank values are unknown, explicit zero is accepted', () => {
  for (const field of Object.keys(example)) {
    const { errors, result } = run({ [field]: ' ' });
    assert.equal(result, null);
    assert.match(errors[field], /Unknown/);
    assert.ok(run({ [field]: '0' }).result);
  }
  assert.equal(calculateScenario({}).result, null);
});

test('invalid amounts and unsafe sums cannot produce a rounded or stale result', () => {
  for (const cash of ['-1', '1.005', '1e2', '1,000', '0xff', '90071992547409.92']) {
    assert.ok(run({ cash }).errors.cash);
  }
  for (const months of ['-1', '0.5', '1e2', '9007199254740992']) assert.ok(run({ months }).errors.months);
  assert.ok(run({ cash: '90071992547409.91' }).errors.range);
  assert.equal(usd(Number.MAX_SAFE_INTEGER), '$90,071,992,547,409.91');
  assert.equal(usd(-1), '−$0.01');
});

test('the fictional example reconciles and an expense shock reduces investments', () => {
  const base = run().result;
  assert.equal(base.total, 1250000);
  assert.equal(base.bufferAccumulated, 100000);
  const shock = run({ expenses: '1000' }).result;
  assert.deepEqual([shock.reserve, shock.save, shock.invest], [20000, 100000, 30000]);
  assert.equal(shock.total + shock.bufferAccumulated, 500000 + 5 * (250000 - 100000));
});

test('exact cents reconcile across months, one-time events and reserve', () => {
  const plan = run({ income: '2500.29', expenses: '800.03', buffer: '200.01', car: '100.07', receivedRefund: '.05' }, true).result;
  assert.equal(plan.extra, 25);
  assert.equal(plan.bufferAccumulated, 100005);
  assert.equal(plan.cash + plan.portfolio, plan.total);
  assert.equal(plan.total + plan.bufferAccumulated, 500000 + 5 * 170026 - 10007 + 5);
  assert.equal(usd(plan.total), '$12,401.23');
});

test('unconfirmed refunds are blocked, and a car can be short upfront even with positive ending cash', () => {
  const events = { car: '4000', receivedRefund: '1200' };
  assert.ok(run(events).errors.confirmation);
  assert.equal(run(events).result, null);
  const plan = run(events, true).result;
  assert.equal(plan.cash, 520000);
  assert.equal(plan.upfrontLiquidityWarning, true);
  assert.equal(plan.liquidityWarning, false);
  assert.equal(run({ car: '3000' }).result.upfrontLiquidityWarning, false);
});

test('a monthly deficit stops allocations before cash is exhausted', () => {
  const plan = run({ income: '600' }).result;
  assert.deepEqual([plan.deficit, plan.cash, plan.invest, plan.bufferAccumulated], [20000, 200000, 0, 0]);
  assert.equal(plan.liquidityWarning, false);
  assert.equal(run({ income: '600', months: '16' }).result.liquidityWarning, true);
});

test('zero months applies only one-time events, with no accrued reserve', () => {
  const plan = run({ months: '0', car: '500', receivedRefund: '200' }, true).result;
  assert.deepEqual([plan.months, plan.total, plan.portfolio, plan.bufferAccumulated], [0, 470000, 200000, 0]);
});
