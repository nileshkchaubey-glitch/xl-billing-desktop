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
  CostFillInput,
  CostFillResult,
  ItemCostList,
  ItemCostRow,
  ItemStockRow,
} from '../../../../../packages/contracts';
import { DateInput } from '../../components/DateInput';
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
import { ErrorBanner } from '../../components/ui';
import { errorMessage, money, todayInIndia } from '../../lib/money';
import { FixCostDialog, correctionSavedText } from './StockCorrectionDialogs';
import {
  type TypedCosts,
  canTypeCost,
  checkCost,
  collectCosts,
  costText,
  countOf,
  financialYearStart,
  needsCost,
  savedCosts,
  startText,
} from './itemCostsModel';
import { unitCostText } from './stockCountModel';
import {
  StockSaveBar,
  isPlainEnter,
  revealAboveSaveBar,
  useFocusAfterSave,
  useStockKeys,
} from './stockSheet';

/** Wait for the next letter before the bills are counted again. */
const COUNT_DELAY_MS = 250;

const STATUS = {
  AVERAGE: { tone: 'paid', label: 'Average' },
  ESTIMATED: { tone: 'off', label: 'Estimated' },
  MISSING: { tone: 'part', label: 'Cost missing' },
} as const;

/** Bills that a fill would change, counted by Rust; null while it counts. */
function useBillCount(
  api: BillingApi,
  fill: CostFillInput | null,
  version: number,
) {
  const identity = fill && JSON.stringify([version, fill]);
  const [counted, setCounted] = useState<{
    identity: string;
    result: CostFillResult | null;
    error: string | null;
  } | null>(null);
  useEffect(() => {
    if (!identity) return;
    let current = true;
    const [, input] = JSON.parse(identity) as [number, CostFillInput];
    const timer = window.setTimeout(() => {
      api.previewCostFill(input).then(
        (result) => current && setCounted({ identity, result, error: null }),
        (cause) =>
          current &&
          setCounted({ identity, result: null, error: errorMessage(cause) }),
      );
    }, COUNT_DELAY_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [api, identity]);
  return counted?.identity === identity ? counted : null;
}

export function ItemCosts({
  api,
  onlyMissing = false,
  forBill,
  onBack,
  onBillSaved,
  onBusy,
  onDirty,
}: {
  api: BillingApi;
  /** Opened from a "Cost missing": show only those items first. */
  onlyMissing?: boolean;
  /** Opened from a bill: its item in view, and its date in Bills from (#104). */
  forBill?: { itemName: string; date: string } | null;
  /** Cancel and Esc. The app asks "Discard changes?" when something is typed. */
  onBack: () => void;
  /** Opened from a bill: a save goes back to it. This page stays if that fails. */
  onBillSaved?: () => Promise<void>;
  onBusy?: (busy: boolean) => void;
  /** True while something typed on the page is not saved. */
  onDirty?: (dirty: boolean) => void;
}) {
  const toast = useToast();
  const [costs, setCosts] = useState<ItemCostList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [typed, setTyped] = useState<TypedCosts>({});
  const [query, setQuery] = useState(forBill?.itemName ?? '');
  const [missingOnly, setMissingOnly] = useState(onlyMissing);
  const [oldBills, setOldBills] = useState(true);
  const [replace, setReplace] = useState(false);
  const [fromDate, setFromDate] = useState(() => {
    const start = financialYearStart(todayInIndia());
    return forBill && forBill.date < start ? forBill.date : start;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [saves, setSaves] = useState(0);
  const [fixing, setFixing] = useState<ItemStockRow | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const dateRef = useRef<HTMLLabelElement>(null);
  const cells = useRef(new Map<string, HTMLInputElement>());
  // One request key per payload: a retry of the same costs reuses it, so a
  // lost reply can never save them twice. Any change gets a new key.
  const request = useRef({ key: '', identity: '' });
  const focusedOnLoad = useRef(false);

  useEffect(() => {
    onBusy?.(saving);
    return () => onBusy?.(false);
  }, [saving, onBusy]);

  const load = useCallback(async () => {
    setCosts(await api.itemCosts());
    setSaves((count) => count + 1);
  }, [api]);

  useEffect(() => {
    load().catch((cause) => setLoadError(errorMessage(cause)));
  }, [load]);

  const rows = useMemo(() => costs?.rows ?? [], [costs]);
  const visibleRows = useMemo(
    () =>
      filterRegisterRows(
        missingOnly ? rows.filter(needsCost) : rows,
        query,
        (row) => [row.itemName, row.unit],
      ),
    [rows, missingOnly, query],
  );
  const editable = visibleRows.filter(canTypeCost);
  const { lines, errors } = useMemo(
    () => collectCosts(rows, typed),
    [rows, typed],
  );
  const dirty = lines.length > 0 || errors.length > 0;
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);
  const { lastField, justSaved } = useFocusAfterSave(saving, focusFirst);

  // Typed costs go to the old bills of their items. With nothing typed, the
  // items that have a cost already can give it to their old bills.
  const typedFill: CostFillInput | null =
    oldBills && fromDate && lines.length
      ? { fromDate, lines, replaceEstimates: replace }
      : null;
  const knownFill: CostFillInput | null =
    costs && oldBills && fromDate && !dirty
      ? { fromDate, lines: [], knownCosts: true }
      : null;
  const count = useBillCount(api, typedFill ?? knownFill, saves);
  const bills = count?.result?.bills ?? 0;
  const oldCostBills = (typedFill && count?.result?.oldCostBills) || 0;

  useEffect(() => {
    if (!costs || focusedOnLoad.current) return;
    focusedOnLoad.current = true;
    focusFirst();
    // Only when the list is there for the first time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [costs]);

  /** The first empty Cost box, else the first Cost box. */
  function focusFirst() {
    const first = editable.find((row) => !startText(row)) ?? editable[0];
    if (first) focusCell(first.itemId);
    else searchRef.current?.focus();
  }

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

  function update(row: ItemCostRow, text: string) {
    changed();
    setTyped((current) => ({ ...current, [row.itemId]: text }));
  }

  /** One save with a request key; the list is read again after it. */
  async function send(
    payload: unknown,
    action: (idempotencyKey: string) => Promise<string>,
  ) {
    const identity = JSON.stringify(payload);
    if (request.current.identity !== identity)
      request.current = { key: crypto.randomUUID(), identity };
    toast.clear();
    changed();
    setSaving(true);
    try {
      const record = await action(request.current.key);
      request.current = { key: '', identity: '' };
      setLastSaved(record);
      toast.saved(`Item costs saved · ${record}`);
      justSaved.current = true;
      setTyped({});
      setReplace(false);
      if (forBill) await onBillSaved?.();
      try {
        await load();
        setLoadError(null);
      } catch (cause) {
        setLoadError(
          `The costs are saved, but the list is old. Open this page again. ${errorMessage(cause)}`,
        );
      }
    } catch (cause) {
      // Rust's message as-is; the same key is reused if the user retries.
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function save() {
    // Nothing is typed since the last save: keep its message on the screen.
    if (saving || !costs || (lastSaved && !dirty)) return;
    if (errors.length) {
      const [first] = errors;
      changed();
      setError(
        `${first.row.itemName}: ${first.message}.` +
          (errors.length > 1 ? ` ${errors.length} costs to check.` : ''),
      );
      if (!visibleRows.includes(first.row)) showAll();
      window.setTimeout(() => focusCell(first.row.itemId));
      return;
    }
    if (!lines.length) return setError('Type a cost for at least one item.');
    if (oldBills && !fromDate) {
      setError('Check the date in Bills from.');
      dateRef.current?.querySelector('input')?.focus();
      return;
    }
    const payload = {
      lines,
      oldBills: oldBills ? { fromDate, replaceEstimates: replace } : null,
    };
    await send(payload, async (idempotencyKey) => {
      const saved = await api.saveItemCosts({ idempotencyKey, ...payload });
      return savedCosts(saved.typed.length + saved.fixed, saved.oldBills);
    });
  }

  async function giveKnownCosts() {
    if (saving || !knownFill) return;
    await send(knownFill, async (idempotencyKey) =>
      savedCosts(0, await api.fillCosts({ idempotencyKey, fill: knownFill })),
    );
  }

  async function openFixCost(row: ItemCostRow) {
    changed();
    try {
      const stock = await api.itemStock();
      setFixing(stock.rows.find((s) => s.itemId === row.itemId) ?? null);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  function showAll() {
    setQuery('');
    setMissingOnly(false);
  }

  function back() {
    if (!saving) onBack();
  }
  useStockKeys(() => void save(), back);

  function onCellKey(
    event: ReactKeyboardEvent<HTMLInputElement>,
    row: ItemCostRow,
  ) {
    if (!isPlainEnter(event)) return;
    event.preventDefault();
    const next = editable[editable.indexOf(row) + 1];
    if (next) focusCell(next.itemId);
    else saveRef.current?.focus();
  }

  function countText() {
    if (!oldBills) return 'Old bills stay as they are.';
    if (!fromDate) return 'Type the date of the first bill.';
    if (count?.error) return count.error;
    if (typedFill) {
      if (!count) return 'Counting old bills…';
      return bills
        ? `${countOf(bills, 'old bill')} will get ${lines.length === 1 ? 'this cost' : 'these costs'} as Estimated.`
        : 'No old bill needs this cost.';
    }
    if (dirty) return '';
    return bills
      ? `${countOf(bills, 'old bill')} ${bills === 1 ? 'has' : 'have'} no cost, but the items have one now.`
      : 'Type a cost to see how many old bills get it.';
  }

  const options = (
    <div className="cost-options">
      <label>
        <input
          type="checkbox"
          checked={oldBills}
          disabled={saving}
          onChange={(event) => {
            changed();
            setOldBills(event.target.checked);
          }}
        />
        <span>Give this cost to old bills</span>
      </label>
      <label className="list-date" ref={dateRef}>
        <span>Bills from</span>
        <DateInput
          aria-label="Bills from"
          value={fromDate}
          disabled={saving}
          onChange={(value) => {
            changed();
            setFromDate(value);
          }}
        />
      </label>
      <span role="status">{countText()}</span>
      {knownFill && bills > 0 && (
        <Button disabled={saving} onClick={() => void giveKnownCosts()}>
          Give cost to {countOf(bills, 'old bill')}
        </Button>
      )}
      {(oldCostBills > 0 || (typedFill && replace)) && (
        <label>
          <input
            type="checkbox"
            checked={replace}
            disabled={saving}
            onChange={(event) => {
              changed();
              setReplace(event.target.checked);
            }}
          />
          <span>
            Also change {count ? countOf(oldCostBills, 'bill') : 'bills'} with
            an old cost
          </span>
        </label>
      )}
    </div>
  );

  return (
    <div
      className="stock-page"
      aria-busy={saving}
      onFocus={(event) => {
        // React also sends the focus of the Fix cost dialog.
        if (event.currentTarget.contains(event.target))
          lastField.current = event.target;
      }}
    >
      <ListHeading title="Item costs" chip="Stock">
        {!costs && (
          <Button shortcut="Esc" onClick={back}>
            {forBill ? 'Back to the bill' : 'Back to Items'}
          </Button>
        )}
      </ListHeading>
      <ErrorBanner message={loadError} />
      {!costs && !loadError && (
        <p className="muted" role="status">
          Loading items…
        </p>
      )}
      {costs && (
        <>
          <section className="stock-panel">
            <p>
              <strong data-testid="cost-known">
                {costs.knownPercent === null
                  ? 'No sale in the last 30 days.'
                  : `Cost is set for ${costs.knownPercent}% of your sale.`}
              </strong>{' '}
              Type what one unit costs you. New bills use it to show their
              profit. The items you sell most in 30 days are on top.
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
            <Select
              aria-label="Items to show"
              value={missingOnly ? 'MISSING' : 'ALL'}
              onChange={(event) =>
                setMissingOnly(event.target.value === 'MISSING')
              }
            >
              <option value="ALL">All items</option>
              <option value="MISSING">Cost missing only</option>
            </Select>
          </div>
          <ListMatches
            text={`${visibleRows.length} of ${rows.length} items`}
            onClear={query || missingOnly ? showAll : undefined}
          />
          <div
            className="stock-sheet"
            role="region"
            aria-label="Item costs list"
            tabIndex={-1}
            onFocus={(event) => revealAboveSaveBar(event.target)}
          >
            <ListTable name="Item costs" ref={tableRef}>
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col" className="numeric">
                    Sale, 30 days
                  </th>
                  <th scope="col" className="numeric">
                    Last buy rate
                  </th>
                  <th scope="col" className="numeric">
                    Cost (₹)
                  </th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => {
                  const text = typed[row.itemId] ?? startText(row);
                  const check = checkCost(row, typed[row.itemId]);
                  const hintId = `cost-hint-${row.itemId}`;
                  const status = STATUS[row.status];
                  return (
                    <tr key={row.itemId}>
                      <th scope="row" title={row.itemName}>
                        {row.itemName}
                      </th>
                      <td className="numeric">{money(row.salePaise)}</td>
                      <td className="numeric">
                        {row.lastBuyRatePaise
                          ? money(row.lastBuyRatePaise)
                          : '—'}
                      </td>
                      <td className="numeric">
                        {canTypeCost(row) ? (
                          <Input
                            money
                            data-row-focus=""
                            ref={(node) => {
                              if (node) cells.current.set(row.itemId, node);
                              else cells.current.delete(row.itemId);
                            }}
                            aria-label={`Cost ${row.itemName}`}
                            aria-invalid={check.kind === 'ERROR'}
                            aria-describedby={hintId}
                            placeholder={costText(row)}
                            value={text}
                            disabled={saving}
                            onChange={(event) =>
                              update(row, event.target.value)
                            }
                            onKeyDown={(event) => onCellKey(event, row)}
                          />
                        ) : (
                          unitCostText(row.costMillipaise)
                        )}{' '}
                        <small>/ {row.unit}</small>
                      </td>
                      <td id={hintId}>
                        {check.kind === 'ERROR' ? (
                          <span className="stock-problem">{check.message}</span>
                        ) : (
                          <StatusBadge tone={status.tone}>
                            {status.label}
                          </StatusBadge>
                        )}{' '}
                        {row.status === 'ESTIMATED' && row.stockCostMissing && (
                          <small>Stock has no cost</small>
                        )}
                        {row.status === 'AVERAGE' && (
                          <button
                            type="button"
                            className="text-button"
                            aria-label={`Fix cost for ${row.itemName}`}
                            disabled={saving}
                            onClick={() => void openFixCost(row)}
                          >
                            Fix cost
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </ListTable>
            {!visibleRows.length && (
              <p className="stock-empty">
                {!rows.length
                  ? 'No active items yet. Add items first.'
                  : missingOnly && !query
                    ? 'Every item has a cost.'
                    : 'No items match this search.'}
              </p>
            )}
          </div>
          <StockSaveBar
            error={error}
            lastSaved={lastSaved}
            keys="Enter next item · F8 / Ctrl+S save · Esc back"
            saveLabel="Save costs"
            saving={saving}
            saveRef={saveRef}
            onSave={() => void save()}
            onBack={back}
            options={options}
          >
            <span>
              <strong>{lines.length}</strong> cost
              {lines.length === 1 ? '' : 's'} to save
            </span>
            {errors.length > 0 && (
              <span className="stock-problem">{errors.length} to check</span>
            )}
          </StockSaveBar>
        </>
      )}
      {fixing && (
        <FixCostDialog
          api={api}
          row={fixing}
          onClose={() => setFixing(null)}
          onSaved={(result) => {
            setFixing(null);
            toast.saved(correctionSavedText(result));
            load().catch((cause) => setLoadError(errorMessage(cause)));
          }}
        />
      )}
    </div>
  );
}
