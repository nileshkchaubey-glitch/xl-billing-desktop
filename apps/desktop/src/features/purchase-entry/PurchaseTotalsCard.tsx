import { useRef, type KeyboardEvent } from 'react';
import type {
  PaymentOutMethod,
  PurchaseTotals,
} from '../../../../../packages/contracts';
import { money, parseRupees } from '../../lib/money';
import { signedMoney, type PurchaseForm } from './purchaseModel';

const PAID_NOW_METHODS: [PaymentOutMethod, string][] = [
  ['CASH', 'Cash'],
  ['BANK', 'Bank'],
  ['UPI', 'UPI'],
  ['OTHER', 'Other'],
];

/** Enter moves on: Round-off → Paid now → Method → Reference (#101). */
function enterTo(next: { current: HTMLElement | null }) {
  return (event: KeyboardEvent<HTMLElement>) => {
    if (
      event.key !== 'Enter' ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    event.preventDefault();
    next.current?.focus();
  };
}

/** Balance preview (total − paid now); Rust saves the real payment. */
function balanceText(totalPaise: string | undefined, paidNow: string) {
  if (!totalPaise) return '—';
  let paid: bigint;
  try {
    paid = BigInt(parseRupees(paidNow.trim() || '0'));
  } catch {
    return '—';
  }
  return money(BigInt(totalPaise) - paid);
}

interface Props {
  form: PurchaseForm;
  totals: PurchaseTotals | null;
  error: string | null;
  pending: boolean;
  dirty: boolean;
  saving: boolean;
  /** Edit Purchase: Rust refuses Paid now on an edit, so it is not shown. */
  editing?: boolean;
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
  editing = false,
  onChange,
}: Props) {
  const shown = (value: string | undefined) => (value ? money(value) : '—');
  const paidNowInput = useRef<HTMLInputElement | null>(null);
  const methodInput = useRef<HTMLSelectElement | null>(null);
  const referenceInput = useRef<HTMLInputElement | null>(null);
  let overPaid: boolean;
  try {
    overPaid =
      !!totals &&
      BigInt(parseRupees(form.paidNow.trim() || '0')) >
        BigInt(totals.totalPaise);
  } catch {
    overPaid = false;
  }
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
              onKeyDown={editing ? undefined : enterTo(paidNowInput)}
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
        {!editing && (
          <>
            <div className="summary-row purchase-paid-now">
              <label htmlFor="purchase-paid-now">Paid now (₹)</label>
              <div className="inline-money">
                <input
                  id="purchase-paid-now"
                  ref={paidNowInput}
                  inputMode="decimal"
                  placeholder="0.00"
                  value={form.paidNow}
                  onChange={(event) =>
                    onChange({ paidNow: event.target.value })
                  }
                  onKeyDown={enterTo(methodInput)}
                  disabled={saving}
                />
                <select
                  ref={methodInput}
                  aria-label="Paid now method"
                  value={form.paidNowMethod}
                  onChange={(event) =>
                    onChange({
                      paidNowMethod: event.target.value as PaymentOutMethod,
                    })
                  }
                  onKeyDown={enterTo(referenceInput)}
                  disabled={saving}
                >
                  {PAID_NOW_METHODS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="summary-row">
              <label htmlFor="purchase-paid-now-reference">
                Paid now reference
              </label>
              <input
                id="purchase-paid-now-reference"
                ref={referenceInput}
                maxLength={200}
                placeholder="UPI ref, cheque no.…"
                value={form.paidNowReference}
                onChange={(event) =>
                  onChange({ paidNowReference: event.target.value })
                }
                disabled={saving}
              />
            </div>
            <div className="summary-row purchase-balance">
              <span>Balance (To pay on this bill)</span>
              <strong data-testid="purchase-balance">
                {balanceText(totals?.totalPaise, form.paidNow)}
              </strong>
            </div>
            {overPaid && (
              <p className="field-error" role="status">
                Paid now is more than the total.
              </p>
            )}
          </>
        )}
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
