import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, expect, it } from 'vitest';
import { Input } from './FormControls';
import { Field } from './ui';
import { useAmountClick } from './useAmountClick';

function Boxes() {
  useAmountClick();
  const [amount, setAmount] = useState('0.00');
  return (
    <>
      <Field label="Amount">
        <Input
          money
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
      </Field>
      <input aria-label="Packs" data-number-box="" defaultValue="12" />
      <input aria-label="Date" inputMode="numeric" defaultValue="24/12/2026" />
      <Input aria-label="Saved" money readOnly defaultValue="7.00" />
    </>
  );
}
const box = (name: string) =>
  screen.getByRole<HTMLInputElement>('textbox', { name });
/** What is selected in the box; '' means only a cursor. */
const selected = (name: string) => {
  const { value, selectionStart, selectionEnd } = box(name);
  return value.slice(selectionStart!, selectionEnd!);
};
/** A real mouse click between two characters of the box. */
const clickAt = (name: string, offset: number) =>
  user.pointer([{ target: box(name), offset, keys: '[MouseLeft]' }]);
let user: ReturnType<typeof userEvent.setup>;
beforeEach(() => {
  user = userEvent.setup();
  render(<Boxes />);
});

it('replaces the old amount after a click in the middle of it', async () => {
  await clickAt('Amount', 2);
  expect(box('Amount')).toHaveFocus();
  await user.keyboard('20');
  expect(box('Amount')).toHaveValue('20');
});

it('places the cursor with the second click, to correct one digit', async () => {
  await clickAt('Amount', 2);
  expect(selected('Amount')).toBe('0.00');
  await clickAt('Amount', 3);
  expect(selected('Amount')).toBe('');
  await user.keyboard('5');
  expect(box('Amount')).toHaveValue('0.050');
});

it('keeps typed digits when the box is clicked again', async () => {
  await user.tab();
  await user.clear(box('Amount'));
  await user.keyboard('250');
  await clickAt('Amount', 1);
  await user.keyboard('1');
  expect(box('Amount')).toHaveValue('2150');
});

it('selects also when Tab was there first, and again on the next visit', async () => {
  await user.tab();
  await clickAt('Amount', 1);
  await user.keyboard('30');
  expect(box('Amount')).toHaveValue('30');
  await clickAt('Packs', 1);
  await user.keyboard('5');
  expect(box('Packs')).toHaveValue('5');
  await clickAt('Amount', 1);
  await user.keyboard('4');
  expect(box('Amount')).toHaveValue('4');
});

it('keeps a half-typed amount in use while another program is on top', async () => {
  await clickAt('Amount', 2);
  await user.keyboard('25');
  // The window loses the focus; the box is still the active one.
  fireEvent.focusOut(box('Amount'));
  expect(box('Amount')).toHaveFocus();
  await clickAt('Amount', 2);
  await user.keyboard('0');
  expect(box('Amount')).toHaveValue('250');
});

it('selects the untouched amount again after another program was on top', async () => {
  await clickAt('Amount', 2);
  fireEvent.focusOut(box('Amount'));
  await clickAt('Amount', 2);
  await user.keyboard('20');
  expect(box('Amount')).toHaveValue('20');
});

it('selects the amount after a click on its name', async () => {
  await user.click(screen.getByText('Amount'));
  expect(box('Amount')).toHaveFocus();
  await user.keyboard('20');
  expect(box('Amount')).toHaveValue('20');
});

it('leaves dates, locked amounts and the right mouse button alone', async () => {
  await clickAt('Date', 2);
  expect(selected('Date')).toBe('');
  await clickAt('Saved', 1);
  expect(selected('Saved')).toBe('');
  await user.pointer([
    { target: box('Amount'), offset: 1, keys: '[MouseRight]' },
  ]);
  expect(selected('Amount')).toBe('');
});
