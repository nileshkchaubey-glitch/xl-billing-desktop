import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { WorkspacePreferences } from '../../../../../packages/contracts';
import { makeApi, record } from '../invoice-entry/InvoiceEditor.fixtures';
import { InvoicePrintSettings } from './InvoicePrintSettings';
import { defaultPrintOptions } from '../invoices/printOptions';

it.each([false, true])(
  'normalizes legacy quantity preferences on save and restoring defaults (qty: %s)',
  async (qty) => {
    const user = userEvent.setup();
    const initial: WorkspacePreferences = {
      density: 'COMPACT',
      salesColumns: 'DETAILED',
      entryColumns: 'STANDARD',
      printOptions: {
        ...defaultPrintOptions,
        qty,
        finalQty: false,
        packs: false,
      },
    };
    const api = makeApi({
      getInvoice: vi.fn().mockResolvedValue({
        ...record,
        lines: [{ ...record.lines[0], qty: '30', finalQty: '47.25' }],
      }),
      getPreferences: vi.fn().mockResolvedValue(initial),
      savePreferences: vi.fn(async (next) => next),
    });
    render(
      <InvoicePrintSettings
        api={api}
        preferences={initial}
        previewInvoiceId={record.id}
      />,
    );
    expect(await screen.findByRole('cell', { name: '47.25' })).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: 'Qty column' })).toBeNull();
    expect(
      screen.queryByRole('checkbox', { name: 'Final Qty column' }),
    ).toBeNull();
    expect(api.savePreferences).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole('button', { name: 'Save print settings' }),
    );
    await screen.findByText('A5 print settings saved.');
    expect(api.savePreferences).toHaveBeenLastCalledWith({
      ...initial,
      printOptions: { ...initial.printOptions, qty: false, finalQty: true },
    });
    await user.click(screen.getByRole('button', { name: 'Restore defaults' }));
    await user.click(
      screen.getByRole('button', { name: 'Save print settings' }),
    );
    await waitFor(() => expect(api.savePreferences).toHaveBeenCalledTimes(2));
    expect(api.savePreferences).toHaveBeenLastCalledWith({
      ...initial,
      printOptions: defaultPrintOptions,
    });
    expect(initial.printOptions?.finalQty).toBe(false);
    expect(initial.printOptions?.qty).toBe(qty);
  },
);

it('previews saved snapshot and persists A5 choices while retaining Sales width preferences', async () => {
  const user = userEvent.setup();
  const initial: WorkspacePreferences = {
    density: 'COMPACT',
    salesColumns: 'DETAILED',
    entryColumns: 'STANDARD',
    salesColumnWidths: { party: 320 },
  };
  let saved: WorkspacePreferences = initial;
  const api = makeApi({
    getInvoice: vi.fn().mockResolvedValue(record),
    getPreferences: vi.fn(async () => saved),
    savePreferences: vi.fn(async (next) => {
      saved = next;
      return next;
    }),
  });
  const onSaved = vi.fn();
  render(
    <InvoicePrintSettings
      api={api}
      preferences={initial}
      previewInvoiceId={record.id}
      onSaved={onSaved}
    />,
  );
  expect(await screen.findByText('SALE INVOICE')).toBeVisible();
  await user.click(screen.getByRole('checkbox', { name: 'Packing Summary' }));
  await user.click(screen.getByRole('checkbox', { name: 'Packs column' }));
  expect(screen.getByRole('region', { name: 'Packing Summary' })).toBeVisible();
  expect(
    within(screen.getByTestId('invoice-print')).queryByRole('columnheader', {
      name: 'Packs',
    }),
  ).toBeNull();
  expect(api.savePreferences).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Save print settings' }));
  await waitFor(() => expect(api.savePreferences).toHaveBeenCalledOnce());
  expect(saved.printOptions?.packingSummary).toBe(true);
  expect(saved.printOptions?.packs).toBe(false);
  expect(saved.salesColumnWidths).toEqual({ party: 320 });
  expect(onSaved).toHaveBeenCalledWith(saved);
  await user.click(screen.getByRole('button', { name: 'Restore defaults' }));
  expect(
    screen.getByRole('checkbox', { name: 'Packing Summary' }),
  ).not.toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Packs column' })).toBeChecked();
  expect(api.savePreferences).toHaveBeenCalledTimes(1);
});
