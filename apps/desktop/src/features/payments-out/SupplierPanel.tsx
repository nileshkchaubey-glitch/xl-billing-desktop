import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  OpeningPayable,
  Party,
  SupplierStatement,
} from '../../../../../packages/contracts';
import { DiscardDialog } from '../../components/DiscardDialog';
import { ListTable } from '../../components/register/ListTable';
import { enterNext } from '../../components/enterNext';
import { Button, Input } from '../../components/FormControls';
import { useToast } from '../../components/SaveMessages';
import { ErrorBanner, Field } from '../../components/ui';
import {
  displayDate,
  errorMessage,
  money,
  parseDisplayDate,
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
  onDirty,
  onBusy,
}: {
  api: BillingApi;
  party: Party;
  onPay: () => void;
  onChanged: () => Promise<void>;
  /** True while something typed for the opening To pay is not saved. */
  onDirty?: (dirty: boolean) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [opening, setOpening] = useState<OpeningPayable | null>(null);
  const [statement, setStatement] = useState<SupplierStatement | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [printData, setPrintData] = useState<SupplierStatementPrintData | null>(
    null,
  );
  useEffect(() => {
    let active = true;
    setError(null);
    const failed = (cause: unknown) => {
      if (active) setError(errorMessage(cause));
    };
    // Read apart, so a statement that fails does not hide the opening To pay.
    Promise.resolve()
      .then(() => api.listOpeningPayables(party.id))
      .then((openings) => {
        if (!active) return;
        setOpening(
          (openings ?? []).find((row) => row.supplierId === party.id) ?? null,
        );
        setReady(true);
      })
      .catch(failed);
    Promise.resolve()
      .then(() => api.supplierStatement({ supplierId: party.id }))
      .then((rows) => {
        if (active) setStatement(rows ?? null);
      })
      .catch(failed);
    return () => {
      active = false;
    };
  }, [api, party.id, version]);
  async function changed(saved: OpeningPayable) {
    setOpening(saved);
    setVersion((value) => value + 1);
    try {
      await onChanged();
    } catch (cause) {
      setError(`Saved, but the list is not refreshed: ${errorMessage(cause)}`);
    }
  }
  return (
    <section className="supplier-panel" aria-label="Supplier side">
      <header className="supplier-panel-heading">
        <h3>
          <span className="work-chip work-chip--payment-out">Supplier</span> To
          pay {statement ? money(statement.closingBalancePaise) : '…'}
        </h3>
        <div className="action-buttons">
          <Button
            kind="main"
            aria-label={`Pay supplier ${party.name}`}
            onClick={onPay}
          >
            Pay supplier
          </Button>
          <Button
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
          </Button>
        </div>
      </header>
      <ErrorBanner message={error} />
      {error && (
        <Button onClick={() => setVersion((value) => value + 1)}>
          Try again
        </Button>
      )}
      {ready && (
        <OpeningToPay
          api={api}
          party={party}
          opening={opening}
          onSaved={changed}
          onDirty={onDirty}
          onBusy={onBusy}
        />
      )}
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
      <ListTable name="Supplier statement" className="supplier-statement-table">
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
      </ListTable>
      {!statement.rows.length && (
        <p className="muted">No purchases or payments yet.</p>
      )}
    </div>
  );
}

type OpeningProblems = Partial<Record<'date' | 'amount' | 'reason', string>>;

