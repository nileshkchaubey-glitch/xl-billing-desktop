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
import { ItemDialog, PartyCityDialog, PartyDialog } from './MasterDialogs';

const render = (ui: ReactElement) =>
  renderPlain(ui, { wrapper: ToastProvider });

it('creates optional trimmed City and preserves all input after a failed save', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    createParty: vi
      .fn()
      .mockRejectedValueOnce(new Error('Synthetic database locked'))
      .mockResolvedValue({ ...party, city: 'Example City' }),
  });
  const created = vi.fn();
  const close = vi.fn();
  render(
    <PartyDialog
      open
      api={api}
      existing={[]}
      onCreated={created}
      onClose={close}
    />,
  );
  await user.type(
    screen.getByRole('textbox', { name: 'Party name' }),
    '  Synthetic Party  ',
  );
  await user.type(
    screen.getByRole('textbox', { name: 'City (optional)' }),
    '  Example City  ',
  );
  await user.type(
    screen.getByRole('textbox', { name: 'Address (optional)' }),
    'Different Address',
  );
  await user.click(screen.getByRole('button', { name: 'Create Party' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic database locked',
  );
  expect(screen.getByRole('textbox', { name: 'City (optional)' })).toHaveValue(
    '  Example City  ',
  );
  expect(created).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Create Party' }));
  expect(api.createParty).toHaveBeenLastCalledWith({
    name: party.name,
    city: 'Example City',
    partyType: 'CUSTOMER',
    phone: '',
    address: 'Different Address',
    creation: {
      idempotencyKey: expect.any(String),
      openingBalancePaise: '0',
      openingDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    },
  });
  expect(created).toHaveBeenCalledWith({ ...party, city: 'Example City' });
  expect(close).toHaveBeenCalledOnce();
});

