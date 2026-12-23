import { useEffect, useRef, useState } from 'react';
import { usePageMemory } from '../../components/pageMemory';
import { ListTable } from '../../components/register/ListTable';
import type {
  BillingApi,
  OpeningReceivable,
  Party,
} from '../../../../../packages/contracts';
import { Button, Input, Select, TextArea } from '../../components/FormControls';
import { FormDialog, useFormDialog } from '../../components/FormDialog';
import { ListHeading } from '../../components/register/ListParts';
import { registerRowKeys } from '../../components/register/rowKeyboard';
import { useToast } from '../../components/SaveMessages';
import { ErrorBanner, Field } from '../../components/ui';
import { displayTime } from '../../lib/displayTime';
import { displayDate, errorMessage, money, parseRupees } from '../../lib/money';

function rupees(paise: string) {
  const value = BigInt(paise);
  return `${value / 100n}.${(value % 100n).toString().padStart(2, '0')}`;
}

function amountProblem(amount: string, row: OpeningReceivable) {
  try {
    if (BigInt(parseRupees(amount)) >= BigInt(row.paidPaise)) return null;
    return `Cannot be less than ${money(row.paidPaise)}, which is already received. Reverse a receipt first.`;
  } catch (cause) {
    return errorMessage(cause);
  }
}

function OpeningCorrection({
  api,
  row,
  onBusy,
  onClose,
  onSaved,
}: {
  api: BillingApi;
  row: OpeningReceivable;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
  onSaved: (row: OpeningReceivable) => void;
}) {
  const form = useFormDialog(() => ({
    amount: rupees(row.amountPaise),
    reason: '',
  }));
  const { busy, values } = form;
  // A retry of the same correction keeps its key; a changed one gets a new key.
  const request = useRef({ key: crypto.randomUUID(), identity: '' });
  useEffect(() => {
    onBusy(busy);
    return () => onBusy(false);
  }, [busy, onBusy]);
  const found = {
    amount: amountProblem(values.amount, row),
    reason: values.reason.trim() ? null : 'Enter a reason.',
  };
  const problems = form.shown(found);
  async function send() {
    const input = {
      id: row.id,
      expectedRevision: row.revision,
      amountPaise: parseRupees(values.amount),
      reason: values.reason,
    };
    const identity = JSON.stringify(input);
    if (request.current.identity && request.current.identity !== identity)
      request.current.key = crypto.randomUUID();
    request.current.identity = identity;
    return api.correctOpeningReceivable({
      ...input,
      idempotencyKey: request.current.key,
    });
  }
  return (
    <FormDialog
      className="opening-dialog"
      title="Correct opening receivable"
      description={`${row.partyName} · already received ${money(row.paidPaise)}. Receipts stay as they are and the app works out what is still due. The old amount stays in the history.`}
      form={form}
      problems={problems}
      saveLabel="Save opening amount"
      onSave={() => void form.save(found, send, onSaved)}
      onClose={onClose}
    >
      <Field
        label="Corrected opening amount (₹)"
        required
        error={problems.amount}
      >
        <Input money {...form.bind('amount')} />
      </Field>
      <Field
        label="Reason for opening correction"
        required
        error={problems.reason}
      >
        <TextArea maxLength={1000} {...form.bind('reason')} />
      </Field>
    </FormDialog>
  );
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
  // The Party filter stays while the app is open (#77).
  const [partyId, setPartyId] = usePageMemory('openings', 'party', '');
  const [rows, setRows] = useState<OpeningReceivable[]>([]);
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState<OpeningReceivable | null>(null);
  const [saving, setSaving] = useState(false);
  const [reloading, setReloading] = useState(false);
  const busy = saving || reloading;
  const [error, setError] = useState<string | null>(null);
  const table = useRef<HTMLTableElement>(null);
  const toast = useToast();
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
  async function corrected(saved: OpeningReceivable) {
    setEditing(null);
    toast.saved(
      `Opening amount saved · ${money(saved.amountPaise)} · ${saved.partyName}`,
    );
    setRefresh((value) => value + 1);
    setReloading(true);
    try {
      await onChanged();
    } catch (cause) {
      setError(
        `The opening amount is saved, but the list did not reload: ${errorMessage(cause)}`,
      );
    } finally {
      setReloading(false);
    }
  }
  return (
    <div className="bill-list">
      <ListHeading title="Opening receivables" chip="Sale" />
      <p className="old-note">
        What each Party already owed you when you started with this app.
      </p>
      <ErrorBanner message={error} />
      <div className="list-tools">
        <Select
          aria-label="Filter opening receivables by Party"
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
        </Select>
      </div>
      {loading && (
        <p className="old-note" role="status">
          Loading opening receivables…
        </p>
      )}
      <div className="list-table-card old-table">
        <div className="register-scroll" onKeyDown={registerRowKeys(table)}>
          <ListTable
            name="Opening receivables"
            className="bill-table"
            ref={table}
          >
            <thead>
              <tr>
                <th>Party</th>
                <th>As of date</th>
                <th className="text-right">Opening amount</th>
                <th className="text-right">Paid</th>
                <th className="text-right">Still due</th>
                <th>Details</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.partyName}</td>
                  <td>{displayDate(row.cutoffDate)}</td>
                  <td className="sales-money">{money(row.amountPaise)}</td>
                  <td className="sales-money">{money(row.paidPaise)}</td>
                  <td
                    className="sales-money opening-due"
                    data-due={BigInt(row.balancePaise) > 0n || undefined}
                  >
                    {money(row.balancePaise)}
                  </td>
                  <td>
                    <details>
                      <summary>Where it came from</summary>
                      <p>
                        {row.source === 'MANUAL'
                          ? 'Typed by hand'
                          : `Import batch: ${row.batchId}`}
                      </p>
                      <p className="path-text">{row.sourceReferences}</p>
                      <p>
                        Changed {displayTime(row.updatedAt)} · version{' '}
                        {row.revision}
                      </p>
                    </details>
                  </td>
                  <td>
                    <Button
                      data-row-focus
                      aria-label={`Correct opening amount for ${row.partyName}`}
                      disabled={busy}
                      onClick={() => {
                        setEditing(row);
                        setError(null);
                      }}
                    >
                      Correct
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </ListTable>
          {!loading && !rows.length && (
            <div className="list-no-matches">
              <h2>No opening receivables found</h2>
            </div>
          )}
        </div>
      </div>
      {editing && (
        <OpeningCorrection
          api={api}
          row={editing}
          onBusy={setSaving}
          onClose={() => setEditing(null)}
          onSaved={(saved) => void corrected(saved)}
        />
      )}
    </div>
  );
}
