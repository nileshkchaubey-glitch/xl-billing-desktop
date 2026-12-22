import type { ReactNode, RefObject } from 'react';
import { Button, Input, Select } from '../FormControls';
import { Icon } from '../Icon';
import { displayDate } from '../../lib/money';
import { CUSTOM_DATES, type useRegisterDateRange } from './dateRange';
import { focusFirstRow } from './rowKeyboard';

// Parts that every bill list has in the same place (#133): title, search,
// dates and page buttons. Styles: `.bill-list` in screen-sales.css.

export function ListHeading({
  title,
  chip,
  children,
}: {
  title: string;
  /** Kind of work as text; the colour never stands alone. */
  chip: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading list-heading">
      <h1>{title}</h1>
      <span className="list-chip no-print">{chip}</span>
      {children && <div className="list-actions no-print">{children}</div>}
    </div>
  );
}

/** Down goes to the first row. Esc clears what is typed. */
export function ListSearch({
  label,
  placeholder,
  value,
  onChange,
  inputRef,
  tableRef,
  maxLength,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  tableRef: RefObject<HTMLTableElement | null>;
  maxLength?: number;
}) {
  return (
    <div className="list-search">
      <Icon name="search" />
      <Input
        ref={inputRef}
        aria-label={label}
        placeholder={placeholder}
        autoFocus
        maxLength={maxLength}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'ArrowDown' && focusFirstRow(tableRef))
            event.preventDefault();
          if (event.key === 'Escape' && value) {
            event.preventDefault();
            onChange('');
          }
        }}
      />
    </div>
  );
}

type Dates = ReturnType<typeof useRegisterDateRange>;

/** Date choice. "Choose dates" shows From and To next to it. */
export function ListDates({
  dates,
  label,
  fromLabel,
  toLabel,
}: {
  dates: Dates;
  label: string;
  fromLabel: string;
  toLabel: string;
}) {
  const problem = dates.invalid ? 'list-date-problem' : undefined;
  return (
    <>
      <Select
        aria-label={label}
        value={dates.preset}
        onChange={(event) => dates.choose(event.target.value)}
      >
        {dates.presets.map(([name]) => (
          <option key={name}>{name}</option>
        ))}
        <option value={CUSTOM_DATES}>Choose dates</option>
      </Select>
      {dates.preset === CUSTOM_DATES &&
        [
          {
            text: 'From',
            name: fromLabel,
            value: dates.from,
            set: dates.setFrom,
          },
          { text: 'To', name: toLabel, value: dates.to, set: dates.setTo },
        ].map((end) => (
          <label key={end.text} className="list-date">
            <span>{end.text}</span>
            <Input
              type="date"
              aria-label={end.name}
              value={end.value}
              aria-invalid={dates.invalid || undefined}
              aria-describedby={problem}
              onChange={(event) => end.set(event.target.value)}
            />
          </label>
        ))}
    </>
  );
}

/** How many rows match, the chosen dates, other short notes and Clear filters. */
export function ListMatches({
  text,
  dates,
  children,
  onClear,
}: {
  text: string;
  dates?: Dates;
  children?: ReactNode;
  /** Given only while a filter is on. */
  onClear?: () => void;
}) {
  return (
    <>
      <div className="list-matches">
        <span role="status">{text}</span>
        {dates && (dates.from || dates.to) && (
          <span>
            {dates.from ? displayDate(dates.from) : 'Through'}
            {dates.to
              ? `${dates.from ? ' – ' : ' '}${displayDate(dates.to)}`
              : ' onwards'}
          </span>
        )}
        {children}
        {onClear && (
          <button
            type="button"
            className="text-button no-print"
            onClick={onClear}
          >
            Clear filters
          </button>
        )}
      </div>
      {dates?.invalid && (
        <p id="list-date-problem" className="list-problem" role="alert">
          Choose a From date on or before the To date.
        </p>
      )}
    </>
  );
}

/** Keys, rows shown and page buttons under the table. */
export function ListPages({
  page,
  pageSize,
  total,
  noun,
  keys = '↑ ↓ move · Enter open · Esc back to search',
  disabled = false,
  onPage,
  children,
}: {
  page: number;
  pageSize: number;
  total: number;
  noun: string;
  keys?: string;
  /** Locks the page buttons, for example while a report has new filters. */
  disabled?: boolean;
  onPage: (page: number) => void;
  children?: ReactNode;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="list-pages no-print">
      <span>
        Showing {page * pageSize + 1}–{Math.min((page + 1) * pageSize, total)}{' '}
        of {total} {noun}
      </span>
      <span className="list-keys">{keys}</span>
      {children}
      <Button
        disabled={disabled || page === 0}
        onClick={() => onPage(page - 1)}
      >
        Previous
      </Button>
      <span role="status">
        Page {page + 1} of {pageCount}
      </span>
      <Button
        disabled={disabled || page + 1 >= pageCount}
        onClick={() => onPage(page + 1)}
      >
        Next
      </Button>
    </div>
  );
}

/** Shown when bills are saved but none fits the filters. */
export function NoMatches({
  text,
  onReset,
}: {
  text: string;
  onReset: () => void;
}) {
  return (
    <div className="list-no-matches">
      <h2>{text}</h2>
      <Button onClick={onReset}>Reset search and filters</Button>
    </div>
  );
}
