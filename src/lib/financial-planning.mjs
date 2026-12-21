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
  // Exact intermediates: safe inputs alone do not guarantee safe products or sums.
  const b = BigInt;
  const cashExact = b(x.cash) + b(x.months) * (b(save) + b(extra) - b(deficit)) + b(x.receivedRefund) - b(x.car);
  const portfolioExact = b(x.portfolio) + b(x.months) * b(invest);
  const totalExact = cashExact + portfolioExact;
  const bufferExact = b(reserve) * b(x.months);
  const limit = b(Number.MAX_SAFE_INTEGER);
  const exact = [cashExact, portfolioExact, totalExact, bufferExact];
  if (exact.some(n => n > limit || n < -limit)) throw new RangeError('Projection exceeds safe integer range');
  const [cash, portfolio, total, bufferAccumulated] = exact.map(Number);
  // Conservative scenario: car cost paid before new income or refunds arrive.
  const upfrontLiquidityWarning = x.car > x.cash;
  return { surplus, reserve, save, invest, extra, deficit, cash, portfolio, total, bufferAccumulated, liquidityWarning: cash < 0, upfrontLiquidityWarning };
}
