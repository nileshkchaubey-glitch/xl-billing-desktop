import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import {
  business,
  item,
  makeApi,
  party,
  record,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';
import { openPage } from './testNavigation';

// #77: lists keep search, filters and place while the app is open, and the
// invoice page's Back returns to the page the invoice was opened from.
const otherParty = { ...party, id: 'party-2', name: 'Second Synthetic Party' };
function memoryApi() {
  return makeApi({
    getInvoice: vi.fn().mockResolvedValue(record),
    itemSalesTrace: vi.fn().mockResolvedValue({
      rows: [
        {
          invoiceId: record.id,
          invoiceNumber: record.invoiceNumber,
          invoiceDate: record.invoiceDate,
          itemName: item.name,
          partyName: party.name,
          imported: false,
          position: 0,
          quantity: '1',
          unit: item.unit,
          ratePaise: '100',
          amountPaise: '100',
        },
      ],
      hasMore: false,
    }),
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [party, otherParty],
      items: [item],
      invoices: [record],
      draft: null,
    }),
  });
}
async function start() {
  const user = userEvent.setup();
  render(<App api={memoryApi()} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  return user;
}
const openButton = () =>
  screen.getByRole('button', { name: `Open invoice ${record.invoiceNumber}` });

it('opens every page at its top, also from a list that was scrolled down', async () => {
  const user = await start();
  await openPage(user, 'Sale');
  document.documentElement.scrollTop = 400;
  await user.click(openButton());
  expect(
    await screen.findByRole('heading', { name: record.invoiceNumber }),
  ).toBeVisible();
  expect(document.documentElement.scrollTop).toBe(0);
});

it('keeps Sale search and filters after opening and editing an invoice', async () => {
  const user = await start();
  await openPage(user, 'Sale');
  await user.type(
    screen.getByRole('textbox', { name: 'Search invoices' }),
    record.invoiceNumber.slice(-4),
  );
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Invoice status' }),
    'Unpaid',
  );

  await user.click(openButton());
  await user.click(
    await screen.findByRole('button', { name: 'Back to Sales' }),
  );
  await screen.findByRole('heading', { level: 1, name: 'Sales' });
  expect(screen.getByRole('textbox', { name: 'Search invoices' })).toHaveValue(
    record.invoiceNumber.slice(-4),
  );
  expect(screen.getByRole('combobox', { name: 'Invoice status' })).toHaveValue(
    'Unpaid',
  );
  // The invoice that was open gets focus again.
  expect(openButton()).toHaveFocus();

  // Edit, then Esc twice, lands on the same filtered list.
  await user.click(openButton());
  await user.click(await screen.findByRole('button', { name: 'Edit Invoice' }));
  await screen.findByRole('heading', { name: 'Edit Invoice' });
  await user.click(screen.getByRole('textbox', { name: 'Notes (optional)' }));
  await user.keyboard('{Escape}');
  await screen.findByRole('button', { name: 'Back to Sales' });
  await user.keyboard('{Escape}');
  await screen.findByRole('heading', { level: 1, name: 'Sales' });
  expect(screen.getByRole('textbox', { name: 'Search invoices' })).toHaveValue(
    record.invoiceNumber.slice(-4),
  );
  expect(screen.getByRole('combobox', { name: 'Invoice status' })).toHaveValue(
    'Unpaid',
  );
});

it('keeps the chosen Party and Due filter when coming back to Parties', async () => {
  const user = await start();
  await openPage(user, 'Parties');
  await user.click(
    screen.getByRole('button', { name: `Select Party ${otherParty.name}` }),
  );
  const balance = screen.getByRole('group', { name: 'Party balance filter' });
  await user.click(within(balance).getByRole('button', { name: 'All' }));
  await user.type(
    screen.getByRole('textbox', { name: 'Search Parties' }),
    'Synthetic',
  );

  await openPage(user, 'Sale');
  await openPage(user, 'Parties');
  expect(screen.getByRole('textbox', { name: 'Search Parties' })).toHaveValue(
    'Synthetic',
  );
  expect(
    screen.getByRole('button', { name: `Select Party ${otherParty.name}` }),
  ).toHaveAttribute('aria-pressed', 'true');
});

it('returns to Items with the sales history still open', async () => {
  const user = await start();
  await openPage(user, 'Items');
  await user.click(
    screen.getByRole('button', { name: `Sales history of ${item.name}` }),
  );
  const traceRow = `Open invoice ${record.invoiceNumber}, line 1`;
  await user.click(await screen.findByRole('button', { name: traceRow }));
  await user.click(
    await screen.findByRole('button', { name: 'Back to Items' }),
  );
  expect(await screen.findByRole('button', { name: traceRow })).toBeVisible();
});

it('keeps the chosen report and its filters when coming back to Reports', async () => {
  const user = userEvent.setup();
  const api = memoryApi();
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await openPage(user, 'Reports');
  await user.click(screen.getByRole('button', { name: 'Sale Report' }));
  const aging = 'Overdue by days (Ageing)';
  await user.click(screen.getByRole('button', { name: aging }));
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  await screen.findByText('Nothing matches these filters.');

  await openPage(user, 'Sale');
  vi.mocked(api.financialReport).mockClear();
  await openPage(user, 'Reports');
  expect(screen.getByRole('button', { name: aging })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // The shown report is loaded again with fresh data.
  expect(
    await screen.findByText('Nothing matches these filters.'),
  ).toBeVisible();
  expect(api.financialReport).toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'AGING' }),
  );
});

it('keeps the Recycle Bin search when coming back', async () => {
  const user = await start();
  await openPage(user, 'Recycle Bin');
  await user.type(
    screen.getByRole('textbox', { name: 'Search party or reference' }),
    'Synthetic',
  );
  await openPage(user, 'Sale');
  await openPage(user, 'Recycle Bin');
  expect(
    screen.getByRole('textbox', { name: 'Search party or reference' }),
  ).toHaveValue('Synthetic');
});
