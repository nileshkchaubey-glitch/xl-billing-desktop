import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { item, makeApi, record } from '../invoice-entry/InvoiceEditor.fixtures';
import { ToastProvider } from '../../components/SaveMessages';
import { InvoiceDetailEditorFixture as InvoiceDetail } from './InvoiceEdit.fixtures';
import { InvoiceDocument } from './InvoiceDocument';
import { defaultPrintOptions } from './printOptions';

it.each(
  ([undefined, 'classic', 'compact-wholesale-a5'] as const).flatMap(
    (defaultTemplate) =>
      [false, true].map((autoPrint) => ({ defaultTemplate, autoPrint })),
  ),
)(
  'uses saved default $defaultTemplate in A5 preview and print (F9 auto-print: $autoPrint)',
  async ({ autoPrint, defaultTemplate }) => {
    const user = userEvent.setup();
    const printDone = vi.fn();
    const assertSavedA5 = () => {
      expect(screen.getByText('A5 Portrait · 148 × 210 mm')).toBeVisible();
      expect(
        screen.queryByRole('combobox', { name: 'Paper size' }),
      ).not.toBeInTheDocument();
      const preview = screen.getByTestId('invoice-print');
      expect(preview).toHaveClass('paper-a5');
      expect(preview.classList.contains('print-compact-wholesale')).toBe(
        defaultTemplate === 'compact-wholesale-a5',
      );
      expect(
        screen.getByRole('combobox', { name: 'Print template' }),
      ).toHaveValue(defaultTemplate ?? 'classic');
      expect(preview).toHaveTextContent(record.invoiceNumber);
      expect(preview).toHaveTextContent(record.partyName);
      expect(within(preview).getByText('SALE INVOICE')).toBeInTheDocument();
      expect(preview).not.toHaveTextContent('No GST calculated');
      expect(preview).not.toHaveTextContent('GST tax invoice');
      expect(preview).toHaveTextContent(record.lines[0].itemName);
      expect(preview).not.toHaveTextContent('Edited master Item');
      expect(
        within(preview).getByText('Grand total').nextElementSibling,
      ).toHaveTextContent('₹105.00');
    };
    const print = vi.spyOn(window, 'print').mockImplementation(assertSavedA5);
    try {
      render(
        <InvoiceDetail
          api={makeApi()}
          invoice={record}
          items={[
            { ...item, name: 'Edited master Item', saleRatePaise: '999' },
          ]}
          printOptions={
            defaultTemplate === undefined
              ? undefined
              : { ...defaultPrintOptions, defaultTemplate }
          }
          onChanged={vi.fn()}
          autoPrint={autoPrint}
          onNew={vi.fn()}
          onSales={vi.fn()}
          onPrintDone={printDone}
        />,
        { wrapper: ToastProvider },
      );
      assertSavedA5();
      expect(screen.queryByText('A4')).not.toBeInTheDocument();
      if (autoPrint) {
        await waitFor(() => expect(printDone).toHaveBeenCalledOnce());
      } else {
        await user.click(screen.getByRole('button', { name: 'Print invoice' }));
      }
      expect(print).toHaveBeenCalledOnce();
    } finally {
      print.mockRestore();
    }
  },
);

