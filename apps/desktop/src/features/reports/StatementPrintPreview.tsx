import { useState } from 'react';
import type {
  BillingApi,
  FinancialReport,
  ReportFilter,
  ReportRow,
  SupplierStatement,
  SupplierStatementRow,
} from '../../../../../packages/contracts';
import { Button } from '../../components/FormControls';
import { useCoordinatedPrint } from '../../services/update-activity';
import { ErrorBanner, Modal } from '../../components/ui';
import { ShopHeading } from '../../components/shop';
import { displayDate, money } from '../../lib/money';
import {
  PdfExportActions,
  pdfFileName,
} from '../../components/PdfExportActions';
import { partyRowLabel } from './statementRows';

export interface StatementPrintData {
  partyName: string;
  filter: ReportFilter;
  summary: FinancialReport;
  /** `reference` as it goes on paper (paperReference in statementRows.ts). */
  rows: ReportRow[];
}

const SUPPLIER_ROW_KINDS: Record<SupplierStatementRow['kind'], string> = {
  OPENING_PAYABLE: 'Opening To pay',
  OPENING_PAYABLE_CORRECTION: 'Opening To pay corrected',
  PURCHASE: 'Purchase',
  PURCHASE_CANCELLED: 'Purchase cancelled',
  PAYMENT_OUT: 'Payment-Out',
  PAYMENT_OUT_REVERSED: 'Payment-Out reversed',
};

export function statementKindLabel(kind: SupplierStatementRow['kind']) {
  return SUPPLIER_ROW_KINDS[kind] ?? kind;
}

/** Supplier view (#101): purchases, payments and the running To pay. */
export interface SupplierStatementPrintData {
  statement: SupplierStatement;
  fromDate: string | null;
  toDate: string | null;
  asOfDate: string;
}

interface Sheet {
  dialogTitle: string;
  heading: string;
  nameLabel: string;
  name: string;
  sheetLabel: string;
  fromDate: string | null;
  toDate: string;
  asOfDate: string;
  fileIdentity: string;
  columns: [string, string, string];
  rows: {
    key: string;
    date: string;
    type: string;
    reference: string;
    dueDate?: string | null;
    first: string;
    second: string;
    balance: string;
  }[];
  totals: { label: string; value: string; total?: boolean }[];
}

function partySheet(data: StatementPrintData): Sheet {
  return {
    dialogTitle: 'Party statement preview',
    heading: 'Party statement',
    nameLabel: 'Party',
    name: data.partyName,
    sheetLabel: 'Complete Party statement',
    fromDate: data.filter.fromDate ?? null,
    toDate: data.filter.toDate ?? data.filter.asOfDate,
    asOfDate: data.filter.asOfDate,
    fileIdentity: data.filter.asOfDate + '-' + data.filter.partyId,
    columns: ['Debit', 'Credit', 'Balance'],
    rows: data.rows.map((row) => ({
      key: `${row.kind}-${row.id}`,
      date: row.date,
      type: partyRowLabel(row.kind),
      reference: row.reference,
      dueDate: row.dueDate,
      first: row.debitPaise,
      second: row.creditPaise,
      balance: row.balancePaise,
    })),
    totals: [
      { label: 'Opening', value: data.summary.openingBalancePaise },
      { label: 'Debit', value: data.summary.debitPaise },
      { label: 'Credit', value: data.summary.creditPaise },
      {
        label: 'Closing balance',
        value: data.summary.closingBalancePaise,
        total: true,
      },
    ],
  };
}

