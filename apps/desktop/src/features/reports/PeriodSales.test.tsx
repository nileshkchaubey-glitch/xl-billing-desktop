import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { chooseRecord } from './lookup.fixtures';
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
  await chooseRecord(user, 'Party', party.name);
  await user.selectOptions(screen.getByLabelText('Group by'), 'MONTH');
  expect(periodSales).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(periodSales).toHaveBeenCalledWith(
    expect.objectContaining({ partyId: party.id, groupBy: 'MONTH' }),
  );
  expect(await screen.findByText('Part')).toBeInTheDocument();
  expect(screen.getByText('12/2026')).toBeInTheDocument();
  // The Total row and the card show the total that Rust worked out.
  expect(
    screen.getByRole('row', { name: 'Total (1 month) 1 ₹1.75' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('region', { name: 'Net sales totals' }),
  ).toHaveTextContent('Net sale₹1.75');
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
