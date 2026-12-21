import {
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type {
  BillingApi,
  Item,
  ItemStockList,
  ItemStockRow,
  StockCorrection,
} from '../../../../../packages/contracts';
import { ErrorBanner, Modal } from '../../components/ui';
import { errorMessage, money } from '../../lib/money';
import { ReasonFields } from './ReasonFields';
import { parseOpeningQty } from './openingStockModel';
import {
  type ReasonEntry,
  checkReason,
  parseCostRate,
  previewCount,
  previewFixCost,
  qtyText,
  signedMoney,
  stockQtyMilli,
  unitCostText,
} from './stockCountModel';

type Dialog = { kind: 'adjust' | 'fix'; row: ItemStockRow } | null;

/** Same request key for a retry of the same input; a new key after any change. */
function useRequestKey() {
  const request = useRef({ key: '', identity: '' });
  return {
    keyFor(payload: unknown) {
      const identity = JSON.stringify(payload);
      if (request.current.identity !== identity)
        request.current = { key: crypto.randomUUID(), identity };
      return request.current.key;
    },
    reset() {
      request.current = { key: '', identity: '' };
    },
  };
}

// Enter submits from any field, a select included (browsers only submit
// from text inputs by themselves).
function submitOnEnter(event: ReactKeyboardEvent<HTMLFormElement>) {
  if (
    event.key === 'Enter' &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    !event.nativeEvent.isComposing &&
    event.target instanceof HTMLSelectElement
  ) {
    event.preventDefault();
    event.currentTarget.requestSubmit();
  }
}

function StockNow({ row }: { row: ItemStockRow }) {
  return (
    <p className="stock-dialog-now">
      In app now:{' '}
      <strong>
        {row.qty} {row.unit}
      </strong>{' '}
      · value {money(row.valuePaise)} · average cost{' '}
      {unitCostText(row.unitCostMillipaise)}
      {row.unitCostMillipaise !== null ? ` / ${row.unit}` : ''}
    </p>
  );
}

type Field = 'counted' | 'rate' | 'reason' | 'note';

export function AdjustStockForm({
  api,
  row,
  onCancel,
  onSaved,
}: {
  api: BillingApi;
  row: ItemStockRow;
  onCancel: () => void;
  onSaved: (result: StockCorrection) => void;
}) {
  const [counted, setCounted] = useState('');
  const [rate, setRate] = useState('');
  const [reason, setReason] = useState<ReasonEntry>({ reason: '', note: '' });
  const [invalid, setInvalid] = useState<Field | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const refs = {
    counted: useRef<HTMLInputElement>(null),
    rate: useRef<HTMLInputElement>(null),
    reason: useRef<HTMLSelectElement>(null),
    note: useRef<HTMLInputElement>(null),
  };
  const request = useRequestKey();
  const before = stockQtyMilli(row.qty);

  let countedMilli: bigint | null = null;
  let countedError: string | null = null;
  if (counted.trim()) {
    try {
      countedMilli = parseOpeningQty(counted, row.qtyPrecision);
    } catch (cause) {
      countedError = (cause as Error).message.replace(/^Qty/, 'Counted qty');
    }
  }
  const adds = countedMilli !== null && countedMilli > before;
  let rateValue: ReturnType<typeof parseCostRate> | null = null;
  let rateError: string | null = null;
  if (adds && rate.trim()) {
    try {
      rateValue = parseCostRate(rate);
    } catch (cause) {
      rateError = (cause as Error).message;
    }
  }
  const preview =
    countedMilli === null
      ? null
      : previewCount(row, countedMilli, rateValue?.millipaise ?? null);

  function fail(field: Field, message: string) {
    setInvalid(field);
    setError(message);
    refs[field].current?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setError(null);
    setInvalid(null);
    if (!counted.trim()) return fail('counted', 'Type the qty you counted');
    if (countedError || countedMilli === null)
      return fail('counted', countedError ?? 'Type the qty you counted');
    if (countedMilli === before)
      return fail(
        'counted',
        `Stock is already ${row.qty} ${row.unit}. Nothing to adjust.`,
      );
    if (rateError) return fail('rate', rateError);
    const reasonError = checkReason(reason);
    if (reasonError)
      return fail(reason.reason ? 'note' : 'reason', reasonError);
    const payload = {
      itemId: row.itemId,
      countedQty: counted.trim(),
      costRatePaise: rateValue?.paise ?? null,
      reason: reason.reason as Exclude<ReasonEntry['reason'], ''>,
      note: reason.note.trim(),
    };
    const idempotencyKey = request.keyFor(payload);
    setSaving(true);
    try {
      const result = await api.adjustStock({ idempotencyKey, ...payload });
      request.reset();
      onSaved(result);
    } catch (cause) {
      // Rust's message as-is; a retry of the same input reuses the key.
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="stock-dialog"
      noValidate
      onSubmit={(event) => void submit(event)}
      onKeyDown={submitOnEnter}
      aria-busy={saving}
    >
      <StockNow row={row} />
      <div className="field">
        <label htmlFor="adjust-counted">
          <span>Counted qty ({row.unit})</span>
        </label>
        <input
          id="adjust-counted"
          ref={refs.counted}
          autoFocus
          inputMode="decimal"
          autoComplete="off"
          aria-invalid={invalid === 'counted' || !!countedError}
          value={counted}
          disabled={saving}
          onChange={(event) => {
            setInvalid(null);
            setCounted(event.target.value);
          }}
        />
      </div>
      {adds && (
        <div className="field">
          <label htmlFor="adjust-rate">
            <span>Cost rate ₹ / {row.unit} for added units (optional)</span>
          </label>
          <input
            id="adjust-rate"
            ref={refs.rate}
            inputMode="decimal"
            autoComplete="off"
            aria-describedby="adjust-rate-hint"
            aria-invalid={invalid === 'rate' || !!rateError}
            value={rate}
            disabled={saving}
            onChange={(event) => {
              setInvalid(null);
              setRate(event.target.value);
            }}
          />
          <small id="adjust-rate-hint" className="muted">
            {row.unitCostMillipaise === null
              ? 'This item has no cost yet. Type a cost rate, or leave it blank to keep it Cost missing.'
              : `Blank uses the current average ${unitCostText(row.unitCostMillipaise)}. Up to 3 decimals.`}
          </small>
        </div>
      )}
      <ReasonFields
        id="adjust"
        value={reason}
        disabled={saving}
        invalid={invalid === 'reason' || invalid === 'note' ? invalid : null}
        reasonRef={refs.reason}
        noteRef={refs.note}
        onChange={(next) => {
          setInvalid(null);
          setReason(next);
        }}
      />
      <p className="stock-dialog-preview" role="status">
        {countedError ? (
          <span className="opening-stock-error">{countedError}</span>
        ) : preview && preview.qtyChange !== 0n ? (
          <>
            {qtyText(before)} → {qtyText(preview.afterQty)} {row.unit} · value
            change {signedMoney(preview.valueChange)} (preview)
            {adds && preview.costMissing ? ' · Cost missing' : ''}
          </>
        ) : preview ? (
          'Same as stock in app: nothing to adjust.'
        ) : (
          'Type the counted qty to see the change.'
        )}
      </p>
      <ErrorBanner message={error} />
      <div className="dialog-actions">
        <button
          type="button"
          className="button"
          disabled={saving}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="button primary opening-stock-save"
          disabled={saving}
        >
          {saving ? 'Saving…' : 'Save adjustment (Enter)'}
        </button>
      </div>
    </form>
  );
}

export function FixCostForm({
  api,
  row,
  onCancel,
  onSaved,
}: {
  api: BillingApi;
  row: ItemStockRow;
  onCancel: () => void;
  onSaved: (result: StockCorrection) => void;
}) {
  const [rate, setRate] = useState('');
  const [reason, setReason] = useState<ReasonEntry>({ reason: '', note: '' });
  const [invalid, setInvalid] = useState<'rate' | 'reason' | 'note' | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const refs = {
    rate: useRef<HTMLInputElement>(null),
    reason: useRef<HTMLSelectElement>(null),
    note: useRef<HTMLInputElement>(null),
  };
  const request = useRequestKey();

  let rateValue: ReturnType<typeof parseCostRate> | null = null;
  let rateError: string | null = null;
  if (rate.trim()) {
    try {
      rateValue = parseCostRate(rate);
    } catch (cause) {
      rateError = (cause as Error).message;
    }
  }
  const preview = rateValue ? previewFixCost(row, rateValue.millipaise) : null;

  function fail(field: 'rate' | 'reason' | 'note', message: string) {
    setInvalid(field);
    setError(message);
    refs[field].current?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setError(null);
    setInvalid(null);
    if (!rate.trim()) return fail('rate', 'Type the new average cost');
    if (rateError || !rateValue)
      return fail('rate', rateError ?? 'Type the new average cost');
    const reasonError = checkReason(reason);
    if (reasonError)
      return fail(reason.reason ? 'note' : 'reason', reasonError);
    const payload = {
      itemId: row.itemId,
      costRatePaise: rateValue.paise,
      reason: reason.reason as Exclude<ReasonEntry['reason'], ''>,
      note: reason.note.trim(),
    };
    const idempotencyKey = request.keyFor(payload);
    setSaving(true);
    try {
      const result = await api.fixCost({ idempotencyKey, ...payload });
      request.reset();
      onSaved(result);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="stock-dialog"
      noValidate
      onSubmit={(event) => void submit(event)}
      onKeyDown={submitOnEnter}
      aria-busy={saving}
    >
      <StockNow row={row} />
      <div className="field">
        <label htmlFor="fix-cost-rate">
          <span>New average cost ₹ / {row.unit}</span>
        </label>
        <input
          id="fix-cost-rate"
          ref={refs.rate}
          autoFocus
          inputMode="decimal"
          autoComplete="off"
          aria-describedby="fix-cost-hint"
          aria-invalid={invalid === 'rate' || !!rateError}
          value={rate}
          disabled={saving}
          onChange={(event) => {
            setInvalid(null);
            setRate(event.target.value);
          }}
        />
        <small id="fix-cost-hint" className="muted">
          Up to 3 decimals, like 12.5 or 0.335.
        </small>
      </div>
      <ReasonFields
        id="fix-cost"
        value={reason}
        disabled={saving}
        invalid={invalid === 'reason' || invalid === 'note' ? invalid : null}
        reasonRef={refs.reason}
        noteRef={refs.note}
        onChange={(next) => {
          setInvalid(null);
          setReason(next);
        }}
      />
      <p className="stock-dialog-preview" role="status">
        {rateError ? (
          <span className="opening-stock-error">{rateError}</span>
        ) : preview?.revalued ? (
          <>
            Stock value becomes {money(preview.newValue)} (
            {signedMoney(preview.valueChange)}, preview); past bills do not
            change.
          </>
        ) : preview ? (
          `Stock is ${row.qty} ${row.unit}: only the rate for future sales changes. Past bills do not change.`
        ) : (
          'Type the new average cost to see the stock value.'
        )}
      </p>
      <ErrorBanner message={error} />
      <div className="dialog-actions">
        <button
          type="button"
          className="button"
          disabled={saving}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="button primary opening-stock-save"
          disabled={saving}
        >
          {saving ? 'Saving…' : 'Save new cost (Enter)'}
        </button>
      </div>
    </form>
  );
}

function savedText(result: StockCorrection): string {
  const line = result.lines[0];
  if (!line) return 'Stock correction saved.';
  const value = signedMoney(BigInt(result.valueChangePaise));
  if (result.kind === 'FIX_COST')
    return `✓ Cost fixed: ${line.itemName} average ${unitCostText(line.afterUnitCostMillipaise)} / ${line.unit} · value change ${value}`;
  return `✓ Stock adjusted: ${line.itemName} ${line.beforeQty} → ${line.afterQty} ${line.unit} · value change ${value}`;
}

/**
 * Adjust stock and Fix cost for the Items register (#95). Loads item stock
 * once; after stock has started, every active Item gets the two buttons.
 */
export function ItemStockActions({
  api,
  items,
  children,
}: {
  api: BillingApi;
  /** The Items list; stock is read again when it changes. */
  items: readonly Item[];
  children: (actions: {
    rowActions?: (item: Item) => ReactNode;
    notice: ReactNode;
  }) => ReactNode;
}) {
  const [stock, setStock] = useState<ItemStockList | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setStock(await api.itemStock());
    } catch {
      // Without stock data the register still works; the buttons stay hidden.
      setStock(null);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load, items]);

  const byId = new Map(stock?.rows.map((row) => [row.itemId, row]) ?? []);
  const rowActions = stock?.startDate
    ? (item: Item) => {
        const row = byId.get(item.id);
        if (!row?.active) return null;
        return (
          <>
            <button
              type="button"
              className="button"
              aria-label={`Adjust stock for ${item.name}`}
              onClick={() => setDialog({ kind: 'adjust', row })}
            >
              Adjust stock
            </button>
            <button
              type="button"
              className="button"
              aria-label={`Fix cost for ${item.name}`}
              onClick={() => setDialog({ kind: 'fix', row })}
            >
              Fix cost
            </button>
          </>
        );
      }
    : undefined;

  function saved(result: StockCorrection) {
    setDialog(null);
    setMessage(savedText(result));
    void load();
  }

  return (
    <>
      {children({
        rowActions,
        notice: message && (
          <p className="scope-callout opening-stock-saved" role="status">
            {message}
          </p>
        ),
      })}
      {/* Mounted only while open, so it returns focus to the button that
          opened it. */}
      {dialog && (
        <Modal
          open
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          contentClassName="stock-dialog-content"
          title={`${dialog.kind === 'adjust' ? 'Adjust stock' : 'Fix cost'}: ${dialog.row.itemName}`}
          description={
            dialog.kind === 'adjust'
              ? 'Type the qty you counted. Value moves at the current average cost. Saved corrections cannot be edited.'
              : 'Set the average cost per unit. Old bills keep their profit. Saved corrections cannot be edited.'
          }
        >
          {dialog.kind === 'adjust' && (
            <AdjustStockForm
              key={dialog.row.itemId}
              api={api}
              row={dialog.row}
              onCancel={() => setDialog(null)}
              onSaved={saved}
            />
          )}
          {dialog.kind === 'fix' && (
            <FixCostForm
              key={dialog.row.itemId}
              api={api}
              row={dialog.row}
              onCancel={() => setDialog(null)}
              onSaved={saved}
            />
          )}
        </Modal>
      )}
    </>
  );
}
