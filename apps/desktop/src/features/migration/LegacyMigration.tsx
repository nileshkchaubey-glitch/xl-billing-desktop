import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  LegacyImportPreview,
  LegacyImportResult,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage, money, todayInIndia } from '../../lib/money';

const IMPORT_CONFIRMATION = 'IMPORT INTO NEW PROFILE';

export function LegacyMigration({
  api,
  onBusy,
}: {
  api: BillingApi;
  onBusy?: (busy: boolean) => void;
}) {
  const [sourcePath, setSourcePath] = useState('');
  const [cutoffDate, setCutoffDate] = useState(todayInIndia());
  const [destinationParent, setDestinationParent] = useState('');
  const [syntheticOnly, setSyntheticOnly] = useState(true);
  const [confirmation, setConfirmation] = useState('');
  const [productionAcknowledged, setProductionAcknowledged] = useState(false);
  const [preview, setPreview] = useState<LegacyImportPreview | null>(null);
  const [partyMappings, setPartyMappings] = useState<Record<string, string>>(
    {},
  );
  const [mappingDirty, setMappingDirty] = useState(false);
  const [independentOpeningsApproved, setIndependentOpeningsApproved] =
    useState(false);
  const [result, setResult] = useState<LegacyImportResult | null>(null);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const generation = useRef(0);
  const mounted = useRef(true);
  const busy = progress !== '';
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current += 1;
    };
  }, []);
  useEffect(() => {
    onBusy?.(busy);
    return () => onBusy?.(false);
  }, [busy, onBusy]);

  function invalidate(resetMappings = true) {
    generation.current += 1;
    setPreview(null);
    setResult(null);
    setConfirmation('');
    setProductionAcknowledged(false);
    setError(null);
    if (resetMappings) {
      setPartyMappings({});
      setIndependentOpeningsApproved(false);
    }
    setMappingDirty(false);
  }
  async function perform(label: string, action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setProgress(label);
    setError(null);
    try {
      await action();
    } catch (cause) {
      if (mounted.current) setError(errorMessage(cause));
    } finally {
      lock.current = false;
      if (mounted.current) setProgress('');
    }
  }
  const canImport =
    preview !== null &&
    preview.errors.length === 0 &&
    !mappingDirty &&
    (BigInt(preview.openingTotalPaise) === 0n || independentOpeningsApproved) &&
    destinationParent.trim() !== '' &&
    confirmation === IMPORT_CONFIRMATION &&
    (syntheticOnly || productionAcknowledged) &&
    result === null;
  return (
    <section className="card settings-card form-stack">
      <h2>Import legacy billing backup</h2>
      <p className="muted">
        Preview an unchanged Chrome JSON export. Validated invoices and receipts
        join regular Sales, Payments, Party statements and Reports. Invoice debt
        is counted once; only verified independent debt can become opening
        receivables. Import creates a separate profile, preserves this
        workspace, and selects the imported business for the next normal
        application launch.
      </p>
      <ErrorBanner message={error} />
      {busy && <p role="status">{progress}</p>}
      <fieldset disabled={busy} className="workflow-fieldset form-stack">
        <legend>Step 1 — Select and validate</legend>
        <button
          className="button"
          onClick={() => {
            void perform('Choosing a JSON backup…', async () => {
              const selected = await api.selectLegacyBackup();
              if (selected === null || !mounted.current) return;
              invalidate();
              setSourcePath(selected);
            });
          }}
        >
          Browse for legacy JSON
        </button>
        <Field
          label="Legacy JSON file"
          hint="You can also enter the full local file path."
        >
          <input
            value={sourcePath}
            onChange={(event) => {
              invalidate();
              setSourcePath(event.target.value);
            }}
          />
        </Field>
        <Field
          label="Migration cutoff date"
          hint="Resolve all legacy entries and payments through this date before final cutover."
        >
          <input
            type="date"
            value={cutoffDate}
            onChange={(event) => {
              invalidate();
              setCutoffDate(event.target.value);
            }}
          />
        </Field>
        <button
          className="button"
          disabled={!sourcePath.trim() || !cutoffDate}
          onClick={() => {
            void perform(
              'Validating source and reconciling records…',
              async () => {
                invalidate(false);
                const requestGeneration = generation.current;
                const checked = await api.previewLegacyImport({
                  sourcePath,
                  cutoffDate,
                  partyMappings,
                  independentOpeningsApproved,
                });
                if (mounted.current && requestGeneration === generation.current)
                  setPreview(checked);
              },
            );
          }}
        >
          Validate and preview import
        </button>
      </fieldset>
      {preview && (
        <div className="backup-verified" aria-label="Legacy import preview">
          <h3>
            {mappingDirty
              ? 'Validate the changed import choices'
              : preview.errors.length
                ? 'Resolve import errors'
                : 'Source validation passed'}
          </h3>
          {(preview.errors.length > 0 || mappingDirty) && (
            <p>
              Invoice balances and independent opening debt are provisional
              until every financial blocker is resolved and all choices are
              revalidated.
            </p>
          )}
          <dl className="health-details">
            <div>
              <dt>Business</dt>
              <dd>{preview.business.name}</dd>
            </div>
            <div>
              <dt>Export created</dt>
              <dd>{preview.createdAt}</dd>
            </div>
            <div>
              <dt>Cutoff date</dt>
              <dd>{preview.cutoffDate}</dd>
            </div>
            <div>
              <dt>Source SHA-256</dt>
              <dd className="path-text">{preview.sourceSha256}</dd>
            </div>
            <div>
              <dt>Active source invoice total</dt>
              <dd>{money(preview.sourceTotalPaise)}</dd>
            </div>
            <div>
              <dt>Cash on active source invoices</dt>
              <dd>{money(preview.sourcePaidPaise)}</dd>
            </div>
            <div>
              <dt>Independent opening debt</dt>
              <dd>{money(preview.openingTotalPaise)}</dd>
            </div>
            <div>
              <dt>Unified invoices / receipts</dt>
              <dd>
                {preview.invoiceCount ?? 0} / {preview.paymentCount ?? 0}
              </dd>
            </div>
            <div>
              <dt>Active invoice outstanding</dt>
              <dd>{money(preview.invoiceOutstandingPaise ?? '0')}</dd>
            </div>
            <div>
              <dt>Settlement discounts (non-cash)</dt>
              <dd>{money(preview.settlementDiscountPaise ?? '0')}</dd>
            </div>
            <div>
              <dt>Parties / Items / Provenance records</dt>
              <dd>
                {preview.parties.length} / {preview.itemCount} /{' '}
                {preview.archiveCount}
              </dd>
            </div>
            <div>
              <dt>Cancelled records</dt>
              <dd>{preview.cancelledCount}</dd>
            </div>
          </dl>
          <h3>Source collections</h3>
          <ul>
            {Object.entries(preview.collectionCounts).map(([name, count]) => (
              <li key={name}>
                {name}: {count}
              </li>
            ))}
          </ul>
          {preview.partyResolutions.length > 0 && (
            <fieldset disabled={busy} className="workflow-fieldset form-stack">
              <legend>Resolve Parties for imported invoices</legend>
              <p>
                Choose a Party only after verifying the customer identity. Names
                are source evidence, never an automatic match. If no exported
                Party is correct, resolve it in the legacy application and
                export again.
              </p>
              {preview.partyResolutions.map((entry) => (
                <Field
                  key={entry.invoiceSourceId}
                  label={`Party for ${entry.reference} (${entry.invoiceSourceId})`}
                  hint={`Source Party: ${entry.partyName || 'Name absent'}; ID: ${entry.sourcePartyId || 'Absent'}. Unpaid: ${money(entry.outstandingPaise)}.`}
                >
                  <select
                    value={partyMappings[entry.invoiceSourceId] ?? ''}
                    onChange={(event) => {
                      const next = { ...partyMappings };
                      if (event.target.value)
                        next[entry.invoiceSourceId] = event.target.value;
                      else delete next[entry.invoiceSourceId];
                      generation.current += 1;
                      setPartyMappings(next);
                      setMappingDirty(true);
                      setConfirmation('');
                      setProductionAcknowledged(false);
                      setResult(null);
                    }}
                  >
                    <option value="">Select a verified Party</option>
                    {preview.parties.map((party) => (
                      <option key={party.sourceId} value={party.sourceId}>
                        {party.name} — {party.sourceId}
                      </option>
                    ))}
                  </select>
                </Field>
              ))}
              <p>
                After selecting Parties, use “Validate and preview import” above
                to reconcile the imported invoices and independent opening debt.
              </p>
            </fieldset>
          )}
          <h3>Independent debt not represented by invoices</h3>
          <p>
            Do not approve invoice balances here. Existing opening entries in
            other profiles are preserved; they are not converted or deleted.
          </p>
          <label className="backup-option">
            <input
              type="checkbox"
              checked={independentOpeningsApproved}
              disabled={busy}
              onChange={(event) => {
                generation.current += 1;
                setIndependentOpeningsApproved(event.target.checked);
                setMappingDirty(true);
                setConfirmation('');
                setProductionAcknowledged(false);
                setResult(null);
              }}
            />
            I have reconciled and approve only genuine independent opening debt
            not represented by imported invoices. Revalidate after changing this
            choice.
          </label>
          <div className="register-scroll">
            <table>
              <thead>
                <tr>
                  <th>Party</th>
                  <th>Source ID</th>
                  <th>Opening amount</th>
                </tr>
              </thead>
              <tbody>
                {preview.parties.map((party) => (
                  <tr key={party.sourceId}>
                    <td>{party.name}</td>
                    <td>{party.sourceId}</td>
                    <td>{money(party.openingPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.warnings.length > 0 && (
            <>
              <h3>Warnings to review — these do not block import</h3>
              <ul>
                {preview.warnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            </>
          )}
          {preview.errors.length > 0 && (
            <div role="alert">
              <h3>Financial or mapping blockers — import blocked</h3>
              <ul>
                {preview.errors.map((issue, index) => (
                  <li key={index}>{issue}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      <fieldset disabled={busy} className="workflow-fieldset form-stack">
        <legend>Step 2 — Create a separate profile</legend>
        <button
          className="button"
          onClick={() => {
            void perform('Choosing an import destination…', async () => {
              const selected = await api.selectBackupFolder(
                'RESTORE_DESTINATION',
              );
              if (selected === null || !mounted.current) return;
              setDestinationParent(selected);
              setConfirmation('');
              setResult(null);
            });
          }}
        >
          Browse for import destination
        </button>
        <Field
          label="Import destination folder"
          hint="A uniquely named new profile will be created inside this existing folder."
        >
          <input
            value={destinationParent}
            onChange={(event) => {
              setDestinationParent(event.target.value);
              setConfirmation('');
              setResult(null);
            }}
          />
        </Field>
        <Field label="Import mode">
          <select
            value={syntheticOnly ? 'SYNTHETIC' : 'PRODUCTION'}
            onChange={(event) => {
              setSyntheticOnly(event.target.value === 'SYNTHETIC');
              setProductionAcknowledged(false);
              setConfirmation('');
              setResult(null);
            }}
          >
            <option value="SYNTHETIC">Synthetic acceptance profile</option>
            <option value="PRODUCTION">
              Owner-approved final business cutover
            </option>
          </select>
        </Field>
        {!syntheticOnly && (
          <label className="backup-option">
            <input
              type="checkbox"
              checked={productionAcknowledged}
              onChange={(event) =>
                setProductionAcknowledged(event.target.checked)
              }
            />
            I am the owner, have stopped legacy billing, preserved independent
            source copies, and approved this final cutover.
          </label>
        )}
        <Field
          label="Import confirmation"
          hint={`Review every total and warning, then type ${IMPORT_CONFIRMATION}`}
        >
          <input
            autoComplete="off"
            spellCheck={false}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
          />
        </Field>
        <button
          className="button primary"
          disabled={!canImport}
          onClick={() => {
            if (!preview || !canImport) return;
            void perform(
              'Importing and verifying a new profile… Keep XL Billing open.',
              async () => {
                const imported = await api.importLegacy({
                  sourcePath,
                  cutoffDate,
                  sourceSha256: preview.sourceSha256,
                  destinationParent,
                  confirmation,
                  syntheticOnly,
                  partyMappings: preview.partyMappings,
                  independentOpeningsApproved,
                });
                if (!mounted.current) return;
                setResult(imported);
                setConfirmation('');
              },
            );
          }}
        >
          Import into new profile
        </button>
      </fieldset>
      {result && (
        <aside className="scope-callout" aria-label="Open imported profile">
          <h3>Import verified in a new profile</h3>
          <p>
            Parties: {result.partyCount}; Items: {result.itemCount}; Invoices:{' '}
            {result.invoiceCount ?? 0}; Receipts: {result.paymentCount ?? 0};
            Provenance records: {result.archiveCount}; Independent opening debt:{' '}
            {money(result.openingTotalPaise)}.
          </p>
          <p>
            Batch: {result.batchId}. Source SHA-256:{' '}
            <span className="path-text">{result.sourceSha256}</span>
          </p>
          <p>
            New profile: <span className="path-text">{result.directory}</span>
          </p>
          <ol>
            <li>Close XL Billing normally when this operation finishes.</li>
            <li>Reopen XL Billing using the normal installed-app shortcut.</li>
            <li>
              Verify the imported business, Sales, Payments and Party
              outstanding before starting billing.
            </li>
          </ol>
          <p>
            The normal shortcut will open the imported business. Other business
            profiles and the original JSON remain unchanged. No command line or
            shortcut editing is required.
          </p>
        </aside>
      )}
    </section>
  );
}
