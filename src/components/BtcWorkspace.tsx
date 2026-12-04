'use client';
import {useId, useRef, useState, type FormEvent} from 'react';
import fixture from '@/lib/btc-demo.json';
import type {ResearchRun} from '@/lib/research-types';
import RunHistory, {RunDetails} from './RunHistory';
import BtcChart from './BtcChart';

export default function BtcWorkspace() {
  const [raw,setRaw]=useState(''),[sourceLabel,setSourceLabel]=useState('Manual snapshot');
  const [mode,setMode]=useState<'current'|'replay'>('current');
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[run,setRun]=useState<ResearchRun|null>(null);
  const [revision,setRevision]=useState(0);
  const inputVersion=useRef(0);
  const snapshotFieldId=useId();
  function edit() { inputVersion.current++; setRun(null); setNotice(''); }
  async function assess(event: FormEvent) {
    event.preventDefault();
    const version=inputVersion.current;
    setBusy(true); setRun(null); setNotice('Assessing snapshot…');
    try {
      if(new TextEncoder().encode(raw).length>500*1024)throw Error('Snapshot exceeds 500 KB.');
      const snapshot=JSON.parse(raw, (_key, value) => {
        if (typeof value === 'number' && !Number.isFinite(value)) throw Error('Snapshot numbers must be finite.');
        return value;
      });
      const response=await fetch('/api/research/btc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({snapshot,sourceLabel,mode})});
      const data=await response.json();
      if(!response.ok)throw Error(data.error || 'Assessment failed.');
      setRevision(value=>value+1);
      if(version===inputVersion.current){setRun(data);setNotice('Assessment saved to research history.');}
    } catch(error) { if(version===inputVersion.current)setNotice(error instanceof SyntaxError?'Invalid JSON. Paste the snapshot object, not the connector wrapper.':error instanceof Error?error.message:'Assessment failed.'); }
    finally {setBusy(false);}
  }
  return <div className="research-workspace">
    <div className="research-intro"><span className="eyebrow">BTC / POLYMARKET US</span><h2>Inspect the evidence. Replay the decision.</h2><p>Assess a saved terminal snapshot with the existing research engine. No market feed, account or execution service is connected.</p></div>
    <BtcChart raw={raw} sourceLabel={sourceLabel}/>
    <form onSubmit={assess} className="insight-panel research-form">
      <div className="research-form-top"><h3>Saved snapshot</h3><button className="secondary" type="button" disabled={busy} onClick={()=>{edit();setRaw(JSON.stringify(fixture,null,2));setSourceLabel('Synthetic demo fixture');setMode('replay');}}>Load synthetic example</button></div>
      <label>Source label<input required maxLength={120} value={sourceLabel} disabled={busy} onChange={event=>{edit();setSourceLabel(event.target.value);}}/></label>
      <label>Open snapshot JSON<input type="file" accept=".json,application/json" disabled={busy} onChange={async event=>{
        const file=event.target.files?.[0];if(!file)return;
        edit();setRaw('');const version=inputVersion.current;
        if(file.size>500*1024){setNotice('Snapshot exceeds 500 KB.');return;}
        try{const text=await file.text();if(version===inputVersion.current){setRaw(text);setSourceLabel('Imported snapshot');setMode('current');}}
        catch{setNotice('Unable to read this file.');}
      }}/></label>
      <label htmlFor={snapshotFieldId}>Snapshot JSON</label><textarea id={snapshotFieldId} className="snapshot-json-field" rows={10} spellCheck={false} value={raw} disabled={busy} placeholder={'{"capturedAt":"…","market":{…},"reference":{…},"quotes":{…},"chart":{…},"recentCandles":[…]}'} onChange={event=>{edit();setRaw(event.target.value);}}/>
      <label>Evaluation clock<select value={mode} disabled={busy} onChange={event=>{edit();setMode(event.target.value as 'current'|'replay');}}><option value="current">Current time — stale snapshots return SKIP</option><option value="replay">Historical replay — evaluate at capturedAt</option></select></label>
      <p className="mode-explanation">{mode==='replay'?'HISTORICAL REPLAY: uses the snapshot’s recorded time. A paper candidate is a hypothetical historical assessment, never a current signal.':'CURRENT-TIME CHECK: existing freshness checks apply. A saved file usually becomes stale within seconds; it is not a live feed.'}</p>
      <p className="micro-note">Polybot stores the snapshot and its assessment on the server. Source labels and timestamps come from the submitted data. Keep credentials and unrelated personal data out of snapshots.</p>
      <button className="primary" disabled={busy || !raw.trim()}>{busy?'Assessing…':'Assess snapshot'}</button>
      <p role="status" aria-live="polite" className="workspace-notice">{notice}</p>
    </form>
    {run&&<RunDetails run={run}/>}
    <RunHistory revision={revision}/>
  </div>;
}
