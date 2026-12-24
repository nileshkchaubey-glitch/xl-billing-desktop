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
} from '../../../../../packages/contracts';
import { Button, Input } from '../../components/FormControls';
import { ListTable } from '../../components/register/ListTable';
import { filterRegisterRows } from '../../components/RegisterSearch';
import {
  ListHeading,
  ListMatches,
  ListSearch,
} from '../../components/register/ListParts';
import { useToast } from '../../components/SaveMessages';
import { StatusBadge } from '../../components/StatusBadge';
import { ErrorBanner, Field, Modal } from '../../components/ui';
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
import {
  StockSaveBar,
  isPlainEnter,
  revealAboveSaveBar,
  useFocusAfterSave,
  useStockKeys,
} from './stockSheet';

type Cell = 'qty' | 'rate';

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
  onDirty,
}: {
  api: BillingApi;
  /** Cancel and Esc. The app asks "Discard changes?" when something is typed. */
  onBack: () => void;
  onBusy?: (busy: boolean) => void;
  /** True while something typed on the page is not saved. */
  onDirty?: (dirty: boolean) => void;
}) {
  const toast = useToast();
  const downloadCsv = useCsvDownload();
  const [stock, setStock] = useState<ItemStockList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [entries, setEntries] = useState<Record<string, OpeningEntry>>({});
  const [startText, setStartText] = useState(() => displayDate(todayInIndia()));
  // The start date before the user typed, or as it was saved.
  const [untouchedStart, setUntouchedStart] = useState(startText);
  const [dateProblem, setDateProblem] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [csv, setCsv] = useState<CsvPreview | null>(null);
  const [csvProblem, setCsvProblem] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const startRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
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
    !!stock &&
    ((!started && startText !== untouchedStart) ||
      stock.rows.some((row) => {
        const entry = entries[row.itemId];
        return (
          canEnterOpening(row) &&
          !!entry &&
          (entry.qty.trim() !== '' || entry.rate !== prefillRate(row))
        );
      }));
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);
  const { lastField, justSaved } = useFocusAfterSave(saving, () => {
    const first = editableVisible[0];
    if (first) focusCell(first.itemId, 'qty');
    else searchRef.current?.focus();
  });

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

  /** Any change takes the messages of the last save away. */
  function changed() {
    setLastSaved(null);
    setMessage(null);
    setError(null);
  }

  function update(itemId: string, change: Partial<OpeningEntry>) {
    changed();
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
    // Nothing is typed since the last save: keep its message on the screen.
    if (saving || !stock || (lastSaved && !dirty)) return;
    toast.clear();
    changed();
    setDateProblem(null);
    setCsvProblem(null);
    let startDate: string;
    try {
      startDate = startDateValue();
    } catch (cause) {
      setDateProblem(errorMessage(cause));
      setError('Check the stock start date.');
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
      const value = result.lines.reduce(
        (sum, line) => sum + BigInt(line.valuePaise),
        0n,
      );
      const missing = result.lines.filter(
        (line) => line.costStatus === 'MISSING',
      ).length;
      const record =
        `${result.lines.length} item${result.lines.length === 1 ? '' : 's'}` +
        ` · ${money(value)}${missing ? ` · ${missing} cost missing` : ''}`;
      setLastSaved(record);
      setUntouchedStart(startText);
      toast.saved(`Opening stock saved · ${record}`);
      justSaved.current = true;
      const savedIds = new Set(result.lines.map((line) => line.itemId));
      setEntries((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([id]) => !savedIds.has(id)),
        ),
      );
      try {
        await load();
        setLoadError(null);
      } catch (cause) {
        setLoadError(
          `The opening stock is saved, but the list is old. Open this page again. ${errorMessage(cause)}`,
        );
      }
    } catch (cause) {
      // Rust's message as-is; the same key is reused if the user retries.
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  function back() {
    if (!saving) onBack();
  }
  useStockKeys(() => void save(), back);

  function onCellKey(
    event: ReactKeyboardEvent<HTMLInputElement>,
    row: ItemStockRow,
    cell: Cell,
  ) {
    if (!isPlainEnter(event)) return;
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
    setCsvProblem(null);
    setMessage(null);
    if (!file || !stock) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setCsvProblem('Choose a CSV file. In Excel, use Save As → CSV UTF-8.');
      return;
    }
    if (file.size > 2_000_000) {
      setCsvProblem('File is too large. Choose a CSV under 2 MB.');
      return;
    }
    try {
      const preview = previewOpeningCsv(await file.text(), stock.rows);
      if (!preview.lines.length)
        throw new Error('No rows with a Qty found in the CSV.');
      setCsv(preview);
    } catch (cause) {
      setCsvProblem(errorMessage(cause));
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
    changed();
    setMessage(
      `${csv.lines.length} line${csv.lines.length === 1 ? '' : 's'} added from the CSV. Nothing is saved yet: check the grid and press Save.`,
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
      setCsvProblem(errorMessage(cause));
    }
  }

  const csvErrors = csv?.lines.filter((line) => line.errors.length) ?? [];

  return (
    <div
      className="stock-page"
      aria-busy={saving}
      onFocus={(event) => {
        // React also sends the focus of the CSV dialog.
        if (event.currentTarget.contains(event.target))
          lastField.current = event.target;
      }}
    >
      <ListHeading title="Opening stock" chip="Stock">
        {stock ? (
          <>
            <Button disabled={saving} onClick={() => void downloadTemplate()}>
              ↓ CSV template
            </Button>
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
          </>
        ) : (
          <Button shortcut="Esc" onClick={back}>
            Back to Items
          </Button>
        )}
      </ListHeading>
      <ErrorBanner message={loadError} />
      <ErrorBanner message={csvProblem} />
      {stock && (
        <>
          <section className="stock-panel">
            {started ? (
              <p role="status">
                <strong>Stock started on {displayDate(started)}.</strong> New
                items below are added on this date. Items that already have
                stock use Adjust Stock.
              </p>
            ) : (
              <Field
                label="Stock start date"
                required
                error={dateProblem}
                hint="Count your shop just before this date. Sales before it do not reduce stock. It cannot be after today and cannot change later."
              >
                <Input
                  ref={startRef}
                  inputMode="numeric"
                  placeholder="DD/MM/YYYY"
                  maxLength={10}
                  value={startText}
                  disabled={saving}
                  onChange={(event) => {
                    changed();
                    setDateProblem(null);
                    setStartText(event.target.value);
                  }}
                  onKeyDown={(event) => {
                    if (!isPlainEnter(event)) return;
                    event.preventDefault();
                    const first = editableVisible[0];
                    if (first) focusCell(first.itemId, 'qty');
                  }}
                />
              </Field>
            )}
          </section>
          <div className="list-tools">
            <ListSearch
              inputRef={searchRef}
              tableRef={tableRef}
              label="Search items"
              placeholder="Search item name or unit"
              value={query}
              onChange={setQuery}
            />
          </div>
          <ListMatches
            text={`${visibleRows.length} of ${activeRows.length} items`}
            onClear={query ? () => setQuery('') : undefined}
          />
          {message && (
            <p className="stock-message" role="status">
              {message}
            </p>
          )}
          <div
            className="stock-sheet"
            role="region"
            aria-label="Opening stock items"
            tabIndex={-1}
            onFocus={(event) => revealAboveSaveBar(event.target)}
          >
            <ListTable name="Opening stock" ref={tableRef}>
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
                      <tr key={row.itemId} className="stock-done">
                        <th scope="row" title={row.itemName}>
                          {row.itemName}
                        </th>
                        <td>{row.unit}</td>
                        <td className="numeric">{row.qty}</td>
                        <td className="numeric">—</td>
                        <td className="numeric">—</td>
                        <td>
                          <StatusBadge tone="off">Already started</StatusBadge>{' '}
                          <small>use Adjust Stock</small>
                        </td>
                      </tr>
                    );
                  const entry = entries[row.itemId] ?? { qty: '', rate: '' };
                  const check = checkEntry(row, entry);
                  const hintId = `opening-hint-${row.itemId}`;
                  return (
                    <tr key={row.itemId}>
                      <th scope="row" title={row.itemName}>
                        {row.itemName}
                      </th>
                      <td>{row.unit}</td>
                      <td className="numeric">
                        <Input
                          money
                          data-row-focus=""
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
                          value={entry.qty}
                          disabled={saving}
                          onChange={(event) =>
                            update(row.itemId, { qty: event.target.value })
                          }
                          onKeyDown={(event) => onCellKey(event, row, 'qty')}
                        />
                      </td>
                      <td className="numeric">
                        <Input
                          money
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
                          <span className="stock-problem">{check.message}</span>
                        )}
                        {check.kind === 'OK' && check.valuePaise === null && (
                          <StatusBadge tone="part">Cost missing</StatusBadge>
                        )}
                        {check.kind === 'OK' && check.valuePaise !== null && (
                          <StatusBadge tone="paid">Ready</StatusBadge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </ListTable>
            {!visibleRows.length && (
              <p className="stock-empty">
                {activeRows.length
                  ? 'No items match this search.'
                  : 'No active items yet. Add items first.'}
              </p>
            )}
          </div>
          <StockSaveBar
            error={error}
            lastSaved={lastSaved}
            keys="Enter next cell · F8 / Ctrl+S save · Esc back"
            saveLabel="Save opening stock"
            saving={saving}
            saveRef={saveRef}
            onSave={() => void save()}
            onBack={back}
          >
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
              <span className="stock-problem">
                {summary.errors.length} to check
              </span>
            )}
          </StockSaveBar>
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
              className="stock-sheet stock-csv-preview"
              role="region"
              aria-label="Opening stock CSV preview"
              tabIndex={0}
            >
              <ListTable name="Opening stock CSV">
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
                          <span className="stock-problem">
                            {line.errors.join('; ')}
                          </span>
                        ) : line.valuePaise === null ? (
                          <StatusBadge tone="part">Cost missing</StatusBadge>
                        ) : (
                          <StatusBadge tone="paid">OK</StatusBadge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </ListTable>
            </div>
            {csvErrors.length > 0 && (
              <p className="stock-problem">
                Fix the {csvErrors.length} line
                {csvErrors.length === 1 ? '' : 's'} with errors in the file and
                choose it again.
              </p>
            )}
            <div className="dialog-actions">
              <Button onClick={() => setCsv(null)}>Cancel</Button>
              <Button
                kind="main"
                disabled={csvErrors.length > 0}
                onClick={applyCsvLines}
              >
                Use {csv.lines.length} line{csv.lines.length === 1 ? '' : 's'}
              </Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
