import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAutocompletePopup } from './useAutocompletePopup';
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
}: {
  label: string;
  value: string;
  options: Choice[];
  onChange: (id: string) => void;
  onChosen?: () => void;
  onAdd?: () => void;
  inputRef?: (element: HTMLInputElement | null) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const selected = options.find((option) => option.id === value);
  const [query, setQuery] = useState(selected?.name ?? '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  const visible = options
    .filter((option) =>
      (option.searchText ?? option.name)
        .toLocaleLowerCase()
        .includes(query.toLocaleLowerCase()),
    )
    .slice(0, 30);
  const { popup, style } = useAutocompletePopup(container, open, query);
  useLayoutEffect(() => {
    if (!open) return;
    const option = popup.current?.querySelector('[aria-selected="true"]');
    if (option instanceof HTMLElement) {
      const top = option.offsetTop;
      const list = popup.current!;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (top + option.offsetHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = top + option.offsetHeight - list.clientHeight;
    }
  }, [active, open, query, popup, style.maxHeight]);
  useEffect(() => {
    if (selected || !focused.current) setQuery(selected?.name ?? '');
  }, [selected]);
  function choose(option: Choice) {
    onChange(option.id);
    setQuery(option.name);
    setOpen(false);
    onChosen?.();
  }
  return (
    <div
      className="autocomplete"
      ref={container}
      onBlur={(event) => {
        if (
          !container.current?.contains(event.relatedTarget as Node) &&
          !popup.current?.contains(event.relatedTarget as Node)
        ) {
          focused.current = false;
          setOpen(false);
          setQuery(selected?.name ?? '');
        }
      }}
    >
      <input
        ref={inputRef}
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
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
          setQuery('');
          setActive(0);
          setOpen(true);
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          if (value) onChange('');
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
            setActive((current) =>
              Math.min(
                Math.max(current + (event.key === 'ArrowDown' ? 1 : -1), 0),
                Math.max(visible.length - 1, 0),
              ),
            );
          } else if (event.key === 'Enter') {
            event.preventDefault();
            if (open && visible[active]) choose(visible[active]);
            else if (!query && onAdd) onAdd();
            else onChosen?.();
          } else if (event.key === 'Escape') {
            setOpen(false);
            setQuery(selected?.name ?? '');
          } else if (event.key === 'Tab') {
            if (!event.shiftKey && open && visible[active] && query) {
              event.preventDefault();
              choose(visible[active]);
            } else {
              setOpen(false);
              setQuery(selected?.name ?? '');
            }
          }
        }}
      />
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
                onMouseDown={(event) => event.preventDefault()}
                onClick={onAdd}
              >
                + Add new {label.startsWith('Party') ? 'Party' : 'Item'}
              </button>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
