import { useState } from 'react';
import type {
  BillingApi,
  Business,
  Health,
} from '../../../../../packages/contracts';
import { ErrorBanner } from '../../components/ui';
import { errorMessage } from '../../lib/money';
import { BusinessForm } from '../business/BusinessForm';

export function Settings({
  api,
  business,
  onBusiness,
}: {
  api: BillingApi;
  business: Business;
  onBusiness: (business: Business) => void;
}) {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">WORKSPACE SETTINGS</p>
          <h1>Business & local data</h1>
          <p className="muted">Business details apply to future invoices.</p>
        </div>
      </div>
      <div className="settings-grid">
        <section className="card settings-card">
          <h2>Business profile</h2>
          <BusinessForm api={api} business={business} onSaved={onBusiness} />
        </section>
        <section className="card settings-card">
          <h2>Local database</h2>
          <p className="muted">
            Check database integrity without changing your records.
          </p>
          <ErrorBanner message={error} />
          <button
            className="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                setHealth(await api.health());
              } catch (cause) {
                setError(errorMessage(cause));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Checking…' : 'Check database health'}
          </button>
          {health && (
            <dl className="health-details">
              <div>
                <dt>Integrity</dt>
                <dd>{health.integrity}</dd>
              </div>
              <div>
                <dt>Foreign key violations</dt>
                <dd>{health.foreignKeyViolations}</dd>
              </div>
              <div>
                <dt>Schema version</dt>
                <dd>{health.schemaVersion}</dd>
              </div>
              <div>
                <dt>Database path</dt>
                <dd className="path-text">{health.databasePath}</dd>
              </div>
            </dl>
          )}
          <div className="scope-callout">
            <strong>Phase 1A scope</strong>
            <p>
              Column presets, backup and restore, invoice edits, cancellation,
              and general Payment-In are scheduled for later phases. Do not use
              this milestone for live business records.
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
