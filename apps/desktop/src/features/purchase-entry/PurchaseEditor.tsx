import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  BillingApi,
  Item,
  ItemPurchaseRates,
  ItemStockList,
  Party,
  PurchaseBill,
  PurchaseInput,
  PurchaseRateHistory,
} from '../../../../../packages/contracts';
import { ErrorBanner } from '../../components/ui';
import { errorMessage, parseDisplayDate, rupees } from '../../lib/money';
import { PURCHASE_PARTY_TYPES } from '../../lib/partyType';
import { ItemDialog, PartyDialog } from '../masters/MasterDialogs';
import {
  PurchaseActions,
  PurchaseHeading,
  PurchaseKeysHelp,
} from './PurchaseChrome';
import { PurchaseHeader } from './PurchaseHeader';
import { PurchaseLines } from './PurchaseLines';
import { PurchaseTotalsCard } from './PurchaseTotalsCard';
import {
  blankPurchaseForm,
  blankPurchaseLine,
  formFromDraft,
  type PurchaseEditorLine,
  type PurchaseForm,
} from './purchaseModel';
import { usePurchasePersistence } from './usePurchasePersistence';
import { usePurchasePreview } from './usePurchasePreview';
import { usePurchaseShortcuts } from './usePurchaseShortcuts';

export interface PurchaseEditorHandle {
  discard: () => Promise<void>;
  flushDraft: () => Promise<void>;
}

interface Props {
  api: BillingApi;
  parties: Party[];
  items: Item[];
  initialDraft: PurchaseInput | null;
  /** One line about the bill saved just before (Save & New). */
  notice?: string | null;
  workspaceControls?: ReactNode;
  onParty: (party: Party) => void;
  onItem: (item: Item) => void;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
  onSaved: (bill: PurchaseBill, andNew: boolean) => void;
  onCancel: () => void;
}

type CreateIntent =
  | { kind: 'supplier'; initialName: string }
  | { kind: 'item'; initialName: string; row: number };

