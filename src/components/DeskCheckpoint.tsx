'use client';

import { useState } from 'react';
import { Shield } from 'lucide-react';
import styles from './DeskCheckpoint.module.css';

type Receipt = {
  schemaVersion: 1; available: boolean; mode: 'paper-only'; readOnly: true; ordersEnabled: false;
  processState: 'unknown'; checkedAt: string; recordedAt: string; recordedState: string;
  revision: number; captures: number; observations: number; paperAccount: string; reason: string | null;
};

function timestamp(value: string) {
  return <time dateTime={value}>{new Date(value).toLocaleString('en-US', {
    timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'medium'
  })} ET</time>;
}

export default function DeskCheckpoint() {
  const [data, setData] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function check() {
    if (busy) return;
    setBusy(true);
    setData(null);
    setFailed(false);
    try {
      const response = await fetch('/api/research/desk-checkpoint', {
        method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) throw Error();
      const result: Receipt = await response.json();
      if (result.schemaVersion !== 1 || result.mode !== 'paper-only' || result.readOnly !== true ||
          result.ordersEnabled !== false || result.processState !== 'unknown') throw Error();
      setData(result);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <section className={styles.panel} aria-labelledby="desk-title">
    <header className={styles.row}>
      <div>
        <div className="eyebrow">LOCAL RESEARCH · READ ONLY</div>
        <h2 id="desk-title">Quant workstation</h2>
      </div>
      <strong className={styles.lock}><Shield size={18} aria-hidden="true"/> NO TRADE</strong>
    </header>
    <p>Paper only. Orders disabled. Current process unknown.</p>
    <div className={styles.receipt} role="status" aria-live="polite" aria-atomic="true">
      {data?.available ? <>
        <p><strong>Last recorded state — {data.recordedState}</strong> · {timestamp(data.recordedAt)}</p>
        <dl>
          <div><dt>Revision</dt><dd>{data.revision}</dd></div>
          <div><dt>Captures</dt><dd>{data.captures}</dd></div>
          <div><dt>Observations</dt><dd>{data.observations}</dd></div>
          <div><dt>Paper account</dt><dd>{data.paperAccount === 'present' ? 'Recorded' : 'Not initialized'}</dd></div>
        </dl>
      </> : <p>{busy ? 'Reading the saved checkpoint…' : data?.reason ||
        (failed ? 'Checkpoint unavailable. Try again from the local workspace.' :
          'Check the last saved state on this computer. This does not start a research run.')}</p>}
      {data && <small>Checked {timestamp(data.checkedAt)}</small>}
    </div>
    <button className="secondary" type="button" disabled={busy} onClick={check}>
      {busy ? 'Checking…' : 'Check saved checkpoint'}
    </button>
  </section>;
}
