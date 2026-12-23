import { useState } from 'react';
import { readdirSync, readFileSync } from 'node:fs';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { DiscardDialog } from './DiscardDialog';
import { Button, Input, Select } from './FormControls';
import { LastSaved, ToastProvider, useToast } from './SaveMessages';
import { StatusBadge } from './StatusBadge';
import { Field } from './ui';

afterEach(() => vi.useRealTimers());

it('keeps the name clean and links the hint and error to the input', () => {
  const field = (error?: string) => (
    <Field label="Amount (₹)" hint="Total received" error={error} required>
      <Input money />
    </Field>
  );
  const { rerender } = render(field());
  const input = screen.getByRole('textbox', { name: 'Amount (₹)' });
  expect(input).toBeRequired();
  expect(input).not.toBeInvalid();
  expect(input).toHaveAccessibleDescription('Total received');
  expect(screen.getByText('*')).toHaveAttribute('aria-hidden', 'true');

  input.focus();
  rerender(field('Amount must be more than 0.'));
  expect(screen.getByRole('textbox', { name: 'Amount (₹)' })).toBe(input);
  expect(input).toHaveFocus();
  expect(input).toBeInvalid();
  expect(input).toHaveAccessibleDescription(
    'Total received Amount must be more than 0.',
  );

  rerender(field());
  expect(input).not.toBeInvalid();
  expect(screen.queryByText('Amount must be more than 0.')).toBeNull();
});

it('shows an error for a select and leaves a plain input as it was', () => {
  render(
    <>
      <Field label="Method" error="Choose a method.">
        <Select>
          <option>Cash</option>
        </Select>
      </Field>
      <Field label="Old field">
        <input />
      </Field>
    </>,
  );
  expect(
    screen.getByRole('combobox', { name: 'Method' }),
  ).toHaveAccessibleDescription('Choose a method.');
  const old = screen.getByRole('textbox', { name: 'Old field' });
  expect(old.getAttributeNames()).toEqual([]);
});

it('shows the key on the button and locks it while saving', async () => {
  const save = vi.fn();
  const button = (busyText?: string) => (
    <Button kind="main" shortcut="F8" busyText={busyText} onClick={save}>
      Save receipt
    </Button>
  );
  const { rerender } = render(button());
  const saveButton = screen.getByRole('button', { name: 'Save receipt' });
  expect(saveButton).toHaveTextContent('F8');
  expect(saveButton).toHaveAttribute('aria-keyshortcuts', 'F8');
  expect(saveButton).toHaveAttribute('type', 'button');
  rerender(button('Saving…'));
  expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  await userEvent.click(saveButton);
  expect(save).not.toHaveBeenCalled();
});

it('gives new status words the new label and keeps old badges', () => {
  render(
    <>
      <StatusBadge tone="part">Part paid</StatusBadge>
      <StatusBadge tone="success">Old</StatusBadge>
    </>,
  );
  expect(screen.getByText('Part paid')).toHaveClass(
    'status-label status-label--part',
    { exact: true },
  );
  expect(screen.getByText('Old')).toHaveClass(
    'status-badge status-badge--success',
    { exact: true },
  );
});

function Messages() {
  const toast = useToast();
  return (
    <>
      <input aria-label="Amount" />
      <button onClick={() => toast.saved('Receipt saved · ₹5,000.00')}>
        Good
      </button>
      <button onClick={() => toast.notSaved('Check Due and save again.')}>
        Bad
      </button>
      <button onClick={toast.clear}>Clear</button>
    </>
  );
}
const click = (name: string) =>
  act(() => screen.getByRole('button', { name }).click());

it('shows "saved" for 4 seconds, counted again for each save', () => {
  vi.useFakeTimers();
  render(
    <ToastProvider>
      <Messages />
    </ToastProvider>,
  );
  click('Good');
  act(() => vi.advanceTimersByTime(3000));
  click('Good');
  act(() => vi.advanceTimersByTime(3999));
  const message = screen.getByText('Receipt saved · ₹5,000.00');
  expect(message.closest('[aria-live="polite"]')).not.toBeNull();
  act(() => vi.advanceTimersByTime(1));
  expect(screen.queryByText('Receipt saved · ₹5,000.00')).toBeNull();
});

