import { render, screen, within } from '@testing-library/react';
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
    incompleteParties: 0,
    unattributedLines: 0,
    scopedUnresolvedLines: 0,
    followUpParties: 1,
    followUps: [],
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
        reason: 'Based on median gap between distinct observed purchase days.',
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
    screen.getByRole('button', { name: 'Items to order again' }),
  );
  await user.type(
    screen.getByRole('combobox', { name: 'Party' }),
    `${party.name}{Enter}`,
  );
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(reorderOpportunities).toHaveBeenCalledWith(
    expect.objectContaining({ partyId: party.id, historyDays: 365, offset: 0 }),
  );
  const records = await screen.findByRole('region', {
    name: 'Purchase signals',
  });
  expect(within(records).getAllByRole('row')[1]).toHaveTextContent(
    'Synthetic partyPaper cup / pcsLateXL-REORDER 22/10/202611 days ago4 / 57 days (7 to 7)29/10/20264From the usual gap between buying days. The party bought other items after this.',
  );
  const inv = screen.getByRole('button', { name: 'XL-REORDER' });
  await user.click(inv);
  expect(open).toHaveBeenCalledWith('inv');
  await user.selectOptions(screen.getByLabelText('Days to look back'), '90');
  expect(inv).toBeDisabled();
  expect(screen.getByText(/Filters changed/)).toBeInTheDocument();
});

it('shows one Party follow-up with bounded item previews and opens the full Party scope', async () => {
  const user = userEvent.setup();
  const row = {
    partyId: party.id,
    partyName: 'Synthetic Party',
    itemId: null,
    itemName: null,
    unit: null,
    purchaseDays: 4,
    invoiceCount: 8,
    lastPurchaseDate: '2026-10-22',
    lastInvoiceId: 'inv',
    lastInvoiceNumber: 'XL-REORDER',
    daysSince: 11,
    medianGapDays: 7,
    minGapDays: 7,
    maxGapDays: 7,
    estimatedNextDate: '2026-10-29',
    daysLate: 4,
    status: 'LATE' as const,
    reason: 'Observed',
    partyBoughtSinceItem: false,
  };
  const item = { ...row, itemId: 'item', itemName: 'Cup', unit: 'pcs' };
  const base: ReorderReport = {
    datasetToken: 'group-token',
    fromDate: '2026-01-01',
    through: todayInIndia(),
    rows: [],
    totalRows: 1,
    lateParties: 1,
    lateItems: 4,
    dueSoon: 0,
    excludedUnresolvedLines: 1,
    incompleteParties: 1,
    unattributedLines: 0,
    scopedUnresolvedLines: 1,
    followUpParties: 1,
    followUps: [
      {
        party: row,
        overdueItems: 4,
        dueSoonItems: 0,
        maxDaysLate: 4,
        previewItems: [
          item,
          { ...item, itemId: 'item2', itemName: 'Plate' },
          { ...item, itemId: 'item3', itemName: 'Foil' },
        ],
      },
    ],
  };
  const reorderOpportunities = vi
    .fn()
    .mockResolvedValueOnce(base)
    .mockResolvedValueOnce({
      ...base,
      datasetToken: 'detail-token',
      rows: [item],
      followUps: [],
      scopedUnresolvedLines: 0,
    });
  render(<Reports api={makeApi({ reorderOpportunities })} parties={[party]} />);
  await user.click(
    screen.getByRole('button', { name: 'Items to order again' }),
  );
  await user.selectOptions(screen.getByLabelText('Show'), 'follow-up');
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(reorderOpportunities).toHaveBeenCalledWith(
    expect.objectContaining({ followUpOnly: true, partyId: null }),
  );
  const records = await screen.findByRole('region', {
    name: 'Purchase signals',
  });
  expect(within(records).getAllByRole('row')[1]).toHaveTextContent(
    'Synthetic PartyLate22/10/202611 days ago404Cup / pcs · Late (4 days), Plate / pcs · Late (4 days), Foil / pcs · Late (4 days)+1 moreSee items',
  );
  expect(
    screen.getByRole('region', { name: 'Reorder totals' }),
  ).toHaveTextContent('Parties to call1Late parties1Late items4Due soon0');
  expect(
    screen.getByText(/Old bill lines without a matched item in these dates/),
  ).toHaveTextContent('1 (1 for this choice). Parties with such lines: 1.');
  await user.click(
    screen.getByRole('button', { name: 'See items of Synthetic Party' }),
  );
  expect(reorderOpportunities).toHaveBeenLastCalledWith(
    expect.objectContaining({
      followUpOnly: false,
      partyId: party.id,
      offset: 0,
      expectedDatasetToken: null,
    }),
  );
  expect(await screen.findByText('Cup / pcs')).toBeInTheDocument();
  expect(screen.getByLabelText('Show')).toHaveValue('signals');
});