function supplierSheet(data: SupplierStatementPrintData): Sheet {
  const { statement } = data;
  return {
    dialogTitle: 'Supplier statement preview',
    heading: 'Supplier statement',
    nameLabel: 'Supplier',
    name: statement.supplierName,
    sheetLabel: 'Complete Supplier statement',
    fromDate: data.fromDate,
    toDate: data.toDate ?? data.asOfDate,
    asOfDate: data.asOfDate,
    fileIdentity: `${data.asOfDate}-supplier-${statement.supplierId}`,
    columns: ['Added', 'Paid', 'To pay'],
    rows: statement.rows.map((row) => ({
      key: `${row.kind}-${row.id}`,
      date: row.date,
      type: statementKindLabel(row.kind),
      reference: row.reference,
      first: row.addedPaise,
      second: row.paidPaise,
      balance: row.balancePaise,
    })),
    totals: [
      { label: 'Opening To pay', value: statement.openingBalancePaise },
      { label: 'Added', value: statement.addedPaise },
      { label: 'Paid', value: statement.paidPaise },
      {
        label: 'Closing To pay',
        value: statement.closingBalancePaise,
        total: true,
      },
    ],
  };
}

export function StatementPrintPreview({
  api,
  data,
  supplier = null,
  onClose,
}: {
  api: BillingApi;
  data: StatementPrintData | null;
  /** Supplier statement; shown when `data` is null. */
  supplier?: SupplierStatementPrintData | null;
  onClose: () => void;
}) {
  const [printError, setPrintError] = useState<string | null>(null);
  const print = useCoordinatedPrint(setPrintError);
  const [pdfBusy, setPdfBusy] = useState(false);
  const sheet = data
    ? partySheet(data)
    : supplier
      ? supplierSheet(supplier)
      : null;
  return (
    <Modal
      open={sheet !== null}
      onOpenChange={(open) => {
        if (!open && !pdfBusy) onClose();
      }}
      title={sheet?.dialogTitle ?? 'Party statement preview'}
      description="Check the full statement, then print it or save it as PDF."
      wide
    >
      {sheet && (
        <>
          <ErrorBanner message={printError} />
          <div className="statement-print-controls report-print-controls">
            <Button kind="main" disabled={pdfBusy} onClick={print}>
              Print statement
            </Button>
            <PdfExportActions
              api={api}
              kind="STATEMENT"
              fileName={pdfFileName('STATEMENT', sheet.fileIdentity)}
              disabled={pdfBusy}
              onBusyChange={setPdfBusy}
            />
            <Button shortcut="Esc" disabled={pdfBusy} onClick={onClose}>
              Close
            </Button>
          </div>
          <article
            className="statement-print-sheet"
            aria-label={sheet.sheetLabel}
          >
            <header>
              <ShopHeading />
              <h2>{sheet.heading}</h2>
              <p>
                <b>{sheet.nameLabel}:</b> {sheet.name}
              </p>
              <p>
                <b>Period:</b>{' '}
                {sheet.fromDate
                  ? `${displayDate(sheet.fromDate)} to`
                  : 'All dates up to'}{' '}
                {displayDate(sheet.toDate)}
              </p>
              <p>
                <b>As of:</b> {displayDate(sheet.asOfDate)}
              </p>
            </header>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type / reference</th>
                  <th>{sheet.columns[0]}</th>
                  <th>{sheet.columns[1]}</th>
                  <th>{sheet.columns[2]}</th>
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((row) => (
                  <tr key={row.key}>
                    <td>{displayDate(row.date)}</td>
                    <td>
                      <strong>{row.type}</strong>
                      {row.reference && <small>{row.reference}</small>}
                      {row.dueDate && (
                        <small>Due: {displayDate(row.dueDate)}</small>
                      )}
                    </td>
                    <td>{money(row.first)}</td>
                    <td>{money(row.second)}</td>
                    <td>{money(row.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!sheet.rows.length && <p>No entries for this period.</p>}
            <footer>
              {sheet.totals.map((total) => (
                <div
                  key={total.label}
                  className={total.total ? 'statement-print-total' : undefined}
                >
                  <span>{total.label}</span>
                  <strong>{money(total.value)}</strong>
                </div>
              ))}
              <p>
                {sheet.rows.length === 1
                  ? '1 entry'
                  : `${sheet.rows.length} entries`}
              </p>
            </footer>
          </article>
        </>
      )}
    </Modal>
  );
}
