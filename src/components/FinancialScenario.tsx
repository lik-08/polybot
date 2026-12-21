'use client';

import { useRef, useState, type FormEvent } from 'react';
import { calculateScenario, example, usd } from '@/lib/scenario-inputs.mjs';
import styles from './FinancialScenario.module.css';

type Field = keyof typeof example;
type Review = ReturnType<typeof calculateScenario>;
type Projection = NonNullable<Review['result']>;

function Results({ plan }: { plan: Projection }) {
  const { months, surplus, reserve, save, extra, invest, deficit } = plan;
  const allocation = [
    { label: 'Reserve', cents: reserve },
    { label: 'Goal cash', cents: save + extra },
    { label: 'Portfolio', cents: invest },
  ];
  return <>
    <div className={styles.kicker}>Goal assets · {months === 0 ? 'One-time events only' : 'After ' + months + (months === 1 ? ' month' : ' months')}</div>
    <strong className={styles.total}>{usd(plan.total)}</strong>
    <dl className={styles.balances}>
      <div><dt>Ending goal cash</dt><dd>{usd(plan.cash)}</dd></div>
      <div><dt>Ending portfolio</dt><dd>{usd(plan.portfolio)}</dd></div>
      <div><dt>Reserve · kept separate</dt><dd>{usd(plan.bufferAccumulated)}</dd></div>
    </dl>
    <p>Goal assets combine cash and portfolio. They exclude the reserve and liabilities, so they don’t measure net worth.</p>
    {plan.upfrontLiquidityWarning && <p className={styles.warning}>Upfront shortfall. The car costs more than starting cash before income or refunds arrive.</p>}
    {plan.liquidityWarning && <p className={styles.warning}>Cash runs out. The ending shortfall is {usd(-plan.cash)}. No borrowing is modeled.</p>}
    {plan.cash === 0 && <p className={styles.warning}>No goal cash remains at the end.</p>}
    {months === 0 ? <p>No monthly income, expenses or allocations apply at zero months.</p>
      : deficit > 0 ? <p className={styles.warning}>Monthly deficit of {usd(deficit)}. Cash covers expenses until exhausted. All contributions and reserve deposits pause.</p>
      : <>
        <h3>Monthly surplus <span>{usd(surplus)}</span></h3>
        {surplus > 0 && <div className={styles.bar} aria-hidden="true">
          {allocation.map(row => <span key={row.label} style={{ flexGrow: row.cents / surplus }}/>)}
        </div>}
        <dl className={styles.split}>
          {allocation.map(row => <div key={row.label}><dt>{row.label}</dt><dd>{usd(row.cents)}</dd></div>)}
        </dl>
        {extra > 0 && <p>Goal cash includes {usd(extra)} left after both targets.</p>}
      </>}
  </>;
}

export default function FinancialScenario() {
  const [fields, setFields] = useState<Partial<typeof example>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const output = useRef<HTMLElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const errors = review?.errors ?? {};

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = calculateScenario(fields, confirmed);
    setReview(next);
    requestAnimationFrame(() => {
      const invalid = form.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]');
      (invalid ?? output.current)?.focus();
    });
  }

  function start(useExample: boolean) {
    setReview(null);
    setConfirmed(false);
    setFields(useExample ? example : {});
    form.current?.querySelector('input')?.focus();
  }

  function field(key: Field, label: string) {
    const id = 'scenario-' + key;
    const error = errors[key];
    return <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <input id={id} type="text" value={fields[key] ?? ''} required
        inputMode={key === 'months' ? 'numeric' : 'decimal'} placeholder="Unknown"
        aria-invalid={!!error} aria-describedby={error ? id + '-error' : undefined}
        onChange={event => {
          setFields({ ...fields, [key]: event.target.value });
          if (key === 'cash' || key === 'receivedRefund') setConfirmed(false);
          setReview(null);
        }}/>
      {error && <small id={id + '-error'}>{error}</small>}
    </div>;
  }

  return <section className={'portfolio-room ' + styles.panel} aria-labelledby="scenario-title">
    <header className={styles.header}>
      <div><div className={styles.kicker}>Fictional scenario · USD</div>
        <h2 id="scenario-title">Monthly cash flow</h2></div>
      <div className={styles.actions}>
        <button type="button" className="secondary" onClick={() => start(true)}>Load example</button>
        <button type="button" className="secondary" onClick={() => start(false)}>Reset</button>
      </div>
    </header>
    <p>Use fictional figures only. This planner stays in memory and never reads or updates your accounts.</p>
    <div className={styles.layout}>
      <form ref={form} onSubmit={calculate} noValidate autoComplete="off" aria-label="Scenario inputs">
        <p>Blank means unknown. Enter 0 for none. Use up to two decimals for USD.</p>
        <fieldset><legend>Starting balances</legend>
          <div className={styles.pair}>
            {field('cash', 'Starting cash')}{field('portfolio', 'Investments only')}
          </div>
        </fieldset>
        <fieldset><legend>Monthly plan</legend>
          <div className={styles.pair}>
            {field('income', 'Monthly income')}{field('expenses', 'Monthly expenses')}
            {field('buffer', 'Monthly reserve')}{field('months', 'Whole months')}
            {field('cashTarget', 'Cash target')}{field('investTarget', 'Investment target')}
          </div>
        </fieldset>
        <fieldset><legend>One-time events</legend>
          <div className={styles.pair}>
            {field('car', 'Car paid upfront')}{field('receivedRefund', 'Refund received')}
          </div>
          {Number(fields.receivedRefund) > 0 && <>
            <label className={styles.confirm}><input type="checkbox" checked={confirmed}
              aria-invalid={!!errors.confirmation} aria-describedby={errors.confirmation ? 'refund-error' : undefined}
              onChange={event => { setConfirmed(event.target.checked); setReview(null); }}/>
              This refund was received, is unrestricted and isn’t already in starting cash.</label>
            {errors.confirmation && <small id="refund-error">{errors.confirmation}</small>}
          </>}
        </fieldset>
        <button type="submit" className="primary">Calculate scenario</button>
      </form>
      <section className={styles.result} ref={output} tabIndex={-1} aria-label="Scenario results">
        {review && !review.result && <p role="alert" className={styles.warning}>
          {errors.range ?? 'Check the highlighted fields before calculating.'}
        </p>}
        <div aria-live="polite" aria-atomic="true">
          {review?.result ? <Results plan={review.result}/> : <>
            <div className={styles.kicker}>Projection pending</div>
            <h3>What will be left after expenses?</h3>
            <p>Load the five-month example or complete every field, then calculate to see ending balances and cash warnings.</p>
          </>}
        </div>
        <details open={!review?.result}>
          <summary>How the money is split</summary>
          <p>Each month, subtract expenses from income. Set aside the reserve first, then fill the cash and investment targets in order. Any extra stays in cash.</p>
          <p>Keep unused credit and expected refunds out. Monthly amounts stay constant. Market returns, taxes, fees and other payment timing are excluded.</p>
        </details>
      </section>
    </div>
  </section>;
}
