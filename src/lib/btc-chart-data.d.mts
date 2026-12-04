export type BtcBar = {time: number; close: number; open: number | null; high: number | null; low: number | null};
export type BtcChartData = {source: string; capturedAt: string; target: number | null; secondsAtCapture: number | null; bars: BtcBar[]};
export function readBtcChart(raw: string): BtcChartData | null;
export function groupBtcBars(bars: BtcBar[], minutes: 1 | 5 | 15): BtcBar[];
