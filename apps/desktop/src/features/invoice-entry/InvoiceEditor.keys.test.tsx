import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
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
  // The old text is selected, so typing replaces it.
  await user.keyboard('10');
  expect(screen.getByRole('textbox', { name: 'Discount' })).toHaveValue('10');
  await user.keyboard('{Enter}');
  const received = screen.getByRole('textbox', { name: 'Received now (₹)' });
  expect(received).toHaveFocus();
  // With money received the Payment method is there too.
  await user.keyboard('10');
  expect(received).toHaveValue('10');
  await user.keyboard('{Enter}');
  expect(
    screen.getByRole('combobox', { name: 'Payment method' }),
  ).toHaveFocus();
  const save = screen.getByRole('button', { name: /^Save invoice/ });
  // A held Enter stays where it is and never reaches or presses Save.
  expect(
    fireEvent.keyDown(document.activeElement!, { key: 'Enter', repeat: true }),
  ).toBe(false);
  expect(save).not.toHaveFocus();
  await user.keyboard('{Enter}');
  expect(save).toHaveFocus();
  expect(fireEvent.keyDown(save, { key: 'Enter', repeat: true })).toBe(false);
  expect(saved).not.toHaveBeenCalled();
});

it('a strange rate says why under the Item and leaves a mark on its box', async () => {
  const user = userEvent.setup();
  const old = {
    invoiceId: 'invoice-old',
    invoiceNumber: 'OLD-1',
    invoiceDate: '2026-04-01',
    imported: false,
    position: 1,
    quantity: '10',
    unit: 'pcs',
    ratePaise: '10000',
  };
  renderEditor(makeApi({ itemRateHistory: vi.fn().mockResolvedValue([old]) }));
  const rate = screen.getByRole('textbox', { name: 'Rate 1' });
  await user.click(rate);
  await screen.findByRole('dialog');
  await user.clear(rate);
  await user.type(rate, '1000');
  const note = screen.getByRole('note');
  expect(note).toHaveTextContent(/^Higher than this Party’s last rate/);
  // Not beside Rate, where the price list covers it.
  expect(note.closest('.line-item')).toContainElement(
    screen.getByRole('combobox', { name: 'Item 1' }),
  );
  expect(screen.getByText('Check rate')).toHaveClass('line-stock-mark');
});

it('F4 works in Edit Invoice too', async () => {
  const user = userEvent.setup();
  renderEditor(makeApi(), null, record);
  await act(async () => undefined);
  await user.keyboard('{F4}');
  expect(screen.getByRole('textbox', { name: 'Discount' })).toHaveFocus();
});
