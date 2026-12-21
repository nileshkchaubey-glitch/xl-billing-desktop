import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type {
  FinancialReport,
  Payment,
  PaymentPage,
  ReportRow,
  InvoiceSummary,
} from '../../../../../packages/contracts';
import {
  makeApi,
  party,
  record,
} from '../invoice-entry/InvoiceEditor.fixtures';
import { todayInIndia } from '../../lib/money';
import { Reports } from './Reports';

const empty = {
  datasetToken: 'synthetic-dataset',
  rows: [],
  totalRows: 0,
  debitPaise: '0',
  creditPaise: '0',
  balancePaise: '0',
  openingBalancePaise: '0',
  closingBalancePaise: '0',
};

it('automatically opens the selected Party statement across all historical dates', async () => {
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(
    <Reports
      api={makeApi({ financialReport })}
      parties={[party]}
      initialPartyId={party.id}
    />,
  );
  await waitFor(() => expect(financialReport).toHaveBeenCalledOnce());
  expect(financialReport).toHaveBeenCalledWith({
    kind: 'STATEMENT',
    partyId: party.id,
    fromDate: null,
    toDate: null,
    asOfDate: todayInIndia(),
    offset: 0,
    limit: 50,
  });
  expect(screen.getByLabelText('Party')).toHaveValue(party.id);
  expect(screen.getByLabelText('Report')).toHaveValue('STATEMENT');
  expect(
    await screen.findByRole('heading', { name: 'Party Statement' }),
  ).toBeVisible();
});

it('preserves the normal Reports entry without an automatic request', () => {
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(<Reports api={makeApi({ financialReport })} parties={[party]} />);
  expect(financialReport).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Report')).toHaveValue('RECEIVABLES');
  expect(screen.getByLabelText('Party')).toHaveValue('');
});

it('expands and restores the report viewport without rerunning the report', async () => {
  const user = userEvent.setup();
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(<Reports api={makeApi({ financialReport })} parties={[party]} />);
  const results = screen.getByRole('region', { name: 'Report workspace' });
  const expand = screen.getByRole('button', { name: 'Expand results' });
  expand.focus();
  await user.keyboard('{Enter}');
  expect(expand).toHaveFocus();
  expect(expand).toHaveAttribute('aria-pressed', 'true');
  expect(results).toHaveAttribute('data-expanded', 'true');
  await user.keyboard(' ');
  expect(expand).toHaveAttribute('aria-pressed', 'false');
  expect(results).not.toHaveAttribute('data-expanded');
  expect(financialReport).not.toHaveBeenCalled();
});

it('lists every existing report in simple groups and keeps the Payment-In register as an action', () => {
  render(
    <Reports api={makeApi()} parties={[party]} onShowPayments={vi.fn()} />,
  );
  const picker = screen.getByRole('group', { name: 'Choose a report' });
  const groups = within(picker).getAllByRole('region');
  const reportsByGroup = [
    [
      'Sales',
      ['Sale Report', 'Day / Month Sale Summary', 'Party / Item wise Sale'],
    ],
    [
      'Parties',
      [
        'Party Statement',
        'Who has to pay (Outstanding)',
        'Overdue by days (Ageing)',
      ],
    ],
    ['Payments', ['Payment-In Report', 'Daily Cash Collection']],
    [
      'Purchase',
      ['Purchase Report', 'Payment-Out Report', 'Who I have to pay'],
    ],
    [
      'Stock',
      [
        'Stock Summary',
        'Item Stock Ledger',
        'Low / Short / Cost missing',
        'Stock corrections',
      ],
    ],
    [
      'Business tips',
      [
        'Business Summary',
        'Best Customers / Buying less',
        'Items sold together',
        'Top Selling Items',
        'Items to order again',
      ],
    ],
  ] as const;
  expect(groups).toHaveLength(reportsByGroup.length);
  for (const [index, [label, reports]] of reportsByGroup.entries()) {
    const group = groups[index];
    expect(group).toHaveAccessibleName(label);
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(reports);
  }
  expect(within(picker).getAllByRole('button', { pressed: true })).toHaveLength(
    1,
  );
  expect(
    within(picker).getByRole('button', { name: 'Payment-In Report' }),
  ).not.toHaveAttribute('aria-pressed');
});

