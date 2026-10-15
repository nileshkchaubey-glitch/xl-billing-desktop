import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type {
  BillingApi,
  Bootstrap,
  Business,
  Health,
  Invoice,
  InvoiceInput,
  Item,
  Party,
} from '../../../../packages/contracts';
import { ErrorBanner, Field, Modal } from '../components/ui';
import {
  InvoiceEditor,
  type EditorHandle,
} from '../features/invoice-entry/InvoiceEditor';
import { InvoiceDetail } from '../features/invoices/InvoiceDetail';
import { ItemDialog, PartyDialog } from '../features/masters/MasterDialogs';
import { displayDate, errorMessage, money } from '../lib/money';
import { nativeBillingApi } from '../services/billing-api';

type View = 'new' | 'sales' | 'parties' | 'items' | 'settings' | 'detail';
const navigation: { view: View; label: string; icon: string }[] = [
  { view: 'new', label: 'New Sale', icon: '+' },
  { view: 'sales', label: 'Sales', icon: '▤' },
  { view: 'parties', label: 'Parties', icon: '♙' },
  { view: 'items', label: 'Items', icon: '▦' },
  { view: 'settings', label: 'Settings', icon: '⚙' },
];

export default function App({ api = nativeBillingApi }: { api?: BillingApi }) {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View>('new');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editorVersion, setEditorVersion] = useState(0);
  const [initialDraft, setInitialDraft] = useState<InvoiceInput | null>(null);
  const [restore, setRestore] = useState(false);
  const [pendingView, setPendingView] = useState<View | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [autoPrint, setAutoPrint] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [partyDialog, setPartyDialog] = useState(false);
  const [itemDialog, setItemDialog] = useState(false);
  const editor = useRef<EditorHandle>(null);
  const [closeDialog, setCloseDialog] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const closeState = useRef({ dirty, busy });
  closeState.current = { dirty, busy };
  const permitClose = useRef(false);
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWindow()
      .onCloseRequested((event) => {
        if (
          !permitClose.current &&
          (closeState.current.dirty || closeState.current.busy)
        ) {
          event.preventDefault();
          setCloseError(null);
          setCloseDialog(true);
        }
      })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() =>
        setBanner(
          'Window close protection is unavailable. Save your invoice before closing the app.',
        ),
      );
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const bootstrap = await api.bootstrap();
      setData(bootstrap);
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
  function navigate(next: View) {
    if (busy) return;
    if (next === view && next !== 'new') return;
    if (dirty) {
      setPendingView(next);
      return;
    }
    setSearch('');
    setBanner(null);
    if (next === 'new' && view !== 'new') {
      setInitialDraft(null);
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
    [api],
  );
  const printDone = useCallback(() => setAutoPrint(false), []);
  async function openInvoice(id: string) {
    setBanner(null);
    try {
      const record = await api.getInvoice(id);
      setInvoice(record);
      setView('detail');
    } catch (cause) {
      setBanner(errorMessage(cause));
    }
  }
  if (loading)
    return (
      <div className="loading-screen">
        <div className="brand-mark">XL</div>
        <h1>Opening your workspace…</h1>
        <p className="muted">Connecting to the local database.</p>
      </div>
    );
  if (loadError || !data)
    return (
      <div className="loading-screen">
        <div className="brand-mark">XL</div>
        <h1>Unable to open workspace</h1>
        <div className="connection-error">
          <ErrorBanner
            message={loadError ?? 'Database connection unavailable'}
          />
        </div>
        <button
          className="button primary"
          onClick={() => {
            void load();
          }}
        >
          Retry connection
        </button>
      </div>
    );
  if (!data.business)
    return (
      <BusinessSetup
        api={api}
        onSaved={(business) =>
          setData((current) => (current ? { ...current, business } : current))
        }
      />
    );
  const matches = (value: string) =>
    value.toLocaleLowerCase().includes(search.toLocaleLowerCase());
  return (
    <div className="app-shell">
      <aside className="sidebar no-print">
        <div className="brand">
          <div className="brand-mark">XL</div>
          <div>
            <strong>XL Billing</strong>
            <small>DESKTOP WORKSPACE</small>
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
        <nav aria-label="Main navigation">
          {navigation.map((entry) => (
            <button
              key={entry.view}
              className={`nav-button ${view === entry.view || (entry.view === 'sales' && view === 'detail') ? 'active' : ''}`}
              aria-current={view === entry.view ? 'page' : undefined}
              onClick={() => navigate(entry.view)}
              disabled={busy}
            >
              <span className="nav-icon" aria-hidden="true">
                {entry.icon}
              </span>
              {entry.label}
              {entry.view === 'new' && <kbd>F2</kbd>}
            </button>
          ))}
        </nav>
        <div className="roadmap-note">
          <span className="eyebrow">PHASE 1A</span>
          <p>Invoice entry & local records</p>
          <small>Payments, reports and backups follow in later phases.</small>
        </div>
        <div className="sidebar-status">
          <span className="status-dot" />
          <div>
            <strong>Offline ready</strong>
            <small>SQLite on this device</small>
          </div>
        </div>
      </aside>
      <div className="app-main">
        <header className="topbar no-print">
          <span>
            Billing workspace <span className="topbar-separator">/</span>{' '}
            {navigation.find((entry) => entry.view === view)?.label ??
              'Invoice detail'}
          </span>
          <div>
            <span className="local-badge">● Local database</span>
            <span className="phase-badge">Phase 1A · Test before live use</span>
          </div>
        </header>
        <main
          className={`main-content ${view === 'new' ? 'editor-content' : ''}`}
        >
          <ErrorBanner message={banner} />
          {view === 'new' && !restore && (
            <InvoiceEditor
              key={editorVersion}
              ref={editor}
              api={api}
              parties={data.parties}
              items={data.items}
              initialDraft={initialDraft}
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
              invoice={invoice}
              autoPrint={autoPrint}
              onPrintDone={printDone}
              onNew={() => navigate('new')}
              onSales={() => navigate('sales')}
            />
          )}
          {view === 'sales' && (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">SALES REGISTER</p>
                  <h1>Sales</h1>
                  <p className="muted">
                    Saved invoices and their recorded totals.
                  </p>
                </div>
                <button
                  className="button primary"
                  onClick={() => navigate('new')}
                >
                  + New Sale
                </button>
              </div>
              <div className="card register">
                <div className="register-toolbar">
                  <input
                    className="search-input"
                    aria-label="Search invoices"
                    placeholder="Search invoice number or Party…"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  <span className="muted">
                    {data.invoices.length} saved invoices
                  </span>
                </div>
                <div className="register-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Invoice</th>
                        <th>Date</th>
                        <th>Party</th>
                        <th className="text-right">Total</th>
                        <th className="text-right">Received</th>
                        <th className="text-right">Balance</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {data.invoices
                        .filter((record) =>
                          matches(
                            `${record.invoiceNumber} ${record.partyName}`,
                          ),
                        )
                        .map((record) => (
                          <tr key={record.id}>
                            <td>
                              <strong>{record.invoiceNumber}</strong>
                            </td>
                            <td>{displayDate(record.invoiceDate)}</td>
                            <td>{record.partyName}</td>
                            <td className="text-right">
                              {money(record.totalPaise)}
                            </td>
                            <td className="text-right">
                              {money(record.receivedPaise)}
                            </td>
                            <td className="text-right">
                              {money(record.balancePaise)}
                            </td>
                            <td>
                              <button
                                className="text-button"
                                aria-label={`Open invoice ${record.invoiceNumber}`}
                                onClick={() => {
                                  void openInvoice(record.id);
                                }}
                              >
                                Open →
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                {!data.invoices.length && (
                  <EmptyState
                    title="Your first sale starts here"
                    description="Create a Party, add Items, and save an invoice. No sample business data is added."
                    action="Create New Sale"
                    onAction={() => navigate('new')}
                  />
                )}
              </div>
            </>
          )}
          {view === 'parties' && (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">CUSTOMER MASTER</p>
                  <h1>Parties</h1>
                  <p className="muted">Customers and their invoice balances.</p>
                </div>
                <button
                  className="button primary"
                  onClick={() => setPartyDialog(true)}
                >
                  + Add Party
                </button>
              </div>
              <div className="card register">
                <div className="register-toolbar">
                  <input
                    className="search-input"
                    aria-label="Search Parties"
                    placeholder="Search Party name or phone…"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  <span className="muted">{data.parties.length} Parties</span>
                </div>
                <div className="register-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Party name</th>
                        <th>Phone</th>
                        <th>Address</th>
                        <th className="text-right">Outstanding</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.parties
                        .filter((party) =>
                          matches(`${party.name} ${party.phone}`),
                        )
                        .map((party) => (
                          <tr key={party.id}>
                            <td>
                              <strong>{party.name}</strong>
                            </td>
                            <td>{party.phone || '—'}</td>
                            <td>{party.address || '—'}</td>
                            <td className="text-right">
                              {money(party.outstandingPaise)}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                {!data.parties.length && (
                  <EmptyState
                    title="Add your first Party"
                    description="Only a name is required. You can also create a Party while entering a sale."
                    action="Add Party"
                    onAction={() => setPartyDialog(true)}
                  />
                )}
              </div>
            </>
          )}
          {view === 'items' && (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">ITEM MASTER</p>
                  <h1>Items</h1>
                  <p className="muted">
                    Rates, units and quantity precision. No stock management.
                  </p>
                </div>
                <button
                  className="button primary"
                  onClick={() => setItemDialog(true)}
                >
                  + Add Item
                </button>
              </div>
              <div className="card register">
                <div className="register-toolbar">
                  <input
                    className="search-input"
                    aria-label="Search Items"
                    placeholder="Search Item name or brand…"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  <span className="muted">{data.items.length} Items</span>
                </div>
                <div className="register-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Item name</th>
                        <th>Brand / Packing</th>
                        <th>Unit</th>
                        <th>Qty decimals</th>
                        <th className="text-right">Sale rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items
                        .filter((item) => matches(`${item.name} ${item.brand}`))
                        .map((item) => (
                          <tr key={item.id}>
                            <td>
                              <strong>{item.name}</strong>
                            </td>
                            <td>
                              {[item.brand, item.packing]
                                .filter(Boolean)
                                .join(' · ') || '—'}
                            </td>
                            <td>{item.unit}</td>
                            <td>{item.qtyPrecision}</td>
                            <td className="text-right">
                              {money(item.saleRatePaise)}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                {!data.items.length && (
                  <EmptyState
                    title="Add your first Item"
                    description="Set a sale rate and unit. The invoice can use a different rate when needed."
                    action="Add Item"
                    onAction={() => setItemDialog(true)}
                  />
                )}
              </div>
            </>
          )}
          {view === 'settings' && (
            <Settings
              api={api}
              business={data.business}
              onBusiness={(business) =>
                setData((current) =>
                  current ? { ...current, business } : current,
                )
              }
            />
          )}
        </main>
      </div>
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
              setRestore(false);
              setView('new');
            }}
          >
            Resume draft
          </button>
        </div>
      </Modal>
      <Modal
        open={pendingView !== null}
        onOpenChange={(open) => {
          if (!open && !discarding) setPendingView(null);
        }}
        title="Discard unsaved invoice?"
        description="This invoice has not been saved. Discarding removes its working draft."
      >
        <div className="dialog-actions">
          <button
            className="button"
            onClick={() => setPendingView(null)}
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
                setView(pendingView ?? 'sales');
                setSearch('');
                setPendingView(null);
              } catch (cause) {
                setBanner(errorMessage(cause));
                setPendingView(null);
              } finally {
                setDiscarding(false);
              }
            }}
          >
            {discarding ? 'Discarding…' : 'Discard invoice'}
          </button>
        </div>
      </Modal>
      <Modal
        open={closeDialog}
        onOpenChange={(open) => {
          if (!closing) setCloseDialog(open);
        }}
        title="Keep your unfinished invoice?"
        description="Keep a working draft on this device before closing. It does not create a saved sale."
      >
        <ErrorBanner message={closeError} />
        {busy && (
          <p className="muted">Please wait for the invoice save to finish.</p>
        )}
        <div className="dialog-actions">
          <button
            className="button"
            disabled={closing}
            onClick={() => setCloseDialog(false)}
          >
            Continue editing
          </button>
          <button
            className="button primary"
            disabled={busy || closing}
            onClick={async () => {
              setClosing(true);
              setCloseError(null);
              try {
                await editor.current?.flushDraft();
                permitClose.current = true;
                await getCurrentWindow().close();
              } catch (cause) {
                permitClose.current = false;
                setCloseError(`Unable to close safely: ${errorMessage(cause)}`);
              } finally {
                setClosing(false);
              }
            }}
          >
            {closing ? 'Saving draft…' : 'Keep draft & close'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
function EmptyState({
  title,
  description,
  action,
  onAction,
}: {
  title: string;
  description: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">+</div>
      <h2>{title}</h2>
      <p className="muted">{description}</p>
      <button className="button" onClick={onAction}>
        {action}
      </button>
    </div>
  );
}
function BusinessSetup({
  api,
  onSaved,
}: {
  api: BillingApi;
  onSaved: (business: Business) => void;
}) {
  return (
    <div className="setup-screen">
      <div className="setup-brand">
        <div className="brand-mark">XL</div>
        <strong>XL Billing</strong>
      </div>
      <section className="setup-card card">
        <span className="eyebrow">WELCOME TO YOUR WORKSPACE</span>
        <h1>Set up your business</h1>
        <p className="muted">
          Your business name and contact details appear on new invoices.
          Everything stays on this device.
        </p>
        <BusinessForm api={api} onSaved={onSaved} />
        <p className="setup-note">
          Phase 1A is for evaluation with a test database. Backups and Windows
          release validation follow in later phases.
        </p>
      </section>
    </div>
  );
}
function BusinessForm({
  api,
  business,
  onSaved,
}: {
  api: BillingApi;
  business?: Business;
  onSaved: (business: Business) => void;
}) {
  const [name, setName] = useState(business?.name ?? '');
  const [address, setAddress] = useState(business?.address ?? '');
  const [phone, setPhone] = useState(business?.phone ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        setError(null);
        setSuccess(false);
        try {
          const cleanName = z
            .string()
            .trim()
            .min(1, 'Business name is required')
            .max(160)
            .parse(name);
          setBusy(true);
          const record = await api.saveBusiness({
            name: cleanName,
            address: address.trim(),
            phone: phone.trim(),
          });
          onSaved(record);
          setSuccess(true);
        } catch (cause) {
          setError(errorMessage(cause));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-stack">
        <ErrorBanner message={error} />
        <Field label="Business name">
          <input
            autoFocus
            required
            value={name}
            maxLength={160}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Business address">
          <textarea
            value={address}
            maxLength={2000}
            onChange={(event) => setAddress(event.target.value)}
          />
        </Field>
        <Field label="Business phone">
          <input
            type="tel"
            value={phone}
            maxLength={60}
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>
        <button className="button primary" disabled={busy}>
          {busy
            ? 'Saving…'
            : business
              ? 'Save business details'
              : 'Save business & start'}
        </button>
        {success && (
          <p className="success-label" role="status">
            Business details saved. Existing invoice snapshots remain unchanged.
          </p>
        )}
      </div>
    </form>
  );
}
function Settings({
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
