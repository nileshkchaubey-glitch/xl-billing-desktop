import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { StatementPrintPreview } from './StatementPrintPreview';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';

it('shows complete read-only invoice and receipt amounts before explicit print', async () => {
  const onClose = vi.fn();
  const data = {
    partyName: 'Synthetic café',
    filter: {
      kind: 'STATEMENT' as const,
      partyId: 'synthetic-party',
      fromDate: '2026-10-01',
      toDate: '2026-10-20',
      asOfDate: '2026-10-20',
      offset: 0,
      limit: 50,
    },
    summary: {
      rows: [],
      totalRows: 2,
      datasetToken: 'synthetic-token',
      openingBalancePaise: '0',
      debitPaise: '9007199254740993',
      creditPaise: '100',
      balancePaise: '9007199254740893',
      closingBalancePaise: '9007199254740893',
    },
    rows: [
      {
        id: 'invoice-1',
        partyId: 'synthetic-party',
        date: '2026-10-12',
        kind: 'INVOICE',
        reference: 'XL/2026-27/000001',
        partyName: 'Synthetic café',
        debitPaise: '9007199254740993',
        creditPaise: '0',
        balancePaise: '9007199254740993',
        dueDate: '2026-10-20',
        agingBucket: '',
      },
      {
        id: 'receipt-1',
        partyId: 'synthetic-party',
        date: '2026-10-19',
        kind: 'RECEIPT',
        reference: 'receipt-identity',
        partyName: 'Synthetic café',
        debitPaise: '0',
        creditPaise: '100',
        balancePaise: '9007199254740893',
        dueDate: null,
        agingBucket: '',
      },
    ],
  };
  const exportVisiblePdf = vi.fn().mockResolvedValue(null);
  render(
    <StatementPrintPreview
      api={makeApi({ exportVisiblePdf })}
      data={data}
      onClose={onClose}
    />,
  );
  const sheet = await screen.findByRole('article', {
    name: 'Complete Party statement',
  });
  expect(sheet).toHaveTextContent('Synthetic café');
  expect(sheet).toHaveTextContent('XL/2026-27/000001');
  expect(sheet).toHaveTextContent('receipt-identity');
  expect(sheet).toHaveTextContent('₹9,00,71,99,25,47,409.93');
  expect(sheet).toHaveTextContent('₹9,00,71,99,25,47,408.93');
  expect(screen.getByRole('button', { name: 'Print statement' })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Save PDF…' }));
  expect(exportVisiblePdf).toHaveBeenCalledWith(
    'STATEMENT',
    'XL-Statement-2026-10-20-synthetic-party.pdf',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(onClose).toHaveBeenCalledOnce();
});
