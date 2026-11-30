import { AccessError, accessResponse, authorizeRequest } from '@/lib/app-access.mjs';
import { fetchAlpacaData, stockDataConnection } from '@/lib/alpaca-stock-data';
import { parseSymbols } from '@/lib/market-prices.mjs';
import { readPayload } from '@/lib/research-server.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'private, no-store' };
let lastRequest = 0;

interface Article {
  headline: string;
  url: string;
  source: string;
  createdAt: string;
}

function readHeadlines(payload: unknown, symbol: string, start: number, end: number): Article[] {
  if (typeof payload !== 'object' || !payload || !('news' in payload) || !Array.isArray(payload.news)) {
    throw new Error('Unexpected news response.');
  }
  const headlines = new Map<string, Article>();
  for (const story of payload.news.slice(0, 8)) {
    if (!Array.isArray(story?.symbols) || !story.symbols.includes(symbol)) continue;
    if (typeof story.headline !== 'string' || !story.headline.trim() || typeof story.url !== 'string') continue;
    const created = typeof story.created_at === 'string' ? Date.parse(story.created_at) : NaN;
    if (!Number.isFinite(created) || created < start || created > end) continue;
    let url: URL;
    try { url = new URL(story.url); } catch { continue; }
    if (url.protocol !== 'https:' || url.username || url.password || headlines.has(url.href)) continue;
    headlines.set(url.href, {
      headline: story.headline.trim().slice(0, 300),
      url: url.href,
      source: typeof story.source === 'string' ? story.source.trim().slice(0, 80) : '',
      createdAt: new Date(created).toISOString(),
    });
  }
  return [...headlines.values()].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export async function POST(request: Request) {
  try {
    authorizeRequest(request, { sameOrigin: true });
    let symbol: string;
    try {
      const input = await readPayload(request);
      [symbol] = parseSymbols({ symbols: [input?.symbol] });
    } catch {
      throw new AccessError('Choose a valid ticker.', 400);
    }
    const now = Date.now();
    if (now - lastRequest < 2500) throw new AccessError('Try again in a moment.', 429);
    const connection = stockDataConnection();
    const start = now - 14 * 86_400_000;
    const end = now - 20 * 60_000;
    lastRequest = now;
    const payload = await fetchAlpacaData('/v1beta1/news', new URLSearchParams({
      symbols: symbol,
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
      sort: 'desc',
      limit: '8',
      include_content: 'false',
    }), connection);
    return Response.json({ articles: readHeadlines(payload, symbol, start, end) }, { headers: noStore });
  } catch (error) {
    return accessResponse(error instanceof AccessError ? error : new AccessError('Alpaca headlines could not be loaded.', 502));
  }
}
