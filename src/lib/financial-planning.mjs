// Read-only cash-flow scenario calculator. All monetary inputs are integer cents.
// No brokerage, network, persistence, account credentials, or payment integration.
// Reserved buffer is tracked separately and excluded from goal cash.
export function projectPlan(input) {
  const required = ['cash','portfolio','income','expenses','cashTarget','investTarget','buffer','months','car','receivedRefund'];
  for (const key of required) {
    if (!Number.isSafeInteger(input[key]) || input[key] < 0) throw new TypeError(`Missing or invalid ${key}`);
  }
  const x = input;
  const surplus = x.income - x.expenses;
  const reserve = Math.min(Math.max(surplus, 0), x.buffer);
  const remaining = Math.max(0, surplus - reserve);
  const save = Math.min(remaining, x.cashTarget);
  const invest = Math.min(remaining - save, x.investTarget);
  const extra = remaining - save - invest;
  const deficit = Math.max(0, -surplus);
  const cash = x.cash + x.months * (save + extra - deficit) + x.receivedRefund - x.car;
  const portfolio = x.portfolio + x.months * invest;
  const total = cash + portfolio;
  const bufferAccumulated = reserve * x.months;
  for (const n of [cash, portfolio, total, bufferAccumulated]) {
    if (!Number.isSafeInteger(n)) throw new RangeError('Projection exceeds safe integer range');
  }
  return { surplus, reserve, save, invest, extra, deficit, cash, portfolio, total, bufferAccumulated, liquidityWarning: cash < 0 };
}
