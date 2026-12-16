import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Party } from '../../../../../packages/contracts';
import { InvoiceMetadata } from './InvoiceMetadata';

const parties: Party[] = [
  {
    id: 'party-1',
    name: 'Synthetic Party',
    phone: '',
    address: '44 Example Society\nSurat',
    city: 'Example City',
    partyType: 'CUSTOMER',
    outstandingPaise: '10500',
  },
  {
    id: 'party-2',
    name: 'Legacy Party',
    phone: '',
    address: 'Address mentions Surat',
    city: '',
    partyType: 'CUSTOMER',
    outstandingPaise: '9223372036854775807',
  },
];

function metadata(onPartyChange = vi.fn(), onPartyChosen = vi.fn()) {
  return (
    <InvoiceMetadata
      parties={parties}
      partyId=""
      invoiceDate="16/10/2026"
      dueDate=""
      saving={false}
      partyInput={createRef<HTMLInputElement>()}
      onPartyChange={onPartyChange}
      onPartyChosen={onPartyChosen}
      onAddParty={vi.fn()}
      onInvoiceDateChange={vi.fn()}
      onDueDateChange={vi.fn()}
    />
  );
}

it('identifies a Party by structured City, explicit Address and exact current outstanding', async () => {
  const user = userEvent.setup();
  render(metadata());
  await user.type(screen.getByRole('combobox', { name: 'Party' }), 'Synthetic');
  const option = screen.getByRole('option', { name: /Synthetic Party/ });
  expect(option).toHaveTextContent('City: Example City');
  expect(option).toHaveTextContent('Address: 44 Example Society Surat');
  expect(option).toHaveTextContent('Current outstanding: ₹105.00');
});

it('searches Name and City while preserving keyboard Enter, Tab and Escape behavior', async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  const chosen = vi.fn();
  render(metadata(change, chosen));
  const input = screen.getByRole('combobox', { name: 'Party' });
  await user.type(input, 'EXAMPLE CITY');
  expect(screen.getAllByRole('option')).toHaveLength(1);
  const option = screen.getByRole('option', { name: /Synthetic Party/ });
  expect(input).toHaveAttribute('aria-activedescendant', option.id);
  await user.keyboard('{Enter}');
  expect(change).toHaveBeenLastCalledWith('party-1');
  expect(chosen).toHaveBeenCalledOnce();
  await user.clear(input);
  await user.type(input, 'Legacy');
  expect(screen.getByRole('option')).toHaveTextContent('City not provided');
  expect(screen.getByRole('option')).toHaveTextContent(
    'Current outstanding: ₹92,23,37,20,36,85,47,758.07',
  );
  await user.tab();
  expect(change).toHaveBeenLastCalledWith('party-2');
  expect(chosen).toHaveBeenCalledTimes(2);
  await user.clear(input);
  await user.type(input, 'Surat');
  expect(screen.queryByRole('option')).not.toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
});

it('lists only Customer and Both Parties for a sale, but keeps the chosen Party (#90)', async () => {
  const user = userEvent.setup();
  const typed: Party[] = [
    { ...parties[0], id: 'c', name: 'Synthetic Customer' },
    {
      ...parties[0],
      id: 's',
      name: 'Synthetic Supplier',
      partyType: 'SUPPLIER',
    },
    { ...parties[0], id: 'b', name: 'Synthetic Both', partyType: 'BOTH' },
  ];
  const props = {
    parties: typed,
    invoiceDate: '16/10/2026',
    dueDate: '',
    saving: false,
    partyInput: createRef<HTMLInputElement>(),
    onPartyChange: vi.fn(),
    onPartyChosen: vi.fn(),
    onAddParty: vi.fn(),
    onInvoiceDateChange: vi.fn(),
    onDueDateChange: vi.fn(),
  };
  const { unmount } = render(<InvoiceMetadata {...props} partyId="" />);
  await user.type(screen.getByRole('combobox', { name: 'Party' }), 'Synthetic');
  expect(
    screen.getAllByRole('option').map((option) => option.textContent),
  ).toEqual([
    expect.stringContaining('Synthetic Customer'),
    expect.stringContaining('Synthetic Both'),
  ]);
  unmount();
  // An old draft for a Party that is now Supplier still shows that Party.
  render(<InvoiceMetadata {...props} partyId="s" />);
  expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue(
    'Synthetic Supplier',
  );
});