it('edits only the same Party ID and retains City after rejection until successful retry', async () => {
  const user = userEvent.setup();
  const saved = {
    ...party,
    city: 'New Example City',
    outstandingPaise: '9701',
  };
  const api = makeApi({
    updatePartyCity: vi
      .fn()
      .mockRejectedValueOnce(new Error('Synthetic City save failed'))
      .mockResolvedValue(saved),
  });
  const updated = vi.fn();
  const close = vi.fn();
  render(
    <PartyCityDialog
      api={api}
      party={{ ...party, city: 'Old City' }}
      onUpdated={updated}
      onClose={close}
    />,
  );
  const city = screen.getByRole('textbox', { name: 'City (optional)' });
  expect(city).toHaveFocus();
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
  await user.clear(city);
  await user.type(city, ' New Example City ');
  await user.click(screen.getByRole('button', { name: 'Save City' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic City save failed',
  );
  expect(city).toHaveValue(' New Example City ');
  expect(updated).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Save City' }));
  expect(api.updatePartyCity).toHaveBeenLastCalledWith({
    partyId: party.id,
    city: 'New Example City',
  });
  expect(updated).toHaveBeenCalledWith(saved);
  expect(close).toHaveBeenCalledOnce();
});

it('counts City Unicode scalar characters and permits clearing optional City', async () => {
  const user = userEvent.setup();
  const api = makeApi();
  render(
    <PartyCityDialog
      api={api}
      party={party}
      onUpdated={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  const city = screen.getByRole('textbox', { name: 'City (optional)' });
  fireEvent.change(city, { target: { value: 'X'.repeat(161) } });
  await user.click(screen.getByRole('button', { name: 'Save City' }));
  expect(city).toHaveAccessibleDescription(
    /City must have at most 160 characters\./,
  );
  expect(city).toHaveFocus();
  expect(api.updatePartyCity).not.toHaveBeenCalled();
  const supplementary = String.fromCodePoint(0x1f3d9).repeat(160);
  fireEvent.change(city, { target: { value: supplementary } });
  await user.click(screen.getByRole('button', { name: 'Save City' }));
  await waitFor(() =>
    expect(api.updatePartyCity).toHaveBeenCalledWith({
      partyId: party.id,
      city: supplementary,
    }),
  );
  fireEvent.change(city, { target: { value: '   ' } });
  await user.click(screen.getByRole('button', { name: 'Save City' }));
  expect(api.updatePartyCity).toHaveBeenLastCalledWith({
    partyId: party.id,
    city: '',
  });
});

it('initializes Party name once per opening and resets unrelated fields on reopen', async () => {
  const user = userEvent.setup();
  const props = {
    api: makeApi(),
    existing: [],
    onCreated: vi.fn(),
    onClose: vi.fn(),
  };
  const view = render(
    <PartyDialog {...props} open initialName="  First Synthetic Party  " />,
  );
  const name = screen.getByRole('textbox', { name: 'Party name' });
  expect(name).toHaveValue('First Synthetic Party');
  expect(name).toHaveFocus();
  await user.type(name, ' edited');
  await user.type(screen.getByLabelText('City (optional)'), 'Old City');
  view.rerender(
    <PartyDialog
      {...props}
      open
      initialName="Async refresh must not overwrite"
    />,
  );
  expect(name).toHaveValue('First Synthetic Party edited');
  view.rerender(<PartyDialog {...props} open={false} />);
  view.rerender(
    <PartyDialog {...props} open initialName="Second Synthetic Party" />,
  );
  expect(screen.getByRole('textbox', { name: 'Party name' })).toHaveValue(
    'Second Synthetic Party',
  );
  expect(screen.getByLabelText('City (optional)')).toHaveValue('');
  expect(screen.getByLabelText('Address (optional)')).toHaveValue('');
});

it('resets Item defaults, rejects a prefilled duplicate and keeps edited name after save failure', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    createItem: vi
      .fn()
      .mockRejectedValue(new Error('Synthetic create failure')),
  });
  const props = { api, existing: [item], onCreated: vi.fn(), onClose: vi.fn() };
  const view = render(
    <ItemDialog {...props} open initialName={` ${item.name.toUpperCase()} `} />,
  );
  await user.click(screen.getByRole('button', { name: 'Create Item' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Not saved. Check the fields in red.',
  );
  expect(api.createItem).not.toHaveBeenCalled();
  const name = screen.getByLabelText('Item name');
  expect(name).toHaveAccessibleDescription(
    'This Item name already exists. Type another name.',
  );
  expect(name).toHaveFocus();
  await user.clear(name);
  await user.type(name, 'New Synthetic Item');
  await user.clear(screen.getByLabelText('Unit'));
  await user.type(screen.getByLabelText('Unit'), 'kg');
  await user.selectOptions(screen.getByLabelText(/Qty decimal places/), '3');
  await user.click(screen.getByRole('button', { name: 'Create Item' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic create failure',
  );
  view.rerender(<ItemDialog {...props} open initialName="Refreshed name" />);
  expect(name).toHaveValue('New Synthetic Item');
  view.rerender(<ItemDialog {...props} open={false} />);
  view.rerender(<ItemDialog {...props} open initialName="" />);
  expect(screen.getByLabelText('Item name')).toHaveValue('');
  expect(screen.getByLabelText('Unit')).toHaveValue('pcs');
  expect(screen.getByLabelText('Sale rate (₹)')).toHaveValue('0.00');
  expect(screen.getByLabelText(/Qty decimal places/)).toHaveValue('0');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('does not let a creation response from an unmounted dialog close a fresh session', async () => {
  const user = userEvent.setup();
  let complete: (value: typeof item) => void = () => undefined;
  const api = makeApi({
    createItem: vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    ),
  });
  const props = { api, existing: [], onCreated: vi.fn(), onClose: vi.fn() };
  const view = render(
    <ItemDialog {...props} open initialName="First Pending Item" />,
  );
  await user.click(screen.getByRole('button', { name: 'Create Item' }));
  await waitFor(() => expect(api.createItem).toHaveBeenCalledOnce());
  view.rerender(<ItemDialog {...props} open={false} />);
  view.rerender(
    <ItemDialog {...props} open initialName="Fresh Item Session" />,
  );
  await act(async () => complete(item));
  expect(screen.getByLabelText('Item name')).toHaveValue('Fresh Item Session');
  expect(props.onCreated).not.toHaveBeenCalled();
  expect(props.onClose).not.toHaveBeenCalled();
});

it('sends exact opening paise and a stable request key after a transport retry', async () => {
  const user = userEvent.setup();
  const create = vi
    .fn()
    .mockRejectedValueOnce(new Error('Synthetic transport interrupted'))
    .mockResolvedValue({ ...party, outstandingPaise: '123457' });
  const created = vi.fn();
  render(
    <PartyDialog
      open
      initialName="Synthetic Manual"
      existing={[]}
      api={makeApi({ createParty: create })}
      onClose={vi.fn()}
      onCreated={created}
    />,
  );
  const amount = screen.getByLabelText('Opening Balance (INR)');
  expect(amount).toHaveValue('0.00');
  await user.clear(amount);
  await user.type(amount, '1234.57');
  fireEvent.change(screen.getByLabelText('Opening date'), {
    target: { value: '2026-10-01' },
  });
  await user.click(screen.getByRole('button', { name: 'Create Party' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic transport interrupted',
  );
  await user.click(screen.getByRole('button', { name: 'Create Party' }));
  expect(create.mock.calls[0][0]).toEqual(create.mock.calls[1][0]);
  expect(create.mock.calls[1][0].creation).toMatchObject({
    openingBalancePaise: '123457',
    openingDate: '2026-10-01',
  });
  expect(created).toHaveBeenCalledWith({
    ...party,
    outstandingPaise: '123457',
  });
});
it('rejects negative and fractional paise before creating Party or debt', async () => {
  const user = userEvent.setup();
  const api = makeApi();
  render(
    <PartyDialog
      open
      initialName="Synthetic Invalid Opening"
      existing={[]}
      api={api}
      onClose={vi.fn()}
      onCreated={vi.fn()}
    />,
  );
  for (const value of ['-1', '1.001']) {
    fireEvent.change(screen.getByLabelText('Opening Balance (INR)'), {
      target: { value },
    });
    await user.click(screen.getByRole('button', { name: 'Create Party' }));
    expect(screen.getByLabelText('Opening Balance (INR)')).toHaveFocus();
    expect(
      screen.getByLabelText('Opening Balance (INR)'),
    ).toHaveAccessibleDescription(/Enter a number like 500 or 500\.50\./);
  }
  expect(api.createParty).not.toHaveBeenCalled();
  // A Supplier has no opening balance: its old mistakes and values do not count.
  fireEvent.change(screen.getByLabelText('Opening date'), {
    target: { value: '' },
  });
  await user.click(screen.getByRole('button', { name: 'Create Party' }));
  expect(screen.getByRole('alert')).toBeVisible();
  await user.selectOptions(screen.getByLabelText('Party type'), 'SUPPLIER');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Create Party' }));
  expect(api.createParty).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      creation: expect.objectContaining({
        openingBalancePaise: '0',
        openingDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      }),
    }),
  );
});

it('defaults Party type to Customer and hides opening balance for a Supplier (#90)', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    createParty: vi.fn().mockResolvedValue({ ...party, partyType: 'SUPPLIER' }),
  });
  render(
    <PartyDialog
      open
      api={api}
      existing={[]}
      onCreated={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  const type = screen.getByRole('combobox', { name: 'Party type' });
  expect(type).toHaveValue('CUSTOMER');
  expect(
    Array.from((type as HTMLSelectElement).options).map((o) => o.text),
  ).toEqual(['Customer', 'Supplier', 'Both']);
  expect(screen.getByLabelText('Opening Balance (INR)')).toBeVisible();
  await user.type(
    screen.getByRole('textbox', { name: 'Party name' }),
    'Synthetic Supplier',
  );
  await user.selectOptions(type, 'SUPPLIER');
  expect(screen.queryByLabelText('Opening Balance (INR)')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Create Party' }));
  expect(api.createParty).toHaveBeenCalledWith(
    expect.objectContaining({
      name: 'Synthetic Supplier',
      partyType: 'SUPPLIER',
      creation: expect.objectContaining({ openingBalancePaise: '0' }),
    }),
  );
});

it('offers only Customer and Both when quick-creating from New Sale (#90)', () => {
  render(
    <PartyDialog
      open
      api={makeApi()}
      existing={[]}
      onCreated={vi.fn()}
      onClose={vi.fn()}
      typeOptions={['CUSTOMER', 'BOTH']}
    />,
  );
  const type = screen.getByRole('combobox', { name: 'Party type' });
  expect(type).toHaveValue('CUSTOMER');
  expect(
    Array.from((type as HTMLSelectElement).options).map((o) => o.value),
  ).toEqual(['CUSTOMER', 'BOTH']);
});

it('shows every mistake under its field, saves with Enter after the fix and shows the saved message', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    createItem: vi.fn().mockResolvedValue({ ...item, name: 'Paper Cup' }),
  });
  const close = vi.fn();
  render(
    <ItemDialog
      open
      api={api}
      existing={[item]}
      onCreated={vi.fn()}
      onClose={close}
    />,
  );
  const name = screen.getByLabelText('Item name');
  const unit = screen.getByLabelText('Unit');
  const rate = screen.getByLabelText('Sale rate (₹)');
  await user.clear(unit);
  await user.clear(rate);
  await user.type(rate, '4.205{Enter}');
  expect(name).toHaveAccessibleDescription('Type the Item name.');
  expect(unit).toHaveAccessibleDescription('Type the unit, like pcs or kg.');
  expect(rate).toHaveAccessibleDescription(
    'Enter a number like 500 or 500.50.',
  );
  expect(name).toHaveFocus();
  await user.keyboard('Paper Cup');
  expect(name).not.toHaveAttribute('aria-invalid');
  await user.type(unit, 'pcs');
  await user.clear(rate);
  await user.type(rate, '4.20');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  // Enter saves from a select too.
  screen.getByLabelText('Qty decimal places').focus();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(api.createItem).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ name: 'Paper Cup', saleRatePaise: '420' }),
  );
  expect(screen.getByText(/^Item added · Paper Cup · ₹/)).toBeVisible();
});

it('closes at once when nothing was changed and asks before it loses typed work', async () => {
  const user = userEvent.setup();
  const close = vi.fn();
  render(
    <PartyDialog
      open
      initialName="Typed in search"
      api={makeApi()}
      existing={[]}
      onCreated={vi.fn()}
      onClose={close}
    />,
  );
  await user.keyboard('{Escape}');
  expect(close).toHaveBeenCalledOnce();
  const phone = screen.getByLabelText('Phone (optional)');
  await user.type(phone, '98{Escape}');
  const question = screen.getByRole('dialog', { name: 'Discard changes?' });
  expect(question).toBeVisible();
  // Enter in the question keeps editing, so it loses nothing.
  await user.keyboard('{Enter}');
  expect(question).not.toBeInTheDocument();
  await waitFor(() => expect(phone).toHaveFocus());
  expect(phone).toHaveValue('98');
  expect(close).toHaveBeenCalledOnce();
  await user.keyboard('{Escape}');
  await user.click(screen.getByRole('button', { name: 'Discard' }));
  expect(close).toHaveBeenCalledTimes(2);
});
