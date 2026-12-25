import {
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
import { Input, Select } from '../../components/FormControls';
import { FormDialog, useFormDialog } from '../../components/FormDialog';
import { useToast } from '../../components/SaveMessages';
import { Field } from '../../components/ui';
import { money } from '../../lib/money';
import { parseOpeningQty } from './openingStockModel';
import {
  MAX_NOTE,
  REASONS,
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
  return (payload: unknown) => {
    const identity = JSON.stringify(payload);
    if (request.current.identity !== identity)
      request.current = { key: crypto.randomUUID(), identity };
    return request.current.key;
  };
}

/** Reads a typed value: blank is no value, a bad one gives its message. */
function read<T>(text: string, parse: (text: string) => T) {
  if (!text.trim()) return { value: null, problem: null };
  try {
    return { value: parse(text), problem: null };
  } catch (cause) {
    return { value: null, problem: (cause as Error).message };
  }
}

function StockNow({ row }: { row: ItemStockRow }) {
  return (
    <p className="form-dialog-note">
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

const noReason = { reason: '', note: '' };
type ReasonForm = Pick<
  ReturnType<typeof useFormDialog<typeof noReason>>,
  'values' | 'bind'
>;
const reasonOf = ({ values }: ReasonForm) => values as ReasonEntry;

/** The mistake under Reason, or under Note when only the note is missing. */
function reasonProblems(form: ReasonForm) {
  const problem = checkReason(reasonOf(form));
  return form.values.reason
    ? { reason: null, note: problem }
    : { reason: problem, note: null };
}

function ReasonInputs({
  form,
  problems,
}: {
  form: ReasonForm;
  problems: { reason?: string | null; note?: string | null };
}) {
  const { bind } = form;
  const other = form.values.reason === 'OTHER';
  return (
    <div className="form-dialog-row">
      <Field label="Reason" required error={problems.reason}>
        <Select {...bind('reason')}>
          <option value="">Choose a reason</option>
          {REASONS.map((reason) => (
            <option key={reason.code} value={reason.code}>
              {reason.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label={other ? 'Note' : 'Note (optional)'}
        required={other}
        error={problems.note}
      >
        <Input maxLength={MAX_NOTE} {...bind('note')} />
      </Field>
    </div>
  );
}

interface StockFormProps {
  api: BillingApi;
  row: ItemStockRow;
  onClose: () => void;
  onSaved: (result: StockCorrection) => void;
}

function AdjustStockDialog({ api, row, onClose, onSaved }: StockFormProps) {
  const form = useFormDialog(() => ({ counted: '', rate: '', ...noReason }));
  const { values, bind } = form;
  const keyFor = useRequestKey();
  const before = stockQtyMilli(row.qty);
  const counted = read(values.counted, (text) =>
    parseOpeningQty(text, row.qtyPrecision),
  );
  const countedProblem =
    counted.problem?.replace(/^Qty/, 'Counted qty') ?? null;
  const adds = counted.value !== null && counted.value > before;
  const rate = read(adds ? values.rate : '', parseCostRate);
  const preview =
    counted.value === null
      ? null
      : previewCount(row, counted.value, rate.value?.millipaise ?? null);
  const found = {
    counted: !values.counted.trim()
      ? 'Type the qty you counted.'
      : counted.value === before
        ? `Stock is already ${row.qty} ${row.unit}. Nothing to adjust.`
        : countedProblem,
    rate: rate.problem,
    ...reasonProblems(form),
  };
  const problems = form.shown(found);

  function save() {
    void form.save(
      found,
      () => {
        const entry = reasonOf(form);
        const payload = {
          itemId: row.itemId,
          countedQty: values.counted.trim(),
          costRatePaise: rate.value?.paise ?? null,
          reason: entry.reason as Exclude<ReasonEntry['reason'], ''>,
          note: entry.note.trim(),
        };
        return api.adjustStock({ idempotencyKey: keyFor(payload), ...payload });
      },
      onSaved,
    );
  }

  return (
    <FormDialog
      title={`Adjust stock: ${row.itemName}`}
      description="Type the qty you counted. The stock value changes at the average cost. A saved correction cannot be changed."
      className="stock-form-dialog"
      form={form}
      problems={problems}
      saveLabel="Save adjustment"
      onSave={save}
      onClose={onClose}
    >
      <StockNow row={row} />
      <Field
        label={`Counted qty (${row.unit})`}
        required
        error={problems.counted ?? countedProblem}
      >
        <Input autoFocus inputMode="decimal" {...bind('counted')} />
      </Field>
      {adds && (
        <Field
          label={`Cost rate ₹ / ${row.unit} for added units (optional)`}
          hint={
            row.unitCostMillipaise === null
              ? 'This item has no cost yet. Type a cost rate, or leave it blank to keep it Cost missing.'
              : `Blank uses the current average ${unitCostText(row.unitCostMillipaise)}. Up to 3 decimals.`
          }
          error={problems.rate ?? rate.problem}
        >
          <Input money {...bind('rate')} />
        </Field>
      )}
      <ReasonInputs form={form} problems={problems} />
      <p className="form-dialog-note" role="status">
        {preview && preview.qtyChange !== 0n ? (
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
    </FormDialog>
  );
}

/** Also on the Item costs page (#243). */
export function FixCostDialog({ api, row, onClose, onSaved }: StockFormProps) {
  const form = useFormDialog(() => ({ rate: '', ...noReason }));
  const { values, bind } = form;
  const keyFor = useRequestKey();
  const rate = read(values.rate, parseCostRate);
  const preview = rate.value
    ? previewFixCost(row, rate.value.millipaise)
    : null;
  const found = {
    rate: values.rate.trim() ? rate.problem : 'Type the new average cost.',
    ...reasonProblems(form),
  };
  const problems = form.shown(found);

  function save() {
    void form.save(
      found,
      () => {
        const entry = reasonOf(form);
        const payload = {
          itemId: row.itemId,
          costRatePaise: rate.value!.paise,
          reason: entry.reason as Exclude<ReasonEntry['reason'], ''>,
          note: entry.note.trim(),
        };
        return api.fixCost({ idempotencyKey: keyFor(payload), ...payload });
      },
      onSaved,
    );
  }

  return (
    <FormDialog
      title={`Fix cost: ${row.itemName}`}
      description="Set the average cost of one unit. Old bills do not change. A saved correction cannot be changed."
      className="stock-form-dialog"
      form={form}
      problems={problems}
      saveLabel="Save new cost"
      onSave={save}
      onClose={onClose}
    >
      <StockNow row={row} />
      <Field
        label={`New average cost ₹ / ${row.unit}`}
        hint="Up to 3 decimals, like 12.5 or 0.335."
        required
        error={problems.rate ?? rate.problem}
      >
        <Input money autoFocus {...bind('rate')} />
      </Field>
      <ReasonInputs form={form} problems={problems} />
      <p className="form-dialog-note" role="status">
        {preview?.revalued ? (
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
    </FormDialog>
  );
}

export function correctionSavedText(result: StockCorrection): string {
  const line = result.lines[0];
  if (!line) return 'Stock correction saved.';
  const value = signedMoney(BigInt(result.valueChangePaise));
  if (result.kind === 'FIX_COST')
    return `Cost fixed: ${line.itemName} average ${unitCostText(line.afterUnitCostMillipaise)} / ${line.unit} · value change ${value}`;
  return `Stock adjusted: ${line.itemName} ${line.beforeQty} → ${line.afterQty} ${line.unit} · value change ${value}`;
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
  children: (rowActions?: (item: Item) => ReactNode) => ReactNode;
}) {
  const [stock, setStock] = useState<ItemStockList | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const toast = useToast();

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
    toast.saved(correctionSavedText(result));
    void load();
  }

  const Form = dialog?.kind === 'fix' ? FixCostDialog : AdjustStockDialog;
  return (
    <>
      {children(rowActions)}
      {/* Mounted only while open, so it returns focus to the button that
          opened it. */}
      {dialog && (
        <Form
          key={dialog.row.itemId}
          api={api}
          row={dialog.row}
          onClose={() => setDialog(null)}
          onSaved={saved}
        />
      )}
    </>
  );
}
