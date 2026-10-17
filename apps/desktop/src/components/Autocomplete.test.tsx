import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { Autocomplete } from './Autocomplete';

it('chooses a portalled option by pointer without blur discarding the selection', async () => {
  const user = userEvent.setup();
  const chosen = vi.fn();
  function Example() {
    const [value, setValue] = useState('');
    return (
      <Autocomplete
        label="Item 1"
        value={value}
        options={[{ id: 'a', name: 'Synthetic Item' }]}
        onChange={setValue}
        onChosen={chosen}
        onAdd={vi.fn()}
      />
    );
  }
  const { container } = render(<Example />);
  const input = screen.getByRole('combobox', { name: 'Item 1' });
  await user.click(input);
  const list = screen.getByRole('listbox');
  expect(container.contains(list)).toBe(false);
  expect(within(list).queryByRole('button')).not.toBeInTheDocument();
  await user.click(screen.getByRole('option', { name: 'Synthetic Item' }));
  expect(input).toHaveValue('Synthetic Item');
  expect(chosen).toHaveBeenCalledOnce();
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
});

it('exposes keyboard selection through aria-activedescendant and keeps add action outside the listbox', async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  render(
    <Autocomplete
      label="Item 2"
      value=""
      options={[
        { id: 'a', name: 'Alpha' },
        { id: 'b', name: 'Beta' },
      ]}
      onChange={change}
      onAdd={vi.fn()}
    />,
  );
  const input = screen.getByRole('combobox');
  await user.click(input);
  await user.keyboard('{ArrowDown}');
  const option = screen.getByRole('option', { name: 'Beta' });
  expect(input).toHaveAttribute('aria-activedescendant', option.id);
  expect(option).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('listbox')).not.toContainElement(
    screen.getByRole('button', { name: '+ Add new Item' }),
  );
  await user.keyboard('{Enter}');
  expect(change).toHaveBeenCalledWith('b');
});

it('captures the trimmed live query on pointer create without choosing a visible match', async () => {
  const user = userEvent.setup();
  const add = vi.fn();
  const change = vi.fn();
  const chosen = vi.fn();
  render(
    <Autocomplete
      label="Party"
      value=""
      options={[{ id: 'p', name: 'Synthetic Match' }]}
      onChange={change}
      onChosen={chosen}
      onAdd={add}
    />,
  );
  const input = screen.getByRole('combobox');
  await user.click(input);
  await user.type(input, ' Synthetic ');
  await user.click(screen.getByRole('button', { name: '+ Add new Party' }));
  expect(add).toHaveBeenCalledWith('Synthetic');
  expect(change).not.toHaveBeenCalled();
  expect(chosen).not.toHaveBeenCalled();
  expect(input).toHaveAttribute('aria-keyshortcuts', 'Alt+N');
  expect(input).toHaveAccessibleDescription(/Alt\+N creates a new Party/);
});

it('supports Alt+N with matches, Enter without matches, and blank creation without accidental selection', async () => {
  const user = userEvent.setup();
  const add = vi.fn();
  const change = vi.fn();
  render(
    <Autocomplete
      label="Item 7"
      value=""
      options={[{ id: 'i', name: 'Known Item' }]}
      onChange={change}
      onAdd={add}
    />,
  );
  const input = screen.getByRole('combobox');
  await user.click(input);
  await user.type(input, 'Known');
  await user.keyboard('{Alt>}n{/Alt}');
  expect(add).toHaveBeenLastCalledWith('Known');
  expect(change).not.toHaveBeenCalled();
  await user.clear(input);
  await user.type(input, 'Missing Item');
  await user.keyboard('{Enter}');
  expect(add).toHaveBeenLastCalledWith('Missing Item');
  await user.clear(input);
  await user.keyboard('{Alt>}n{/Alt}');
  expect(add).toHaveBeenLastCalledWith('');
  expect(change).not.toHaveBeenCalled();
});
