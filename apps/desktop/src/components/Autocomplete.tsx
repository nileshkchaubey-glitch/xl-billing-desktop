import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useAutocompletePopup } from './useAutocompletePopup';
import { Icon } from './Icon';
import { useFieldControl } from './ui';
export interface Choice {
  id: string;
  name: string;
  detail?: string;
  searchText?: string;
}
export function Autocomplete({
  label,
  value,
  options,
  onChange,
  onChosen,
  onAdd,
  inputRef,
  placeholder,
  disabled,
  searchIds,
  recordType: recordTypeName,
  openOnFocus = true,
  problemId,
}: {
  label: string;
  value: string;
  options: Choice[];
  onChange: (id: string) => void;
  onChosen?: () => void;
  onAdd?: (initialName: string) => void;
  inputRef?: (element: HTMLInputElement | null) => void;
  placeholder?: string;
  disabled?: boolean;
  searchIds?: (query: string) => readonly string[];
  /** Name in "+ Add new …"; defaults to Party or Item from the label. */
  recordType?: string;
  /** False: the list opens on typing, click, Down or Enter, not on focus. */
  openOnFocus?: boolean;
  /** Outside a Field: the id of the red text about this value. */
  problemId?: string;
}) {
  const id = useId();
  // Inside a Field the input gets its hint, error and new style.
  const field = useFieldControl();
  const selected = options.find((option) => option.id === value);
  const selectedId = selected?.id;
  const selectedName = selected?.name;
  const [query, setQuery] = useState(selected?.name ?? '');
  // False while the box only shows the chosen name: that text is no search.
  const [typed, setTyped] = useState(false);
  const [open, setOpen] = useState(false);
  // The option marked by the user; null until an arrow key is used.
  const [marked, setMarked] = useState<number | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  const createQuery = useRef<string | null>(null);
  const recordType =
    recordTypeName ?? (label.startsWith('Party') ? 'Party' : 'Item');
  const optionsById = useMemo(
    () => new Map(options.map((option) => [option.id, option])),
    [options],
  );
  const search = typed ? query : '';
  const visible = searchIds
    ? searchIds(search)
        .flatMap((id) => {
          const option = optionsById.get(id);
          return option ? [option] : [];
        })
        .slice(0, 30)
    : options
        .filter((option) =>
          (option.searchText ?? option.name)
            .toLocaleLowerCase()
            .includes(search.toLocaleLowerCase()),
        )
        .slice(0, 30);
  // The box shows its chosen name and the user did not type or mark anything:
  // Enter keeps that name.
  const untouched = !!selected && !typed && marked === null;
  const active =
    marked ??
    (untouched ? visible.findIndex((option) => option.id === value) : 0);
  const { popup, style } = useAutocompletePopup(container, open, search);
  useLayoutEffect(() => {
    if (!open) return;
    const option = popup.current?.querySelector('[aria-selected="true"]');
    if (option instanceof HTMLElement) {
      const list = popup.current!;
      const optionBox = option.getBoundingClientRect();
      const listBox = list.getBoundingClientRect();
      const top = listBox.top + list.clientTop;
      const bottom = listBox.bottom - list.clientTop;
      // Retain fractional pixels at display scaling boundaries. Integer
      // offsetHeight/clientHeight can leave the active option partly clipped.
      if (optionBox.top < top) list.scrollTop += optionBox.top - top - 1;
      else if (optionBox.bottom > bottom)
        list.scrollTop += optionBox.bottom - bottom + 1;
    }
  }, [active, open, search, popup, style.maxHeight]);
  useEffect(() => {
    if (selectedName !== undefined || !focused.current) {
      setQuery(selectedName ?? '');
      setTyped(false);
    }
    if (selectedId) createQuery.current = null;
  }, [selectedId, selectedName]);
  useLayoutEffect(() => {
    // The chosen name is selected, so the first letter typed replaces it.
    if (!typed && focused.current)
      container.current?.querySelector('input')?.select();
  }, [typed, query, open]);
  function create() {
    if (!onAdd || disabled) return;
    createQuery.current = typed || !selected ? query : null;
    setOpen(false);
    onAdd(search.trim());
  }
  function showChosen() {
    setQuery(selected?.name ?? '');
    setTyped(false);
    setMarked(null);
  }
  function showAll() {
    showChosen();
    setOpen(true);
  }
  function choose(option: Choice) {
    onChange(option.id);
    setQuery(option.name);
    setTyped(false);
    setMarked(null);
    setOpen(false);
    onChosen?.();
  }
  return (
    <div
      className="autocomplete"
      data-escape-layer={open ? '' : undefined}
      ref={container}
      onBlur={(event) => {
        if (
          !container.current?.contains(event.relatedTarget as Node) &&
          !popup.current?.contains(event.relatedTarget as Node)
        ) {
          focused.current = false;
          setOpen(false);
          if (createQuery.current === null) showChosen();
        }
      }}
    >
      <input
        ref={inputRef}
        {...field}
        className={field ? 'form-input' : undefined}
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-keyshortcuts={onAdd ? 'Alt+N' : undefined}
        aria-invalid={problemId ? true : field?.['aria-invalid']}
        aria-describedby={
          [problemId, field?.['aria-describedby'], onAdd && `${id}-create-hint`]
            .filter(Boolean)
            .join(' ') || undefined
        }
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={
          open && visible[active] ? `${id}-${active}` : undefined
        }
        autoComplete="off"
        disabled={disabled}
        placeholder={placeholder}
        value={query}
        onFocus={(event) => {
          focused.current = true;
          event.target.select();
          if (createQuery.current === null) {
            if (openOnFocus) showAll();
            else showChosen();
            return;
          }
          setQuery(createQuery.current);
          setTyped(true);
          createQuery.current = null;
          setMarked(null);
          setOpen(true);
        }}
        onClick={(event) => {
          // A click must not leave the cursor inside the chosen name.
          if (!typed) event.currentTarget.select();
          if (!openOnFocus && !open) showAll();
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setTyped(true);
          if (value) onChange('');
          setMarked(null);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (
            onAdd &&
            event.altKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            event.key.toLowerCase() === 'n'
          ) {
            event.preventDefault();
            create();
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!open && (!openOnFocus || selected)) return showAll();
            setOpen(true);
            setMarked(
              Math.min(
                Math.max(active + (event.key === 'ArrowDown' ? 1 : -1), 0),
                Math.max(visible.length - 1, 0),
              ),
            );
          } else if (event.key === 'Enter') {
            event.preventDefault();
            if (untouched) {
              // No onChange: a rate or amount typed for this name must stay.
              setOpen(false);
              onChosen?.();
            } else if (open && visible[active]) choose(visible[active]);
            else if (!openOnFocus && !open && !value) showAll();
            else if (onAdd && (!query || (open && !visible.length))) create();
            else onChosen?.();
          } else if (event.key === 'Escape') {
            if (open) {
              event.preventDefault();
              event.stopPropagation();
            }
            setOpen(false);
            showChosen();
          } else if (event.key === 'Tab') {
            if (!event.shiftKey && open && visible[active] && search) {
              event.preventDefault();
              choose(visible[active]);
            } else {
              setOpen(false);
              showChosen();
            }
          }
        }}
      />
      <Icon name="search" className="autocomplete-icon" />
      {onAdd && (
        <span id={`${id}-create-hint`} className="sr-only">
          Alt+N creates a new {recordType} using the current search name.
        </span>
      )}
      {open &&
        createPortal(
          <div ref={popup} style={style} className="autocomplete-options">
            <div
              id={`${id}-list`}
              role="listbox"
              aria-label={`${label} choices`}
            >
              {visible.map((option, index) => (
                <button
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={active === index}
                  id={`${id}-${index}`}
                  key={option.id}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(option)}
                >
                  <span>{option.name}</span>
                  {option.detail && <small>{option.detail}</small>}
                </button>
              ))}
            </div>
            {visible.length === 0 && (
              <p className="muted empty-option">No matching records</p>
            )}
            {onAdd && (
              <button
                type="button"
                className="add-option"
                aria-label={`+ Add new ${recordType}`}
                title={`Create from current search (Alt+N)`}
                onPointerDown={(event) => event.preventDefault()}
                onMouseDown={(event) => event.preventDefault()}
                onClick={create}
              >
                + Add new {recordType} <kbd aria-hidden="true">Alt+N</kbd>
              </button>
            )}
          </div>,
          // Keep choices inside a containing modal's focus/pointer boundary.
          container.current?.closest('[role="dialog"]') ?? document.body,
        )}
    </div>
  );
}
