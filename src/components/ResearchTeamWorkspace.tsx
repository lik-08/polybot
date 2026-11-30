'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import fixture from '@/lib/btc-demo.json';
import type { ReplayResult, ResearchRun } from '@/lib/research-types';
import type { PaperSimulation, PaperSimulationRequest } from '@/lib/simulated-trading-types';
import RunHistory from './RunHistory';
import styles from './ResearchTeamWorkspace.module.css';

const workers = [
  { id: 'assessment', title: 'BTC assessment', href: '/btc', description: 'Assess the sample at its recorded time and save the decision.' },
  { id: 'replay', title: 'Dataset replay', href: '/backtesting', description: 'Replay the sample alongside a later observation with stale evidence.' },
  { id: 'settlement', title: 'Paper settlement', href: '/simulated-trading', description: 'Settle one hypothetical contract using the saved decision and synthetic closing data.' },
] as const;

type WorkerId = (typeof workers)[number]['id'];
type WorkerState = 'Waiting' | 'Running' | 'Complete' | 'Failed' | 'Blocked';
type WorkerProgress = { state: WorkerState; detail?: string };
type TeamProgress = Record<WorkerId, WorkerProgress>;

const initialProgress: TeamProgress = {
  assessment: { state: 'Waiting' },
  replay: { state: 'Waiting' },
  settlement: { state: 'Waiting' },
};

const replayDataset = [
  fixture,
  { ...fixture, capturedAt: new Date(Date.parse(fixture.capturedAt) + 60_000).toISOString() },
];

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
  signDisplay: 'exceptZero',
});

async function submit<T extends object>(path: string, payload: object, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok) throw new Error(data?.error || 'The worker request failed.');
  if (!data || typeof data !== 'object') throw new Error('The worker returned an invalid response.');
  return data;
}

