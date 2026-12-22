import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import {
  business,
  item,
  makeApi,
  party,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';
import { openPage } from './testNavigation';

const buyer = {
  ...party,
  id: 'buyer',
  name: 'Demo Traders',
  city: 'Surat',
  phone: '9800000001',
  outstandingPaise: '15000',
};
const bills = [
  { id: 'old', date: '2026-10-01', reference: 'XL/001', balancePaise: '10000' },
  { id: 'new', date: '2026-10-09', reference: 'XL/002', balancePaise: '5000' },
].map((bill) => ({ ...bill, kind: 'INVOICE' }));

async function openForm(createPayment = vi.fn()) {
  const user = userEvent.setup();
  const api = makeApi({
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [party, buyer],
      items: [item],
      invoices: [],
      draft: null,
    }),
    financialReport: vi.fn().mockResolvedValue({ rows: bills, totalRows: 2 }),
    createPayment,
  });
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await openPage(user, 'Payment-In');
  await screen.findByRole('heading', { name: 'Payment-In' });
  return { user, api };
}
const amount = () => screen.getByLabelText('Receipt amount (₹)');

it('takes a receipt with the keyboard only: one save, a saved message and an empty form', async () => {
  let finish!: () => void;
  const createPayment = vi.fn(
    (input) =>
      new Promise((resolve) => {
        finish = () => resolve({ ...input, partyName: buyer.name });
      }),
  );
  const { user } = await openForm(createPayment);
  const picker = screen.getByRole('combobox', { name: 'Party' });
  expect(picker).toHaveFocus();
  expect(picker).toHaveAttribute('aria-expanded', 'false');
  await user.keyboard('98000');
  expect(
    screen.getByRole('option', { name: /Surat · To receive ₹150.00/ }),
  ).toBeVisible();
  await user.keyboard('{Enter}');
  expect(amount()).toHaveFocus();
  await user.keyboard('120');
  await screen.findByText('01/10/2026');
  // Nothing is matched until the user asks for it.
  expect(screen.getByLabelText('Allocate to XL/001')).toHaveValue('');
  await user.keyboard('{Alt>}a{/Alt}');
  expect(screen.getByLabelText('Allocate to XL/001')).toHaveValue('100.00');
  expect(screen.getByLabelText('Allocate to XL/002')).toHaveValue('20.00');
  // Enter only moves on.
  await user.keyboard('{Enter}');
  expect(screen.getByLabelText('Payment method')).toHaveFocus();
  expect(createPayment).not.toHaveBeenCalled();

  await user.keyboard('{F8}{F8}{Control>}s{/Control}');
  expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  finish();
  expect(
    await screen.findByText('Receipt saved · ₹120.00 · Demo Traders'),
  ).toBeVisible();
  expect(createPayment).toHaveBeenCalledOnce();
  expect(screen.getByText('Last saved: ₹120.00 · Demo Traders')).toBeVisible();
  expect(amount()).toHaveValue('');
  await waitFor(() => expect(picker).toHaveFocus());
  expect(picker).toHaveValue('');
  // One more press after the save must not hide the message behind an error.
  await user.keyboard('{F8}');
  expect(screen.getByText('Last saved: ₹120.00 · Demo Traders')).toBeVisible();
  expect(
    screen.getByText('Receipt saved · ₹120.00 · Demo Traders'),
  ).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(createPayment).toHaveBeenCalledOnce();
  await user.type(amount(), '5');
  expect(screen.queryByText(/Last saved/)).not.toBeInTheDocument();
  // Nothing typed any more: Esc in the Party box goes back without a question.
  await user.keyboard('{Backspace}{F2}{Escape}');
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Sales' }),
  ).toBeVisible();
});

it('keeps everything typed after a failed save and shows each mistake at its field', async () => {
  const createPayment = vi
    .fn()
    .mockRejectedValue(new Error('Synthetic save failure'));
  const { user } = await openForm(createPayment);
  await user.keyboard('{F8}');
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Not saved. Check the fields in red.',
  );
  const picker = screen.getByRole('combobox', { name: 'Party' });
  expect(picker).toHaveFocus();
  expect(picker).toHaveAccessibleDescription(/Choose a party\./);
  expect(amount()).toHaveAccessibleDescription('Amount must be more than 0.');

  await user.type(picker, 'demo{Enter}');
  await user.type(amount(), '120');
  await screen.findByLabelText('Allocate to XL/001');
  await user.keyboard('{F8}');
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Match the full amount to bills: ₹120.00 left to match.',
  );
  expect(screen.getByLabelText('Allocate to XL/001')).toHaveFocus();
  await user.keyboard('120{F8}');
  expect(
    screen.getByLabelText('Allocate to XL/001'),
  ).toHaveAccessibleDescription('Only ₹100.00 is due.');
  expect(createPayment).not.toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: 'Fill oldest first' }));
  await user.type(screen.getByLabelText('Notes'), 'cash box{F8}');
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Not saved. Synthetic save failure',
  );
  expect(amount()).toHaveValue('120');
  expect(screen.getByLabelText('Allocate to XL/002')).toHaveValue('20.00');
  expect(screen.getByLabelText('Notes')).toHaveValue('cash box');
  await waitFor(() => expect(screen.getByLabelText('Notes')).toHaveFocus());
});

it('Esc, Cancel and page links ask first only when something is typed', async () => {
  const { user } = await openForm();
  // A chosen party alone is not typed work: the first Esc goes back to Sale.
  await user.keyboard('demo{Enter}{Escape}');
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Sales' }),
  ).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  await openPage(user, 'Recycle Bin');
  await openPage(user, 'Payment-In');
  await user.type(amount(), '75{Escape}');
  expect(
    screen.getByRole('dialog', { name: 'Discard changes?' }),
  ).toHaveTextContent('This receipt is not saved.');
  expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(amount()).toHaveValue('75');
  expect(amount()).toHaveFocus();

  await openPage(user, 'Home');
  await user.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(amount()).toHaveValue('75');

  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await user.click(screen.getByRole('button', { name: 'Discard' }));
  expect(
    await screen.findByRole('heading', { name: 'Recycle Bin' }),
  ).toBeVisible();
  await openPage(user, 'Payment-In');
  expect(amount()).toHaveValue('');

  // A typed date is work too.
  const date = screen.getByLabelText('Payment date');
  await user.clear(date);
  await user.type(date, '01/10/2026{Escape}');
  expect(
    screen.getByRole('dialog', { name: 'Discard changes?' }),
  ).toBeVisible();
});

it('offers Try again when the unpaid bills could not be loaded', async () => {
  const { user, api } = await openForm();
  vi.mocked(api.financialReport).mockRejectedValueOnce(
    new Error('Synthetic load failure'),
  );
  await user.keyboard('demo{Enter}');
  expect(
    await screen.findByText('Unpaid bills could not be loaded.'),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByLabelText('Allocate to XL/001')).toBeVisible();
});
