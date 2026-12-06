import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { Reports } from './Reports';
import { todayInIndia } from '../../lib/money';
import type { ReorderReport } from '../../../../../packages/contracts';
it('shows explained reorder signals and protects stale scope', async () => {
  const user = userEvent.setup();
  const report: ReorderReport = {
    datasetToken: 'token',
    fromDate: '2026-01-01',
    through: todayInIndia(),
    totalRows: 1,
    lateParties: 0,
    lateItems: 1,
    dueSoon: 0,
    excludedUnresolvedLines: 0,
    rows: [
      {
        partyId: party.id,
        partyName: 'Synthetic party',
        itemId: 'i',
        itemName: 'Paper cup',
        unit: 'pcs',
        purchaseDays: 4,
        invoiceCount: 5,
        lastPurchaseDate: '2026-10-22',
        lastInvoiceId: 'inv',
        lastInvoiceNumber: 'XL-REORDER',
        daysSince: 11,
        medianGapDays: 7,
        minGapDays: 7,
        maxGapDays: 7,
        estimatedNextDate: '2026-10-29',
        daysLate: 4,
        status: 'LATE',
        reason: 'Based on median gap.',
        partyBoughtSinceItem: true,
      },
    ],
  };
  const reorderOpportunities = vi.fn().mockResolvedValue(report);
  const open = vi.fn();
  render(
    <Reports
      api={makeApi({ reorderOpportunities })}
      parties={[party]}
      onOpenInvoice={open}
    />,
  );
  await user.click(
    screen.getByRole('button', { name: /Smart reorder opportunities/ }),
  );
  await user.selectOptions(screen.getByLabelText('Party'), party.id);
  await user.click(screen.getByRole('button', { name: 'Find opportunities' }));
  expect(reorderOpportunities).toHaveBeenCalledWith(
    expect.objectContaining({ partyId: party.id, historyDays: 365, offset: 0 }),
  );
  expect(await screen.findByText('Paper cup / pcs')).toBeInTheDocument();
  expect(
    screen.getByText(/Party has a later observed purchase/),
  ).toBeInTheDocument();
  const inv = screen.getByRole('button', { name: 'XL-REORDER' });
  await user.click(inv);
  expect(open).toHaveBeenCalledWith('inv');
  await user.selectOptions(screen.getByLabelText('History'), '90');
  expect(inv).toBeDisabled();
  expect(screen.getByText(/Filters changed/)).toBeInTheDocument();
});
