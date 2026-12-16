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
  Invoice,
  InvoiceInput,
  Item,
  ItemStockList,
  Party,
} from '../../../../../packages/contracts';
import { PartyHistory } from './PartyHistory';
import { ErrorBanner, Field } from '../../components/ui';
import { PartyDialog, ItemDialog } from '../masters/MasterDialogs';
import { SALE_PARTY_TYPES } from '../../lib/partyType';
import {
  blankLine,
  clientPreview,
  displayDate,
  errorMessage,
  fromDraft,
  parseDisplayDate,
  rupees,
  todayInIndia,
  type EditorLine,
} from '../../lib/money';
import {
  InvoiceActions,
  InvoiceHeading,
  InvoiceKeyboardHelp,
  InvoicePrintConfirmation,
} from './InvoiceEditorChrome';
import { InvoiceMetadata } from './InvoiceMetadata';
import { InvoiceLines } from './InvoiceLines';
import { InvoiceNotes, InvoiceSummary } from './InvoiceSummary';
import { invoiceSnapshot } from './invoiceSnapshot';
import { useInvoicePersistence } from './useInvoicePersistence';
import { useInvoiceAmendment } from './useInvoiceAmendment';
import { useInvoiceShortcuts } from './useInvoiceShortcuts';
import { useLastRate } from './useLastRate';
import { savedStockWarning, stockNow } from './stockHint';

export interface EditorHandle {
  discard: () => Promise<void>;
  flushDraft: () => Promise<void>;
}
interface Props {
  api: BillingApi;
  parties: Party[];
  items: Item[];
  initialDraft: InvoiceInput | null;
  /** Status text when initialDraft is a copy rather than a saved draft. */
  draftLabel?: string;
  editingInvoice?: Invoice;
  workspaceControls?: ReactNode;
  entryColumns?: 'STANDARD' | 'DETAILS';
  numberingRevision?: number;
  onSettings?: (invoiceDate: string) => void;
  onParty: (party: Party) => void;
  onItem: (item: Item) => void;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
  onSaved: (invoice: Invoice, print: boolean, warning?: string) => void;
  onCancel: () => void;
  onPrintSaved?: () => void;
}
type CreateIntent =
  | { kind: 'party'; initialName: string }
  | { kind: 'item'; initialName: string; row: number };
