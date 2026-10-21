import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  Invoice,
  InvoiceInput,
  Item,
  LineInput,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage, parseRupees, rupees } from '../../lib/money';

export function InvoiceAmendment({
  api,
  invoice,
  items,
  onSaved,
  onCancel,
  onBusy,
}: {
  api: BillingApi;
  invoice: Invoice;
  items: Item[];
  onSaved: (invoice: Invoice) => void;
  onCancel: () => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [date, setDate] = useState(invoice.invoiceDate);
  const [dueDate, setDueDate] = useState(invoice.dueDate ?? '');
  const [notes, setNotes] = useState(invoice.notes);
  const [discount, setDiscount] = useState(rupees(invoice.discountPaise));
  const [reason, setReason] = useState('');
  const [lines, setLines] = useState(() =>
    invoice.lines.map((line) => ({
      itemId: line.itemId,
      packs: line.packs,
      qty: line.qty,
      rate: rupees(line.ratePaise),
    })),
  );
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    onBusy?.(busy);
    return () => onBusy?.(false);
  }, [busy, onBusy]);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(crypto.randomUUID());
  const lock = useRef(false);
  function updateLine(index: number, value: Partial<(typeof lines)[number]>) {
    setLines((current) =>
      current.map((line, row) =>
        row === index ? { ...line, ...value } : line,
      ),
    );
  }
  return (
    <form
      className="form-stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (lock.current) return;
        setError(null);
        try {
          if (!reason.trim()) throw new Error('Enter a reason for this change');
          if (!lines.length) throw new Error('Add at least one Item');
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
      <p className="muted">
        Invoice number and Party cannot change. We keep the previous version so
        you can view or print it later. Current Item details are saved with this
        updated version.
      </p>
      <fieldset disabled={busy} className="workflow-fieldset">
        <div className="workflow-fields">
          <Field label="Invoice date">
            <input
              type="date"
              required
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </Field>
          <Field label="Due date">
            <input
              type="date"
              min={date}
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </Field>
        </div>
        <div className="register-scroll">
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
                <tr key={index}>
                  <td>
                    <select
                      aria-label={`Edit Item ${index + 1}`}
                      required
                      value={line.itemId}
                      onChange={(event) =>
                        updateLine(index, { itemId: event.target.value })
                      }
                    >
                      <option value="">Select Item</option>
                      {items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      aria-label={`Edit Packs ${index + 1}`}
                      value={line.packs}
                      onChange={(event) =>
                        updateLine(index, { packs: event.target.value })
                      }
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Edit Qty ${index + 1}`}
                      required
                      value={line.qty}
                      onChange={(event) =>
                        updateLine(index, { qty: event.target.value })
                      }
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Edit Rate ${index + 1}`}
                      required
                      value={line.rate}
                      onChange={(event) =>
                        updateLine(index, { rate: event.target.value })
                      }
                    />
                  </td>
                  <td>
                    <button
                      className="text-button"
                      type="button"
                      aria-label={`Remove Item Line ${index + 1}`}
                      onClick={() =>
                        setLines((current) =>
                          current.filter((_, row) => row !== index),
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
          className="button"
          type="button"
          onClick={() =>
            setLines((current) => [
              ...current,
              { itemId: '', packs: '', qty: '1', rate: '0.00' },
            ])
          }
        >
          Add Item Line
        </button>
        <div className="workflow-fields">
          <Field label="Discount amount (₹)">
            <input
              value={discount}
              onChange={(event) => setDiscount(event.target.value)}
            />
          </Field>
          <Field label="Invoice notes">
            <textarea
              value={notes}
              maxLength={2000}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
        </div>
        <Field label="Reason for Change">
          <textarea
            required
            value={reason}
            maxLength={1000}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
        <div className="dialog-actions">
          <button className="button" type="button" onClick={onCancel}>
            Cancel Editing
          </button>
          <button className="button primary" type="submit">
            {busy ? 'Saving Changes…' : 'Save Changes'}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
