import test from 'node:test';
import assert from 'node:assert/strict';
import { compareEquityStrategies } from '../src/lib/equity-harvesting.mjs';

const session=(date,open,close)=>({date,openSignal:open,morningFill:open,lateSignal:close,lateFill:close,close});
const gapDown=[session('2026-01-05',100,105),session('2026-01-06',102,106)];
const gapUp=[session('2026-01-05',100,105),session('2026-01-06',110,115)];
test('pullback can improve performance in a synthetic example',()=>{
 const {results:[hold,harvest,overnight],realOrdersEnabled}=compareEquityStrategies(gapDown,{costBps:0});
 assert.equal(realOrdersEnabled,false);
 assert.equal(hold.finalValue,1060);
 assert.ok(harvest.finalValue>hold.finalValue);
 assert.ok(overnight.finalValue>harvest.finalValue);
});
test('gap up penalizes timing and no pullback leaves sleeve cash',()=>{
 const {results:[hold,harvest,overnight]}=compareEquityStrategies(gapUp,{costBps:0});
 assert.ok(hold.finalValue>harvest.finalValue);
 assert.ok(hold.finalValue>overnight.finalValue);
 assert.equal(harvest.tradeCount,2);
 assert.equal(harvest.equity.at(-1).cash,262.5);
});
test('costs are deducted and no real orders exist',()=>{
 const free=compareEquityStrategies(gapDown,{costBps:0});
 const paid=compareEquityStrategies(gapDown,{costBps:10});
 for(let i=0;i<3;i++){
  assert.ok(paid.results[i].fees>0);
  assert.ok(paid.results[i].finalValue<free.results[i].finalValue);
 }
 assert.equal(paid.mode,'PAPER_ONLY');
});
test('separate later fill is used rather than the signal price',()=>{
 const rows=gapDown.map(s=>({...s}));
 rows[0].lateFill=104;
 rows[1].morningFill=103;
 const {results:[,harvest]}=compareEquityStrategies(rows,{costBps:0});
 assert.equal(harvest.fills[1].price,104);
 assert.equal(harvest.fills[2].price,103);
});
test('rejects missing data, duplicate dates and unsafe settings',()=>{
 assert.throws(()=>compareEquityStrategies([gapDown[0],gapDown[0]]));
 assert.throws(()=>compareEquityStrategies([gapDown[0],{...gapDown[1],lateFill:0}]));
 assert.throws(()=>compareEquityStrategies(gapDown,{trim:2}));
});
test('time stop restores exposure even without a pullback',()=>{
 const rows=[...gapUp,session('2026-01-07',112,113),session('2026-01-08',114,116)];
 const {results:[,harvest]}=compareEquityStrategies(rows,{costBps:0,maxWait:2});
 assert.equal(harvest.fills[2].date,'2026-01-07');
 assert.equal(harvest.equity[2].cash,0);
});

test('rejects impossible calendar dates without rolling them into the next month',()=>{
 const invalid=session('2026-02-30',100,105);
 assert.throws(()=>compareEquityStrategies([invalid,session('2026-03-02',100,105)]));
 assert.doesNotThrow(()=>compareEquityStrategies([
  session('2028-02-29',100,105),session('2028-03-01',100,105)
 ]));
});
test('appending a session never rewrites earlier close-marked equity or fills',()=>{
 const rows=[
  session('2026-01-05',100,100),
  {...session('2026-01-06',100,110),lateFill:102},
  session('2026-01-07',100,101),
 ];
 const short=compareEquityStrategies(rows.slice(0,2),{costBps:10});
 const long=compareEquityStrategies(rows,{costBps:10});
 for(const [index,run] of short.results.entries()){
  assert.deepEqual(run.equity,long.results[index].equity.slice(0,2),run.strategy);
  assert.deepEqual(run.fills,long.results[index].fills.filter(f=>f.date<='2026-01-06'),run.strategy);
 }
});
