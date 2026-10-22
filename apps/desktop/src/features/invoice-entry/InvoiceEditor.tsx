import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type {
  BillingApi,
  Invoice,
  InvoiceInput,
  Item,
  Party,
} from '../../../../../packages/contracts';
import { PartyHistory } from './PartyHistory';
import { ErrorBanner } from '../../components/ui';
import { PartyDialog, ItemDialog } from '../masters/MasterDialogs';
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
} from './InvoiceEditorChrome';
import { InvoiceMetadata } from './InvoiceMetadata';
import { InvoiceLines } from './InvoiceLines';
import { InvoiceNotes, InvoiceSummary } from './InvoiceSummary';
import { invoiceSnapshot } from './invoiceSnapshot';
import { useInvoicePersistence } from './useInvoicePersistence';
import { useInvoiceShortcuts } from './useInvoiceShortcuts';
import { useLastRate } from './useLastRate';

export interface EditorHandle {
  discard: () => Promise<void>;
  flushDraft: () => Promise<void>;
}
interface Props {
  api: BillingApi;
  parties: Party[];
  items: Item[];
  initialDraft: InvoiceInput | null;
  entryColumns?: 'STANDARD' | 'DETAILS';
  numberingRevision?: number;
  onSettings?: (invoiceDate: string) => void;
  onParty: (party: Party) => void;
  onItem: (item: Item) => void;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
  onSaved: (invoice: Invoice, print: boolean, warning?: string) => void;
  onCancel: () => void;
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
      entryColumns,
      numberingRevision = 0,
      onSettings,
      onParty,
      onItem,
      onDirty,
      onBusy,
      onSaved,
      onCancel,
    },
    ref,
  ) {
    const [key] = useState(
      () => initialDraft?.idempotencyKey ?? crypto.randomUUID(),
    );
    const [partyId, setPartyId] = useState(initialDraft?.partyId ?? '');
    const [invoiceDate, setInvoiceDate] = useState(
      initialDraft?.editorState?.invoiceDate ??
        displayDate(initialDraft?.invoiceDate ?? todayInIndia()),
    );
    const [dueDate, setDueDate] = useState(
      initialDraft?.editorState?.dueDate ??
        (initialDraft?.dueDate ? displayDate(initialDraft.dueDate) : ''),
    );
    const [notes, setNotes] = useState(initialDraft?.notes ?? '');
    const [lines, setLines] = useState<EditorLine[]>(() =>
      initialDraft ? fromDraft(initialDraft) : [blankLine()],
    );
    const [discountKind, setDiscountKind] = useState<'AMOUNT' | 'PERCENT'>(
      initialDraft?.discount.kind ?? 'AMOUNT',
    );
    const [discount, setDiscount] = useState(
      initialDraft?.editorState?.discount ??
        (initialDraft
          ? initialDraft.discount.kind === 'AMOUNT'
            ? rupees(initialDraft.discount.value)
            : initialDraft.discount.value
          : '0.00'),
    );
    const [received, setReceived] = useState(
      initialDraft?.editorState?.received ??
        (initialDraft ? rupees(initialDraft.receivedPaise) : '0.00'),
    );
    const [paymentMethod, setPaymentMethod] = useState<
      InvoiceInput['paymentMethod']
    >(initialDraft?.paymentMethod ?? 'Cash');
    const [createIntent, setCreateIntent] = useState<CreateIntent | null>(null);
    const createFocus = useRef<HTMLElement | null>(null);
    const [help, setHelp] = useState(false);
    const [numberPreview, setNumberPreview] = useState('Number on save');
    useEffect(() => {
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
    }, [api, invoiceDate, numberingRevision]);
    const partyInput = useRef<HTMLInputElement | null>(null);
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
    const {
      dirty,
      saving,
      error,
      draftStatus,
      markDirty,
      discard,
      flushDraft,
      save,
    } = useInvoicePersistence({
      api,
      restored: !!initialDraft,
      inputSnapshot,
      partyId,
      previewError,
      partyInput,
      onDirty,
      onBusy,
      onSaved,
    });
    useImperativeHandle(ref, () => ({ discard, flushDraft }), [
      discard,
      flushDraft,
    ]);
    useEffect(() => {
      partyInput.current?.focus();
    }, []);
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
    } = useLastRate({ api, items, partyId, updateLine, setLines });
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
      partyInput,
      partyDialog: createIntent?.kind === 'party',
      itemDialog: createIntent?.kind === 'item',
      help,
      setHelp,
    });
    return (
      <div className="invoice-workspace">
        <InvoiceHeading
          onHelp={() => setHelp(true)}
          draftStatus={draftStatus}
          saving={saving}
          numberPreview={numberPreview}
          onSettings={
            onSettings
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
        <div className="invoice-entry-layout">
          <div className="invoice-entry-main">
            <InvoiceMetadata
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
            {partyId && (
              <PartyHistory key={partyId} api={api} partyId={partyId} />
            )}
            <InvoiceLines
              entryColumns={entryColumns}
              lines={lines}
              items={items}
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
          draftStatus={draftStatus}
          dirty={dirty}
          saving={saving}
          onCancel={onCancel}
          onSave={save}
        />
        <PartyDialog
          open={createIntent?.kind === 'party'}
          initialName={createIntent?.initialName}
          onClose={() => setCreateIntent(null)}
          onCloseAutoFocus={restoreCreateFocus}
          api={api}
          existing={parties}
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
        <InvoiceKeyboardHelp open={help} onOpenChange={setHelp} />
      </div>
    );
  },
);
