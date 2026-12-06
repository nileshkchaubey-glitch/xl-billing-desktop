import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { CrossSellReport } from '../../../../../packages/contracts';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { CrossSell } from './CrossSell';
import { Reports } from './Reports';

const report: CrossSellReport = {
  partyId: party.id,
  fromDate: '2026-11-07',
  through: '2026-12-06',
  datasetToken: 'synthetic-cross-sell-token',
  coverage: {
    importCutoff: '2026-11-07',
    windowStartsBeforeCutoff: false,
    completeBaskets: 8,
    excludedBaskets: 1,
    unresolvedLines: 2,
    unattributedGap: false,
    targetGap: false,
    targetBaskets: 1,
  },
  totalRows: 1,
  rows: [
    {
      anchorItemId: 'anchor-id',
      anchorName: 'Serving tray',
      suggestedItemId: 'suggestion-id',
      suggestedName: 'Paper liner',
      supportingInvoices: 5,
      anchorInvoices: 8,
      buyingParties: 3,
      targetInvoice: {
        id: 'target-invoice',
        date: '2026-11-08',
        number: 'XL-TARGET',
      },
      supportingInvoice: {
        id: 'pair-invoice',
        date: '2026-12-01',
        number: 'XL-PAIR',
      },
    },
  ],
};

function setWindow() {
  fireEvent.change(screen.getByLabelText('Reference date'), {
    target: { value: report.through },
  });
  fireEvent.change(screen.getByLabelText('History days'), {
    target: { value: '30' },
  });
}

it('opens from Reports, searches Parties and shows the applied dates and both invoice references', async () => {
  const user = userEvent.setup();
  const crossSell = vi.fn().mockResolvedValue(report);
  const open = vi.fn();
  const selected = { ...party, city: 'Surat' };
  const other = { ...party, id: 'other', name: 'Other buyer', city: 'Pune' };
  render(
    <Reports
      api={makeApi({ crossSell })}
      parties={[selected, other]}
      onOpenInvoice={open}
    />,
  );
  await user.click(
    screen.getByRole('button', { name: /Cross-sell intelligence/i }),
  );
  expect(crossSell).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Run report' })).toBeDisabled();
  await user.type(screen.getByLabelText('Find Party'), 'surat');
  expect(screen.queryByRole('option', { name: other.name })).toBeNull();
  await user.selectOptions(screen.getByLabelText('Party'), party.id);
  setWindow();
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(crossSell).toHaveBeenCalledWith({
    partyId: party.id,
    through: report.through,
    historyDays: 30,
    offset: 0,
    limit: 50,
    expectedDatasetToken: null,
  });
  expect(
    await screen.findByText(/07\/11\/2026 to 06\/12\/2026 inclusive/),
  ).toHaveTextContent(party.name);
  expect(screen.getByText(/Import cutoff 07\/11\/2026/)).toHaveTextContent(
    /1 incomplete baskets excluded/,
  );
  expect(screen.getByText(/5 of 8 complete invoices/)).toBeInTheDocument();
  expect(screen.getByText(/Unobserved for this Party/)).toBeInTheDocument();
  const supporting = screen.getByRole('button', { name: 'XL-PAIR' });
  await user.click(supporting);
  await user.click(screen.getByRole('button', { name: 'XL-TARGET' }));
  expect(open.mock.calls).toEqual([['pair-invoice'], ['target-invoice']]);

  await user.clear(screen.getByLabelText('Find Party'));
  await user.selectOptions(screen.getByLabelText('Party'), other.id);
  expect(supporting).toBeDisabled();
  expect(screen.getByText(/Filters changed/)).toBeInTheDocument();
  expect(
    screen.getByText(/07\/11\/2026 to 06\/12\/2026 inclusive/),
  ).toHaveTextContent(party.name);
});

it('requires applied scope for paging and rejects a mismatched dataset token', async () => {
  const user = userEvent.setup();
  const rows = Array.from({ length: 50 }, (_, index) => ({
    ...report.rows[0],
    suggestedItemId: `item-${index}`,
  }));
  const crossSell = vi
    .fn()
    .mockResolvedValueOnce({ ...report, rows, totalRows: 51 })
    .mockResolvedValueOnce({
      ...report,
      datasetToken: 'changed',
      totalRows: 51,
    });
  render(<CrossSell api={makeApi({ crossSell })} parties={[party]} />);
  await user.selectOptions(screen.getByLabelText('Party'), party.id);
  setWindow();
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  const next = await screen.findByRole('button', { name: 'Next' });
  fireEvent.change(screen.getByLabelText('History days'), {
    target: { value: '90' },
  });
  expect(next).toBeDisabled();
  setWindow();
  await user.click(next);
  expect(crossSell).toHaveBeenLastCalledWith(
    expect.objectContaining({
      offset: 50,
      expectedDatasetToken: report.datasetToken,
    }),
  );
  expect(
    await screen.findByText(/Cross-sell results changed/),
  ).toBeInTheDocument();
  expect(screen.queryByRole('table')).toBeNull();
});

it('explains withheld incomplete coverage and sparse history separately', async () => {
  const user = userEvent.setup();
  const crossSell = vi
    .fn()
    .mockResolvedValueOnce({
      ...report,
      rows: [],
      totalRows: 0,
      coverage: { ...report.coverage, unattributedGap: true },
    })
    .mockResolvedValueOnce({
      ...report,
      rows: [],
      totalRows: 0,
      coverage: { ...report.coverage, targetBaskets: 0 },
    });
  render(<CrossSell api={makeApi({ crossSell })} parties={[party]} />);
  await user.selectOptions(screen.getByLabelText('Party'), party.id);
  setWindow();
  const run = screen.getByRole('button', { name: 'Run report' });
  await user.click(run);
  expect(
    await screen.findByText(/could not be attributed/),
  ).toBeInTheDocument();
  expect(screen.queryByRole('table')).toBeNull();
  await user.click(run);
  expect(
    await screen.findByText(/No complete purchases were observed/),
  ).toBeInTheDocument();
});
