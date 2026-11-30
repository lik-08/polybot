import { AccessError, accessResponse, authorizeRequest } from '@/lib/app-access.mjs';
import { fetchStockData, stockDataConnection } from '@/lib/alpaca-stock-data';
import { normalizeStockHistory, parseSymbols } from '@/lib/market-prices.mjs';
import { readPayload } from '@/lib/research-server.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'private, no-store' };
const sessionDay = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric',
});
let active = false;
let lastRequest = 0;

export async function POST(request: Request) {
  try {
    authorizeRequest(request, { sameOrigin: true });
    if (active || Date.now() - lastRequest < 1500) {
      throw new AccessError('Try again in a moment.', 429);
    }
    active = true;
    try {
      let symbol: string;
      try {
        const raw = await readPayload(request);
        [symbol] = parseSymbols({ symbols: [raw?.symbol] });
      } catch {
        throw new AccessError('Choose a valid ticker.', 400);
      }
      const connection = stockDataConnection();
      const dateParts = Object.fromEntries(sessionDay.formatToParts().map(part => [part.type, Number(part.value)]));
      const end = Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day);
      const start = end - 90 * 86_400_000;
      lastRequest = Date.now();
      const data = await fetchStockData('/v2/stocks/' + encodeURIComponent(symbol) + '/bars', new URLSearchParams({
        timeframe: '1Day',
        start: new Date(start).toISOString(),
        end: new Date(end - 1).toISOString(),
        adjustment: 'split',
        limit: '100',
      }), connection);
      return Response.json({ symbol, feed: connection.feed, points: normalizeStockHistory(data, start, end) }, { headers });
    } finally {
      active = false;
    }
  } catch (error) {
    return accessResponse(error instanceof AccessError ? error : new AccessError('Stock history could not be loaded.', 502));
  }
}