/** New Purchase entry (#98). Rust previews and saves every amount. */
export const PurchaseEditor = forwardRef<PurchaseEditorHandle, Props>(
  function PurchaseEditor(
    {
      api,
      parties,
      items,
      initialDraft,
      notice,
      workspaceControls,
      onParty,
      onItem,
      onDirty,
      onBusy,
      onSaved,
      onCancel,
    },
    ref,
  ) {
    const [form, setForm] = useState<PurchaseForm>(() =>
      initialDraft ? formFromDraft(initialDraft) : blankPurchaseForm(),
    );
    const [createIntent, setCreateIntent] = useState<CreateIntent | null>(null);
    const createFocus = useRef<HTMLElement | null>(null);
    const [help, setHelp] = useState(false);
    const supplierInput = useRef<HTMLInputElement | null>(null);
    const billNoInput = useRef<HTMLInputElement | null>(null);
    const itemInputs = useRef<(HTMLInputElement | null)[]>([]);
    const packsInputs = useRef<(HTMLInputElement | null)[]>([]);

    // Indicative number only; Rust takes the real one on save.
    const [numberPreview, setNumberPreview] = useState('Number on save');
    useEffect(() => {
      let date: string;
      try {
        date = parseDisplayDate(form.billDate);
      } catch {
        setNumberPreview('Number preview needs a valid bill date');
        return;
      }
      let current = true;
      void Promise.resolve()
        .then(() => api.previewPurchaseNumber(date))
        .then((number) => {
          if (current) setNumberPreview(`${number} given on save`);
        })
        .catch((cause) => {
          if (current)
            setNumberPreview(
              `Number preview unavailable: ${errorMessage(cause)}`,
            );
        });
      return () => {
        current = false;
      };
    }, [api, form.billDate]);

    // Stock now, display only. The form opens fresh after every save.
    const [stock, setStock] = useState<ItemStockList | null>(null);
    useEffect(() => {
      let current = true;
      void Promise.resolve()
        .then(() => api.itemStock())
        .then((list) => {
          if (current) setStock(list ?? null);
        })
        .catch(() => {
          /* Stock now is optional; purchase entry works without it. */
        });
      return () => {
        current = false;
      };
    }, [api]);

    // Last buy rate and the 5 newest purchase lines per Item.
    const [rates, setRates] = useState<Record<string, ItemPurchaseRates>>({});
    const [rateErrors, setRateErrors] = useState<Record<string, string>>({});
    const ratesAsked = useRef(new Set<string>());
    const loadRates = useCallback(
      (itemId: string) => {
        if (!itemId || ratesAsked.current.has(itemId)) return;
        ratesAsked.current.add(itemId);
        void Promise.resolve()
          .then(() => api.itemPurchaseRates(itemId))
          .then((result) => {
            if (result)
              setRates((current) => ({ ...current, [itemId]: result }));
          })
          .catch((cause) => {
            ratesAsked.current.delete(itemId);
            setRateErrors((current) => ({
              ...current,
              [itemId]: errorMessage(cause),
            }));
          });
      },
      [api],
    );
    useEffect(() => {
      for (const line of form.lines) loadRates(line.itemId);
      // Only the Items of a resumed draft; later choices load on choose.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loadRates]);

    // Supplier To pay (#101), display only, read from Rust on choose.
    const [toPay, setToPay] = useState<{ id: string; paise: string } | null>(
      null,
    );
    useEffect(() => {
      let current = true;
      if (!form.supplierId) return;
      const supplierId = form.supplierId;
      void Promise.resolve()
        .then(() => api.supplierToPay(supplierId))
        .then((result) => {
          if (current && result)
            setToPay({ id: supplierId, paise: result.toPayPaise });
        })
        .catch(() => {
          /* To pay is a hint; purchase entry works without it. */
        });
      return () => {
        current = false;
      };
    }, [api, form.supplierId]);

    const preview = usePurchasePreview(api, form);
    const reportBusy = useCallback(
      (saving: boolean) => onBusy(saving || !!createIntent),
      [onBusy, createIntent],
    );
    const {
      dirty,
      saving,
      error,
      draftStatus,
      markDirty,
      discard,
      flushDraft,
      save,
    } = usePurchasePersistence({
      api,
      form,
      restored: !!initialDraft,
      supplierInput,
      onDirty,
      onBusy: reportBusy,
      onSaved,
    });
    useImperativeHandle(ref, () => ({ discard, flushDraft }), [
      discard,
      flushDraft,
    ]);
    useEffect(() => {
      supplierInput.current?.focus();
    }, []);

    function change(next: Partial<PurchaseForm>) {
      markDirty();
      setForm((current) => ({ ...current, ...next }));
    }
    function updateLine(row: number, next: Partial<PurchaseEditorLine>) {
      markDirty();
      setForm((current) => ({
        ...current,
        lines: current.lines.map((line, index) =>
          index === row ? { ...line, ...next } : line,
        ),
      }));
    }
    function focusItem(row: number) {
      requestAnimationFrame(() =>
        itemInputs.current[row]?.focus({ preventScroll: true }),
      );
    }
    function nextItem(row: number) {
      if (row >= form.lines.length - 1)
        setForm((current) => ({
          ...current,
          lines: [...current.lines, blankPurchaseLine()],
        }));
      focusItem(row + 1);
    }
    function addRow() {
      change({ lines: [...form.lines, blankPurchaseLine()] });
      focusItem(form.lines.length);
    }
    function removeRow(row: number) {
      change({
        lines:
          form.lines.length === 1
            ? [blankPurchaseLine()]
            : form.lines.filter((_, index) => index !== row),
      });
    }
    function chooseItem(row: number, itemId: string) {
      updateLine(row, { itemId });
      loadRates(itemId);
    }
    function applyRate(row: number, rate: PurchaseRateHistory) {
      updateLine(row, {
        rateKind: rate.rateKind,
        rate: rupees(rate.ratePaise),
      });
    }
    function restoreCreateFocus(event: Event) {
      event.preventDefault();
      const target = createFocus.current;
      createFocus.current = null;
      if (target?.isConnected) target.focus();
    }

    usePurchaseShortcuts({
      save,
      onBack: onCancel,
      saving,
      supplierInput,
      dialogOpen: !!createIntent || help,
      setHelp,
    });

    return (
      <div
        className="invoice-workspace purchase-workspace"
        role="region"
        aria-label="New Purchase"
      >
        <PurchaseHeading
          draftStatus={draftStatus}
          saving={saving}
          numberPreview={numberPreview}
          workspaceControls={workspaceControls}
          onHelp={() => setHelp(true)}
        />
        {notice && (
          <p className="purchase-notice" role="status">
            {notice}
          </p>
        )}
        <ErrorBanner message={error} />
        <div className="invoice-entry-layout">
          <div className="invoice-entry-main">
            <PurchaseHeader
              form={form}
              parties={parties}
              saving={saving}
              toPay={toPay?.id === form.supplierId ? toPay.paise : null}
              supplierInput={supplierInput}
              billNoInput={billNoInput}
              onChange={change}
              onSupplierChosen={() =>
                billNoInput.current?.focus({ preventScroll: true })
              }
              onBillNoEnter={() =>
                itemInputs.current[0]?.focus({ preventScroll: true })
              }
              onAddSupplier={(initialName) => {
                createFocus.current = supplierInput.current;
                setCreateIntent({ kind: 'supplier', initialName });
              }}
            />
            <PurchaseLines
              lines={form.lines}
              items={items}
              stock={stock}
              lineByRow={preview.lineByRow}
              rates={rates}
              rateErrors={rateErrors}
              saving={saving}
              itemInputs={itemInputs}
              packsInputs={packsInputs}
              onChooseItem={chooseItem}
              onAddItem={(row, initialName) => {
                createFocus.current = itemInputs.current[row];
                setCreateIntent({ kind: 'item', initialName, row });
              }}
              onLoadRates={loadRates}
              onUpdateLine={updateLine}
              onUseRate={applyRate}
              onNextItem={nextItem}
              onRemoveRow={removeRow}
              onAddRow={addRow}
            />
          </div>
          <PurchaseTotalsCard
            form={form}
            totals={preview.totals}
            error={preview.error}
            pending={preview.pending}
            dirty={dirty}
            saving={saving}
            onChange={change}
          />
        </div>
        <PurchaseActions
          dirty={dirty}
          saving={saving}
          total={preview.totals?.totalPaise ?? null}
          onCancel={onCancel}
          onSave={save}
        />
        <PartyDialog
          open={createIntent?.kind === 'supplier'}
          initialName={createIntent?.initialName}
          onClose={() => setCreateIntent(null)}
          onCloseAutoFocus={restoreCreateFocus}
          api={api}
          existing={parties}
          typeOptions={PURCHASE_PARTY_TYPES}
          onCreated={(created) => {
            onParty(created);
            change({ supplierId: created.id });
            createFocus.current = billNoInput.current;
          }}
        />
        <ItemDialog
          open={createIntent?.kind === 'item'}
          initialName={createIntent?.initialName}
          onClose={() => setCreateIntent(null)}
          onCloseAutoFocus={restoreCreateFocus}
          api={api}
          existing={items}
          onCreated={(created) => {
            if (createIntent?.kind !== 'item') return;
            onItem(created);
            chooseItem(createIntent.row, created.id);
            createFocus.current = packsInputs.current[createIntent.row];
          }}
        />
        <PurchaseKeysHelp open={help} onOpenChange={setHelp} />
      </div>
    );
  },
);
