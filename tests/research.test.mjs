import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, cp, readFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRun, listRuns, requireLocalRequest, readPayload, evaluatePython, replaySnapshots, validatePayload} from '../src/lib/research-server.mjs';
const fixture=JSON.parse(await readFile(new URL('../src/lib/btc-demo.json',import.meta.url),'utf8'));
const payload={snapshot:fixture,mode:'replay',sourceLabel:'Synthetic test fixture'};

test('research boundary rejects remote hosts and cross-origin writes',()=>{
  const request=(host,origin)=>new Request(`http://${host}/api/research/btc`,{headers:{host,...(origin?{origin}:{})}});
  assert.doesNotThrow(()=>requireLocalRequest(request('127.0.0.1:3000','http://127.0.0.1:3000'),true));
  for(const req of [request('attacker.test','http://attacker.test'),request('localhost:3000','https://attacker.test'),request('localhost:3000')])assert.throws(()=>requireLocalRequest(req,true),{status:403});
});
test('request body enforces actual byte limit and rejects malformed JSON',async()=>{
  const request=body=>new Request('http://localhost/api/research/btc',{method:'POST',headers:{'Content-Type':'application/json'},body});
  assert.deepEqual(await readPayload(request(JSON.stringify(payload))),payload);
  await assert.rejects(readPayload(request('{broken')),/JSON/);
  await assert.rejects(readPayload(request('{"snapshot":{"price":1e999}}')),/finite/);
  await assert.rejects(readPayload(request(' '.repeat(512*1024+1))),/512 KB/);
  assert.throws(()=>validatePayload({...payload,mode:'live'}),/Choose/);
  assert.throws(()=>validatePayload({...payload,sourceLabel:'x\nsecret'}),/source label/);
});
test('actual Python bridge preserves research result and explicit historical clock',async()=>{
  const result=await evaluatePython(payload);
  assert.equal(result.assessment.status,'PAPER_CANDIDATE');
  assert.equal(result.assessment.real_orders_enabled,false);
  assert.equal(result.evaluatedAt,'2026-11-07T20:34:00+00:00');
  assert.equal(result.snapshotAgeSeconds,0);
  assert.match(result.engineVersion,/^[a-f0-9]{64}$/);
  assert.match(result.configVersion,/^[a-f0-9]{64}$/);
  const current=await evaluatePython({...payload,mode:'current'});
  assert.equal(current.assessment.status,'SKIP');
  assert.match(current.assessment.reason,/stale/);
  assert.ok(current.snapshotAgeSeconds>15);
  assert.equal(current.engineVersion,result.engineVersion);
  assert.equal(current.configVersion,result.configVersion);
});
test('malformed nested sections fail closed without changing the engine',async()=>{
  const result=await evaluatePython({...payload,snapshot:{...fixture,chart:null}});
  assert.equal(result.assessment.status,'SKIP');
  assert.equal(result.assessment.real_orders_enabled,false);
  await assert.rejects(evaluatePython({...payload,snapshot:{capturedAt:'no-date'}}),/Invalid snapshot/);
});
test('dataset replay sorts by the recorded clock and does not count duplicate observations',async()=>{
  const late={...fixture,capturedAt:'2026-11-07T20:35:00Z'};
  const result=await replaySnapshots({snapshots:[late,fixture]});
  assert.equal(result.ordersEnabled,false);
  assert.deepEqual(result.counts,{PAPER_CANDIDATE:1,NO_EDGE:0,SKIP:1});
  assert.deepEqual(result.rows.map(row=>row.capturedAt),[fixture.capturedAt,late.capturedAt]);
  assert.match(result.engineVersion,/^[a-f0-9]{64}$/);
  assert.match(result.inputHash,/^[a-f0-9]{64}$/);
  await assert.rejects(replaySnapshots({snapshots:[fixture,{...fixture,capturedAt:'2026-11-07T15:34:00-05:00'}]}),/distinct snapshots/);
  await assert.rejects(replaySnapshots({snapshots:[{...fixture,capturedAt:'2026-11-07T20:34:00'}]}),/time zone/);
});
test('subprocess launch failure gives an actionable error',async()=>{
  await assert.rejects(evaluatePython(payload,{python:path.join(os.tmpdir(),'polybot-missing-python')}),/Python is unavailable/);
});
test('runs persist input provenance and can be listed after creation',async()=>{
  // Retained isolated synthetic test artifacts; never touch user research history.
  const root=await mkdtemp(path.join(os.tmpdir(),'polybot-research-test-'));
  await mkdir(path.join(root,'btc-us'),{recursive:true});
  await cp(new URL('../btc-us/polybot_us',import.meta.url),path.join(root,'btc-us/polybot_us'),{recursive:true});
  assert.deepEqual(await listRuns(root),[]);
  const run=await createRun(payload,{root});
  const runs=await listRuns(root);
  assert.equal(runs.length,1);assert.deepEqual(runs[0],run);
  assert.equal(run.mode,'replay');assert.equal(run.sourceVerified,false);assert.equal(run.ordersEnabled,false);
  assert.match(run.inputHash,/^[a-f0-9]{64}$/);
  assert.equal('snapshot' in runs[0],false);
});
