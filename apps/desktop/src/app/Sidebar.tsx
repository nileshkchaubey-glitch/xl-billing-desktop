import {
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  InvoiceSummary,
  Item,
  Party,
} from '../../../../packages/contracts';
import { Icon, type IconName } from '../components/Icon';
import { usePageMemory } from '../components/pageMemory';
import {
  OPEN_GROUP_LABELS,
  type OpenPage,
  type OpenResult,
  searchAnything,
} from './openAnything';

export type SidebarEntry<View extends string> = OpenPage<View> & {
  icon: IconName;
  shortcut?: string;
  /** Name of a small "+" button that opens this page's new-entry form. */
  quickNew?: string;
};
/** Work-type colours from brand.css (`--work-<tone>`). */
export type SidebarTone =
  | 'sale'
  | 'purchase'
  | 'payment-out'
  | 'payment-in'
  | 'stock'
  | 'reports'
  | 'old';
export type SidebarGroup<View extends string> =
  /** Plain page links, shown in list order without a header. */
  | { id?: undefined; label?: undefined; entries: SidebarEntry<View>[] }
  /**
   * A collapsible group: a header button with a colour dot opens or closes
   * it. Only one group is open at a time (#184); the group of the page on
   * screen opens by itself.
   */
  | {
      id: string;
      label: string;
      tone: SidebarTone;
      entries: SidebarEntry<View>[];
    };

const RESULTS_ID = 'open-anything-results';
const optionId = (id: string) => `open-anything-${id}`;
/** A little longer than the group movement in option3.css. */
const MOVEMENT_MS = 200;
/** The time Windows gives for the second press of a double-click. */
const DOUBLE_CLICK_MS = 500;

