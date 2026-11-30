'use client';

import { useRef, useState, type FormEvent } from 'react';
import fixture from '@/lib/btc-demo.json';
import type { ReplayResult, ReplayStatus } from '@/lib/research-types';

const statusLabels: Record<ReplayStatus, string> = {
  PAPER_CANDIDATE: 'Paper candidate',
  NO_EDGE: 'No edge',
  SKIP: 'Skipped',
};
const maxFileBytes = 500 * 1024;
const example = [
  { ...fixture, capturedAt: '2026-11-07T20:35:00Z' },
  fixture,
  {
    ...fixture, capturedAt: '2026-11-07T20:34:05Z',
    reference: { ...fixture.reference, observedAt: '2026-11-07T20:34:05Z', price: fixture.market.priceToBeat },
  },
];

export default function ReplayWorkspace() {
  const [raw, setRaw] = useState('');
  const [result, setResult] = useState<ReplayResult | null>(null);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const editId = useRef(0);
  const selected = result?.rows[step];

  function changeInput(text: string) {
    editId.current++;
    setRaw(text);
    setResult(null);
    setNotice('');
  }

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const revision = editId.current;
    setBusy(true);
    setResult(null);
    setNotice('Replaying snapshots…');
    try {
      if (new TextEncoder().encode(raw).length > maxFileBytes) throw Error('Dataset exceeds 500 KB.');
      if (!Array.isArray(JSON.parse(raw))) throw Error('Use a JSON array of BTC snapshots.');
      const response = await fetch('/api/research/replay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"snapshots":' + raw + '}',
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || 'Replay failed.');
      if (revision === editId.current) {
        setStep(0);
        setResult(data);
        setNotice('Replay complete.');
      }
    } catch (error) {
      if (revision === editId.current) {
        setNotice(error instanceof SyntaxError ? 'The dataset contains invalid JSON.' : error instanceof Error ? error.message : 'Replay failed.');
      }
    } finally {
      setBusy(false);
    }
  }

  function exportReport() {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'polybot-private-btc-replay.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <div className="research-workspace">
    <div className="research-intro">
      <h2>BTC snapshot playback</h2>
      <p>Replay up to 40 snapshots in capture order. Each assessment uses the market data and clock recorded in that snapshot.</p>
    </div>
    <form className="insight-panel research-form" onSubmit={run}>
      <div className="research-form-top">
        <h3>Replay dataset</h3>
        <button type="button" className="secondary" disabled={busy} onClick={() => changeInput(JSON.stringify(example, null, 2))}>Load synthetic replay</button>
      </div>
      <label>Choose dataset JSON
        <input type="file" accept=".json,application/json" disabled={busy} onChange={async event => {
          const file = event.target.files?.[0];
          if (!file) return;
          changeInput('');
          const revision = editId.current;
          if (file.size > maxFileBytes) { setNotice('Dataset exceeds 500 KB.'); return; }
          try {
            const text = await file.text();
            if (revision === editId.current) changeInput(text);
          } catch {
            if (revision === editId.current) setNotice('Could not read the dataset file.');
          }
        }}/>
      </label>
      <label>Snapshot array JSON
        <textarea rows={9} spellCheck={false} value={raw} disabled={busy} onChange={event => changeInput(event.target.value)}/>
      </label>
      <button className="primary" disabled={busy || !raw.trim()}>{busy ? 'Replaying…' : 'Run snapshot replay'}</button>
      <p role="status" className="workspace-notice">{notice}</p>
    </form>
    {result && selected && <section className="insight-panel" aria-labelledby="btc-replay-results">
      <div className="research-form-top">
        <h3 id="btc-replay-results">Playback results</h3>
        <button className="secondary" onClick={exportReport}>Export replay report</button>
      </div>
      <div className="replay-counts">
        {(Object.entries(statusLabels) as Array<[ReplayStatus, string]>).map(([status, label]) => <div key={status}>
          <span>{label}</span><meter min={0} max={result.rows.length} value={result.counts[status]} aria-label={label}/><strong>{result.counts[status]}</strong>
        </div>)}
      </div>
      <div className="chart-shell">
        <label className="keyboard-label">Inspect snapshot {step + 1} of {result.rows.length}
          <input type="range" min={0} max={result.rows.length - 1} value={step}
            aria-valuetext={statusLabels[selected.status] + ' · ' + selected.capturedAt}
            onChange={event => setStep(Number(event.target.value))}/>
        </label>
        <p><strong>{statusLabels[selected.status]}</strong> · <time dateTime={selected.capturedAt}>{selected.capturedAt}</time></p>
        <p>{selected.market}</p>
        <p>{selected.reason}</p>
        {selected.side && <p>{selected.side} · Estimated net edge per contract {selected.netEdgeEstimate?.toFixed(4)}</p>}
      </div>
      <p className="micro-note">The report uses supplied observations. Fill rates and returns require separate execution and settlement records. Export the report to keep the results and engine fingerprints.</p>
    </section>}
  </div>;
}
