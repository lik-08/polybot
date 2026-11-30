'use client';

import { useState } from 'react';
import { dollars } from '@/lib/demo';

export default function ContributionPlanner() {
  const [weekly, setWeekly] = useState('50');
  const [extra, setExtra] = useState('0');
  const [weeks, setWeeks] = useState(52);
  const weeklyCents = Math.round(Number(weekly) * 100);
  const extraCents = Math.round(Number(extra) * 100);
  const baseline = weeklyCents * weeks;
  const scenario = baseline + extraCents;
  const scale = Math.max(1, scenario);

  return <section className="insight-panel contribution-planner" aria-labelledby="contribution-heading">
    <h2 id="contribution-heading">Contribution planner</h2>
    <p>Compare your weekly plan with one optional extra contribution.</p>
    <div className="planner-controls">
      <label>Weekly amount (USD)
        <input type="number" min="0" max="100000" step="0.01" inputMode="decimal" value={weekly}
          onChange={event => {
            if (event.target.value === '' || event.target.validity.valid) setWeekly(event.target.value);
          }}/>
      </label>
      <label>Number of weeks
        <select value={weeks} onChange={event => setWeeks(Number(event.target.value))}>
          <option value={4}>4 weeks</option><option value={13}>13 weeks</option>
          <option value={26}>26 weeks</option><option value={52}>52 weeks</option>
        </select>
      </label>
      <label>One-time extra (USD)
        <input type="number" min="0" max="1000000" step="0.01" inputMode="decimal" value={extra}
          onChange={event => {
            if (event.target.value === '' || event.target.validity.valid) setExtra(event.target.value);
          }}/>
      </label>
    </div>
    <div className="planner-comparison">
      <div><span>Weekly plan</span><strong>{dollars(baseline / 100)}</strong></div>
      <meter aria-label="Weekly plan contributions" min={0} max={scale} value={baseline}/>
      <div><span>With the extra contribution</span><strong>{dollars(scenario / 100)}</strong></div>
      <meter aria-label="Contributions with extra" min={0} max={scale} value={scenario}/>
    </div>
    <p className="micro-note">Totals show planned cash contributions and assume zero market return. They do not change your Step balance or create a transaction.</p>
  </section>;
}