export default function ResearchTeamWorkspace() {
  const [progress, setProgress] = useState(initialProgress);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [historyRevision, setHistoryRevision] = useState(0);
  const activeRun = useRef<AbortController | null>(null);
  const completed = workers.filter(({ id }) => progress[id].state === 'Complete').length;

  useEffect(() => () => {
    activeRun.current?.abort();
    activeRun.current = null;
  }, []);

  function updateWorker(id: WorkerId, state: WorkerState, detail?: string) {
    setProgress(previous => ({ ...previous, [id]: { state, detail } }));
  }

  function blockFollowing(id: WorkerId) {
    for (const worker of workers.slice(workers.findIndex(worker => worker.id === id) + 1)) {
      updateWorker(worker.id, 'Blocked');
    }
  }

  async function runTeam() {
    if (activeRun.current) return;

    const controller = new AbortController();
    const { signal } = controller;
    activeRun.current = controller;
    setBusy(true);
    setProgress(initialProgress);
    let stage: WorkerId = 'assessment';

    try {
      updateWorker(stage, 'Running');
      setNotice('Assessing the synthetic BTC snapshot.');
      const run = await submit<ResearchRun>('/api/research/btc', {
        snapshot: fixture,
        mode: 'replay',
        sourceLabel: 'Synthetic team workflow',
      }, signal);
      if (signal.aborted) return;
      if (!run.id || run.ordersEnabled !== false || run.assessment?.real_orders_enabled !== false) {
        throw new Error('The assessment did not return a valid paper result.');
      }
      setHistoryRevision(revision => revision + 1);

      const candidate = run.assessment.selected;
      if (run.assessment.status !== 'PAPER_CANDIDATE' || !candidate) {
        updateWorker(stage, 'Complete', run.assessment.reason);
        blockFollowing(stage);
        setNotice('Replay and settlement require a saved paper candidate. The assessment ended without one.');
        return;
      }
      updateWorker(stage, 'Complete', `Saved ${candidate.side} paper candidate · Run ${run.id.slice(0, 8)}`);

      stage = 'replay';
      updateWorker(stage, 'Running');
      setNotice('Replaying the candidate snapshot alongside a later observation.');
      const replay = await submit<ReplayResult>('/api/research/replay', { snapshots: replayDataset }, signal);
      if (signal.aborted) return;
      if (replay.ordersEnabled !== false || replay.rows?.length !== replayDataset.length || !replay.counts) {
        throw new Error('The replay did not return an assessment for each snapshot.');
      }
      if (replay.engineVersion !== run.engineVersion || replay.configVersion !== run.configVersion) {
        throw new Error('The strategy or configuration changed during the run. Start a new team run.');
      }
      updateWorker(stage, 'Complete', `${replay.rows.length} snapshots · Candidates ${replay.counts.PAPER_CANDIDATE} · No edge ${replay.counts.NO_EDGE} · Skipped ${replay.counts.SKIP}`);
      const confirmed = replay.rows.some(row => row.capturedAt === run.capturedAt &&
        row.status === 'PAPER_CANDIDATE' && row.side === candidate.side);
      if (!confirmed) {
        blockFollowing(stage);
        setNotice('Settlement requires the same paper candidate in both the assessment and replay.');
        return;
      }

      stage = 'settlement';
      updateWorker(stage, 'Running');
      setNotice('Settling one hypothetical contract from the saved assessment.');
      const request: PaperSimulationRequest = {
        requestId: crypto.randomUUID(),
        source: 'saved-run',
        runId: run.id,
        contracts: 1,
        openingBrtiAverage: fixture.market.priceToBeat,
        closingBrtiAverage: fixture.market.priceToBeat + 100,
      };
      const { simulation } = await submit<{ simulation: PaperSimulation }>('/api/research/simulations', request, signal);
      if (signal.aborted) return;
      if (simulation?.runId !== run.id || simulation.ordersEnabled !== false || !Number.isFinite(simulation.pnlUsd)) {
        throw new Error('The settlement did not return a valid result for the saved assessment.');
      }
      updateWorker(stage, 'Complete', `${simulation.outcome} settled · ${usd.format(simulation.pnlUsd)} simulated P&L`);
      setNotice('Synthetic team run complete. The assessment and simulated settlement are saved.');
    } catch (error) {
      if (signal.aborted) return;
      updateWorker(stage, 'Failed', error instanceof Error ? error.message : 'The worker request failed.');
      blockFollowing(stage);
      const worker = workers.find(worker => worker.id === stage);
      setNotice(`The team run stopped during ${worker?.title.toLowerCase()}.`);
    } finally {
      if (activeRun.current === controller) {
        activeRun.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <div className="research-workspace">
      <section className="insight-panel research-form" aria-labelledby="research-team-heading">
        <h2 id="research-team-heading">Research team</h2>
        <p>Start a run to see how the workers pass a synthetic BTC observation from assessment to replay and paper settlement.</p>
        <button className="primary" type="button" onClick={runTeam} disabled={busy}>
          {busy ? 'Running synthetic team…' : 'Run synthetic team'}
        </button>
        <p className="workspace-notice" role="status">{notice}</p>
        <div className={styles.progress}>
          <span>{completed} of {workers.length} stages complete</span>
          <progress max={workers.length} value={completed} aria-label="Completed research stages"/>
        </div>
        <ol className={styles.workers} role="list" aria-label="Research workers">
          {workers.map(({ id, title, href, description }) => (
            <li className={styles.worker} key={id}>
              <h3><Link href={href}>{title}</Link></h3>
              <p>{description}</p>
              <p>
                <strong className={styles.state} data-state={progress[id].state}>{progress[id].state}</strong>
                {progress[id].detail ? <> · {progress[id].detail}</> : null}
              </p>
            </li>
          ))}
        </ol>
        <p className="micro-note">The settlement assumes a full fill using the recorded ask. Results illustrate the workflow with synthetic data.</p>
      </section>
      <RunHistory revision={historyRevision}/>
    </div>
  );
}
