import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { makeApi, record, renderEditor } from './InvoiceEditor.fixtures';

// Keys of New Sale and Edit Invoice (#208).
it('Enter goes on from the dates to the first Item', async () => {
  const user = userEvent.setup();
  renderEditor(makeApi());
  await act(async () => undefined);
  await user.click(screen.getByLabelText(/^Bill date/));
  await user.keyboard('{Enter}');
  expect(screen.getByLabelText(/^Due date/)).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('combobox', { name: 'Item 1' })).toHaveFocus();
});

it('F4 goes to Discount and Enter goes on to the Save button', async () => {
  const user = userEvent.setup();
  const { saved } = renderEditor(makeApi());
  await act(async () => undefined);
  screen.getByRole('textbox', { name: 'Qty 1' }).focus();
  await user.keyboard('{F4}');
  expect(screen.getByRole('textbox', { name: 'Discount' })).toHaveFocus();
  await user.keyboard('{Enter}');
  const received = screen.getByRole('textbox', { name: 'Received now (₹)' });
  expect(received).toHaveFocus();
  // With money received the Payment method is there too.
  await user.clear(received);
  await user.type(received, '10{Enter}');
  expect(
    screen.getByRole('combobox', { name: 'Payment method' }),
  ).toHaveFocus();
  screen.getByRole('textbox', { name: 'Received now (₹)' }).focus();
  await user.clear(received);
  await user.type(received, '0{Enter}');
  expect(screen.getByRole('button', { name: /^Save invoice/ })).toHaveFocus();
  // Enter in a money box never saves the bill.
  expect(saved).not.toHaveBeenCalled();
});

it('F4 works in Edit Invoice too', async () => {
  const user = userEvent.setup();
  renderEditor(makeApi(), null, record);
  await act(async () => undefined);
  await user.keyboard('{F4}');
  expect(screen.getByRole('textbox', { name: 'Discount' })).toHaveFocus();
});
