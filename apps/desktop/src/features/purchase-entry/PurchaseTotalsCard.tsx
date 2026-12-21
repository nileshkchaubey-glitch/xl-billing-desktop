import type { PurchaseTotals } from '../../../../../packages/contracts';
import { money } from '../../lib/money';
import { signedMoney, type PurchaseForm } from './purchaseModel';

interface Props {
  form: PurchaseForm;
  totals: PurchaseTotals | null;
  error: string | null;
  pending: boolean;
  dirty: boolean;
  saving: boolean;
  onChange: (change: Partial<PurchaseForm>) => void;
}

/**
 * Purchase footer. Every amount here is Rust's preview_purchase result; the
 * typed fields are sent to Rust as they are.
 */
export function PurchaseTotalsCard({
  form,
  totals,
  error,
  pending,
  dirty,
  saving,
  onChange,
}: Props) {
  const shown = (value: string | undefined) => (value ? money(value) : '—');
  return (
    <div className="invoice-bottom">
      <div
        className="summary card purchase-totals"
        aria-label="Purchase totals"
        aria-busy={pending || undefined}
        data-stale={pending || undefined}
      >
        <div className="summary-row">
          <span>Subtotal</span>
          <strong data-testid="purchase-subtotal">
            {shown(totals?.subtotalPaise)}
          </strong>
        </div>
        <div className="summary-row">
          <label htmlFor="purchase-discount">Discount</label>
          <div className="inline-money">
            <select
              aria-label="Discount type"
              value={form.discountKind}
              onChange={(event) =>
                onChange({
                  discountKind: event.target.value as 'AMOUNT' | 'PERCENT',
                  discount: event.target.value === 'AMOUNT' ? '0.00' : '0',
                })
              }
              disabled={saving}
            >
              <option value="AMOUNT">₹ amount</option>
              <option value="PERCENT">% percent</option>
            </select>
            <input
              id="purchase-discount"
              inputMode="decimal"
              value={form.discount}
              onChange={(event) => onChange({ discount: event.target.value })}
              disabled={saving}
            />
          </div>
        </div>
        {form.discountKind === 'PERCENT' && (
          <div className="summary-row">
            <span>Discount amount</span>
            <strong>{shown(totals?.discountPaise)}</strong>
          </div>
        )}
        <div className="summary-row purchase-charges">
          <span>Other charges</span>
          <div className="inline-money">
            <input
              aria-label="Other charges label"
              placeholder="Freight, loading…"
              maxLength={60}
              value={form.otherChargesLabel}
              onChange={(event) =>
                onChange({ otherChargesLabel: event.target.value })
              }
              disabled={saving}
            />
            <input
              aria-label="Other charges (₹)"
              inputMode="decimal"
              value={form.otherCharges}
              onChange={(event) =>
                onChange({ otherCharges: event.target.value })
              }
              disabled={saving}
            />
          </div>
        </div>
        <div className="summary-row">
          <label htmlFor="purchase-round-off">Round-off (₹)</label>
          <div className="inline-money purchase-round-off">
            <input
              id="purchase-round-off"
              inputMode="decimal"
              placeholder="Auto"
              aria-describedby="purchase-round-off-hint"
              value={form.roundOff}
              onChange={(event) => onChange({ roundOff: event.target.value })}
              disabled={saving}
            />
            <small id="purchase-round-off-hint" className="muted">
              {form.roundOff.trim()
                ? 'Typed (−0.99 to 0.99)'
                : totals
                  ? `Auto ${signedMoney(totals.roundOffPaise)}`
                  : 'Auto to the nearest rupee'}
            </small>
          </div>
        </div>
        <div className="summary-row grand-total">
          <span>Total</span>
          <strong data-testid="purchase-total">
            {shown(totals?.totalPaise)}
          </strong>
        </div>
        <p className="purchase-cost-note muted">
          Discount and freight stay separate from item cost.
        </p>
        {error && dirty && (
          <p className="field-error" role="status">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
