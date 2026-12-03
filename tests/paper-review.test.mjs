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
  assert.match(html,/Simulate settlement/);
  assert.doesNotMatch(html,/Accept trade|Place order/);
});
test('skip and no-edge runs do not expose a candidate action or price', () => {
  for (const status of ['SKIP','NO_EDGE']) {
    const html=render(run(status,candidate));
    assert.match(html,status==='SKIP'?/Data check failed/:/No trade/);
    assert.match(html,/Fixture reason/);
    assert.doesNotMatch(html,/Simulate settlement|Snapshot ask per contract/);
  }
});
test('missing or invalid price is never invented', () => {
  const html=render(run('PAPER_CANDIDATE',{...candidate,ask: 1.4}));
  assert.match(html,/Unavailable/);
  assert.doesNotMatch(html,/\$1\.4000/);
});
