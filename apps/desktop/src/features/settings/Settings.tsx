import { useEffect, useRef, useState, type RefObject } from 'react';
import { CloudBackup } from './CloudBackup';
import { CloudRestore } from './CloudRestore';
import type { CloudBackupModel } from './useCloudBackupStatus';
import { Icon, type IconName } from '../../components/Icon';
import type {
  BillingApi,
  Business,
  Health,
  WorkspacePreferences,
  AppUpdateService,
} from '../../../../../packages/contracts';
import { Button } from '../../components/FormControls';
import { ErrorBanner } from '../../components/ui';
import { errorMessage } from '../../lib/money';
import { LocalBackup } from './LocalBackup';
import { MasterCsvExchange } from './MasterCsvExchange';
import { BusinessForm } from '../business/BusinessForm';
import { InvoiceNumberingSettings } from './InvoiceNumberingSettings';
import { InvoicePrintSettings } from './InvoicePrintSettings';
import { ScreenLayoutSettings } from './ScreenLayoutSettings';
import { EncryptedRestore } from './EncryptedRestore';
import { AppUpdates } from './AppUpdates';

const categories: {
  id: string;
  label: string;
  hint: string;
  icon: IconName;
}[] = [
  {
    id: 'settings-backup',
    label: 'Backup & Restore',
    hint: 'Keep a safe copy',
    icon: 'archive',
  },
  {
    id: 'settings-master-csv',
    label: 'Excel & CSV',
    hint: 'Change many Items or Parties',
    icon: 'import',
  },
  {
    id: 'settings-business',
    label: 'Business & Layout',
    hint: 'Shop details, rows and columns',
    icon: 'settings',
  },
  {
    id: 'settings-numbering',
    label: 'Bills',
    hint: 'Bill numbers and print',
    icon: 'sales',
  },
  {
    id: 'settings-diagnostics',
    label: 'App Checks',
    hint: 'Is the saved data OK?',
    icon: 'search',
  },
];
const updateCategory = {
  id: 'settings-updates',
  label: 'App Updates',
  hint: 'Get the new version',
  icon: 'arrow-down' as const,
};
function categoryFor(section: string) {
  if (
    section === 'settings-local-restore' ||
    section === 'settings-encrypted-restore' ||
    section === 'settings-cloud'
  )
    return 'settings-backup';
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
    target.closest('.settings-page')?.scrollIntoView?.({ block: 'start' });
  } else {
    target.scrollIntoView?.({ block: 'nearest' });
  }
}
function initialSection(preview = false) {
  const section = window.location.hash.slice(1);
  return (preview && section === updateCategory.id) ||
    categories.some(({ id }) => id === categoryFor(section))
    ? section
    : 'settings-backup';
}

