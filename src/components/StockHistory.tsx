'use client';

import { useEffect, useRef, useState } from 'react';
import { AreaSeries, ColorType, createChart } from 'lightweight-charts';
import { dollars } from '@/lib/demo';
import type { StockHistory as History, StockHistoryPoint } from '@/lib/market-prices.mjs';
import TickerNews from './TickerNews';

function HistoryChart({ points }: { points: StockHistoryPoint[] }) {
  const holder = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(points.length - 1);
  const selected = points[index];
  useEffect(() => {
    if (!holder.current) return;
    const chart = createChart(holder.current, {
      autoSize: true,
      height: 220,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: '#a6d4dd', attributionLogo: true },
      grid: { vertLines: { color: '#184454' }, horzLines: { color: '#184454' } },
    });
    const series = chart.addSeries(AreaSeries, {
      lineColor: '#35e7be', topColor: 'rgba(48,232,184,.3)', bottomColor: 'rgba(48,232,184,.02)', lineWidth: 2,
    });
    series.setData(points.map(point => ({ time: point.day, value: point.close })));
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [points]);
  return <div className="chart-shell">
    <div ref={holder} className="price-chart" aria-label="Daily closing price chart"/>
    <label className="keyboard-label">Inspect a close
      <input type="range" min={0} max={points.length - 1} value={index}
        aria-valuetext={selected.day + ' · ' + dollars(selected.close)}
        onChange={event => setIndex(Number(event.target.value))}/>
    </label>
    <p><time dateTime={selected.day}>{selected.day}</time> · {dollars(selected.close)}</p>
  </div>;
}

export default function StockHistory({ symbols }: { symbols: string[] }) {
  const [picked, setPicked] = useState('');
  const [history, setHistory] = useState<History | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const symbol = symbols.includes(picked) ? picked : symbols[0];
  const current = history?.symbol === symbol ? history : null;
  const points = current?.points ?? [];
  const latest = points.at(-1);
  const recent = points.slice(-20);
  const average = recent.length === 20 ? recent.reduce((sum, point) => sum + point.close / 20, 0) : null;
  const difference = latest && average ? (latest.close / average - 1) * 100 : null;

  async function load() {
    setLoading(true);
    setNotice('');
    try {
      const response = await fetch('/api/portfolio/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load stock history.');
      setHistory(data);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not load stock history.');
    } finally {
      setLoading(false);
    }
  }

  return <section className="insight-panel" aria-labelledby="stock-history-heading">
    <h2 id="stock-history-heading">Stock history</h2>
    <p>Review daily closing prices and compare the latest close with the 20-session average.</p>
    {symbols.length ? <div className="workspace-actions">
      <label>Ticker <select value={symbol} disabled={loading} onChange={event => {setPicked(event.target.value);setNotice('');}}>
        {symbols.map(item => <option key={item} value={item}>{item}</option>)}
      </select></label>
      <button className="secondary" disabled={loading} onClick={load}>{loading ? 'Loading…' : 'Load 90-day price history'}</button>
    </div> : <p>Import or add a holding to choose a ticker.</p>}
    {notice && <p role="status">{notice}</p>}
    {current && latest && <>
      <p>Alpaca · {current.feed.toUpperCase()} · {points.length} daily closes adjusted for splits.</p>
      {difference !== null && <p><strong>{Math.abs(difference).toFixed(2)}% {difference < 0 ? 'below' : 'above'} the 20-session average</strong> · Latest close {dollars(latest.close)}</p>}
      <HistoryChart key={symbol + latest.day + points.length} points={points}/>
      <p className="micro-note">This comparison describes past prices. It does not estimate future gains or change your contribution plan.</p>
    </>}
    {current && !latest && <p role="status">Alpaca returned no daily closes for this ticker in the requested period.</p>}
    {symbol && <TickerNews key={symbol} symbol={symbol}/>}
  </section>;
}