it('opens the same report view from every new report name', async () => {
  const user = userEvent.setup();
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(
    <Reports
      api={makeApi({ financialReport })}
      parties={[party]}
      onShowPayments={vi.fn()}
    />,
  );
  const financial = [
    ['Sale Report', 'SALES'],
    ['Party Statement', 'STATEMENT'],
    ['Who has to pay (Outstanding)', 'RECEIVABLES'],
    ['Overdue by days (Ageing)', 'AGING'],
  ] as const;
  for (const [name, kind] of financial) {
    await user.click(screen.getByRole('button', { name }));
    expect(screen.getByRole('button', { name })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByLabelText('Report')).toHaveValue(kind);
    // The Report dropdown shows the same short name as the list (#70).
    expect(
      (screen.getByLabelText('Report') as HTMLSelectElement).selectedOptions[0]
        ?.textContent,
    ).toBe(name);
  }
  const views = [
    ['Day / Month Sale Summary', 'Net sales summary'],
    ['Party / Item wise Sale', 'Party and Item sales analytics'],
    ['Daily Cash Collection', 'Daily collection summary'],
    ['Business Summary', 'Smart Insights and Reports'],
    ['Best Customers / Buying less', 'Customer value and decline analysis'],
    ['Items sold together', 'Cross-sell intelligence'],
    ['Top Selling Items', 'Demand trends and ranking'],
    ['Items to order again', 'Smart reorder opportunities'],
  ] as const;
  for (const [name, region] of views) {
    await user.click(screen.getByRole('button', { name }));
    expect(
      await screen.findByRole('region', { name: region }),
    ).toBeInTheDocument();
  }
});

it('finds a report by name and clears the search with Escape', async () => {
  const user = userEvent.setup();
  render(<Reports api={makeApi()} parties={[party]} />);
  const picker = screen.getByRole('group', { name: 'Choose a report' });
  const search = within(picker).getByRole('searchbox', {
    name: 'Find a report',
  });
  await user.type(search, 'party');
  expect(
    within(picker)
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual(['Party / Item wise Sale', 'Party Statement']);
  await user.keyboard('{Escape}');
  expect(search).toHaveValue('');
  expect(search).toHaveFocus();
  await user.type(search, 'zzz');
  expect(within(picker).queryAllByRole('button')).toHaveLength(0);
  expect(within(picker).getByText('No report matches.')).toBeVisible();
});

it('selects supported report families by keyboard and runs the selected filters explicitly', async () => {
  const user = userEvent.setup();
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(<Reports api={makeApi({ financialReport })} parties={[party]} />);
  const sales = screen.getByRole('button', {
    name: 'Sale Report',
  });
  sales.focus();
  await user.keyboard('{Enter}');
  expect(sales).toHaveAttribute('aria-pressed', 'true');
  expect(
    screen.getByRole('region', { name: 'Report workspace' }),
  ).toHaveFocus();
  await user.tab();
  expect(screen.getByLabelText('Report')).toHaveFocus();
  expect(screen.getByLabelText('Report')).toHaveValue('SALES');
  await user.selectOptions(screen.getByLabelText('Report'), 'AGING');
  expect(screen.getByLabelText('Report')).toHaveValue('AGING');
  expect(financialReport).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(financialReport).toHaveBeenCalledWith({
    kind: 'AGING',
    partyId: null,
    fromDate: null,
    toDate: null,
    asOfDate: todayInIndia(),
    offset: 0,
    limit: 50,
  });
  expect(
    await screen.findByText('No records match these filters.'),
  ).toBeVisible();
});

it('keeps keyboard focus at report results when a page loads or fails', async () => {
  const user = userEvent.setup();
  const rows: ReportRow[] = Array.from({ length: 51 }, (_, index) => ({
    id: 'report-page-row-' + index,
    kind: 'INVOICE',
    partyId: party.id,
    partyName: party.name,
    date: '2026-10-20',
    reference: 'PAGE-ROW-' + (index + 1),
    debitPaise: '1200',
    creditPaise: '0',
    balancePaise: '1200',
    dueDate: null,
    agingBucket: '',
  }));
  let completePage!: (page: FinancialReport) => void;
  const financialReport = vi
    .fn()
    .mockResolvedValueOnce({ ...empty, rows: rows.slice(0, 50), totalRows: 51 })
    .mockImplementationOnce(
      () =>
        new Promise<FinancialReport>((resolve) => {
          completePage = resolve;
        }),
    )
    .mockRejectedValueOnce(new Error('Synthetic page unavailable'));
  render(<Reports api={makeApi({ financialReport })} parties={[party]} />);
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  const heading = await screen.findByRole('heading', {
    name: /^Who has to pay \(Outstanding\)$/,
  });
  const next = await screen.findByRole('button', { name: 'Next' });
  next.focus();
  await user.keyboard('{Enter}');
  expect(heading).toHaveFocus();
  expect(screen.getByRole('status')).toHaveTextContent('Loading report…');
  expect(
    screen.queryByRole('region', { name: 'Report records' }),
  ).not.toBeInTheDocument();
  expect(financialReport).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({ offset: 50, limit: 50 }),
  );
  completePage({ ...empty, rows: rows.slice(50), totalRows: 51 });
  expect(await screen.findByText('PAGE-ROW-51')).toBeVisible();
  expect(screen.getByText(/51 rows · Page 2/)).toBeVisible();
  expect(heading).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  await user.tab();
  expect(
    screen.getByRole('button', { name: 'Export all rows (CSV)' }),
  ).toHaveFocus();
  screen.getByRole('button', { name: 'Previous' }).focus();
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic page unavailable',
  );
  expect(heading).toHaveFocus();
  expect(
    screen.queryByRole('region', { name: 'Report records' }),
  ).not.toBeInTheDocument();
  expect(financialReport).toHaveBeenNthCalledWith(
    3,
    expect.objectContaining({ offset: 0, limit: 50 }),
  );
});