/** Set the opening To pay once; later fixes are audited corrections. */
function OpeningToPay({
  api,
  party,
  opening,
  onSaved,
  onDirty,
  onBusy,
}: {
  api: BillingApi;
  party: Party;
  opening: OpeningPayable | null;
  onSaved: (saved: OpeningPayable) => Promise<void>;
  onDirty?: (dirty: boolean) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const toast = useToast();
  const [today] = useState(() => displayDate(todayInIndia()));
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [reason, setReason] = useState('');
  const [correcting, setCorrecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<OpeningProblems>({});
  const [problemsShown, setProblemsShown] = useState(0);
  const [discarding, setDiscarding] = useState(false);
  const section = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const lock = useRef(false);
  // The field in use is locked while saving; it gets the focus back after.
  const lastField = useRef<HTMLElement | null>(null);
  const failed = useRef(false);
  const key = useRef(crypto.randomUUID());
  const identity = useRef('');
  const dirty =
    (!opening && date !== today) ||
    [amount, notes, reason].some((text) => text.trim() !== '');
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);
  useEffect(() => {
    onBusy?.(busy);
    return () => onBusy?.(false);
  }, [busy, onBusy]);
  useEffect(() => {
    if (busy || !failed.current) return;
    lastField.current?.focus();
  }, [busy]);
  useEffect(
    () => () => {
      // The typed work is gone with this form, so its message goes too.
      if (failed.current) toast.clear();
    },
    [toast],
  );
  useEffect(() => {
    // After a bad save: the first field in red.
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [problemsShown]);
  function requestKey(next: string) {
    if (identity.current && identity.current !== next)
      key.current = crypto.randomUUID();
    identity.current = next;
    return key.current;
  }
  function changed(field?: keyof OpeningProblems) {
    if (field) setProblems((current) => ({ ...current, [field]: undefined }));
  }
  function reset() {
    setDate(today);
    setAmount('');
    setNotes('');
    setReason('');
    setProblems({});
    setCorrecting(false);
    setDiscarding(false);
    // The form or its Cancel button goes away: keep the focus here.
    section.current?.focus();
  }
  function cancel() {
    if (dirty) setDiscarding(true);
    else if (correcting) reset();
  }
  /** Checks what was typed; Rust checks everything again. */
  function check() {
    const found: OpeningProblems = {};
    let amountPaise = '';
    let openingDate = '';
    try {
      amountPaise = parseRupees(amount.trim());
      if (!opening && BigInt(amountPaise) === 0n)
        found.amount = 'Amount must be more than 0.';
    } catch {
      found.amount = 'Enter a number like 500 or 500.50.';
    }
    if (opening) {
      if (!reason.trim()) found.reason = 'Write a reason.';
    } else {
      try {
        openingDate = parseDisplayDate(date.trim());
        if (openingDate > todayInIndia())
          found.date = 'Date cannot be after today.';
      } catch {
        found.date = 'Enter the date as DD/MM/YYYY.';
      }
    }
    return Object.keys(found).length ? { found } : { amountPaise, openingDate };
  }
  async function save() {
    if (lock.current) return;
    toast.clear();
    failed.current = false;
    const checked = check();
    if (checked.found) {
      setProblems(checked.found);
      setProblemsShown((count) => count + 1);
      return;
    }
    const { amountPaise, openingDate } = checked;
    lastField.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    lock.current = true;
    setBusy(true);
    try {
      let saved: OpeningPayable;
      if (opening) {
        const input = {
          id: opening.id,
          expectedRevision: opening.revision,
          amountPaise,
          reason: reason.trim(),
        };
        saved = await api.correctOpeningPayable({
          ...input,
          idempotencyKey: requestKey(JSON.stringify(input)),
        });
      } else {
        const input = {
          supplierId: party.id,
          openingDate,
          amountPaise,
          notes: notes.trim(),
        };
        saved = await api.createOpeningPayable({
          ...input,
          idempotencyKey: requestKey(JSON.stringify(input)),
        });
      }
      key.current = crypto.randomUUID();
      identity.current = '';
      reset();
      toast.saved(
        `Opening To pay ${opening ? 'corrected' : 'saved'} · ${money(amountPaise)} · ${party.name}`,
      );
      await onSaved(saved);
    } catch (cause) {
      failed.current = true;
      toast.notSaved(errorMessage(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  /** These keys work only while the focus is in this form. */
  function keys(event: React.KeyboardEvent<HTMLFormElement>) {
    const ctrlS =
      event.ctrlKey &&
      !event.altKey &&
      !event.metaKey &&
      event.key.toLowerCase() === 's';
    if (ctrlS || event.key === 'F8') {
      event.preventDefault();
      if (!event.repeat) void save();
    } else if (event.key === 'Escape' && (dirty || correcting)) {
      event.preventDefault();
      if (!busy) cancel();
    } else enterNext(event);
  }
  const amountField = (
    <Field
      label={opening ? 'Correct amount (₹)' : 'Opening To pay (₹)'}
      required
      error={problems.amount}
    >
      <Input
        money
        autoFocus={opening !== null}
        value={amount}
        onChange={(event) => {
          changed('amount');
          setAmount(event.target.value);
        }}
      />
    </Field>
  );
  return (
    <div className="supplier-opening" ref={section} tabIndex={-1}>
      <h4>Opening To pay</h4>
      {opening ? (
        <p>
          {money(opening.amountPaise)} on {displayDate(opening.openingDate)} ·
          Paid {money(opening.paidPaise)} · Due {money(opening.duePaise)}
          {!correcting && (
            <>
              {' '}
              <Button onClick={() => setCorrecting(true)}>
                Correct opening To pay
              </Button>
            </>
          )}
        </p>
      ) : (
        <p>What you had to pay before you started using this app. Set once.</p>
      )}
      {(!opening || correcting) && (
        <form
          ref={form}
          className="supplier-opening-form"
          aria-label={opening ? 'Correct opening To pay' : 'Set opening To pay'}
          noValidate
          onKeyDown={keys}
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={busy} className="workflow-fieldset">
            {opening ? (
              <>
                {amountField}
                <Field
                  label="Reason for correction"
                  required
                  error={problems.reason}
                >
                  <Input
                    maxLength={1000}
                    value={reason}
                    onChange={(event) => {
                      changed('reason');
                      setReason(event.target.value);
                    }}
                  />
                </Field>
              </>
            ) : (
              <>
                <Field label="Opening date" required error={problems.date}>
                  <Input
                    inputMode="numeric"
                    placeholder="DD/MM/YYYY"
                    maxLength={10}
                    value={date}
                    onChange={(event) => {
                      changed('date');
                      setDate(event.target.value);
                    }}
                  />
                </Field>
                {amountField}
                <Field label="Notes">
                  <Input
                    maxLength={1000}
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                  />
                </Field>
              </>
            )}
          </fieldset>
          <div className="supplier-opening-actions">
            {Object.values(problems).some(Boolean) && (
              <p role="alert">Not saved. Check the fields in red.</p>
            )}
            {(opening || dirty) && (
              <Button shortcut="Esc" disabled={busy} onClick={cancel}>
                Cancel
              </Button>
            )}
            <Button
              kind="main"
              type="submit"
              shortcut="F8"
              aria-keyshortcuts="F8 Control+S"
              busyText={busy ? 'Saving…' : undefined}
            >
              {opening ? 'Save correction' : 'Set opening To pay'}
            </Button>
          </div>
        </form>
      )}
      <DiscardDialog
        open={discarding}
        message={`The opening To pay of ${party.name} is not saved.`}
        onKeepEditing={() => setDiscarding(false)}
        onDiscard={() => {
          toast.clear();
          failed.current = false;
          reset();
        }}
      />
    </div>
  );
}
