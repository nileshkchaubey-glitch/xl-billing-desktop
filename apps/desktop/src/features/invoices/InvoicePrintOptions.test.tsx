import { readFileSync } from 'node:fs';
import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { record } from '../invoice-entry/InvoiceEditor.fixtures';
import { money } from '../../lib/money';
import { InvoiceDocument } from './InvoiceDocument';
import { defaultPrintOptions } from './printOptions';

it.each(['classic', 'compact-wholesale-a5'] as const)(
  'always prints saved final quantities with legacy preferences (%s)',
  (template) => {
    const invoice = {
      ...record,
      lines: [
        {
          ...record.lines[0],
          itemName: 'Saved packed item',
          packs: '1',
          qty: '30',
          unit: 'Pcs',
          finalQty: '47.25',
        },
        {
          ...record.lines[0],
          itemName: 'Saved open item',
          packs: '',
          qty: '8',
          finalQty: '9.5',
        },
      ],
    };
    const original = structuredClone(invoice);
    const { rerender } = render(
      <InvoiceDocument invoice={invoice} template={template} />,
    );
    for (const qty of [false, true]) {
      for (const finalQty of [false, true]) {
        rerender(
          <InvoiceDocument
            invoice={invoice}
            template={template}
            options={{
              ...defaultPrintOptions,
              qty,
              finalQty,
              packingSummary: true,
            }}
          />,
        );
        const table = screen.getByRole('table');
        const headers = within(table)
          .getAllByRole('columnheader')
          .map((cell) => cell.textContent);
        expect(headers).toEqual(
          template === 'classic'
            ? [
                '#',
                'Item / Description',
                'Packs',
                'Final Qty',
                'Unit',
                'Rate',
                'Amount',
              ]
            : ['#', 'Item / Description', 'Packing', 'Qty', 'Rate', 'Amount'],
        );
        for (const value of ['47.25', '9.5']) {
          expect(
            within(table).getByRole('cell', { name: value }),
          ).toBeVisible();
        }
        expect(within(table).queryByRole('cell', { name: '30' })).toBeNull();
        const summary = screen.getByRole('region', { name: 'Packing Summary' });
        expect(summary).toHaveTextContent(
          '1. Saved packed item: 1 Packs × 30 Pcs',
        );
        if (template === 'classic') {
          expect(summary).toHaveTextContent('2. Saved open item: Open box · 8');
        } else {
          expect(summary).not.toHaveTextContent('Saved open item');
          expect(
            summary.querySelector('.compact-packed-total strong'),
          ).toHaveTextContent('1');
        }
        expect(
          screen.getByText('Grand total').nextElementSibling,
        ).toHaveTextContent(money(invoice.totalPaise));
        expect(
          screen.getByText('Balance due').nextElementSibling,
        ).toHaveTextContent(money(invoice.balancePaise));
      }
    }
    expect(invoice).toEqual(original);
  },
);

it('keeps default A5 snapshot preview and mandatory invoice identity and cash facts', () => {
  render(<InvoiceDocument invoice={record} />);
  const paper = screen.getByTestId('invoice-print');
  expect(paper).toHaveClass('paper-a5');
  for (const text of [
    'SALE INVOICE',
    record.invoiceNumber,
    record.partyName,
    'Grand total',
    'Balance due',
  ]) {
    expect(paper).toHaveTextContent(text);
  }
  expect(screen.queryByText('Packing Summary')).toBeNull();
  expect(
    within(paper).getByRole('columnheader', { name: 'Packs' }),
  ).toBeVisible();
});

it('respects optional display toggles but never hides identifiers, Party, amounts or balance', () => {
  const options = {
    ...defaultPrintOptions,
    businessContact: false,
    partyContact: false,
    dueDate: false,
    packs: false,
    qty: false,
    finalQty: false,
    rate: false,
    unit: false,
    notes: false,
    received: false,
    subtotalDiscount: false,
    signature: false,
    footer: false,
    packingSummary: true,
  };
  render(
    <InvoiceDocument
      invoice={{
        ...record,
        notes: 'Saved note',
        partyAddress: 'Saved address',
        dueDate: '2026-10-31',
        lines: [{ ...record.lines[0], packs: '3', qty: '4', finalQty: '12' }],
      }}
      options={options}
    />,
  );
  const paper = screen.getByTestId('invoice-print');
  expect(
    within(paper).getByRole('columnheader', { name: 'Item / Description' }),
  ).toBeVisible();
  expect(
    within(paper).getByRole('columnheader', { name: 'Amount' }),
  ).toBeVisible();
  for (const field of ['Packs', 'Qty', 'Unit', 'Rate']) {
    expect(
      within(paper).queryByRole('columnheader', { name: field }),
    ).toBeNull();
  }
  expect(
    within(paper).getByRole('columnheader', { name: 'Final Qty' }),
  ).toBeVisible();
  expect(within(paper).getByRole('cell', { name: '12' })).toBeVisible();
  expect(
    screen.getByRole('region', { name: 'Packing Summary' }),
  ).toHaveTextContent('3 Packs × 4 pcs');
  expect(paper).toHaveTextContent(record.invoiceNumber);
  expect(paper).toHaveTextContent(record.partyName);
  expect(paper).toHaveTextContent('Grand total');
  expect(paper).toHaveTextContent('Balance due');
  expect(paper).not.toHaveTextContent('Saved note');
  expect(paper).not.toHaveTextContent('Saved address');
  expect(paper).not.toHaveTextContent('Authorised signature');
  expect(paper).not.toHaveTextContent('Thank you for your business.');
  expect(paper).not.toHaveTextContent('31/10/2026');
  expect(paper).not.toHaveTextContent('No GST calculated');
});

