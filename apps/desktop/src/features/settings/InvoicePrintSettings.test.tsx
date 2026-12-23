import {
  render as renderPlain,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { expect, it, vi } from 'vitest';
import type { WorkspacePreferences } from '../../../../../packages/contracts';
import { ToastProvider } from '../../components/SaveMessages';
import { makeApi, record } from '../invoice-entry/InvoiceEditor.fixtures';
import { InvoicePrintSettings } from './InvoicePrintSettings';
import { defaultPrintOptions } from '../invoices/printOptions';

// Saves show the app's toast, so every render needs its provider.
const render = (ui: ReactElement) =>
  renderPlain(ui, { wrapper: ToastProvider });

it.each([undefined, 'classic', 'compact-wholesale-a5'] as const)(
  'loads the saved default template %s without changing preferences',
  async (defaultTemplate) => {
    const initial: WorkspacePreferences = {
      density: 'COMPACT',
      salesColumns: 'STANDARD',
      printOptions: { ...defaultPrintOptions, defaultTemplate },
    };
    const api = makeApi({ getInvoice: vi.fn().mockResolvedValue(record) });
    render(
      <InvoicePrintSettings
        api={api}
        preferences={initial}
        previewInvoiceId={record.id}
      />,
    );
    expect(
      screen.getByRole('combobox', { name: 'Default print template' }),
    ).toHaveValue(defaultTemplate ?? 'classic');
    const preview = await screen.findByTestId('invoice-print');
    expect(preview).toHaveClass('paper-a5');
    expect(preview.classList.contains('print-compact-wholesale')).toBe(
      defaultTemplate === 'compact-wholesale-a5',
    );
    expect(api.savePreferences).not.toHaveBeenCalled();
  },
);

it('persists and reloads the default, saves explicit Classic, and restores Classic with other settings intact', async () => {
  const user = userEvent.setup();
  const initial: WorkspacePreferences = {
    density: 'COMPACT',
    salesColumns: 'DETAILED',
    entryColumns: 'DETAILS',
    salesColumnWidths: { party: 290 },
    printOptions: {
      ...defaultPrintOptions,
      packingSummary: true,
      packs: false,
      received: false,
      footer: false,
    },
  };
  // Simulate newer widths/layout saved after this Settings view was opened.
  let saved: WorkspacePreferences = {
    ...initial,
    density: 'COMFORTABLE',
    salesColumnWidths: { party: 340, total: 150 },
  };
  const api = makeApi({
    getInvoice: vi.fn().mockResolvedValue(record),
    getPreferences: vi.fn(async () => saved),
    savePreferences: vi.fn(async (next) => {
      saved = next;
      return next;
    }),
  });
  const onSaved = vi.fn();
  const view = render(
    <InvoicePrintSettings
      api={api}
      preferences={initial}
      previewInvoiceId={record.id}
      onSaved={onSaved}
    />,
  );
  const choose = () =>
    screen.getByRole('combobox', { name: 'Default print template' });
  const save = async () => {
    await user.click(
      screen.getByRole('button', { name: 'Save print settings' }),
    );
    await screen.findByText(/^Last saved: /);
    expect(onSaved).toHaveBeenLastCalledWith(saved);
    expect(saved).toMatchObject({
      density: 'COMFORTABLE',
      salesColumns: 'DETAILED',
      entryColumns: 'DETAILS',
      salesColumnWidths: { party: 340, total: 150 },
    });
  };
  await screen.findByTestId('invoice-print');
  await user.selectOptions(choose(), 'compact-wholesale-a5');
  expect(screen.getByTestId('invoice-print')).toHaveClass(
    'print-compact-wholesale',
  );
  expect(api.savePreferences).not.toHaveBeenCalled();
  await save();
  expect(saved.printOptions).toEqual({
    ...initial.printOptions,
    defaultTemplate: 'compact-wholesale-a5',
  });
  view.unmount();
  render(
    <InvoicePrintSettings
      api={api}
      preferences={saved}
      previewInvoiceId={record.id}
      onSaved={onSaved}
    />,
  );
  expect(choose()).toHaveValue('compact-wholesale-a5');
  expect(await screen.findByTestId('invoice-print')).toHaveClass(
    'print-compact-wholesale',
  );
  await user.selectOptions(choose(), 'classic');
  expect(screen.getByTestId('invoice-print')).not.toHaveClass(
    'print-compact-wholesale',
  );
  await save();
  expect(saved.printOptions).toEqual({
    ...initial.printOptions,
    defaultTemplate: 'classic',
  });
  await user.selectOptions(choose(), 'compact-wholesale-a5');
  await save();
  await user.click(screen.getByRole('button', { name: 'Restore defaults' }));
  expect(choose()).toHaveValue('classic');
  expect(screen.getByTestId('invoice-print')).not.toHaveClass(
    'print-compact-wholesale',
  );
  expect(api.savePreferences).toHaveBeenCalledTimes(3);
  await save();
  expect(saved.printOptions).toEqual(defaultPrintOptions);
  expect(onSaved).toHaveBeenCalledTimes(4);
  expect(initial.printOptions?.packingSummary).toBe(true);
});

it('keeps the chosen template for retry when saving fails', async () => {
  const user = userEvent.setup();
  const initial: WorkspacePreferences = {
    density: 'COMPACT',
    salesColumns: 'STANDARD',
  };
  const onSaved = vi.fn();
  const api = makeApi({
    getPreferences: vi.fn().mockResolvedValue(initial),
    savePreferences: vi
      .fn()
      .mockRejectedValueOnce(new Error('Synthetic save failure'))
      .mockImplementationOnce(async (next) => next),
  });
  render(
    <InvoicePrintSettings api={api} preferences={initial} onSaved={onSaved} />,
  );
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Default print template' }),
    'compact-wholesale-a5',
  );
  await user.click(screen.getByRole('button', { name: 'Save print settings' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic save failure',
  );
  expect(onSaved).not.toHaveBeenCalled();
  expect(
    screen.getByRole('combobox', { name: 'Default print template' }),
  ).toHaveValue('compact-wholesale-a5');
  await user.click(screen.getByRole('button', { name: 'Save print settings' }));
  await screen.findByText(/^Last saved: /);
  expect(vi.mocked(api.savePreferences).mock.calls[1][0]).toEqual(
    vi.mocked(api.savePreferences).mock.calls[0][0],
  );
  expect(onSaved).toHaveBeenCalledOnce();
});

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
    await screen.findByText(/^Last saved: /);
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