it('opens the existing receipt ledger without inventing a Payments report or Print action', async () => {
  const user = userEvent.setup();
  const financialReport = vi.fn().mockResolvedValue(empty);
  const onShowPayments = vi.fn();
  render(
    <Reports
      api={makeApi({ financialReport })}
      parties={[party]}
      onShowPayments={onShowPayments}
    />,
  );
  await user.click(
    screen.getByRole('button', {
      name: 'Payment-In Report',
    }),
  );
  expect(onShowPayments).toHaveBeenCalledOnce();
  expect(financialReport).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('button', { name: 'Print' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('option', { name: 'Payment-In Report' }),
  ).not.toBeInTheDocument();
});

it('embeds the real Party statement and exact amounts without duplicate page headers or report families', async () => {
  const financialReport = vi.fn().mockResolvedValue({
    ...empty,
    openingBalancePaise: '9007199254740993',
    closingBalancePaise: '9007199254740993',
    totalRows: 1,
    rows: [
      {
        id: 'synthetic-opening',
        date: '2026-10-19',
        kind: 'OPENING',
        reference: 'Verified independent opening',
        partyName: party.name,
        debitPaise: '9007199254740993',
        creditPaise: '0',
        balancePaise: '9007199254740993',
        dueDate: null,
        agingBucket: 'CURRENT',
      },
    ],
  });
  render(
    <Reports
      api={makeApi({ financialReport })}
      parties={[party]}
      initialPartyId={party.id}
      embedded
    />,
  );
  expect(
    await screen.findByRole('heading', { name: 'Party Statement' }),
  ).toBeVisible();
  expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  expect(
    screen.queryByRole('group', { name: 'Choose a report' }),
  ).not.toBeInTheDocument();
  expect(
    within(
      screen.getByRole('region', { name: 'Report financial summary' }),
    ).getByText('Opening').parentElement,
  ).toHaveTextContent('₹9,00,71,99,25,47,409.93');
  expect(
    screen.getByRole('region', { name: 'Report records' }),
  ).toHaveAttribute('tabindex', '0');
  expect(
    screen.getByRole('button', { name: 'Export all rows (CSV)' }),
  ).toBeEnabled();
});

it('keeps date and Party validation before issuing a report request', async () => {
  const user = userEvent.setup();
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(<Reports api={makeApi({ financialReport })} parties={[party]} />);
  await user.type(screen.getByLabelText('From date'), '2026-10-20');
  await user.type(screen.getByLabelText('To date'), '2026-10-19');
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(screen.getByRole('alert')).toHaveTextContent(
    'From date must be on or before To date',
  );
  expect(financialReport).not.toHaveBeenCalled();
  await user.clear(screen.getByLabelText('From date'));
  await user.click(
    screen.getByRole('button', {
      name: 'Party Statement',
    }),
  );
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Select a Party for a statement',
  );
  expect(financialReport).not.toHaveBeenCalled();
});

