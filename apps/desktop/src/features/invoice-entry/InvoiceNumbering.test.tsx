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
  await within(dialog).findByText('Indicative next number: XL/2026-27/000001');
  await user.selectOptions(
    within(dialog).getByLabelText('Invoice number format'),
    'INV_CONTINUOUS',
  );
  await user.click(
    within(dialog).getByRole('button', { name: 'Save invoice numbering' }),
  );
  await within(dialog).findByText(/Invoice numbering saved/);
  await user.selectOptions(
    within(dialog).getByLabelText('Entry column preset'),
    'DETAILS',
  );
  await user.click(
    within(dialog).getByRole('button', { name: 'Save entry columns' }),
  );
  await within(dialog).findByText('Entry columns saved.');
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
