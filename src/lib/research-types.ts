export type ResearchRun = {
  schemaVersion: number; id: string; module: string; createdAt: string;
  mode: 'current' | 'replay'; sourceLabel: string; sourceVerified: false;
  capturedAt: string | null; inputHash: string; evaluatedAt: string;
  snapshotAgeSeconds?: number | null;
  engineVersion: string; configVersion: string; ordersEnabled: false;
  assessment: {
    status: 'SKIP' | 'NO_EDGE' | 'PAPER_CANDIDATE'; reason: string;
    selected?: {side: string; net_edge_per_contract_estimate: number} | null;
    real_orders_enabled: false;
  };
};
