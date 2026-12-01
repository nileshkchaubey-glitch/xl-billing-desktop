import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import {
  makeApi,
  record,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';

it('keeps the billing form while switching between Focus, expanded and full-width views', async () => {
  const user = userEvent.setup();
  const api = makeApi();
  render(<App api={api} />);
  const heading = await screen.findByRole('heading', { name: 'New Sale' });
  const shell = heading.closest('.app-shell');
  const input = screen.getByRole('combobox', { name: 'Party' });
  expect(shell).toHaveAttribute('data-billing-layout', 'focus');
  expect(
    screen.queryByRole('navigation', { name: 'Main navigation' }),
  ).toBeNull();
  expect(
    screen.getByRole('navigation', { name: 'Quick navigation' }),
  ).toBeVisible();
  expect(input).toHaveFocus();

  await user.type(input, 'Synthetic search');
  await user.click(screen.getByRole('button', { name: 'Show navigation' }));
  expect(shell).toHaveAttribute('data-billing-layout', 'expanded');
  expect(
    screen.getByRole('navigation', { name: 'Main navigation' }),
  ).toBeVisible();
  expect(input).toHaveFocus();
  expect(input).toHaveValue('Synthetic search');
  // The redundant icon rail can scroll even when its buttons are outside the tab order.
  expect(
    screen.getByRole('navigation', { name: 'Quick navigation' }),
  ).toHaveAttribute('tabindex', '0');
  await user.click(screen.getByRole('button', { name: 'Hide navigation' }));
  expect(shell).toHaveAttribute('data-billing-layout', 'focus');
  expect(input).toHaveFocus();
  expect(
    screen.getByRole('navigation', { name: 'Quick navigation' }),
  ).not.toHaveAttribute('tabindex');

  const wide = screen.getByRole('button', { name: 'Full width' });
  act(() => wide.focus());
  await user.keyboard('{Enter}');
  expect(shell).toHaveAttribute('data-billing-layout', 'wide');
  expect(
    screen.queryByRole('navigation', { name: 'Quick navigation' }),
  ).toBeNull();
  expect(screen.getByRole('button', { name: 'Exit full width' })).toHaveFocus();
  expect(screen.getByRole('combobox', { name: 'Party' })).toBe(input);
  await user.keyboard('{Enter}');
  expect(shell).toHaveAttribute('data-billing-layout', 'focus');
  expect(screen.getByRole('button', { name: 'Full width' })).toHaveFocus();

  await user.keyboard('{Control>}k{/Control}');
  const search = screen.getByRole('textbox', { name: 'Search screens' });
  expect(search).toHaveFocus();
  await user.type(search, 'Opening receivables');
  await user.click(screen.getByRole('button', { name: 'Hide navigation' }));
  expect(screen.getByRole('button', { name: 'Show navigation' })).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Sales' })).toBeVisible();
  await user.keyboard('{Control>}k{/Control}');
  expect(search).toHaveFocus();
  await user.clear(search);
  await user.type(search, 'Settings{Enter}');
  await screen.findByRole('heading', { name: 'Settings' });
  const navigation = screen.getByRole('navigation', {
    name: 'Main navigation',
  });
  expect(navigation).toBeVisible();
  expect(shell).not.toHaveAttribute('data-billing-layout');
  await user.click(
    within(navigation).getByRole('button', { name: /^New Sale/ }),
  );
  await screen.findByRole('heading', { name: 'New Sale' });
  expect(shell).toHaveAttribute('data-billing-layout', 'focus');
  expect(api.createInvoice).not.toHaveBeenCalled();
});

it('opens Edit Invoice in Focus Mode and restores navigation after Cancel', async () => {
  const user = userEvent.setup();
  const api = makeApi({ getInvoice: vi.fn().mockResolvedValue(record) });
  const initial = await api.bootstrap();
  vi.mocked(api.bootstrap).mockResolvedValue({
    ...initial,
    invoices: [{ ...record, imported: Boolean(record.imported) }],
  });
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await user.click(screen.getByRole('button', { name: 'Sales' }));
  await user.click(
    await screen.findByRole('button', {
      name: 'Open invoice ' + record.invoiceNumber,
    }),
  );
  await user.click(await screen.findByRole('button', { name: 'Edit Invoice' }));
  const heading = await screen.findByRole('heading', {
    name: 'Edit Invoice',
  });
  const shell = heading.closest('.app-shell');
  expect(shell).toHaveAttribute('data-billing-layout', 'focus');
  expect(
    screen.getByRole('textbox', { name: 'Reason for changes' }),
  ).toHaveFocus();
  await user.click(screen.getByRole('button', { name: 'Full width' }));
  expect(
    screen.getByRole('textbox', { name: 'Reason for changes' }),
  ).toHaveFocus();
  await user.click(screen.getByRole('button', { name: 'Cancel / Back' }));
  await screen.findByRole('button', { name: 'Edit Invoice' });
  expect(
    screen.getByRole('navigation', { name: 'Main navigation' }),
  ).toBeVisible();
  expect(shell).not.toHaveAttribute('data-billing-layout');
  expect(api.amendInvoice).not.toHaveBeenCalled();
  expect(api.saveDraft).not.toHaveBeenCalled();
});
