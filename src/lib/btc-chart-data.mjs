const money = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
const timestamp = value => typeof value === 'string' && /(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN;

export function readBtcChart(raw) {
  if (typeof raw !== 'string' || !raw || new TextEncoder().encode(raw).length > 500 * 1024) return null;
  try {
    const data = JSON.parse(raw);
    const at = timestamp(data?.capturedAt);
    if (!Number.isFinite(at) || data?.chart?.interval !== '1M' ||
        !['brti', 'coinbase'].includes(data.chart.source) || !Array.isArray(data.recentCandles)) return null;
    const times = new Set();
    const bars = [];
    for (const b of data.recentCandles.slice(-240)) {
      if (!Number.isSafeInteger(b?.time) || b.time <= 0 || b.time % 60 !== 0 ||
          (b.time + 60) * 1000 > at || !money(b.close) || times.has(b.time)) continue;
      times.add(b.time);
      const full = [b.open, b.high, b.low].every(money) &&
        b.high >= Math.max(b.open, b.close) && b.low <= Math.min(b.open, b.close);
      bars.push({time: b.time, close: b.close, open: full ? b.open : null,
        high: full ? b.high : null, low: full ? b.low : null});
    }
    bars.sort((a, b) => a.time - b.time);
    if (!bars.length) return null;
    const brti = data.chart.source === 'brti';
    const end = timestamp(data.market?.windowEnd);
    const start = timestamp(data.market?.windowStart);
    const validWindow = [300000, 900000].includes(end - start);
    return {
      source: brti ? 'BRTI reference' : 'Coinbase spot, context only',
      capturedAt: data.capturedAt,
      target: brti && validWindow && money(data.market?.priceToBeat) ? data.market.priceToBeat : null,
      secondsAtCapture: brti && validWindow && at >= start ? Math.max(0, Math.floor((end - at)/1000)) : null,
      bars,
    };
  } catch { return null; }
}

export function groupBtcBars(bars, minutes) {
  if (![1, 5, 15].includes(minutes)) return [];
  if (minutes === 1) return bars.slice(-64);
  const step = minutes * 60;
  const groups = new Map();
  for (const b of bars) {
    const start = Math.floor(b.time / step) * step;
    if (!groups.has(start)) groups.set(start, []);
    groups.get(start).push(b);
  }
  const out = [];
  for (const [start, rows] of groups) {
    if (rows.length !== minutes || rows.some((b,i) => b.time !== start+i*60)) continue;
    const full = rows.every(row => row.open !== null);
    out.push({time:start, close:rows.at(-1).close, open:full ? rows[0].open : null,
      high:full ? Math.max(...rows.map(row=>row.high)) : null,
      low:full ? Math.min(...rows.map(row=>row.low)) : null});
  }
  return out.slice(-64);
}
