import { expect, it } from 'vitest';
import { csvCell, parseCsvRecords, toCsv } from './csv';

it('keeps a minus number as a number, so a spreadsheet counts it (#223)', () => {
  for (const number of ['-87', '-87.50', '-0.01', '-9223372036854775807'])
    expect(csvCell(number)).toBe(`"${number}"`);
  expect(csvCell('87.50')).toBe('"87.50"');
  expect(csvCell('0')).toBe('"0"');
});

it('still stops everything else that a spreadsheet could run as a formula', () => {
  for (const text of [
    '=1+1',
    '+91',
    '+919876543210',
    '@SUM(1)',
    '-1+1',
    '-SUM(1)',
    '--1',
    '-1-1',
    '-1e5',
    '-1,000',
    '-.5',
    '-1.',
    '-',
    ' -87',
    '\t-87',
    '-87 ',
    '-87\n=1+1',
    '-₹87.00',
    '-A1',
  ])
    expect(csvCell(text)).toBe(`"'${text}"`);
});

it('writes and reads back a row with a minus number', () => {
  const csv = toCsv([
    ['Item', 'Qty now', 'Value'],
    ['=Bad name', '-87', '-1234.50'],
  ]);
  expect(parseCsvRecords(csv)).toEqual([
    ['Item', 'Qty now', 'Value'],
    ["'=Bad name", '-87', '-1234.50'],
  ]);
});
