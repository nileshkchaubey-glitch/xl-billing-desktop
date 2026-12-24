import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { DateInput } from './DateInput';
import { Field } from './ui';

const NOTE = 'Enter the date as DD/MM/YYYY.';

/** A filter with one date and a preset that sets it from outside. */
function Filter({
  start = '',
  onDate = () => undefined,
  onRun = () => undefined,
}: {
  start?: string;
  onDate?: (iso: string) => void;
  onRun?: () => void;
}) {
  const [value, setValue] = useState(start);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onRun();
      }}
    >
      <Field label="From date">
        <DateInput
          value={value}
          onChange={(iso) => {
            setValue(iso);
            onDate(iso);
          }}
        />
      </Field>
      <button type="button" onClick={() => setValue('2026-12-01')}>
        This month
      </button>
      <button type="button" onClick={() => setValue('')}>
        All dates
      </button>
      <button type="submit">Run</button>
    </form>
  );
}
const box = () => screen.getByRole('textbox', { name: 'From date' });

it('shows the day first and gives YYYY-MM-DD, whatever the language of Windows is', async () => {
  const user = userEvent.setup();
  const onDate = vi.fn();
  render(<Filter start="2026-12-23" onDate={onDate} />);
  expect(box()).toHaveValue('23/12/2026');
  await user.clear(box());
  expect(onDate).toHaveBeenLastCalledWith('');
  await user.type(box(), '05/11/2026');
  expect(box()).toHaveValue('05/11/2026');
  expect(onDate).toHaveBeenLastCalledWith('2026-11-05');
  // Nothing in between: 05/11/202 is no date yet.
  expect(onDate).toHaveBeenCalledTimes(2);
});

it('never keeps an older date behind a text that is no date, and says what to type', async () => {
  const user = userEvent.setup();
  const onDate = vi.fn();
  const onRun = vi.fn();
  render(<Filter start="2026-12-23" onDate={onDate} onRun={onRun} />);
  for (const wrong of ['31/02/2026', '12/23/2026', '5/11/2026', '23/12/26']) {
    await user.clear(box());
    await user.type(box(), wrong);
    expect(screen.queryByText(NOTE)).toBeNull();
    // Enter and Run do not go on with it.
    await user.keyboard('{Enter}');
    expect(box()).toBeInvalid();
    await user.click(screen.getByRole('button', { name: 'Run' }));
    expect(onRun).not.toHaveBeenCalled();
    expect(onDate).toHaveBeenLastCalledWith('');
    expect(box()).toHaveValue(wrong);
    expect(box()).toHaveAccessibleDescription(NOTE);
    expect(box()).toHaveAttribute('aria-invalid', 'true');
  }
  await user.clear(box());
  await user.type(box(), '31/12/2026');
  expect(screen.queryByText(NOTE)).toBeNull();
  await user.keyboard('{Enter}');
  expect(onRun).toHaveBeenCalledOnce();
});

it('shows a date that is set from outside in place of the typed text', async () => {
  const user = userEvent.setup();
  render(<Filter />);
  await user.type(box(), '31/1');
  await user.click(screen.getByRole('button', { name: 'This month' }));
  expect(box()).toHaveValue('01/12/2026');
  expect(screen.queryByText(NOTE)).toBeNull();
  await user.click(screen.getByRole('button', { name: 'All dates' }));
  expect(box()).toHaveValue('');
});

it('takes a pasted 2026-12-23 and shows it like every other date', () => {
  const onDate = vi.fn();
  render(<Filter onDate={onDate} />);
  fireEvent.change(box(), { target: { value: '2026-12-23' } });
  expect(onDate).toHaveBeenCalledWith('2026-12-23');
  expect(box()).toHaveValue('23/12/2026');
});

it('opens the calendar from its button and takes the picked day', async () => {
  const user = userEvent.setup();
  const onDate = vi.fn();
  const showPicker = vi.fn(function (this: HTMLInputElement) {
    fireEvent.change(this, { target: { value: '2026-10-07' } });
  });
  Object.defineProperty(HTMLInputElement.prototype, 'showPicker', {
    configurable: true,
    value: showPicker,
  });
  try {
    render(<Filter start="2026-12-23" onDate={onDate} />);
    await user.click(screen.getByRole('button', { name: 'Open calendar' }));
    expect(showPicker).toHaveBeenCalledOnce();
    expect(onDate).toHaveBeenLastCalledWith('2026-10-07');
    expect(box()).toHaveValue('07/10/2026');
    expect(box()).toHaveFocus();
  } finally {
    Reflect.deleteProperty(HTMLInputElement.prototype, 'showPicker');
  }
});

it('shows only the mistake of the screen when there is one', async () => {
  const user = userEvent.setup();
  render(
    <Field label="From date" error="Enter real From and To dates.">
      <DateInput value="" onChange={() => undefined} />
    </Field>,
  );
  await user.type(box(), '31/02/2026');
  await user.tab();
  expect(screen.queryByText(NOTE)).toBeNull();
  expect(box()).toHaveAccessibleDescription('Enter real From and To dates.');
});