it('keeps "not saved" until it is closed or the next save is good', () => {
  vi.useFakeTimers();
  render(
    <ToastProvider>
      <Messages />
    </ToastProvider>,
  );
  click('Good');
  click('Bad');
  act(() => vi.advanceTimersByTime(60_000));
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Not saved. Check Due and save again.',
  );
  click('Good');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('Receipt saved · ₹5,000.00')).toBeVisible();
  click('Bad');
  click('Clear');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('closes "not saved" with Esc only from the message, and gives focus back', async () => {
  const user = userEvent.setup();
  const back = vi.fn();
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') back();
  };
  window.addEventListener('keydown', onKey);
  try {
    render(
      <ToastProvider>
        <Messages />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Bad' }));
    const amount = screen.getByRole('textbox', { name: 'Amount' });
    await user.click(amount);
    await user.keyboard('{Escape}');
    expect(back).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toBeVisible();
    expect(amount).toHaveFocus();

    act(() => screen.getByRole('button', { name: 'Close message' }).focus());
    await user.keyboard('{Escape}');
    expect(back).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(amount).toHaveFocus();
  } finally {
    window.removeEventListener('keydown', onKey);
  }
});

it('fails loudly when a page has no place to show the message', () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(() => render(<Messages />)).toThrow('ToastProvider');
  quiet.mockRestore();
});

it('shows the last saved record until the next change', () => {
  const { rerender, container } = render(
    <LastSaved record="R/2026-27/0012 · ₹5,000.00" />,
  );
  expect(container).toHaveTextContent('Last saved: R/2026-27/0012 · ₹5,000.00');
  rerender(<LastSaved record={null} />);
  expect(container).toBeEmptyDOMElement();
});

it.each([
  ['Enter', 0],
  ['Escape', 0],
  ['Discard', 1],
])(
  'asks before losing typed work and returns focus: %s',
  async (answer, lost) => {
    const user = userEvent.setup();
    const discarded = vi.fn();
    function Page() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button>First</button>
          <input
            aria-label="Amount"
            onKeyDown={(event) => event.key === 'Escape' && setOpen(true)}
          />
          <DiscardDialog
            open={open}
            message="This receipt is not saved."
            onKeepEditing={() => setOpen(false)}
            onDiscard={() => {
              discarded();
              setOpen(false);
            }}
          />
        </>
      );
    }
    render(<Page />);
    const amount = screen.getByRole('textbox', { name: 'Amount' });
    await user.type(amount, '500');
    await user.keyboard('{Escape}');
    expect(
      screen.getByRole('dialog', { name: 'Discard changes?' }),
    ).toHaveAccessibleDescription('This receipt is not saved.');
    expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus();

    if (answer === 'Discard')
      await user.click(screen.getByRole('button', { name: 'Discard' }));
    else await user.keyboard(`{${answer}}`);
    await waitFor(() => expect(amount).toHaveFocus());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(amount).toHaveValue('500');
    expect(discarded).toHaveBeenCalledTimes(lost);
  },
);

it('takes colours only from tokens.css and loads every screen file', () => {
  const folder = 'apps/desktop/src/design-system';
  const main = readFileSync(`${folder}/styles.css`, 'utf8');
  const files = readdirSync(folder).filter((file) =>
    /^(form-parts|screen-.*)\.css$/.test(file),
  );
  expect(files).toHaveLength(15);
  for (const file of files) {
    expect(main).toContain(`@import './${file}';`);
    const css = readFileSync(`${folder}/${file}`, 'utf8').replace(
      /\/\*[\s\S]*?\*\//g,
      '',
    );
    expect(css, file).not.toMatch(/!important|rgba?\(|#[0-9a-f]{3,8}\b/i);
  }
});

it('shows a warning at its field, and only the error when there is one', () => {
  const field = (error?: string) => (
    <Field
      label="Bill date"
      warning="This date is in the future."
      error={error}
    >
      <Input />
    </Field>
  );
  const { rerender } = render(field());
  const box = screen.getByRole('textbox', { name: 'Bill date' });
  expect(box).toHaveAccessibleDescription('This date is in the future.');
  expect(box).not.toHaveAttribute('aria-invalid');
  rerender(field('Enter the date.'));
  expect(box).toHaveAccessibleDescription('Enter the date.');
  expect(screen.queryByText('This date is in the future.')).toBeNull();
});