/** F8 / Ctrl+S save what is changed in the open section, not under a dialog. */
function useSaveKeys(page: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      const alone = !event.altKey && !event.metaKey;
      const control = alone && event.ctrlKey && event.key.toLowerCase() === 's';
      if (!control && !(alone && !event.ctrlKey && event.key === 'F8')) return;
      event.preventDefault();
      const target = event.target;
      const outside =
        target instanceof Element &&
        target !== document.body &&
        !page.current?.contains(target);
      if (
        event.repeat ||
        outside ||
        document.querySelector('[role=dialog], [role=alertdialog]')
      )
        return;
      page.current
        ?.querySelectorAll<HTMLFormElement>('form[data-changed]')
        .forEach((form) => {
          if (!form.closest('[hidden]')) form.requestSubmit();
        });
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [page]);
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
  onSaving,
  onDirty,
  previewInvoiceId,
  cloud,
  appUpdates,
  previewBlocked = false,
}: {
  cloud?: CloudBackupModel;
  appUpdates?: AppUpdateService;
  previewBlocked?: boolean;
  onBackupBusy?: (busy: boolean) => void;
  onWorkspaceOpened?: () => void;
  onMastersUpdated?: () => void;
  onSaving?: (saving: boolean) => void;
  /** Something on this page is typed or chosen and not saved. */
  onDirty?: (dirty: boolean) => void;
  previewInvoiceId?: string;
  api: BillingApi;
  business: Business;
  onBusiness: (business: Business) => void;
  preferences?: WorkspacePreferences;
  onPreferences?: (preferences: WorkspacePreferences) => void;
}) {
  const hasUpdates = !!appUpdates;
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(
    () => initialSection(hasUpdates) === 'settings-diagnostics',
  );
  const [selectedSection, setSelectedSection] = useState(() =>
    initialSection(hasUpdates),
  );
  const [operations, setOperations] = useState<Record<string, boolean>>({});
  const operationBusy = Object.values(operations).some(Boolean);
  // The forms with a change that is not saved, by the section they are in.
  const [unsaved, setUnsaved] = useState<Record<string, boolean>>({});
  const dirty = Object.values(unsaved).some(Boolean);
  const page = useRef<HTMLDivElement>(null);
  const activeCategory = categoryFor(selectedSection);
  const pendingFocus = useRef(initialSection(hasUpdates) === 'settings-cloud');
  const [cloudRestore, setCloudRestore] = useState<{
    preferred?: string;
  } | null>(null);
  const [encryptedRestoreOpen, setEncryptedRestoreOpen] = useState(
    () => window.location.hash === '#settings-encrypted-restore',
  );
  function reportBusy(key: string, value: boolean) {
    setOperations((current) => ({ ...current, [key]: value }));
  }
  useEffect(() => {
    onBackupBusy?.(operationBusy);
  }, [operationBusy, onBackupBusy]);
  function reportUnsaved(section: string, value: boolean) {
    setUnsaved((current) =>
      !!current[section] === value ? current : { ...current, [section]: value },
    );
  }
  useEffect(() => {
    onDirty?.(dirty);
    return () => onDirty?.(false);
  }, [dirty, onDirty]);
  useSaveKeys(page);
  // F8 can save two forms at once; the app stays locked until both are done.
  const saves = useRef(0);
  function countSave(started: boolean) {
    saves.current += started ? 1 : -1;
    onSaving?.(saves.current > 0);
  }
  function selectSection(section: string) {
    if (operationBusy) return;
    pendingFocus.current = true;
    setSelectedSection(section);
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
      const section = initialSection(hasUpdates);
      pendingFocus.current = true;
      setSelectedSection(section);
      if (section === 'settings-diagnostics') setDiagnosticsOpen(true);
    };
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, [operationBusy, selectedSection, hasUpdates]);
  useEffect(() => {
    if (!pendingFocus.current) return;
    pendingFocus.current = false;
    focusSection(selectedSection);
  }, [selectedSection]);
  const sections = hasUpdates ? [...categories, updateCategory] : categories;
  return (
    <>
      <div className="page-heading list-heading settings-heading">
        <h1>Settings</h1>
        <p>
          <Icon name="check" /> Works without internet
        </p>
      </div>
      <div className="settings-page" ref={page}>
        <nav className="settings-list" aria-label="Settings sections">
          {sections.map(({ id, label, hint, icon }) => {
            const changed = Object.keys(unsaved).some(
              (form) => unsaved[form] && categoryFor(form) === id,
            );
            return (
              <a
                key={id}
                href={`#${id}`}
                aria-label={label}
                aria-describedby={`${id}-hint`}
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
                  <small id={`${id}-hint`} data-unsaved={changed || undefined}>
                    {changed ? 'Not saved yet' : hint}
                  </small>
                </span>
              </a>
            );
          })}
          {operationBusy && (
            <p role="status">Please wait. This work must finish first.</p>
          )}
        </nav>
        <div className="settings-view">
          <div
            hidden={activeCategory !== 'settings-backup'}
            className="settings-hub settings-category-stack"
          >
            <fieldset
              className="workflow-fieldset"
              disabled={operations.restore || operations.cloudRestore}
            >
              <LocalBackup
                api={api}
                onBusy={(value) => reportBusy('local', value)}
                onWorkspaceOpened={onWorkspaceOpened}
                onRestoreBackup={() => selectSection('settings-local-restore')}
              />
            </fieldset>
            <section
              id="settings-cloud"
              className="settings-backup-group"
              aria-labelledby="settings-cloud-heading"
            >
              <h2 id="settings-cloud-heading">Cloud</h2>
              {cloud && (
                <CloudBackup
                  api={api}
                  model={cloud}
                  onLocal={() => selectSection('settings-backup')}
                  onRestore={
                    operations.local || operations.restore
                      ? undefined
                      : (entry) => {
                          setCloudRestore({ preferred: entry?.directory });
                        }
                  }
                />
              )}
              {cloudRestore && (
                <CloudRestore
                  api={api}
                  preferred={cloudRestore.preferred}
                  onClose={() => setCloudRestore(null)}
                  onBusy={(value) => reportBusy('cloudRestore', value)}
                  onWorkspaceOpened={onWorkspaceOpened}
                />
              )}
              <fieldset
                className="workflow-fieldset"
                disabled={operations.local || operations.cloudRestore}
              >
                <button
                  type="button"
                  id="settings-encrypted-restore"
                  className="button"
                  aria-expanded={encryptedRestoreOpen}
                  aria-controls="settings-encrypted-restore-panel"
                  disabled={operations.restore}
                  onClick={() => setEncryptedRestoreOpen((open) => !open)}
                >
                  Restore an old encrypted backup (.xlbenc)
                </button>
                <div
                  id="settings-encrypted-restore-panel"
                  hidden={!encryptedRestoreOpen}
                >
                  <EncryptedRestore
                    api={api}
                    onBusy={(value) => reportBusy('restore', value)}
                    onWorkspaceOpened={onWorkspaceOpened}
                  />
                </div>
              </fieldset>
            </section>
          </div>
          <div
            hidden={activeCategory !== 'settings-master-csv'}
            className="settings-hub"
          >
            <MasterCsvExchange api={api} onApplied={onMastersUpdated} />
          </div>
          <div hidden={activeCategory !== 'settings-business'}>
            <section
              id="settings-business"
              className="settings-box"
              aria-labelledby="settings-business-heading"
            >
              <h2 id="settings-business-heading">Business details</h2>
              <p className="settings-note">
                New bills print these details. Bills you already saved do not
                change.
              </p>
              <BusinessForm
                api={api}
                business={business}
                onSaved={onBusiness}
                onChanged={(value) => reportUnsaved('settings-business', value)}
                onBusy={countSave}
              />
            </section>
            <section
              id="settings-layout"
              className="settings-box"
              aria-labelledby="settings-layout-heading"
            >
              <h2 id="settings-layout-heading">Screen layout</h2>
              <p className="settings-note">Only for this PC.</p>
              <ScreenLayoutSettings
                api={api}
                preferences={preferences}
                onSaved={onPreferences}
                onChanged={(value) => reportUnsaved('settings-layout', value)}
                onBusy={countSave}
              />
            </section>
          </div>
          <div hidden={activeCategory !== 'settings-numbering'}>
            <section
              id="settings-numbering"
              className="settings-box"
              aria-labelledby="settings-numbering-heading"
            >
              <h2 id="settings-numbering-heading">Bill numbers</h2>
              <InvoiceNumberingSettings
                api={api}
                shortcut
                onChanged={(value) =>
                  reportUnsaved('settings-numbering', value)
                }
                onBusy={(value) => {
                  reportBusy('numbering', value);
                  countSave(value);
                }}
              />
            </section>
            <InvoicePrintSettings
              api={api}
              preferences={preferences}
              previewInvoiceId={previewInvoiceId}
              onSaved={onPreferences}
              onChanged={(value) => reportUnsaved('settings-print', value)}
              onBusy={countSave}
            />
          </div>
          {appUpdates && activeCategory === 'settings-updates' && (
            <AppUpdates
              service={appUpdates}
              blocked={
                previewBlocked ||
                Object.entries(operations).some(
                  ([key, value]) => key !== 'update' && value,
                )
              }
              onBusy={(value) => reportBusy('update', value)}
              onOpenBackupSettings={() => selectSection('settings-backup')}
            />
          )}
          <div hidden={activeCategory !== 'settings-diagnostics'}>
            <details
              id="settings-diagnostics"
              className="settings-box"
              open={diagnosticsOpen}
              onToggle={(event) => setDiagnosticsOpen(event.currentTarget.open)}
            >
              <summary>Database diagnostics</summary>
              <p className="settings-note">
                Checks that your saved data is OK. It does not change anything.
              </p>
              <ErrorBanner message={error} />
              <Button
                busyText={busy ? 'Checking…' : undefined}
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
                Check database health
              </Button>
              {health && (
                <dl className="settings-facts" role="status">
                  <div>
                    <dt>Data check</dt>
                    <dd>{health.integrity}</dd>
                  </div>
                  <div>
                    <dt>Broken links between records</dt>
                    <dd>{health.foreignKeyViolations}</dd>
                  </div>
                  <div>
                    <dt>Backup when the app started</dt>
                    <dd>{health.startupBackupStatus ?? 'Not known'}</dd>
                  </div>
                  <div>
                    <dt>Data version</dt>
                    <dd>{health.schemaVersion}</dd>
                  </div>
                  <div>
                    <dt>Data file</dt>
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
