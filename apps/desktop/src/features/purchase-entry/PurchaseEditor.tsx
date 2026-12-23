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
import { TextArea } from '../../components/FormControls';
import { Field } from '../../components/ui';
import { withoutProblems, withoutRow } from '../../lib/fieldProblems';
import { futureDateWarning } from '../../lib/futureDate';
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
  formFromBill,
  formFromDraft,
  type PurchaseEditorLine,
  type PurchaseForm,
} from './purchaseModel';
import {
  findPurchaseProblems,
  type PurchaseProblems,
} from './purchaseProblems';
import { usePurchaseAmendment } from './usePurchaseAmendment';
import { usePurchasePersistence } from './usePurchasePersistence';
import { usePurchasePreview } from './usePurchasePreview';
import { useEntryBars } from '../../components/useEntryBars';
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
  /** Edit Purchase (#99): the saved bill to amend with a reason. */
  editingBill?: PurchaseBill;
  /** The purchase saved just before this empty form, for the Save bar. */
  lastSaved?: string | null;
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

/**
 * New Purchase entry (#98) and Edit Purchase (#99). Rust previews and saves
 * every amount. Editing keeps the supplier and has no draft or number.
 */
export const PurchaseEditor = forwardRef<PurchaseEditorHandle, Props>(
  function PurchaseEditor(
    {
      api,
      parties,
      items,
      initialDraft,
      editingBill,
      lastSaved = null,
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
      editingBill
        ? formFromBill(editingBill)
        : initialDraft
          ? formFromDraft(initialDraft)
          : blankPurchaseForm(),
    );
    const [reason, setReason] = useState('');
    const reasonInput = useRef<HTMLTextAreaElement | null>(null);
    const [createIntent, setCreateIntent] = useState<CreateIntent | null>(null);
    const createFocus = useRef<HTMLElement | null>(null);
    const [help, setHelp] = useState(false);
    const supplierInput = useRef<HTMLInputElement | null>(null);
    const billNoInput = useRef<HTMLInputElement | null>(null);
    const itemInputs = useRef<(HTMLInputElement | null)[]>([]);
    const packsInputs = useRef<(HTMLInputElement | null)[]>([]);

    // Indicative number only; Rust takes the real one on save.
    const [numberPreview, setNumberPreview] = useState(
      editingBill
        ? `${editingBill.purchaseNumber} · Version ${editingBill.revision}`
        : 'Purchase no. given on save',
    );
    useEffect(() => {
      if (editingBill) return;
      let date: string;
      try {
        date = parseDisplayDate(form.billDate);
      } catch {
        setNumberPreview('Check the bill date to see the purchase no.');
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
              `Cannot show the next purchase no.: ${errorMessage(cause)}`,
            );
        });
      return () => {
        current = false;
      };
    }, [api, form.billDate, editingBill]);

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
    // Red text under the fields, found by the last refused save (#136).
    const [problems, setProblems] = useState<PurchaseProblems>({});
    const [marked, setMarked] = useState(false);
    const [refusals, setRefusals] = useState(0);
    const workspace = useRef<HTMLDivElement>(null);
    // The field in use, also while a save locks the fields.
    const lastField = useRef<HTMLElement | null>(null);
    const showProblems = useCallback(
      (refusal: string) => {
        const found = findPurchaseProblems(
          form,
          items,
          refusal,
          editingBill ? reason : undefined,
        );
        setProblems(found);
        setMarked(Object.keys(found).length > 0);
        setRefusals((count) => count + 1);
      },
      [form, items, editingBill, reason],
    );
    useEffect(() => {
      if (refusals)
        workspace.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
          ?.focus();
    }, [refusals]);
    // Once all the red fields are changed, no old message stays.
    const messages = Object.values(problems);
    const problemText =
      messages.length > 1 ? 'Check the fields in red.' : (messages[0] ?? null);
    const showRefusal = !marked || (!!problems.supplierBillNo && !messages[1]);
    const fixed = (match: (field: string) => boolean) =>
      setProblems((current) => withoutProblems(current, match));
    const creation = usePurchasePersistence({
      api,
      form,
      restored: !editingBill && !!initialDraft,
      onRefused: showProblems,
      onDirty,
      onBusy: reportBusy,
      onSaved,
      enabled: !editingBill,
    });
    const amendment = usePurchaseAmendment({
      api,
      bill: editingBill,
      form,
      reason,
      onRefused: showProblems,
      onDirty,
      onBusy: reportBusy,
      onSaved,
    });
    const {
      dirty,
      saving,
      error,
      draftStatus,
      markDirty,
      discard,
      flushDraft,
    } = editingBill ? amendment : creation;
    // An edit has no Save & New: F9 saves the edit like F8.
    const createSave = creation.save;
    const amendSave = amendment.save;
    const save = useCallback(
      (andNew: boolean) => {
        setProblems({});
        setMarked(false);
        return editingBill ? amendSave(false) : createSave(andNew);
      },
      [editingBill, amendSave, createSave],
    );
    // The fields are locked while saving; the one in use gets the focus back.
    useEffect(() => {
      if (error && !saving && document.activeElement === document.body)
        lastField.current?.focus();
    }, [error, saving]);
    useImperativeHandle(ref, () => ({ discard, flushDraft }), [
      discard,
      flushDraft,
    ]);
    useEffect(() => {
      if (editingBill) reasonInput.current?.focus();
      else supplierInput.current?.focus();
      // Focus once when the form opens.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    function change(next: Partial<PurchaseForm>) {
      markDirty();
      fixed(
        (field) =>
          field in next ||
          (field === 'supplier' && 'supplierId' in next) ||
          (field === 'dueDate' && 'billDate' in next) ||
          (field === 'supplierBillNo' && 'supplierId' in next) ||
          (field === 'discount' && 'discountKind' in next) ||
          // These are compared with the total, which changes with the others.
          (field === 'paidNow' &&
            ['discount', 'otherCharges', 'roundOff'].some(
              (name) => name in next,
            )),
      );
      setForm((current) => ({ ...current, ...next }));
    }
    function updateLine(row: number, next: Partial<PurchaseEditorLine>) {
      markDirty();
      fixed(
        (field) =>
          /^(items|discount|paidNow)$/.test(field) || field.endsWith(`-${row}`),
      );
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
      fixed((field) => /^(discount|paidNow)$/.test(field));
      setProblems((current) => withoutRow(current, row));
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

    useEntryBars(workspace);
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
        ref={workspace}
        className="invoice-workspace purchase-workspace"
        onFocusCapture={(event) => {
          // React also sends the focus of the dialogs opened from here.
          if (event.currentTarget.contains(event.target))
            lastField.current = event.target;
        }}
        role="region"
        aria-label={editingBill ? 'Edit Purchase' : 'New Purchase'}
      >
        <PurchaseHeading
          title={editingBill ? 'Edit Purchase' : 'New Purchase'}
          draftStatus={draftStatus}
          saving={saving}
          numberPreview={numberPreview}
          workspaceControls={workspaceControls}
          onHelp={() => setHelp(true)}
        />
        {editingBill && (
          <div className="invoice-edit-reason card purchase-edit-reason">
            <p>
              Purchase number and Supplier cannot change. The earlier version
              stays saved, and stock changes with this edit.
            </p>
            <Field label="Reason for changes" required error={problems.reason}>
              <TextArea
                ref={reasonInput}
                rows={1}
                maxLength={1000}
                value={reason}
                disabled={saving}
                onChange={(event) => {
                  markDirty();
                  fixed((field) => field === 'reason');
                  setReason(event.target.value);
                }}
              />
            </Field>
          </div>
        )}
        <div className="invoice-entry-layout">
          <div className="invoice-entry-main">
            <PurchaseHeader
              form={form}
              parties={parties}
              saving={saving}
              problems={problems}
              fixedSupplierName={editingBill?.supplierName}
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
              problems={problems}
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
          <div className="invoice-side">
            <PurchaseTotalsCard
              form={form}
              totals={preview.totals}
              error={preview.error}
              pending={preview.pending}
              problems={problems}
              dirty={dirty}
              saving={saving}
              editing={!!editingBill}
              onChange={change}
            />
            <div className="invoice-notes card">
              <Field label="Notes (optional)">
                <TextArea
                  rows={2}
                  maxLength={2000}
                  value={form.notes}
                  onChange={(event) => change({ notes: event.target.value })}
                  disabled={saving}
                />
              </Field>
            </div>
          </div>
        </div>
        <PurchaseActions
          editing={!!editingBill}
          dirty={dirty}
          saving={saving}
          problem={showRefusal ? error : problemText}
          warning={futureDateWarning(form.billDate)}
          lastSaved={lastSaved}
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
