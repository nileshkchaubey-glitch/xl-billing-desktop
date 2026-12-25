import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePageMemory } from '../../components/pageMemory';
import { ListTable } from '../../components/register/ListTable';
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
import { registerRowKeys } from '../../components/register/rowKeyboard';
import { errorMessage } from '../../lib/money';
import {
  ReportDates,
  ReportPages,
  ReportResults,
  REPORT_PAGE_SIZE,
  without,
  type FilterProblems,
} from './ReportParts';

/** One column of a stock or purchase report table. */
export interface ReportColumn<T> {
  key: string;
  label: string;
  numeric?: boolean;
  /** A name or other long text: in a narrow column it ends with "…". */
  long?: boolean;
  cell: (row: T) => ReactNode;
  /** Plain text for CSV. */
  csv: (row: T) => string;
  /** Exact order of two rows; columns without it cannot be sorted. */
  compare?: (left: T, right: T) => number;
  /** Rows without a value here; they stay last in both directions. */
  blank?: (row: T) => boolean;
}

/** Total row: text and CSV per column key; missing keys stay empty. */
export interface ReportTotal {
  label: string;
  cells: Record<string, { content: ReactNode; csv: string }>;
}

/** One line of the sum below a table, for example what changes the total. */
export interface ReportSumLine {
  key: string;
  label: string;
  content: ReactNode;
  csv: string;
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
  csvExtra,
  rows,
  rowKey,
  total,
  memory,
  memoryKey,
  empty,
  loading = null,
  changed = false,
  firstSort = null,
  pages,
  sum,
}: {
  /** Used in labels and the CSV file name, for example "Stock Summary". */
  name: string;
  caption: string;
  columns: ReportColumn<T>[];
  /** One more column at the end of the CSV, not on the screen or on paper. */
  csvExtra?: { label: string; csv: (row: T) => string };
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
  /** Order until a heading is pressed; without it the order of `rows`. */
  firstSort?: RegisterSort<string> | null;
  /**
   * Shows 50 rows at a time, for a table that can have thousands. `of` names
   * the shown list (its filters): another list starts at its first page.
   * Export and Print still have every row.
   */
  pages?: { noun: string; of: string };
  /** A short sum below the table, for example what changes the total. */
  sum?: { label: string; column: string; lines: ReportSumLine[] };
}) {
  const [sort, setSort] = usePageMemory<RegisterSort<string> | null>(
    memory,
    `${memoryKey}.sort`,
    firstSort,
  );
  const [printError, setPrintError] = useState<string | null>(null);
  const { printing, startPrint } = useRegisterPrint(setPrintError);
  const table = useRef<HTMLTableElement>(null);
  const sortColumn = sort
    ? columns.find((column) => column.key === sort.field)
    : undefined;
  const descending = sort?.descending ?? false;
  const shown = useMemo(() => {
    const compare = sortColumn?.compare;
    if (!rows || !compare) return rows ?? [];
    const blank = (row: T) => Number(sortColumn.blank?.(row) ?? false);
    // Equal rows keep the order of `rows`.
    return [...rows].sort(
      (a, b) => blank(a) - blank(b) || (descending ? -1 : 1) * compare(a, b),
    );
  }, [rows, sortColumn, descending]);
  // The page belongs to one list in one order; in another one it is the first.
  const pageOf = `${pages?.of} ${sort?.field} ${sort?.descending}`;
  const [place, setPlace] = usePageMemory(memory, `${memoryKey}.page`, {
    of: pageOf,
    offset: 0,
  });
  const offset =
    pages && place.of === pageOf && place.offset < shown.length
      ? place.offset
      : 0;
  const visible =
    pages && !printing ? shown.slice(offset, offset + REPORT_PAGE_SIZE) : shown;
  const last = (text: string) => (csvExtra ? [text] : []);
  const csvRows = () => [
    [...columns.map((column) => column.label), ...last(csvExtra?.label ?? '')],
    ...shown.map((row) => [
      ...columns.map((column) => column.csv(row)),
      ...last(csvExtra?.csv(row) ?? ''),
    ]),
    ...(total
      ? [
          [
            ...columns.map((column, index) =>
              index === 0 ? total.label : (total.cells[column.key]?.csv ?? ''),
            ),
            ...last(''),
          ],
        ]
      : []),
    ...(sum?.lines ?? []).map((line) => [
      ...columns.map((column, index) =>
        index === 0 ? line.label : column.key === sum!.column ? line.csv : '',
      ),
      ...last(''),
    ]),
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
          {pages && shown.length > REPORT_PAGE_SIZE && (
            <ReportPages
              offset={offset}
              total={shown.length}
              noun={pages.noun}
              disabled={changed}
              onOffset={(next) => setPlace({ of: pageOf, offset: next })}
            />
          )}
          {sum && sum.lines.length > 0 && (
            <dl className="report-sum" aria-label={sum.label}>
              {sum.lines.map((line) => (
                <div key={line.key}>
                  <dt>{line.label}</dt>
                  <dd>{line.content}</dd>
                </div>
              ))}
            </dl>
          )}
        </>
      }
    >
      {shown.length > 0 && (
        <ListTable
          key={name}
          name={name}
          ref={table}
          className="report-table bill-table"
          onKeyDown={registerRowKeys(table)}
        >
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
            {visible.map((row) => (
              <tr key={rowKey(row)}>
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={
                      column.numeric
                        ? 'text-right sales-money'
                        : column.long
                          ? 'report-name'
                          : 'report-short'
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
        </ListTable>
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
  work:
    | 'sale'
    | 'party'
    | 'payment-in'
    | 'stock'
    | 'purchase'
    | 'payment-out'
    | 'profit'
    | 'tips';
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

/**
 * From and To of a stock or purchase report: kept while the app is open, and
 * checked by Run report. Empty dates mean all dates; `first` are the dates to
 * start with.
 */
export function useReportDates(
  memory: string | undefined,
  prefix: string,
  first = { fromDate: '', toDate: '' },
) {
  const [from, setFrom] = usePageMemory(
    memory,
    `${prefix}.from`,
    first.fromDate,
  );
  const [to, setTo] = usePageMemory(memory, `${prefix}.to`, first.toDate);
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
