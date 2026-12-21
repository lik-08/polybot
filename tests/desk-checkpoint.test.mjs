import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {createCheckpointHandler,parseDeskCheckpoint,readDeskCheckpoint} from '../src/lib/desk-checkpoint.mjs';
const stamp='2026-12-21T07:19:00Z';
const d={schemaVersion:1,mode:'paper-only',readOnly:true,ordersEnabled:false,checkedAt:stamp,processState:'unknown',available:true,recordedState:'running',recordedAt:'2026-12-01T00:00:00Z',revision:3,captures:2,observations:10,paperAccount:'not_initialized'};
const parse=(obj)=>parseDeskCheckpoint(JSON.stringify(obj),stamp);
test('old recorded state is separate from process health and extra data is discarded',()=>{
  const r=parse({...d,secret:'NEVER FORWARD',accountBalance:125,localPath:'private'});
  assert.equal(r.available,true);assert.equal(r.recordedState,'running');assert.equal(r.processState,'unknown');
  assert.equal(r.ordersEnabled,false);assert.equal(r.recordedAt,d.recordedAt);assert.equal(r.observations,10);
  assert.equal(r.secret,undefined);assert.equal(r.accountBalance,undefined);assert.equal(r.localPath,undefined);
});
test('unsafe, malformed, future, oversized and old responses fail closed',()=>{
  for(const override of [{ordersEnabled:true},{readOnly:false},{schemaVersion:2},{mode:'live'},{processState:'running'},{revision:-1},{observations:2.5},{recordedAt:'2028-01-01T00:00:00Z'},{checkedAt:'2026-01-01T00:00:00Z'},{paperAccount:'balance'}]){
    const r=parse({...d,...override});assert.equal(r.available,false);assert.equal(r.recordedState,null);assert.equal(r.ordersEnabled,false);
  }
  assert.equal(parseDeskCheckpoint('{',stamp).available,false);
  assert.equal(parseDeskCheckpoint('x'.repeat(16385),stamp).available,false);
});
test('unavailable bridge reason is not forwarded',()=>{
  const r=parse({...d,available:false,reason:'Private source path'});
  assert.equal(r.available,false);assert.equal(r.observations,null);assert(!r.reason.includes('Private'));
});
test('unconfigured environment never launches a command',async()=>{
  let calls=0;const r=await readDeskCheckpoint({env:{},now:()=>stamp,run:async()=>{calls++;}});
  assert.equal(r.available,false);assert.equal(calls,0);
});
test('only local configured root and Python executable use the fixed reader',async()=>{
  const root=path.resolve('fixtures','desk'), exe=path.resolve('fixtures','python.exe');
  const env={POLYBOT_ACCESS_MODE:'local',POLYBOT_DESK_ROOT:root,POLYBOT_DESK_PYTHON:exe,TEMP:root,UNRELATED:'discard'};
  let calls=0;const r=await readDeskCheckpoint({env,exists:()=>true,now:()=>stamp,run:async(e,c,child)=>{
    calls++;assert.equal(e,exe);assert.equal(c,root);assert.deepEqual(child,{TEMP:root});return JSON.stringify(d);
  }});
  assert.equal(calls,1);assert.equal(r.available,true);
  const bad=await readDeskCheckpoint({env:{...env,POLYBOT_DESK_PYTHON:path.resolve('cmd.exe')},exists:()=>true,now:()=>stamp,run:async()=>{calls++;}});
  assert.equal(bad.available,false);assert.equal(calls,1);
});
test('launch errors and unavailable files produce a safe result, without raw error text',async()=>{
  const env={POLYBOT_ACCESS_MODE:'local',POLYBOT_DESK_ROOT:path.resolve('desk'),POLYBOT_DESK_PYTHON:path.resolve('python.exe')};
  let calls=0;
  for (const present of [false,true]) {
    const r=await readDeskCheckpoint({env,exists:()=>present,now:()=>stamp,run:async()=>{calls++;throw Error('secret path');}});
    assert.equal(r.available,false);assert(!r.reason.includes('secret'));assert.equal(r.ordersEnabled,false);
  }
  assert.equal(calls,1);
});

test('only valid calendar dates and bounded, zoned reader receipts are accepted',()=>{
  for(const recordedAt of ['2026-02-30T00:00:00Z', '2026-12-01T00:00:00', 'Dec 1 2026 00:00:00Z', '2026-12-21T07:19:05.001Z'])
    assert.equal(parse({...d,recordedAt}).available,false);
  assert.equal(parse({...d,checkedAt:'2026-12-21T07:18:00Z',recordedAt:'2026-12-01T00:00:00.123456+00:00'}).available,true);
  assert.equal(parse({...d,checkedAt:'2026-12-21T07:17:59.999Z'}).available,false);
  assert.equal(parse({...d,checkedAt:'2026-12-21T07:20:00.001Z'}).available,false);
});

test('default, hosted, owner and network locations never even probe desktop files',async()=>{
  const local={POLYBOT_ACCESS_MODE:'local',POLYBOT_DESK_ROOT:path.resolve('desk'),POLYBOT_DESK_PYTHON:path.resolve('python')};
  for(const flags of [{POLYBOT_ACCESS_MODE:undefined},{POLYBOT_ACCESS_MODE:'owner'},{RENDER:'true'},{VERCEL:'1'},
    {POLYBOT_PUBLIC_ORIGIN:'https://example.invalid'},{POLYBOT_DESK_ROOT:'//example.invalid/desk'},{POLYBOT_DESK_ROOT:'relative'}]) {
    const result=await readDeskCheckpoint({env:{...local,...flags},exists:()=>assert.fail('Unexpected filesystem access')});
    assert.equal(result.available,false);
    assert.equal(result.processState,'unknown');
    assert.equal(result.ordersEnabled,false);
  }
});

const origin='http://127.0.0.1:3000';
const request=(extra={},suffix='')=>new Request(origin+'/api/research/desk-checkpoint'+suffix,{method:'POST',headers:{origin},...extra});
test('only an empty same-origin local POST reaches the reader',async()=>{
  let reads=0;
  const handle=createCheckpointHandler({env:{},read:async()=>{reads++;return parse(d);}});
  for(const input of [request({headers:{}}),request({headers:{origin:'https://example.invalid'}}),
    request({headers:{origin,'sec-fetch-site':'cross-site'}}),request({headers:{origin,host:'example.invalid'}})])
    assert.equal((await handle(input)).status,403);
  for(const input of [request({method:'GET'}),request({},'?run=x'),request({body:'{}'})])
    assert.equal((await handle(input)).status,400);
  assert.equal(reads,0);
  const response=await handle(request());
  assert.equal(reads,1);
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await response.json(),parse(d));
});

test('overlapping reads share one result, recheck access and never reuse a failed result',async()=>{
  let reads=0, reject;
  const handle=createCheckpointHandler({env:{},read:async()=>{
    if(++reads===1) return new Promise((_,fail)=>{reject=fail;});
    return parse(d);
  }});
  const first=handle(request()),second=handle(request());
  assert.equal((await handle(request({headers:{}}))).status,403);
  assert.equal(reads,1);
  reject(Error('private error'));
  for(const response of await Promise.all([first,second])) {
    assert.equal(response.status,503);
    assert.doesNotMatch(await response.text(),/private/);
  }
  assert.equal((await handle(request())).status,200);
  assert.equal(reads,2);
});
