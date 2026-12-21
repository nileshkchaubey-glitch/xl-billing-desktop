import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  BillingApi,
  ItemStockList,
  ItemStockRow,
  StockCorrection,
} from '../../../../../packages/contracts';
import { ErrorBanner, Modal } from '../../components/ui';
import { PageHeader } from '../../components/PageHeader';
import { StatusBadge } from '../../components/StatusBadge';
import {
  RegisterSearch,
  filterRegisterRows,
} from '../../components/RegisterSearch';
import { errorMessage } from '../../lib/money';
import { ReasonFields } from './ReasonFields';
import { StockCorrectionList } from './StockCorrectionList';
import {
  MAX_COUNT_LINES,
  type ReasonEntry,
  checkCount,
  checkReason,
  collectCount,
  countable,
  qtyText,
  signedMoney,
  signedQty,
} from './stockCountModel';

const CORRECTION_PAGE = 20;

// Keep the focused row above the sticky Save bar (WCAG 2.2, 2.4.11), the
// same way the Opening stock page does for its own footer.
function revealAboveFooter(target: Element) {
  const row = target.closest('tr');
  const footer = document.querySelector('.stock-count-actions');
  if (!row) return;
  const box = row.getBoundingClientRect();
  if (!box.height) return;
  const top = 8;
  const bottom =
    Math.min(
      window.innerHeight,
      footer?.getBoundingClientRect().top ?? window.innerHeight,
    ) - 8;
  if (box.top < top) window.scrollBy(0, box.top - top);
  else if (box.bottom > bottom)
    window.scrollBy(0, Math.min(box.top - top, box.bottom - bottom));
}

const emptyReason: ReasonEntry = { reason: '', note: '' };

