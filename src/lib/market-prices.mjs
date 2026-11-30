const supportedFeeds = new Set(['iex', 'sip', 'delayed_sip']);

export function parseSymbols(payload) {
  if (!Array.isArray(payload?.symbols) || payload.symbols.length < 1 || payload.symbols.length > 100) {
    throw new TypeError('Request quotes for 1 to 100 holdings.');
  }
  if (payload.symbols.some(symbol => typeof symbol !== 'string' || symbol.length > 16 || !/^[A-Z][A-Z0-9]*(?:[.-][A-Z0-9]+)?$/.test(symbol))) {
    throw new TypeError('Use valid ticker symbols.');
  }
  return [...new Set(payload.symbols)];
}

export function normalizePrices(symbols, snapshots, feed, now = Date.now()) {
  if (!snapshots || typeof snapshots !== 'object' || Array.isArray(snapshots) || !supportedFeeds.has(feed)) {
    throw new Error('Unexpected market data format.');
  }
  const delaySeconds = feed === 'delayed_sip' ? 900 : 0;
  return {
    provider: 'Alpaca', feed, delaySeconds, checkedAt: new Date(now).toISOString(),
    prices: symbols.map(symbol => {
      const trade = Object.hasOwn(snapshots, symbol) ? snapshots[symbol]?.latestTrade : null;
      const timestamp = typeof trade?.t === 'string' ? Date.parse(trade.t) : NaN;
      if (!Number.isFinite(trade?.p) || trade.p <= 0 || !Number.isFinite(timestamp) || timestamp > now + 30_000) {
        return { symbol, price: null, asOf: null, status: 'missing' };
      }
      return {
        symbol,
        price: trade.p,
        asOf: new Date(timestamp).toISOString(),
        status: now - timestamp > (delaySeconds + 300) * 1000 ? 'stale' : delaySeconds ? 'delayed' : 'recent',
      };
    }),
  };
}

export function normalizeStockHistory(payload, start, end) {
  if (!payload || typeof payload !== 'object' || !Object.hasOwn(payload, 'bars') || payload.next_page_token) {
    throw new Error('Unexpected or incomplete stock history.');
  }
  const bars = payload.bars ?? [];
  if (!Array.isArray(bars) || bars.length > 100) throw new Error('Unexpected stock history.');
  const points = new Map();
  for (const bar of bars) {
    const time = typeof bar?.t === 'string' ? Date.parse(bar.t) : NaN;
    if (!Number.isFinite(time) || time < start || time >= end || !Number.isFinite(bar?.c) || bar.c <= 0) {
      throw new Error('Unexpected stock history observation.');
    }
    const day = new Date(time).toISOString().slice(0, 10);
    if (points.has(day)) throw new Error('Duplicate day in stock history.');
    points.set(day, { day, close: bar.c });
  }
  return [...points.values()].sort((left, right) => left.day.localeCompare(right.day));
}

export function valueHoldings(holdings, prices) {
  const priceMap = new Map(prices.map(quote => [quote.symbol, quote]));
  const rows = holdings.map(holding => {
    const quote = priceMap.get(holding.symbol);
    const marked = holding.quantity !== null && quote?.price != null && quote.status !== 'missing'
      ? holding.quantity * quote.price : NaN;
    const lastKnownValue = Number.isFinite(marked) ? marked : null;
    const lastKnownDifference = lastKnownValue !== null && holding.displayedValue !== null
      ? lastKnownValue - holding.displayedValue : null;
    const stale = quote?.status === 'stale';
    return {
      ...holding, quote, lastKnownValue, lastKnownDifference,
      marketValue: stale ? null : lastKnownValue,
      difference: stale ? null : lastKnownDifference,
    };
  });
  const subtotal = rows.reduce((total, row) => total + (row.marketValue ?? 0), 0);
  const lastKnownSubtotal = rows.reduce((total, row) => total + (row.lastKnownValue ?? 0), 0);
  return {
    rows,
    subtotal: Number.isFinite(subtotal) ? subtotal : null,
    missing: rows.filter(row => row.marketValue === null).length,
    lastKnownSubtotal: Number.isFinite(lastKnownSubtotal) ? lastKnownSubtotal : null,
    lastKnownMissing: rows.filter(row => row.lastKnownValue === null).length,
    includesOlderTrades: rows.some(row => row.lastKnownValue !== null && row.quote?.status === 'stale'),
  };
}
