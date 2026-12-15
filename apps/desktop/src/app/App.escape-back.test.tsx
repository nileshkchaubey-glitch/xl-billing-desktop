import { render, screen, waitFor } from '@testing-library/react';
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

// #75: Esc works like Cancel / Back on New Sale and Edit Invoice, and like
// Back to Sales on an invoice, once nothing is open.
it('asks before discarding an unsaved invoice, and Esc again keeps it', async () => {
  const user = userEvent.setup();
  const api = makeApi({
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
  const quantity = screen.getByRole('textbox', { name: 'Qty 1' });
  await user.clear(quantity);
  await user.type(quantity, '27');
  await user.click(screen.getByRole('textbox', { name: 'Notes (optional)' }));

  await user.keyboard('{Escape}');
  const discard = await screen.findByRole('dialog', {
    name: 'Discard unsaved invoice?',
  });
  expect(discard).toBeVisible();
  // Focus is never on Discard, so Esc then Enter cannot discard by mistake.
  expect(discard).toContainElement(document.activeElement as HTMLElement);
  expect(
    screen.getByRole('button', { name: 'Discard invoice' }),
  ).not.toHaveFocus();

  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(quantity).toHaveValue('27');
  expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue(
    party.name,
  );
  expect(api.clearDraft).not.toHaveBeenCalled();

  await user.keyboard('{Escape}');
  await user.click(
    await screen.findByRole('button', { name: 'Discard invoice' }),
  );
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Sales' }),
  ).toBeVisible();
  expect(api.clearDraft).toHaveBeenCalledOnce();
  expect(api.createInvoice).not.toHaveBeenCalled();
});

it('goes straight back to Sale from an empty New Sale', async () => {
  const user = userEvent.setup();
  const api = makeApi();
  render(<App api={api} />);
  // The app opens on New Sale.
  await screen.findByRole('heading', { name: 'New Sale' });
  const partyInput = await screen.findByRole('combobox', { name: 'Party' });
  await waitFor(() => expect(partyInput).toHaveFocus());
  // The first Esc closes the Party list, the second goes back.
  await user.keyboard('{Escape}');
  expect(partyInput).toHaveAttribute('aria-expanded', 'false');
  await user.keyboard('{Escape}');
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Sales' }),
  ).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(api.clearDraft).not.toHaveBeenCalled();
});

function invoiceApi() {
  return makeApi({
    getInvoice: vi.fn().mockResolvedValue(record),
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [party],
      items: [item],
      invoices: [record],
      draft: null,
    }),
  });
}
async function openSavedInvoice() {
  const user = userEvent.setup();
  render(<App api={invoiceApi()} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await openPage(user, 'Sale');
  await user.click(
    screen.getByRole('button', {
      name: `Open invoice ${record.invoiceNumber}`,
    }),
  );
  await screen.findByRole('button', { name: 'Back to Sales' });
  return user;
}

it('goes from Edit Invoice to the invoice, then to Sale', async () => {
  const user = await openSavedInvoice();
  await user.click(screen.getByRole('button', { name: 'Edit Invoice' }));
  await screen.findByRole('heading', { name: 'Edit Invoice' });
  await user.click(screen.getByRole('textbox', { name: 'Notes (optional)' }));

  // Nothing changed, so no "Discard?" question.
  await user.keyboard('{Escape}');
  expect(
    await screen.findByRole('button', { name: 'Back to Sales' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('heading', { name: 'Edit Invoice' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  await user.keyboard('{Escape}');
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Sales' }),
  ).toBeVisible();
});

it('closes an invoice dialog with Esc and stays on the invoice', async () => {
  const user = await openSavedInvoice();
  await user.click(screen.getByRole('button', { name: 'Cancel invoice' }));
  expect(
    await screen.findByRole('dialog', { name: 'Cancel this invoice?' }),
  ).toBeVisible();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Back to Sales' })).toBeVisible();
  expect(
    screen.queryByRole('heading', { level: 1, name: 'Sales' }),
  ).not.toBeInTheDocument();
});
