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
import { Button, Input, Select } from '../../components/FormControls';
import { ListTable } from '../../components/register/ListTable';
import { filterRegisterRows } from '../../components/RegisterSearch';
import {
  ListHeading,
  ListMatches,
  ListSearch,
} from '../../components/register/ListParts';
import { useToast } from '../../components/SaveMessages';
import { StatusBadge } from '../../components/StatusBadge';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage } from '../../lib/money';
import { StockCorrectionList } from './StockCorrectionList';
import {
  MAX_COUNT_LINES,
  MAX_NOTE,
  REASONS,
  type ReasonEntry,
  checkCount,
  checkReason,
  collectCount,
  countable,
  qtyText,
  signedMoney,
  signedQty,
} from './stockCountModel';
import {
  StockSaveBar,
  isPlainEnter,
  revealAboveSaveBar,
  useFocusAfterSave,
  useStockKeys,
} from './stockSheet';

const CORRECTION_PAGE = 20;

const emptyReason: ReasonEntry = { reason: '', note: '' };

export function StockCount({
  api,
  onBack,
  onOpenOpeningStock,
  onBusy,
  onDirty,
}: {
  api: BillingApi;
  /** Cancel and Esc. The app asks "Discard changes?" when something is typed. */
  onBack: () => void;
  onOpenOpeningStock: () => void;
  onBusy?: (busy: boolean) => void;
  /** True while something typed on the page is not saved. */
  onDirty?: (dirty: boolean) => void;
}) {
  const toast = useToast();
  const [stock, setStock] = useState<ItemStockList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<ReasonEntry>(emptyReason);
  const [reasonProblem, setReasonProblem] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [corrections, setCorrections] = useState<{
    rows: StockCorrection[];
    totalRows: number;
    loading: boolean;
    error: string | null;
  }>({ rows: [], totalRows: 0, loading: false, error: null });
  const searchRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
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
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);
  const { lastField, justSaved } = useFocusAfterSave(saving, () => {
    if (visibleRows[0]) focusCell(visibleRows[0].itemId);
    else searchRef.current?.focus();
  });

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

  /** Any change takes the messages of the last save away. */
  function changed() {
    setLastSaved(null);
    setError(null);
  }

  function update(itemId: string, text: string) {
    changed();
    setCounted((current) => ({ ...current, [itemId]: text }));
  }

  function changeReason(change: Partial<ReasonEntry>) {
    changed();
    setReasonProblem(null);
    setReason((current) => ({ ...current, ...change }));
  }

  async function save() {
    // Nothing is typed since the last save: keep its message on the screen.
    if (saving || !stock || !started || (lastSaved && !dirty)) return;
    toast.clear();
    changed();
    setReasonProblem(null);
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
    const problem = checkReason(reason);
    if (problem) {
      setReasonProblem(problem);
      setError('Check the reason.');
      (reason.reason ? noteRef : reasonRef).current?.focus();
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
      const items = result.lines.filter(
        (line) => line.costStatus !== 'NONE',
      ).length;
      const number = result.number ? `${result.number} ` : '';
      const record =
        `${items} item${items === 1 ? '' : 's'} changed` +
        ` · ${signedMoney(BigInt(result.valueChangePaise))}`;
      setLastSaved(number ? `${number}· ${record}` : record);
      toast.saved(`Stock count ${number}saved · ${record}`);
      justSaved.current = true;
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
        setLoadError(null);
      } catch (cause) {
        setLoadError(
          `The stock count is saved, but the list is old. Open this page again. ${errorMessage(cause)}`,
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
  ) {
    if (!isPlainEnter(event)) return;
    event.preventDefault();
    const next = visibleRows[visibleRows.indexOf(row) + 1];
    if (next) focusCell(next.itemId);
    else reasonRef.current?.focus();
  }

  return (
    <div
      className="stock-page"
      aria-busy={saving}
      onFocus={(event) => {
        lastField.current = event.target;
      }}
    >
      <ListHeading title="Stock Count" chip="Stock">
        {!started && (
          <Button shortcut="Esc" onClick={back}>
            Back to Items
          </Button>
        )}
      </ListHeading>
      <ErrorBanner message={loadError} />
      {!stock && !loadError && (
        <p className="muted" role="status">
          Loading items…
        </p>
      )}
      {stock && !started && (
        <section className="stock-panel" role="status">
          <p>
            <strong>Stock has not started yet.</strong> Save opening stock
            first; then you can count and correct stock here.
          </p>
          <Button kind="main" onClick={onOpenOpeningStock}>
            Open Opening stock
          </Button>
        </section>
      )}
      {stock && started && (
        <>
          <section className="stock-panel">
            <p>
              Type what you counted. Items left blank stay as they are. Value
              moves at each item&apos;s current average cost. Saved counts
              cannot be edited; fix a mistake with another correction. Old bills
              keep their profit.
            </p>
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
            text={`${visibleRows.length} of ${rows.length} items`}
            onClear={query ? () => setQuery('') : undefined}
          />
          <div
            className="stock-sheet"
            role="region"
            aria-label="Stock count items"
            tabIndex={-1}
            onFocus={(event) => revealAboveSaveBar(event.target)}
          >
            <ListTable name="Stock count" ref={tableRef}>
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
                      <th scope="row" title={row.itemName}>
                        {row.itemName}
                      </th>
                      <td className="numeric">
                        {row.qty} {row.unit}
                      </td>
                      <td className="numeric">
                        <Input
                          money
                          data-row-focus=""
                          ref={(node) => {
                            if (node) cells.current.set(row.itemId, node);
                            else cells.current.delete(row.itemId);
                          }}
                          aria-label={`Counted ${row.itemName}`}
                          aria-invalid={check.kind === 'ERROR'}
                          aria-describedby={hintId}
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
                          <span className="stock-problem">{check.message}</span>
                        )}
                        {check.kind === 'EMPTY' && <small>Not counted</small>}
                        {check.kind === 'OK' && change === 0n && (
                          <StatusBadge tone="off">No change</StatusBadge>
                        )}
                        {check.kind === 'OK' &&
                          change !== null &&
                          change > 0n &&
                          check.preview.costMissing && (
                            <StatusBadge tone="part">Cost missing</StatusBadge>
                          )}
                        {check.kind === 'OK' &&
                          change !== null &&
                          change !== 0n &&
                          !(change > 0n && check.preview.costMissing) && (
                            <StatusBadge tone="paid">
                              Will be {qtyText(check.preview.afterQty)}
                            </StatusBadge>
                          )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </ListTable>
            {!visibleRows.length && (
              <p className="stock-empty">
                {rows.length
                  ? 'No items match this search.'
                  : 'No items with stock yet. Add them on Opening stock first.'}
              </p>
            )}
          </div>
          <section className="stock-panel stock-reason-panel">
            <Field
              label="Reason"
              required
              hint="One reason for the whole count."
              error={reason.reason ? null : reasonProblem}
            >
              <Select
                ref={reasonRef}
                value={reason.reason}
                disabled={saving}
                onChange={(event) =>
                  changeReason({
                    reason: event.target.value as ReasonEntry['reason'],
                  })
                }
              >
                <option value="">Choose a reason</option>
                {REASONS.map((choice) => (
                  <option key={choice.code} value={choice.code}>
                    {choice.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label={reason.reason === 'OTHER' ? 'Note' : 'Note (optional)'}
              required={reason.reason === 'OTHER'}
              error={reason.reason ? reasonProblem : null}
            >
              <Input
                ref={noteRef}
                maxLength={MAX_NOTE}
                value={reason.note}
                disabled={saving}
                onChange={(event) => changeReason({ note: event.target.value })}
              />
            </Field>
          </section>
          <StockSaveBar
            className="stock-count-actions"
            error={error}
            lastSaved={lastSaved}
            keys="Enter next item · F8 / Ctrl+S save · Esc back"
            saveLabel="Save stock count"
            saving={saving}
            saveRef={saveRef}
            onSave={() => void save()}
            onBack={back}
          >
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
              <span className="stock-problem">
                {sheet.errors.length} to check
              </span>
            )}
          </StockSaveBar>
          <StockCorrectionList
            rows={corrections.rows}
            totalRows={corrections.totalRows}
            error={corrections.error}
            loading={corrections.loading}
            onMore={() => void loadCorrections(corrections.rows.length)}
          />
        </>
      )}
    </div>
  );
}
