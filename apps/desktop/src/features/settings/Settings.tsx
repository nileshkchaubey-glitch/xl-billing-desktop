import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '../../components/Icon';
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

const categories: {
  id: string;
  label: string;
  hint: string;
  icon: IconName;
}[] = [
  {
    id: 'settings-backup',
    label: 'Backup & Restore',
    hint: 'Protect and recover records',
    icon: 'archive',
  },
  ...(MANUAL_DRIVE_BACKUP_ENABLED
    ? [
        {
          id: 'settings-manual-drive',
          label: 'Google Drive',
          hint: 'Manual encrypted backups',
          icon: 'arrow-up' as const,
        },
      ]
    : []),
  {
    id: 'settings-master-csv',
    label: 'Data / Excel & CSV',
    hint: 'Items and Parties',
    icon: 'import',
  },
  {
    id: 'settings-business',
    label: 'Business & Layout',
    hint: 'Details and workspace defaults',
    icon: 'settings',
  },
  {
    id: 'settings-numbering',
    label: 'Invoice Settings',
    hint: 'Numbering and print options',
    icon: 'sales',
  },
  {
    id: 'settings-diagnostics',
    label: 'Diagnostics',
    hint: 'Database health',
    icon: 'search',
  },
];
function categoryFor(section: string) {
  if (
    section === 'settings-local-restore' ||
    section === 'settings-encrypted-restore'
  )
    return 'settings-backup';
  if (
    section === 'settings-google-drive' ||
    section === 'settings-drive-backup'
  )
    return 'settings-manual-drive';
  if (section === 'settings-layout') return 'settings-business';
  if (section === 'settings-print') return 'settings-numbering';
  return section;
}
function focusSection(section: string) {
  const target = document.getElementById(section);
  if (!target) return;
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  if (categories.some(({ id }) => id === section)) {
    target.closest('.settings-hub')?.scrollIntoView?.({ block: 'start' });
  } else {
    target.scrollIntoView?.({ block: 'nearest' });
  }
}
function initialSection() {
  const section = window.location.hash.slice(1);
  return categories.some(({ id }) => id === categoryFor(section))
    ? section
    : 'settings-backup';
}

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
  const [businessOpen, setBusinessOpen] = useState(
    () => categoryFor(initialSection()) === 'settings-business',
  );
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(
    () => initialSection() === 'settings-diagnostics',
  );
  const [selectedSection, setSelectedSection] = useState(initialSection);
  const [operations, setOperations] = useState<Record<string, boolean>>({});
  const operationBusy = Object.values(operations).some(Boolean);
  const activeCategory = categoryFor(selectedSection);
  const pendingFocus = useRef(false);
  function reportBusy(key: string, value: boolean) {
    setOperations((current) => ({ ...current, [key]: value }));
  }
  useEffect(() => {
    onBackupBusy?.(operationBusy);
  }, [operationBusy, onBackupBusy]);
  function selectSection(section: string) {
    if (operationBusy) return;
    pendingFocus.current = true;
    setSelectedSection(section);
    if (categoryFor(section) === 'settings-business') setBusinessOpen(true);
    if (section === 'settings-diagnostics') setDiagnosticsOpen(true);
    window.history.pushState(null, '', `#${section}`);
    // Re-selecting an active shortcut must still reveal its target.
    requestAnimationFrame(() => {
      focusSection(section);
    });
  }
  useEffect(() => {
    const changed = () => {
      if (operationBusy) {
        window.history.replaceState(null, '', `#${selectedSection}`);
        return;
      }
      const section = initialSection();
      pendingFocus.current = true;
      setSelectedSection(section);
      if (categoryFor(section) === 'settings-business') setBusinessOpen(true);
      if (section === 'settings-diagnostics') setDiagnosticsOpen(true);
    };
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, [operationBusy, selectedSection]);
  useEffect(() => {
    if (!pendingFocus.current) return;
    pendingFocus.current = false;
    focusSection(selectedSection);
  }, [selectedSection]);
  const [driveConnectionVersion, setDriveConnectionVersion] = useState(0);
  return (
    <>
      <PageHeader
        eyebrow="WORKSPACE SETTINGS"
        title="Settings"
        description="Back up your records. Make this workspace your own."
        actions={
          <span className="settings-offline-status">
            <Icon name="check" /> Offline ready
          </span>
        }
      />
      <div className="settings-layout settings-hub">
        <nav className="settings-section-nav" aria-label="Settings sections">
          {categories.map(({ id, label, hint, icon }) => (
            <a
              key={id}
              href={`#${id}`}
              aria-label={label}
              aria-current={activeCategory === id ? 'location' : undefined}
              aria-disabled={operationBusy || undefined}
              onClick={(event) => {
                event.preventDefault();
                selectSection(id);
              }}
            >
              <Icon name={icon} />
              <span>
                {label}
                <small>{hint}</small>
              </span>
            </a>
          ))}
          <p className="settings-nav-note">
            {operationBusy
              ? 'Please wait for the current operation to finish.'
              : 'Your billing works offline.'}
          </p>
        </nav>
        <div className="settings-content">
          <fieldset
            className="workflow-fieldset"
            hidden={activeCategory !== 'settings-backup'}
            disabled={operations.restore}
          >
            <LocalBackup
              api={api}
              onBusy={(value) => reportBusy('local', value)}
              onWorkspaceOpened={onWorkspaceOpened}
              onDriveBackup={
                MANUAL_DRIVE_BACKUP_ENABLED
                  ? () => selectSection('settings-manual-drive')
                  : undefined
              }
              onRestoreBackup={() => selectSection('settings-local-restore')}
              restoreContent={
                MANUAL_DRIVE_BACKUP_ENABLED ? (
                  <fieldset
                    className="workflow-fieldset"
                    id="settings-encrypted-restore"
                    tabIndex={-1}
                    disabled={operations.local}
                  >
                    <EncryptedRestore
                      api={api}
                      onBusy={(value) => reportBusy('restore', value)}
                      onWorkspaceOpened={onWorkspaceOpened}
                    />
                  </fieldset>
                ) : undefined
              }
            />
          </fieldset>
          {MANUAL_DRIVE_BACKUP_ENABLED && (
            <section
              hidden={activeCategory !== 'settings-manual-drive'}
              id="settings-manual-drive"
              className="settings-backup-group"
              tabIndex={-1}
              aria-labelledby="settings-manual-drive-heading"
            >
              <h2 id="settings-manual-drive-heading">Backup to Drive</h2>
              <p className="muted">
                Connect your own Google account. Approve each encrypted upload.
                Keep a local copy too.
              </p>
              <div className="settings-drive-columns">
                <fieldset
                  className="workflow-fieldset"
                  disabled={operations.drive}
                >
                  <GoogleDriveConnection
                    api={api}
                    onBusy={(value) => reportBusy('connection', value)}
                    onChanged={() =>
                      setDriveConnectionVersion((value) => value + 1)
                    }
                  />
                </fieldset>
                <fieldset
                  className="workflow-fieldset"
                  disabled={operations.connection}
                >
                  <GoogleDriveBackup
                    key={driveConnectionVersion}
                    api={api}
                    onBusy={(value) => reportBusy('drive', value)}
                  />
                </fieldset>
              </div>
            </section>
          )}
          <div hidden={activeCategory !== 'settings-master-csv'}>
            <MasterCsvExchange api={api} onApplied={onMastersUpdated} />
          </div>
          <div
            hidden={activeCategory !== 'settings-numbering'}
            className="settings-category-stack"
          >
            <InvoicePrintSettings
              api={api}
              preferences={preferences}
              previewInvoiceId={previewInvoiceId}
              onSaved={onPreferences}
            />
            <section
              id="settings-numbering"
              tabIndex={-1}
              className="card settings-card"
            >
              <h2>Invoice Numbering</h2>
              <InvoiceNumberingSettings
                api={api}
                onBusy={(value) => {
                  reportBusy('numbering', value);
                  onNumberingBusy?.(value);
                }}
              />
            </section>
          </div>
          <div
            hidden={activeCategory !== 'settings-business'}
            className="settings-category-stack"
          >
            <details
              tabIndex={-1}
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
              <BusinessForm
                api={api}
                business={business}
                onSaved={onBusiness}
              />
            </details>
            <section
              id="settings-layout"
              tabIndex={-1}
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
          <div hidden={activeCategory !== 'settings-diagnostics'}>
            <details
              id="settings-diagnostics"
              tabIndex={-1}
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
                    <dd>
                      {health.startupBackupStatus ?? 'Status unavailable'}
                    </dd>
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
          </div>
        </div>
      </div>
    </>
  );
}