it.each(['classic', 'compact-wholesale-a5'] as const)(
  'keeps overrides local to the current invoice and F9 honors saved %s',
  async (defaultTemplate) => {
    const user = userEvent.setup();
    const override =
      defaultTemplate === 'classic' ? 'compact-wholesale-a5' : 'classic';
    const api = makeApi();
    const printDone = vi.fn();
    const props = {
      api,
      invoice: record,
      items: [item],
      printOptions: { ...defaultPrintOptions, defaultTemplate },
      onChanged: vi.fn(),
      autoPrint: false,
      onNew: vi.fn(),
      onSales: vi.fn(),
      onPrintDone: printDone,
    };
    const view = render(<InvoiceDetail {...props} />, {
      wrapper: ToastProvider,
    });
    const selection = () =>
      screen.getByRole('combobox', { name: 'Print template' });
    const assertTemplate = (template: string) => {
      expect(selection()).toHaveValue(template);
      const preview = screen.getByTestId('invoice-print');
      expect(preview).toHaveClass('paper-a5');
      expect(preview.classList.contains('print-compact-wholesale')).toBe(
        template === 'compact-wholesale-a5',
      );
      expect(preview).toHaveTextContent('₹105.00');
    };
    await user.selectOptions(selection(), override);
    assertTemplate(override);
    const print = vi
      .spyOn(window, 'print')
      .mockImplementation(() => assertTemplate(override));
    try {
      await user.click(screen.getByRole('button', { name: 'Print invoice' }));
      expect(print).toHaveBeenCalledOnce();
      await user.click(screen.getByRole('button', { name: 'Save PDF…' }));
      expect(api.exportVisiblePdf).toHaveBeenCalledWith(
        'INVOICE',
        'XL-Invoice-XL-2026-27-0001-R1.pdf',
      );
      assertTemplate(override);
      view.rerender(
        <InvoiceDetail
          {...props}
          invoice={{ ...record, id: 'another-invoice' }}
        />,
      );
      assertTemplate(defaultTemplate);
      view.rerender(<InvoiceDetail {...props} />);
      assertTemplate(defaultTemplate);
      await user.selectOptions(selection(), override);
      print.mockImplementation(() => assertTemplate(defaultTemplate));
      view.rerender(<InvoiceDetail {...props} autoPrint />);
      expect(selection()).toBeDisabled();
      assertTemplate(defaultTemplate);
      await waitFor(() => expect(printDone).toHaveBeenCalledOnce());
      expect(print).toHaveBeenCalledTimes(2);
      expect(api.savePreferences).not.toHaveBeenCalled();
      expect(props.printOptions.defaultTemplate).toBe(defaultTemplate);
    } finally {
      print.mockRestore();
    }
  },
);