export function StockCount({
  api,
  onBack,
  onOpenOpeningStock,
  onBusy,
}: {
  api: BillingApi;
  /** Esc / Back: return to Items. Asks first when something is typed. */
  onBack: () => void;
  onOpenOpeningStock: () => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [stock, setStock] = useState<ItemStockList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<ReasonEntry>(emptyReason);
  const [invalid, setInvalid] = useState<'reason' | 'note' | null>(null);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<StockCorrection | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [corrections, setCorrections] = useState<{
    rows: StockCorrection[];
    totalRows: number;
    loading: boolean;
    error: string | null;
  }>({ rows: [], totalRows: 0, loading: false, error: null });
  const searchRef = useRef<HTMLInputElement>(null);
  const reasonRef = useRef<HTMLSelectElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const cells = useRef(new Map<string, HTMLInputElement>());
  // One request key per payload: a retry of the same count reuses it, so a
  // lost reply can never post the count twice. Any change gets a new key.
  const request = useRef({ key: '', identity: '' });
  const focusedOnLoad = useRef(false);

  useEffect(() => {
    onBusy?.(saving);
    return () => onBusy?.(false);
  }, [saving, onBusy]);

  const loadCorrections = useCallback(
    async (offset: number) => {
      setCorrections((current) => ({ ...current, loading: true }));
      try {
        const page = await api.listStockCorrections({
          offset,
          limit: CORRECTION_PAGE,
        });
        setCorrections((current) => ({
          rows: offset ? [...current.rows, ...page.rows] : page.rows,
          totalRows: page.totalRows,
          loading: false,
          error: null,
        }));
      } catch (cause) {
        setCorrections((current) => ({
          ...current,
          loading: false,
          error: errorMessage(cause),
        }));
      }
    },
    [api],
  );

  const load = useCallback(async () => {
    const list = await api.itemStock();
    setStock(list);
    return list;
  }, [api]);

  useEffect(() => {
    load()
      .then((list) => {
        if (list.startDate) void loadCorrections(0);
      })
      .catch((cause) => setLoadError(errorMessage(cause)));
  }, [load, loadCorrections]);

  const rows = useMemo(() => stock?.rows.filter(countable) ?? [], [stock]);
  const visibleRows = useMemo(
    () => filterRegisterRows(rows, query, (row) => [row.itemName, row.unit]),
    [rows, query],
  );
  const sheet = useMemo(() => collectCount(rows, counted), [rows, counted]);
  const started = stock?.startDate ?? null;
  const dirty =
    Object.values(counted).some((text) => text.trim() !== '') ||
    reason.reason !== '' ||
    reason.note.trim() !== '';

  useEffect(() => {
    if (!stock || focusedOnLoad.current || !stock.startDate) return;
    focusedOnLoad.current = true;
    const first = stock.rows.find(countable);
    if (first) cells.current.get(first.itemId)?.focus();
  }, [stock]);

  function focusCell(itemId: string) {
    const input = cells.current.get(itemId);
    input?.focus();
    input?.select();
  }

  function update(itemId: string, text: string) {
    setSaved(null);
    setCounted((current) => ({ ...current, [itemId]: text }));
  }

  async function save() {
    if (saving || !stock || !started) return;
    setError(null);
    setSaved(null);
    setInvalid(null);
    const { lines, errors } = collectCount(rows, counted);
    if (errors.length) {
      const first = errors[0];
      setError(
        `${first.row.itemName}: ${first.message}` +
          (errors.length > 1 ? ` (${errors.length} lines to check)` : ''),
      );
      if (!visibleRows.includes(first.row)) setQuery('');
      window.setTimeout(() => focusCell(first.row.itemId));
      return;
    }
    if (!lines.length) {
      setError(
        'Type the counted qty for at least one item. Items left blank stay as they are.',
      );
      return;
    }
    if (lines.length > MAX_COUNT_LINES) {
      setError(
        `Save at most ${MAX_COUNT_LINES} items in one count. Save part now and the rest in another count.`,
      );
      return;
    }
    const reasonError = checkReason(reason);
    if (reasonError) {
      const field = reason.reason ? 'note' : 'reason';
      setInvalid(field);
      setError(reasonError);
      (field === 'note' ? noteRef : reasonRef).current?.focus();
      return;
    }
    const payload = {
      reason: reason.reason as Exclude<ReasonEntry['reason'], ''>,
      note: reason.note.trim(),
      lines,
    };
    const identity = JSON.stringify(payload);
    if (request.current.identity !== identity)
      request.current = { key: crypto.randomUUID(), identity };
    setSaving(true);
    try {
      const result = await api.saveStockCount({
        idempotencyKey: request.current.key,
        ...payload,
      });
      request.current = { key: '', identity: '' };
      setSaved(result);
      const savedIds = new Set(result.lines.map((line) => line.itemId));
      setCounted((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([id]) => !savedIds.has(id)),
        ),
      );
      setReason(emptyReason);
      void loadCorrections(0);
      try {
        await load();
      } catch (cause) {
        setError(
          `Stock count saved. List refresh failed: ${errorMessage(cause)}`,
        );
      }
    } catch (cause) {
      // Rust's message as-is; the same key is reused if the user retries.
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  function requestBack() {
    if (saving) return;
    if (dirty) setLeaving(true);
    else onBack();
  }

  // F8 / Ctrl+S save; Esc goes back (asks first when something is typed).
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      const control =
        event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        event.key.toLowerCase() === 's';
      const f8 =
        event.key === 'F8' && !event.ctrlKey && !event.altKey && !event.metaKey;
      if (control) event.preventDefault();
      if (
        document.querySelector(
          '[role=dialog]:not([aria-modal="false"]), [role=alertdialog]',
        )
      )
        return;
      const target = event.target;
      const outside =
        target instanceof Element &&
        target !== document.body &&
        !target.closest('.stock-count-page');
      if (control || f8) {
        if (outside || event.repeat) return;
        event.preventDefault();
        void save();
      } else if (event.key === 'Escape') {
        if (outside || event.repeat) return;
        event.preventDefault();
        requestBack();
      }
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  });

  function onCellKey(
    event: ReactKeyboardEvent<HTMLInputElement>,
    row: ItemStockRow,
  ) {
    if (
      event.key !== 'Enter' ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.nativeEvent.isComposing
    )
      return;
    event.preventDefault();
    const next = visibleRows[visibleRows.indexOf(row) + 1];
    if (next) focusCell(next.itemId);
    else reasonRef.current?.focus();
  }

  const savedChanged =
    saved?.lines.filter((line) => line.costStatus !== 'NONE').length ?? 0;

  const header = (
    <PageHeader
      eyebrow="Items & Stock"
      title="Stock Count"
      description="Type what you counted. Items left blank stay as they are."
      actions={
        <>
          <span className="stock-chip">Correction</span>
          <button
            type="button"
            className="button"
            aria-keyshortcuts="Escape"
            disabled={saving}
            onClick={requestBack}
          >
            Back to Items
          </button>
        </>
      }
    />
  );

  return (
    <div className="opening-stock-page stock-count-page" aria-busy={saving}>
      {header}
      <ErrorBanner message={loadError} />
      {!stock && !loadError && (
        <p className="muted" role="status">
          Loading items…
        </p>
      )}
      {stock && !started && (
        <section className="card opening-stock-start" role="status">
          <p>
            <strong>Stock has not started yet.</strong> Save opening stock
            first; then you can count and correct stock here.
          </p>
          <button
            type="button"
            className="button primary opening-stock-save"
            onClick={onOpenOpeningStock}
          >
            Open Opening stock
          </button>
        </section>
      )}
      {stock && started && (
        <>
          <section className="card opening-stock-start stock-count-help">
            <p>
              Value moves at each item&apos;s current average cost. Saved counts
              cannot be edited; fix a mistake with another correction. Old bills
              keep their profit.
            </p>
          </section>
          <div className="register-toolbar opening-stock-toolbar">
            <RegisterSearch
              inputRef={searchRef}
              label="Search items"
              placeholder="Search item name or unit"
              clearLabel="Clear item search"
              value={query}
              onChange={setQuery}
            />
          </div>
          <div
            className="register-scroll opening-stock-grid"
            role="region"
            aria-label="Stock count items"
            tabIndex={-1}
            onFocus={(event) => revealAboveFooter(event.target)}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col" className="numeric">
                    In app
                  </th>
                  <th scope="col" className="numeric">
                    Counted
                  </th>
                  <th scope="col" className="numeric">
                    Difference
                  </th>
                  <th scope="col" className="numeric">
                    Value change (preview)
                  </th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => {
                  const text = counted[row.itemId] ?? '';
                  const check = checkCount(row, text);
                  const hintId = `count-hint-${row.itemId}`;
                  const change =
                    check.kind === 'OK' ? check.preview.qtyChange : null;
                  return (
                    <tr key={row.itemId}>
                      <th scope="row">{row.itemName}</th>
                      <td className="numeric">
                        {row.qty} {row.unit}
                      </td>
                      <td className="numeric">
                        <input
                          ref={(node) => {
                            if (node) cells.current.set(row.itemId, node);
                            else cells.current.delete(row.itemId);
                          }}
                          aria-label={`Counted ${row.itemName}`}
                          aria-invalid={check.kind === 'ERROR'}
                          aria-describedby={hintId}
                          inputMode="decimal"
                          autoComplete="off"
                          placeholder="Not counted"
                          value={text}
                          disabled={saving}
                          onChange={(event) =>
                            update(row.itemId, event.target.value)
                          }
                          onKeyDown={(event) => onCellKey(event, row)}
                        />
                      </td>
                      <td className="numeric">
                        {change === null
                          ? '—'
                          : `${signedQty(change)} ${row.unit}`}
                      </td>
                      <td className="numeric">
                        {check.kind === 'OK' && change !== 0n
                          ? signedMoney(check.preview.valueChange)
                          : '—'}
                      </td>
                      <td id={hintId}>
                        {check.kind === 'ERROR' && (
                          <span className="opening-stock-error">
                            {check.message}
                          </span>
                        )}
                        {check.kind === 'EMPTY' && (
                          <span className="muted">Not counted</span>
                        )}
                        {check.kind === 'OK' && change === 0n && (
                          <StatusBadge tone="neutral">No change</StatusBadge>
                        )}
                        {check.kind === 'OK' &&
                          change !== null &&
                          change > 0n &&
                          check.preview.costMissing && (
                            <StatusBadge tone="warning">
                              Cost missing
                            </StatusBadge>
                          )}
                        {check.kind === 'OK' &&
                          change !== null &&
                          change !== 0n &&
                          !(change > 0n && check.preview.costMissing) && (
                            <StatusBadge tone="info">
                              Will be {qtyText(check.preview.afterQty)}
                            </StatusBadge>
                          )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!visibleRows.length && (
              <p className="muted opening-stock-empty">
                {rows.length
                  ? 'No items match this search.'
                  : 'No items with stock yet. Add them on Opening stock first.'}
              </p>
            )}
          </div>
          <section className="card stock-count-reason">
            <ReasonFields
              id="stock-count"
              value={reason}
              disabled={saving}
              invalid={invalid}
              reasonRef={reasonRef}
              noteRef={noteRef}
              onChange={(next) => {
                setSaved(null);
                setInvalid(null);
                setReason(next);
              }}
            />
            <small className="muted">
              One reason for the whole count. It is saved with every changed
              item.
            </small>
          </section>
          {saved && (
            <p className="scope-callout opening-stock-saved" role="status">
              ✓ Stock count saved: {saved.number ?? 'Stock count'} ·{' '}
              {savedChanged} item{savedChanged === 1 ? '' : 's'} changed · value
              change {signedMoney(BigInt(saved.valueChangePaise))}
            </p>
          )}
          <ErrorBanner message={error} />
          <div className="opening-stock-actions stock-count-actions">
            <p className="opening-stock-totals" aria-live="polite">
              <span>
                <strong>{sheet.changed}</strong> item
                {sheet.changed === 1 ? '' : 's'} changed
              </span>
              <span>{sheet.lines.length} counted</span>
              <span>
                Value change (preview){' '}
                <strong>{signedMoney(sheet.valueChange)}</strong>
              </span>
              {sheet.costMissing > 0 && (
                <span>{sheet.costMissing} cost missing</span>
              )}
              {sheet.errors.length > 0 && (
                <span className="opening-stock-error">
                  {sheet.errors.length} to check
                </span>
              )}
            </p>
            <span className="muted opening-stock-keys">
              Enter next item · F8 / Ctrl+S save · Esc back
            </span>
            <button
              ref={saveRef}
              type="button"
              className="button primary opening-stock-save"
              aria-keyshortcuts="F8 Control+S"
              disabled={saving}
              onClick={() => void save()}
            >
              {saving ? 'Saving…' : 'Save stock count (F8)'}
            </button>
          </div>
          <StockCorrectionList
            rows={corrections.rows}
            totalRows={corrections.totalRows}
            error={corrections.error}
            loading={corrections.loading}
            onMore={() => void loadCorrections(corrections.rows.length)}
          />
        </>
      )}
      <Modal
        open={leaving}
        onOpenChange={setLeaving}
        title="Leave without saving?"
        description="The stock count you typed is not saved yet."
      >
        <div className="dialog-actions">
          <button
            type="button"
            className="button"
            autoFocus
            onClick={() => setLeaving(false)}
          >
            Keep editing
          </button>
          <button
            type="button"
            className="button danger-button"
            onClick={() => {
              setLeaving(false);
              onBack();
            }}
          >
            Leave without saving
          </button>
        </div>
      </Modal>
    </div>
  );
}
