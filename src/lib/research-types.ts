export type PaperQuote = {
  side: string; ask?: number; net_edge_per_contract_estimate: number;
  robust_probability_estimate?: number;
  estimated_fee_per_contract_usd?: number;
  assumed_slippage_per_contract_usd?: number;
};

export type ResearchRun = {
  schemaVersion: number; id: string; module: string; createdAt: string;
  mode: 'current' | 'replay'; sourceLabel: string; sourceVerified: false;
  capturedAt: string | null; inputHash: string; evaluatedAt: string;
  snapshotAgeSeconds?: number | null;
  engineVersion: string; configVersion: string; ordersEnabled: false;
  assessment: {
    status: 'SKIP' | 'NO_EDGE' | 'PAPER_CANDIDATE'; reason: string;
    selected?: PaperQuote | null;
    proposals?: PaperQuote[];
    remaining_seconds?: number;
    real_orders_enabled: false;
  };
};

export type ReplayStatus = ResearchRun['assessment']['status'];

export interface ReplayResult {
  schemaVersion: 1;
  sourceVerified: false;
  ordersEnabled: false;
  inputHash: string;
  engineVersion: string;
  configVersion: string;
  counts: Record<ReplayStatus, number>;
  rows: Array<{
    market: string;
    capturedAt: string;
    evaluatedAt: string;
    status: ReplayStatus;
    reason: string;
    side: 'UP' | 'DOWN' | null;
    netEdgeEstimate: number | null;
  }>;
}