it('blocks paid changes and marks cancelled snapshots in the printable document', () => {
  const { unmount } = render(
    <InvoiceDetail
      api={makeApi()}
      invoice={{ ...record, receivedPaise: '100', balancePaise: '10400' }}
      items={[item]}
      onChanged={vi.fn()}
      autoPrint={false}
      onNew={vi.fn()}
      onSales={vi.fn()}
      onPrintDone={vi.fn()}
    />,
    { wrapper: ToastProvider },
  );
  expect(screen.getByRole('button', { name: 'Edit Invoice' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Cancel invoice' })).toBeDisabled();
  unmount();
  render(
    <InvoiceDocument
      invoice={{ ...record, status: 'CANCELLED', revision: 3 }}
    />,
  );
  const printable = screen.getByTestId('invoice-print');
  expect(within(printable).getByText('CANCELLED INVOICE')).toBeInTheDocument();
  expect(
    within(printable).getByText('CANCELLED — no amount is due'),
  ).toBeInTheDocument();
  expect(within(printable).getByText('Revision 3')).toBeInTheDocument();
  expect(within(printable).getByText('Original balance')).toBeInTheDocument();
  expect(within(printable).queryByText('Balance due')).not.toBeInTheDocument();
});

it('preserves amendment input after failure and retries the same revision and request key', async () => {
  const user = userEvent.setup();
  const amendInvoice = vi
    .fn()
    .mockRejectedValueOnce(new Error('Synthetic amendment failure'))
    .mockResolvedValueOnce({ ...record, revision: 2 });
  const changed = vi.fn();
  render(
    <InvoiceDetail
      api={makeApi({ amendInvoice })}
      invoice={record}
      items={[item]}
      onChanged={changed}
      autoPrint={false}
      onNew={vi.fn()}
      onSales={vi.fn()}
      onPrintDone={vi.fn()}
    />,
    { wrapper: ToastProvider },
  );
  await user.click(screen.getByRole('button', { name: 'Edit Invoice' }));
  const dialog = screen.getByRole('region', { name: 'Edit Invoice' });
  fireEvent.change(within(dialog).getByLabelText('Qty 1'), {
    target: { value: '30' },
  });
  await user.type(
    within(dialog).getByLabelText('Reason for changes'),
    'Synthetic correction',
  );
  await user.click(
    within(dialog).getByRole('button', { name: /^Save Changes/ }),
  );
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'Synthetic amendment failure',
  );
  expect(within(dialog).getByLabelText('Qty 1')).toHaveValue('30');
  await user.click(
    within(dialog).getByRole('button', { name: /^Save Changes/ }),
  );
  await waitFor(() => expect(changed).toHaveBeenCalledOnce());
  expect(amendInvoice.mock.calls[0][0]).toEqual(amendInvoice.mock.calls[1][0]);
  expect(amendInvoice.mock.calls[1][0]).toMatchObject({
    expectedRevision: 1,
    input: {
      lines: [{ itemId: item.id, qty: '30', packs: '', ratePaise: '420' }],
      receivedPaise: '0',
    },
  });
});

it.each([false, true])(
  'keeps the selected historical snapshot as the print target (saved compact default: %s)',
  async (savedCompact) => {
    const user = userEvent.setup();
    const latest = { ...record, revision: 2, totalPaise: '12600' };
    const assertCompact = () => {
      expect(screen.getByTestId('invoice-print')).toHaveClass(
        'print-compact-wholesale',
      );
      expect(screen.getByTestId('invoice-print')).toHaveTextContent('₹105.00');
      expect(screen.getByTestId('invoice-print')).not.toHaveTextContent(
        '₹126.00',
      );
    };
    const exportVisiblePdf = vi.fn().mockImplementation(async () => {
      assertCompact();
      return null;
    });
    render(
      <InvoiceDetail
        api={makeApi({
          exportVisiblePdf,
          invoiceHistory: vi.fn().mockResolvedValue([
            {
              revision: 1,
              action: 'ISSUED',
              reason: 'Original',
              createdAt: '2026-10-16T00:00:00Z',
              invoice: record,
            },
          ]),
        })}
        invoice={latest}
        printOptions={
          savedCompact
            ? {
                ...defaultPrintOptions,
                defaultTemplate: 'compact-wholesale-a5',
              }
            : undefined
        }
        items={[item]}
        onChanged={vi.fn()}
        autoPrint={false}
        onNew={vi.fn()}
        onSales={vi.fn()}
        onPrintDone={vi.fn()}
      />,
      { wrapper: ToastProvider },
    );
    if (!savedCompact) {
      await user.selectOptions(
        screen.getByRole('combobox', { name: 'Print template' }),
        'compact-wholesale-a5',
      );
    }
    await user.click(screen.getByRole('button', { name: 'Invoice History' }));
    await user.click(
      await screen.findByRole('button', { name: 'View Version 1' }),
    );
    const historyPreview = within(screen.getByRole('dialog')).getByTestId(
      'invoice-print',
    );
    expect(historyPreview).toHaveClass('paper-a5');
    expect(historyPreview).toHaveClass('print-compact-wholesale');
    expect(historyPreview).toHaveTextContent('₹105.00');
    expect(historyPreview).not.toHaveTextContent('₹126.00');
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(
      screen.getByRole('button', { name: 'Print old version 1' }),
    ).toBeVisible();
    expect(screen.getByTestId('invoice-print')).toHaveTextContent('₹105.00');
    expect(screen.getByTestId('invoice-print')).not.toHaveTextContent(
      '₹126.00',
    );
    expect(screen.getByTestId('invoice-print')).toHaveClass('paper-a5');
    expect(screen.getByText('A5 Portrait · 148 × 210 mm')).toBeVisible();
    const print = vi.spyOn(window, 'print').mockImplementation(assertCompact);
    try {
      await user.click(
        screen.getByRole('button', { name: 'Print old version 1' }),
      );
      expect(print).toHaveBeenCalledOnce();
    } finally {
      print.mockRestore();
    }
    await user.click(screen.getByRole('button', { name: 'Save PDF…' }));
    expect(exportVisiblePdf).toHaveBeenCalledWith(
      'INVOICE',
      'XL-Invoice-XL-2026-27-0001-R1.pdf',
    );
    expect(
      screen.queryByRole('combobox', { name: 'Paper size' }),
    ).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Back to Latest Invoice' }),
    );
    expect(screen.getByRole('button', { name: 'Print invoice' })).toBeVisible();
    expect(screen.getByTestId('invoice-print')).toHaveTextContent('₹126.00');
    expect(screen.getByTestId('invoice-print')).toHaveClass(
      'print-compact-wholesale',
    );
    exportVisiblePdf.mockImplementation(async () => {
      expect(screen.getByTestId('invoice-print')).toHaveClass(
        'print-compact-wholesale',
      );
      expect(screen.getByTestId('invoice-print')).toHaveTextContent('₹126.00');
      return null;
    });
    await user.click(screen.getByRole('button', { name: 'Save PDF…' }));
    expect(exportVisiblePdf).toHaveBeenLastCalledWith(
      'INVOICE',
      'XL-Invoice-XL-2026-27-0001-R2.pdf',
    );
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Print template' }),
      'classic',
    );
    expect(screen.getByTestId('invoice-print')).not.toHaveClass(
      'print-compact-wholesale',
    );
  },
);

