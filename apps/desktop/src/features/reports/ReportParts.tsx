import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import type { Item, Party } from '../../../../../packages/contracts';
import { Autocomplete, type Choice } from '../../components/Autocomplete';
import { Button, Input, Select } from '../../components/FormControls';
import { ListPages } from '../../components/register/ListParts';
import { Field } from '../../components/ui';
import { displayDate, todayInIndia } from '../../lib/money';
import {
  dateRange,
  matchingReportItems,
  matchingReportParties,
  reportDatePresets,
} from './reportFilters';

// One layout for every report (#137): coloured heading (ReportHeading), one
// filter row, summary cards, one table. Styles: `.report-page` in
// screen-reports.css; the table uses the list style in screen-sales.css.

export function ReportPage({
  label,
  children,
}: {
  label?: string;
  children: ReactNode;
}) {
  return (
    <section className="report-page bill-list" aria-label={label}>
      {children}
    </section>
  );
}

/** Mistakes in the filters, by field. */
export type FilterProblems = Partial<
  Record<'party' | 'item' | 'dates' | 'asOf', string>
>;

/** Takes the mistake away once its field is changed. */
export function without(field: keyof FilterProblems) {
  return (problems: FilterProblems) =>
    problems[field] ? { ...problems, [field]: undefined } : problems;
}

