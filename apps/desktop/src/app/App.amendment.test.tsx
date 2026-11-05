import { render, screen, waitFor, within } from '@testing-library/react';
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

it('keeps an Item created during amendment in the App catalog after cancelling the amendment', async () => {
  const user = userEvent.setup();
  const created = {
    ...item,
    id: 'new-master',
    name: 'New Edit Master',
    saleRatePaise: '2345',
  };
  const api = makeApi({
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [party],
      items: [item],
      invoices: [record],
      draft: null,
    }),
    createItem: vi.fn().mockResolvedValue(created),
  });
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await user.click(screen.getByRole('button', { name: 'Sales' }));
  await user.click(
    screen.getByRole('button', {
      name: `Open invoice ${record.invoiceNumber}`,
    }),
  );
  await user.click(await screen.findByRole('button', { name: 'Edit Invoice' }));
  const picker = screen.getByRole('combobox', { name: 'Edit Item 1' });
  await user.click(picker);
  await user.type(picker, created.name);
  await user.keyboard('{Alt>}n{/Alt}');
  const add = screen.getByRole('dialog', { name: 'Add Item' });
  await user.clear(within(add).getByLabelText('Sale rate (₹)'));
  await user.type(within(add).getByLabelText('Sale rate (₹)'), '23.45');
  await user.click(within(add).getByRole('button', { name: 'Create Item' }));
  await waitFor(() => expect(picker).toHaveFocus());
  expect(screen.getByLabelText('Edit Rate 1')).toHaveValue('23.45');
  await user.click(screen.getByRole('button', { name: 'Cancel Editing' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  await user.click(screen.getByRole('button', { name: 'Items' }));
  expect(screen.getByRole('cell', { name: created.name })).toBeVisible();
  expect(api.createItem).toHaveBeenCalledOnce();
  expect(api.bootstrap).toHaveBeenCalledOnce();
  expect(api.amendInvoice).not.toHaveBeenCalled();
  expect(api.createInvoice).not.toHaveBeenCalled();
  expect(api.updateItem).not.toHaveBeenCalled();
});
