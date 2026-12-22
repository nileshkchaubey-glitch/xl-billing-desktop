import {
  act,
  fireEvent,
  render as renderPlain,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { expect, it, vi } from 'vitest';
import { ToastProvider } from '../../components/SaveMessages';
import { item, makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { ItemDialog, PartyDialog } from './MasterDialogs';

const render = (ui: ReactElement) =>
  renderPlain(ui, { wrapper: ToastProvider });

it('edits the same Party without opening input, preserves errors and locks duplicate submits', async () => {
  const user = userEvent.setup();
  let finish: (value: typeof party) => void = () => undefined;
  const api = makeApi({
    updateParty: vi
      .fn()
      .mockRejectedValueOnce(new Error('Synthetic locked'))
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      ),
  });
  const saved = vi.fn(),
    close = vi.fn();
  render(
    <PartyDialog
      open
      editing={party}
      api={api}
      existing={[party]}
      onCreated={saved}
      onClose={close}
    />,
  );
  expect(screen.getByRole('heading', { name: 'Edit Party' })).toBeVisible();
  expect(
    screen.queryByLabelText('Opening Balance (INR)'),
  ).not.toBeInTheDocument();
  await user.clear(screen.getByLabelText('Party name'));
  await user.type(
    screen.getByLabelText('Party name'),
    'Corrected Synthetic Party',
  );
  await user.type(screen.getByLabelText('Phone (optional)'), '123');
  await user.type(
    screen.getByLabelText('Address (optional)'),
    'Changed address',
  );
  await user.type(screen.getByLabelText('City (optional)'), 'Changed City');
  await user.click(screen.getByRole('button', { name: 'Save Party' }));
  expect(await screen.findByText('Synthetic locked')).toBeVisible();
  expect(screen.getByLabelText('Party name')).toHaveValue(
    'Corrected Synthetic Party',
  );
  const form = screen
    .getByRole('button', { name: 'Save Party' })
    .closest('form')!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(api.updateParty).toHaveBeenCalledTimes(2);
  expect(api.updateParty).toHaveBeenLastCalledWith({
    partyId: party.id,
    name: 'Corrected Synthetic Party',
    phone: '123',
    address: 'Changed address',
    city: 'Changed City',
    partyType: 'CUSTOMER',
  });
  await user.keyboard('{Escape}');
  expect(close).not.toHaveBeenCalled();
  await act(async () =>
    finish({ ...party, name: 'Corrected Synthetic Party' }),
  );
  expect(saved).toHaveBeenCalledWith(expect.objectContaining({ id: party.id }));
  expect(close).toHaveBeenCalledOnce();
  expect(api.createParty).not.toHaveBeenCalled();
});

it('edits exact default rate only, keeps Unit/precision fixed and retries after failure', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    updateItem: vi
      .fn()
      .mockRejectedValueOnce(new Error('Synthetic audit failed'))
      .mockResolvedValue({ ...item, saleRatePaise: '9007199254740993' }),
  });
  const saved = vi.fn();
  render(
    <ItemDialog
      open
      editing={item}
      api={api}
      existing={[item]}
      onCreated={saved}
      onClose={vi.fn()}
    />,
  );
  expect(screen.getByLabelText('Unit')).toHaveAttribute('readonly');
  expect(
    screen.getByRole('combobox', { name: /^Qty decimal places/ }),
  ).toBeDisabled();
  const rate = screen.getByLabelText('Sale rate (₹)');
  await user.clear(rate);
  await user.type(rate, '-1');
  await user.click(screen.getByRole('button', { name: 'Save Item' }));
  expect(api.updateItem).not.toHaveBeenCalled();
  await user.clear(rate);
  await user.type(rate, '90071992547409.93');
  await user.type(screen.getByLabelText('Brand (optional)'), 'New brand');
  await user.type(screen.getByLabelText('Packing (optional)'), 'New pack');
  await user.click(screen.getByRole('button', { name: 'Save Item' }));
  expect(await screen.findByText('Synthetic audit failed')).toBeVisible();
  expect(rate).toHaveValue('90071992547409.93');
  await user.click(screen.getByRole('button', { name: 'Save Item' }));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(api.updateItem).toHaveBeenLastCalledWith({
    itemId: item.id,
    name: item.name,
    saleRatePaise: '9007199254740993',
    brand: 'New brand',
    packing: 'New pack',
  });
  expect(api.createItem).not.toHaveBeenCalled();
});

it('rejects other master names but permits the unchanged name of a pre-existing duplicate identity', async () => {
  const user = userEvent.setup(),
    api = makeApi();
  const { unmount } = render(
    <PartyDialog
      open
      editing={party}
      api={api}
      existing={[
        party,
        { ...party, id: 'duplicate' },
        { ...party, id: 'other', name: 'Reserved Party' },
      ]}
      onCreated={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Save Party' }));
  expect(api.updateParty).toHaveBeenCalledOnce();
  await user.clear(screen.getByLabelText('Party name'));
  await user.type(screen.getByLabelText('Party name'), 'reserved party');
  await user.click(screen.getByRole('button', { name: 'Save Party' }));
  expect(api.updateParty).toHaveBeenCalledOnce();
  unmount();
  render(
    <ItemDialog
      open
      editing={item}
      api={api}
      existing={[item, { ...item, id: 'other', name: 'Reserved Item' }]}
      onCreated={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await user.clear(screen.getByLabelText('Item name'));
  await user.type(screen.getByLabelText('Item name'), 'reserved item');
  await user.click(screen.getByRole('button', { name: 'Save Item' }));
  expect(api.updateItem).not.toHaveBeenCalled();
});
