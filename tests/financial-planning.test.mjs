import test from 'node:test';
import assert from 'node:assert/strict';
import { projectPlan } from '../src/lib/financial-planning.mjs';
// Fictional fixtures, not personal account information.
const base = {cash:300000,portfolio:200000,income:250000,expenses:80000,cashTarget:100000,investTarget:50000,buffer:20000,months:5,car:0,receivedRefund:0};
const run = overrides => projectPlan({...base,...overrides});
test('baseline balances reconcile',()=>{const r=run({});assert.equal(r.cash,800000);assert.equal(r.portfolio,450000);assert.equal(r.total,1250000);assert.equal(r.bufferAccumulated,100000);});
test('higher expenses reduce investments first in this sample policy',()=>{const r=run({expenses:100000});assert.equal(r.save,100000);assert.equal(r.invest,30000);assert.equal(r.total,1150000);});
test('fewer income months',()=>assert.equal(run({months:4}).total,1100000));
test('car expense reduces goal cash',()=>assert.equal(run({car:300000}).cash,500000));
test('received refund increases cash only',()=>{const r=run({receivedRefund:100000});assert.equal(r.cash,900000);assert.equal(r.portfolio,450000);});
test('unused credit does not increase assets',()=>assert.deepEqual(run({earlyPayAvailable:50000}),run({})));
test('negative surplus stops contributions and reduces cash',()=>{const r=run({income:60000});assert.equal(r.deficit,20000);assert.equal(r.save,0);assert.equal(r.invest,0);assert.equal(r.cash,200000);});
test('zero months preserves starting assets',()=>assert.equal(run({months:0}).total,500000));
test('missing income rejected',()=>assert.throws(()=>run({income:null}),TypeError));
test('negative expenses rejected',()=>assert.throws(()=>run({expenses:-1}),TypeError));
test('cash shortfall flagged',()=>assert.equal(run({car:900000}).liquidityWarning,true));
test('surplus reconciles with reserve and allocations',()=>{const r=run({income:300000});assert.equal(r.reserve+r.save+r.invest+r.extra,r.surplus);});
