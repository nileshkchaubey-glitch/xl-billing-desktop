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
