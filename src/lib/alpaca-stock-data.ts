import { AccessError } from './app-access.mjs';

export function stockDataConnection() {
  const key = process.env.ALPACA_API_KEY_ID;
  const secret = process.env.ALPACA_API_SECRET_KEY;
  const feed = process.env.ALPACA_STOCK_FEED || 'iex';
  if (!key || !secret) throw new AccessError('Alpaca stock data needs to be connected.', 503);
  if (!['iex', 'sip', 'delayed_sip'].includes(feed)) throw new AccessError('The stock data feed setting is invalid.', 503);
  return { feed, headers: { 'APCA-API-KEY-ID': key, 'APCA-API-SECRET-KEY': secret } };
}

export async function fetchStockData(
  path: string,
  params: URLSearchParams,
  connection: ReturnType<typeof stockDataConnection>,
) {
  params.set('feed', connection.feed);
  params.set('currency', 'USD');
  return fetchAlpacaData(path, params, connection);
}

export async function fetchAlpacaData(
  path: string,
  params: URLSearchParams,
  connection: ReturnType<typeof stockDataConnection>,
) {
  const url = new URL('https://data.alpaca.markets' + path);
  url.search = params.toString();
  const response = await fetch(url, {
    headers: connection.headers,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 401 || response.status === 403) {
    throw new AccessError('Alpaca rejected the credentials or feed. Check your data access.', 503);
  }
  if (response.status === 429) throw new AccessError('Alpaca is rate limiting requests. Try again shortly.', 429);
  if (!response.ok) throw new AccessError('The stock data provider is temporarily unavailable.', 502);
  return response.json() as Promise<unknown>;
}
