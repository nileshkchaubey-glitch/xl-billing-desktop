import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { BillingApi, PurchaseInput } from '../../../../packages/contracts';
import {
  business,
  draft,
  item,
  makeApi,
  party,
  record,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import {
  purchaseApi,
  savedBill,
  supplier as purchaseSupplier,
} from '../features/purchase-entry/purchaseEntry.fixtures';
import {
  blankPurchaseForm,
  draftInput,
} from '../features/purchase-entry/purchaseModel';
import { displayDate, todayInIndia } from '../lib/money';
import App from './App';
import { openPage } from './testNavigation';

// F2 from every page and the kept draft (#228).

const workspace = {
  business,
  parties: [party],
  items: [item],
  invoices: [record],
  draft: null as typeof draft | null,
};
const newSale = () => screen.queryByRole('heading', { name: 'New Sale' });
const draftBox = () =>
  screen.queryByRole('dialog', { name: 'Resume your saved draft?' });

async function open(overrides: Partial<BillingApi> = {}) {
  const user = userEvent.setup();
  const api = makeApi({
    bootstrap: vi.fn().mockResolvedValue(workspace),
    getInvoice: vi.fn().mockResolvedValue(record),
    ...overrides,
  });
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  return { user, api };
}

describe('F2', () => {
  it.each(['Home', 'Sale', 'Parties', 'Items', 'Purchases', 'Reports'])(
    'opens New Sale from %s',
    async (name) => {
      const { user } = await open();
      await openPage(user, name);
      await waitFor(() => expect(newSale()).not.toBeInTheDocument());
      await user.keyboard('{F2}');
      expect(newSale()).toBeVisible();
    },
  );

  it('opens the next New Sale from the page of a saved bill', async () => {
    const { user } = await open();
    await openPage(user, 'Sale');
    await user.click(
      screen.getByRole('button', {
        name: `Open invoice ${record.invoiceNumber}`,
      }),
    );
    await screen.findByRole('button', { name: /Back to Sales/ });
    await user.keyboard('{F2}');
    expect(newSale()).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Qty 1' })).toBeVisible();
  });

  it('asks first when something typed is not saved', async () => {
    const { user } = await open();
    await openPage(user, 'Settings');
    await user.click(
      await screen.findByRole('link', { name: 'Business & Layout' }),
    );
    const rowHeight = screen.getByLabelText('Row height in lists');
    await user.selectOptions(rowHeight, 'COMPACT');
    await user.keyboard('{F2}');
    const question = screen.getByRole('dialog', { name: 'Discard changes?' });
    // A second F2 does nothing while the question is open.
    await user.keyboard('{F2}');
    expect(newSale()).not.toBeInTheDocument();
    await user.click(
      within(question).getByRole('button', { name: 'Keep editing' }),
    );
    expect(rowHeight).toHaveValue('COMPACT');
  });

  it('goes to the Party on Payment-In, and the sidebar does not promise New Sale there', async () => {
    const { user } = await open();
    await openPage(user, 'Payment-In');
    const amount = await screen.findByLabelText('Receipt amount (₹)');
    await user.click(amount);
    await user.keyboard('{F2}');
    expect(screen.getByRole('combobox', { name: 'Party' })).toHaveFocus();
    expect(newSale()).not.toBeInTheDocument();
    const link = () =>
      within(
        screen.getByRole('navigation', { name: 'Main navigation' }),
      ).getByRole('button', { name: /^New Sale/ });
    expect(link()).not.toHaveTextContent('F2');
    await openPage(user, 'Sale');
    expect(link()).toHaveTextContent('F2');
  });

  it('opens New Sale from the saved purchase, not from the purchase form', async () => {
    const user = userEvent.setup();
    const api = purchaseApi({
      createPurchase: vi
        .fn()
        .mockImplementation(async (input: PurchaseInput) => savedBill(input)),
    });
    render(<App api={api} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    await openPage(user, 'New Purchase');
    const supplier = await screen.findByRole('combobox', { name: 'Supplier' });
    await user.type(supplier, `${purchaseSupplier.name}{Enter}`);
    await user.keyboard('{F2}');
    expect(supplier).toHaveFocus();
    await user.click(screen.getByRole('combobox', { name: 'Item 1' }));
    await user.keyboard(`${item.name}{Enter}`);
    const rate = screen.getByRole('textbox', { name: 'Rate 1' });
    await user.clear(screen.getByRole('textbox', { name: 'Qty 1' }));
    await user.type(screen.getByRole('textbox', { name: 'Qty 1' }), '5');
    await user.clear(rate);
    await user.type(rate, '2');
    await waitFor(() =>
      expect(screen.getByTestId('purchase-total')).toHaveTextContent('₹10.00'),
    );
    await user.keyboard('{F8}');
    await screen.findByRole('heading', { name: 'Purchase saved' });
    await user.keyboard('{F2}');
    expect(newSale()).toBeVisible();
  });
});

describe('Kept draft', () => {
  const withDraft = () => ({
    bootstrap: vi.fn().mockResolvedValue({ ...workspace, draft }),
  });

  async function openWithDraft() {
    const user = userEvent.setup();
    const api = makeApi({
      ...withDraft(),
      getInvoice: vi.fn().mockResolvedValue(record),
    });
    render(<App api={api} />);
    await screen.findByRole('dialog', { name: 'Resume your saved draft?' });
    return { user, api };
  }

  it('closes with Esc or ×, stays saved and is offered again', async () => {
    const { user, api } = await openWithDraft();
    await user.keyboard('{Escape}');
    expect(draftBox()).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sales' })).toBeVisible();
    // New Sale never opens over a kept draft.
    await user.keyboard('{F2}');
    expect(draftBox()).toBeVisible();
    expect(
      screen.queryByRole('textbox', { name: 'Qty 1' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(screen.getByRole('heading', { name: 'Sales' })).toBeVisible();
    await openPage(user, /^New Sale/);
    await user.click(screen.getByRole('button', { name: 'Resume draft' }));
    expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveValue('25');
    expect(api.clearDraft).not.toHaveBeenCalled();
    expect(api.saveDraft).not.toHaveBeenCalled();
  });

  it('asks before a copied bill takes its place', async () => {
    const { user, api } = await openWithDraft();
    await user.keyboard('{Escape}');
    await user.click(
      screen.getByRole('button', {
        name: `Invoice actions for ${record.invoiceNumber}`,
      }),
    );
    await user.click(screen.getByRole('menuitem', { name: /Duplicate/ }));
    expect(
      await screen.findByRole('dialog', { name: 'Resume your saved draft?' }),
    ).toBeVisible();
    expect(api.saveDraft).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole('button', { name: 'Discard saved draft' }),
    );
    // The copy opens after the answer.
    expect(await screen.findByLabelText('Bill date')).toHaveValue(
      displayDate(todayInIndia()),
    );
    expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveValue(
      record.lines[0].qty,
    );
    expect(api.clearDraft).toHaveBeenCalledOnce();
  });

  it('of a purchase closes with Esc, stays saved and is offered again', async () => {
    const user = userEvent.setup();
    const api = purchaseApi({
      purchaseDraft: vi
        .fn()
        .mockResolvedValue(draftInput(blankPurchaseForm('kept'))),
    });
    render(<App api={api} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    await openPage(user, 'New Purchase');
    const name = 'Resume your purchase draft?';
    await screen.findByRole('dialog', { name });
    await user.keyboard('{Escape}');
    expect(
      await screen.findByRole('heading', { name: 'Purchases' }),
    ).toBeVisible();
    await openPage(user, 'New Purchase');
    expect(await screen.findByRole('dialog', { name })).toBeVisible();
    expect(api.clearPurchaseDraft).not.toHaveBeenCalled();
  });
});
