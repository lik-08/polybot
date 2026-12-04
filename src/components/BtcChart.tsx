'use client';
import {useMemo, useState, type PointerEvent} from 'react';
import {groupBtcBars, readBtcChart} from '@/lib/btc-chart-data.mjs';

const usd = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD', maximumFractionDigits:2});
const clock = new Intl.DateTimeFormat('en-US', {timeZone:'America/Detroit', dateStyle:'medium', timeStyle:'short'});
const W = 680, H = 215, pad = 18;

export default function BtcChart({raw, sourceLabel}: {raw:string; sourceLabel:string}) {
  const snapshot = useMemo(() => readBtcChart(raw), [raw]);
  const [interval, setInterval] = useState<1|5|15>(1);
  const [point, setPoint] = useState<{capturedAt:string; index:number}|null>(null);
  const bars = useMemo(() => snapshot ? groupBtcBars(snapshot.bars, interval) : [], [snapshot, interval]);
  if (!snapshot) return null;
  const i = point?.capturedAt === snapshot.capturedAt ? Math.min(point.index,bars.length-1) : bars.length-1;
  const active = bars[i];
  const hi = Math.max(...bars.map(b=>b.high ?? b.close));
  const lo = Math.min(...bars.map(b=>b.low ?? b.close));
  const buffer = Math.max((hi-lo)*.09, .01);
  const y = (price:number) => pad+(hi+buffer-price)/(hi-lo+2*buffer)*(H-2*pad);
  const step = (W-2*pad)/Math.max(1,bars.length);
  const x = (index:number) => pad+(index+.5)*step;
  const full = bars.every(b=>b.open!==null);
  const target = snapshot.target;
  const targetInView = target !== null && target >= lo-buffer && target <= hi+buffer;
  const select = (index:number) => setPoint({capturedAt:snapshot.capturedAt,index});
  function inspect(event:PointerEvent<SVGSVGElement>) {
    if (!bars.length) return;
    const rect=event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const gridX=(event.clientX-rect.left)*W/rect.width;
    select(Math.min(bars.length-1,Math.max(0,Math.floor((gridX-pad)/step))));
  }

  return <section className="insight-panel run-result" aria-label="BTC snapshot chart">
    <div className="research-form-top"><h3>Bitcoin chart</h3><span className="demo-tag">SNAPSHOT · NOT LIVE</span></div>
    <p className="micro-note">{sourceLabel} · {snapshot.source} · Captured {clock.format(new Date(snapshot.capturedAt))} ET</p>
    <div className="workspace-actions" role="group" aria-label="Candle length, not contract duration">
      {([1,5,15] as const).map(n=><button key={n} type="button" className={interval===n?'primary':'secondary'} aria-pressed={interval===n} onClick={()=>{setInterval(n);setPoint(null);}}>{n}m</button>)}
    </div>
    <p className="micro-note">{target!==null && <>Price to beat: {usd.format(target)}. </>}{snapshot.secondsAtCapture!==null && <>Time left at capture: {Math.floor(snapshot.secondsAtCapture/60)}m {snapshot.secondsAtCapture%60}s. </>}Candle length does not change the contract. Green/red shows price movement, not buy/sell advice.</p>
    {!active ? <p>Not enough complete bars for this view. Try a shorter interval.</p> : <>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{display:'block',background:'#071c29',borderRadius:10,touchAction:'pan-y'}} role="img"
        aria-label={full?'BTC candlesticks; use the slider to inspect values':'BTC closes; use the slider to inspect values'}
        onPointerMove={inspect} onPointerDown={inspect}>
        {targetInView && <line x1={pad} x2={W-pad} y1={y(target)} y2={y(target)} stroke="#f4ce80" strokeDasharray="5 5"/>}
        {full ? bars.map((b,index)=>{
          if (b.open===null || b.low===null || b.high===null) return null;
          const color=b.close>=b.open?'#5adbb1':'#ff8991';
          const width=Math.min(12,step*.58);
          return <g key={b.time}><line x1={x(index)} x2={x(index)} y1={y(b.high)} y2={y(b.low)} stroke={color}/>
            <rect x={x(index)-width/2} y={y(Math.max(b.open,b.close))} width={width} height={Math.max(1,Math.abs(y(b.open)-y(b.close)))} fill={color}/></g>;
        }) : <>
          {bars.slice(1).map((b,j)=>b.time-bars[j].time!==interval*60?null:<line key={b.time} x1={x(j)} y1={y(bars[j].close)} x2={x(j+1)} y2={y(b.close)} stroke="#85e7fa" strokeWidth="2"/>)}
        </>}
        <line x1={x(i)} x2={x(i)} y1={pad} y2={H-pad} stroke="#f0f6fa" strokeDasharray="3 4"/>
        <line x1={pad} x2={W-pad} y1={y(active.close)} y2={y(active.close)} stroke="#f0f6fa" strokeDasharray="3 4"/>
        <circle cx={x(i)} cy={y(active.close)} r="3" fill="#f0f6fa"/>
      </svg>
      <label className="micro-note">Inspect candle <input type="range" min={0} max={Math.max(0,bars.length-1)} value={i} onChange={e=>select(Number(e.target.value))} style={{width:'100%'}} aria-valuetext={clock.format(new Date(active.time*1000))+' ET; close '+usd.format(active.close)}/></label>
      <p><strong>{clock.format(new Date(active.time*1000))} ET</strong> · Close {usd.format(active.close)}{active.open!==null&&active.high!==null&&active.low!==null&&<> · Open {usd.format(active.open)} · High {usd.format(active.high)} · Low {usd.format(active.low)} · {active.close>active.open?'Up':active.close<active.open?'Down':'Flat'}</>}</p>
      {!full&&<p className="micro-note">This snapshot contains closes without complete open, high and low values. The chart does not invent candles.</p>}
    </>}
    <p className="micro-note">Price history is not a forecast. Use the separate assessment result for paper research only.</p>
  </section>;
}