export function Sidebar<View extends string>({
  hidden,
  groups,
  page,
  isActive,
  businessName,
  pendingCount,
  pendingView,
  disabled,
  searchRef,
  parties,
  items,
  invoices,
  onPage,
  onQuickNew,
  onParty,
  onItem,
  onInvoice,
}: {
  hidden: boolean;
  groups: SidebarGroup<View>[];
  /** The page on screen. */
  page: View;
  isActive: (view: View) => boolean;
  businessName: string;
  pendingCount: number;
  pendingView: View;
  disabled: boolean;
  searchRef: RefObject<HTMLInputElement | null>;
  parties: readonly Party[];
  items: readonly Item[];
  invoices: readonly InvoiceSummary[];
  onPage: (view: View) => void;
  onQuickNew: (view: View) => void;
  onParty: (party: Party) => void;
  onItem: (item: Item) => void;
  onInvoice: (invoice: InvoiceSummary) => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const navRef = useRef<HTMLElement>(null);
  const pages = useMemo(
    () => groups.flatMap((group) => group.entries),
    [groups],
  );
  const results = useMemo(
    () => searchAnything(query, { pages, parties, items, invoices }),
    [query, pages, parties, items, invoices],
  );
  const open = query.trim() !== '';
  const activeResult = open ? results[active] : undefined;
  const activeGroup = groups.find(
    (group) => group.id && group.entries.some((entry) => isActive(entry.view)),
  )?.id;
  // Only one group is open at a time. It is remembered while the app is open
  // (never on disk), so Focus Mode and pages without a group keep it.
  const [openGroup, setOpenGroup] = usePageMemory<string | null>(
    'sidebar',
    'open-group',
    null,
  );
  // Counts Ctrl+K choices of the page that is already on screen: they open
  // its group too.
  const [choices, setChoices] = useState(0);
  useLayoutEffect(() => {
    if (activeGroup) setOpenGroup(activeGroup);
  }, [activeGroup, page, choices, setOpenGroup]);

  // A group that closes while one of its pages has the focus gives the focus
  // to its header, so the next key still works from the same place.
  useLayoutEffect(() => {
    const closed = document.activeElement?.closest(
      '.sidebar-group-entries[hidden]',
    );
    if (closed && navRef.current?.contains(closed))
      closed.parentElement
        ?.querySelector<HTMLButtonElement>('.sidebar-group-toggle')
        ?.focus();
  }, [openGroup]);

  const movement = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(movement.current), []);

  // The groups below a closing group move up, so the second press of a
  // double-click on a header could land on another page. That press, at the
  // same place and right after the first, does nothing.
  const headerPress = useRef<{ x: number; y: number; time: number }>(null);
  function skipSecondPress(event: MouseEvent) {
    const first = headerPress.current;
    if (
      first &&
      event.timeStamp - first.time < DOUBLE_CLICK_MS &&
      Math.abs(event.clientX - first.x) <= 2 &&
      Math.abs(event.clientY - first.y) <= 2
    )
      event.stopPropagation();
    else headerPress.current = null;
  }

  function toggleGroup(id: string, event: MouseEvent<HTMLButtonElement>) {
    const header = event.currentTarget;
    // Enter and Space also come here as a click, but without a place.
    if (event.clientX || event.clientY)
      headerPress.current = {
        x: event.clientX,
        y: event.clientY,
        time: event.timeStamp,
      };
    // The groups move only after a press on a header, never when the sidebar
    // itself appears.
    const nav = navRef.current;
    if (nav) {
      nav.dataset.moving = 'true';
      window.clearTimeout(movement.current);
      movement.current = window.setTimeout(() => {
        delete nav.dataset.moving;
        // In a low window the opened pages may be below the edge.
        header.parentElement?.scrollIntoView?.({ block: 'nearest' });
      }, MOVEMENT_MS);
    }
    setOpenGroup((current) => (current === id ? null : id));
  }

  function choose(result: OpenResult<View>) {
    setQuery('');
    setActive(0);
    if (result.kind === 'page') {
      if (isActive(result.view)) setChoices((count) => count + 1);
      onPage(result.view);
    }
    if (result.kind === 'party') onParty(result.party);
    else if (result.kind === 'item') onItem(result.item);
    else if (result.kind === 'invoice') onInvoice(result.invoice);
  }

  function moveActive(step: number) {
    if (!results.length) return;
    const next = (active + step + results.length) % results.length;
    setActive(next);
    document
      .getElementById(optionId(results[next].id))
      ?.scrollIntoView?.({ block: 'nearest' });
  }

  function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && query) {
      event.preventDefault();
      setQuery('');
      setActive(0);
    } else if (event.key === 'Enter' && activeResult) {
      event.preventDefault();
      choose(activeResult);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (open) moveActive(event.key === 'ArrowDown' ? 1 : -1);
      else if (event.key === 'ArrowDown') focusNavButton(0);
    }
  }

  function navButtons() {
    // Entries of a closed group are hidden and skipped.
    return Array.from(
      navRef.current?.querySelectorAll<HTMLButtonElement>(
        'button:not(:disabled)',
      ) ?? [],
    ).filter((button) => !button.closest('.sidebar-group-entries[hidden]'));
  }

  function focusNavButton(index: number) {
    navButtons()[index]?.focus();
  }

  function onNavKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const buttons = navButtons();
    const current = buttons.indexOf(event.target as HTMLButtonElement);
    if (current < 0) return;
    event.preventDefault();
    if (event.key === 'ArrowUp' && current === 0) {
      searchRef.current?.focus();
      return;
    }
    const step = event.key === 'ArrowDown' ? 1 : -1;
    buttons[(current + step + buttons.length) % buttons.length].focus();
  }

  function renderEntry(entry: SidebarEntry<View>) {
    const current = isActive(entry.view);
    const link = (
      <button
        type="button"
        key={entry.view}
        className={`nav-button${current ? ' active' : ''}`}
        aria-current={current ? 'page' : undefined}
        onClick={() => onPage(entry.view)}
        disabled={disabled}
      >
        <span className="nav-icon" aria-hidden="true">
          <Icon name={entry.icon} />
        </span>
        <span className="nav-label">{entry.label}</span>
        {entry.view === pendingView && (
          <span className="sidebar-count" aria-hidden="true">
            {pendingCount}
          </span>
        )}
        {entry.shortcut && <kbd>{entry.shortcut}</kbd>}
      </button>
    );
    if (!entry.quickNew) return link;
    return (
      <div className="nav-row" key={entry.view}>
        {link}
        <button
          type="button"
          className="nav-quick-new"
          aria-label={entry.quickNew}
          title={entry.quickNew}
          onClick={() => onQuickNew(entry.view)}
          disabled={disabled}
        >
          <Icon name="plus" />
        </button>
      </div>
    );
  }

  const resultGroups = (
    Object.keys(OPEN_GROUP_LABELS) as (keyof typeof OPEN_GROUP_LABELS)[]
  )
    .map((kind) => ({
      kind,
      rows: results.filter((result) => result.kind === kind),
    }))
    .filter((group) => group.rows.length);

  return (
    <div
      id="workspace-navigation"
      className="workspace-navigation"
      hidden={hidden}
    >
      <div className="brand">
        <div className="brand-mark">XL</div>
        <div>
          <strong>XL Billing</strong>
          <small>Wholesale Billing (Offline)</small>
        </div>
      </div>
      <div className="business-switch">
        <div>
          <strong title={businessName}>{businessName}</strong>
        </div>
      </div>
      <div className="sidebar-search">
        <Icon name="search" />
        <input
          ref={searchRef}
          role="combobox"
          aria-label="Open anything"
          aria-keyshortcuts="Control+K"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={RESULTS_ID}
          aria-activedescendant={
            activeResult ? optionId(activeResult.id) : undefined
          }
          placeholder="Open anything (Ctrl+K)"
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onSearchKeyDown}
        />
      </div>
      {open && (
        <>
          <div
            id={RESULTS_ID}
            className="open-anything-results"
            role="listbox"
            aria-label="Search results"
          >
            {resultGroups.map((group) => (
              <div
                key={group.kind}
                role="group"
                aria-label={OPEN_GROUP_LABELS[group.kind]}
                className="sidebar-group"
              >
                <div className="sidebar-group-label" aria-hidden="true">
                  {OPEN_GROUP_LABELS[group.kind]}
                </div>
                {group.rows.map((result) => {
                  const selected = result === activeResult;
                  return (
                    <div
                      key={result.id}
                      id={optionId(result.id)}
                      role="option"
                      aria-selected={selected}
                      aria-disabled={disabled || undefined}
                      className={`open-anything-option${selected ? ' active' : ''}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseMove={() => {
                        const index = results.indexOf(result);
                        if (index !== active) setActive(index);
                      }}
                      onClick={() => {
                        if (!disabled) choose(result);
                      }}
                    >
                      <span className="open-anything-label">
                        {result.label}
                      </span>
                      <small>{result.detail}</small>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          {!results.length && (
            <p className="sidebar-empty" role="status">
              No matches
            </p>
          )}
        </>
      )}
      <nav
        ref={navRef}
        aria-label="Main navigation"
        hidden={open}
        onClickCapture={skipSecondPress}
        onKeyDown={onNavKeyDown}
      >
        {groups.map((group, index) => {
          if (!group.id)
            return (
              <div className="sidebar-group" key={`pages-${index}`}>
                {group.entries.map(renderEntry)}
              </div>
            );
          const expanded = openGroup === group.id;
          const headerId = `sidebar-group-${group.id}`;
          return (
            <div
              className="sidebar-group sidebar-collapsible"
              data-tone={group.tone}
              key={group.id}
            >
              <button
                type="button"
                id={headerId}
                className="sidebar-group-toggle"
                // "Sale group", so it never clashes with the "Sale" page.
                aria-label={`${group.label} group`}
                aria-expanded={expanded}
                aria-controls={`${headerId}-entries`}
                // The page on screen is in this closed group.
                aria-current={
                  !expanded && group.id === activeGroup ? 'true' : undefined
                }
                onClick={(event) => toggleGroup(group.id, event)}
              >
                <span className="sidebar-group-dot" aria-hidden="true" />
                {/* The name comes from aria-label; the visible text is hidden
                    from it so scripts that match a button by its text never
                    mistake the Sale header for the Sale page. */}
                <span className="sidebar-group-name" aria-hidden="true">
                  {group.label}
                </span>
                <span className="sidebar-group-chevron" aria-hidden="true">
                  <Icon name="chevron-down" />
                </span>
              </button>
              <div
                id={`${headerId}-entries`}
                role="group"
                aria-labelledby={headerId}
                className="sidebar-group-entries"
                hidden={!expanded}
              >
                {group.entries.map(renderEntry)}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="sidebar-status">
        <span className="status-dot" />
        <div>
          <strong>Offline ready</strong>
          <small>SQLite on this device</small>
        </div>
      </div>
    </div>
  );
}
