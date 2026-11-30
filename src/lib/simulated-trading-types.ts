type PaperSimulationInputs = {
  requestId: string;
  contracts: number;
  openingBrtiAverage: number;
  closingBrtiAverage: number;
};

export type PaperSimulationRequest = PaperSimulationInputs & (
  { source: 'example'; runId?: never } |
  { source: 'saved-run'; runId: string }
);

export interface PaperSimulation {
  id: string;
  createdAt: string;
  source: PaperSimulationRequest['source'];
  runId: string | null;
  sourceLabel: string;
  market: string;
  capturedAt: string | null;
  side: 'UP' | 'DOWN';
  contracts: number;
  entryAsk: number;
  openingBrtiAverage: number;
  closingBrtiAverage: number;
  feeCoefficient: number;
  feeUsd: number;
  slippageUsd: number;
  outcome: 'UP' | 'DOWN';
  wins: boolean;
  entryCostUsd: number;
  payoutUsd: number;
  pnlUsd: number;
  verifiedOutcome: false;
  ordersEnabled: false;
}
