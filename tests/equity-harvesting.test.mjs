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
