import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  OpeningReceivable,
  Party,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field, Modal } from '../../components/ui';
import { errorMessage, money, parseRupees } from '../../lib/money';

function rupees(paise: string) {
  const value = BigInt(paise);
  return `${value / 100n}.${(value % 100n).toString().padStart(2, '0')}`;
}

export function OpeningReceivables({
  api,
  parties,
  onChanged,
  onBusy,
}: {
  api: BillingApi;
  parties: Party[];
  onChanged: () => Promise<void>;
  onBusy?: (busy: boolean) => void;
}) {
  const [partyId, setPartyId] = useState('');
  const [rows, setRows] = useState<OpeningReceivable[]>([]);
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState<OpeningReceivable | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const lock = useRef(false);
  const requestKey = useRef(crypto.randomUUID());
  const requestIdentity = useRef('');
  useEffect(() => {
    onBusy?.(busy);
    return () => onBusy?.(false);
  }, [busy, onBusy]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setRows([]);
    api
      .listOpeningReceivables(partyId || null)
      .then((result) => {
        if (active) setRows(result);
      })
      .catch((cause) => {
        if (active) setError(errorMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, partyId, refresh]);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">OPENING BALANCES</p>
          <h1>Opening receivables</h1>
          <p className="muted">
            Outstanding combines unpaid invoices and independent opening
            balances. Manual openings are declared when creating a Party.
            Corrections are audited.
          </p>
        </div>
      </div>
      <ErrorBanner message={error} />
      {message && (
        <p className="scope-callout" role="status">
          {message}
        </p>
      )}
      <section className="card settings-card form-stack opening-register">
        <Field label="Filter opening receivables by Party">
          <select
            disabled={busy}
            value={partyId}
            onChange={(event) => {
              setPartyId(event.target.value);
              setError(null);
            }}
          >
            <option value="">All Parties</option>
            {parties.map((party) => (
              <option key={party.id} value={party.id}>
                {party.name}
              </option>
            ))}
          </select>
        </Field>
        {loading && <p role="status">Loading opening receivables…</p>}
        <div className="register-scroll">
          <table>
            <thead>
              <tr>
                <th>Party / cutoff</th>
                <th>Opening amount</th>
                <th>Allocated receipts</th>
                <th>Outstanding</th>
                <th>Provenance</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="opening-party-name">
                    {row.partyName}
                    <small className="record-subtitle">
                      {row.cutoffDate} · Revision {row.revision}
                    </small>
                  </td>
                  <td>{money(row.amountPaise)}</td>
                  <td>{money(row.paidPaise)}</td>
                  <td>
                    <span
                      className={`balance-pill ${BigInt(row.balancePaise) > 0n ? 'balance-pill--due' : BigInt(row.balancePaise) === 0n ? 'balance-pill--paid' : 'balance-pill--credit'}`}
                    >
                      {money(row.balancePaise)}
                    </span>
                  </td>
                  <td>
                    <details>
                      <summary>Source references</summary>
                      <p>
                        {row.source === 'MANUAL'
                          ? 'Source: Manual'
                          : `Import batch: ${row.batchId}`}
                      </p>
                      <p className="path-text">{row.sourceReferences}</p>
                      <p>Updated: {row.updatedAt}</p>
                    </details>
                  </td>
                  <td>
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() => {
                        setEditing(row);
                        setAmount(rupees(row.amountPaise));
                        setReason('');
                        setError(null);
                        requestKey.current = crypto.randomUUID();
                        requestIdentity.current = '';
                      }}
                    >
                      Correct opening amount for {row.partyName}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && !rows.length && (
          <p className="muted">No opening receivables found.</p>
        )}
      </section>
      <Modal
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setEditing(null);
        }}
        title="Correct opening receivable"
        description="A correction records an audited change to the opening amount. Receipts and outstanding are derived from valid allocations; you cannot edit the balance directly."
      >
        <ErrorBanner message={error} />
        {editing && (
          <form
            className="form-stack"
            onSubmit={(event) => {
              event.preventDefault();
              if (lock.current) return;
              void (async () => {
                setError(null);
                try {
                  const amountPaise = parseRupees(amount);
                  if (BigInt(amountPaise) < BigInt(editing.paidPaise))
                    throw new Error(
                      'Opening amount cannot be less than allocated receipts. Reverse eligible receipts first.',
                    );
                  if (!reason.trim())
                    throw new Error('Enter a reason for this correction');
                  lock.current = true;
                  setBusy(true);
                  const input = {
                    id: editing.id,
                    expectedRevision: editing.revision,
                    amountPaise,
                    reason,
                  };
                  const identity = JSON.stringify(input);
                  if (
                    requestIdentity.current &&
                    requestIdentity.current !== identity
                  )
                    requestKey.current = crypto.randomUUID();
                  requestIdentity.current = identity;
                  await api.correctOpeningReceivable({
                    ...input,
                    idempotencyKey: requestKey.current,
                  });
                  requestKey.current = crypto.randomUUID();
                  setEditing(null);
                  setMessage(
                    'Opening amount corrected. The audit trail and receipt allocations are preserved.',
                  );
                  setRefresh((value) => value + 1);
                  try {
                    await onChanged();
                  } catch (cause) {
                    setError(
                      `Correction saved; list refresh failed: ${errorMessage(cause)}`,
                    );
                  }
                } catch (cause) {
                  setError(errorMessage(cause));
                } finally {
                  lock.current = false;
                  setBusy(false);
                }
              })();
            }}
          >
            <p>
              {editing.partyName} · Current revision {editing.revision} ·
              Allocated receipts {money(editing.paidPaise)}
            </p>
            <fieldset disabled={busy} className="workflow-fieldset form-stack">
              <Field label="Corrected opening amount (₹)">
                <input
                  inputMode="decimal"
                  required
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
              </Field>
              <Field label="Reason for opening correction">
                <textarea
                  required
                  maxLength={1000}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </Field>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="button"
                  onClick={() => setEditing(null)}
                >
                  Cancel correction
                </button>
                <button
                  className="button primary"
                  type="submit"
                  disabled={!reason.trim()}
                >
                  {busy ? 'Saving correction…' : 'Save audited correction'}
                </button>
              </div>
            </fieldset>
          </form>
        )}
      </Modal>
    </>
  );
}