/** One filter row. Nothing is loaded until Run report. */
export function ReportFilters({
  onRun,
  loading,
  disabled = false,
  problems,
  children,
}: {
  onRun: () => void;
  loading: boolean;
  disabled?: boolean;
  problems?: FilterProblems;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const checked = useRef(false);
  // After Run report, focus goes to the first field with a mistake.
  useEffect(() => {
    if (!checked.current) return;
    checked.current = false;
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [problems]);
  return (
    <form
      ref={form}
      className="report-filter-row"
      onSubmit={(event) => {
        event.preventDefault();
        checked.current = true;
        onRun();
      }}
    >
      {children}
      <div className="report-run-cell">
        <Button
          type="submit"
          kind="main"
          disabled={disabled}
          busyText={loading ? 'Loading report…' : undefined}
        >
          Run report
        </Button>
      </div>
    </form>
  );
}

const ALL = 'ALL';

/**
 * Search box for one Party or Item. Typing never changes the choice by itself:
 * the old one stays until another one, or `all`, is chosen from the list.
 */
function ReportLookup({
  label,
  all,
  choices,
  search,
  placeholder,
  value,
  onChange,
  disabled,
  problem,
}: {
  label: string;
  /** First choice, for example "All parties". Without it one must be chosen. */
  all?: string;
  choices: Choice[];
  search: (query: string) => { id: string }[];
  placeholder: string;
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  problem?: string;
}) {
  const options = useMemo(
    () => (all ? [{ id: ALL, name: all }, ...choices] : choices),
    [all, choices],
  );
  const chosen = value || (all ? ALL : '');
  return (
    <Field label={label} required={!all} error={problem}>
      <Autocomplete
        label={label}
        value={chosen}
        options={options}
        searchIds={(query) => {
          const text = query.trim().toLowerCase();
          const found = search(query).map(({ id }) => id);
          // The first one is chosen by Enter: the current choice in the full
          // list, and "All …" for "all".
          if (!text) return [...new Set([chosen, ALL, ...found])];
          if (!all?.toLowerCase().startsWith(text)) return found;
          return text.length > 2 ? [ALL, ...found] : [...found, ALL];
        }}
        onChange={(id) => {
          if (id) onChange(id === ALL ? '' : id);
        }}
        placeholder={placeholder}
        disabled={disabled}
        openOnFocus={false}
      />
    </Field>
  );
}

export function ReportPartyField({
  parties,
  suppliers = false,
  onlyOne = false,
  ...field
}: {
  parties: Party[];
  /** Offers only Supplier and Both parties. */
  suppliers?: boolean;
  /** The report needs one Party, so "All parties" is not offered. */
  onlyOne?: boolean;
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  problem?: string;
}) {
  const offered = useMemo(
    () =>
      suppliers
        ? parties.filter(({ partyType }) => partyType !== 'CUSTOMER')
        : parties,
    [parties, suppliers],
  );
  const choices = useMemo(
    () =>
      offered.map(({ id, name, city, phone }) => ({
        id,
        name,
        detail: [city, phone].filter(Boolean).join(' · '),
      })),
    [offered],
  );
  return (
    <ReportLookup
      label={suppliers ? 'Supplier' : 'Party'}
      all={onlyOne ? undefined : suppliers ? 'All suppliers' : 'All parties'}
      choices={choices}
      search={(query) => matchingReportParties(offered, query, '')}
      placeholder="Name, city or phone"
      {...field}
    />
  );
}

export function ReportItemField({
  items,
  onlyOne = false,
  ...field
}: {
  items: Item[];
  /** The report needs one Item, so "All items" is not offered. */
  onlyOne?: boolean;
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  problem?: string;
}) {
  const choices = useMemo(
    () =>
      items.map(({ id, name, unit, brand, packing }) => ({
        id,
        name: `${name} · ${unit}`,
        detail: [brand, packing].filter(Boolean).join(' · '),
      })),
    [items],
  );
  return (
    <ReportLookup
      label="Item"
      all={onlyOne ? undefined : 'All items'}
      choices={choices}
      search={(query) => matchingReportItems(items, query, '')}
      placeholder="Name, brand, packing or unit"
      {...field}
    />
  );
}

const CHOOSE = 'choose';

/** Quick dates. "Choose dates" shows From date and To date next to it. */
export function ReportDates({
  from,
  to,
  onChange,
  needed = false,
  disabled,
  problem,
}: {
  from: string;
  to: string;
  onChange: (range: { fromDate: string; toDate: string }) => void;
  /** Both dates must be given, so "All dates" is not offered. */
  needed?: boolean;
  disabled?: boolean;
  problem?: string;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const today = todayInIndia();
  const presets = reportDatePresets.filter(
    ({ value }) => !needed || value !== 'all',
  );
  const fitting = presets.filter(({ value }) => {
    const range = dateRange(value, today);
    return range.fromDate === from && range.toDate === to;
  });
  // The dates decide, so a remembered or given range shows its own name. On
  // the 1st "Today" and "This month" are the same days: the picked one stays.
  const shown =
    picked === CHOOSE
      ? CHOOSE
      : ((fitting.find(({ value }) => value === picked) ?? fitting[0])?.value ??
        CHOOSE);
  function edit(range: { fromDate: string; toDate: string }) {
    setPicked(CHOOSE);
    onChange(range);
  }
  return (
    <>
      <Field label="Dates">
        <Select
          value={shown}
          disabled={disabled}
          onChange={({ target }) => {
            setPicked(target.value);
            const preset = presets.find(({ value }) => value === target.value);
            if (preset) onChange(dateRange(preset.value, today));
          }}
        >
          {presets.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
          <option value={CHOOSE}>Choose dates</option>
        </Select>
      </Field>
      {shown === CHOOSE && (
        <>
          <Field label="From date" error={problem}>
            <Input
              type="date"
              required={needed}
              disabled={disabled}
              value={from}
              onChange={({ target }) =>
                edit({ fromDate: target.value, toDate: to })
              }
            />
          </Field>
          <Field label="To date">
            <Input
              type="date"
              required={needed}
              disabled={disabled}
              value={to}
              onChange={({ target }) =>
                edit({ fromDate: from, toDate: target.value })
              }
            />
          </Field>
        </>
      )}
    </>
  );
}

export function ReportAsOf({
  value,
  onChange,
  disabled,
  problem,
}: {
  value: string;
  onChange: (date: string) => void;
  disabled?: boolean;
  problem?: string;
}) {
  return (
    <Field label="As of date" error={problem}>
      <Input
        type="date"
        required
        disabled={disabled}
        value={value}
        onChange={({ target }) => onChange(target.value)}
      />
    </Field>
  );
}

/** Dates in words for the "Showing" line. */
export function datesText(from: string | null, to: string | null) {
  if (!from && !to) return 'All dates';
  if (from && from === to) return displayDate(from);
  if (!to) return `From ${displayDate(from!)}`;
  return from
    ? `${displayDate(from)} to ${displayDate(to)}`
    : `Up to ${displayDate(to)}`;
}

/** What the numbers below were loaded for, and a note once a filter differs. */
export function ReportShowing({
  label,
  parts,
  changed,
}: {
  label: string;
  parts: string[];
  changed: boolean;
}) {
  return (
    <section className="report-showing" aria-label={label}>
      <p>
        <strong>Showing:</strong> {parts.join(' · ')}
      </p>
      {changed && (
        <p className="report-changed" role="status">
          Filters changed. Press Run report to update.
        </p>
      )}
    </section>
  );
}

export interface ReportCard {
  label: string;
  value: ReactNode;
  /** Small text under the value. */
  note?: ReactNode;
  tone?: 'credit' | 'closing';
  testId?: string;
}

export function ReportCards({
  label,
  cards,
}: {
  label: string;
  cards: ReportCard[];
}) {
  return (
    <section className="report-kpi-grid" aria-label={label}>
      {cards.map(({ label: name, value, note, tone, testId }) => (
        <div
          key={name}
          className={`report-kpi-card${tone ? ` report-kpi-card--${tone}` : ''}`}
        >
          <span>{name}</span>
          <strong data-testid={testId}>{value}</strong>
          {note && <small>{note}</small>}
        </div>
      ))}
    </section>
  );
}

/** The one table of a report: title and actions, rows, notes, page buttons. */
export function ReportResults({
  title,
  titleRef,
  status,
  actions,
  rowsLabel,
  children,
  below,
}: {
  title: string;
  /** Focus goes here when the page of rows changes. */
  titleRef?: RefObject<HTMLHeadingElement | null>;
  /** Shown while loading. */
  status?: string | null;
  actions?: ReactNode;
  /** Name of the scrolling box of rows. */
  rowsLabel: string;
  /** The table; leave out while there is nothing to show. */
  children?: ReactNode;
  below?: ReactNode;
}) {
  return (
    <section
      className="card register list-table-card report-results"
      aria-busy={Boolean(status)}
    >
      <div className="report-results-bar">
        <h3 ref={titleRef} tabIndex={-1}>
          {title}
        </h3>
        {status && <span role="status">{status}</span>}
        {actions && <div className="list-actions">{actions}</div>}
      </div>
      {children && (
        <div
          className="register-scroll report-scroll"
          role="region"
          aria-label={rowsLabel}
          tabIndex={0}
        >
          {children}
        </div>
      )}
      {below}
    </section>
  );
}

const PAGE_SIZE = 50;

/** Page buttons for rows that come 50 at a time. */
export function ReportPages({
  offset,
  total,
  noun,
  disabled,
  onOffset,
}: {
  offset: number;
  total: number;
  noun: string;
  disabled: boolean;
  onOffset: (offset: number) => void;
}) {
  if (!total) return null;
  return (
    <ListPages
      page={Math.floor(offset / PAGE_SIZE)}
      pageSize={PAGE_SIZE}
      total={total}
      noun={noun}
      keys=""
      disabled={disabled}
      onPage={(page) => onOffset(page * PAGE_SIZE)}
    />
  );
}
