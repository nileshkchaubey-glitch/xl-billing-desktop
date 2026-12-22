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

async function chooseParty(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    screen.getByRole('combobox', { name: 'Party' }),
    `${party.name}{Enter}`,
  );
}

function setWindow() {
  fireEvent.change(screen.getByLabelText('As of date'), {
    target: { value: report.through },
  });
  fireEvent.change(screen.getByLabelText('Days to look back'), {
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
  await user.click(screen.getByRole('button', { name: 'Items sold together' }));
  expect(crossSell).not.toHaveBeenCalled();
  const partyBox = screen.getByRole('combobox', { name: 'Party' });
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(partyBox).toHaveAccessibleDescription('Choose a party.');
  expect(partyBox).toHaveFocus();
  expect(crossSell).not.toHaveBeenCalled();
  await user.type(partyBox, 'surat');
  expect(screen.getAllByRole('option')).toHaveLength(1);
  await user.keyboard('{Enter}');
  expect(partyBox).toHaveValue(party.name);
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
  const applied = await screen.findByRole('region', {
    name: 'Applied filters',
  });
  expect(applied).toHaveTextContent(
    `Showing: ${party.name} · 07/11/2026 to 06/12/2026`,
  );
  expect(
    screen.getByText(/Old records were brought in up to 07\/11\/2026/),
  ).toHaveTextContent(
    '8 of all parties, 1 of this party. Left out: 1 incomplete bill; 2 old bill lines without a matched item.',
  );
  expect(screen.getAllByRole('row')[1]).toHaveTextContent(
    'Serving trayXL-TARGET 08/11/2026Paper linerNot bought in these dates5 of 8 bills3XL-PAIR 01/12/2026',
  );
  const supporting = screen.getByRole('button', { name: 'XL-PAIR' });
  await user.click(supporting);
  await user.click(screen.getByRole('button', { name: 'XL-TARGET' }));
  expect(open.mock.calls).toEqual([['pair-invoice'], ['target-invoice']]);

  await user.type(partyBox, `${other.name}{Enter}`);
  expect(supporting).toBeDisabled();
  expect(applied).toHaveTextContent(/Filters changed/);
  expect(applied).toHaveTextContent(party.name);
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
  await chooseParty(user);
  setWindow();
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  const next = await screen.findByRole('button', { name: 'Next' });
  fireEvent.change(screen.getByLabelText('Days to look back'), {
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
  expect(await screen.findByText(/Saved bills changed/)).toBeInTheDocument();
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
  await chooseParty(user);
  setWindow();
  const run = screen.getByRole('button', { name: 'Run report' });
  await user.click(run);
  expect(
    await screen.findByText(/do not show their party/),
  ).toBeInTheDocument();
  expect(screen.queryByRole('table')).toBeNull();
  await user.click(run);
  expect(
    await screen.findByText(/no complete bill in these dates/),
  ).toBeInTheDocument();
});
