import type { InvoiceInput } from '../../../../../packages/contracts';
import { Input, Select, TextArea } from '../../components/FormControls';
import { Field } from '../../components/ui';
import { money } from '../../lib/money';
import { explainsTotals, type InvoiceProblems } from './invoiceProblems';
import type { InvoicePreview } from './invoiceSnapshot';

interface Props {
  editing?: boolean;
  discountKind: 'AMOUNT' | 'PERCENT';
  discount: string;
  received: string;
  paymentMethod: InvoiceInput['paymentMethod'];
  preview: InvoicePreview | null;
  previewError: string | null;
  problems?: InvoiceProblems;
  dirty: boolean;
  saving: boolean;
  onDiscountKindChange: (value: 'AMOUNT' | 'PERCENT') => void;
  onDiscountChange: (value: string) => void;
  onReceivedChange: (value: string) => void;
  onPaymentMethodChange: (value: InvoiceInput['paymentMethod']) => void;
}

export function InvoiceSummary({
  editing = false,
  discountKind,
  discount,
  received,
  paymentMethod,
  preview,
  previewError,
  problems = {},
  dirty,
  saving,
  onDiscountKindChange,
  onDiscountChange,
  onReceivedChange,
  onPaymentMethodChange,
}: Props) {
  return (
    <div className="invoice-bottom">
      <div className="summary card" aria-label="Invoice summary">
        <div className="summary-row">
          <span>Subtotal</span>
          <strong>{preview ? money(preview.subtotal) : '—'}</strong>
        </div>
        <div className="summary-row">
          <label htmlFor="discount-value">Discount</label>
          <div className="inline-money">
            <Select
              aria-label="Discount type"
              value={discountKind}
              onChange={(event) => {
                onDiscountKindChange(
                  event.target.value as 'AMOUNT' | 'PERCENT',
                );
              }}
              disabled={saving || editing}
            >
              <option value="AMOUNT">₹ amount</option>
              {!editing && <option value="PERCENT">% percent</option>}
            </Select>
            <Input
              id="discount-value"
              money
              aria-invalid={!!problems.discount || undefined}
              aria-describedby={
                problems.discount ? 'discount-problem' : undefined
              }
              value={discount}
              onChange={(event) => {
                onDiscountChange(event.target.value);
              }}
              disabled={saving}
            />
          </div>
          {problems.discount && (
            <small id="discount-problem" className="summary-problem">
              {problems.discount}
            </small>
          )}
        </div>
        <div className="summary-row grand-total">
          <span>Total</span>
          <strong data-testid="grand-total">
            {preview ? money(preview.total) : '—'}
          </strong>
        </div>
        {!editing && (
          <div className="summary-row">
            <label htmlFor="received-value">Received now (₹)</label>
            <Input
              id="received-value"
              money
              aria-invalid={!!problems.received || undefined}
              aria-describedby={
                problems.received ? 'received-problem' : undefined
              }
              value={received}
              onChange={(event) => {
                onReceivedChange(event.target.value);
              }}
              disabled={saving}
            />
            {problems.received && (
              <small id="received-problem" className="summary-problem">
                {problems.received}
              </small>
            )}
          </div>
        )}
        {!editing && received !== '0.00' && received !== '0' && (
          <div className="summary-row">
            <label htmlFor="payment-method">Payment method</label>
            <Select
              id="payment-method"
              value={paymentMethod}
              onChange={(event) => {
                onPaymentMethodChange(
                  event.target.value as InvoiceInput['paymentMethod'],
                );
              }}
              disabled={saving}
            >
              {['Cash', 'Bank', 'UPI', 'Other'].map((method) => (
                <option key={method}>{method}</option>
              ))}
            </Select>
          </div>
        )}
        <div
          className={`summary-row balance ${preview && preview.balance > 0n ? 'balance--due' : 'balance--clear'}`}
        >
          <span>Due on this bill</span>
          <strong data-testid="balance-due">
            {preview ? money(preview.balance) : '—'}
          </strong>
        </div>
        {previewError && dirty && !explainsTotals(problems) && (
          <p className="field-error" role="status">
            {previewError}
          </p>
        )}
      </div>
    </div>
  );
}

export function InvoiceNotes({
  notes,
  saving,
  onNotesChange,
}: {
  notes: string;
  saving: boolean;
  onNotesChange: (value: string) => void;
}) {
  return (
    <div className="invoice-notes card">
      <Field label="Notes (optional)">
        <TextArea
          placeholder="Reference, delivery instructions, or terms…"
          value={notes}
          onChange={(event) => onNotesChange(event.target.value)}
          disabled={saving}
          maxLength={2000}
        />
      </Field>
    </div>
  );
}
