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
import {
  displayDate,
  errorMessage,
  money,
  parseDisplayDate,
  todayInIndia,
} from '../../lib/money';
import { useCsvDownload } from '../../services/update-activity';
import {
  MAX_OPENING_LINES,
  type CsvPreview,
  type OpeningEntry,
  canEnterOpening,
  checkEntry,
  collectOpeningLines,
  openingStockTemplate,
  prefillRate,
  previewOpeningCsv,
} from './openingStockModel';

type Cell = 'qty' | 'rate';

// Keep the focused row above the sticky Save bar (WCAG 2.2, 2.4.11).
// Same idea as `revealRow` on New Sale, for this page's own footer.
function revealAboveFooter(target: Element) {
  const row = target.closest('tr');
  const footer = document.querySelector('.opening-stock-actions');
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

function qtyLabel(row: ItemStockRow) {
  return `Qty ${row.itemName}`;
}
function rateLabel(row: ItemStockRow) {
  return `Cost rate ${row.itemName}`;
}

export function OpeningStock({
  api,
  onBack,
  onBusy,
}: {
  api: BillingApi;
  /** Esc / Back: return to Items. Asks first when something is typed. */
  onBack: () => void;
  onBusy?: (busy: boolean) => void;
}) {
  const downloadCsv = useCsvDownload();
  const [stock, setStock] = useState<ItemStockList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [entries, setEntries] = useState<Record<string, OpeningEntry>>({});
  const [startText, setStartText] = useState(() => displayDate(todayInIndia()));
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<StockCorrection | null>(null);
  const [csv, setCsv] = useState<CsvPreview | null>(null);
  const [leaving, setLeaving] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const startRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const cells = useRef(new Map<string, HTMLInputElement>());
  // One request key per payload: a retry of the same lines reuses it, so a
  // lost reply can never post opening stock twice.
  const request = useRef({ key: '', identity: '' });
  const focusedOnLoad = useRef(false);

  useEffect(() => {
    onBusy?.(saving);
    return () => onBusy?.(false);
  }, [saving, onBusy]);

  const load = useCallback(async () => {
    const list = await api.itemStock();
    setStock(list);
    setEntries((current) => {
      const next: Record<string, OpeningEntry> = {};
      for (const row of list.rows)
        if (canEnterOpening(row))
          next[row.itemId] = current[row.itemId] ?? {
            qty: '',
            rate: prefillRate(row),
          };
      return next;
    });
    return list;
  }, [api]);

  useEffect(() => {
    load().catch((cause) => setLoadError(errorMessage(cause)));
  }, [load]);

  const activeRows = useMemo(
    () => stock?.rows.filter((row) => row.active) ?? [],
    [stock],
  );
  const visibleRows = useMemo(
    () =>
      filterRegisterRows(activeRows, query, (row) => [row.itemName, row.unit]),
    [activeRows, query],
  );
  const editableVisible = visibleRows.filter(canEnterOpening);
  const summary = useMemo(
    () => collectOpeningLines(activeRows, entries),
    [activeRows, entries],
  );
  const started = stock?.startDate ?? null;
  const dirty =
    stock?.rows.some((row) => {
      const entry = entries[row.itemId];
      return (
        canEnterOpening(row) &&
        !!entry &&
        (entry.qty.trim() !== '' || entry.rate !== prefillRate(row))
      );
    }) ?? false;

  // First focus: the start date before stock starts, else the first Qty.
  useEffect(() => {
    if (!stock || focusedOnLoad.current) return;
    focusedOnLoad.current = true;
    if (!stock.startDate) startRef.current?.focus();
    else {
      const first = stock.rows.find(
        (row) => row.active && canEnterOpening(row),
      );
      if (first) cells.current.get(`qty:${first.itemId}`)?.focus();
    }
  }, [stock]);

  function focusCell(itemId: string, cell: Cell) {
    const input = cells.current.get(`${cell}:${itemId}`);
    input?.focus();
    input?.select();
  }

  function update(itemId: string, change: Partial<OpeningEntry>) {
    setSaved(null);
    setMessage(null);
    setEntries((current) => ({
      ...current,
      [itemId]: { ...(current[itemId] ?? { qty: '', rate: '' }), ...change },
    }));
  }

  function startDateValue(): string {
    if (started) return started;
    const iso = parseDisplayDate(startText.trim());
    if (iso > todayInIndia())
      throw new Error('Stock start date cannot be after today');
    return iso;
  }

  async function save() {
    if (saving || !stock) return;
    setError(null);
    setMessage(null);
    setSaved(null);
    let startDate: string;
    try {
      startDate = startDateValue();
    } catch (cause) {
      setError(errorMessage(cause));
      startRef.current?.focus();
      return;
    }
    const { lines, errors } = collectOpeningLines(activeRows, entries);
    if (errors.length) {
      const first = errors[0];
      setError(
        `${first.row.itemName}: ${first.message}` +
          (errors.length > 1 ? ` (${errors.length} lines to check)` : ''),
      );
      if (!visibleRows.includes(first.row)) setQuery('');
      window.setTimeout(() => focusCell(first.row.itemId, first.field));
      return;
    }
    if (!lines.length) {
      setError('Enter Qty for at least one item.');
      return;
    }
    if (lines.length > MAX_OPENING_LINES) {
      setError(
        `Save at most ${MAX_OPENING_LINES} items at a time. Save part now and the rest after.`,
      );
      return;
    }
    const identity = JSON.stringify({ startDate, lines });
    if (request.current.identity !== identity)
      request.current = { key: crypto.randomUUID(), identity };
    setSaving(true);
    try {
      const result = await api.saveOpeningStock({
        idempotencyKey: request.current.key,
        startDate,
        lines,
      });
      request.current = { key: '', identity: '' };
      setSaved(result);
      const savedIds = new Set(result.lines.map((line) => line.itemId));
      setEntries((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([id]) => !savedIds.has(id)),
        ),
      );
      try {
        await load();
      } catch (cause) {
        setError(
          `Opening stock saved. List refresh failed: ${errorMessage(cause)}`,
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
        !target.closest('.opening-stock-page');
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
    cell: Cell,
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
    if (cell === 'qty') {
      focusCell(row.itemId, 'rate');
      return;
    }
    const index = editableVisible.indexOf(row);
    const next = editableVisible[index + 1];
    if (next) focusCell(next.itemId, 'qty');
    else saveRef.current?.focus();
  }

  async function chooseCsv(file: File | null) {
    setError(null);
    setMessage(null);
    if (!file || !stock) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Choose a CSV file. In Excel, use Save As → CSV UTF-8.');
      return;
    }
    if (file.size > 2_000_000) {
      setError('File is too large. Choose a CSV under 2 MB.');
      return;
    }
    try {
      const preview = previewOpeningCsv(await file.text(), stock.rows);
      if (!preview.lines.length)
        throw new Error('No rows with a Qty found in the CSV.');
      setCsv(preview);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  function applyCsvLines() {
    if (!csv || csv.lines.some((line) => line.errors.length)) return;
    setEntries((current) => {
      const next = { ...current };
      for (const line of csv.lines)
        if (line.itemId) next[line.itemId] = { qty: line.qty, rate: line.rate };
      return next;
    });
    setQuery('');
    setSaved(null);
    setMessage(
      `${csv.lines.length} line${csv.lines.length === 1 ? '' : 's'} added from the CSV. Nothing is saved yet: check the grid and press Save (F8).`,
    );
    setCsv(null);
  }

  async function downloadTemplate() {
    if (!stock) return;
    try {
      await downloadCsv(
        openingStockTemplate(stock.rows, entries),
        `XL-Billing-opening-stock-${todayInIndia()}.csv`,
      );
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  const csvErrors = csv?.lines.filter((line) => line.errors.length) ?? [];
  const savedValue =
    saved?.lines.reduce((sum, line) => sum + BigInt(line.valuePaise), 0n) ?? 0n;
  const savedMissing =
    saved?.lines.filter((line) => line.costStatus === 'MISSING').length ?? 0;

  return (
    <div className="opening-stock-page" aria-busy={saving}>
      <PageHeader
        eyebrow="Items & Stock"
        title="Opening stock"
        description="Count your shop once, then stock moves with every sale."
        actions={
          <>
            <span className="stock-chip">Stock</span>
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
      <ErrorBanner message={loadError} />
      {stock && (
        <>
          <section className="card opening-stock-start">
            {started ? (
              <p role="status">
                <strong>Stock started on {displayDate(started)}.</strong> New
                items below are added on this date. Items that already have
                stock use Adjust Stock.
              </p>
            ) : (
              <div className="field opening-stock-date">
                <label htmlFor="opening-stock-date">
                  <span>Stock start date</span>
                </label>
                <input
                  id="opening-stock-date"
                  ref={startRef}
                  aria-describedby="opening-stock-date-hint"
                  inputMode="numeric"
                  placeholder="DD/MM/YYYY"
                  value={startText}
                  disabled={saving}
                  onChange={(event) => setStartText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    const first = editableVisible[0];
                    if (first) focusCell(first.itemId, 'qty');
                  }}
                />
                <small id="opening-stock-date-hint" className="muted">
                  Count your shop just before this date. Sales before it do not
                  reduce stock. It cannot be after today and cannot change
                  later.
                </small>
              </div>
            )}
            <div className="opening-stock-csv">
              <button
                type="button"
                className="button"
                disabled={saving}
                onClick={() => void downloadTemplate()}
              >
                ↓ CSV template
              </button>
              <label className="button csv-file-picker">
                <span>↑ Import CSV</span>
                <input
                  type="file"
                  aria-label="Import opening stock CSV for preview"
                  accept=".csv,text/csv"
                  disabled={saving}
                  onChange={(event) => {
                    void chooseCsv(event.target.files?.[0] ?? null);
                    event.currentTarget.value = '';
                  }}
                />
              </label>
            </div>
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
          {message && (
            <p className="scope-callout" role="status">
              {message}
            </p>
          )}
          <div
            className="register-scroll opening-stock-grid"
            role="region"
            aria-label="Opening stock items"
            tabIndex={-1}
            onFocus={(event) => revealAboveFooter(event.target)}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">Unit</th>
                  <th scope="col" className="numeric">
                    Qty
                  </th>
                  <th scope="col" className="numeric">
                    Cost rate ₹ / unit
                  </th>
                  <th scope="col" className="numeric">
                    Value (preview)
                  </th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => {
                  if (!canEnterOpening(row))
                    return (
                      <tr key={row.itemId} className="opening-stock-done">
                        <th scope="row">{row.itemName}</th>
                        <td>{row.unit}</td>
                        <td className="numeric">{row.qty}</td>
                        <td className="numeric">—</td>
                        <td className="numeric">—</td>
                        <td>
                          <StatusBadge tone="info">Already started</StatusBadge>{' '}
                          <small className="muted">use Adjust Stock</small>
                        </td>
                      </tr>
                    );
                  const entry = entries[row.itemId] ?? { qty: '', rate: '' };
                  const check = checkEntry(row, entry);
                  const hintId = `opening-hint-${row.itemId}`;
                  return (
                    <tr key={row.itemId}>
                      <th scope="row">{row.itemName}</th>
                      <td>{row.unit}</td>
                      <td className="numeric">
                        <input
                          ref={(node) => {
                            if (node)
                              cells.current.set(`qty:${row.itemId}`, node);
                            else cells.current.delete(`qty:${row.itemId}`);
                          }}
                          aria-label={qtyLabel(row)}
                          aria-invalid={
                            check.kind === 'ERROR' && check.field === 'qty'
                          }
                          aria-describedby={hintId}
                          inputMode="decimal"
                          autoComplete="off"
                          value={entry.qty}
                          disabled={saving}
                          onChange={(event) =>
                            update(row.itemId, { qty: event.target.value })
                          }
                          onKeyDown={(event) => onCellKey(event, row, 'qty')}
                        />
                      </td>
                      <td className="numeric">
                        <input
                          ref={(node) => {
                            if (node)
                              cells.current.set(`rate:${row.itemId}`, node);
                            else cells.current.delete(`rate:${row.itemId}`);
                          }}
                          aria-label={rateLabel(row)}
                          aria-invalid={
                            check.kind === 'ERROR' && check.field === 'rate'
                          }
                          aria-describedby={hintId}
                          inputMode="decimal"
                          autoComplete="off"
                          placeholder="Optional"
                          value={entry.rate}
                          disabled={saving}
                          onChange={(event) =>
                            update(row.itemId, { rate: event.target.value })
                          }
                          onKeyDown={(event) => onCellKey(event, row, 'rate')}
                        />
                      </td>
                      <td className="numeric">
                        {check.kind === 'OK' && check.valuePaise !== null
                          ? money(check.valuePaise)
                          : '—'}
                      </td>
                      <td id={hintId}>
                        {check.kind === 'ERROR' && (
                          <span className="opening-stock-error">
                            {check.message}
                          </span>
                        )}
                        {check.kind === 'OK' && check.valuePaise === null && (
                          <StatusBadge tone="warning">Cost missing</StatusBadge>
                        )}
                        {check.kind === 'OK' && check.valuePaise !== null && (
                          <StatusBadge tone="success">Ready</StatusBadge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!visibleRows.length && (
              <p className="muted opening-stock-empty">
                {activeRows.length
                  ? 'No items match this search.'
                  : 'No active items yet. Add items first.'}
              </p>
            )}
          </div>
          {saved && (
            <p className="scope-callout opening-stock-saved" role="status">
              ✓ Opening stock saved: {saved.lines.length} item
              {saved.lines.length === 1 ? '' : 's'} · value {money(savedValue)}
              {savedMissing ? ` · ${savedMissing} cost missing` : ''} · stock
              start {displayDate(saved.businessDate)}
            </p>
          )}
          <ErrorBanner message={error} />
          <div className="opening-stock-actions">
            <p className="opening-stock-totals" aria-live="polite">
              <span>
                <strong>{summary.lines.length}</strong> item
                {summary.lines.length === 1 ? '' : 's'} to save
              </span>
              <span>
                Value (preview) <strong>{money(summary.valuePaise)}</strong>
              </span>
              {summary.costMissing > 0 && (
                <span>{summary.costMissing} cost missing</span>
              )}
              {summary.errors.length > 0 && (
                <span className="opening-stock-error">
                  {summary.errors.length} to check
                </span>
              )}
            </p>
            <span className="muted opening-stock-keys">
              Enter next cell · F8 / Ctrl+S save · Esc back
            </span>
            <button
              ref={saveRef}
              type="button"
              className="button primary opening-stock-save"
              aria-keyshortcuts="F8 Control+S"
              disabled={saving}
              onClick={() => void save()}
            >
              {saving ? 'Saving…' : 'Save opening stock (F8)'}
            </button>
          </div>
        </>
      )}
      {!stock && !loadError && (
        <p className="muted" role="status">
          Loading items…
        </p>
      )}
      <Modal
        open={csv !== null}
        wide
        onOpenChange={(open) => {
          if (!open) setCsv(null);
        }}
        title="Check the CSV before using it"
        description="Nothing is saved here. Use the lines to fill the grid, then press Save."
      >
        {csv && (
          <>
            <p role="status">
              {csv.lines.length - csvErrors.length} ready · {csvErrors.length}{' '}
              with errors
              {csv.skipped ? ` · ${csv.skipped} without Qty left out` : ''}
            </p>
            <div
              className="register-scroll opening-stock-preview"
              role="region"
              aria-label="Opening stock CSV preview"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">Line</th>
                    <th scope="col">Item</th>
                    <th scope="col" className="numeric">
                      Qty
                    </th>
                    <th scope="col" className="numeric">
                      Cost rate ₹
                    </th>
                    <th scope="col" className="numeric">
                      Value (preview)
                    </th>
                    <th scope="col">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {csv.lines.map((line) => (
                    <tr key={line.fileLine}>
                      <td>{line.fileLine}</td>
                      <td>
                        {line.itemName}
                        {line.unit ? ` (${line.unit})` : ''}
                      </td>
                      <td className="numeric">{line.qty}</td>
                      <td className="numeric">{line.rate || '—'}</td>
                      <td className="numeric">
                        {line.valuePaise === null
                          ? '—'
                          : money(line.valuePaise)}
                      </td>
                      <td>
                        {line.errors.length ? (
                          <span className="opening-stock-error">
                            {line.errors.join('; ')}
                          </span>
                        ) : line.valuePaise === null ? (
                          <StatusBadge tone="warning">Cost missing</StatusBadge>
                        ) : (
                          <StatusBadge tone="success">OK</StatusBadge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {csvErrors.length > 0 && (
              <p className="opening-stock-error">
                Fix the {csvErrors.length} line
                {csvErrors.length === 1 ? '' : 's'} with errors in the file and
                choose it again.
              </p>
            )}
            <div className="dialog-actions">
              <button
                type="button"
                className="button"
                onClick={() => setCsv(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button primary opening-stock-save"
                disabled={csvErrors.length > 0}
                onClick={applyCsvLines}
              >
                Use {csv.lines.length} line{csv.lines.length === 1 ? '' : 's'}
              </button>
            </div>
          </>
        )}
      </Modal>
      <Modal
        open={leaving}
        onOpenChange={setLeaving}
        title="Leave without saving?"
        description="The opening stock you typed is not saved yet."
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
