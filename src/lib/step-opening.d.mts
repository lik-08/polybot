import type { OpeningSnapshot } from './opening.mjs';

export const STEP_CSV_HEADER: string;
export const STEP_CSV_LIMIT: number;

export interface StepStatementSummary {
  asOfDate: string;
  reportedAccountValue: string;
  cash: string;
}

export function parseStepOpeningCsv(csv: string, summary: StepStatementSummary): OpeningSnapshot;
