import {
  useCallback,
  useEffect,
  useLayoutEffect,
  type MouseEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  BillingApi,
  Bootstrap,
  Invoice,
  InvoiceInput,
  Item,
  Party,
  ReportFilter,
  WorkspacePreferences,
  AppUpdateService,
} from '../../../../packages/contracts';
import { ErrorBanner, Modal } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';
import {
  InvoiceEditor,
  type EditorHandle,
} from '../features/invoice-entry/InvoiceEditor';
import {
  InvoiceDetail,
  type InvoiceOpenAction,
} from '../features/invoices/InvoiceDetail';
import {
  ItemDialog,
  PartyCityDialog,
  PartyDialog,
} from '../features/masters/MasterDialogs';
import { errorMessage, todayInIndia } from '../lib/money';
import { nativeBillingApi } from '../services/billing-api';
import { BusinessSetup } from '../features/business/BusinessSetup';
import { SalesRegister } from '../features/sales/SalesRegister';
import { duplicateInvoiceInput } from '../features/invoice-entry/duplicateInvoice';
import { PartyRegister } from '../features/masters/PartyRegister';
import { ItemRegister } from '../features/masters/ItemRegister';
import { ItemSalesTrace } from '../features/masters/ItemSalesTrace';
import { Settings } from '../features/settings/Settings';
import { CloudBackupChip } from '../features/settings/CloudBackup';
import { useCloudBackupStatus } from '../features/settings/useCloudBackupStatus';
import { EncryptedRestore } from '../features/settings/EncryptedRestore';
import { CloudRestoreEntry } from '../features/settings/CloudRestore';
import { NewSaleSettingsDialog } from '../features/settings/NewSaleSettingsDialog';
import { Payments } from '../features/payments/Payments';
import { Reports } from '../features/reports/Reports';
import { LegacyArchive } from '../features/migration/LegacyArchive';
import { OpeningReceivables } from '../features/migration/OpeningReceivables';
import { RecycleBin } from '../features/recycle-bin/RecycleBin';
import { useWindowCloseProtection } from './hooks/useWindowCloseProtection';
import { Dashboard } from '../features/dashboard/Dashboard';
import { defaultPresentation } from '../features/dashboard/dashboardView';
import {
  defaultComparison,
  presetPeriod,
} from '../features/dashboard/dashboardPeriod';

type View =
  | 'dashboard'
  | 'new'
  | 'edit'
  | 'sales'
  | 'pending-payments'
  | 'payments'
  | 'reports'
  | 'archive'
  | 'recycle-bin'
  | 'openings'
  | 'parties'
  | 'items'
  | 'settings'
  | 'detail';
type NavigationEntry = { view: View; label: string; icon: IconName };
type BillingLayout = 'focus' | 'expanded' | 'wide';

