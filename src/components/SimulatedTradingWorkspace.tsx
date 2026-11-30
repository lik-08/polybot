'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ResearchRun } from '@/lib/research-types';
import type { PaperSimulation, PaperSimulationRequest } from '@/lib/simulated-trading-types';
import styles from './SimulatedTradingWorkspace.module.css';

const endpoint = '/api/research/simulations';
const money = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: 4, maximumFractionDigits: 4,
});
const brti = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 8,
});

async function requestJson<T>(path: string, failure: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...options });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw Error(typeof data?.error === 'string' ? data.error : failure);
  return data;
}

function isPaperCandidate(run?: ResearchRun) {
  return run?.ordersEnabled === false && run.assessment?.real_orders_enabled === false
    && run.assessment.status === 'PAPER_CANDIDATE' && Boolean(run.assessment.selected);
}

function exportSimulation(simulation: PaperSimulation) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(simulation, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'polybot-paper-settlement-' + simulation.id + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function PaperResult({ simulation }: { simulation: PaperSimulation }) {
  return <section className="insight-panel run-result" aria-labelledby="paper-result-heading">
    <div className="research-form-top">
      <h3 id="paper-result-heading">Paper settlement result</h3>
      <button type="button" className="secondary" onClick={() => exportSimulation(simulation)}>Export settlement report</button>
    </div>
    <p><strong>{simulation.outcome} settled.</strong> The simulated {simulation.side} position {simulation.wins ? 'won' : 'lost'}.</p>
    <div className="ledger-metrics">
      <div><span>Simulated profit or loss</span><strong className={simulation.pnlUsd < 0 ? 'negative' : 'positive'}>{money.format(simulation.pnlUsd)}</strong></div>
      <div><span>Payout</span><strong>{money.format(simulation.payoutUsd)}</strong></div>
      <div><span>Entry cost</span><strong>{money.format(simulation.entryCostUsd)}</strong></div>
      <div><span>Fees and slippage</span><strong>{money.format(simulation.feeUsd + simulation.slippageUsd)}</strong></div>
    </div>
    <dl className="run-facts">
      <div><dt>Market</dt><dd>{simulation.market}</dd></div>
      <div><dt>Candidate source</dt><dd>{simulation.sourceLabel}</dd></div>
      <div><dt>Entry ask per contract</dt><dd>{money.format(simulation.entryAsk)}</dd></div>
      <div><dt>Contracts</dt><dd>{simulation.contracts}</dd></div>
      <div><dt>Modeled fee</dt><dd>{money.format(simulation.feeUsd)}</dd></div>
      <div><dt>Assumed slippage</dt><dd>{money.format(simulation.slippageUsd)}</dd></div>
      <div><dt>Supplied opening BRTI average</dt><dd>{brti.format(simulation.openingBrtiAverage)}</dd></div>
      <div><dt>Supplied closing BRTI average</dt><dd>{brti.format(simulation.closingBrtiAverage)}</dd></div>
      <div><dt>Snapshot captured</dt><dd>{simulation.capturedAt ? <time dateTime={simulation.capturedAt}>{new Date(simulation.capturedAt).toLocaleString()}</time> : 'Unknown'}</dd></div>
      <div><dt>Saved assessment</dt><dd>{simulation.runId || 'Synthetic example'}</dd></div>
    </dl>
    <p className="micro-note">The settlement follows a full-fill assumption and the supplied BRTI averages. Independent evidence is needed to verify the outcome.</p>
  </section>;
}

export default function SimulatedTradingWorkspace({ initialRunId }: { initialRunId: string }) {
  const [source, setSource] = useState<PaperSimulationRequest['source']>(initialRunId ? 'saved-run' : 'example');
  const [runId, setRunId] = useState(initialRunId);
  const [candidates, setCandidates] = useState<ResearchRun[] | null>(null);
  const [candidateError, setCandidateError] = useState('');
  const [candidateRevision, setCandidateRevision] = useState(0);
  const [contracts, setContracts] = useState('1');
  const [opening, setOpening] = useState('');
  const [closing, setClosing] = useState('');
  const [saving, setSaving] = useState(false);
  const [lastCompletedDraft, setLastCompletedDraft] = useState('');
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<PaperSimulation | null>(null);
  const [history, setHistory] = useState<PaperSimulation[] | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const writing = useRef(false);
  const pendingRequests = useRef(new Map<string, string>());
  const completedDraft = useRef('');

  useEffect(() => {
    if (source !== 'saved-run') return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    requestJson<{ runs: ResearchRun[] }>('/api/research/runs', 'Could not load saved BTC candidates.', options)
      .then(async ({ runs }) => {
        if (controller.signal.aborted) return;
        const eligible = runs.filter(isPaperCandidate);
        let linkedError = '';
        if (initialRunId && !eligible.some(run => run.id === initialRunId)) {
          try {
            const { run } = await requestJson<{ run: ResearchRun }>(
              '/api/research/runs?run=' + encodeURIComponent(initialRunId),
              'Could not load the linked BTC assessment.',
              options,
            );
            if (run?.id === initialRunId && isPaperCandidate(run)) eligible.unshift(run);
            else linkedError = 'The linked assessment has no paper candidate. Choose a saved candidate.';
          } catch (error) {
            linkedError = error instanceof Error ? error.message : 'Could not load the linked BTC assessment.';
          }
        }
        if (controller.signal.aborted) return;
        setCandidates(eligible);
        setCandidateError(linkedError);
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        setCandidates([]);
        setCandidateError(error instanceof Error ? error.message : 'Could not load saved BTC candidates.');
      });
    return () => controller.abort();
  }, [source, candidateRevision, initialRunId]);

  const selectedCandidate = candidates?.find(candidate => candidate.id === runId);
  const amounts = { contracts: Number(contracts), openingBrtiAverage: Number(opening), closingBrtiAverage: Number(closing) };
  const draft = source === 'saved-run'
    ? { ...amounts, source: 'saved-run' as const, runId }
    : { ...amounts, source: 'example' as const };
  const draftKey = JSON.stringify(draft);
  const valid = Number.isSafeInteger(amounts.contracts) && amounts.contracts >= 1
    && Number.isFinite(amounts.openingBrtiAverage) && amounts.openingBrtiAverage > 0
    && Number.isFinite(amounts.closingBrtiAverage) && amounts.closingBrtiAverage > 0
    && (source === 'example' || Boolean(selectedCandidate));
  const completed = draftKey === lastCompletedDraft;

  function changeSource(next: PaperSimulationRequest['source']) {
    setSource(next);
    setNotice('');
    if (next === 'saved-run' && source !== next) {
      setCandidates(null);
      setCandidateError('');
    }
  }

  function loadExample() {
    changeSource('example');
    setContracts('1');
    setOpening('75000');
    setClosing('75100');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (writing.current || historyBusy || !valid || draftKey === completedDraft.current) return;

    writing.current = true;
    setSaving(true);
    setNotice('Calculating paper settlement…');
    try {
      const requestId = pendingRequests.current.get(draftKey) ?? crypto.randomUUID();
      pendingRequests.current.set(draftKey, requestId);
      const payload: PaperSimulationRequest = { ...draft, requestId };
      const { simulation } = await requestJson<{ simulation: PaperSimulation }>(endpoint, 'Could not calculate settlement.', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!simulation) throw Error('The settlement response was incomplete. Try again.');
      completedDraft.current = draftKey;
      setLastCompletedDraft(draftKey);
      pendingRequests.current.delete(draftKey);
      setResult(simulation);
      setHistory(records => records && [simulation, ...records.filter(record => record.id !== simulation.id)]);
      setNotice('Paper settlement saved.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not calculate settlement.');
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  async function refreshHistory() {
    if (writing.current || historyBusy) return;
    setHistoryBusy(true);
    setHistoryError('');
    try {
      const data = await requestJson<{ runs: PaperSimulation[] }>(endpoint, 'Could not load settlement history.');
      if (!Array.isArray(data.runs)) throw Error('The history response was incomplete. Try refreshing.');
      setHistory(data.runs);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : 'Could not load settlement history.');
    } finally {
      setHistoryBusy(false);
    }
  }

  return <div className="research-workspace">
    <div className="research-intro">
      <h2>BTC paper settlement</h2>
      <p>See how a saved BTC candidate would settle with an assumed fill and the reference averages you provide.</p>
    </div>
    <form className="insight-panel research-form" onSubmit={submit}>
      <div className="research-form-top">
        <h3>Settlement scenario</h3>
        <button type="button" className="secondary" disabled={saving} onClick={loadExample}>Load synthetic scenario</button>
      </div>
      <label>Scenario source
        <select value={source} disabled={saving} onChange={event => changeSource(event.target.value as PaperSimulationRequest['source'])}>
          <option value="example">Synthetic example</option>
          <option value="saved-run">Saved BTC candidate</option>
        </select>
      </label>
      {source === 'saved-run' && <>
        <label>BTC candidate
          <select value={selectedCandidate?.id ?? ''} disabled={saving || candidates === null} onChange={event => { setRunId(event.target.value); setNotice(''); }}>
            <option value="">{candidates === null ? 'Loading candidates…' : 'Choose a saved candidate'}</option>
            {candidates?.map(run => <option key={run.id} value={run.id}>{run.sourceLabel} · {run.assessment.selected?.side} · {run.capturedAt ? new Date(run.capturedAt).toLocaleString() : 'Unknown capture time'}</option>)}
          </select>
        </label>
        <div className={styles.actions}>
          <button className="secondary" type="button" disabled={saving || candidates === null} onClick={() => { setCandidates(null); setCandidateError(''); setCandidateRevision(value => value + 1); }}>Refresh candidates</button>
          <Link href="/btc">Open BTC Analysis</Link>
        </div>
        {candidateError && <p role="status">{candidateError}</p>}
        {candidates?.length === 0 && !candidateError && <p>Save a paper candidate in BTC Analysis to use it here.</p>}
      </>}
      <div className={styles.amounts}>
        <label>Contracts
          <input type="number" min={1} step={1} inputMode="numeric" required disabled={saving} value={contracts} onChange={event => setContracts(event.target.value)}/>
        </label>
        <label>Opening BRTI average (USD)
          <input type="number" min="0.01" step="any" inputMode="decimal" required disabled={saving} value={opening} onChange={event => setOpening(event.target.value)}/>
        </label>
        <label>Closing BRTI average (USD)
          <input type="number" min="0.01" step="any" inputMode="decimal" required disabled={saving} value={closing} onChange={event => setClosing(event.target.value)}/>
        </label>
      </div>
      <p className="micro-note">The model assumes a full fill at the candidate’s ask, applies modeled fees and fixed slippage, and uses the BRTI averages above to determine the outcome.</p>
      <div className={styles.actions}>
        <button className="primary" disabled={saving || historyBusy || !valid || completed}>{saving ? 'Calculating…' : 'Calculate paper settlement'}</button>
        {completed && <button className="secondary" type="button" onClick={() => { completedDraft.current = ''; setLastCompletedDraft(''); setNotice(''); }}>Start another simulation</button>}
      </div>
      <p role="status" className="workspace-notice">{notice}</p>
    </form>
    {result && <PaperResult simulation={result}/>}
    <section className="insight-panel research-history" aria-labelledby="paper-history-heading">
      <div className="research-form-top">
        <h3 id="paper-history-heading">Settlement history</h3>
        <button className="secondary" type="button" disabled={historyBusy || saving} onClick={refreshHistory}>{historyBusy ? 'Loading history…' : 'Refresh settlement history'}</button>
      </div>
      <p role="status">{historyError || (history === null ? 'Refresh to load saved paper settlements.' : history.length ? 'Export a settlement report to keep a copy.' : 'No paper settlements saved.')}</p>
      {history && history.length > 0 && <div className="table-scroll" tabIndex={0} aria-label="Paper settlement history table">
        <table>
          <thead><tr><th scope="col">Saved</th><th scope="col">Source</th><th scope="col">Position</th><th scope="col">Outcome</th><th scope="col">Profit or loss</th><th scope="col">Report</th></tr></thead>
          <tbody>{history.map(row => <tr key={row.id}>
            <td><time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleString()}</time></td>
            <td>{row.sourceLabel}</td>
            <td>{row.side} · {row.contracts}</td>
            <td>{row.outcome}</td>
            <td className={row.pnlUsd < 0 ? 'negative' : 'positive'}>{money.format(row.pnlUsd)}</td>
            <td><button type="button" className="secondary" aria-label={'Export settlement ' + row.id.slice(0, 8)} onClick={() => exportSimulation(row)}>Export</button></td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>
  </div>;
}