it.each(['classic', 'compact-wholesale-a5'] as const)(
  'prints protected imported provenance and source cash facts without recalculation (%s)',
  (template) => {
    render(
      <InvoiceDocument
        template={template}
        invoice={{
          ...record,
          imported: {
            sourceId: 'source',
            batchId: 'batch',
            sourceVersion: '1',
            sourceState: 'IMPORTED',
            taxPaise: '250',
            settlementDiscountPaise: '500',
            sourcePaidPaise: '700',
            sourceBalancePaise: '9800',
            paymentTerms: '30 days',
            dispatchStatus: 'Delivered',
            unresolvedItemLines: [1],
          },
        }}
        options={{ ...defaultPrintOptions, received: false, notes: false }}
      />,
    );
    const paper = screen.getByTestId('invoice-print');
    expect(paper).toHaveTextContent(
      'Historical amounts are preserved from the source.',
    );
    expect(paper).toHaveTextContent('Source tax');
    expect(paper).toHaveTextContent(
      'Source paid at export (cash + adjustments)',
    );
    expect(paper).toHaveTextContent('Source balance at export');
    expect(paper).toHaveTextContent('Settlement discount (non-cash)');
    expect(paper).toHaveTextContent('Unresolved Item · saved description');
    expect(paper).toHaveTextContent('not represented as a GST tax invoice.');
    expect(paper).toHaveTextContent('Grand total');
    expect(paper).toHaveTextContent('Balance due');
  },
);

it('renders identical Classic markup with the default or explicit template', () => {
  const { container, rerender } = render(<InvoiceDocument invoice={record} />);
  const classic = container.innerHTML;
  expect(screen.getByTestId('invoice-print')).not.toHaveClass(
    'print-compact-wholesale',
  );
  rerender(<InvoiceDocument invoice={record} template="classic" />);
  expect(container.innerHTML).toBe(classic);
});

it.each([19, 55])(
  'prints %i Compact saved lines with authoritative quantities and packed item names',
  (count) => {
    const invoice = {
      ...record,
      lines: Array.from({ length: count }, (_, index) => ({
        ...record.lines[0],
        itemName: `Saved item ${index + 1} · हिंदी · ગુજરાતી${index === count - 1 ? ' · Long description '.repeat(20) : ''}`,
        packs: index % 2 === 0 ? '' : '3',
        qty: '4',
        // Deliberately differs from qty and packs × qty: render the saved value.
        finalQty: `${index + 101}.25`,
      })),
    };
    const original = structuredClone(invoice);
    const { container, rerender } = render(
      <InvoiceDocument invoice={invoice} />,
    );
    const totals = container.querySelector('.print-totals')?.innerHTML;
    rerender(
      <InvoiceDocument
        invoice={invoice}
        template="compact-wholesale-a5"
        options={{ ...defaultPrintOptions, packingSummary: true }}
      />,
    );
    const paper = screen.getByTestId('invoice-print');
    expect(paper).toHaveClass('print-compact-wholesale');
    const rows = within(within(paper).getByRole('table')).getAllByRole('row');
    expect(rows).toHaveLength(count + 1);
    expect(
      within(rows[0])
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['#', 'Item / Description', 'Packing', 'Qty', 'Rate', 'Amount']);
    invoice.lines.forEach((line, index) => {
      const cells = within(rows[index + 1]).getAllByRole('cell');
      expect(cells[0].textContent).toBe(String(index + 1));
      expect(cells[2].textContent).toBe(line.packs ? '3 Packs' : '');
      expect(cells[3].textContent).toBe(line.finalQty);
      expect(cells[1].querySelector('strong')?.textContent).toBe(line.itemName);
      expect(cells[4].textContent).toBe(money(line.ratePaise));
      expect(cells[5].textContent).toBe(money(line.amountPaise));
    });
    expect(
      Array.from(
        paper.querySelectorAll('tbody strong'),
        (item) => item.textContent,
      ),
    ).toEqual(invoice.lines.map((line) => line.itemName));
    const summary = screen.getByRole('region', { name: 'Packing Summary' });
    expect(
      Array.from(summary.querySelectorAll('p'), (row) => row.textContent),
    ).toEqual(
      invoice.lines.flatMap((line, index) =>
        line.packs
          ? [
              `${index + 1}. ${line.itemName}: ${line.packs} Packs × ${line.qty} ${line.unit}`,
            ]
          : [],
      ),
    );
    for (const line of invoice.lines.filter((line) => !line.packs)) {
      expect(summary.textContent).not.toContain(line.itemName);
    }
    expect(
      summary.querySelector('.compact-packed-total strong')?.textContent,
    ).toBe(String(Math.floor(count / 2) * 3));
    expect(summary).not.toHaveTextContent('Open box');
    expect(container.querySelector('.print-totals')?.innerHTML).toBe(totals);
    expect(within(paper).getAllByText('Grand total')).toHaveLength(1);
    expect(container.querySelector('.print-bottom')?.nextElementSibling).toBe(
      summary,
    );
    expect(invoice).toEqual(original);
    rerender(
      <InvoiceDocument invoice={invoice} template="compact-wholesale-a5" />,
    );
    expect(
      screen.queryByRole('region', { name: 'Packing Summary' }),
    ).toBeNull();
  },
);