const receiptRow: ReportRow = {
  id: 'synthetic-receipt-id',
  kind: 'RECEIPT',
  reference: 'synthetic-request-key',
  partyId: party.id,
  partyName: party.name,
  date: '2026-10-15',
  debitPaise: '0',
  creditPaise: '1000',
  balancePaise: '-1000',
  dueDate: null,
  agingBucket: '',
};
const receipt: Payment = {
  id: receiptRow.id,
  idempotencyKey: receiptRow.reference,
  partyId: party.id,
  partyName: party.name,
  paymentDate: receiptRow.date,
  amountPaise: '1000',
  method: 'Bank',
  reference: 'UTR / Synthetic 001',
  notes: '',
  status: 'ACTIVE',
  reversedAt: null,
  reversalReason: null,
  createdAt: '2026-10-15T12:00:00Z',
  allocations: [],
};
const invoiceSummary: InvoiceSummary = {
  id: record.id,
  invoiceNumber: record.invoiceNumber,
  invoiceDate: record.invoiceDate,
  partyName: record.partyName,
  status: record.status,
  totalPaise: record.totalPaise,
  receivedPaise: record.receivedPaise,
  balancePaise: record.balancePaise,
};

it('uses saved receipt references, exact invoice identities and expandable original record details', async () => {
  const rows = [
    receiptRow,
    { ...receiptRow, id: 'initial', reference: `invoice:${record.id}` },
    { ...receiptRow, id: 'unmapped', reference: 'invoice:missing-id' },
  ];
  const listPayments = vi.fn().mockResolvedValue({
    rows: [receipt],
    totalRows: 1,
    activeTotalPaise: '1000',
  });
  const api = makeApi({
    financialReport: vi
      .fn()
      .mockResolvedValue({ ...empty, rows, totalRows: 3 }),
    listPayments,
  });
  render(
    <Reports
      api={api}
      parties={[party]}
      initialPartyId={party.id}
      invoiceSummaries={[invoiceSummary]}
    />,
  );
  const label = await screen.findByText(receipt.reference, {
    selector: 'summary',
  });
  expect(label).toBeVisible();
  expect(screen.getByText(`Receipt · ${record.invoiceNumber}`)).toBeVisible();
  expect(screen.getByText('Receipt', { selector: 'summary' })).toBeVisible();
  expect(screen.getByText(receiptRow.reference)).not.toBeVisible();
  await userEvent.click(label);
  expect(screen.getByText(receiptRow.reference)).toBeVisible();
  expect(screen.getByText(receiptRow.id)).toBeVisible();
  expect(listPayments).toHaveBeenCalledWith({
    partyId: party.id,
    fromDate: receiptRow.date,
    toDate: receiptRow.date,
    offset: 0,
    limit: 200,
  });
  expect(rows[0].reference).toBe(receiptRow.reference);
});

