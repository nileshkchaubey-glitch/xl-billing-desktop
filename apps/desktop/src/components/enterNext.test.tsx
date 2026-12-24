import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { enterNext } from './enterNext';

// Payment-In, Payment-Out and Opening To pay use this (#231).
function show() {
  const save = vi.fn();
  render(
    <form
      onKeyDown={enterNext}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <input aria-label="Amount" />
      <select aria-label="Method">
        <option>Cash</option>
      </select>
      <button type="button">Cancel</button>
      <button type="submit">Save</button>
    </form>,
  );
  return { user: userEvent.setup(), save };
}
const held = () =>
  fireEvent.keyDown(document.activeElement!, { key: 'Enter', repeat: true });

it('a held Enter stays in its field and does not press Save', async () => {
  const { user, save } = show();
  const amount = screen.getByLabelText('Amount');
  amount.focus();
  expect(held()).toBe(false);
  expect(amount).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(screen.getByLabelText('Method')).toHaveFocus();
  expect(held()).toBe(false);
  expect(screen.getByLabelText('Method')).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
  expect(held()).toBe(false);
  expect(save).not.toHaveBeenCalled();
});

it('one Enter on Save still saves', async () => {
  const { user, save } = show();
  screen.getByRole('button', { name: 'Save' }).focus();
  await user.keyboard('{Enter}');
  expect(save).toHaveBeenCalledOnce();
});
