import type { RefObject } from 'react';
import { Icon } from './Icon';

export function filterRegisterRows<T>(
  rows: T[],
  query: string,
  fields: (row: T) => string[],
): T[] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return rows;
  const terms = normalized.split(/\s+/);
  return rows.filter((row) => {
    const searchable = fields(row).join(' ').toLocaleLowerCase();
    return terms.every((term) => searchable.includes(term));
  });
}

export function RegisterSearch({
  inputRef,
  label,
  placeholder,
  clearLabel,
  value,
  onChange,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  label: string;
  placeholder: string;
  clearLabel: string;
  value: string;
  onChange: (query: string) => void;
}) {
  function clearSearch() {
    onChange('');
    inputRef.current?.focus();
  }
  return (
    <>
      <div className="search-control">
        <Icon name="search" />
        <input
          ref={inputRef}
          className="search-input"
          aria-label={label}
          placeholder={placeholder}
          autoFocus
          autoComplete="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === 'Escape' &&
              value &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              clearSearch();
            }
          }}
        />
      </div>
      {value && (
        <button
          type="button"
          className="button"
          aria-label={clearLabel}
          onClick={clearSearch}
        >
          Clear
        </button>
      )}
    </>
  );
}
