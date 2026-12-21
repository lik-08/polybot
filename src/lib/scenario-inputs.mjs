import { projectPlan } from './financial-planning.mjs';

// Same fictional example as the engine's regression suite. No account defaults.
export const example = {
  cash: '3000', portfolio: '2000', income: '2500', expenses: '800', months: '5',
  buffer: '200', cashTarget: '1000', investTarget: '500', car: '0', receivedRefund: '0',
};

// Split text before conversion so even 1.005 cannot silently become 100 cents.
function parseAmount(text) {
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(text)) return NaN;
  const [whole, fraction = ''] = text.split('.');
  return Number(whole + fraction.padEnd(2, '0'));
}

/** @param {Record<string, string>} fields */
export function calculateScenario(fields, confirmedRefund = false) {
  /** @type {Record<string, string>} */
  const errors = {};
  const input = {};
  for (const key of Object.keys(example)) {
    const text = fields[key]?.trim();
    if (!text) {
      errors[key] = 'Unknown. Enter an amount or an explicit 0.';
      continue;
    }
    const months = key === 'months';
    const value = months ? (/^\d+$/.test(text) ? Number(text) : NaN) : parseAmount(text);
    if (!Number.isSafeInteger(value)) {
      errors[key] = months ? 'Use a whole number of months, 0 or more.'
        : 'Use a nonnegative USD amount with up to two decimals.';
    } else {
      input[key] = value;
    }
  }
  if (input.receivedRefund > 0 && !confirmedRefund) {
    errors.confirmation = 'Confirm receipt and eligibility or enter 0 to exclude the refund.';
  }
  if (Object.keys(errors).length) return { errors, result: null };

  try {
    return { errors, result: { ...projectPlan(input), months: input.months } };
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    errors.range = 'The projection is too large to show exact cents. Reduce the amounts or months.';
    return { errors, result: null };
  }
}

// Converting the full cent value to fractional dollars can lose the last cent.
const wholeDollars = new Intl.NumberFormat('en-US');
export function usd(cents) {
  const n = Math.abs(cents);
  return (cents < 0 ? '−$' : '$') + wholeDollars.format(Math.floor(n / 100)) + '.' + String(n % 100).padStart(2, '0');
}