export const InvoiceEditor = forwardRef<EditorHandle, Props>(
  function InvoiceEditor(
    {
      api,
      parties,
      items,
      initialDraft,
      draftLabel,
      editingInvoice,
      workspaceControls,
      entryColumns,
      numberingRevision = 0,
      onSettings,
      onParty,
      onItem,
      onDirty,
      onBusy,
      onSaved,
      onCancel,
      onPrintSaved,
    },
    ref,
  ) {
    // Seed once per editor mount. Saved prices and Item IDs never consult last rates.
    const [seed] = useState<InvoiceInput | null>(() =>
      editingInvoice
        ? {
            idempotencyKey: crypto.randomUUID(),
            partyId: editingInvoice.partyId,
            invoiceDate: editingInvoice.invoiceDate,
            dueDate: editingInvoice.dueDate,
            notes: editingInvoice.notes,
            lines: editingInvoice.lines.map(
              ({ itemId, packs, qty, ratePaise }) => ({
                itemId,
                packs,
                qty,
                ratePaise,
              }),
            ),
            discount: { kind: 'AMOUNT', value: editingInvoice.discountPaise },
            receivedPaise: '0',
            paymentMethod: 'Cash',
          }
        : initialDraft,
    );
    const [reason, setReason] = useState('');
    const [key] = useState(() => seed?.idempotencyKey ?? crypto.randomUUID());
    const [partyId, setPartyId] = useState(seed?.partyId ?? '');
    const [invoiceDate, setInvoiceDate] = useState(
      seed?.editorState?.invoiceDate ??
        displayDate(seed?.invoiceDate ?? todayInIndia()),
    );
    const [dueDate, setDueDate] = useState(
      seed?.editorState?.dueDate ??
        (seed?.dueDate ? displayDate(seed.dueDate) : ''),
    );
    const [notes, setNotes] = useState(seed?.notes ?? '');
    const [lines, setLines] = useState<EditorLine[]>(() =>
      seed ? fromDraft(seed) : [blankLine()],
    );
    const [discountKind, setDiscountKind] = useState<'AMOUNT' | 'PERCENT'>(
      seed?.discount.kind ?? 'AMOUNT',
    );
    const [discount, setDiscount] = useState(
      seed?.editorState?.discount ??
        (seed
          ? seed.discount.kind === 'AMOUNT'
            ? rupees(seed.discount.value)
            : seed.discount.value
          : '0.00'),
    );
    const [received, setReceived] = useState(
      seed?.editorState?.received ??
        (seed ? rupees(seed.receivedPaise) : '0.00'),
    );
    const [paymentMethod, setPaymentMethod] = useState<
      InvoiceInput['paymentMethod']
    >(seed?.paymentMethod ?? 'Cash');
    const [createIntent, setCreateIntent] = useState<CreateIntent | null>(null);
    const createFocus = useRef<HTMLElement | null>(null);
    const [help, setHelp] = useState(false);
    const [confirmPrint, setConfirmPrint] = useState(false);
    const [numberPreview, setNumberPreview] = useState('Number on save');
    useEffect(() => {
      if (editingInvoice) return;
      let current = true;
      let date: string;
      try {
        date = parseDisplayDate(invoiceDate);
      } catch {
        setNumberPreview('Number preview needs a valid bill date');
        return;
      }
      setNumberPreview('Loading number preview…');
      void api
        .previewInvoiceNumber(date)
        .then((preview) => {
          if (current)
            setNumberPreview(
              `${preview.mode === 'XL_FY' ? 'FY' : 'Continuous'} · ${preview.nextNumber} (indicative)`,
            );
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
    }, [api, invoiceDate, numberingRevision, editingInvoice]);
    // Stock now for display only (New Sale). Read once when the editor opens;
    // the editor opens fresh after every save, so that is also the refresh.
    const [stockList, setStockList] = useState<ItemStockList | null>(null);
    useEffect(() => {
      if (editingInvoice) return;
      let current = true;
      void Promise.resolve()
        .then(() => api.itemStock())
        .then((list) => {
          if (current) setStockList(list ?? null);
        })
        .catch(() => {
          /* Stock hints are optional; billing works without them. */
        });
      return () => {
        current = false;
      };
    }, [api, editingInvoice]);
    let billDate: string | null = null;
    try {
      billDate = parseDisplayDate(invoiceDate);
    } catch {
      /* No stock hint until the bill date is valid. */
    }
    const stock = editingInvoice ? null : stockNow(stockList, billDate);
    const stockStarted = !editingInvoice && !!stockList?.startDate;
    const stockWarning = useCallback(
      (invoiceId: string) => savedStockWarning(api, invoiceId),
      [api],
    );
    const partyInput = useRef<HTMLInputElement | null>(null);
    const reasonInput = useRef<HTMLTextAreaElement | null>(null);
    const itemInputs = useRef<(HTMLInputElement | null)[]>([]);
    const packsInputs = useRef<(HTMLInputElement | null)[]>([]);
    const inputSnapshot = useCallback(
      (includeEmpty = false): InvoiceInput =>
        invoiceSnapshot(
          {
            key,
            partyId,
            invoiceDate,
            dueDate,
            notes,
            lines,
            discountKind,
            discount,
            received,
            paymentMethod,
          },
          includeEmpty,
        ),
      [
        key,
        partyId,
        invoiceDate,
        dueDate,
        notes,
        lines,
        discountKind,
        discount,
        received,
        paymentMethod,
      ],
    );
    let preview: ReturnType<typeof clientPreview> | null = null;
    let previewError: string | null = null;
    try {
      preview = clientPreview(lines, items, discountKind, discount, received);
    } catch (cause) {
      previewError = errorMessage(cause);
    }
    const reportBusy = useCallback(
      (saving: boolean) => onBusy(saving || !!createIntent),
      [onBusy, createIntent],
    );
    const creation = useInvoicePersistence({
      enabled: !editingInvoice,
      api,
      restored: !!initialDraft,
      restoredLabel: draftLabel,
      inputSnapshot,
      partyId,
      previewError,
      partyInput,
      onDirty,
      onBusy: reportBusy,
      onSaved,
      stockWarning: stockStarted ? stockWarning : undefined,
    });
    const amendment = useInvoiceAmendment({
      api,
      invoice: editingInvoice,
      reason,
      inputSnapshot,
      previewError,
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
      save,
    } = editingInvoice ? amendment : creation;
    useImperativeHandle(ref, () => ({ discard, flushDraft }), [
      discard,
      flushDraft,
    ]);
    useEffect(() => {
      if (editingInvoice) reasonInput.current?.focus();
      else partyInput.current?.focus();
    }, [editingInvoice]);
    const updateLine = (index: number, change: Partial<EditorLine>) => {
      markDirty();
      setLines((current) =>
        current.map((line, row) =>
          row === index ? { ...line, ...change } : line,
        ),
      );
    };
    const {
      rateHistory,
      loadRateHistory,
      chooseItem,
      changeRate,
      clearLastRates,
    } = useLastRate({
      api,
      items,
      partyId,
      updateLine,
      setLines,
      automaticRate: !editingInvoice,
    });
    function selectParty(id: string) {
      clearLastRates();
      setPartyId(id);
      markDirty();
    }
    function focusNextItem(index: number) {
      if (index >= lines.length - 1) {
        setLines((current) => [...current, blankLine()]);
      }
      requestAnimationFrame(() =>
        itemInputs.current[index + 1]?.focus({ preventScroll: true }),
      );
    }
    function removeRow(index: number) {
      markDirty();
      setLines((current) =>
        current.length === 1
          ? [blankLine()]
          : current.filter((_, row) => row !== index),
      );
      clearLastRates();
    }
    function addRow() {
      markDirty();
      setLines((current) => [...current, blankLine()]);
      requestAnimationFrame(() =>
        itemInputs.current[lines.length]?.focus({ preventScroll: true }),
      );
    }
    function restoreCreateFocus(event: Event) {
      event.preventDefault();
      const target = createFocus.current;
      createFocus.current = null;
      if (target?.isConnected) target.focus();
    }
    useInvoiceShortcuts({
      save,
      onPrint: () => {
        if (editingInvoice && !dirty && onPrintSaved) onPrintSaved();
        else setConfirmPrint(true);
      },
      onBack: onCancel,
      editing: !!editingInvoice,
      saving,
      partyInput,
      partyDialog: createIntent?.kind === 'party',
      itemDialog: createIntent?.kind === 'item',
      help,
      setHelp,
    });
    return (
      <div
        className="invoice-workspace"
        role={editingInvoice ? 'region' : undefined}
        aria-label={editingInvoice ? 'Edit Invoice' : undefined}
      >
        <InvoiceHeading
          editing={!!editingInvoice}
          onHelp={() => setHelp(true)}
          workspaceControls={workspaceControls}
          draftStatus={draftStatus}
          saving={saving}
          numberPreview={
            editingInvoice
              ? `${editingInvoice.invoiceNumber} · Revision ${editingInvoice.revision}`
              : numberPreview
          }
          onSettings={
            onSettings && !editingInvoice
              ? () => {
                  let date = todayInIndia();
                  try {
                    date = parseDisplayDate(invoiceDate);
                  } catch {
                    /* Use today's preview until the bill date is valid. */
                  }
                  onSettings(date);
                }
              : undefined
          }
        />
        <ErrorBanner message={error} />
        {editingInvoice && (
          <div className="invoice-edit-reason card">
            <p>
              Invoice number and Party cannot change. The earlier version stays
              saved.
            </p>
            <Field label="Reason for changes">
              <textarea
                ref={reasonInput}
                rows={1}
                required
                maxLength={1000}
                value={reason}
                disabled={saving}
                onChange={(event) => {
                  markDirty();
                  setReason(event.target.value);
                }}
              />
            </Field>
          </div>
        )}
        <div className="invoice-entry-layout">
          <div className="invoice-entry-main">
            <InvoiceMetadata
              fixedPartyName={editingInvoice?.partyName}
              parties={parties}
              partyId={partyId}
              invoiceDate={invoiceDate}
              dueDate={dueDate}
              saving={saving}
              partyInput={partyInput}
              onPartyChange={selectParty}
              onPartyChosen={() =>
                itemInputs.current[0]?.focus({ preventScroll: true })
              }
              onAddParty={(initialName) => {
                createFocus.current = partyInput.current;
                setCreateIntent({ kind: 'party', initialName });
              }}
              onInvoiceDateChange={(value) => {
                markDirty();
                setInvoiceDate(value);
              }}
              onDueDateChange={(value) => {
                markDirty();
                setDueDate(value);
              }}
            />
            {partyId && !editingInvoice && (
              <PartyHistory
                key={partyId}
                api={api}
                partyId={partyId}
                collapsible={!!workspaceControls}
              />
            )}
            <InvoiceLines
              manualRateHistory={!!editingInvoice}
              entryColumns={entryColumns}
              lines={lines}
              items={items}
              stock={stock}
              preview={preview}
              saving={saving}
              rateHistory={rateHistory}
              historyKey={partyId}
              onLoadRateHistory={loadRateHistory}
              itemInputs={itemInputs}
              packsInputs={packsInputs}
              onChooseItem={chooseItem}
              onAddItem={(row, initialName) => {
                createFocus.current = itemInputs.current[row];
                setCreateIntent({ kind: 'item', initialName, row });
              }}
              onUpdateLine={updateLine}
              onRateChange={changeRate}
              onNextItem={focusNextItem}
              onRemoveRow={removeRow}
              onAddRow={addRow}
            />
            <InvoiceNotes
              notes={notes}
              saving={saving}
              onNotesChange={(value) => {
                markDirty();
                setNotes(value);
              }}
            />
          </div>
          <InvoiceSummary
            editing={!!editingInvoice}
            discountKind={discountKind}
            discount={discount}
            received={received}
            paymentMethod={paymentMethod}
            preview={preview}
            previewError={previewError}
            dirty={dirty}
            saving={saving}
            onDiscountKindChange={(value) => {
              markDirty();
              setDiscountKind(value);
              setDiscount('0.00');
            }}
            onDiscountChange={(value) => {
              markDirty();
              setDiscount(value);
            }}
            onReceivedChange={(value) => {
              markDirty();
              setReceived(value);
            }}
            onPaymentMethodChange={(value) => {
              markDirty();
              setPaymentMethod(value);
            }}
          />
        </div>
        <InvoiceActions
          editing={!!editingInvoice}
          draftStatus={draftStatus}
          dirty={dirty}
          saving={saving}
          onCancel={onCancel}
          onSave={save}
          compactTotals={workspaceControls ? preview : undefined}
        />
        <PartyDialog
          open={createIntent?.kind === 'party'}
          initialName={createIntent?.initialName}
          onClose={() => setCreateIntent(null)}
          onCloseAutoFocus={restoreCreateFocus}
          api={api}
          existing={parties}
          typeOptions={SALE_PARTY_TYPES}
          onCreated={(created) => {
            onParty(created);
            selectParty(created.id);
            createFocus.current = itemInputs.current[0];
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
            updateLine(createIntent.row, {
              itemId: created.id,
              rate: rupees(created.saleRatePaise),
            });
            createFocus.current = packsInputs.current[createIntent.row];
          }}
        />
        <InvoicePrintConfirmation
          editing={!!editingInvoice}
          open={confirmPrint}
          onOpenChange={setConfirmPrint}
          onConfirm={() => {
            setConfirmPrint(false);
            void save(true);
          }}
        />
        <InvoiceKeyboardHelp
          editing={!!editingInvoice}
          open={help}
          onOpenChange={setHelp}
        />
      </div>
    );
  },
);
