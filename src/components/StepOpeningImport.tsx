'use client';

import { useRef, useState, type FormEvent } from 'react';
import { dollars } from '@/lib/demo';
import { analyzeOpening, type OpeningSnapshot } from '@/lib/opening.mjs';
import { parseStepOpeningCsv, STEP_CSV_HEADER, STEP_CSV_LIMIT } from '@/lib/step-opening.mjs';

function formatMoney(value: number | null) {
  return value === null ? 'Unknown' : dollars(value);
}

export default function StepOpeningImport({
  onApply,
  current,
}: {
  onApply: (snapshot: OpeningSnapshot) => void;
  current: OpeningSnapshot;
}) {
  const [csv, setCsv] = useState('');
  const [reviewed, setReviewed] = useState<{ snapshot: OpeningSnapshot; base: OpeningSnapshot } | null>(null);
  const [message, setMessage] = useState('');
  const [reading, setReading] = useState(false);
  const fileRevision = useRef(0);
  const preview = reviewed?.base === current ? reviewed.snapshot : null;
  const report = preview ? analyzeOpening(preview) : null;

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    try {
      const snapshot = parseStepOpeningCsv(csv, {
        asOfDate: String(fields.get('statement-date') ?? ''),
        reportedAccountValue: String(fields.get('account-value') ?? ''),
        cash: String(fields.get('investment-cash') ?? ''),
      });
      setReviewed({ snapshot, base: current });
      setMessage('Compare the preview with your statement before applying.');
    } catch (error) {
      setReviewed(null);
      setMessage(error instanceof Error ? error.message : 'Unable to read the CSV.');
    }
  }

  async function loadFile(file: File) {
    const revision = ++fileRevision.current;
    setReviewed(null);
    setCsv('');
    if (file.size > STEP_CSV_LIMIT) {
      setReading(false);
      setMessage('CSV exceeds 512 KB.');
      return;
    }
    setReading(true);
    setMessage('Reading CSV on this device…');
    try {
      const text = await file.text();
      if (revision !== fileRevision.current) return;
      setCsv(text);
      setMessage('CSV loaded. Enter the statement totals and select Review Step holdings.');
    } catch {
      if (revision === fileRevision.current) setMessage('Unable to read the CSV.');
    } finally {
      if (revision === fileRevision.current) setReading(false);
    }
  }

  return (
    <section className="insight-panel" aria-labelledby="step-import-heading">
      <h2 id="step-import-heading">Import Step holdings</h2>
      <p>Copy your statement into the Polybot CSV template. Enter numbers without currency symbols or thousands separators. Leave unconfirmed fields blank.</p>
      <p><a href="/examples/step-holdings-template.csv" download>Download CSV template</a></p>
      <form onSubmit={review} onChange={() => setReviewed(null)} autoComplete="off">
        <div className="ledger-form">
          <label>Statement date<input name="statement-date" type="date" /></label>
          <label>Reported investment account value (USD)<input name="account-value" inputMode="decimal" maxLength={40} /></label>
          <label>Confirmed investment cash (USD)<input name="investment-cash" inputMode="decimal" maxLength={40} /></label>
        </div>
        <label className="opening-file">Choose a completed CSV<input type="file" accept=".csv,text/csv" onChange={event => {
          const file = event.target.files?.[0];
          if (file) void loadFile(file);
        }} /></label>
        <label className="opening-json">Or paste CSV<textarea
          rows={5}
          spellCheck={false}
          maxLength={STEP_CSV_LIMIT}
          placeholder={STEP_CSV_HEADER}
          value={csv}
          onChange={event => {
            fileRevision.current++;
            setReading(false);
            setMessage('');
            setCsv(event.target.value);
          }}
        /></label>
        <button className="primary" type="submit" disabled={reading || !csv.trim()}>Review Step holdings</button>
      </form>
      <p className="workspace-notice" role="status">{message}</p>
      {reviewed && !preview && <p>Opening snapshot changed. Review this import again before applying it.</p>}
      {preview && report && (
        <div className="review-box" aria-label="Step import preview">
          <h3>{report.reconciled ? 'Dollar totals reconcile' : 'Reconciliation incomplete'}</h3>
          <p>{preview.asOfDate || 'Date unknown'} · Reported value {formatMoney(preview.reportedAccountValue)} · Confirmed cash {formatMoney(preview.cash)} · Unexplained difference {formatMoney(report.unreconciled)}</p>
          {report.missing.length > 0 && <p>{report.missing.join(' · ')}</p>}
          <div className="table-scroll">
            <table>
              <caption className="workspace-explanation">Holdings from the CSV</caption>
              <thead><tr><th scope="col">Ticker</th><th scope="col">Shares</th><th scope="col">Statement value</th><th scope="col">Total cost basis</th></tr></thead>
              <tbody>{preview.holdings.map(holding => <tr key={holding.symbol}>
                <th scope="row">{holding.symbol}</th>
                <td>{holding.quantity ?? 'Unknown'}</td>
                <td>{formatMoney(holding.displayedValue)}</td>
                <td>{formatMoney(holding.costBasis)}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <p>Applying replaces the current opening snapshot. Export the current snapshot first if you want to keep it.</p>
          <button className="primary" onClick={() => {
            onApply(preview);
            setReviewed(null);
            setMessage('Step holdings applied. Export a private snapshot to keep a backup.');
          }}>Apply Step snapshot</button>{' '}
          <button className="secondary" onClick={() => { setReviewed(null); setMessage('Review cancelled.'); }}>Cancel Step review</button>
        </div>
      )}
    </section>
  );
}