it.each([
  { packs: ['5', '1', '10', '', '   '], total: '16' },
  { packs: ['0005', '1'], total: '6' },
  { packs: ['9007199254740993', '2'], total: '9007199254740995' },
  ...['1.5', '0', '-2', '1e2', '2 parcels', ' 3 ', '+3'].map((packs) => ({
    packs: ['5', packs],
    total: 'Unavailable for saved pack format',
  })),
])('sums only safe saved integer packs: $packs', ({ packs, total }) => {
  const invoice = {
    ...record,
    lines: packs.map((packs, index) => ({
      ...record.lines[0],
      packs,
      itemName: `Saved product ${index} · हिंदी · ગુજરાતી`,
    })),
  };
  const original = structuredClone(invoice);
  render(
    <InvoiceDocument
      invoice={invoice}
      template="compact-wholesale-a5"
      options={{ ...defaultPrintOptions, packingSummary: true, packs: false }}
    />,
  );
  const summary = screen.getByRole('region', { name: 'Packing Summary' });
  expect(summary).toHaveTextContent('Total Packed Units');
  expect(
    summary.querySelector('.compact-packed-total strong')?.textContent,
  ).toBe(total);
  expect(
    Array.from(summary.querySelectorAll('p'), (row) => row.textContent),
  ).toEqual(
    invoice.lines.flatMap((line, index) =>
      line.packs.trim()
        ? [
            `${index + 1}. ${line.itemName}: ${line.packs} Packs × ${line.qty} ${line.unit}`,
          ]
        : [],
    ),
  );
  expect(invoice).toEqual(original);
});

it.each([false, true])(
  'preserves cancelled Compact cash and provenance (imported: %s)',
  (imported) => {
    render(
      <InvoiceDocument
        template="compact-wholesale-a5"
        invoice={{
          ...record,
          status: 'CANCELLED',
          revision: 3,
          receivedPaise: '3000',
          balancePaise: '0',
          dueDate: '2026-10-31',
          notes: 'Saved delivery note',
          imported: imported
            ? {
                sourceId: 'source',
                batchId: 'batch',
                sourceVersion: '1',
                sourceState: 'cancelled',
                taxPaise: '250',
                settlementDiscountPaise: '1000',
                sourcePaidPaise: '4000',
                sourceBalancePaise: '6500',
                paymentTerms: '30 days',
                dispatchStatus: 'Delivered',
                unresolvedItemLines: [1],
              }
            : undefined,
        }}
      />,
    );
    const paper = screen.getByTestId('invoice-print');
    for (const text of [
      'CANCELLED INVOICE',
      'CANCELLED — no amount is due',
      'Revision 3',
      '31/10/2026',
      'Saved delivery note',
    ]) {
      expect(paper).toHaveTextContent(text);
    }
    expect(
      within(paper).getByText(
        imported ? 'Active amount due' : 'Original balance',
      ).nextElementSibling,
    ).toHaveTextContent('₹0.00');
    expect(
      within(paper).getByText(imported ? 'Cash received' : 'Received')
        .nextElementSibling,
    ).toHaveTextContent('₹30.00');
    if (imported) {
      for (const text of [
        'Imported · cancelled',
        'Payment terms: 30 days',
        'Dispatch: Delivered',
        'not represented as a GST tax invoice.',
      ]) {
        expect(paper).toHaveTextContent(text);
      }
      expect(
        within(paper).getByText('Source balance at export').nextElementSibling,
      ).toHaveTextContent('₹65.00');
      expect(
        within(paper).getByText('Source paid at export (cash + adjustments)')
          .nextElementSibling,
      ).toHaveTextContent('₹40.00');
    }
  },
);

