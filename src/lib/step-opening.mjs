import { parseOpening } from './opening.mjs';

export const STEP_CSV_HEADER = 'symbol,quantity,displayed_value,cost_basis';
export const STEP_CSV_LIMIT = 512 * 1024;

function splitRow(line, lineNumber) {
  const fields = [];
  let offset = 0;
  while (true) {
    if (line[offset] === '"') {
      const quoted = /^"((?:[^"]|"")*)"(?=,|$)/.exec(line.slice(offset));
      if (!quoted) throw new Error('Invalid quoted field on line ' + lineNumber + '.');
      fields.push(quoted[1].replaceAll('""', '"').trim());
      offset += quoted[0].length;
    } else {
      const comma = line.indexOf(',', offset);
      const end = comma === -1 ? line.length : comma;
      const field = line.slice(offset, end);
      if (field.includes('"')) throw new Error('Invalid quote on line ' + lineNumber + '.');
      fields.push(field.trim());
      offset = end;
    }
    if (offset === line.length) return fields;
    offset += 1;
    if (fields.length >= 4) throw new Error('Expected four columns on line ' + lineNumber + '.');
  }
}

function decimal(value, label) {
  const text = value.trim();
  if (text === '') return null;
  if (text.length > 40 || !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) {
    throw new Error(label + ' must be a nonnegative decimal or blank.');
  }
  const significantDigits = text.replace('.', '').replace(/^0+|0+$/g, '');
  if (significantDigits.length > 15 || Number(text) > Number.MAX_SAFE_INTEGER) {
    throw new Error(label + ' exceeds supported precision.');
  }
  return Number(text);
}

/** Convert Polybot's template, populated from a Step statement, into opening observations. */
export function parseStepOpeningCsv(csv, summary) {
  if (csv.length > STEP_CSV_LIMIT || new TextEncoder().encode(csv).length > STEP_CSV_LIMIT) {
    throw new Error('CSV exceeds 512 KB.');
  }
  const lines = csv.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  const header = splitRow(lines[0], 1);
  if (header.length !== 4 || header.join(',').toLowerCase() !== STEP_CSV_HEADER) {
    throw new Error('Use the Polybot CSV template. Keep the four column headings as shown.');
  }
  const holdings = [];
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index].trim() === '') continue;
    if (holdings.length === 100) throw new Error('Use at most 100 holdings.');
    const line = index + 1;
    const fields = splitRow(lines[index], line);
    if (fields.length !== 4 || !fields[0]) throw new Error('Enter a ticker and four columns on line ' + line + '.');
    const [symbol, quantity, displayedValue, costBasis] = fields;
    holdings.push({
      symbol,
      quantity: decimal(quantity, 'Quantity on line ' + line),
      displayedValue: decimal(displayedValue, 'Holding value on line ' + line),
      costBasis: decimal(costBasis, 'Cost basis on line ' + line),
    });
  }
  const snapshot = {
    version: 1,
    kind: 'opening-snapshot',
    source: 'Step Invest statement (manual import)',
    asOfDate: summary.asOfDate.trim() || null,
    reportedAccountValue: decimal(summary.reportedAccountValue, 'Reported account value'),
    cash: decimal(summary.cash, 'Confirmed investment cash'),
    holdings,
  };
  if (holdings.length === 0 && snapshot.cash === null) {
    throw new Error('Add at least one holding or enter confirmed investment cash.');
  }
  return parseOpening(JSON.stringify(snapshot));
}
