import type { ReactNode } from 'react';
import type { PurchaseBill } from '../../../../../packages/contracts';
import { Button } from '../../components/FormControls';
import { LastSaved } from '../../components/SaveMessages';
import { Modal } from '../../components/ui';
import { displayDate, money } from '../../lib/money';
import { signedMoney } from './purchaseModel';

export function PurchaseHeading({
  title = 'New Purchase',
  draftStatus,
  saving,
  numberPreview,
  workspaceControls,
  onHelp,
}: {
  title?: string;
  draftStatus: string;
  saving: boolean;
  numberPreview: string;
  workspaceControls?: ReactNode;
  onHelp: () => void;
}) {
  return (
    <header className="page-heading new-sale-heading purchase-heading">
      <div className="new-sale-title">
        <h1>{title}</h1>
        <span className="list-chip">Purchase</span>
        <span
          className={`draft-chip ${draftStatus.startsWith('Draft not') ? 'draft-chip--error' : ''}`}
          role="status"
        >
          {saving ? 'Saving purchase…' : draftStatus}
        </span>
      </div>
      <div className="new-sale-heading-actions">
        {workspaceControls}
        <div role="status">
          <span className="muted">{numberPreview}</span>
        </div>
        <Button onClick={onHelp}>
          Keyboard help <kbd>?</kbd>
        </Button>
      </div>
    </header>
  );
}

const KEY_HINTS: [string, string][] = [
  ['F2', 'Supplier'],
  ['Enter', 'Next cell'],
  ['Alt+N', 'New Supplier / Item'],
  ['Alt+↓', 'Last rates'],
  ['F8', 'Save'],
  ['F9', 'Save & New'],
  ['Esc', 'Back'],
  ['?', 'Keys'],
];

export function PurchaseActions({
  editing = false,
  dirty,
  saving,
  problem,
  warning,
  lastSaved,
  total,
  onCancel,
  onSave,
}: {
  /** Edit Purchase: one Save changes button, no Save & New. */
  editing?: boolean;
  dirty: boolean;
  saving: boolean;
  /** Why the last save did not work. */
  problem: string | null;
  /** About the Bill date, which can be scrolled away above. */
  warning?: string;
  lastSaved: string | null;
  total: string | null;
  onCancel: () => void;
  onSave: (andNew: boolean) => Promise<void>;
}) {
  return (
    <footer className="invoice-actions purchase-actions">
      {problem && (
        <p className="invoice-problem" role="alert">
          Not saved. <span>{problem}</span>
        </p>
      )}
      {warning && !problem && (
        <p className="invoice-problem invoice-problem--warning" role="status">
          Bill date: {warning}
        </p>
      )}
      {!dirty && lastSaved ? (
        <LastSaved record={lastSaved} />
      ) : (
        <div className="draft-status">
          <span className="status-dot" />
          <span>
            {dirty
              ? editing
                ? 'Changes not saved'
                : 'Purchase not saved'
              : 'Ready'}
          </span>
        </div>
      )}
      <div
        className="invoice-action-totals purchase-action-totals"
        role="group"
        aria-label="Purchase total"
      >
        <span>
          Total <strong>{total ? money(total) : '—'}</strong>
        </span>
      </div>
      <div className="action-buttons">
        <Button shortcut="Esc" onClick={onCancel} disabled={saving}>
          Cancel / Back
        </Button>
        {/* The key is part of the name here: "Save & New F9". */}
        {!editing && (
          <Button
            aria-keyshortcuts="Control+Shift+S F9"
            onClick={() => void onSave(true)}
            disabled={saving}
          >
            Save &amp; New <kbd>F9</kbd>
          </Button>
        )}
        <Button
          kind="main"
          aria-keyshortcuts="Control+S F8"
          onClick={() => void onSave(false)}
          busyText={saving ? 'Saving…' : undefined}
        >
          {editing ? 'Save changes' : 'Save purchase'} <kbd>F8</kbd>
        </Button>
      </div>
      <ul className="key-hint-bar" aria-label="Purchase keys">
        {KEY_HINTS.filter(
          ([key]) => !editing || (key !== 'F9' && key !== 'F2'),
        ).map(([key, action]) => (
          <li key={key}>
            <kbd>{key}</kbd> {action}
          </li>
        ))}
      </ul>
    </footer>
  );
}

