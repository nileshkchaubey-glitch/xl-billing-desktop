import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Item } from '../../../../../packages/contracts';
import { ItemRegister } from './ItemRegister';

const items: Item[] = Array.from({ length: 251 }, (_, index) => ({
  id: `synthetic-item-${index}`,
  name: `Synthetic Item ${index.toString().padStart(3, '0')}`,
  unit: 'pcs',
  saleRatePaise: '100',
  qtyPrecision: 0,
  brand: index === 250 ? 'Last Brand' : '',
  packing: index === 250 ? 'Wrapped carton' : '',
}));

function Register() {
  const [search, setSearch] = useState('');
  return (
    <ItemRegister
      items={items}
      search={search}
      onSearch={setSearch}
      onAddItem={() => {}}
    />
  );
}

describe('Item register at scale', () => {
  it('pages all records and searches beyond the visible page by name and brand', async () => {
    const user = userEvent.setup();
    render(<Register />);
    expect(screen.getAllByRole('columnheader')).toHaveLength(6);
    expect(screen.getAllByRole('row')).toHaveLength(101);
    expect(screen.getByText('251 matching / 251 saved Items')).toBeVisible();
    expect(screen.getByText('Showing 1–100 of 251 Items')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Synthetic Item 100')).toBeVisible();
    expect(screen.queryByText('Synthetic Item 000')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Showing 201–251 of 251 Items')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    const search = screen.getByRole('textbox', { name: 'Search Items' });
    await user.type(search, 'LAST BRAND');
    expect(screen.getByText('Synthetic Item 250')).toBeVisible();
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.getByText('Showing 1–1 of 1 Items')).toBeVisible();
    await user.keyboard('{Escape}');
    expect(search).toHaveValue('');
    expect(search).toHaveFocus();
    expect(screen.getByText('Synthetic Item 000')).toBeVisible();
    await user.type(search, '  wrapped   PCS 250  ');
    expect(screen.getByText('Synthetic Item 250')).toBeVisible();
    expect(screen.getByText('1 matching / 251 saved Items')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(search).toHaveFocus();
    expect(screen.getByText('Synthetic Item 000')).toBeVisible();
    await user.type(search, 'unmatched');
    expect(screen.getByText('0 matching / 251 saved Items')).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Reset search and filters' }),
    );
    expect(search).toHaveValue('');
    expect(search).toHaveFocus();
  });

  it('moves between rows with the keys, opens Edit with Enter and comes back from the sales history', async () => {
    const user = userEvent.setup();
    const edit = vi.fn();
    render(
      <ItemRegister
        items={items.slice(0, 3)}
        search=""
        onSearch={vi.fn()}
        onAddItem={vi.fn()}
        onEdit={edit}
        renderTrace={(selected) => (
          <input aria-label="History" autoFocus defaultValue={selected?.name} />
        )}
      />,
    );
    const row = (index: number) =>
      screen.getByRole('button', { name: items[index].name });
    await user.keyboard('{ArrowDown}');
    expect(row(0)).toHaveFocus();
    await user.keyboard('{End}{ArrowUp}{Enter}');
    expect(row(1)).toHaveFocus();
    expect(edit).toHaveBeenCalledExactlyOnceWith(items[1]);
    await user.keyboard('{Escape}');
    expect(screen.getByRole('textbox', { name: 'Search Items' })).toHaveFocus();

    await user.click(
      screen.getByRole('button', { name: `Sales history of ${items[2].name}` }),
    );
    expect(screen.getByLabelText('History')).toHaveValue(items[2].name);
    await user.keyboard('{Escape}');
    expect(row(2)).toHaveFocus();
  });

  it('sorts exact paise, filters units and restores hidden columns by keyboard', async () => {
    const user = userEvent.setup();
    const rows = [
      {
        ...items[0],
        name: 'Alpha',
        unit: 'kg',
        saleRatePaise: '9007199254740994',
      },
      {
        ...items[1],
        name: 'Bravo',
        unit: 'kg',
        saleRatePaise: '9007199254740993',
      },
      { ...items[2], name: 'Charlie', saleRatePaise: '100' },
    ];
    render(
      <ItemRegister
        items={rows}
        search=""
        onSearch={vi.fn()}
        onAddItem={vi.fn()}
      />,
    );
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Unit filter' }),
      'kg',
    );
    expect(screen.queryByText('Charlie')).not.toBeInTheDocument();
    const rate = screen.getByRole('button', { name: 'Sort by Sale rate' });
    rate.focus();
    await user.keyboard('{Enter}');
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('Bravo');
    expect(
      screen.getByRole('columnheader', { name: 'Sale rate' }),
    ).toHaveAttribute('aria-sort', 'ascending');
    await user.keyboard('{Enter}');
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('Alpha');

    const columns = screen.getByRole('button', { name: 'Columns' });
    columns.focus();
    await user.keyboard('{ArrowDown}');
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Brand' }),
    ).toHaveFocus();
    await user.keyboard(' ');
    expect(
      screen.queryByRole('columnheader', { name: 'Brand' }),
    ).not.toBeInTheDocument();
    await user.keyboard('{End}{Enter}');
    expect(screen.getByRole('columnheader', { name: 'Brand' })).toBeVisible();
    expect(columns).toHaveFocus();
  });

  it('shows saved Unit, precision, packing and exact rate and edits the same Item', async () => {
    const user = userEvent.setup();
    const item = {
      ...items[0],
      name: 'Synthetic नमूना बहुत लंबा Item name for column visibility',
      brand: 'Sample Brand लंबा नाम for column visibility',
      packing: '50 per carton लंबा Packing description for column visibility',
      unit: 'kg',
      qtyPrecision: 3,
      saleRatePaise: '9007199254740993',
    };
    const edit = vi.fn();
    render(
      <ItemRegister
        items={[item]}
        search=""
        onSearch={vi.fn()}
        onAddItem={vi.fn()}
        onEdit={edit}
        renderTrace={(selected) => <p>Sales trace: {selected?.name}</p>}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'Search Items' })).toHaveFocus();
    for (const heading of ['Brand', 'Unit', 'Packing', 'Qty decimals'])
      expect(screen.getByRole('columnheader', { name: heading })).toBeVisible();
    const row = screen.getAllByRole('row')[1];
    expect(screen.getAllByRole('columnheader')).toHaveLength(7);
    for (const value of [item.name, item.brand, item.packing]) {
      expect(within(row).getByText(value)).toHaveAttribute('title', value);
    }
    for (const value of [
      item.brand,
      'kg',
      item.packing,
      '3',
      '₹9,00,71,99,25,47,409.93',
    ])
      expect(within(row).getByText(value)).toBeVisible();
    expect(
      screen.queryByText(/Changing a rate here does not change bills/),
    ).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: `Edit Item ${item.name}` }),
    );
    expect(edit).toHaveBeenCalledExactlyOnceWith(item);
    await user.click(
      screen.getByRole('button', { name: `Sales history of ${item.name}` }),
    );
    expect(screen.getByText(`Sales trace: ${item.name}`)).toBeVisible();
    expect(screen.queryByRole('button', { name: /Delete|Stock/ })).toBeNull();
  });
});
