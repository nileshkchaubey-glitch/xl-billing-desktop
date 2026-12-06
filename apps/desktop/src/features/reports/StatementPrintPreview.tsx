import { useState } from 'react';
import type {
  BillingApi,
  FinancialReport,
  ReportFilter,
  ReportRow,
} from '../../../../../packages/contracts';
import { useCoordinatedPrint } from '../../services/update-activity';
import { ErrorBanner, Modal } from '../../components/ui';
import { money } from '../../lib/money';
import {
  PdfExportActions,
  pdfFileName,
} from '../../components/PdfExportActions';

export interface StatementPrintData {
  partyName: string;
  filter: ReportFilter;
  summary: FinancialReport;
  rows: ReportRow[];
}

export function StatementPrintPreview({
  api,
  data,
  onClose,
}: {
  api: BillingApi;
  data: StatementPrintData | null;
  onClose: () => void;
}) {
  const [printError, setPrintError] = useState<string | null>(null);
  const print = useCoordinatedPrint(setPrintError);
  const [pdfBusy, setPdfBusy] = useState(false);
  return (
    <Modal
      open={data !== null}
      onOpenChange={(open) => {
        if (!open && !pdfBusy) onClose();
      }}
      title="Party statement preview"
      description="Review the complete statement before printing or saving as PDF."
      wide
    >
      {data && (
        <>
          <ErrorBanner message={printError} />
          <div className="statement-print-controls">
            <button
              type="button"
              className="button primary"
              disabled={pdfBusy}
              onClick={print}
            >
              Print statement
            </button>
            <PdfExportActions
              api={api}
              kind="STATEMENT"
              fileName={pdfFileName(
                'STATEMENT',
                data.filter.asOfDate + '-' + data.filter.partyId,
              )}
              disabled={pdfBusy}
              onBusyChange={setPdfBusy}
            />
            <button
              type="button"
              className="button"
              disabled={pdfBusy}
              onClick={onClose}
            >
              Close
            </button>
          </div>
          <article
            className="statement-print-sheet"
            aria-label="Complete Party statement"
          >
            <header>
              <strong>XL Billing</strong>
              <h2>Party statement</h2>
              <p>
                <b>Party:</b> {data.partyName}
              </p>
              <p>
                <b>Period:</b> {data.filter.fromDate ?? 'All dates'} to{' '}
                {data.filter.toDate ?? data.filter.asOfDate}
              </p>
              <p>
                <b>As of:</b> {data.filter.asOfDate}
              </p>
            </header>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type / reference</th>
                  <th>Debit</th>
                  <th>Credit</th>
                  <th>Balance</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={`${row.kind}-${row.id}`}>
                    <td>{row.date}</td>
                    <td>
                      <strong>{row.kind.replaceAll('_', ' ')}</strong>
                      <small>{row.reference}</small>
                      {row.dueDate && <small>Due: {row.dueDate}</small>}
                    </td>
                    <td>{money(row.debitPaise)}</td>
                    <td>{money(row.creditPaise)}</td>
                    <td>{money(row.balancePaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.rows.length && <p>No entries for this period.</p>}
            <footer>
              <div>
                <span>Opening</span>
                <strong>{money(data.summary.openingBalancePaise)}</strong>
              </div>
              <div>
                <span>Debit</span>
                <strong>{money(data.summary.debitPaise)}</strong>
              </div>
              <div>
                <span>Credit</span>
                <strong>{money(data.summary.creditPaise)}</strong>
              </div>
              <div className="statement-print-total">
                <span>Closing balance</span>
                <strong>{money(data.summary.closingBalancePaise)}</strong>
              </div>
              <p>{data.rows.length} transactions · Read-only statement</p>
            </footer>
          </article>
        </>
      )}
    </Modal>
  );
}
