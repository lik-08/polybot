import type { OpeningHolding } from './opening.mjs';

export interface PriceObservation {
  symbol: string;
  price: number | null;
  asOf: string | null;
  status: 'recent' | 'delayed' | 'stale' | 'missing';
}
export interface MarketPrices {
  provider: string;
  feed: string;
  delaySeconds: number;
  checkedAt: string;
  prices: PriceObservation[];
}
export interface StockHistoryPoint {
  day: string;
  close: number;
}
export interface StockHistory {
  symbol: string;
  feed: string;
  points: StockHistoryPoint[];
}
export function parseSymbols(payload: unknown): string[];
export function normalizePrices(symbols: string[], snapshots: unknown, feed: string, now?: number): MarketPrices;
export function normalizeStockHistory(payload: unknown, start: number, end: number): StockHistoryPoint[];
export function valueHoldings(holdings: OpeningHolding[], prices: PriceObservation[]): {
  rows: Array<OpeningHolding & {
    quote?: PriceObservation;
    marketValue: number | null;
    difference: number | null;
    lastKnownValue: number | null;
    lastKnownDifference: number | null;
  }>;
  subtotal: number | null;
  missing: number;
  lastKnownSubtotal: number | null;
  lastKnownMissing: number;
  includesOlderTrades: boolean;
};
