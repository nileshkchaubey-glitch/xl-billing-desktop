import { useRef, useState } from 'react';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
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

const people = [
  { id: 'a', name: 'Amizara' },
  { id: 'm', name: 'Maheshwari' },
  { id: 't', name: 'Test-2' },
];

/** A filled box and the field after it, as on the entry forms. */
function filledBox(openOnFocus: boolean, options = people) {
  const change = vi.fn();
  const add = vi.fn();
  function Form() {
    const [value, setValue] = useState('t');
    const next = useRef<HTMLInputElement>(null);
    return (
      <>
        <button type="button">Before</button>
        <Autocomplete
          label="Party"
          value={value}
          options={options}
          onChange={(id) => {
            change(id);
            setValue(id);
          }}
          onChosen={() => next.current?.focus()}
          onAdd={add}
          openOnFocus={openOnFocus}
        />
        <input aria-label="Amount" ref={next} />
      </>
    );
  }
  render(<Form />);
  return { change, add, box: screen.getByRole('combobox', { name: 'Party' }) };
}

describe.each([
  ['a box that opens on focus (bills)', true],
  ['a box that opens on click (payments, reports)', false],
])('a chosen name in %s', (_, openOnFocus) => {
  it('stays visible and chosen on focus and Enter', async () => {
    const user = userEvent.setup();
    const { box, change } = filledBox(openOnFocus);
    act(() => box.focus());
    expect(box).toHaveValue('Test-2');
    await user.keyboard('{Enter}');
    expect(box).toHaveValue('Test-2');
    expect(change).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Amount')).toHaveFocus();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('stays visible and chosen on click and Enter, with the whole list to see', async () => {
    const user = userEvent.setup();
    const { box, change } = filledBox(openOnFocus);
    await user.click(box);
    expect(box).toHaveValue('Test-2');
    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(screen.getByRole('option', { name: 'Test-2' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.keyboard('{Enter}');
    expect(change).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Amount')).toHaveFocus();
  });

  it('marks nothing when the chosen name is not in the part of the list that shows', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 40 }, (_unused, index) => ({
      id: `n${index}`,
      name: `Name ${index}`,
    }));
    const { box, change } = filledBox(openOnFocus, [...many, people[2]!]);
    await user.click(box);
    expect(screen.queryByRole('option', { selected: true })).toBeNull();
    expect(box).not.toHaveAttribute('aria-activedescendant');
    await user.keyboard('{Enter}');
    expect(change).not.toHaveBeenCalled();
    expect(box).toHaveValue('Test-2');
  });

  it('changes only after the user marks or types another name', async () => {
    const user = userEvent.setup();
    const { box, change } = filledBox(openOnFocus);
    await user.click(box);
    await user.keyboard('{ArrowUp}{Enter}');
    expect(change).toHaveBeenLastCalledWith('m');
    expect(box).toHaveValue('Maheshwari');
    // The old name is selected, so the first letter typed replaces it.
    await user.click(box);
    await user.keyboard('ami');
    expect(box).toHaveValue('ami');
    await user.keyboard('{Enter}');
    expect(change).toHaveBeenLastCalledWith('a');
    expect(box).toHaveValue('Amizara');
  });

  it('lets the first letter replace the name after an arrow key opened the list', async () => {
    const user = userEvent.setup();
    const { box, change } = filledBox(openOnFocus);
    act(() => box.focus());
    await user.keyboard('{Escape}{ArrowDown}ami');
    expect(box).toHaveValue('ami');
    await user.keyboard('{Enter}');
    expect(change).toHaveBeenLastCalledWith('a');
  });

  it('tells the form when the user picks the same name again', async () => {
    const user = userEvent.setup();
    const { box, change } = filledBox(openOnFocus);
    await user.click(box);
    await user.click(screen.getByRole('option', { name: 'Test-2' }));
    expect(change).toHaveBeenCalledExactlyOnceWith('t');
  });

  it('stays chosen on Tab and Esc', async () => {
    const user = userEvent.setup();
    const { box, change } = filledBox(openOnFocus);
    await user.click(box);
    await user.keyboard('{Escape}');
    expect(box).toHaveValue('Test-2');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent(
      'Test-2',
    );
    await user.tab();
    expect(box).toHaveValue('Test-2');
    expect(screen.getByLabelText('Amount')).toHaveFocus();
    expect(change).not.toHaveBeenCalled();
  });

  it('does not give the chosen name to a new record', async () => {
    const user = userEvent.setup();
    const { box, add } = filledBox(openOnFocus);
    await user.click(box);
    await user.keyboard('{Alt>}n{/Alt}');
    expect(add).toHaveBeenLastCalledWith('');
  });

  it('gives the same name to a new record once the user types it again', async () => {
    const user = userEvent.setup();
    const { box, add } = filledBox(openOnFocus);
    await user.click(box);
    await user.keyboard('Test-2');
    expect(box).toHaveValue('Test-2');
    await user.keyboard('{Alt>}n{/Alt}');
    expect(add).toHaveBeenLastCalledWith('Test-2');
  });
});