const navigationGroups: { label: string; entries: NavigationEntry[] }[] = [
  {
    label: 'Daily work',
    entries: [
      { view: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
      { view: 'new', label: 'New Sale', icon: 'plus' },
      { view: 'sales', label: 'Sales', icon: 'sales' },
      { view: 'payments', label: 'Payment-In', icon: 'payments' },
      { view: 'pending-payments', label: 'Pending Payments', icon: 'payments' },
    ],
  },
  {
    label: 'Records',
    entries: [
      { view: 'parties', label: 'Parties', icon: 'parties' },
      { view: 'items', label: 'Items', icon: 'items' },
    ],
  },
  {
    label: 'Workspace',
    entries: [
      { view: 'reports', label: 'Reports', icon: 'reports' },
      { view: 'settings', label: 'Settings', icon: 'settings' },
    ],
  },
  {
    label: 'More records',
    entries: [
      { view: 'openings', label: 'Opening receivables', icon: 'payments' },
      { view: 'archive', label: 'Old Import Records', icon: 'archive' },
      { view: 'recycle-bin', label: 'Recycle Bin', icon: 'trash' },
    ],
  },
];
const navigation = navigationGroups.flatMap((group) => group.entries);
const railViews: View[] = [
  'dashboard',
  'new',
  'sales',
  'payments',
  'parties',
  'items',
  'reports',
  'settings',
];
const railNavigation = navigation.filter((entry) =>
  railViews.includes(entry.view),
);

function isActiveScreen(current: View, screen: View) {
  return (
    current === screen ||
    (screen === 'sales' && (current === 'detail' || current === 'edit'))
  );
}

export default function App({
  api = nativeBillingApi,
  appUpdates,
}: {
  api?: BillingApi;
  appUpdates?: AppUpdateService;
}) {
  const [updateReady, setUpdateReady] = useState<string | null>(null);
  useEffect(() => {
    if (!appUpdates) return;
    // Quiet check a little after start; no network means no message.
    const timer = window.setTimeout(() => {
      appUpdates
        .check()
        .then((found) => setUpdateReady(found?.version ?? null))
        .catch(() => undefined);
    }, 15000);
    return () => window.clearTimeout(timer);
  }, [appUpdates]);
  const [preferences, setPreferences] = useState<WorkspacePreferences>({
    density: 'COMFORTABLE',
    salesColumns: 'DETAILED',
  });
  const [data, setData] = useState<Bootstrap | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [{ view, billingLayout }, setWorkspace] = useState<{
    view: View;
    billingLayout: BillingLayout;
  }>({ view: 'new', billingLayout: 'focus' });
  const setView = useCallback((next: View) => {
    setWorkspace((current) =>
      current.view === next ? current : { view: next, billingLayout: 'focus' },
    );
  }, []);
  const setBillingLayout = useCallback((billingLayout: BillingLayout) => {
    setWorkspace((current) => ({ ...current, billingLayout }));
  }, []);
  const billingOpen = view === 'new' || view === 'edit';
  const sidebarVisible = !billingOpen || billingLayout === 'expanded';
  const railVisible = !billingOpen || billingLayout !== 'wide';
  const cloud = useCloudBackupStatus(api, !!data?.business);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [editorVersion, setEditorVersion] = useState(0);
  const [saleSettingsDate, setSaleSettingsDate] = useState<string | null>(null);
  const [numberingRevision, setNumberingRevision] = useState(0);
  const [initialDraft, setInitialDraft] = useState<InvoiceInput | null>(null);
  const [draftLabel, setDraftLabel] = useState<string | undefined>(undefined);
  const [restore, setRestore] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<{
    view: View;
    partyId: string;
    invoiceId: string;
  } | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [autoPrint, setAutoPrint] = useState(false);
  const [detailAction, setDetailAction] = useState<InvoiceOpenAction | null>(
    null,
  );
  const [banner, setBanner] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const pendingInvoices = useMemo(
    () =>
      data?.invoices.filter(
        (record) =>
          record.status === 'ISSUED' && BigInt(record.balancePaise) > 0n,
      ) ?? [],
    [data?.invoices],
  );
  const [screenQuery, setScreenQuery] = useState('');
  const screenSearchRef = useRef<HTMLInputElement>(null);
  const screenListRef = useRef<HTMLElement>(null);
  const focusNavigationSearch = useRef(false);

  useLayoutEffect(() => {
    if (sidebarVisible && focusNavigationSearch.current) {
      focusNavigationSearch.current = false;
      screenSearchRef.current?.focus();
      screenSearchRef.current?.select();
    }
  }, [sidebarVisible]);

  useEffect(() => {
    function focusScreenSearch(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        !event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== 'k' ||
        screenSearchRef.current?.disabled !== false ||
        document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        return;
      }
      event.preventDefault();
      if (!sidebarVisible) {
        focusNavigationSearch.current = true;
        setBillingLayout('expanded');
        return;
      }
      screenSearchRef.current.focus();
      screenSearchRef.current.select();
    }
    window.addEventListener('keydown', focusScreenSearch);
    return () => window.removeEventListener('keydown', focusScreenSearch);
  }, [sidebarVisible, setBillingLayout]);

  const [reportPartyId, setReportPartyId] = useState('');
  const [dashboardPeriod, setDashboardPeriod] = useState(() =>
    presetPeriod('This week'),
  );
  const [dashboardPresentation, setDashboardPresentation] =
    useState(defaultPresentation);
  const [dashboardComparison, setDashboardComparison] =
    useState(defaultComparison);
  const [reportFilter, setReportFilter] = useState<ReportFilter | null>(null);
  const [paymentPartyId, setPaymentPartyId] = useState('');
  const [paymentInvoiceId, setPaymentInvoiceId] = useState('');
  const [partyDialog, setPartyDialog] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [editingMasterParty, setEditingMasterParty] = useState<Party | null>(
    null,
  );
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [itemDialog, setItemDialog] = useState(false);
  const editor = useRef<EditorHandle>(null);
  const flushDraft = useCallback(() => editor.current?.flushDraft(), []);
  const {
    closeDialog,
    setCloseDialog,
    closing,
    savingCloud,
    closeError,
    keepDraftAndClose,
  } = useWindowCloseProtection({
    dirty,
    busy: busy || backupBusy,
    flushDraft,
    onUnavailable: setBanner,
    beforeClose: data?.business ? () => api.cloudBackupOnClose() : undefined,
  });
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const bootstrap = await api.bootstrap();
      setData(bootstrap);
      try {
        setPreferences(await api.getPreferences());
      } catch (cause) {
        setBanner(`Workspace preferences unavailable: ${errorMessage(cause)}`);
      }
      if (bootstrap.draft) setRestore(true);
    } catch (cause) {
      setLoadError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    void load();
  }, [load]);
  const partyCreated = useCallback(
    (party: Party) =>
      setData((current) =>
        current
          ? {
              ...current,
              parties: [...current.parties, party].sort((a, b) =>
                a.name.localeCompare(b.name),
              ),
            }
          : current,
      ),
    [],
  );
  const itemCreated = useCallback(
    (item: Item) =>
      setData((current) =>
        current
          ? {
              ...current,
              items: [...current.items, item].sort((a, b) =>
                a.name.localeCompare(b.name),
              ),
            }
          : current,
      ),
    [],
  );
  function navigate(next: View, initialPartyId = '', initialInvoiceId = '') {
    if (busy || backupBusy) return;
    if (next === view && next !== 'new') return;
    if (dirty) {
      setPendingNavigation({
        view: next,
        partyId: initialPartyId,
        invoiceId: initialInvoiceId,
      });
      return;
    }
    setSearch('');
    setBanner(null);
    if (next === 'reports') {
      setReportPartyId(initialPartyId);
      setReportFilter(null);
    }
    if (next === 'payments') {
      setPaymentPartyId(initialPartyId);
      setPaymentInvoiceId(initialInvoiceId);
    }
    if (next === 'new' && view !== 'new') {
      setInitialDraft(null);
      setDraftLabel(undefined);
      setEditorVersion((current) => current + 1);
    }
    setView(next);
  }
  const saved = useCallback(
    (record: Invoice, print: boolean, warning?: string) => {
      setInvoice(record);
      // The editor unmounts on success, so its final saving=false effect cannot
      // release the parent's navigation guard after the view changes.
      setBusy(false);
      setDirty(false);
      setInitialDraft(null);
      setAutoPrint(print);
      setView('detail');
      setBanner(warning ?? null);
      void api
        .bootstrap()
        .then((bootstrap) => setData(bootstrap))
        .catch((cause) =>
          setBanner(
            `Invoice saved. List refresh failed: ${errorMessage(cause)}`,
          ),
        );
    },
    [api, setView],
  );
  const printDone = useCallback(() => setAutoPrint(false), []);
  async function quickPayInvoice(id: string) {
    if (busy || backupBusy) return;
    setBanner(null);
    try {
      // Always resolve the current invoice; Sales summaries do not carry Party IDs.
      const current = await api.getInvoice(id);
      if (current.status !== 'ISSUED' || BigInt(current.balancePaise) <= 0n) {
        setBanner('This invoice is already paid or cancelled. Refresh Sales.');
        return;
      }
      navigate('payments', current.partyId, current.id);
    } catch (cause) {
      setBanner(errorMessage(cause));
    }
  }
  async function openInvoice(
    id: string,
    action: InvoiceOpenAction | 'print' | null = null,
  ) {
    setBanner(null);
    try {
      const record = await api.getInvoice(id);
      setInvoice(record);
      setAutoPrint(action === 'print');
      setDetailAction(action === 'print' ? null : action);
      setView('detail');
    } catch (cause) {
      setBanner(errorMessage(cause));
    }
  }
  const clearDetailAction = useCallback(() => setDetailAction(null), []);
  // Opens New Sale filled from an existing bill; nothing is saved until Save.
  async function duplicateInvoice(id: string) {
    if (busy || backupBusy || dirty) return;
    setBanner(null);
    try {
      const record = await api.getInvoice(id);
      setInitialDraft(duplicateInvoiceInput(record, todayInIndia()));
      setDraftLabel(`Copy of ${record.invoiceNumber} - not saved yet`);
      setEditorVersion((current) => current + 1);
      setView('new');
    } catch (cause) {
      setBanner(errorMessage(cause));
    }
  }
  if (loading)
    return (
      <div className="loading-screen">
        <div className="brand-mark">XL</div>
        <h1>Opening your workspace…</h1>
      </div>
    );
  if (loadError || !data)
    return (
      <div className="loading-screen">
        <div className="brand-mark">XL</div>
        <h1>Could not open your workspace</h1>
        <div className="connection-error">
          <ErrorBanner
            message={loadError ?? 'Your workspace is unavailable.'}
          />
        </div>
        <button
          className="button primary"
          onClick={() => {
            void load();
          }}
        >
          Try again
        </button>
      </div>
    );
  if (!data.business)
    return (
      <BusinessSetup
        api={api}
        busy={backupBusy}
        onSaved={(business) =>
          setData((current) => (current ? { ...current, business } : current))
        }
        cloudRecovery={
          <CloudRestoreEntry
            api={api}
            disabled={backupBusy}
            onBusy={setBackupBusy}
            onWorkspaceOpened={() => window.location.reload()}
          />
        }
        recovery={
          <EncryptedRestore
            api={api}
            onBusy={setBackupBusy}
            onWorkspaceOpened={() => window.location.reload()}
          />
        }
      />
    );
  const normalizedScreenQuery = screenQuery.trim().toLocaleLowerCase();
  const matchesScreen = (entry: NavigationEntry) =>
    entry.label.toLocaleLowerCase().includes(normalizedScreenQuery);
  const hasScreenMatch = navigation.some(matchesScreen);
  function selectScreen(next: View) {
    setScreenQuery('');
    navigate(next);
  }

  function keepEditorFocus(event: MouseEvent<HTMLButtonElement>) {
    if (
      event.currentTarget
        .closest('.invoice-workspace')
        ?.contains(document.activeElement)
    ) {
      event.preventDefault();
    }
  }

  const billingControls = (
    <div
      className="billing-view-controls no-print"
      role="group"
      aria-label="Billing workspace layout"
    >
      <button
        type="button"
        className="button"
        aria-controls="workspace-navigation"
        aria-expanded={sidebarVisible}
        onMouseDown={keepEditorFocus}
        onClick={() => setBillingLayout(sidebarVisible ? 'focus' : 'expanded')}
      >
        <Icon name="sidebar" />
        <span>{sidebarVisible ? 'Hide navigation' : 'Show navigation'}</span>
      </button>
      <button
        type="button"
        className="button"
        aria-pressed={billingLayout === 'wide'}
        onMouseDown={keepEditorFocus}
        onClick={() =>
          setBillingLayout(billingLayout === 'wide' ? 'focus' : 'wide')
        }
      >
        <Icon name="expand" />
        <span>
          {billingLayout === 'wide' ? 'Exit full width' : 'Full width'}
        </span>
      </button>
    </div>
  );

  return (
    <div
      className="app-shell premium-workspace"
      data-billing-layout={billingOpen ? billingLayout : undefined}
      data-screen={view === 'pending-payments' ? 'sales' : view}
      data-density={preferences.density}
    >
      {savingCloud && (
        <p className="cloud-close-notice no-print" role="status">
          Saving your backup before closing…
        </p>
      )}
      <a className="skip-link no-print" href="#main-content">
        Skip to main content
      </a>
      <aside
        className="sidebar no-print"
        hidden={!sidebarVisible && !railVisible}
      >
        <div
          id="workspace-navigation"
          className="workspace-navigation"
          hidden={!sidebarVisible}
        >
          <div className="brand">
            <div className="brand-mark">XL</div>
            <div>
              <strong>XL Billing Desktop</strong>
              <small>Wholesale Billing (Offline)</small>
            </div>
          </div>
          <div className="business-switch">
            <span className="business-avatar">
              {data.business.name.charAt(0).toUpperCase()}
            </span>
            <div>
              <strong title={data.business.name}>{data.business.name}</strong>
              <small>Local business</small>
            </div>
          </div>
          <div className="sidebar-search">
            <Icon name="search" />
            <input
              ref={screenSearchRef}
              aria-label="Search screens"
              aria-keyshortcuts="Control+K"
              placeholder="Search screens"
              autoComplete="off"
              disabled={busy || backupBusy}
              value={screenQuery}
              onChange={(event) => setScreenQuery(event.target.value)}
              onKeyDown={(event) => {
                const first = navigation.find(matchesScreen);
                if (event.key === 'Escape' && screenQuery) {
                  event.preventDefault();
                  setScreenQuery('');
                } else if (
                  event.key === 'Enter' &&
                  normalizedScreenQuery &&
                  first
                ) {
                  event.preventDefault();
                  selectScreen(first.view);
                } else if (event.key === 'ArrowDown' && hasScreenMatch) {
                  event.preventDefault();
                  screenListRef.current
                    ?.querySelector<HTMLButtonElement>('button:not(:disabled)')
                    ?.focus();
                }
              }}
            />
            <kbd aria-hidden="true">Ctrl+K</kbd>
          </div>
          <nav ref={screenListRef} aria-label="Main navigation">
            {navigationGroups.map((group) => {
              const entries = group.entries.filter(matchesScreen);
              if (!entries.length) return null;
              return (
                <div className="sidebar-group" key={group.label}>
                  <div className="sidebar-group-label">{group.label}</div>
                  {entries.map((entry) => {
                    const active = isActiveScreen(view, entry.view);
                    return (
                      <button
                        key={entry.view}
                        className={`nav-button${active ? ' active' : ''}`}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => selectScreen(entry.view)}
                        disabled={busy || backupBusy}
                      >
                        <span className="nav-icon" aria-hidden="true">
                          <Icon name={entry.icon} />
                        </span>
                        <span className="nav-label">{entry.label}</span>
                        {entry.view === 'pending-payments' && (
                          <span className="sidebar-count" aria-hidden="true">
                            {pendingInvoices.length}
                          </span>
                        )}
                        {entry.view === 'new' && <kbd>F2</kbd>}
                      </button>
                    );
                  })}
                </div>
              );
            })}
            {!hasScreenMatch && (
              <p className="sidebar-empty" role="status">
                No matching screens
              </p>
            )}
          </nav>
          <div className="sidebar-status">
            <span className="status-dot" />
            <div>
              <strong>Offline ready</strong>
              <small>SQLite on this device</small>
            </div>
          </div>
        </div>
        <nav
          className="workspace-rail"
          aria-label="Quick navigation"
          tabIndex={sidebarVisible || busy || backupBusy ? 0 : undefined}
          hidden={!railVisible}
        >
          <div className="rail-brand" aria-hidden="true">
            <strong>XL</strong>
            <span>
              Billing
              <br />
              Desktop
            </span>
          </div>
          {railNavigation
            .filter((entry) => !sidebarVisible || matchesScreen(entry))
            .map((entry) => (
              <button
                key={entry.view}
                type="button"
                className="rail-button"
                tabIndex={billingOpen && !sidebarVisible ? 0 : -1}
                aria-label={
                  !sidebarVisible
                    ? entry.label
                    : entry.view === 'new'
                      ? 'Create invoice'
                      : `Go to ${entry.label}`
                }
                title={entry.label}
                aria-current={
                  isActiveScreen(view, entry.view) ? 'page' : undefined
                }
                disabled={busy || backupBusy}
                onClick={() => selectScreen(entry.view)}
              >
                <Icon name={entry.icon} />
              </button>
            ))}
        </nav>
      </aside>
      <div className="app-main">
        <header className="topbar no-print">
          <span>
            Billing workspace <span className="topbar-separator">/</span>{' '}
            {navigation.find((entry) => entry.view === view)?.label ??
              (view === 'edit' ? 'Edit Invoice' : 'Invoice detail')}
          </span>
          <div>
            <CloudBackupChip
              model={cloud}
              disabled={busy || backupBusy}
              onOpen={() => {
                if (
                  view === 'settings' &&
                  window.location.hash === '#settings-cloud'
                ) {
                  document.getElementById('settings-cloud')?.focus();
                } else {
                  window.location.hash = 'settings-cloud';
                  navigate('settings');
                }
              }}
            />
            {updateReady && (
              <button
                type="button"
                className="button update-chip"
                onClick={() => {
                  window.location.hash = 'settings-updates';
                  navigate('settings');
                }}
              >
                Update {updateReady} ready
              </button>
            )}
            <span className="local-badge">● Local database</span>
            <span className="phase-badge">XL Billing</span>
          </div>
        </header>
        <main
          id="main-content"
          tabIndex={-1}
          className={`main-content ${view === 'new' || view === 'edit' ? 'editor-content' : ''}`}
        >
          <ErrorBanner message={banner} />
          {view === 'dashboard' && (
            <Dashboard
              api={api}
              parties={data.parties}
              onPartyPayment={(id) => navigate('payments', id)}
              onViewStatement={(id) => navigate('reports', id)}
              onQuickPayInvoice={quickPayInvoice}
              selection={dashboardPeriod}
              presentation={dashboardPresentation}
              onPresentation={setDashboardPresentation}
              comparisonSelection={dashboardComparison}
              onComparison={setDashboardComparison}
              onSelection={setDashboardPeriod}
              onNewSale={() => navigate('new')}
              onReceivePayment={() => navigate('payments')}
              onOpenInvoice={openInvoice}
              onViewInvoices={(period) => {
                navigate('reports');
                setReportFilter({
                  kind: 'SALES',
                  partyId: null,
                  ...period,
                  asOfDate: period.toDate,
                  offset: 0,
                  limit: 50,
                });
              }}
            />
          )}
          {view === 'new' && !restore && (
            <InvoiceEditor
              key={editorVersion}
              ref={editor}
              api={api}
              parties={data.parties}
              items={data.items}
              initialDraft={initialDraft}
              draftLabel={draftLabel}
              workspaceControls={billingControls}
              entryColumns={preferences.entryColumns ?? 'STANDARD'}
              onSettings={setSaleSettingsDate}
              numberingRevision={numberingRevision}
              onParty={partyCreated}
              onItem={itemCreated}
              onDirty={setDirty}
              onBusy={setBusy}
              onSaved={saved}
              onCancel={() => navigate('sales')}
            />
          )}
          {view === 'detail' && invoice && (
            <InvoiceDetail
              api={api}
              onItem={itemCreated}
              onBusy={setBusy}
              onEdit={() => {
                if (busy || backupBusy) return;
                setAutoPrint(false);
                setView('edit');
              }}
              invoice={invoice}
              items={data.items}
              printOptions={preferences.printOptions}
              onChanged={(record) => {
                setInvoice(record);
                void api
                  .bootstrap()
                  .then(setData)
                  .catch((cause) => setBanner(errorMessage(cause)));
              }}
              autoPrint={autoPrint}
              onPrintDone={printDone}
              initialAction={detailAction}
              onInitialActionDone={clearDetailAction}
              onNew={() => navigate('new')}
              onSales={() => navigate('sales')}
            />
          )}
          {view === 'edit' && invoice && (
            <InvoiceEditor
              key={`edit-${invoice.id}-${invoice.revision}`}
              ref={editor}
              api={api}
              parties={data.parties}
              items={data.items}
              initialDraft={null}
              editingInvoice={invoice}
              workspaceControls={billingControls}
              entryColumns={preferences.entryColumns ?? 'STANDARD'}
              onParty={partyCreated}
              onItem={itemCreated}
              onDirty={setDirty}
              onBusy={setBusy}
              onSaved={saved}
              onCancel={() => navigate('detail')}
              onPrintSaved={() => {
                if (busy || backupBusy) return;
                setAutoPrint(true);
                setView('detail');
              }}
            />
          )}
          {(view === 'sales' || view === 'pending-payments') && (
            <SalesRegister
              key={view}
              api={api}
              columns={preferences.salesColumns}
              invoices={
                view === 'pending-payments' ? pendingInvoices : data.invoices
              }
              pendingPayments={view === 'pending-payments'}
              onViewAging={() => {
                navigate('reports');
                setReportFilter({
                  kind: 'AGING',
                  partyId: null,
                  fromDate: null,
                  toDate: null,
                  asOfDate: todayInIndia(),
                  offset: 0,
                  limit: 50,
                });
              }}
              search={search}
              onSearch={setSearch}
              onNewSale={() => navigate('new')}
              onOpenInvoice={(id) => void openInvoice(id)}
              onInvoiceAction={(id, action) =>
                void (action === 'duplicate'
                  ? duplicateInvoice(id)
                  : openInvoice(id, action))
              }
              onQuickPayInvoice={(id) => {
                void quickPayInvoice(id);
              }}
            />
          )}
          {view === 'payments' && (
            <Payments
              key={`${paymentPartyId || 'all-parties'}:${paymentInvoiceId}`}
              api={api}
              parties={data.parties}
              initialPartyId={paymentPartyId || undefined}
              initialInvoiceId={paymentInvoiceId || undefined}
              invoiceSummaries={data.invoices}
              onBusy={setBusy}
              onChanged={async () => setData(await api.bootstrap())}
            />
          )}
          {view === 'reports' && (
            <Reports
              key={
                reportFilter
                  ? JSON.stringify(reportFilter)
                  : reportPartyId || 'all-parties'
              }
              api={api}
              initialFilter={reportFilter ?? undefined}
              parties={data.parties}
              initialPartyId={reportPartyId || undefined}
              onShowPayments={() => navigate('payments')}
              onShowParties={() => navigate('parties')}
              items={data.items}
              onOpenInvoice={openInvoice}
              invoiceSummaries={data.invoices}
            />
          )}
          {view === 'archive' && <LegacyArchive api={api} />}
          {view === 'recycle-bin' && <RecycleBin api={api} />}
          {view === 'openings' && (
            <OpeningReceivables
              api={api}
              parties={data.parties}
              onChanged={async () => setData(await api.bootstrap())}
              onBusy={setBackupBusy}
            />
          )}
          {view === 'parties' && (
            <PartyRegister
              parties={data.parties}
              search={search}
              onSearch={setSearch}
              onAddParty={() => setPartyDialog(true)}
              onEditCity={setEditingParty}
              onEdit={setEditingMasterParty}
              onViewHistory={(party) => navigate('reports', party.id)}
              onReceivePayment={(party) => navigate('payments', party.id)}
              renderHistory={(partyId) => (
                <Reports
                  key={partyId}
                  api={api}
                  parties={data.parties}
                  initialPartyId={partyId}
                  invoiceSummaries={data.invoices}
                  embedded
                />
              )}
            />
          )}
          {view === 'items' && (
            <ItemRegister
              items={data.items}
              search={search}
              onSearch={setSearch}
              onAddItem={() => setItemDialog(true)}
              onEdit={setEditingItem}
              renderTrace={(item) => (
                <ItemSalesTrace
                  api={api}
                  item={item}
                  onOpenInvoice={openInvoice}
                />
              )}
            />
          )}
          {view === 'settings' && (
            <Settings
              cloud={cloud}
              api={api}
              business={data.business}
              appUpdates={appUpdates}
              previewBlocked={
                dirty || busy || restore || pendingNavigation !== null
              }
              onBackupBusy={setBackupBusy}
              onNumberingBusy={setBusy}
              onWorkspaceOpened={() => window.location.reload()}
              onMastersUpdated={() => window.location.reload()}
              preferences={preferences}
              previewInvoiceId={data.invoices[0]?.id}
              onPreferences={setPreferences}
              onBusiness={(business) =>
                setData((current) =>
                  current ? { ...current, business } : current,
                )
              }
            />
          )}
        </main>
      </div>
      {saleSettingsDate !== null && (
        <NewSaleSettingsDialog
          api={api}
          invoiceDate={saleSettingsDate}
          preferences={preferences}
          onPreferences={setPreferences}
          onNumberingSaved={() => setNumberingRevision((value) => value + 1)}
          onBusy={setBusy}
          onClose={() => setSaleSettingsDate(null)}
        />
      )}
      <PartyDialog
        open={partyDialog}
        onClose={() => setPartyDialog(false)}
        api={api}
        existing={data.parties}
        onCreated={partyCreated}
      />
      <ItemDialog
        open={itemDialog}
        onClose={() => setItemDialog(false)}
        api={api}
        existing={data.items}
        onCreated={itemCreated}
      />
      {editingParty && (
        <PartyCityDialog
          key={editingParty.id}
          party={editingParty}
          api={api}
          onClose={() => setEditingParty(null)}
          onUpdated={(updated) =>
            setData((current) =>
              current
                ? {
                    ...current,
                    parties: current.parties.map((party) =>
                      party.id === updated.id ? updated : party,
                    ),
                  }
                : current,
            )
          }
        />
      )}
      {editingMasterParty && (
        <PartyDialog
          open
          editing={editingMasterParty}
          api={api}
          existing={data.parties}
          onClose={() => setEditingMasterParty(null)}
          onCreated={(updated) =>
            setData((current) =>
              current
                ? {
                    ...current,
                    parties: current.parties.map((party) =>
                      party.id === updated.id ? updated : party,
                    ),
                  }
                : current,
            )
          }
        />
      )}
      {editingItem && (
        <ItemDialog
          open
          editing={editingItem}
          api={api}
          existing={data.items}
          onClose={() => setEditingItem(null)}
          onCreated={(updated) =>
            setData((current) =>
              current
                ? {
                    ...current,
                    items: current.items.map((item) =>
                      item.id === updated.id ? updated : item,
                    ),
                  }
                : current,
            )
          }
        />
      )}
      <Modal
        open={restore}
        onOpenChange={() => undefined}
        title="Resume your saved draft?"
        description="An unfinished invoice is saved on this device. No new invoice number has been assigned."
      >
        <div className="dialog-actions">
          <button
            className="button"
            disabled={discarding}
            onClick={async () => {
              setDiscarding(true);
              try {
                await api.clearDraft();
                setInitialDraft(null);
                setRestore(false);
              } catch (cause) {
                setBanner(errorMessage(cause));
              } finally {
                setDiscarding(false);
              }
            }}
          >
            Discard saved draft
          </button>
          <button
            className="button primary"
            onClick={() => {
              setInitialDraft(data.draft);
              setDraftLabel(undefined);
              setRestore(false);
              setView('new');
            }}
          >
            Resume draft
          </button>
        </div>
      </Modal>
      <Modal
        open={pendingNavigation !== null}
        onOpenChange={(open) => {
          if (!open && !discarding) setPendingNavigation(null);
        }}
        title={
          view === 'edit'
            ? 'Discard invoice changes?'
            : 'Discard unsaved invoice?'
        }
        description={
          view === 'edit'
            ? 'Discard these unsaved changes and keep the saved invoice. Your New Sale draft is preserved.'
            : 'This invoice has not been saved. Discarding removes its working draft.'
        }
      >
        <div className="dialog-actions">
          <button
            className="button"
            onClick={() => setPendingNavigation(null)}
            disabled={discarding}
          >
            Continue editing
          </button>
          <button
            className="button danger-button"
            disabled={discarding}
            onClick={async () => {
              setDiscarding(true);
              try {
                await editor.current?.discard();
                setDirty(false);
                setInitialDraft(null);
                setEditorVersion((current) => current + 1);
                if (pendingNavigation?.view === 'reports')
                  setReportPartyId(pendingNavigation.partyId);
                if (pendingNavigation?.view === 'payments') {
                  setPaymentPartyId(pendingNavigation.partyId);
                  setPaymentInvoiceId(pendingNavigation.invoiceId);
                }
                setView(pendingNavigation?.view ?? 'sales');
                setSearch('');
                setPendingNavigation(null);
              } catch (cause) {
                setBanner(errorMessage(cause));
                setPendingNavigation(null);
              } finally {
                setDiscarding(false);
              }
            }}
          >
            {discarding
              ? 'Discarding…'
              : view === 'edit'
                ? 'Discard changes'
                : 'Discard invoice'}
          </button>
        </div>
      </Modal>
      <Modal
        open={closeDialog}
        onOpenChange={(open) => {
          if (!closing) setCloseDialog(open);
        }}
        title={
          backupBusy
            ? 'Backup or recovery in progress'
            : view === 'edit'
              ? 'Discard invoice changes and close?'
              : 'Keep your unfinished invoice?'
        }
        description={
          backupBusy
            ? 'Keep XL Billing open until verification finishes. You can close it normally afterwards.'
            : view === 'edit'
              ? 'Closing discards unsaved edits. The saved invoice and your New Sale draft are preserved.'
              : 'Keep a working draft on this device before closing. It does not create a saved sale.'
        }
      >
        <ErrorBanner message={closeError} />
        {(busy || backupBusy) && (
          <p className="muted">
            {backupBusy
              ? 'Please wait for the backup or recovery operation to finish.'
              : 'Please wait for the invoice save to finish.'}
          </p>
        )}
        <div className="dialog-actions">
          <button
            className="button"
            disabled={closing}
            onClick={() => setCloseDialog(false)}
          >
            {backupBusy ? 'Return to Settings' : 'Continue editing'}
          </button>
          <button
            className="button primary"
            disabled={busy || backupBusy || closing}
            onClick={keepDraftAndClose}
          >
            {view === 'edit'
              ? closing
                ? 'Closing…'
                : 'Discard changes & close'
              : closing
                ? 'Saving draft…'
                : 'Keep draft & close'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
