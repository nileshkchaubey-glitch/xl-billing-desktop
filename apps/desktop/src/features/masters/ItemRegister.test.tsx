import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import type { Item } from '../../../../../packages/contracts';
import { ItemRegister } from './ItemRegister';

const items: Item[] = Array.from({ length: 251 }, (_, index) => ({
  id: `synthetic-item-${index}`,
  name: `Synthetic Item ${index.toString().padStart(3, '0')}`,
  unit: 'pcs',
  saleRatePaise: '100',
  qtyPrecision: 0,
  brand: index === 250 ? 'Last Brand' : '',
  packing: '',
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
    expect(screen.getAllByRole('row')).toHaveLength(101);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Showing 1–100 of 251',
    );
    expect(
      screen.getByRole('button', { name: 'Previous Items page' }),
    ).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Next Items page' }));
    expect(screen.getByText('Synthetic Item 100')).toBeVisible();
    expect(screen.queryByText('Synthetic Item 000')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next Items page' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Showing 201–251 of 251',
    );
    expect(
      screen.getByRole('button', { name: 'Next Items page' }),
    ).toBeDisabled();
    const search = screen.getByRole('textbox', { name: 'Search Items' });
    await user.type(search, 'LAST BRAND');
    expect(screen.getByText('Synthetic Item 250')).toBeVisible();
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 1–1 of 1');
    await user.clear(search);
    expect(screen.getByText('Synthetic Item 000')).toBeVisible();
    await user.type(search, 'unmatched');
    expect(screen.getByRole('status')).toHaveTextContent('No matching Items');
    expect(screen.getAllByRole('row')).toHaveLength(1);
  });
});
