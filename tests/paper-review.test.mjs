import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const source = readFileSync(new URL('../src/components/RunHistory.tsx', import.meta.url), 'utf8');
const emitted = ts.transpileModule(source, {compilerOptions: {
  module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
}}).outputText;
const scope = {exports: {}};
const require = createRequire(import.meta.url);
new Function('require', 'module', 'exports', emitted)(require, scope, scope.exports);
const {RunDetails} = scope.exports;
const run = (status, selected) => ({
  id: 'fixture', mode: 'replay', sourceLabel: 'Synthetic', capturedAt: '2026-01-05T17:00:00Z',
  assessment: {status, reason: 'Fixture reason', selected},
});
const render = (record) => renderToStaticMarkup(React.createElement(RunDetails, {run: record}));
const candidate = {side: 'UP',ask: 0.61,net_edge_per_contract_estimate: 0.05};

test('paper candidate shows historical ask and only a simulation action', () => {
  const html = render(run('PAPER_CANDIDATE',candidate));
  assert.match(html,/role="status"/);
  assert.match(html,/HISTORICAL REPLAY/);
  assert.match(html,/\$0\.6100/);
  assert.match(html,/not a current price/);
  assert.match(html,/Accept for paper simulation/);
  assert.match(html,/Pass/);
  assert.doesNotMatch(html,/Accept trade|Place order/);
});
test('skip and no-edge runs do not expose a candidate action or price', () => {
  for (const status of ['SKIP','NO_EDGE']) {
    const html=render(run(status,candidate));
    assert.match(html,status==='SKIP'?/Data check failed/:/No trade/);
    assert.match(html,/Fixture reason/);
    assert.doesNotMatch(html,/Accept for paper simulation|Snapshot ask per contract/);
  }
});
test('missing or invalid price is never invented', () => {
  const html=render(run('PAPER_CANDIDATE',{...candidate,ask: 1.4}));
  assert.match(html,/Unavailable/);
  assert.doesNotMatch(html,/\$1\.4000/);
});

test('shows distinct quoted prices, model estimates and after-cost break-even', () => {
  const up = {...candidate, robust_probability_estimate: 0.68,
    estimated_fee_per_contract_usd: 0.02, assumed_slippage_per_contract_usd: 0.01};
  const down = {...candidate, side: 'DOWN', ask: 0.42, robust_probability_estimate: 0.28};
  const record = run('PAPER_CANDIDATE', up);
  record.assessment.proposals = [up, down];
  record.assessment.remaining_seconds = 241;
  const html = render(record);
  assert.match(html,/Market ask: \$0\.4200/);
  assert.match(html,/Conservative model estimate: 68\.0%/);
  assert.match(html,/Conservative model estimate: 28\.0%/);
  assert.match(html,/Break-even win rate after modeled costs<\/dt><dd>64\.0%/);
  assert.match(html,/Modeled cost for 1 paper contract<\/dt><dd>\$0\.6400/);
  assert.match(html,/Time left at evaluation<\/dt><dd>4:01/);
  assert.match(html,/may not add up to 100%/);
  const skip = render({...record, assessment:{...record.assessment,status:'SKIP'}});
  assert.doesNotMatch(skip,/Accept for paper simulation|Conservative model estimate/);
});