export function PurchaseKeysHelp({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const rows: [string, ReactNode][] = [
    ['Focus Supplier', <kbd key="f2">F2</kbd>],
    ['Create Supplier or Item from its search field', <kbd key="n">Alt+N</kbd>],
    [
      'Choose search result',
      <>
        <kbd>↑</kbd> <kbd>↓</kbd> <kbd>Enter</kbd>
      </>,
    ],
    [
      'Next cell from Packs, Qty or Supplier bill no.',
      <kbd key="e">Enter</kbd>,
    ],
    ['Next item from Rate', <kbd key="r">Enter</kbd>],
    [
      'Next field from Round-off, Paid now or its Method',
      <kbd key="p">Enter</kbd>,
    ],
    ['Last 5 buy rates from Rate', <kbd key="d">Alt+↓</kbd>],
    [
      'Save purchase',
      <>
        <kbd>Ctrl+S</kbd> <kbd>F8</kbd>
      </>,
    ],
    [
      'Save & New',
      <>
        <kbd>Ctrl+Shift+S</kbd> <kbd>F9</kbd>
      </>,
    ],
    ['Close list or dialog', <kbd key="x">Esc</kbd>],
    [
      'Cancel / Back (asks before discarding)',
      <>
        <kbd>Esc</kbd> when nothing is open
      </>,
    ],
  ];
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Keyboard help"
      description="New Purchase keys"
    >
      <dl className="shortcut-list">
        {rows.map(([action, keys]) => (
          <div key={action}>
            <dt>{action}</dt>
            <dd>{keys}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

/** Shown after F8: the bill exactly as Rust saved it. */
export function PurchaseSavedSummary({
  bill,
  workspaceControls,
  onNew,
  onBack,
  onQuickPay,
}: {
  bill: PurchaseBill;
  workspaceControls?: ReactNode;
  onNew: () => void;
  onBack: () => void;
  /** Quick Pay (#101): Payment-Out with this bill prefilled. */
  onQuickPay?: () => void;
}) {
  return (
    <section
      className="purchase-workspace purchase-saved card"
      aria-labelledby="purchase-saved-title"
    >
      <header className="page-heading new-sale-heading purchase-heading">
        <div className="new-sale-title">
          <h1 id="purchase-saved-title">Purchase saved</h1>
          <span className="list-chip">Purchase</span>
        </div>
        <div className="new-sale-heading-actions">{workspaceControls}</div>
      </header>
      <p role="status" className="purchase-saved-number">
        Saved as <strong>{bill.purchaseNumber}</strong>
      </p>
      <dl className="purchase-saved-facts">
        <div>
          <dt>Supplier</dt>
          <dd>{bill.supplierName}</dd>
        </div>
        <div>
          <dt>Supplier bill no.</dt>
          <dd>{bill.supplierBillNo || '—'}</dd>
        </div>
        <div>
          <dt>Bill date</dt>
          <dd>{displayDate(bill.billDate)}</dd>
        </div>
        <div>
          <dt>Due date</dt>
          <dd>{bill.dueDate ? displayDate(bill.dueDate) : '—'}</dd>
        </div>
      </dl>
      <div
        className="register-scroll"
        role="region"
        aria-label="Saved lines"
        tabIndex={0}
      >
        <table className="history-table purchase-saved-lines">
          <thead>
            <tr>
              <th>Item</th>
              <th>Final Qty</th>
              <th className="amount-column">Rate</th>
              <th className="amount-column">Amount</th>
            </tr>
          </thead>
          <tbody>
            {bill.lines.map((line, index) => (
              <tr key={index}>
                <td>{line.itemName}</td>
                <td>
                  {line.finalQty} {line.unit}
                </td>
                <td className="amount-column">
                  {money(line.ratePaise)} /
                  {line.rateKind === 'PACK' ? 'pack' : 'unit'}
                </td>
                <td className="amount-column">{money(line.amountPaise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="purchase-saved-totals">
        <div>
          <dt>Subtotal</dt>
          <dd>{money(bill.subtotalPaise)}</dd>
        </div>
        {bill.discountPaise !== '0' && (
          <div>
            <dt>Discount</dt>
            <dd>−{money(bill.discountPaise)}</dd>
          </div>
        )}
        {bill.otherChargesPaise !== '0' && (
          <div>
            <dt>{bill.otherChargesLabel || 'Other charges'}</dt>
            <dd>{money(bill.otherChargesPaise)}</dd>
          </div>
        )}
        <div>
          <dt>Round-off</dt>
          <dd>{signedMoney(bill.roundOffPaise)}</dd>
        </div>
        <div className="grand-total">
          <dt>Total</dt>
          <dd>{money(bill.totalPaise)}</dd>
        </div>
        {bill.paidPaise !== '0' && (
          <div>
            <dt>Paid now</dt>
            <dd>{money(bill.paidPaise)}</dd>
          </div>
        )}
        <div>
          <dt>To pay on this bill</dt>
          <dd data-testid="purchase-saved-to-pay">{money(bill.toPayPaise)}</dd>
        </div>
      </dl>
      <div className="dialog-actions">
        <Button shortcut="Esc" onClick={onBack}>
          Done
        </Button>
        {onQuickPay && BigInt(bill.toPayPaise) > 0n && (
          <Button className="purchase-quick-pay" onClick={onQuickPay}>
            Quick Pay this bill
          </Button>
        )}
        <Button kind="main" onClick={onNew} autoFocus>
          Start next purchase
        </Button>
      </div>
    </section>
  );
}
