'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { dollars } from '@/lib/demo';
import type { OpeningSnapshot } from '@/lib/opening.mjs';
import { valueHoldings, type MarketPrices } from '@/lib/market-prices.mjs';

const money = (value: number | null) => value === null ? 'Unavailable' : dollars(value);

export default function PortfolioPrices({ snapshot }: { snapshot: OpeningSnapshot }) {
  const [stored, setStored] = useState<{ input: OpeningSnapshot; data: MarketPrices } | null>(null);
  const [loading, setLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [notice, setNotice] = useState('');
  const panel = useRef<HTMLElement>(null);
  const refreshing = useRef(false);
  const current = stored?.input === snapshot ? stored.data : null;
  const valuation = current ? valueHoldings(snapshot.holdings, current.prices) : null;
  const older = valuation?.includesOlderTrades ?? false;
  const missing = older ? valuation?.lastKnownMissing : valuation?.missing;
  const subtotal = older ? valuation?.lastKnownSubtotal : valuation?.subtotal;
  const valueLabel = older ? 'Last known holdings value' : 'Holdings value estimate';

  const refresh = useCallback(async () => {
    if (refreshing.current || !snapshot.holdings.length) return;
    refreshing.current = true;
    setLoading(true);
    setNotice('');
    try {
      const response = await fetch('/api/portfolio/prices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbols: snapshot.holdings.map(holding => holding.symbol) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not refresh stock prices.');
      setStored({ input: snapshot, data });
      setNotice('Price refresh complete.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not refresh stock prices.');
    } finally {
      refreshing.current = false;
      setLoading(false);
    }
  }, [snapshot]);

  useEffect(() => {
    if (!autoRefresh) return;
    function refreshIfVisible() {
      if (!document.hidden && panel.current?.getClientRects().length) void refresh();
    }
    refreshIfVisible();
    const timer = window.setInterval(refreshIfVisible, 60_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, refresh]);

  return <section ref={panel} className="insight-panel" aria-labelledby="opening-prices-heading">
    <h2 id="opening-prices-heading">Stock prices</h2>
    <p>Refresh market prices for the shares in this snapshot. Alpaca receives the ticker symbols. Share quantities and statement values stay in the browser.</p>
    <div className="workspace-actions">
      <button className="secondary" onClick={refresh} disabled={loading || snapshot.holdings.length === 0}>{loading ? 'Refreshing…' : 'Refresh stock prices'}</button>
      <label><input type="checkbox" checked={autoRefresh} disabled={snapshot.holdings.length === 0}
        onChange={event => setAutoRefresh(event.target.checked)}/> Refresh every minute while this panel is visible</label>
    </div>
    <p className="workspace-notice" role="status">{notice}</p>
    {current && valuation && <>
      <p>{current.provider} · {current.feed.toUpperCase()} · Checked at {new Date(current.checkedAt).toLocaleString()}</p>
      <p><strong>{valueLabel}: {missing === valuation.rows.length ? 'Unavailable' : money(subtotal ?? null)}</strong>{!!missing && ' · Partial estimate. ' + missing + ' positions without a usable price or share quantity.'}</p>
      {older && <p>This estimate includes older trades. Check each trade timestamp for when the price last updated.</p>}
      <div className="table-scroll">
        <table>
          <thead><tr><th scope="col">Ticker</th><th scope="col">Last trade</th><th scope="col">Time at venue</th><th scope="col">At refresh</th><th scope="col">Estimated value</th><th scope="col">Difference from statement value</th></tr></thead>
          <tbody>{valuation.rows.map(row => <tr key={row.symbol}>
            <th scope="row">{row.symbol}</th>
            <td>{money(row.quote?.price ?? null)}</td>
            <td>{row.quote?.asOf ? new Date(row.quote.asOf).toLocaleString() : 'Unavailable'}</td>
            <td>{row.quote?.status ?? 'missing'}</td>
            <td>{money(older ? row.lastKnownValue : row.marketValue)}</td>
            <td>{money(older ? row.lastKnownDifference : row.difference)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="micro-note">The estimate uses the snapshot’s share quantities and excludes cash. Differences compare two prices for those shares. New trades and deposits require a newer statement.</p>
    </>}
  </section>;
}
