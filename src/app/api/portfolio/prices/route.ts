import { AccessError, accessResponse, authorizeRequest } from '@/lib/app-access.mjs';
import { normalizePrices, parseSymbols } from '@/lib/market-prices.mjs';
import { readPayload } from '@/lib/research-server.mjs';
import { fetchStockData, stockDataConnection } from '@/lib/alpaca-stock-data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

let active = false;
let lastRequest = 0;
const headers = { 'Cache-Control': 'private, no-store' };
const failure = (error: string, status: number) => Response.json({ error }, { status, headers });

export async function POST(request: Request) {
  try {
    authorizeRequest(request, { sameOrigin: true });
  } catch (error) {
    if (error instanceof AccessError) return accessResponse(error);
    throw error;
  }
  if (active || Date.now() - lastRequest < 3000) return failure('Wait a few seconds and refresh prices again.', 429);
  active = true;
  try {
    let symbols: string[];
    try {
      symbols = parseSymbols(await readPayload(request));
    } catch {
      return failure('Send 1 to 100 valid ticker symbols.', 400);
    }
    const connection = stockDataConnection();
    lastRequest = Date.now();
    const snapshots = await fetchStockData('/v2/stocks/snapshots', new URLSearchParams({ symbols: symbols.join(',') }), connection);
    return Response.json(normalizePrices(symbols, snapshots, connection.feed), { headers });
  } catch (error) {
    if (error instanceof AccessError) return accessResponse(error);
    return failure('Stock prices could not be refreshed. Try again shortly.', 502);
  } finally {
    active = false;
  }
}
