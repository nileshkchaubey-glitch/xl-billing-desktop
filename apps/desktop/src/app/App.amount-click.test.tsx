import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import {
  business,
  draft,
  item,
  makeApi,
  party,
  record,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';
import { openPage } from './testNavigation';

// A click in an amount box and then the amount: exactly that is saved (#235).
async function openDraft() {
  const user = userEvent.setup();
  const createInvoice = vi.fn().mockResolvedValue(record);
  const api = makeApi({
    createInvoice,
    getInvoice: vi.fn().mockResolvedValue(record),
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [party],
      items: [item],
      invoices: [],
      draft,
    }),
  });
  render(<App api={api} />);
  await user.click(await screen.findByRole('button', { name: 'Resume draft' }));
  /** A click between two characters of the box, then the keys. */
  const clickAndType = async (box: HTMLElement, keys: string) => {
    await user.pointer([{ target: box, offset: 2, keys: '[MouseLeft]' }]);
    await user.keyboard(keys);
  };
  return { user, api, createInvoice, clickAndType };
}
const box = (name: string) => screen.getByRole('textbox', { name });

it('New Sale saves the typed Received now, Discount, Qty and Rate', async () => {
  const { user, createInvoice, clickAndType } = await openDraft();
  expect(box('Received now (₹)')).toHaveValue('0.00');
  await clickAndType(box('Received now (₹)'), '20');
  expect(box('Received now (₹)')).toHaveValue('20');
  await clickAndType(box('Discount'), '5');
  await clickAndType(box('Qty 1'), '30');
  await clickAndType(box('Rate 1'), '7');
  // 30 × ₹7 − ₹5 − ₹20.
  expect(screen.getByTestId('balance-due')).toHaveTextContent('₹185.00');
  await user.keyboard('{F8}');
  await waitFor(() => expect(createInvoice).toHaveBeenCalledOnce());
  expect(createInvoice.mock.calls[0][0]).toMatchObject({
    receivedPaise: '2000',
    discount: { kind: 'AMOUNT', value: '500' },
    lines: [{ qty: '30', ratePaise: '700' }],
  });
});

it('Enter from Packs to Qty and Rate also selects the old number', async () => {
  const { user } = await openDraft();
  await user.click(box('Packs 1'));
  await user.keyboard('2{Enter}30{Enter}7');
  expect(box('Packs 1')).toHaveValue('2');
  expect(box('Qty 1')).toHaveValue('30');
  expect(box('Rate 1')).toHaveValue('7');
});

it('Add Party saves the typed Opening Balance', async () => {
  const { user, api, clickAndType } = await openDraft();
  await user.click(screen.getByRole('button', { name: '+ Add Party' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Add Party' }));
  await user.type(
    dialog.getByRole('textbox', { name: 'Party name' }),
    'Demo Opening',
  );
  await clickAndType(
    dialog.getByRole('textbox', { name: 'Opening Balance (INR)' }),
    '20',
  );
  await user.keyboard('{Enter}');
  await waitFor(() => expect(api.createParty).toHaveBeenCalledOnce());
  expect(vi.mocked(api.createParty).mock.calls[0][0]).toMatchObject({
    creation: { openingBalancePaise: '2000' },
  });
});

it.each([
  ['Payment-In', 'Party', 'Receipt amount (₹)'],
  ['Payment-Out', 'Supplier', 'Amount (₹)'],
])(
  '%s: another %s chosen later selects the old amount',
  async (page, lookup, amount) => {
    const user = userEvent.setup();
    const both = { ...party, partyType: 'BOTH' as const };
    const other = { ...both, id: 'p2', name: 'Second Synthetic Party' };
    render(
      <App
        api={makeApi({
          bootstrap: vi.fn().mockResolvedValue({
            business,
            parties: [both, other],
            items: [item],
            invoices: [],
            draft: null,
          }),
        })}
      />,
    );
    await openPage(user, page);
    await user.type(box(amount), '500');
    await user.keyboard('{F2}');
    await user.type(screen.getByRole('combobox', { name: lookup }), 'Second');
    await user.keyboard('{Enter}');
    expect(box(amount)).toHaveFocus();
    await user.keyboard('700');
    expect(box(amount)).toHaveValue('700');
  },
);