it('keeps a valid statement when optional receipt lookup fails', async () => {
  const api = makeApi({
    financialReport: vi.fn().mockResolvedValue({
      ...empty,
      rows: [receiptRow],
      totalRows: 1,
      closingBalancePaise: '9007199254740993',
    }),
    listPayments: vi
      .fn()
      .mockRejectedValue(new Error('Synthetic metadata unavailable')),
  });
  render(<Reports api={api} parties={[party]} initialPartyId={party.id} />);
  expect(
    await screen.findByText('Receipt', { selector: 'summary' }),
  ).toBeVisible();
  await waitFor(() => expect(api.listPayments).toHaveBeenCalledOnce());
  expect(screen.getByText('Closing').parentElement).toHaveTextContent(
    '₹9,00,71,99,25,47,409.93',
  );
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('does not scan older receipt history for reversal-only statement pages', async () => {
  const api = makeApi({
    financialReport: vi.fn().mockResolvedValue({
      ...empty,
      rows: [
        { ...receiptRow, id: `reversal:${receiptRow.id}`, kind: 'REVERSAL' },
      ],
      totalRows: 1,
    }),
  });
  render(<Reports api={api} parties={[party]} initialPartyId={party.id} />);
  expect(
    await screen.findByText('Receipt reversal', { selector: 'summary' }),
  ).toBeVisible();
  expect(api.listPayments).not.toHaveBeenCalled();
});

it('ignores stale receipt labels after changing statement filters', async () => {
  let resolveOld!: (value: PaymentPage) => void;
  const listPayments = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<PaymentPage>((resolve) => {
          resolveOld = resolve;
        }),
    )
    .mockResolvedValue({
      rows: [{ ...receipt, reference: 'Current receipt reference' }],
      totalRows: 1,
      activeTotalPaise: '1000',
    });
  render(
    <Reports
      api={makeApi({
        listPayments,
        financialReport: vi
          .fn()
          .mockResolvedValue({ ...empty, rows: [receiptRow], totalRows: 1 }),
      })}
      parties={[party]}
      initialPartyId={party.id}
    />,
  );
  await waitFor(() => expect(listPayments).toHaveBeenCalledOnce());
  await userEvent.click(screen.getByRole('button', { name: 'Run report' }));
  expect(
    await screen.findByText('Current receipt reference', {
      selector: 'summary',
    }),
  ).toBeVisible();
  resolveOld({ rows: [receipt], totalRows: 1, activeTotalPaise: '1000' });
  await waitFor(() =>
    expect(screen.queryByText(receipt.reference)).not.toBeInTheDocument(),
  );
});

it('explains receivable-level scope and routes to existing current Party balances without aggregating report pages', async () => {
  const onShowParties = vi.fn();
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(
    <Reports
      api={makeApi({ financialReport })}
      parties={[party]}
      onShowParties={onShowParties}
    />,
  );
  expect(screen.getByText('Outstanding · As of selected date')).toBeVisible();
  const action = screen.getByRole('button', {
    name: 'View current Party balances',
  });
  await userEvent.click(action);
  expect(onShowParties).toHaveBeenCalledOnce();
  expect(financialReport).not.toHaveBeenCalled();
  expect(
    within(screen.getByRole('group', { name: 'Choose a report' })).getByRole(
      'button',
      { name: 'Who has to pay (Outstanding)' },
    ),
  ).toHaveAttribute('aria-pressed', 'true');
});

it('prepares all statement rows from a stable Rust report before showing a print preview', async () => {
  const user = userEvent.setup();
  const row: ReportRow = {
    id: 'synthetic-invoice',
    kind: 'INVOICE',
    partyId: party.id,
    partyName: party.name,
    date: '2026-10-20',
    reference: 'XL/2026-27/000001',
    debitPaise: '1200',
    creditPaise: '0',
    balancePaise: '1200',
    dueDate: null,
    agingBucket: '',
  };
  const report = {
    ...empty,
    rows: [row],
    totalRows: 1,
    debitPaise: '1200',
    closingBalancePaise: '1200',
  };
  const financialReport = vi.fn().mockResolvedValue(report);
  render(
    <Reports
      api={makeApi({ financialReport })}
      parties={[party]}
      initialPartyId={party.id}
    />,
  );
  await user.click(
    await screen.findByRole('button', { name: 'Preview / print statement' }),
  );
  const sheet = await screen.findByRole('article', {
    name: 'Complete Party statement',
  });
  expect(sheet).toHaveTextContent('XL/2026-27/000001');
  expect(sheet).toHaveTextContent('₹12.00');
  expect(financialReport).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({
      kind: 'STATEMENT',
      partyId: party.id,
      offset: 0,
      limit: 200,
    }),
  );
});

