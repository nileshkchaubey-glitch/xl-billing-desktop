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
import {
  ReportDates,
  ReportResults,
  without,
  type FilterProblems,
} from './ReportParts';

/** One column of a stock or purchase report table. */
export interface ReportColumn<T> {
  key: string;
  label: string;
  numeric?: boolean;
  /** A name or other long text: it may use two lines. */
  long?: boolean;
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
 * Table of a stock or purchase report (#102) in the one report layout:
 * sortable headings, a pinned Total row, Export CSV and Print of every shown
 * row. Rows and totals come from Rust; this only lays them out.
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
  loading = null,
  changed = false,
}: {
  /** Used in labels and the CSV file name, for example "Stock Summary". */
  name: string;
  caption: string;
  columns: ReportColumn<T>[];
  /** Null until the first rows arrive. */
  rows: T[] | null;
  rowKey: (row: T) => string;
  total: ReportTotal | null;
  memory?: string;
  memoryKey: string;
  empty: string;
  /** Text while loading. */
  loading?: string | null;
  /** The filters differ from the shown rows, so Export and Print are locked. */
  changed?: boolean;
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
    rows && sort && sortColumn?.compare
      ? rows
          .map((row, index) => ({ row, index }))
          .sort(
            (a, b) =>
              (sort.descending ? -1 : 1) * sortColumn.compare!(a.row, b.row) ||
              a.index - b.index,
          )
          .map(({ row }) => row)
      : (rows ?? []);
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
    <ReportResults
      title={name}
      status={loading}
      rowsLabel={`${name} rows`}
      actions={
        rows && (
          <RegisterExport
            name={name}
            rows={csvRows}
            onPrint={startPrint}
            disabled={!rows.length || changed}
          />
        )
      }
      below={
        <>
          {printError && (
            <p className="report-note report-problem no-print" role="alert">
              {printError}
            </p>
          )}
          {rows && !rows.length && <p className="report-empty">{empty}</p>}
        </>
      }
    >
      {shown.length > 0 && (
        <table className="report-table bill-table">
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
                      column.numeric
                        ? 'text-right sales-money'
                        : column.long
                          ? 'report-name'
                          : undefined
                    }
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {total && (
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
      )}
    </ReportResults>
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
 * From and To of a stock or purchase report: kept while the app is open, and
 * checked by Run report. Empty dates mean all dates.
 */
export function useReportDates(memory: string | undefined, prefix: string) {
  const [from, setFrom] = usePageMemory(memory, `${prefix}.from`, '');
  const [to, setTo] = usePageMemory(memory, `${prefix}.to`, '');
  const [problems, setProblems] = useState<FilterProblems>({});
  return {
    range: { fromDate: from || null, toDate: to || null },
    problems,
    setProblems,
    /** True when nothing is wrong; mistakes show under their fields. */
    check(found: FilterProblems = {}) {
      if (from && to && from > to)
        found.dates = 'From date must be on or before To date.';
      setProblems(found);
      return !Object.values(found).some(Boolean);
    },
    field: (
      <ReportDates
        from={from}
        to={to}
        problem={problems.dates}
        onChange={(range) => {
          setFrom(range.fromDate);
          setTo(range.toDate);
          setProblems(without('dates'));
        }}
      />
    ),
  };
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
  const [loading, setLoading] = useState(filter !== null);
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
