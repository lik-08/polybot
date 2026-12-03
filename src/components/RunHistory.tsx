'use client';
import {useState} from 'react';
import Link from 'next/link';
import type {ResearchRun} from '@/lib/research-types';

export function RunDetails({run}: {run: ResearchRun}) {
  const age = run.snapshotAgeSeconds;
  const ageLabel = age == null ? 'Unknown' : age < 0 ? `${Math.abs(age).toFixed(1)} s after evaluation` : `${age.toFixed(1)} s`;
  const assessment = run.assessment;
  const candidate = assessment.status === 'PAPER_CANDIDATE' ? assessment.selected : null;
  const label = candidate ? 'Paper candidate' : assessment.status === 'SKIP' ? 'Data check failed' : 'No trade';
  const ask = candidate?.ask;
  const price = typeof ask === 'number' && Number.isFinite(ask) && ask > 0 && ask < 1 ? '$' + ask.toFixed(4) : 'Unavailable';
  const edge = candidate?.net_edge_per_contract_estimate;
  const edgeLabel = typeof edge === 'number' && Number.isFinite(edge) ? '$' + edge.toFixed(4) : 'Unavailable';
  return <section className="insight-panel run-result" aria-label="Assessment result">
    <div role="status">
      <div className="research-form-top"><h3>{label}</h3><span className="demo-tag">{run.mode==='replay'?'HISTORICAL REPLAY':'SAVED SNAPSHOT · NOT LIVE'}</span></div>
      <p>{assessment.reason}</p>
    </div>
    {candidate && <>
      <dl className="run-facts">
        <div><dt>Hypothetical side</dt><dd>{candidate.side}</dd></div>
        <div><dt>Snapshot ask per contract</dt><dd>{price}</dd></div>
        <div><dt>Estimated edge after modeled costs</dt><dd>{edgeLabel}</dd></div>
        <div><dt>Snapshot captured at</dt><dd>{run.capturedAt || 'Unknown'}</dd></div>
      </dl>
      <p className="micro-note">The ask came from a saved snapshot. It is not a current price or a simulated fill. The edge estimate is unvalidated.</p>
      <div className="workspace-actions">
        <Link className="secondary" href={'/simulated-trading?run='+encodeURIComponent(run.id)}>Simulate settlement</Link>
      </div>
    </>}
    <details><summary>Timing and source</summary>
      <dl className="run-facts"><div><dt>Source (unverified)</dt><dd>{run.sourceLabel}</dd></div><div><dt>Captured at</dt><dd>{run.capturedAt||'Unknown'}</dd></div><div><dt>Evaluation clock</dt><dd>{run.evaluatedAt}</dd></div><div><dt>Recorded at</dt><dd>{run.createdAt}</dd></div><div><dt>Snapshot age at evaluation</dt><dd>{ageLabel}</dd></div></dl>
    </details>
    <details><summary>Provenance and full result</summary><p>Input SHA-256: <code>{run.inputHash}</code></p><p>Strategy SHA-256: <code>{run.engineVersion}</code></p><p>Configuration SHA-256: <code>{run.configVersion}</code></p><pre>{JSON.stringify(run,null,2)}</pre></details>
    <p className="micro-note">Live orders disabled · No verified settlement · This assessment is not a backtest or profitability evidence.</p>
  </section>;
}

export default function RunHistory({revision=0}: {revision?: number}) {
  const [runs,setRuns]=useState<ResearchRun[]>([]),[selected,setSelected]=useState<ResearchRun|null>(null);
  const [notice,setNotice]=useState('History is loaded only when requested.'),[busy,setBusy]=useState(false);
  const [loadedRevision,setLoadedRevision]=useState(-1);
  async function refresh() {
    setBusy(true);
    try {
      const response=await fetch('/api/research/runs',{cache:'no-store'}),data=await response.json();
      if(!response.ok)throw Error(data.error||'Could not load history.');
      setRuns(data.runs);setLoadedRevision(revision);setNotice(data.runs.length?`Showing ${data.runs.length} most recent saved assessments.`:'No saved assessments yet.');
    } catch(error) {setNotice(error instanceof Error?error.message:'Could not load history.');}
    finally {setBusy(false);}
  }
  return <section className="insight-panel research-history"><div className="research-form-top"><h3>Research run history</h3><button className="secondary" onClick={refresh} disabled={busy}>{busy?'Loading…':'Refresh history'}</button></div><p role="status">{notice}</p>
    {revision>0&&loadedRevision!==revision&&<p>A new assessment was saved. Refresh to include it.</p>}
    {runs.length>0&&<div className="table-scroll"><table><thead><tr><th>Recorded</th><th>Source</th><th>Mode</th><th>Result</th><th>Details</th></tr></thead><tbody>{runs.map(run=><tr key={run.id}><td>{new Date(run.createdAt).toLocaleString()}</td><td>{run.sourceLabel}</td><td>{run.mode==='replay'?'Historical replay':'Current-time check'}</td><td>{run.assessment.status}</td><td><button className="secondary" onClick={()=>setSelected(run)}>Inspect run {run.id.slice(0,8)}</button></td></tr>)}</tbody></table></div>}
    {selected&&<RunDetails run={selected}/>}
  </section>;
}