it('keeps Compact Qty mandatory, respects optional columns, and hides an empty packing summary', () => {
  render(
    <InvoiceDocument
      template="compact-wholesale-a5"
      invoice={{
        ...record,
        lines: [{ ...record.lines[0], packs: '   ', finalQty: '17.25' }],
      }}
      options={{
        ...defaultPrintOptions,
        packs: false,
        rate: false,
        unit: false,
        brandPacking: false,
        qty: false,
        finalQty: false,
        packingSummary: true,
      }}
    />,
  );
  expect(screen.queryByRole('region', { name: 'Packing Summary' })).toBeNull();
  expect(
    screen.getAllByRole('columnheader').map((cell) => cell.textContent),
  ).toEqual(['#', 'Item / Description', 'Qty', 'Amount']);
  expect(screen.getByRole('cell', { name: '17.25' })).toBeVisible();
});

it('preserves all 55 saved packing rows in order and the total when opted in', () => {
  const longDescription =
    'लंबा विवरण · લાંબું વર્ણન · '.repeat(8) + 'X'.repeat(80);
  const invoice = {
    ...record,
    lines: Array.from({ length: 55 }, (_, index) => ({
      ...record.lines[0],
      itemName: `Saved line ${String(index + 1).padStart(2, '0')} · ${index === 27 ? longDescription : 'Synthetic item'}`,
      packs: index % 2 === 0 ? '' : '3',
      qty: index % 2 === 0 ? '25' : '4',
      finalQty: index % 2 === 0 ? '25' : '12',
      ratePaise: index % 2 === 0 ? '420' : '875',
    })),
    subtotalPaise: '577500',
    totalPaise: '577500',
    balancePaise: '577500',
  };
  const original = structuredClone(invoice);
  const { container, rerender } = render(<InvoiceDocument invoice={invoice} />);
  expect(defaultPrintOptions.packingSummary).toBe(false);
  expect(screen.queryByRole('region', { name: 'Packing Summary' })).toBeNull();
  const originalTotals = container.querySelector('.print-totals')?.textContent;

  rerender(
    <InvoiceDocument
      invoice={invoice}
      options={{ ...defaultPrintOptions, packingSummary: true }}
    />,
  );
  const summary = screen.getByRole('region', { name: 'Packing Summary' });
  const rows = Array.from(summary.querySelectorAll('p'));
  expect(rows.map((row) => row.textContent)).toEqual(
    invoice.lines.map(
      (line, index) =>
        `${index + 1}. ${line.itemName}: ${line.packs ? `${line.packs} Packs × ${line.qty} ${line.unit}` : `Open box · ${line.qty} ${line.unit}`}`,
    ),
  );
  for (const line of invoice.lines) {
    expect(
      within(summary).getAllByText(`${line.itemName}:`, { exact: false }),
    ).toHaveLength(1);
  }
  expect(rows[27]).toHaveTextContent(longDescription);
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(
    56,
  );
  expect(container.querySelector('.print-totals')?.textContent).toBe(
    originalTotals,
  );
  expect(screen.getAllByText('Grand total')).toHaveLength(1);
  expect(container.querySelector('.print-total dd')).toHaveTextContent(
    '5,775.00',
  );
  expect(invoice).toEqual(original);
});

it('uses readable monochrome summary styles and row-level pagination', () => {
  // Vitest stubs CSS imports; inspect the real stylesheet without simulating pagination.
  const printSettingsCss = readFileSync(
    'apps/desktop/src/design-system/invoice-print-settings.css',
    'utf8',
  );
  expect(printSettingsCss).toMatch(
    /\.print-packing-summary\s*\{[^}]*font-size:\s*12px/,
  );
  expect(printSettingsCss).toMatch(
    /\.print-packing-summary\s*\{[^}]*overflow-wrap:\s*anywhere/,
  );
  expect(printSettingsCss).toMatch(
    /\.print-packing-summary\s*\{[^}]*border:\s*1px solid #000/,
  );
  const printCss = printSettingsCss.split('@media print')[1];
  expect(printCss).toBeDefined();
  expect(printCss).toMatch(
    /\.print-packing-summary\s*\{\s*break-inside:\s*auto/,
  );
  expect(printCss).toMatch(
    /\.print-packing-summary p\s*\{\s*break-inside:\s*avoid/,
  );
  expect(printCss).toMatch(
    /\.print-packing-summary h3\s*\{[^}]*break-after:\s*avoid/,
  );
});
