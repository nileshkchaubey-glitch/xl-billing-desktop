import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import {
  item,
  makeApi,
  party,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';

it('refreshes Party and Item register/lookup data in place without creating masters or clearing a draft', async () => {
  const user = userEvent.setup();
  const changedParty = { ...party, name: 'Corrected Synthetic Party' };
  const changedItem = {
    ...item,
    name: 'Corrected Synthetic Item',
    saleRatePaise: '12345',
  };
  const api = makeApi({
    updateParty: vi.fn().mockResolvedValue(changedParty),
    updateItem: vi.fn().mockResolvedValue(changedItem),
  });
  render(<App api={api} />);
  await user.click(await screen.findByRole('button', { name: 'Parties' }));
  await user.click(
    screen.getByRole('button', { name: `Edit Party ${party.name}` }),
  );
  await user.clear(screen.getByLabelText('Party name'));
  await user.type(screen.getByLabelText('Party name'), changedParty.name);
  await user.click(screen.getByRole('button', { name: 'Save Party' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(
    screen.getByRole('button', { name: `Edit Party ${changedParty.name}` }),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: `Edit City for ${changedParty.name}` }),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Items' }));
  await user.click(
    screen.getByRole('button', { name: `Edit Item ${item.name}` }),
  );
  await user.clear(screen.getByLabelText('Item name'));
  await user.type(screen.getByLabelText('Item name'), changedItem.name);
  await user.clear(screen.getByLabelText('Sale rate (₹)'));
  await user.type(screen.getByLabelText('Sale rate (₹)'), '123.45');
  await user.click(screen.getByRole('button', { name: 'Save Item' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(
    screen.getByRole('button', { name: `Edit Item ${changedItem.name}` }),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: /New Sale/ }));
  const partyPicker = screen.getByRole('combobox', { name: 'Party' });
  await user.type(partyPicker, 'Corrected');
  await user.click(
    await screen.findByRole('option', { name: new RegExp(changedParty.name) }),
  );
  expect(partyPicker).toHaveValue(changedParty.name);
  const itemPicker = screen.getByRole('combobox', { name: 'Item 1' });
  await user.type(itemPicker, 'Corrected');
  await user.click(
    await screen.findByRole('option', { name: new RegExp(changedItem.name) }),
  );
  expect(itemPicker).toHaveValue(changedItem.name);
  expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue('123.45');
  expect(api.createParty).not.toHaveBeenCalled();
  expect(api.createItem).not.toHaveBeenCalled();
  expect(api.clearDraft).not.toHaveBeenCalled();
});
