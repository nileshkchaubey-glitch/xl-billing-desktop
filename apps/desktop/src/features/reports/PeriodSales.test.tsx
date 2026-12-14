import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { Reports } from './Reports';
import { periodSalesCsv } from './PeriodSales';
import type { PeriodSalesReport } from '../../../../../packages/contracts';

const report: PeriodSalesReport = {
  datasetToken: 'net-token',
  netSalesPaise: '175',
  invoiceCount: 1,
  rows: [
    {
      period: '2026-12',
      fromDate: '2026-12-01',
      toDate: '2026-12-06',
      partial: true,
      netSalesPaise: '175',
      invoiceCount: 1,
    },
  ],
};
it('runs grouped sales with an explicit Party and disables export for edited scope', async () => {
  const user = userEvent.setup();
  const periodSales = vi.fn().mockResolvedValue(report);
  render(<Reports api={makeApi({ periodSales })} parties={[party]} />);
  await user.click(
    screen.getByRole('button', { name: 'Day / Month Sale Summary' }),
  );
  await user.selectOptions(screen.getByLabelText('Party'), party.id);
  await user.selectOptions(screen.getByLabelText('Group by'), 'MONTH');
  expect(periodSales).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Run sales summary' }));
  expect(periodSales).toHaveBeenCalledWith(
    expect.objectContaining({ partyId: party.id, groupBy: 'MONTH' }),
  );
  expect(await screen.findByText('Partial')).toBeInTheDocument();
  expect(screen.getByText('2026-12')).toBeInTheDocument();
  const exp = screen.getByRole('button', { name: 'Export all rows (CSV)' });
  expect(exp).toBeEnabled();
  await user.selectOptions(screen.getByLabelText('Group by'), 'YEAR');
  expect(exp).toBeDisabled();
  expect(screen.getByText(/Filters changed/)).toBeInTheDocument();
});
it('exports exact net paise and coverage in the snapshot', () => {
  const csv = periodSalesCsv(
    {
      partyId: null,
      fromDate: '2026-12-01',
      toDate: '2026-12-06',
      asOfDate: '2026-12-06',
      groupBy: 'MONTH',
    },
    report,
  );
  expect(csv).toContain(
    '"2026-12","2026-12-01","2026-12-06","Partial","1","175"',
  );
  expect(csv).toContain('"Dataset token","net-token"');
});