it('refuses a print preview if the statement changes while all rows are loaded', async () => {
  const user = userEvent.setup();
  const financialReport = vi
    .fn()
    .mockResolvedValueOnce(empty)
    .mockResolvedValueOnce({ ...empty, datasetToken: 'new-dataset' });
  render(
    <Reports
      api={makeApi({ financialReport })}
      parties={[party]}
      initialPartyId={party.id}
    />,
  );
  await user.click(
    await screen.findByRole('button', { name: 'Preview / print statement' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Report changed during export. Run it again.',
  );
  expect(
    screen.queryByRole('article', { name: 'Complete Party statement' }),
  ).not.toBeInTheDocument();
});

it('restores the applied Party filter supplied by the caller', async () => {
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(
    <Reports
      api={makeApi({ financialReport })}
      parties={[party]}
      initialFilter={{
        kind: 'SALES',
        partyId: party.id,
        fromDate: '2026-10-01',
        toDate: '2026-10-20',
        asOfDate: '2026-10-31',
        offset: 0,
        limit: 50,
      }}
    />,
  );
  expect(screen.getByLabelText('Party')).toHaveValue(party.id);
  const scope = screen.getByRole('region', { name: 'Applied report filters' });
  expect(scope).toHaveTextContent(party.name);
  expect(scope).toHaveTextContent('2026-10-01');
  expect(scope).toHaveTextContent('2026-10-20');
  expect(scope).toHaveTextContent('2026-10-31');
  expect(
    await screen.findByRole('button', { name: 'Export all rows (CSV)' }),
  ).toBeEnabled();
});

it('keeps old report scope explicit and blocks export and pagination until edited filters run', async () => {
  const user = userEvent.setup();
  const financialReport = vi
    .fn()
    .mockResolvedValueOnce({ ...empty, rows: [receiptRow], totalRows: 51 })
    .mockResolvedValueOnce(empty);
  render(<Reports api={makeApi({ financialReport })} parties={[party]} />);
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  const csv = await screen.findByRole('button', {
    name: 'Export all rows (CSV)',
  });
  expect(csv).toBeEnabled();
  const summary = screen.getByRole('region', {
    name: 'Report financial summary',
  });
  expect(summary).toHaveTextContent('Outstanding₹0.00');
  expect(summary).not.toHaveTextContent('Opening');
  const scope = screen.getByRole('region', { name: 'Applied report filters' });
  expect(scope).toHaveTextContent('Who has to pay (Outstanding)');
  await user.selectOptions(screen.getByLabelText('Report'), 'SALES');
  await user.selectOptions(screen.getByLabelText('Party'), party.id);
  expect(scope).toHaveTextContent('Who has to pay (Outstanding)');
  expect(scope).toHaveTextContent('All Parties');
  expect(scope).toHaveTextContent('Filters changed.');
  expect(summary).toHaveTextContent('Debit on outstanding records');
  expect(csv).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(financialReport).toHaveBeenLastCalledWith(
    expect.objectContaining({ kind: 'SALES', partyId: party.id, offset: 0 }),
  );
  expect(scope).toHaveTextContent('Sale Report');
  expect(scope).toHaveTextContent(party.name);
  expect(scope).not.toHaveTextContent('Filters changed.');
  expect(
    await screen.findByRole('button', { name: 'Export all rows (CSV)' }),
  ).toBeEnabled();
  expect(
    screen.getByRole('region', { name: 'Report financial summary' }),
  ).toHaveTextContent('Net invoice sales');
});

it('requires applying edited statement dates before opening print preview', async () => {
  const user = userEvent.setup();
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(
    <Reports
      api={makeApi({ financialReport })}
      parties={[party]}
      initialPartyId={party.id}
    />,
  );
  const print = await screen.findByRole('button', {
    name: 'Preview / print statement',
  });
  expect(print).toBeEnabled();
  await user.type(screen.getByLabelText('From date'), '2026-10-01');
  expect(print).toBeDisabled();
  await user.clear(screen.getByLabelText('From date'));
  expect(print).toBeEnabled();
});

it('searches Parties without silently changing the selected or applied identity', async () => {
  const user = userEvent.setup();
  const second = {
    ...party,
    id: 'search-second',
    name: 'Synthetic Cafe',
    city: 'Surat',
    phone: '9876543210',
  };
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(
    <Reports
      api={makeApi({ financialReport })}
      parties={[party, second]}
      initialPartyId={party.id}
    />,
  );
  await screen.findByRole('button', { name: 'Export all rows (CSV)' });
  await user.type(screen.getByLabelText('Find Party'), 'surat 98765');
  expect(screen.getByLabelText('Party')).toHaveValue(party.id);
  expect(financialReport).toHaveBeenCalledOnce();
  await user.selectOptions(screen.getByLabelText('Party'), second.id);
  expect(
    screen.getByRole('button', { name: 'Export all rows (CSV)' }),
  ).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(financialReport).toHaveBeenLastCalledWith(
    expect.objectContaining({ partyId: second.id }),
  );
});

it('applies quick dates only when explicitly run and preserves As of date', async () => {
  const user = userEvent.setup();
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(
    <Reports
      api={makeApi({ financialReport })}
      parties={[party]}
      initialFilter={{
        kind: 'SALES',
        partyId: null,
        fromDate: null,
        toDate: null,
        asOfDate: '2026-10-31',
        offset: 0,
        limit: 50,
      }}
    />,
  );
  await screen.findByRole('button', { name: 'Export all rows (CSV)' });
  await user.click(screen.getByRole('button', { name: /^Today$/ }));
  expect(screen.getByLabelText('From date')).toHaveValue(todayInIndia());
  expect(screen.getByLabelText('To date')).toHaveValue(todayInIndia());
  expect(screen.getByLabelText('As of date')).toHaveValue('2026-10-31');
  expect(financialReport).toHaveBeenCalledOnce();
  expect(
    screen.getByRole('button', { name: 'Export all rows (CSV)' }),
  ).toBeDisabled();
  await user.click(screen.getByRole('button', { name: /^All dates$/ }));
  expect(screen.getByLabelText('From date')).toHaveValue('');
  expect(screen.getByLabelText('To date')).toHaveValue('');
  expect(
    screen.getByRole('button', { name: 'Export all rows (CSV)' }),
  ).toBeEnabled();
});

it('opens the stock and purchase reports from the Purchase and Stock groups', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    stockSummary: vi.fn().mockResolvedValue({
      startDate: null,
      asOfDate: null,
      rows: [],
      totalValuePaise: '0',
      shortCount: 0,
      lowCount: 0,
      costMissingCount: 0,
    }),
    listStockCorrections: vi.fn().mockResolvedValue({ rows: [], totalRows: 0 }),
    purchaseReport: vi.fn().mockResolvedValue({
      rows: [],
      billCount: 0,
      subtotalPaise: '0',
      discountPaise: '0',
      otherChargesPaise: '0',
      roundOffPaise: '0',
      totalPaise: '0',
      paidPaise: '0',
      toPayPaise: '0',
    }),
    paymentOutReport: vi.fn().mockResolvedValue({
      rows: [],
      paymentCount: 0,
      totalPaise: '0',
      byMethod: [],
    }),
    payablesReport: vi.fn().mockResolvedValue({
      asOfDate: '2026-12-21',
      rows: [],
      toPayPaise: '0',
      days0To30Paise: '0',
      days31To60Paise: '0',
      days61To90Paise: '0',
      days90PlusPaise: '0',
    }),
  });
  render(<Reports api={api} parties={[party]} />);
  for (const [name, region] of [
    ['Stock Summary', 'Stock Summary'],
    ['Item Stock Ledger', 'Item stock ledger'],
    ['Low / Short / Cost missing', 'Low / Short / Cost missing'],
    ['Stock corrections', 'Stock corrections list'],
    ['Purchase Report', 'Purchase report'],
    ['Payment-Out Report', 'Payment-Out report'],
    ['Who I have to pay', 'Who I have to pay'],
  ] as const) {
    await user.click(screen.getByRole('button', { name }));
    expect(screen.getByRole('button', { name })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      await screen.findByRole('region', { name: region }),
    ).toBeInTheDocument();
  }
  expect(api.purchaseReport).toHaveBeenCalledOnce();
  expect(api.payablesReport).toHaveBeenCalledOnce();
});
