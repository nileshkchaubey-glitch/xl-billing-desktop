import { render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { todayInIndia } from '../../lib/money';
import { Reports } from './Reports';

const empty = {
  datasetToken: 'synthetic-dataset',
  rows: [],
  totalRows: 0,
  debitPaise: '0',
  creditPaise: '0',
  balancePaise: '0',
  openingBalancePaise: '0',
  closingBalancePaise: '0',
};

it('automatically opens the selected Party statement across all historical dates', async () => {
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(
    <Reports
      api={makeApi({ financialReport })}
      parties={[party]}
      initialPartyId={party.id}
    />,
  );
  await waitFor(() => expect(financialReport).toHaveBeenCalledOnce());
  expect(financialReport).toHaveBeenCalledWith({
    kind: 'STATEMENT',
    partyId: party.id,
    fromDate: null,
    toDate: null,
    asOfDate: todayInIndia(),
    offset: 0,
    limit: 50,
  });
  expect(screen.getByLabelText('Party')).toHaveValue(party.id);
  expect(screen.getByLabelText('Report')).toHaveValue('STATEMENT');
  expect(
    await screen.findByRole('heading', { name: 'Party statement' }),
  ).toBeVisible();
});

it('preserves the normal Reports entry without an automatic request', () => {
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(<Reports api={makeApi({ financialReport })} parties={[party]} />);
  expect(financialReport).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Report')).toHaveValue('RECEIVABLES');
  expect(screen.getByLabelText('Party')).toHaveValue('');
});
