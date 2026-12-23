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
import { TextArea } from '../../components/FormControls';
import { Field } from '../../components/ui';
import { PartyDialog, ItemDialog } from '../masters/MasterDialogs';
import { futureDateWarning } from '../../lib/futureDate';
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
import {
  findProblems,
  withoutProblems,
  withoutRow,
  type InvoiceProblems,
} from './invoiceProblems';
import { invoiceSnapshot } from './invoiceSnapshot';
import { useInvoicePersistence } from './useInvoicePersistence';
import { useInvoiceAmendment } from './useInvoiceAmendment';
import { useEntryBars } from '../../components/useEntryBars';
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
  /** The bill saved just before this empty form, for the Save bar. */
  lastSaved?: string | null;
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
      lastSaved = null,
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
    const [numberPreview, setNumberPreview] = useState(
      'Bill no. given on save',
    );
    useEffect(() => {
      if (editingInvoice) return;
      let current = true;
      let date: string;
      try {
        date = parseDisplayDate(invoiceDate);
      } catch {
        setNumberPreview('Check the bill date to see the bill no.');
        return;
      }
      setNumberPreview('Next bill no. …');
      void api
        .previewInvoiceNumber(date)
        .then((preview) => {
          if (current) setNumberPreview(`Next bill no. ${preview.nextNumber}`);
        })
        .catch((cause) => {
          if (current)
            setNumberPreview(
              `Cannot show the next bill no.: ${errorMessage(cause)}`,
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
    // Red text under the fields, found by the last refused save (#135).
    const [problems, setProblems] = useState<InvoiceProblems>({});
    const [marked, setMarked] = useState(false);
    const [refusals, setRefusals] = useState(0);
    const workspace = useRef<HTMLDivElement>(null);
    // The field in use, also while a dialog is open or a save locks the fields.
    const lastField = useRef<HTMLElement | null>(null);
    const savingToPrint = useRef(false);
    const showProblems = useCallback(() => {
      const found = findProblems(
        {
          partyId,
          invoiceDate,
          dueDate,
          lines,
          discountKind,
          discount,
          received,
        },
        items,
        editingInvoice ? reason : undefined,
      );
      setProblems(found);
      setMarked(Object.keys(found).length > 0);
      setRefusals((count) => count + 1);
    }, [
      partyId,
      invoiceDate,
      dueDate,
      lines,
      discountKind,
      discount,
      received,
      items,
      editingInvoice,
      reason,
    ]);
    const firstMistake = () =>
      workspace.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    useEffect(() => {
      if (refusals) firstMistake()?.focus();
    }, [refusals]);
    // Once all the red fields are changed, no old message stays.
    const messages = Object.values(problems);
    const problemText =
      messages.length > 1 ? 'Check the fields in red.' : (messages[0] ?? null);
    const fixed = (match: (field: string) => boolean) =>
      setProblems((current) => withoutProblems(current, match));
    const creation = useInvoicePersistence({
      enabled: !editingInvoice,
      api,
      restored: !!initialDraft,
      restoredLabel: draftLabel,
      inputSnapshot,
      previewError,
      onRefused: showProblems,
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
      save: sendBill,
    } = editingInvoice ? amendment : creation;
    const save = useCallback(
      (print: boolean) => {
        setProblems({});
        setMarked(false);
        return sendBill(print);
      },
      [sendBill],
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
      if (editingInvoice) reasonInput.current?.focus();
      else partyInput.current?.focus();
    }, [editingInvoice]);
    const updateLine = (index: number, change: Partial<EditorLine>) => {
      markDirty();
      fixed(
        (field) =>
          /^(items|discount|received)$/.test(field) ||
          field.endsWith(`-${index}`),
      );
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
      fixed((field) => field === 'party');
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
      fixed((field) => /^(discount|received)$/.test(field));
      setProblems((current) => withoutRow(current, index));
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
    useEntryBars(workspace);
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
        ref={workspace}
        className="invoice-workspace"
        onFocusCapture={(event) => {
          // React also sends the focus of the dialogs opened from here.
          if (event.currentTarget.contains(event.target))
            lastField.current = event.target;
        }}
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
              ? `${editingInvoice.invoiceNumber} · Version ${editingInvoice.revision}`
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
        {editingInvoice && (
          <div className="invoice-edit-reason card">
            <p>
              Invoice number and Party cannot change. The earlier version stays
              saved.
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
            <InvoiceMetadata
              fixedPartyName={editingInvoice?.partyName}
              parties={parties}
              partyId={partyId}
              invoiceDate={invoiceDate}
              dueDate={dueDate}
              saving={saving}
              problems={problems}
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
                fixed((field) => field.endsWith('Date'));
                setInvoiceDate(value);
              }}
              onDueDateChange={(value) => {
                markDirty();
                fixed((field) => field === 'dueDate');
                setDueDate(value);
              }}
              onDatesDone={() =>
                itemInputs.current[0]?.focus({ preventScroll: true })
              }
            >
              {partyId && !editingInvoice && (
                <PartyHistory
                  key={partyId}
                  api={api}
                  partyId={partyId}
                  collapsible={!!workspaceControls}
                />
              )}
            </InvoiceMetadata>
            <InvoiceLines
              manualRateHistory={!!editingInvoice}
              entryColumns={entryColumns}
              lines={lines}
              items={items}
              stock={stock}
              preview={preview}
              saving={saving}
              problems={problems}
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
          </div>
          <div className="invoice-side">
            <InvoiceSummary
              editing={!!editingInvoice}
              discountKind={discountKind}
              discount={discount}
              received={received}
              paymentMethod={paymentMethod}
              preview={preview}
              previewError={previewError}
              problems={problems}
              dirty={dirty}
              saving={saving}
              onDiscountKindChange={(value) => {
                markDirty();
                fixed((field) => /^(discount|received)$/.test(field));
                setDiscountKind(value);
                setDiscount('0.00');
              }}
              onDiscountChange={(value) => {
                markDirty();
                fixed((field) => /^(discount|received)$/.test(field));
                setDiscount(value);
              }}
              onReceivedChange={(value) => {
                markDirty();
                fixed((field) => field === 'received');
                setReceived(value);
              }}
              onPaymentMethodChange={(value) => {
                markDirty();
                setPaymentMethod(value);
              }}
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
        </div>
        <InvoiceActions
          editing={!!editingInvoice}
          draftStatus={draftStatus}
          dirty={dirty}
          saving={saving}
          problem={marked ? problemText : error}
          warning={futureDateWarning(invoiceDate)}
          lastSaved={lastSaved}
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
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const field = savingToPrint.current ? firstMistake() : null;
            savingToPrint.current = false;
            (field ?? lastField.current)?.focus();
          }}
          onConfirm={() => {
            savingToPrint.current = true;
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
