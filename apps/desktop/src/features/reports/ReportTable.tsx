import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePageMemory } from '../../components/pageMemory';
import {
  RegisterExport,
  useRegisterPrint,
} from '../../components/register/RegisterExport';
import { RegisterTotalRow } from '../../components/register/RegisterTotalRow';
import {
  nextSort,
  SortHeader,
  type RegisterSort,
} from '../../components/register/SortHeader';
import { errorMessage, todayInIndia } from '../../lib/money';
import { dateRange, reportDatePresets } from './reportFilters';
import { countLabel } from './stockPurchaseReportModel';

/** One column of a stock or purchase report table. */
export interface ReportColumn<T> {
  key: string;
  label: string;
  numeric?: boolean;
  cell: (row: T) => ReactNode;
  /** Plain text for CSV. */
  csv: (row: T) => string;
  /** Exact order of two rows; columns without it cannot be sorted. */
  compare?: (left: T, right: T) => number;
}

/** Total row: text and CSV per column key; missing keys stay empty. */
export interface ReportTotal {
  label: string;
  cells: Record<string, { content: ReactNode; csv: string }>;
}

/**
 * Read-only report table with the shared register pieces (#102): sortable
 * headings, a pinned Total row, Export CSV and Print of every shown row.
 * Rows and totals come from Rust; this only lays them out.
 */
export function ReportTable<T>({
  name,
  caption,
  columns,
  rows,
  rowKey,
  total,
  memory,
  memoryKey,
  empty,
}: {
  /** Used in labels and the CSV file name, for example "Stock Summary". */
  name: string;
  caption: string;
  columns: ReportColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  total: ReportTotal | null;
  memory?: string;
  memoryKey: string;
  empty: string;
}) {
  const [sort, setSort] = usePageMemory<RegisterSort<string> | null>(
    memory,
    `${memoryKey}.sort`,
    null,
  );
  const [printError, setPrintError] = useState<string | null>(null);
  const { startPrint } = useRegisterPrint(setPrintError);
  const sortColumn = sort
    ? columns.find((column) => column.key === sort.field)
    : undefined;
  const shown =
    sort && sortColumn?.compare
      ? rows
          .map((row, index) => ({ row, index }))
          .sort(
            (a, b) =>
              (sort.descending ? -1 : 1) * sortColumn.compare!(a.row, b.row) ||
              a.index - b.index,
          )
          .map(({ row }) => row)
      : rows;
  const csvRows = () => [
    columns.map((column) => column.label),
    ...shown.map((row) => columns.map((column) => column.csv(row))),
    ...(total
      ? [
          columns.map((column, index) =>
            index === 0 ? total.label : (total.cells[column.key]?.csv ?? ''),
          ),
        ]
      : []),
  ];
  return (
    <section className="card register stock-purchase-report-table">
      <div className="register-toolbar">
        <h3>{name}</h3>
        <span className="muted" role="status">
          {countLabel(rows.length, 'row')}
        </span>
        <RegisterExport
          name={name}
          rows={csvRows}
          onPrint={startPrint}
          disabled={!rows.length}
        />
      </div>
      {printError && (
        <p className="field-error no-print" role="alert">
          {printError}
        </p>
      )}
      <div
        className="register-scroll report-scroll"
        role="region"
        aria-label={`${name} rows`}
        tabIndex={0}
      >
        <table className="report-table">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {columns.map((column) =>
                column.compare ? (
                  <SortHeader
                    key={column.key}
                    label={column.label}
                    field={column.key}
                    sort={sort ?? { field: '', descending: false }}
                    onSort={(field) =>
                      setSort(
                        nextSort(
                          sort ?? { field: '', descending: false },
                          field,
                        ),
                      )
                    }
                    numeric={column.numeric}
                  />
                ) : (
                  <th
                    key={column.key}
                    scope="col"
                    className={column.numeric ? 'text-right' : undefined}
                  >
                    {column.label}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={rowKey(row)}>
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={
                      column.numeric ? 'text-right sales-money' : undefined
                    }
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {total && rows.length > 0 && (
            <RegisterTotalRow
              label={total.label}
              cells={columns.slice(1).map((column) => ({
                key: column.key,
                numeric: column.numeric,
                content: total.cells[column.key]?.content,
              }))}
            />
          )}
        </table>
      </div>
      {!rows.length && <p className="muted report-empty">{empty}</p>}
    </section>
  );
}

/** Work-type heading of a report: colour band plus a text chip. */
export function ReportHeading({
  work,
  chip,
  title,
  note,
  children,
}: {
  work: 'sale' | 'party' | 'payment-in' | 'stock' | 'purchase' | 'payment-out';
  chip: string;
  title: string;
  note: string;
  /** A button on the right. */
  children?: ReactNode;
}) {
  return (
    <div className={`report-heading work-${work}`}>
      <span className="report-heading-chip">{chip}</span>
      <div>
        <h2>{title}</h2>
        <p>{note}</p>
      </div>
      {children}
    </div>
  );
}

/** Quick date ranges shared with the other reports (Today … All dates). */
export function DatePresetButtons({
  onPick,
}: {
  onPick: (range: { fromDate: string; toDate: string }) => void;
}) {
  return (
    <div
      className="report-date-presets"
      role="group"
      aria-label="Quick date range"
    >
      {reportDatePresets.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          className="button report-date-preset"
          onClick={() => onPick(dateRange(value, todayInIndia()))}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * Loads a report whenever its applied filter changes (null = not run yet).
 * Rows and totals come from Rust; nothing is worked out here.
 */
export function useReportResult<F, R>(
  load: (filter: F) => Promise<R>,
  filter: F | null,
) {
  const [result, setResult] = useState<R | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    let active = true;
    if (filter === null) return;
    setLoading(true);
    setError(null);
    setResult(null);
    Promise.resolve()
      .then(() => loader.current(filter))
      .then((value) => {
        if (active) setResult(value);
      })
      .catch((cause) => {
        if (active) setError(errorMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter]);
  return { result, error, loading };
}
