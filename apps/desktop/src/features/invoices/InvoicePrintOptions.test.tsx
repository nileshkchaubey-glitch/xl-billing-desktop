import { readFileSync } from 'node:fs';
import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { record } from '../invoice-entry/InvoiceEditor.fixtures';
import { InvoiceDocument } from './InvoiceDocument';
import { defaultPrintOptions } from './printOptions';

it('keeps default A5 snapshot preview and mandatory invoice identity and cash facts', () => {
  render(<InvoiceDocument invoice={record} />);
  const paper = screen.getByTestId('invoice-print');
  expect(paper).toHaveClass('paper-a5');
  for (const text of [
    'SALE INVOICE',
    record.invoiceNumber,
    record.partyName,
    'Grand total',
    'Balance due',
  ]) {
    expect(paper).toHaveTextContent(text);
  }
  expect(screen.queryByText('Packing Summary')).toBeNull();
  expect(
    within(paper).getByRole('columnheader', { name: 'Packs' }),
  ).toBeVisible();
});

it('respects optional display toggles but never hides identifiers, Party, amounts or balance', () => {
  const options = {
    ...defaultPrintOptions,
    businessContact: false,
    partyContact: false,
    dueDate: false,
    packs: false,
    qty: false,
    finalQty: false,
    rate: false,
    unit: false,
    notes: false,
    received: false,
    subtotalDiscount: false,
    signature: false,
    footer: false,
    packingSummary: true,
  };
  render(
    <InvoiceDocument
      invoice={{
        ...record,
        notes: 'Saved note',
        partyAddress: 'Saved address',
        dueDate: '2026-10-31',
        lines: [{ ...record.lines[0], packs: '3', qty: '4', finalQty: '12' }],
      }}
      options={options}
    />,
  );
  const paper = screen.getByTestId('invoice-print');
  expect(
    within(paper).getByRole('columnheader', { name: 'Item / Description' }),
  ).toBeVisible();
  expect(
    within(paper).getByRole('columnheader', { name: 'Amount' }),
  ).toBeVisible();
  for (const field of ['Packs', 'Qty', 'Final Qty', 'Unit', 'Rate']) {
    expect(
      within(paper).queryByRole('columnheader', { name: field }),
    ).toBeNull();
  }
  expect(
    screen.getByRole('region', { name: 'Packing Summary' }),
  ).toHaveTextContent('3 Packs × 4 pcs');
  expect(paper).toHaveTextContent(record.invoiceNumber);
  expect(paper).toHaveTextContent(record.partyName);
  expect(paper).toHaveTextContent('Grand total');
  expect(paper).toHaveTextContent('Balance due');
  expect(paper).not.toHaveTextContent('Saved note');
  expect(paper).not.toHaveTextContent('Saved address');
  expect(paper).not.toHaveTextContent('Authorised signature');
  expect(paper).not.toHaveTextContent('Thank you for your business.');
  expect(paper).not.toHaveTextContent('31/10/2026');
  expect(paper).not.toHaveTextContent('No GST calculated');
});

it('prints protected imported provenance and source cash facts without recalculation', () => {
  render(
    <InvoiceDocument
      invoice={{
        ...record,
        imported: {
          sourceId: 'source',
          batchId: 'batch',
          sourceVersion: '1',
          sourceState: 'IMPORTED',
          taxPaise: '250',
          settlementDiscountPaise: '0',
          paymentTerms: '',
          dispatchStatus: '',
          unresolvedItemLines: [],
        },
      }}
      options={{ ...defaultPrintOptions, received: false, notes: false }}
    />,
  );
  const paper = screen.getByTestId('invoice-print');
  expect(paper).toHaveTextContent(
    'Historical amounts are preserved from the source.',
  );
  expect(paper).toHaveTextContent('Source tax');
  expect(paper).toHaveTextContent('Grand total');
  expect(paper).toHaveTextContent('Balance due');
});

it('preserves all 55 saved packing rows in order and the total when opted in', () => {
  const longDescription =
    'लंबा विवरण · લાંબું વર્ણન · '.repeat(8) + 'X'.repeat(80);
  const invoice = {
    ...record,
    lines: Array.from({ length: 55 }, (_, index) => ({
      ...record.lines[0],
      itemName: `Saved line ${String(index + 1).padStart(2, '0')} · ${index === 27 ? longDescription : 'Synthetic item'}`,
      packs: index % 2 === 0 ? '' : '3',
      qty: index % 2 === 0 ? '25' : '4',
      finalQty: index % 2 === 0 ? '25' : '12',
      ratePaise: index % 2 === 0 ? '420' : '875',
    })),
    subtotalPaise: '577500',
    totalPaise: '577500',
    balancePaise: '577500',
  };
  const original = structuredClone(invoice);
  const { container, rerender } = render(<InvoiceDocument invoice={invoice} />);
  expect(defaultPrintOptions.packingSummary).toBe(false);
  expect(screen.queryByRole('region', { name: 'Packing Summary' })).toBeNull();
  const originalTotals = container.querySelector('.print-totals')?.textContent;

  rerender(
    <InvoiceDocument
      invoice={invoice}
      options={{ ...defaultPrintOptions, packingSummary: true }}
    />,
  );
  const summary = screen.getByRole('region', { name: 'Packing Summary' });
  const rows = Array.from(summary.querySelectorAll('p'));
  expect(rows.map((row) => row.textContent)).toEqual(
    invoice.lines.map(
      (line) =>
        `${line.itemName}: ${line.packs ? `${line.packs} Packs × ${line.qty} ${line.unit}` : `Open box · ${line.qty} ${line.unit}`}`,
    ),
  );
  for (const line of invoice.lines) {
    expect(
      within(summary).getAllByText(`${line.itemName}:`, { exact: false }),
    ).toHaveLength(1);
  }
  expect(rows[27]).toHaveTextContent(longDescription);
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(
    56,
  );
  expect(container.querySelector('.print-totals')?.textContent).toBe(
    originalTotals,
  );
  expect(screen.getAllByText('Grand total')).toHaveLength(1);
  expect(container.querySelector('.print-total dd')).toHaveTextContent(
    '5,775.00',
  );
  expect(invoice).toEqual(original);
});

it('uses readable monochrome summary styles and row-level pagination', () => {
  // Vitest stubs CSS imports; inspect the real stylesheet without simulating pagination.
  const printSettingsCss = readFileSync(
    'apps/desktop/src/design-system/invoice-print-settings.css',
    'utf8',
  );
  expect(printSettingsCss).toMatch(
    /\.print-packing-summary\s*\{[^}]*font-size:\s*12px/,
  );
  expect(printSettingsCss).toMatch(
    /\.print-packing-summary\s*\{[^}]*overflow-wrap:\s*anywhere/,
  );
  expect(printSettingsCss).toMatch(
    /\.print-packing-summary\s*\{[^}]*border:\s*1px solid #000/,
  );
  const printCss = printSettingsCss.split('@media print')[1];
  expect(printCss).toBeDefined();
  expect(printCss).toMatch(
    /\.print-packing-summary\s*\{\s*break-inside:\s*auto/,
  );
  expect(printCss).toMatch(
    /\.print-packing-summary p\s*\{\s*break-inside:\s*avoid/,
  );
  expect(printCss).toMatch(
    /\.print-packing-summary h3\s*\{[^}]*break-after:\s*avoid/,
  );
});
