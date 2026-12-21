import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  OpeningPayable,
  Party,
  SupplierStatement,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import {
  displayDate,
  errorMessage,
  money,
  parseRupees,
  todayInIndia,
} from '../../lib/money';
import {
  StatementPrintPreview,
  statementKindLabel,
  type SupplierStatementPrintData,
} from '../reports/StatementPrintPreview';

/**
 * Supplier side of a Supplier or Both party (#101): opening To pay (set
 * once, corrections audited), the supplier statement with the running To
 * pay, and Pay supplier. A Both party's To receive stays separate.
 */
export function SupplierPanel({
  api,
  party,
  onPay,
  onChanged,
}: {
  api: BillingApi;
  party: Party;
  onPay: () => void;
  onChanged: () => Promise<void>;
}) {
  const [opening, setOpening] = useState<OpeningPayable | null>(null);
  const [statement, setStatement] = useState<SupplierStatement | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [printData, setPrintData] = useState<SupplierStatementPrintData | null>(
    null,
  );
  useEffect(() => {
    let active = true;
    void Promise.all([
      Promise.resolve().then(() => api.listOpeningPayables(party.id)),
      Promise.resolve().then(() =>
        api.supplierStatement({ supplierId: party.id }),
      ),
    ])
      .then(([openings, rows]) => {
        if (!active) return;
        setOpening(
          (openings ?? []).find((row) => row.supplierId === party.id) ?? null,
        );
        setStatement(rows ?? null);
      })
      .catch((cause) => {
        if (active) setError(errorMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [api, party.id, version]);
  async function changed(text: string) {
    setMessage(text);
    setVersion((value) => value + 1);
    await onChanged();
  }
  return (
    <section className="supplier-panel" aria-label="Supplier side">
      <header className="supplier-panel-heading">
        <h3>
          <span className="work-chip work-chip--payment-out">Supplier</span> To
          pay {statement ? money(statement.closingBalancePaise) : '…'}
        </h3>
        <div className="action-buttons">
          <button
            type="button"
            className="button primary payment-out-save"
            aria-label={`Pay supplier ${party.name}`}
            onClick={onPay}
          >
            Pay supplier
          </button>
          <button
            type="button"
            className="button"
            disabled={!statement}
            onClick={() =>
              statement &&
              setPrintData({
                statement,
                fromDate: null,
                toDate: null,
                asOfDate: todayInIndia(),
              })
            }
          >
            Print supplier statement
          </button>
        </div>
      </header>
      <ErrorBanner message={error} />
      {message && (
        <p className="payment-out-notice" role="status">
          {message}
        </p>
      )}
      <OpeningToPay
        api={api}
        party={party}
        opening={opening}
        onSaved={changed}
      />
      {statement && <SupplierStatementTable statement={statement} />}
      <StatementPrintPreview
        api={api}
        data={null}
        supplier={printData}
        onClose={() => setPrintData(null)}
      />
    </section>
  );
}

function SupplierStatementTable({
  statement,
}: {
  statement: SupplierStatement;
}) {
  return (
    <div
      className="register-scroll"
      role="region"
      aria-label="Supplier statement"
      tabIndex={0}
    >
      <table className="supplier-statement-table">
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Type / reference</th>
            <th scope="col" className="text-right">
              Added
            </th>
            <th scope="col" className="text-right">
              Paid
            </th>
            <th scope="col" className="text-right">
              To pay
            </th>
          </tr>
        </thead>
        <tbody>
          {statement.rows.map((row) => (
            <tr key={`${row.kind}-${row.id}`}>
              <td>{displayDate(row.date)}</td>
              <td>
                {statementKindLabel(row.kind)}
                <small className="record-subtitle">{row.reference}</small>
              </td>
              <td className="text-right payment-money">
                {row.addedPaise === '0' ? '' : money(row.addedPaise)}
              </td>
              <td className="text-right payment-money">
                {row.paidPaise === '0' ? '' : money(row.paidPaise)}
              </td>
              <td className="text-right payment-money">
                {money(row.balancePaise)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="register-total-row">
            <th scope="row" colSpan={2}>
              Closing To pay
            </th>
            <td className="text-right">{money(statement.addedPaise)}</td>
            <td className="text-right">{money(statement.paidPaise)}</td>
            <td className="text-right">
              {money(statement.closingBalancePaise)}
            </td>
          </tr>
        </tfoot>
      </table>
      {!statement.rows.length && (
        <p className="muted">No purchases or payments yet.</p>
      )}
    </div>
  );
}

/** Set the opening To pay once; later fixes are audited corrections. */
function OpeningToPay({
  api,
  party,
  opening,
  onSaved,
}: {
  api: BillingApi;
  party: Party;
  opening: OpeningPayable | null;
  onSaved: (message: string) => Promise<void>;
}) {
  const [date, setDate] = useState(todayInIndia());
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [reason, setReason] = useState('');
  const [correcting, setCorrecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(crypto.randomUUID());
  const identity = useRef('');
  function requestKey(next: string) {
    if (identity.current && identity.current !== next)
      key.current = crypto.randomUUID();
    identity.current = next;
    return key.current;
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    let amountPaise: string;
    try {
      amountPaise = parseRupees(amount.trim());
    } catch {
      setError('Amount must be a positive amount with up to 2 decimals');
      return;
    }
    setBusy(true);
    try {
      if (opening) {
        const input = {
          id: opening.id,
          expectedRevision: opening.revision,
          amountPaise,
          reason: reason.trim(),
        };
        await api.correctOpeningPayable({
          ...input,
          idempotencyKey: requestKey(JSON.stringify(input)),
        });
        setCorrecting(false);
      } else {
        const input = {
          supplierId: party.id,
          openingDate: date,
          amountPaise,
          notes: notes.trim(),
        };
        await api.createOpeningPayable({
          ...input,
          idempotencyKey: requestKey(JSON.stringify(input)),
        });
      }
      key.current = crypto.randomUUID();
      identity.current = '';
      setAmount('');
      setReason('');
      setNotes('');
      await onSaved(
        opening ? 'Opening To pay corrected.' : 'Opening To pay saved.',
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="supplier-opening">
      <h4>Opening To pay</h4>
      {opening ? (
        <p>
          {money(opening.amountPaise)} on {displayDate(opening.openingDate)} ·
          Paid {money(opening.paidPaise)} · Due {money(opening.duePaise)}
          {!correcting && (
            <>
              {' '}
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setError(null);
                  setCorrecting(true);
                }}
              >
                Correct opening To pay
              </button>
            </>
          )}
        </p>
      ) : (
        <p className="muted">
          Old dues to this supplier from before you started. Set once.
        </p>
      )}
      {(!opening || correcting) && (
        <form
          className="supplier-opening-form"
          aria-label={opening ? 'Correct opening To pay' : 'Set opening To pay'}
          onSubmit={(event) => void submit(event)}
        >
          <ErrorBanner message={error} />
          <fieldset disabled={busy} className="workflow-fieldset">
            {!opening && (
              <Field label="Opening date">
                <input
                  type="date"
                  required
                  max={todayInIndia()}
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              </Field>
            )}
            <Field
              label={opening ? 'Correct amount (₹)' : 'Opening To pay (₹)'}
            >
              <input
                inputMode="decimal"
                required
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </Field>
            {opening ? (
              <Field label="Reason for correction">
                <input
                  required
                  maxLength={1000}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </Field>
            ) : (
              <Field label="Notes (optional)">
                <input
                  maxLength={1000}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                />
              </Field>
            )}
            <div className="dialog-actions">
              {opening && (
                <button
                  type="button"
                  className="button"
                  onClick={() => setCorrecting(false)}
                >
                  Cancel
                </button>
              )}
              <button type="submit" className="button primary">
                {busy
                  ? 'Saving…'
                  : opening
                    ? 'Save correction'
                    : 'Set opening To pay'}
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </div>
  );
}
