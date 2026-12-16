import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { party } from '../invoice-entry/InvoiceEditor.fixtures';
import { PartyRegister } from './PartyRegister';

it('opens the selected Party history through the existing report callback', async () => {
  const user = userEvent.setup();
  const other = {
    ...party,
    id: 'second-party',
    name: 'Second Synthetic Party',
  };
  const history = vi.fn();
  const edit = vi.fn();
  render(
    <PartyRegister
      parties={[party, other]}
      search=""
      onSearch={vi.fn()}
      onAddParty={vi.fn()}
      onEditCity={edit}
      onViewHistory={history}
    />,
  );
  await user.click(
    screen.getByRole('button', { name: `Select Party ${other.name}` }),
  );
  await user.click(
    screen.getByRole('button', { name: `View history for ${other.name}` }),
  );
  expect(history).toHaveBeenCalledExactlyOnceWith(other);
  expect(edit).not.toHaveBeenCalled();
});

it('offers Receive Payment only for positive outstanding and passes the exact Party', async () => {
  const user = userEvent.setup();
  const small = {
    ...party,
    id: 'one-paise',
    name: 'One Paise Synthetic',
    outstandingPaise: '1',
  };
  const large = {
    ...party,
    id: 'large-debt',
    name: 'Large Synthetic',
    outstandingPaise: '9007199254740993',
  };
  const receive = vi.fn();
  render(
    <PartyRegister
      parties={[
        party,
        small,
        large,
        {
          ...party,
          id: 'credit',
          name: 'Synthetic Credit',
          outstandingPaise: '-1',
        },
      ]}
      search=""
      onSearch={vi.fn()}
      onAddParty={vi.fn()}
      onEditCity={vi.fn()}
      onReceivePayment={receive}
    />,
  );
  expect(
    screen.queryByRole('button', { name: `Receive Payment for ${party.name}` }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', {
      name: 'Receive Payment for Synthetic Credit',
    }),
  ).not.toBeInTheDocument();
  await user.click(
    screen.getByRole('button', { name: `Select Party ${small.name}` }),
  );
  expect(
    within(screen.getByRole('region', { name: 'Selected Party' })).getByText(
      '₹0.01',
    ),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: `Receive Payment for ${small.name}` }),
  ).toBeEnabled();
  await user.click(
    screen.getByRole('button', { name: `Select Party ${large.name}` }),
  );
  expect(
    within(screen.getByRole('region', { name: 'Selected Party' })).getByText(
      '₹9,00,71,99,25,47,409.93',
    ),
  ).toBeVisible();
  await user.click(
    screen.getByRole('button', { name: `Receive Payment for ${large.name}` }),
  );
  expect(receive).toHaveBeenCalledExactlyOnceWith(large);
  await user.click(
    screen.getByRole('button', { name: 'Select Party Synthetic Credit' }),
  );
  expect(
    screen.queryByRole('button', { name: /^Receive Payment for / }),
  ).not.toBeInTheDocument();
});

