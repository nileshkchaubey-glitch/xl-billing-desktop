import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { BillingApi } from '../../../../../packages/contracts';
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
    'Select Party Synthetic Both',
    'Select Party Synthetic Supplier',
  ]);
  await user.selectOptions(filter, 'CUSTOMERS');
  expect(names()).toEqual([
    'Select Party Synthetic Both',
    `Select Party ${party.name}`,
  ]);
  const detail = screen.getByRole('region', { name: 'Selected Party' });
  expect(within(detail).getByText('Customer')).toBeVisible();
});

/** Rows with a tie and amounts that differ by one paisa above 2^53. */
const listed = [
  ['b-tied', 'Synthetic Bravo', '1050'],
  ['d-large', 'Synthetic Delta', '9007199254740993'],
  ['a-tied', 'Synthetic Alpha', '1050'],
  ['c-larger', 'Synthetic Charlie', '9007199254740994'],
  ['e-clear', 'Synthetic Echo', '0'],
].map(([id, name, outstandingPaise]) => ({
  ...party,
  id,
  name,
  outstandingPaise,
}));

function PartyList({
  loadDueTotal,
}: {
  loadDueTotal?: BillingApi['partyDueTotal'];
}) {
  const [search, setSearch] = useState('');
  return (
    <PartyRegister
      parties={listed}
      search={search}
      onSearch={setSearch}
      onAddParty={vi.fn()}
      onEditCity={vi.fn()}
      loadDueTotal={loadDueTotal}
    />
  );
}
const rowNames = () =>
  screen
    .getAllByRole('button', { name: /^Select Party / })
    .map((button) =>
      button.getAttribute('aria-label')!.replace('Select Party Synthetic ', ''),
    );
const totalRow = () => screen.getByRole('row', { name: /^Total due/ });

it('sorts by Party and by exact Due, with tied amounts in name order (#87)', async () => {
  const user = userEvent.setup();
  render(<PartyList />);
  const heading = (name: string) => screen.getByRole('columnheader', { name });
  expect(heading('Party')).toHaveAttribute('aria-sort', 'ascending');
  expect(rowNames()).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo']);
  await user.click(
    screen.getByRole('button', { name: 'Select Party Synthetic Bravo' }),
  );

  await user.click(screen.getByRole('button', { name: 'Sort by Due' }));
  expect(heading('Due')).toHaveAttribute('aria-sort', 'ascending');
  expect(rowNames()).toEqual(['Echo', 'Alpha', 'Bravo', 'Delta', 'Charlie']);
  await user.click(screen.getByRole('button', { name: 'Sort by Due' }));
  expect(heading('Due')).toHaveAttribute('aria-sort', 'descending');
  expect(rowNames()).toEqual(['Charlie', 'Delta', 'Alpha', 'Bravo', 'Echo']);
  // Sorting never changes which Party is open.
  expect(
    screen.getByRole('heading', { name: 'Synthetic Bravo' }),
  ).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Sort by Party' }));
  await user.click(screen.getByRole('button', { name: 'Sort by Party' }));
  expect(rowNames()).toEqual(['Echo', 'Delta', 'Charlie', 'Bravo', 'Alpha']);
  // Not even when the search hides the chosen Party (Bravo).
  await user.type(screen.getByRole('textbox', { name: 'Search Parties' }), 'l');
  expect(rowNames()).toEqual(['Delta', 'Charlie', 'Alpha']);
  const open = () => screen.getByRole('heading', { level: 2 }).textContent;
  const opened = open();
  for (const sort of ['Party', 'Due', 'Due']) {
    await user.click(screen.getByRole('button', { name: `Sort by ${sort}` }));
    expect(open()).toBe(opened);
  }
});

it('shows the Rust Due total of all rows that match search and All / Due (#87)', async () => {
  const user = userEvent.setup();
  // The answer is not the sum of the rows, so only Rust's number can pass.
  const load = vi.fn(async (ids: string[]) => ({
    partyCount: ids.length,
    duePaise: `70000${ids.length}`,
  }));
  render(<PartyList loadDueTotal={load} />);
  expect(totalRow()).toHaveTextContent('Total due (5)…');
  expect(await screen.findByText('₹7,000.05')).toBeVisible();
  expect([...load.mock.lastCall![0]].sort()).toEqual(
    listed.map((row) => row.id).sort(),
  );

  await user.click(screen.getByRole('button', { name: 'Due' }));
  // The old total goes away at once; it never stands under other rows.
  expect(totalRow()).toHaveTextContent('Total due (4)…');
  expect(await screen.findByText('₹7,000.04')).toBeVisible();
  expect(load.mock.lastCall![0]).not.toContain('e-clear');

  await user.type(
    screen.getByRole('textbox', { name: 'Search Parties' }),
    'alpha',
  );
  expect(await screen.findByText('₹7,000.01')).toBeVisible();
  expect(load.mock.lastCall![0]).toEqual(['a-tied']);
  // Sorting the same rows does not ask again.
  const asked = load.mock.calls.length;
  await user.click(screen.getByRole('button', { name: 'Sort by Due' }));
  expect(totalRow()).toHaveTextContent('Total due (1)₹');
  expect(load).toHaveBeenCalledTimes(asked);
});

it('shows why the Due total is missing instead of a wrong number (#87)', async () => {
  const load = vi
    .fn()
    .mockRejectedValue('Due total is too big to show. Search for fewer.');
  render(<PartyList loadDueTotal={load} />);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Due total is too big to show.',
  );
  expect(totalRow()).toHaveTextContent('Total due (5)—');
});

it('chooses a Party with the keyboard only and goes back to search (#87)', async () => {
  const user = userEvent.setup();
  render(<PartyList />);
  const search = screen.getByRole('textbox', { name: 'Search Parties' });
  const row = (name: string) =>
    screen.getByRole('button', { name: `Select Party Synthetic ${name}` });
  expect(search).toHaveFocus();
  await user.keyboard('synthetic{ArrowDown}');
  expect(row('Alpha')).toHaveFocus();
  await user.keyboard('{ArrowDown}{ArrowDown}');
  expect(row('Charlie')).toHaveFocus();
  // Moving does not open a Party; Enter does.
  expect(
    screen.getByRole('heading', { name: 'Synthetic Bravo' }),
  ).toBeVisible();
  await user.keyboard('{Enter}');
  expect(
    screen.getByRole('heading', { name: 'Synthetic Charlie' }),
  ).toBeVisible();
  expect(row('Charlie')).toHaveAttribute('aria-pressed', 'true');
  expect(row('Charlie')).toHaveFocus();
  await user.keyboard('{End}');
  expect(row('Echo')).toHaveFocus();
  await user.keyboard('{Home}');
  expect(row('Alpha')).toHaveFocus();
  await user.keyboard('{End}{Escape}');
  expect(search).toHaveFocus();
  expect(search).toHaveValue('synthetic');
  await user.keyboard('{Escape}');
  expect(search).toHaveValue('');
});
