import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BillingApi,
  Invoice,
  InvoiceInput,
  Item,
  LineInput,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { Autocomplete } from '../../components/Autocomplete';
import { ItemDialog } from '../masters/MasterDialogs';
import { createLocalItemSearch } from '../invoice-entry/localItemSearch';
import { AmendmentRate } from './AmendmentRate';
import { errorMessage, money, parseRupees, rupees } from '../../lib/money';

export function InvoiceAmendment({
  api,
  invoice,
  items,
  onSaved,
  onCancel,
  onBusy,
  onItem,
}: {
  api: BillingApi;
  invoice: Invoice;
  items: Item[];
  onSaved: (invoice: Invoice) => void;
  onCancel: () => void;
  onBusy?: (busy: boolean) => void;
  onItem?: (item: Item) => void;
}) {
  const [date, setDate] = useState(invoice.invoiceDate);
  const [dueDate, setDueDate] = useState(invoice.dueDate ?? '');
  const [notes, setNotes] = useState(invoice.notes);
  const [discount, setDiscount] = useState(rupees(invoice.discountPaise));
  const [reason, setReason] = useState('');
  const [lines, setLines] = useState(() =>
    invoice.lines.map((line) => ({
      rowId: crypto.randomUUID(),
      itemId: line.itemId,
      packs: line.packs,
      qty: line.qty,
      rate: rupees(line.ratePaise),
    })),
  );
  const [localItems, setLocalItems] = useState<Item[]>([]);
  const catalog = useMemo(() => {
    const merged = new Map(localItems.map((item) => [item.id, item]));
    for (const item of items) merged.set(item.id, item);
    return [...merged.values()];
  }, [items, localItems]);
  const itemOptions = useMemo(
    () =>
      catalog.map((item) => ({
        id: item.id,
        name: item.name,
        detail: `${item.unit} · ${money(item.saleRatePaise)}`,
      })),
    [catalog],
  );
  const search = useMemo(() => createLocalItemSearch(catalog), [catalog]);
  const [createIntent, setCreateIntent] = useState<{
    rowId: string;
    initialName: string;
  } | null>(null);
  const itemInputs = useRef(new Map<string, HTMLInputElement>());
  const packsInputs = useRef(new Map<string, HTMLInputElement>());
  const createFocus = useRef<string | null>(null);
  const addLineButton = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    onBusy?.(busy || !!createIntent);
    return () => onBusy?.(false);
  }, [busy, createIntent, onBusy]);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(crypto.randomUUID());
  const lock = useRef(false);
  function updateLine(rowId: string, value: Partial<(typeof lines)[number]>) {
    setLines((current) =>
      current.map((line) =>
        line.rowId === rowId ? { ...line, ...value } : line,
      ),
    );
  }
  return (
    <>
      <form
        className="form-stack invoice-amend-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (lock.current || createIntent) return;
          setError(null);
          try {
            if (!reason.trim())
              throw new Error('Enter a reason for this change');
            if (!lines.length) throw new Error('Add at least one Item');
            if (lines.some((line) => !line.itemId))
              throw new Error('Choose an Item for every line');
            const input: InvoiceInput = {
              idempotencyKey: key.current,
              partyId: invoice.partyId,
              invoiceDate: date,
              dueDate: dueDate || null,
              notes,
              lines: lines.map((line): LineInput => ({
                itemId: line.itemId,
                packs: line.packs,
                qty: line.qty,
                ratePaise: parseRupees(line.rate),
              })),
              discount: { kind: 'AMOUNT', value: parseRupees(discount) },
              receivedPaise: '0',
              paymentMethod: 'Cash',
            };
            lock.current = true;
            setBusy(true);
            const saved = await api.amendInvoice({
              invoiceId: invoice.id,
              expectedRevision: invoice.revision,
              input,
              reason,
            });
            onSaved(saved);
          } catch (cause) {
            setError(errorMessage(cause));
          } finally {
            lock.current = false;
            setBusy(false);
          }
        }}
      >
        <ErrorBanner message={error} />
        <aside className="amend-info-panel" role="note">
          <span className="amend-info-icon" aria-hidden="true">
            i
          </span>
          <p>
            <strong>Invoice number and Party cannot change.</strong> We keep the
            previous version so you can view or print it later. Current Item
            details are saved with this updated version.
          </p>
        </aside>
        <fieldset
          disabled={busy || !!createIntent}
          className="workflow-fieldset"
        >
          <div className="amend-date-grid">
            <section className="amend-date-card amend-date-primary">
              <Field label="Invoice date">
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              </Field>
            </section>
            <section className="amend-date-card amend-date-due">
              <Field label="Due date">
                <input
                  type="date"
                  min={date}
                  value={dueDate}
                  onChange={(event) => setDueDate(event.target.value)}
                />
              </Field>
            </section>
          </div>
          <section className="amend-item-panel">
            <h3 className="amend-section-heading">
              <span className="amend-section-icon" aria-hidden="true">
                ▣
              </span>
              Item Details
            </h3>
            <div
              className="register-scroll amend-item-scroll"
              role="region"
              aria-label="Invoice item lines"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Packs</th>
                    <th>Qty</th>
                    <th>Rate (₹)</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line, index) => (
                    <tr key={line.rowId}>
                      <td>
                        <Autocomplete
                          label={`Edit Item ${index + 1}`}
                          value={line.itemId}
                          options={itemOptions}
                          searchIds={search.search}
                          disabled={busy || !!createIntent}
                          placeholder="Search or add Item"
                          inputRef={(element) => {
                            if (element)
                              itemInputs.current.set(line.rowId, element);
                            else itemInputs.current.delete(line.rowId);
                          }}
                          onChange={(itemId) =>
                            updateLine(line.rowId, { itemId })
                          }
                          onChosen={() =>
                            packsInputs.current.get(line.rowId)?.focus()
                          }
                          onAdd={(initialName) => {
                            createFocus.current = line.rowId;
                            setCreateIntent({ rowId: line.rowId, initialName });
                          }}
                        />
                      </td>
                      <td>
                        <input
                          ref={(element) => {
                            if (element)
                              packsInputs.current.set(line.rowId, element);
                            else packsInputs.current.delete(line.rowId);
                          }}
                          aria-label={`Edit Packs ${index + 1}`}
                          value={line.packs}
                          onChange={(event) =>
                            updateLine(line.rowId, {
                              packs: event.target.value,
                            })
                          }
                        />
                      </td>
                      <td>
                        <input
                          aria-label={`Edit Qty ${index + 1}`}
                          required
                          value={line.qty}
                          onChange={(event) =>
                            updateLine(line.rowId, { qty: event.target.value })
                          }
                        />
                      </td>
                      <td>
                        <AmendmentRate
                          key={`${invoice.partyId}-${line.itemId}`}
                          api={api}
                          partyId={invoice.partyId}
                          itemId={line.itemId}
                          row={index}
                          value={line.rate}
                          disabled={busy || !!createIntent}
                          onChange={(rate) => updateLine(line.rowId, { rate })}
                          onNextItem={() => {
                            const next = lines[index + 1];
                            if (next)
                              itemInputs.current.get(next.rowId)?.focus();
                            else addLineButton.current?.focus();
                          }}
                        />
                      </td>
                      <td>
                        <button
                          className="text-button"
                          type="button"
                          aria-label={`Remove Item Line ${index + 1}`}
                          onClick={() =>
                            setLines((current) =>
                              current.filter(
                                (entry) => entry.rowId !== line.rowId,
                              ),
                            )
                          }
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              ref={addLineButton}
              className="button"
              type="button"
              onClick={() =>
                setLines((current) => [
                  ...current,
                  {
                    rowId: crypto.randomUUID(),
                    itemId: '',
                    packs: '',
                    qty: '1',
                    rate: '0.00',
                  },
                ])
              }
            >
              Add Item Line
            </button>
          </section>
          <div className="amend-secondary-grid">
            <section className="amend-discount-panel">
              <h3 className="amend-section-heading">
                <span className="amend-section-icon" aria-hidden="true">
                  %
                </span>
                Discount
              </h3>
              <Field label="Discount amount (₹)">
                <input
                  value={discount}
                  onChange={(event) => setDiscount(event.target.value)}
                />
              </Field>
            </section>
            <section className="amend-notes-panel">
              <h3 className="amend-section-heading">
                <span className="amend-section-icon" aria-hidden="true">
                  ≡
                </span>
                Invoice notes
              </h3>
              <Field label="Invoice notes">
                <textarea
                  value={notes}
                  maxLength={2000}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Add a note for this invoice…"
                />
              </Field>
            </section>
          </div>
          <section className="amend-reason-panel">
            <h3 className="amend-section-heading">
              <span className="amend-section-icon" aria-hidden="true">
                ✎
              </span>
              Reason for Change{' '}
              <span className="amend-required">(required)</span>
            </h3>
            <Field label="Reason for Change">
              <textarea
                required
                value={reason}
                maxLength={1000}
                placeholder="Enter the reason for this amendment…"
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          </section>
          <div className="dialog-actions amend-action-footer">
            <button className="button" type="button" onClick={onCancel}>
              Cancel Editing
            </button>
            <button className="button primary amend-save-button" type="submit">
              {busy ? 'Saving Changes…' : 'Save Changes'}
            </button>
          </div>
        </fieldset>
      </form>
      <ItemDialog
        open={!!createIntent}
        initialName={createIntent?.initialName}
        api={api}
        existing={catalog}
        onClose={() => setCreateIntent(null)}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const target = createFocus.current;
          createFocus.current = null;
          (target ? itemInputs.current.get(target) : null)?.focus();
          if (target && !itemInputs.current.has(target))
            addLineButton.current?.focus();
        }}
        onCreated={(created) => {
          setLocalItems((current) => [...current, created]);
          onItem?.(created);
          if (createIntent)
            updateLine(createIntent.rowId, {
              itemId: created.id,
              rate: rupees(created.saleRatePaise),
            });
        }}
      />
    </>
  );
}
