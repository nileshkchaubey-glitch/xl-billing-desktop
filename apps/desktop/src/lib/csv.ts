/** Only a minus number, like -87 or -87.50. A spreadsheet can only count it. */
const MINUS_NUMBER = /^-\d+(?:\.\d+)?$/;

/**
 * One CSV cell, quoted, with spreadsheet formula injection blocked. A minus
 * number stays a number, so the totals of a spreadsheet count it (#223).
 */
export function csvCell(value: string): string {
  const formula = /^[\s]*[=+@-]/.test(value) && !MINUS_NUMBER.test(value);
  const safe = formula ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** CSV text with a BOM so Excel opens Hindi and ₹ correctly. */
export function toCsv(rows: string[][]): string {
  return '﻿' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

/**
 * Reads CSV text into rows of cells (quotes, "" escapes, CRLF, BOM).
 * Limits: 2 MB of text and 2,000 data rows after the header.
 */
export function parseCsvRecords(text: string): string[][] {
  if (text.length > 2_000_000) throw new Error('CSV must be under 2 MB');
  const records: string[][] = [];
  let row: string[] = [];
  let current = '';
  let quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === '"' && input[i + 1] === '"') {
        current += '"';
        i++;
      } else if (c === '"') quoted = false;
      else current += c;
    } else if (c === '"' && current === '') quoted = true;
    else if (c === ',') {
      row.push(current);
      current = '';
    } else if (c === '\n') {
      row.push(current.replace(/\r$/, ''));
      current = '';
      records.push(row);
      row = [];
      if (records.length > 2001)
        throw new Error('Limit 2,000 data rows per file');
    } else current += c;
  }
  if (quoted) throw new Error('CSV has an unmatched quote');
  if (current || row.length) {
    row.push(current.replace(/\r$/, ''));
    records.push(row);
  }
  return records;
}