it('searches all Parties by phone, City and Unicode, and keeps Due filtering exact', async () => {
  const user = userEvent.setup();
  const unicode = {
    ...party,
    id: 'unicode-party',
    name: 'Synthetic नमूना',
    city: 'Surat',
    phone: '000123',
    outstandingPaise: '1',
  };
  function Register() {
    const [search, setSearch] = useState('');
    return (
      <PartyRegister
        parties={[party, unicode]}
        search={search}
        onSearch={setSearch}
        onAddParty={vi.fn()}
        onEditCity={vi.fn()}
        renderHistory={(id) => <p>Statement for {id}</p>}
      />
    );
  }
  render(<Register />);
  const search = screen.getByRole('textbox', { name: 'Search Parties' });
  expect(search).toHaveFocus();
  await user.click(screen.getByRole('button', { name: 'Due' }));
  expect(screen.getByRole('button', { name: 'Due' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.getByRole('table').querySelectorAll('tbody tr')).toHaveLength(
    1,
  );
  expect(screen.getByText('Statement for unicode-party')).toBeVisible();
  for (const query of ['000123', 'SURAT', 'नमूना', '  surat   नमूना  ']) {
    await user.clear(search);
    await user.type(search, query);
    expect(
      screen.getByRole('button', { name: `Select Party ${unicode.name}` }),
    ).toBeVisible();
    expect(screen.getByRole('table').querySelectorAll('tbody tr')).toHaveLength(
      1,
    );
  }
  await user.keyboard('{Escape}');
  expect(search).toHaveValue('');
  expect(search).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Due' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await user.type(search, 'surat 000123');
  await user.tab();
  expect(
    screen.getByRole('button', { name: 'Clear Party search' }),
  ).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(search).toHaveValue('');
  expect(search).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Due' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await user.type(search, 'no matching Party');
  expect(screen.getByText('No Parties match these filters.')).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Selected Party' })).toBeNull();
  expect(screen.queryByText('Statement for unicode-party')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Clear Party filters' }));
  expect(search).toHaveValue('');
  expect(search).toHaveFocus();
  expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.getByRole('table').querySelectorAll('tbody tr')).toHaveLength(
    2,
  );
});

it('keeps the selected identity and real edit callbacks when master details refresh', async () => {
  const user = userEvent.setup();
  const other = { ...party, id: 'other', name: 'Other Synthetic Party' };
  const edit = vi.fn(),
    city = vi.fn(),
    history = vi.fn();
  const props = {
    search: '',
    onSearch: vi.fn(),
    onAddParty: vi.fn(),
    onEditCity: city,
    onEdit: edit,
    onViewHistory: history,
    renderHistory: (id: string) => <p>Saved statement {id}</p>,
  };
  const { rerender } = render(
    <PartyRegister {...props} parties={[party, other]} />,
  );
  await user.click(
    screen.getByRole('button', { name: `Select Party ${other.name}` }),
  );
  const updated = {
    ...other,
    name: 'Corrected Synthetic Party',
    city: 'Changed City',
  };
  rerender(<PartyRegister {...props} parties={[party, updated]} />);
  expect(
    screen.getByRole('button', { name: `Select Party ${updated.name}` }),
  ).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('Saved statement other')).toBeVisible();
  await user.click(
    screen.getByRole('button', { name: `Edit Party ${updated.name}` }),
  );
  await user.click(
    screen.getByRole('button', { name: `Edit City for ${updated.name}` }),
  );
  expect(edit).toHaveBeenCalledExactlyOnceWith(updated);
  expect(city).toHaveBeenCalledExactlyOnceWith(updated);
  expect(history).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('button', { name: /Export CSV|New Sale/ }),
  ).toBeNull();
});

it('filters Parties by type and shows each type (#90)', async () => {
  const user = userEvent.setup();
  const supplier = {
    ...party,
    id: 'supplier',
    name: 'Synthetic Supplier',
    partyType: 'SUPPLIER' as const,
  };
  const both = {
    ...party,
    id: 'both',
    name: 'Synthetic Both',
    partyType: 'BOTH' as const,
  };
  render(
    <PartyRegister
      parties={[party, supplier, both]}
      search=""
      onSearch={vi.fn()}
      onAddParty={vi.fn()}
      onEditCity={vi.fn()}
    />,
  );
  const names = () =>
    screen
      .getAllByRole('button', { name: /^Select Party / })
      .map((button) => button.getAttribute('aria-label'));
  const filter = screen.getByRole('combobox', { name: 'Party type filter' });
  expect(filter).toHaveValue('ALL');
  expect(names()).toHaveLength(3);
  expect(
    screen.getByRole('button', { name: 'Select Party Synthetic Supplier' }),
  ).toHaveTextContent('Supplier');
  await user.selectOptions(filter, 'SUPPLIERS');
  expect(names()).toEqual([
    'Select Party Synthetic Supplier',
    'Select Party Synthetic Both',
  ]);
  await user.selectOptions(filter, 'CUSTOMERS');
  expect(names()).toEqual([
    `Select Party ${party.name}`,
    'Select Party Synthetic Both',
  ]);
  const detail = screen.getByRole('region', { name: 'Selected Party' });
  expect(within(detail).getByText('Customer')).toBeVisible();
});
