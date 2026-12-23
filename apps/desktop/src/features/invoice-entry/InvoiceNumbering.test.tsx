import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import App from '../../app/App';
import {
  business,
  draft,
  item,
  makeApi,
  party,
} from './InvoiceEditor.fixtures';

it('opens the shared settings editor over a dirty draft, preserves entry values and restores shortcuts/focus', async () => {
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
  vi.mocked(api.getInvoiceNumbering)
    .mockResolvedValueOnce({ mode: 'XL_FY' })
    .mockResolvedValue({ mode: 'INV_CONTINUOUS' });
  render(<App api={api} />);
  await user.click(await screen.findByRole('button', { name: 'Resume draft' }));
  const qty = screen.getByRole('textbox', { name: 'Qty 1' });
  await user.clear(qty);
  await user.type(qty, '31');
  const gear = screen.getByRole('button', { name: 'New Sale settings' });
  await user.click(gear);
  const dialog = screen.getByRole('dialog', { name: 'New Sale settings' });
  fireEvent.keyDown(window, { key: 'F2' });
  fireEvent.keyDown(window, { key: 'F8' });
  fireEvent.keyDown(window, { key: 'F9' });
  expect(api.createInvoice).not.toHaveBeenCalled();
  await within(dialog).findByText('XL/2026-27/000001', { selector: 'strong' });
  await user.selectOptions(
    within(dialog).getByLabelText('Bill number style'),
    'INV_CONTINUOUS',
  );
  await user.click(
    within(dialog).getByRole('button', { name: 'Save bill numbers' }),
  );
  await screen.findByText(/^Bill numbers saved/);
  await user.selectOptions(
    within(dialog).getByLabelText('Columns in New Sale'),
    'DETAILS',
  );
  // A choice that is not saved is not lost without a question.
  await user.keyboard('{Escape}');
  await user.click(
    within(screen.getByRole('dialog', { name: 'Discard changes?' })).getByRole(
      'button',
      { name: 'Keep editing' },
    ),
  );
  expect(within(dialog).getByLabelText('Columns in New Sale')).toHaveValue(
    'DETAILS',
  );
  await user.click(
    within(dialog).getByRole('button', { name: 'Save columns' }),
  );
  await screen.findByText('New Sale columns saved');
  expect(api.savePreferences).toHaveBeenCalledWith({
    density: 'COMFORTABLE',
    salesColumns: 'DETAILED',
    entryColumns: 'DETAILS',
  });
  await user.keyboard('{Escape}');
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(gear).toHaveFocus();
  expect(screen.getByRole('textbox', { name: 'Qty 1' })).toBe(qty);
  expect(qty).toHaveValue('31');
  expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue('4.20');
  expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue(
    party.name,
  );
  expect(api.clearDraft).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: 'F2' });
  expect(screen.getByRole('combobox', { name: 'Party' })).toHaveFocus();
  fireEvent.keyDown(window, { key: 'F8' });
  await waitFor(() =>
    expect(api.createInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: draft.idempotencyKey,
        lines: [expect.objectContaining({ qty: '31' })],
      }),
    ),
  );
});
