/** One CSV cell, quoted, with spreadsheet formula injection blocked. */
export function csvCell(value: string): string {
  const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** CSV text with a BOM so Excel opens Hindi and ₹ correctly. */
export function toCsv(rows: string[][]): string {
  return '﻿' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}
