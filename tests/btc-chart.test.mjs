import test from 'node:test';
import assert from 'node:assert/strict';
import {readBtcChart,groupBtcBars} from '../src/lib/btc-chart-data.mjs';
const start=Date.parse('2026-12-03T08:00:00Z')/1000;
const chart=(recentCandles,source='brti')=>JSON.stringify({
  capturedAt:'2026-12-03T08:15:20Z',chart:{interval:'1M',source},
  market:{windowStart:'2026-12-03T08:10:00Z',windowEnd:'2026-12-03T08:25:00Z',priceToBeat:100},
  recentCandles,
});
const row=(i)=>({time:start+i*60,open:100+i,low:99+i,high:103+i,close:101+i});
const rows=Array.from({length:16},(_,i)=>row(i));
test('does not chart the forming minute or a timestamp without a zone',()=>{
  assert.equal(readBtcChart(chart(rows)).bars.length,15);
  assert.equal(readBtcChart(chart(rows).replace('08:15:20Z','08:15:20')),null);
});
test('builds OHLC for complete aligned five- and fifteen-minute buckets',()=>{
  const {bars}=readBtcChart(chart(rows));
  assert.equal(groupBtcBars(bars,5).length,3);
  assert.deepEqual(groupBtcBars(bars,15),[{time:start,open:100,high:117,low:99,close:115}]);
  assert.equal(groupBtcBars(bars.filter((_,i)=>i!==2),15).length,0);
});
test('does not manufacture OHLC or use spot as the settlement reference',()=>{
  const snap=readBtcChart(chart(rows.map(b=>({time:b.time,close:b.close})),'coinbase'));
  assert.equal(snap.target,null);
  assert.equal(snap.secondsAtCapture,null);
  assert.equal(groupBtcBars(snap.bars,5)[0].open,null);
});
test('shows BRTI target and recorded countdown without assuming live quotes',()=>{
  const snap=readBtcChart(chart(rows));
  assert.equal(snap.target,100);
  assert.equal(snap.secondsAtCapture,580);
});
