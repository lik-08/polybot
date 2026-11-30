'use client';

import { useState } from 'react';

interface Headline {
  headline: string;
  url: string;
  source: string;
  createdAt: string;
}

export default function TickerNews({ symbol }: { symbol: string }) {
  const [headlines, setHeadlines] = useState<Headline[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/portfolio/news', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load headlines.');
      setHeadlines(data.articles);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not load headlines.');
    } finally {
      setLoading(false);
    }
  }

  return <div className="ticker-news">
    <button className="secondary" disabled={loading} onClick={load}>
      {loading ? 'Loading headlines…' : 'Load ' + symbol + ' headlines'}
    </button>
    {error && <p role="status">{error}</p>}
    {headlines && (headlines.length ? <>
      <p>Headlines via Alpaca from the past 14 days · At least 20 minutes delayed.</p>
      <ol>
        {headlines.map(item => <li key={item.url}>
          <a href={item.url} target="_blank" rel="noreferrer">{item.headline}</a>
          <p>{item.source && item.source + ' · '}<time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time></p>
        </li>)}
      </ol>
    </> : <p role="status">Alpaca returned no headlines for {symbol} in this period.</p>)}
  </div>;
}
