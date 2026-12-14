import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import {
  business,
  draft,
  item,
  makeApi,
  party,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';

// #75: Esc on New Sale works like Cancel / Back once nothing is open.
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