it('preserves imported financial snapshots and restricts mutations even before cash is received', () => {
  const imported = {
    ...record,
    subtotalPaise: '10000',
    discountPaise: '500',
    totalPaise: '10000',
    receivedPaise: '0',
    balancePaise: '9500',
    imported: {
      sourceId: 'legacy-1',
      batchId: 'batch-1',
      sourceVersion: '1',
      sourceState: 'active',
      taxPaise: '500',
      settlementDiscountPaise: '500',
      paymentTerms: '30 days',
      dispatchStatus: 'Delivered',
      unresolvedItemLines: [1],
    },
  };
  render(
    <InvoiceDetail
      api={makeApi()}
      invoice={imported}
      items={[]}
      onChanged={vi.fn()}
      autoPrint={false}
      onNew={vi.fn()}
      onSales={vi.fn()}
      onPrintDone={vi.fn()}
    />,
    { wrapper: ToastProvider },
  );
  expect(screen.getByRole('button', { name: 'Edit Invoice' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Cancel invoice' })).toBeDisabled();
  expect(
    screen.getByText(/This invoice was imported from your old billing data/),
  ).toBeVisible();
  const print = screen.getByTestId('invoice-print');
  expect(print).toHaveTextContent(
    'Historical amounts are preserved from the source.',
  );
  expect(print).toHaveTextContent('not represented as a GST tax invoice.');
  expect(print).not.toHaveTextContent('No GST calculated');
  expect(print).toHaveTextContent('Source tax');
  expect(print).toHaveTextContent('Settlement discount (non-cash)');
  expect(print).toHaveTextContent('Cash received');
  expect(print).toHaveTextContent('Unresolved Item · saved description');
  expect(print).toHaveTextContent('Payment terms: 30 days');
  expect(print).toHaveTextContent('Dispatch: Delivered');
  expect(
    within(print).getByText('Grand total').nextElementSibling,
  ).toHaveTextContent('₹100.00');
  expect(
    within(print).getByText('Balance due').nextElementSibling,
  ).toHaveTextContent('₹95.00');
  expect(
    within(print).getByText('Cash received').nextElementSibling,
  ).toHaveTextContent('₹0.00');
});

it('prints inactive imported source balance separately from active debt and cash', () => {
  render(
    <InvoiceDocument
      invoice={{
        ...record,
        status: 'CANCELLED',
        receivedPaise: '3000',
        balancePaise: '0',
        imported: {
          sourceId: 'inactive-source',
          batchId: 'batch',
          sourceVersion: '1',
          sourceState: 'cancelled',
          taxPaise: '0',
          settlementDiscountPaise: '1000',
          paymentTerms: '',
          dispatchStatus: '',
          unresolvedItemLines: [],
          sourcePaidPaise: '4000',
          sourceBalancePaise: '6500',
        },
      }}
    />,
  );
  const print = screen.getByTestId('invoice-print');
  expect(
    within(print).getByText('Source balance at export').nextElementSibling,
  ).toHaveTextContent('₹65.00');
  expect(
    within(print).getByText('Source paid at export (cash + adjustments)')
      .nextElementSibling,
  ).toHaveTextContent('₹40.00');
  expect(
    within(print).getByText('Cash received').nextElementSibling,
  ).toHaveTextContent('₹30.00');
  expect(
    within(print).getByText('Active amount due').nextElementSibling,
  ).toHaveTextContent('₹0.00');
  expect(within(print).queryByText('Original balance')).not.toBeInTheDocument();
});

it('U01 renders a clearly sectioned amendment without changing audit controls', async () => {
  const user = userEvent.setup();
  const amendInvoice = vi.fn();
  render(
    <InvoiceDetail
      api={makeApi({ amendInvoice })}
      invoice={record}
      items={[item]}
      onChanged={vi.fn()}
      autoPrint={false}
      onNew={vi.fn()}
      onSales={vi.fn()}
      onPrintDone={vi.fn()}
    />,
    { wrapper: ToastProvider },
  );
  await user.click(screen.getByRole('button', { name: 'Edit Invoice' }));
  const dialog = screen.getByRole('region', { name: 'Edit Invoice' });
  expect(dialog).toHaveClass('invoice-workspace');
  expect(
    within(dialog).getByText(/Invoice number and Party cannot change/),
  ).toBeVisible();
  expect(within(dialog).getByLabelText('Bill date')).toHaveAttribute(
    'type',
    'text',
  );
  expect(within(dialog).getByLabelText('Due date (optional)')).toHaveAttribute(
    'type',
    'text',
  );
  expect(within(dialog).getByRole('table')).toHaveClass('line-table');
  expect(within(dialog).getByLabelText('Reason for changes')).toBeRequired();
  expect(
    within(dialog).getByRole('button', { name: /^Save Changes/ }),
  ).toHaveClass('invoice-save-primary');
  await user.click(within(dialog).getByRole('button', { name: '+ Add row' }));
  expect(within(dialog).getByLabelText('Qty 2')).toHaveValue('1');
  expect(
    within(dialog).getByRole('button', { name: 'Remove row 2' }),
  ).toBeEnabled();
  await user.click(
    within(dialog).getByRole('button', { name: 'Remove row 2' }),
  );
  expect(within(dialog).queryByLabelText('Qty 2')).not.toBeInTheDocument();
  await user.click(
    within(dialog).getByRole('button', { name: 'Cancel / Back' }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole('region', { name: 'Edit Invoice' }),
    ).not.toBeInTheDocument(),
  );
  expect(amendInvoice).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Edit Invoice' })).toBeEnabled();
});

it('U01 keeps multi-line invoice controls editable and Cancel non-destructive', async () => {
  const user = userEvent.setup();
  const amendInvoice = vi.fn();
  const twoLines = {
    ...record,
    lines: [
      record.lines[0],
      { ...record.lines[0], id: 'second-line', qty: '2', packs: '1' },
    ],
  };
  render(
    <InvoiceDetail
      api={makeApi({ amendInvoice })}
      invoice={twoLines}
      items={[item]}
      onChanged={vi.fn()}
      autoPrint={false}
      onNew={vi.fn()}
      onSales={vi.fn()}
      onPrintDone={vi.fn()}
    />,
    { wrapper: ToastProvider },
  );
  await user.click(screen.getByRole('button', { name: 'Edit Invoice' }));
  const dialog = screen.getByRole('region', { name: 'Edit Invoice' });
  const lines = within(dialog).getByRole('table');
  expect(within(lines).getAllByRole('row')).toHaveLength(3);
  expect(within(dialog).getByLabelText('Qty 2')).toHaveValue('2');
  await user.clear(within(dialog).getByLabelText('Qty 2'));
  await user.type(within(dialog).getByLabelText('Qty 2'), '17');
  expect(within(dialog).getByLabelText('Qty 1')).toHaveValue(
    record.lines[0].qty,
  );
  await user.click(
    within(dialog).getByRole('button', { name: 'Cancel / Back' }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole('region', { name: 'Edit Invoice' }),
    ).not.toBeInTheDocument(),
  );
  expect(amendInvoice).not.toHaveBeenCalled();
});

it('B05 exports the exact saved A5 invoice identity without recalculating totals', async () => {
  const user = userEvent.setup();
  const exportVisiblePdf = vi.fn().mockResolvedValue(null);
  const api = makeApi({ exportVisiblePdf });
  render(
    <InvoiceDetail
      api={api}
      invoice={record}
      items={[item]}
      onChanged={vi.fn()}
      autoPrint={false}
      onNew={vi.fn()}
      onSales={vi.fn()}
      onPrintDone={vi.fn()}
    />,
    { wrapper: ToastProvider },
  );
  const savedDocument = screen.getByTestId('invoice-print');
  expect(savedDocument).toHaveClass('paper-a5');
  expect(savedDocument).toHaveTextContent(record.invoiceNumber);
  expect(savedDocument).toHaveTextContent('₹105.00');
  await user.click(screen.getByRole('button', { name: 'Save PDF…' }));
  expect(exportVisiblePdf).toHaveBeenCalledWith(
    'INVOICE',
    'XL-Invoice-XL-2026-27-0001-R1.pdf',
  );
  expect(screen.getByTestId('invoice-print')).toHaveTextContent('₹105.00');
});
