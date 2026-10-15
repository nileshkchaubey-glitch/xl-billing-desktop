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
import { Autocomplete } from '../../components/Autocomplete';
import { ErrorBanner, Field, Modal } from '../../components/ui';
import { PartyDialog, ItemDialog } from '../masters/MasterDialogs';
import {
  blankLine,
  clientPreview,
  displayDate,
  errorMessage,
  fromDraft,
  invoiceSchema,
  money,
  parseDisplayDate,
  parseRupees,
  rupees,
  todayInIndia,
  type EditorLine,
} from '../../lib/money';

export interface EditorHandle {
  discard: () => Promise<void>;
  flushDraft: () => Promise<void>;
}
interface Props {
  api: BillingApi;
  parties: Party[];
  items: Item[];
  initialDraft: InvoiceInput | null;
  onParty: (party: Party) => void;
  onItem: (item: Item) => void;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
  onSaved: (invoice: Invoice, print: boolean, warning?: string) => void;
  onCancel: () => void;
}
export const InvoiceEditor = forwardRef<EditorHandle, Props>(
  function InvoiceEditor(
    {
      api,
      parties,
      items,
      initialDraft,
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
    const [dirty, setDirty] = useState(!!initialDraft);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [draftStatus, setDraftStatus] = useState(
      initialDraft ? 'Draft restored' : 'Not yet saved',
    );
    const [partyDialog, setPartyDialog] = useState(false);
    const [itemDialog, setItemDialog] = useState(false);
    const [addItemRow, setAddItemRow] = useState(0);
    const [help, setHelp] = useState(false);
    const [lastRateStatus, setLastRateStatus] = useState<
      Record<number, string>
    >({});
    const partyInput = useRef<HTMLInputElement | null>(null);
    const itemInputs = useRef<(HTMLInputElement | null)[]>([]);
    const packsInputs = useRef<(HTMLInputElement | null)[]>([]);
    const saveLock = useRef(false);
    const draftTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
      undefined,
    );
    const draftQueue = useRef<Promise<void>>(Promise.resolve());
    const discarded = useRef(false);
    const mounted = useRef(true);
    const lastRateRequests = useRef<Record<number, number>>({});
    const lastRateSequence = useRef(0);
    const party = parties.find((candidate) => candidate.id === partyId);
    const markDirty = useCallback(() => {
      discarded.current = false;
      setDirty(true);
    }, []);
    const updateLine = (index: number, change: Partial<EditorLine>) => {
      markDirty();
      setLines((current) =>
        current.map((line, row) =>
          row === index ? { ...line, ...change } : line,
        ),
      );
    };
    const inputSnapshot = useCallback(
      (includeEmpty = false): InvoiceInput => {
        // Drafts must preserve partially typed/invalid text. Safe placeholders
        // keep the legacy envelope readable; restored editors use editorState.
        // Final invoices always parse strictly and omit the raw draft metadata.
        const parsed = (
          value: string,
          parse: (text: string) => string,
          fallback: string,
        ) => {
          try {
            return parse(value);
          } catch (cause) {
            if (!includeEmpty) throw cause;
            return fallback;
          }
        };
        return {
          idempotencyKey: key,
          partyId,
          invoiceDate: parsed(invoiceDate, parseDisplayDate, todayInIndia()),
          dueDate: dueDate
            ? parsed(dueDate, parseDisplayDate, '') || null
            : null,
          notes,
          lines: lines
            .filter(
              (line) =>
                includeEmpty ||
                line.itemId ||
                line.packs ||
                line.qty !== '1' ||
                line.rate !== '0.00',
            )
            .map((line) => ({
              itemId: line.itemId,
              packs: line.packs,
              qty: line.qty,
              ratePaise: parsed(line.rate, parseRupees, '0'),
            })),
          discount: {
            kind: discountKind,
            value:
              discountKind === 'AMOUNT'
                ? parsed(discount, parseRupees, '0')
                : discount,
          },
          receivedPaise: parsed(received, parseRupees, '0'),
          paymentMethod,
          ...(includeEmpty
            ? {
                editorState: {
                  invoiceDate,
                  dueDate,
                  lines,
                  discount,
                  received,
                },
              }
            : {}),
        };
      },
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
    useEffect(() => {
      onDirty(dirty);
    }, [dirty, onDirty]);
    useEffect(() => {
      onBusy(saving);
    }, [saving, onBusy]);
    useEffect(() => {
      mounted.current = true;
      partyInput.current?.focus();
      return () => {
        mounted.current = false;
        clearTimeout(draftTimer.current);
      };
    }, []);
    useEffect(() => {
      clearTimeout(draftTimer.current);
      if (!dirty || saving || discarded.current) return;
      setDraftStatus('Saving draft…');
      draftTimer.current = setTimeout(() => {
        let snapshot: InvoiceInput;
        try {
          snapshot = inputSnapshot(true);
        } catch {
          setDraftStatus('Draft pending — check numeric fields');
          return;
        }
        draftQueue.current = draftQueue.current
          .catch(() => undefined)
          .then(() => api.saveDraft(snapshot))
          .then(() => {
            if (mounted.current && !discarded.current)
              setDraftStatus('Draft saved on this device');
          })
          .catch((cause) => {
            if (mounted.current && !discarded.current)
              setDraftStatus(`Draft not saved: ${errorMessage(cause)}`);
          });
      }, 550);
      return () => clearTimeout(draftTimer.current);
    }, [api, inputSnapshot, dirty, saving]);
    useImperativeHandle(
      ref,
      () => ({
        discard: async () => {
          discarded.current = true;
          clearTimeout(draftTimer.current);
          await draftQueue.current;
          try {
            await api.clearDraft();
            setDirty(false);
          } catch (cause) {
            discarded.current = false;
            throw cause;
          }
        },
        flushDraft: async () => {
          clearTimeout(draftTimer.current);
          const snapshot = inputSnapshot(true);
          await draftQueue.current;
          await api.saveDraft(snapshot);
        },
      }),
      [api, inputSnapshot],
    );
    useEffect(() => {
      const handler = (event: BeforeUnloadEvent) => {
        if (dirty && !discarded.current) {
          event.preventDefault();
          event.returnValue = '';
        }
      };
      window.addEventListener('beforeunload', handler);
      return () => window.removeEventListener('beforeunload', handler);
    }, [dirty]);
    function focusNextItem(index: number) {
      if (index >= lines.length - 1) {
        setLines((current) => [...current, blankLine()]);
      }
      requestAnimationFrame(() => itemInputs.current[index + 1]?.focus());
    }
    async function chooseItem(index: number, itemId: string) {
      const item = items.find((candidate) => candidate.id === itemId);
      updateLine(index, {
        itemId,
        ...(item ? { rate: rupees(item.saleRatePaise) } : {}),
      });
      // Row indexes can be reused after removal. Never reuse a request token:
      // a delayed response must belong to this particular selection.
      const request = ++lastRateSequence.current;
      lastRateRequests.current[index] = request;
      if (!item || !partyId) {
        setLastRateStatus((current) => ({ ...current, [index]: '' }));
        return;
      }
      setLastRateStatus((current) => ({
        ...current,
        [index]: 'Looking up last rate…',
      }));
      try {
        const rate = await api.lastRate(partyId, itemId);
        if (lastRateRequests.current[index] !== request) return;
        setLines((current) =>
          current.map((line, row) =>
            row === index &&
            line.itemId === itemId &&
            line.rate === rupees(item.saleRatePaise)
              ? { ...line, rate: rupees(rate ?? item.saleRatePaise) }
              : line,
          ),
        );
        setLastRateStatus((current) => ({
          ...current,
          [index]: rate === null ? 'Master rate' : 'Last Party rate',
        }));
      } catch {
        if (lastRateRequests.current[index] === request)
          setLastRateStatus((current) => ({
            ...current,
            [index]: 'Master rate · last rate unavailable',
          }));
      }
    }
    function selectParty(id: string) {
      Object.keys(lastRateRequests.current).forEach((index) => {
        lastRateRequests.current[Number(index)] += 1;
      });
      setLastRateStatus({});
      setPartyId(id);
      markDirty();
    }
    let preview: ReturnType<typeof clientPreview> | null = null;
    let previewError: string | null = null;
    try {
      preview = clientPreview(lines, items, discountKind, discount, received);
    } catch (cause) {
      previewError = errorMessage(cause);
    }
    const save = useCallback(
      async (print: boolean) => {
        if (saveLock.current) return;
        setError(null);
        let input: InvoiceInput;
        try {
          if (previewError) throw new Error(previewError);
          input = invoiceSchema.parse(inputSnapshot());
          if (!input.lines.length) throw new Error('Add at least one Item');
        } catch (cause) {
          setError(errorMessage(cause));
          if (!partyId) partyInput.current?.focus();
          return;
        }
        saveLock.current = true;
        setSaving(true);
        clearTimeout(draftTimer.current);
        try {
          await draftQueue.current;
          await api.previewInvoice(input);
          const invoice = await api.createInvoice(input);
          discarded.current = true;
          setDirty(false);
          onDirty(false);
          onSaved(invoice, print);
        } catch (cause) {
          setError(errorMessage(cause));
        } finally {
          saveLock.current = false;
          setSaving(false);
        }
      },
      [api, partyId, inputSnapshot, previewError, onDirty, onSaved],
    );
    useEffect(() => {
      function keyboard(event: KeyboardEvent) {
        if (
          partyDialog ||
          itemDialog ||
          help ||
          document.querySelector('[role=dialog]')
        )
          return;
        if (event.key === 'F2') {
          event.preventDefault();
          partyInput.current?.focus();
        } else if (event.key === 'F8' || event.key === 'F9') {
          event.preventDefault();
          void save(event.key === 'F9');
        } else if (
          event.key === '?' &&
          !(event.target instanceof HTMLInputElement) &&
          !(event.target instanceof HTMLTextAreaElement)
        ) {
          event.preventDefault();
          setHelp(true);
        }
      }
      window.addEventListener('keydown', keyboard);
      return () => window.removeEventListener('keydown', keyboard);
    }, [save, partyDialog, itemDialog, help]);
    return (
      <div className="invoice-workspace">
        <div className="page-heading">
          <div>
            <p className="eyebrow">SALES / NEW INVOICE</p>
            <h1>New Sale</h1>
            <p className="muted">Fast entry. Saved safely on this device.</p>
          </div>
          <button className="button subtle" onClick={() => setHelp(true)}>
            Keyboard help <kbd>?</kbd>
          </button>
        </div>
        <ErrorBanner message={error} />
        <div className="invoice-meta card">
          <div className="party-field">
            <div className="field-label">
              Party <span className="required">*</span>
              <button
                className="text-button"
                onClick={() => setPartyDialog(true)}
                disabled={saving}
              >
                + Add Party
              </button>
            </div>
            <Autocomplete
              label="Party"
              value={partyId}
              options={parties.map((candidate) => ({
                ...candidate,
                detail: candidate.phone || undefined,
              }))}
              onChange={selectParty}
              onChosen={() => itemInputs.current[0]?.focus()}
              onAdd={() => setPartyDialog(true)}
              inputRef={(element) => {
                partyInput.current = element;
              }}
              placeholder="Search Party name · F2"
              disabled={saving}
            />
            <div className="party-outstanding">
              {party ? (
                <>
                  Previous outstanding{' '}
                  <strong>{money(party.outstandingPaise)}</strong>
                </>
              ) : (
                'Select a Party to begin'
              )}
            </div>
          </div>
          <div className="number-field">
            <span className="field-label">Invoice number</span>
            <strong>Assigned on save</strong>
            <small className="muted">Unique financial-year series</small>
          </div>
          <Field label="Bill date">
            <input
              type="text"
              inputMode="numeric"
              placeholder="DD/MM/YYYY"
              maxLength={10}
              value={invoiceDate}
              onChange={(event) => {
                markDirty();
                setInvoiceDate(event.target.value);
              }}
              disabled={saving}
              required
            />
          </Field>
          <Field label="Due date (optional)">
            <input
              type="text"
              inputMode="numeric"
              placeholder="DD/MM/YYYY"
              maxLength={10}
              value={dueDate}
              onChange={(event) => {
                markDirty();
                setDueDate(event.target.value);
              }}
              disabled={saving}
            />
          </Field>
        </div>
        <div className="card line-card">
          <div className="section-heading">
            <h2>
              Invoice items{' '}
              <span className="count-badge">
                {lines.filter((line) => line.itemId).length}
              </span>
            </h2>
            <span className="muted">
              Blank Packs = Open Box · Rate per final unit
            </span>
          </div>
          <div className="line-table-wrap">
            <table className="line-table">
              <thead>
                <tr>
                  <th className="row-number">#</th>
                  <th className="item-column">Item</th>
                  <th>Packs</th>
                  <th>Qty</th>
                  <th>Final Qty</th>
                  <th>Unit</th>
                  <th>Rate (₹)</th>
                  <th className="amount-column">Amount</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => {
                  const item = items.find(
                    (candidate) => candidate.id === line.itemId,
                  );
                  return (
                    <tr key={index}>
                      <td className="row-number">{index + 1}</td>
                      <td>
                        <Autocomplete
                          label={`Item ${index + 1}`}
                          value={line.itemId}
                          options={items.map((candidate) => ({
                            ...candidate,
                            detail: `${candidate.unit} · ${money(candidate.saleRatePaise)}`,
                          }))}
                          onChange={(id) => {
                            void chooseItem(index, id);
                          }}
                          onChosen={() => packsInputs.current[index]?.focus()}
                          onAdd={() => {
                            setAddItemRow(index);
                            setItemDialog(true);
                          }}
                          inputRef={(element) => {
                            itemInputs.current[index] = element;
                          }}
                          placeholder="Search or add Item"
                          disabled={saving}
                        />
                        <small
                          className="line-meta"
                          title={[item?.brand, item?.packing]
                            .filter(Boolean)
                            .join(' · ')}
                        >
                          {[item?.brand, item?.packing]
                            .filter(Boolean)
                            .join(' · ') ||
                            (line.itemId
                              ? 'Open box or parcel quantity'
                              : 'Choose an item to enter quantity')}
                        </small>
                      </td>
                      <td>
                        <input
                          ref={(element) => {
                            packsInputs.current[index] = element;
                          }}
                          aria-label={`Packs ${index + 1}`}
                          inputMode="numeric"
                          placeholder="—"
                          value={line.packs}
                          onChange={(event) =>
                            updateLine(index, { packs: event.target.value })
                          }
                          disabled={saving}
                        />
                        <small className="cell-hint">
                          {line.packs ? 'Parcels' : 'Open Box'}
                        </small>
                      </td>
                      <td>
                        <input
                          aria-label={`Qty ${index + 1}`}
                          aria-description={
                            line.packs ? 'Quantity per pack' : 'Loose quantity'
                          }
                          inputMode="decimal"
                          value={line.qty}
                          onChange={(event) =>
                            updateLine(index, { qty: event.target.value })
                          }
                          disabled={saving}
                        />
                        <small className="cell-hint">
                          {line.packs ? 'per pack' : 'loose qty'}
                        </small>
                      </td>
                      <td
                        className="final-qty"
                        aria-label={`Final Qty ${index + 1}`}
                      >
                        {preview?.lines[index]?.finalQty || '—'}
                      </td>
                      <td className="unit-cell">{item?.unit || '—'}</td>
                      <td>
                        <input
                          aria-label={`Rate ${index + 1}`}
                          inputMode="decimal"
                          value={line.rate}
                          onChange={(event) => {
                            lastRateRequests.current[index] =
                              (lastRateRequests.current[index] ?? 0) + 1;
                            updateLine(index, { rate: event.target.value });
                            setLastRateStatus((current) => ({
                              ...current,
                              [index]: 'Custom rate',
                            }));
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault();
                              focusNextItem(index);
                            }
                          }}
                          disabled={saving}
                        />
                        <small className="cell-hint rate-hint">
                          {lastRateStatus[index] || 'Per final unit'}
                        </small>
                      </td>
                      <td className="amount-column">
                        {preview
                          ? money(preview.lines[index]?.amount ?? 0n)
                          : '—'}
                      </td>
                      <td>
                        <button
                          className="icon-button row-remove"
                          aria-label={`Remove row ${index + 1}`}
                          onClick={() => {
                            markDirty();
                            setLines((current) =>
                              current.length === 1
                                ? [blankLine()]
                                : current.filter((_, row) => row !== index),
                            );
                            lastRateRequests.current = {};
                            setLastRateStatus({});
                          }}
                          disabled={saving}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <button
              className="text-button"
              onClick={() => {
                markDirty();
                setLines((current) => [...current, blankLine()]);
                requestAnimationFrame(() =>
                  itemInputs.current[lines.length]?.focus(),
                );
              }}
              disabled={saving}
            >
              + Add row
            </button>
            <span className="muted">Enter in Rate adds the next row</span>
          </div>
        </div>
        <div className="invoice-bottom">
          <div className="invoice-notes">
            <Field label="Notes (optional)">
              <textarea
                placeholder="Reference, delivery instructions, or terms…"
                value={notes}
                onChange={(event) => {
                  markDirty();
                  setNotes(event.target.value);
                }}
                disabled={saving}
                maxLength={2000}
              />
            </Field>
            <div className="scope-note">
              <span className="status-dot" /> Offline billing · No GST
              calculation · No stock deduction
            </div>
          </div>
          <div className="summary card" aria-label="Invoice summary">
            <div className="summary-row">
              <span>Subtotal</span>
              <strong>{preview ? money(preview.subtotal) : '—'}</strong>
            </div>
            <div className="summary-row">
              <label htmlFor="discount-value">Discount</label>
              <div className="inline-money">
                <select
                  aria-label="Discount type"
                  value={discountKind}
                  onChange={(event) => {
                    markDirty();
                    setDiscountKind(event.target.value as 'AMOUNT' | 'PERCENT');
                    setDiscount('0.00');
                  }}
                  disabled={saving}
                >
                  <option value="AMOUNT">₹ amount</option>
                  <option value="PERCENT">% percent</option>
                </select>
                <input
                  id="discount-value"
                  inputMode="decimal"
                  value={discount}
                  onChange={(event) => {
                    markDirty();
                    setDiscount(event.target.value);
                  }}
                  disabled={saving}
                />
              </div>
            </div>
            <div className="summary-row grand-total">
              <span>Grand total</span>
              <strong data-testid="grand-total">
                {preview ? money(preview.total) : '—'}
              </strong>
            </div>
            <div className="summary-row">
              <label htmlFor="received-value">Received now (₹)</label>
              <input
                id="received-value"
                className="received-input"
                inputMode="decimal"
                value={received}
                onChange={(event) => {
                  markDirty();
                  setReceived(event.target.value);
                }}
                disabled={saving}
              />
            </div>
            {received !== '0.00' && received !== '0' && (
              <div className="summary-row">
                <label htmlFor="payment-method">Payment method</label>
                <select
                  id="payment-method"
                  value={paymentMethod}
                  onChange={(event) => {
                    markDirty();
                    setPaymentMethod(
                      event.target.value as InvoiceInput['paymentMethod'],
                    );
                  }}
                  disabled={saving}
                >
                  {['Cash', 'Bank', 'UPI', 'Other'].map((method) => (
                    <option key={method}>{method}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="summary-row balance">
              <span>Balance due</span>
              <strong data-testid="balance-due">
                {preview ? money(preview.balance) : '—'}
              </strong>
            </div>
            {previewError && dirty && (
              <p className="field-error" role="status">
                {previewError}
              </p>
            )}
          </div>
        </div>
        <footer className="invoice-actions">
          <div className="draft-status">
            <span
              className={`status-dot ${draftStatus.startsWith('Draft not') ? 'danger' : ''}`}
            />
            <span>{saving ? 'Saving invoice…' : draftStatus}</span>
            {dirty && <span className="unsaved-label">Unsaved invoice</span>}
          </div>
          <div className="action-buttons">
            <button className="button" onClick={onCancel} disabled={saving}>
              Cancel / Back
            </button>
            <button
              className="button"
              onClick={() => {
                void save(true);
              }}
              disabled={saving}
            >
              Save & Print <kbd>F9</kbd>
            </button>
            <button
              className="button primary"
              onClick={() => {
                void save(false);
              }}
              disabled={saving}
            >
              {saving ? 'Saving…' : 'Save invoice'} <kbd>F8</kbd>
            </button>
          </div>
        </footer>
        <PartyDialog
          open={partyDialog}
          onClose={() => setPartyDialog(false)}
          api={api}
          existing={parties}
          onCreated={(created) => {
            onParty(created);
            selectParty(created.id);
            requestAnimationFrame(() => itemInputs.current[0]?.focus());
          }}
        />
        <ItemDialog
          open={itemDialog}
          onClose={() => setItemDialog(false)}
          api={api}
          existing={items}
          onCreated={(created) => {
            onItem(created);
            updateLine(addItemRow, {
              itemId: created.id,
              rate: rupees(created.saleRatePaise),
            });
            requestAnimationFrame(() =>
              packsInputs.current[addItemRow]?.focus(),
            );
          }}
        />
        <Modal
          open={help}
          onOpenChange={setHelp}
          title="Keyboard help"
          description="Keyboard shortcuts for fast invoice entry."
        >
          <dl className="shortcut-list">
            <div>
              <dt>Focus Party</dt>
              <dd>
                <kbd>F2</kbd>
              </dd>
            </div>
            <div>
              <dt>Choose search result</dt>
              <dd>
                <kbd>↑</kbd> <kbd>↓</kbd> <kbd>Enter</kbd>
              </dd>
            </div>
            <div>
              <dt>Next field</dt>
              <dd>
                <kbd>Tab</kbd>
              </dd>
            </div>
            <div>
              <dt>Next item from Rate</dt>
              <dd>
                <kbd>Enter</kbd>
              </dd>
            </div>
            <div>
              <dt>Save invoice</dt>
              <dd>
                <kbd>F8</kbd>
              </dd>
            </div>
            <div>
              <dt>Save & Print</dt>
              <dd>
                <kbd>F9</kbd>
              </dd>
            </div>
            <div>
              <dt>Close dialog</dt>
              <dd>
                <kbd>Esc</kbd>
              </dd>
            </div>
          </dl>
          <p className="muted">
            Shortcut behavior still requires verification on Windows.
          </p>
        </Modal>
      </div>
    );
  },
);
