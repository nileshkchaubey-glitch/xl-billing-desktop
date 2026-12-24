import { useRef } from 'react';
import type {
  PaymentOutMethod,
  PurchaseTotals,
} from '../../../../../packages/contracts';
import { onEnter } from '../../components/entryKeys';
import { Input, Select } from '../../components/FormControls';
import { money, parseRupees } from '../../lib/money';
import { signedMoney, type PurchaseForm } from './purchaseModel';
import { explainsTotals, type PurchaseProblems } from './purchaseProblems';

const PAID_NOW_METHODS: [PaymentOutMethod, string][] = [
  ['CASH', 'Cash'],
  ['BANK', 'Bank'],
  ['UPI', 'UPI'],
  ['OTHER', 'Other'],
];

/** Balance preview (total − paid now); Rust saves the real payment. */
function balanceOf(totalPaise: string | undefined, paidNow: string) {
  try {
    if (totalPaise) {
      const left =
        BigInt(totalPaise) - BigInt(parseRupees(paidNow.trim() || '0'));
      return {
        text: money(left),
        tone: left > 0n ? 'balance--due' : 'balance--clear',
      };
    }
  } catch {
    // Paid now is not a number yet.
  }
  return { text: '—', tone: '' };
}

interface Props {
  form: PurchaseForm;
  totals: PurchaseTotals | null;
  error: string | null;
  pending: boolean;
  problems: PurchaseProblems;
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
  problems,
  dirty,
  saving,
  editing = false,
  onChange,
}: Props) {
  const shown = (value: string | undefined) => (value ? money(value) : '—');
  // Enter moves on: Discount → Other charges → Round-off → Paid now → Method →
  // Reference → Save (#101, #227).
  const chargesInput = useRef<HTMLInputElement | null>(null);
  const roundOffInput = useRef<HTMLInputElement | null>(null);
  const paidNowInput = useRef<HTMLInputElement | null>(null);
  const methodInput = useRef<HTMLSelectElement | null>(null);
  const referenceInput = useRef<HTMLInputElement | null>(null);
  const saveButton = () =>
    document.querySelector<HTMLElement>('.purchase-save-primary');
  let overPaid: boolean;
  try {
    overPaid =
      !!totals &&
      BigInt(parseRupees(form.paidNow.trim() || '0')) >
        BigInt(totals.totalPaise);
  } catch {
    overPaid = false;
  }
  /** Red text under a field; the field points to it. */
  const wrong = (field: string) =>
    problems[field]
      ? ({
          'aria-invalid': true,
          'aria-describedby': `purchase-${field}-problem`,
        } as const)
      : {};
  const problemText = (field: string) =>
    problems[field] && (
      <small id={`purchase-${field}-problem`} className="summary-problem">
        {problems[field]}
      </small>
    );
  const balance = balanceOf(totals?.totalPaise, form.paidNow);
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
          <label htmlFor="purchase-discount">
            Discount <kbd aria-hidden="true">F4</kbd>
          </label>
          <div className="inline-money">
            <Select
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
              <option value="AMOUNT">₹</option>
              <option value="PERCENT">%</option>
            </Select>
            <Input
              id="purchase-discount"
              aria-label="Discount"
              aria-keyshortcuts="F4"
              money
              {...wrong('discount')}
              value={form.discount}
              onChange={(event) => onChange({ discount: event.target.value })}
              onKeyDown={onEnter(() => chargesInput.current)}
              disabled={saving}
            />
          </div>
          {problemText('discount')}
        </div>
        {form.discountKind === 'PERCENT' && (
          <div className="summary-row summary-row--discount">
            <span>Discount amount</span>
            <strong>{shown(totals?.discountPaise)}</strong>
          </div>
        )}
        <div className="summary-row">
          <label htmlFor="purchase-other-charges">Other charges</label>
          <div className="inline-money purchase-charges">
            <Input
              aria-label="Other charges label"
              placeholder="Freight…"
              maxLength={60}
              {...wrong('otherChargesLabel')}
              value={form.otherChargesLabel}
              onChange={(event) =>
                onChange({ otherChargesLabel: event.target.value })
              }
              onKeyDown={onEnter(() => chargesInput.current)}
              disabled={saving}
            />
            <Input
              id="purchase-other-charges"
              ref={chargesInput}
              aria-label="Other charges (₹)"
              money
              {...wrong('otherCharges')}
              value={form.otherCharges}
              onChange={(event) =>
                onChange({ otherCharges: event.target.value })
              }
              onKeyDown={onEnter(() => roundOffInput.current)}
              disabled={saving}
            />
          </div>
          {problemText('otherChargesLabel')}
          {problemText('otherCharges')}
        </div>
        <div className="summary-row">
          <label htmlFor="purchase-round-off">Round-off (₹)</label>
          <Input
            id="purchase-round-off"
            ref={roundOffInput}
            money
            placeholder="Auto"
            aria-describedby="purchase-round-off-hint"
            {...wrong('roundOff')}
            value={form.roundOff}
            onChange={(event) => onChange({ roundOff: event.target.value })}
            onKeyDown={onEnter(() =>
              editing ? saveButton() : paidNowInput.current,
            )}
            disabled={saving}
          />
          {problemText('roundOff') ?? (
            <small
              id="purchase-round-off-hint"
              className={`purchase-hint${
                form.roundOff.trim() || !totals ? ' purchase-hint--long' : ''
              }`}
            >
              {form.roundOff.trim()
                ? 'Typed (−0.99 to 0.99)'
                : totals
                  ? `Auto ${signedMoney(totals.roundOffPaise)}`
                  : 'Auto to the nearest rupee'}
            </small>
          )}
        </div>
        <div className="summary-row grand-total">
          <span>Total</span>
          <strong data-testid="purchase-total">
            {shown(totals?.totalPaise)}
          </strong>
        </div>
        {!editing && (
          <>
            <div className="summary-row summary-row--paid">
              <label htmlFor="purchase-paid-now">Paid now (₹)</label>
              <Input
                id="purchase-paid-now"
                ref={paidNowInput}
                money
                placeholder="0.00"
                {...wrong('paidNow')}
                value={form.paidNow}
                onChange={(event) => onChange({ paidNow: event.target.value })}
                onKeyDown={onEnter(() => methodInput.current)}
                disabled={saving}
              />
              {problemText('paidNow')}
            </div>
            <div className="summary-row summary-row--method">
              <label htmlFor="purchase-paid-now-method">Method</label>
              <Select
                id="purchase-paid-now-method"
                ref={methodInput}
                aria-label="Paid now method"
                value={form.paidNowMethod}
                onChange={(event) =>
                  onChange({
                    paidNowMethod: event.target.value as PaymentOutMethod,
                  })
                }
                onKeyDown={onEnter(() => referenceInput.current)}
                disabled={saving}
              >
                {PAID_NOW_METHODS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="summary-row summary-row--reference">
              <label htmlFor="purchase-paid-now-reference">Reference</label>
              <Input
                id="purchase-paid-now-reference"
                aria-label="Paid now reference"
                ref={referenceInput}
                maxLength={200}
                placeholder="UPI ref, cheque no.…"
                value={form.paidNowReference}
                onChange={(event) =>
                  onChange({ paidNowReference: event.target.value })
                }
                onKeyDown={onEnter(saveButton)}
                disabled={saving}
              />
            </div>
            <div className={`summary-row balance ${balance.tone}`}>
              <span>To pay on this bill</span>
              <strong data-testid="purchase-balance">{balance.text}</strong>
            </div>
            {overPaid && !problems.paidNow && (
              <p className="summary-problem" role="status">
                Paid now is more than the total.
              </p>
            )}
          </>
        )}
        <p className="purchase-hint">
          Discount and freight stay separate from item cost.
        </p>
        {error && dirty && !explainsTotals(problems) && (
          <p className="field-error" role="status">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
