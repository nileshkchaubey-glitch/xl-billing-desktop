import { useState } from 'react';
import type {
  BillingApi,
  Business,
  Health,
  WorkspacePreferences,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { PageHeader } from '../../components/PageHeader';
import { errorMessage } from '../../lib/money';
import { LocalBackup } from './LocalBackup';
import { MasterCsvExchange } from './MasterCsvExchange';
import { BusinessForm } from '../business/BusinessForm';
import { EntryColumnPreset } from '../../components/EntryColumnPreset';
import { InvoiceNumberingSettings } from './InvoiceNumberingSettings';
import { InvoicePrintSettings } from './InvoicePrintSettings';
import { GoogleDriveConnection } from './GoogleDriveConnection';
import { GoogleDriveBackup } from './GoogleDriveBackup';
import { EncryptedRestore } from './EncryptedRestore';
import { MANUAL_DRIVE_BACKUP_ENABLED } from '../../lib/build-features';

export function Settings({
  api,
  business,
  onBusiness,
  preferences = { density: 'COMFORTABLE', salesColumns: 'DETAILED' },
  onPreferences,
  onBackupBusy,
  onWorkspaceOpened,
  onMastersUpdated,
  onNumberingBusy,
  previewInvoiceId,
}: {
  onBackupBusy?: (busy: boolean) => void;
  onWorkspaceOpened?: () => void;
  onMastersUpdated?: () => void;
  onNumberingBusy?: (busy: boolean) => void;
  previewInvoiceId?: string;
  api: BillingApi;
  business: Business;
  onBusiness: (business: Business) => void;
  preferences?: WorkspacePreferences;
  onPreferences?: (preferences: WorkspacePreferences) => void;
}) {
  const [density, setDensity] = useState(preferences.density);
  const [columns, setColumns] = useState(preferences.salesColumns);
  const [entryColumns, setEntryColumns] = useState<'STANDARD' | 'DETAILS'>(
    preferences.entryColumns ?? 'STANDARD',
  );
  const [preferenceError, setPreferenceError] = useState<string | null>(null);
  const [preferenceBusy, setPreferenceBusy] = useState(false);
  const [preferenceMessage, setPreferenceMessage] = useState<string | null>(
    null,
  );
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [businessOpen, setBusinessOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [selectedSection, setSelectedSection] = useState('settings-backup');
  const [driveConnectionVersion, setDriveConnectionVersion] = useState(0);
  return (
    <>
      <PageHeader
        eyebrow="WORKSPACE SETTINGS"
        title="Settings"
        description="Protect your records and make this workspace your own."
      />
      <div className="settings-layout">
        <nav
          className="settings-section-nav"
          aria-label="Settings sections"
          onClickCapture={(event) => {
            const anchor = (event.target as HTMLElement).closest('a');
            const section = anchor?.hash.slice(1);
            if (section?.startsWith('settings-')) setSelectedSection(section);
          }}
        >
          <a
            href="#settings-backup"
            aria-label="Backup & Restore"
            aria-current={
              selectedSection === 'settings-backup' ? 'location' : undefined
            }
          >
            Backup & Restore
            <small>Local computer or USB</small>
          </a>
          {MANUAL_DRIVE_BACKUP_ENABLED && (
            <a
              href="#settings-manual-drive"
              aria-label="Backup to Drive"
              aria-current={
                selectedSection === 'settings-manual-drive'
                  ? 'location'
                  : undefined
              }
            >
              Backup to Drive
              <small>Manual encrypted copy</small>
            </a>
          )}
          <a
            href="#settings-local-restore"
            aria-label="Restore local backup"
            aria-current={
              selectedSection === 'settings-local-restore'
                ? 'location'
                : undefined
            }
          >
            Restore local backup
            <small>Check and open a separate copy</small>
          </a>
          {MANUAL_DRIVE_BACKUP_ENABLED && (
            <a
              href="#settings-encrypted-restore"
              aria-label="Restore encrypted backup"
              aria-current={
                selectedSection === 'settings-encrypted-restore'
                  ? 'location'
                  : undefined
              }
            >
              Restore encrypted backup
              <small>Downloaded file and passphrase</small>
            </a>
          )}
          <a
            href="#settings-master-csv"
            aria-current={
              selectedSection === 'settings-master-csv' ? 'location' : undefined
            }
          >
            Excel / CSV
          </a>
          <a
            href="#settings-business"
            aria-current={
              selectedSection === 'settings-business' ? 'location' : undefined
            }
            onClick={() => setBusinessOpen(true)}
          >
            Business details
          </a>
          <a
            href="#settings-layout"
            aria-current={
              selectedSection === 'settings-layout' ? 'location' : undefined
            }
          >
            Workspace layout
          </a>
          <a
            href="#settings-numbering"
            aria-current={
              selectedSection === 'settings-numbering' ? 'location' : undefined
            }
          >
            Invoice Numbering
          </a>
          <a
            href="#settings-print"
            aria-current={
              selectedSection === 'settings-print' ? 'location' : undefined
            }
          >
            Invoice Print
          </a>
          <a
            href="#settings-diagnostics"
            onClick={() => setDiagnosticsOpen(true)}
            aria-current={
              selectedSection === 'settings-diagnostics'
                ? 'location'
                : undefined
            }
          >
            Diagnostics
          </a>
        </nav>
        <div className="settings-content">
          <LocalBackup
            api={api}
            onBusy={onBackupBusy}
            onWorkspaceOpened={onWorkspaceOpened}
          />
          {MANUAL_DRIVE_BACKUP_ENABLED && (
            <section
              id="settings-manual-drive"
              className="settings-backup-group"
              tabIndex={-1}
              aria-labelledby="settings-manual-drive-heading"
            >
              <h2 id="settings-manual-drive-heading">Backup to Drive</h2>
              <p className="muted">
                Connect your own Google account. Each manual backup requires
                your recovery passphrase and upload approval. Keep local backups
                too.
              </p>
              <GoogleDriveConnection
                api={api}
                onChanged={() =>
                  setDriveConnectionVersion((value) => value + 1)
                }
              />
              <GoogleDriveBackup key={driveConnectionVersion} api={api} />
            </section>
          )}
          {MANUAL_DRIVE_BACKUP_ENABLED && (
            <div id="settings-encrypted-restore" tabIndex={-1}>
              <EncryptedRestore
                api={api}
                onBusy={onBackupBusy}
                onWorkspaceOpened={onWorkspaceOpened}
              />
            </div>
          )}
          <MasterCsvExchange api={api} onApplied={onMastersUpdated} />
          <InvoicePrintSettings
            api={api}
            preferences={preferences}
            previewInvoiceId={previewInvoiceId}
            onSaved={onPreferences}
          />
          <section id="settings-numbering" className="card settings-card">
            <h2>Invoice Numbering</h2>
            <InvoiceNumberingSettings api={api} onBusy={onNumberingBusy} />
          </section>
          <details
            id="settings-business"
            className="card settings-card settings-business"
            open={businessOpen}
            onToggle={(event) => setBusinessOpen(event.currentTarget.open)}
          >
            <summary>Business details</summary>
            <p className="muted">
              Changes apply to future invoices. Saved invoice snapshots stay
              unchanged.
            </p>
            <BusinessForm api={api} business={business} onSaved={onBusiness} />
          </details>
          <details
            id="settings-diagnostics"
            className="card settings-card settings-diagnostics"
            open={diagnosticsOpen}
            onToggle={(event) => setDiagnosticsOpen(event.currentTarget.open)}
          >
            <summary>Database diagnostics</summary>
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
                  <dt>Startup backup</dt>
                  <dd>{health.startupBackupStatus ?? 'Status unavailable'}</dd>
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
          </details>
          <section
            id="settings-layout"
            className="card settings-card settings-preferences"
          >
            <h2>Workspace layout</h2>
            <p className="muted">
              Save the table density and column defaults used on this device.
            </p>
            <ErrorBanner message={preferenceError} />
            <form
              className="form-stack"
              onSubmit={async (event) => {
                event.preventDefault();
                if (preferenceBusy) return;
                setPreferenceBusy(true);
                setPreferenceError(null);
                setPreferenceMessage(null);
                try {
                  const saved = await api.savePreferences({
                    density,
                    salesColumns: columns,
                    entryColumns,
                  });
                  onPreferences?.(saved);
                  setPreferenceMessage(
                    'Workspace layout saved on this device.',
                  );
                } catch (cause) {
                  setPreferenceError(errorMessage(cause));
                } finally {
                  setPreferenceBusy(false);
                }
              }}
            >
              <Field label="Table density">
                <select
                  disabled={preferenceBusy}
                  value={density}
                  onChange={(event) =>
                    setDensity(
                      event.target.value as WorkspacePreferences['density'],
                    )
                  }
                >
                  <option value="COMFORTABLE">Comfortable</option>
                  <option value="COMPACT">Compact</option>
                </select>
              </Field>
              <Field label="Sales column preset">
                <select
                  disabled={preferenceBusy}
                  value={columns}
                  onChange={(event) =>
                    setColumns(
                      event.target
                        .value as WorkspacePreferences['salesColumns'],
                    )
                  }
                >
                  <option value="STANDARD">
                    Standard: Date always shown; Received optional (off)
                  </option>
                  <option value="DETAILED">
                    Detailed: Date always shown; Received optional (on)
                  </option>
                </select>
              </Field>
              <EntryColumnPreset
                value={entryColumns}
                disabled={preferenceBusy}
                onChange={setEntryColumns}
              />
              <button className="button primary" disabled={preferenceBusy}>
                {preferenceBusy ? 'Saving layout…' : 'Save workspace layout'}
              </button>
              {preferenceMessage && <p role="status">{preferenceMessage}</p>}
            </form>
          </section>
        </div>
      </div>
    </>
  );
}
