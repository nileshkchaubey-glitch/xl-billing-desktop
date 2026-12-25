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
  PurchaseBill,
  PurchaseDetail,
  ReportFilter,
  WorkspacePreferences,
  AppUpdateService,
  WordSizeService,
} from '../../../../packages/contracts';
import { DiscardDialog } from '../components/DiscardDialog';
import { OpenDialogContext, type OpenDialog } from '../components/FormDialog';
import { useAmountClick } from '../components/useAmountClick';
import { ToastProvider, useToast } from '../components/SaveMessages';
import { ErrorBanner, Modal } from '../components/ui';
import { Icon } from '../components/Icon';
import { Sidebar, type SidebarGroup } from './Sidebar';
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
import { errorMessage, money, todayInIndia } from '../lib/money';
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
import { OpeningStock } from '../features/stock/OpeningStock';
import { ItemCosts } from '../features/stock/ItemCosts';
import { StockCount } from '../features/stock/StockCount';
import { ItemStockActions } from '../features/stock/StockCorrectionDialogs';
import { RecycleBin } from '../features/recycle-bin/RecycleBin';
import { NewPurchasePage } from '../features/purchase-entry/NewPurchasePage';
import {
  PurchaseEditor,
  type PurchaseEditorHandle,
} from '../features/purchase-entry/PurchaseEditor';
import { PurchasesRegister } from '../features/purchases/PurchasesRegister';
import { PurchaseDetailPage } from '../features/purchases/PurchaseDetailPage';
import { PaymentOutPage } from '../features/payments-out/PaymentOutPage';
import { SupplierPanel } from '../features/payments-out/SupplierPanel';
import { useSupplierToPay } from '../features/payments-out/useSupplierToPay';
import { useWindowCloseProtection } from './hooks/useWindowCloseProtection';
import { PageMemoryProvider } from '../components/pageMemory';
import { ShopContext } from '../components/shop';
import { Home } from '../features/dashboard/Home';
import { defaultPresentation } from '../features/dashboard/dashboardView';
import {
  fullOrder,
  normalOrder,
  type HomeOrder,
} from '../features/dashboard/homeOrder';
import type { StockPurchaseView } from '../features/reports/stockPurchaseReportModel';
import {
  defaultComparison,
  presetPeriod,
} from '../features/dashboard/dashboardPeriod';

type View =
  | 'dashboard'
  | 'new'
  | 'edit'
  | 'new-purchase'
  | 'purchases'
  | 'purchase-detail'
  | 'edit-purchase'
  | 'payments-out'
  | 'sales'
  | 'pending-payments'
  | 'payments'
  | 'reports'
  | 'archive'
  | 'recycle-bin'
  | 'openings'
  | 'parties'
  | 'items'
  | 'opening-stock'
  | 'stock-count'
  | 'item-costs'
  | 'settings'
  | 'detail';
type BillingLayout = 'focus' | 'expanded' | 'wide';

// Grouped sidebar (#89): Sale work, Purchase work (#98), Items & Stock (#94,
// #95) and old records in groups; one group is open at a time (#184).
const navigationGroups: SidebarGroup<View>[] = [
  {
    entries: [
      {
        view: 'dashboard',
        label: 'Home',
        icon: 'dashboard',
        keywords: ['dashboard'],
      },
    ],
  },
  {
    id: 'sale',
    label: 'Sale',
    tone: 'sale',
    entries: [
      {
        view: 'new',
        label: 'New Sale',
        icon: 'plus',
        shortcut: 'F2',
        keywords: ['invoice', 'bill'],
      },
      {
        view: 'sales',
        label: 'Sale',
        icon: 'sales',
        keywords: ['sales', 'invoices', 'bills'],
      },
      {
        view: 'payments',
        label: 'Payment-In',
        icon: 'payments',
        keywords: ['receipt'],
        quickNew: 'New Payment-In',
      },
      {
        view: 'pending-payments',
        label: 'Pending Payments',
        icon: 'payments',
        keywords: ['due', 'outstanding'],
      },
      { view: 'openings', label: 'Opening receivables', icon: 'payments' },
    ],
  },
  {
    id: 'purchase',
    label: 'Purchase',
    tone: 'purchase',
    entries: [
      {
        view: 'new-purchase',
        label: 'New Purchase',
        icon: 'plus',
        keywords: ['purchase', 'supplier', 'buy', 'bill'],
      },
      {
        view: 'purchases',
        label: 'Purchases',
        icon: 'sales',
        keywords: ['purchase register', 'purchase bills', 'supplier bills'],
      },
      {
        view: 'payments-out',
        label: 'Payment-Out',
        icon: 'payments',
        keywords: ['pay supplier', 'supplier payment', 'to pay', 'quick pay'],
        quickNew: 'New Payment-Out',
      },
    ],
  },
  {
    id: 'items-stock',
    label: 'Items & Stock',
    tone: 'stock',
    entries: [
      { view: 'items', label: 'Items', icon: 'items' },
      {
        view: 'opening-stock',
        label: 'Opening stock',
        icon: 'items',
        keywords: ['stock', 'count', 'opening qty'],
      },
      {
        view: 'stock-count',
        label: 'Stock Count',
        icon: 'items',
        keywords: [
          'stock',
          'count',
          'correction',
          'adjust stock',
          'fix cost',
          'SC',
        ],
      },
      {
        view: 'item-costs',
        label: 'Item costs',
        icon: 'items',
        keywords: ['cost missing', 'fix cost', 'buy rate', 'profit'],
      },
    ],
  },
  {
    entries: [
      { view: 'parties', label: 'Parties', icon: 'parties' },
      { view: 'reports', label: 'Reports', icon: 'reports' },
      { view: 'settings', label: 'Settings', icon: 'settings' },
    ],
  },
  {
    id: 'old-records',
    label: 'Old records',
    tone: 'old',
    entries: [
      { view: 'archive', label: 'Old Import Records', icon: 'archive' },
      { view: 'recycle-bin', label: 'Recycle Bin', icon: 'trash' },
    ],
  },
];
const navigation = navigationGroups.flatMap((group) => group.entries);
// Here F2 goes to the Party or Supplier of the form, so it does not open New
// Sale (#228) and the sidebar does not show it.
const ownF2: View[] = [
  'new',
  'edit',
  'new-purchase',
  'edit-purchase',
  'payments',
  'payments-out',
];
const navigationGroupsWithoutF2 = navigationGroups.map((group) => ({
  ...group,
  entries: group.entries.map((entry) => ({ ...entry, shortcut: undefined })),
}));

function isActiveScreen(current: View, screen: View) {
  return (
    current === screen ||
    (screen === 'sales' && (current === 'detail' || current === 'edit')) ||
    (screen === 'purchases' &&
      (current === 'purchase-detail' || current === 'edit-purchase'))
  );
}

type DetailReturn =
  | 'dashboard'
  | 'sales'
  | 'pending-payments'
  | 'parties'
  | 'items'
  | 'reports'
  | 'payments';
const detailReturnLabels: Record<DetailReturn, string> = {
  dashboard: 'Back to Home',
  sales: 'Back to Sales',
  'pending-payments': 'Back to Pending Payments',
  parties: 'Back to Parties',
  items: 'Back to Items',
  reports: 'Back to Reports',
  payments: 'Back to Payment-In',
};
function detailReturnFor(view: View): DetailReturn {
  return view in detailReturnLabels ? (view as DetailReturn) : 'sales';
}

// Payment-In and Payment-Out: Cancel and Esc return to the page it was opened
// from (#131, #134).
type PaymentReturns = Record<'payments' | 'payments-out', View>;
function paymentReturnsAfter(
  returns: PaymentReturns,
  next: keyof PaymentReturns,
  view: View,
): PaymentReturns {
  // Opened from each other: Esc must not go round between the two for ever.
  if (
    (view === 'payments' || view === 'payments-out') &&
    returns[view] === next
  )
    return returns;
  // An entry form is not opened again by Back, its list is.
  const back: View =
    view === 'new' || view === 'edit'
      ? 'sales'
      : view === 'new-purchase' || view === 'edit-purchase'
        ? 'purchases'
        : view;
  return { ...returns, [next]: back };
}

function billToSales(back: View): View {
  return back === 'detail' ? 'sales' : back;
}

// Page memory lives as long as the app window, above every page (#77).
export default function App(props: {
  api?: BillingApi;
  appUpdates?: AppUpdateService;
  wordSize?: WordSizeService;
}) {
  return (
    <PageMemoryProvider>
      <ToastProvider>
        <Workspace {...props} />
      </ToastProvider>
    </PageMemoryProvider>
  );
}

function Workspace({
  api = nativeBillingApi,
  appUpdates,
  wordSize,
}: {
  api?: BillingApi;
  appUpdates?: AppUpdateService;
  wordSize?: WordSizeService;
}) {
  const toast = useToast();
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
  // New Sale, Edit Invoice, New Purchase and Edit Purchase open in Focus Mode.
  const billingOpen =
    view === 'new' ||
    view === 'edit' ||
    view === 'new-purchase' ||
    view === 'edit-purchase';
  const sidebarVisible = !billingOpen || billingLayout === 'expanded';
  const cloud = useCloudBackupStatus(api, !!data?.business);
  useAmountClick();
  const [dirty, setDirty] = useState(false);
  // An add or edit dialog on top of the page, like Add Party (#231).
  const [openDialog, setOpenDialog] = useState<OpenDialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [editorVersion, setEditorVersion] = useState(0);
  const [saleSettingsDate, setSaleSettingsDate] = useState<string | null>(null);
  const [numberingRevision, setNumberingRevision] = useState(0);
  const [initialDraft, setInitialDraft] = useState<InvoiceInput | null>(null);
  const [draftLabel, setDraftLabel] = useState<string | undefined>(undefined);
  // A bill that is not finished waits on this PC. New Sale opens only after
  // Resume or Discard, so a new bill never writes over it (#228).
  const [draftWaiting, setDraftWaiting] = useState(false);
  const askDraft = draftWaiting && view === 'new';
  const [pendingNavigation, setPendingNavigation] = useState<{
    view: View;
    partyId: string;
    invoiceId: string;
    registerSearch: string;
    /** Back: open the page as it was, with its filters. */
    back?: boolean;
  } | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [autoPrint, setAutoPrint] = useState(false);
  // For the Save bar of the next New Sale, until something is typed there.
  const [lastBill, setLastBill] = useState<string | null>(null);
  const [detailAction, setDetailAction] = useState<InvoiceOpenAction | null>(
    null,
  );
  const [banner, setBanner] = useState<string | null>(null);
  // Each page keeps its own search text while the app is open (#77).
  const [searches, setSearches] = useState<Partial<Record<View, string>>>({});
  const search = searches[view] ?? '';
  const setSearchFor = useCallback(
    (page: View, text: string) =>
      setSearches((current) => ({ ...current, [page]: text })),
    [],
  );
  const setSearch = useCallback(
    (text: string) => setSearchFor(view, text),
    [setSearchFor, view],
  );
  // Invoice page Back returns to the page the invoice was opened from.
  const [detailReturn, setDetailReturn] = useState<DetailReturn>('sales');
  const [paymentReturns, setPaymentReturns] = useState<PaymentReturns>({
    payments: 'sales',
    'payments-out': 'purchases',
  });
  const pendingInvoices = useMemo(
    () =>
      data?.invoices.filter(
        (record) =>
          record.status === 'ISSUED' && BigInt(record.balancePaise) > 0n,
      ) ?? [],
    [data?.invoices],
  );
  const screenSearchRef = useRef<HTMLInputElement>(null);
  const focusNavigationSearch = useRef(false);

  // Every page opens at its top, also from a list that was scrolled down.
  useLayoutEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [view]);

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
  const [homeOrder, setHomeOrder] = useState(normalOrder);
  const [dashboardComparison, setDashboardComparison] =
    useState(defaultComparison);
  const [reportFilter, setReportFilter] = useState<ReportFilter | null>(null);
  // The stock report that the Stock part of Home opens (#186). Each press is a
  // new visit, so it always opens that report and not the last one looked at.
  const stockVisits = useRef(0);
  const [stockReport, setStockReport] = useState<{
    view: StockPurchaseView;
    visit: number;
  } | null>(null);
  // Each way into Reports (sidebar, a party, a Home or Sale shortcut) keeps
  // its own remembered report and filters (#77).
  // A "Cost missing" on Home or in a report opens Item costs with only those.
  const [missingCosts, setMissingCosts] = useState(false);
  const [costsBill, setCostsBill] = useState<{
    itemName: string;
    date: string;
  } | null>(null);
  const reportKey = reportFilter
    ? JSON.stringify(reportFilter)
    : stockReport
      ? `${stockReport.view}:${stockReport.visit}`
      : reportPartyId || 'all-parties';
  // Parties "To pay" column (#101): read from Rust only on Parties.
  const supplierToPay = useSupplierToPay(
    api,
    view === 'parties' ? data?.parties : undefined,
  );
  const [paymentPartyId, setPaymentPartyId] = useState('');
  const [paymentInvoiceId, setPaymentInvoiceId] = useState('');
  // Each opening is a fresh form; the end of a Quick Pay does not reset it.
  const [paymentVersion, setPaymentVersion] = useState(0);
  // Payment-Out (#101): Quick Pay opens it with a supplier and a bill.
  const [payOutSupplierId, setPayOutSupplierId] = useState('');
  const [payOutPurchaseId, setPayOutPurchaseId] = useState('');
  const [partyDialog, setPartyDialog] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [editingMasterParty, setEditingMasterParty] = useState<Party | null>(
    null,
  );
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [itemDialog, setItemDialog] = useState(false);
  const editor = useRef<EditorHandle>(null);
  const purchaseEditor = useRef<PurchaseEditorHandle>(null);
  // Purchase work keeps its own draft, separate from the sale draft (#98).
  // Edit Purchase (#99) has no draft, like Edit Invoice.
  const purchaseEditing = view === 'edit-purchase';
  const purchaseOpen = view === 'new-purchase' || purchaseEditing;
  const billName = purchaseOpen ? 'purchase' : 'bill';
  const [purchase, setPurchase] = useState<PurchaseDetail | null>(null);
  const flushDraft = useCallback(
    () =>
      // An empty bill under an Add dialog leaves no draft.
      !dirty
        ? undefined
        : purchaseOpen
          ? purchaseEditor.current?.flushDraft()
          : editor.current?.flushDraft(),
    [dirty, purchaseOpen],
  );
  // Typed work without a draft: a receipt, a Payment-Out, the opening To pay on
  // Parties, the three stock pages, or Settings.
  const plainForm =
    view === 'payments'
      ? 'receipt'
      : view === 'payments-out'
        ? 'Payment-Out'
        : view === 'parties'
          ? 'opening To pay'
          : view === 'opening-stock'
            ? 'opening stock'
            : view === 'stock-count'
              ? 'stock count'
              : view === 'item-costs'
                ? 'cost list'
                : view === 'settings'
                  ? 'settings page'
                  : null;
  const plainFormOpen = plainForm !== null;
  // Only the dialog on top has typed work, not the page under it.
  const onlyDialogTyped = !!openDialog?.typed && !dirty;
  // New Sale and New Purchase are "busy" as long as their Add dialog is open.
  // Then only a save of that dialog is a reason to wait (#235).
  const saving = openDialog ? openDialog.saving : busy;
  const [purchaseVersion, setPurchaseVersion] = useState(0);
  const {
    closeDialog,
    setCloseDialog,
    closing,
    savingCloud,
    closeError,
    keepDraftAndClose,
  } = useWindowCloseProtection({
    dirty: dirty || !!openDialog?.typed,
    busy: saving || backupBusy,
    flushDraft,
    onUnavailable: setBanner,
    beforeClose: data?.business ? () => api.cloudBackupOnClose() : undefined,
  });
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    // Beside the first read, so the app does not open later. A PC without a
    // saved order, or with a file that cannot be read, shows the normal one.
    void api
      .homeOrder()
      .then((saved) => setHomeOrder(fullOrder(saved)))
      .catch(() => undefined);
    try {
      const bootstrap = await api.bootstrap();
      setData(bootstrap);
      try {
        setPreferences(await api.getPreferences());
      } catch (cause) {
        setBanner(`Workspace preferences unavailable: ${errorMessage(cause)}`);
      }
      if (bootstrap.draft) setDraftWaiting(true);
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
  // Items and Parties changed from a CSV: read them again without starting the
  // app again, so the saved message stays on the screen (#223).
  const mastersUpdated = useCallback(() => {
    void api
      .bootstrap()
      .then((bootstrap) => setData(bootstrap))
      .catch((cause) =>
        setBanner(
          `The changes are saved, but the lists are old. Open the app again. ${errorMessage(cause)}`,
        ),
      );
  }, [api]);
  function navigate(
    next: View,
    initialPartyId = '',
    initialInvoiceId = '',
    registerSearch = '',
  ) {
    if (busy || backupBusy) return;
    if (next === 'new-purchase' && view === 'new-purchase') {
      // From the saved purchase: a fresh form. Unsaved work stays as it is.
      if (!dirty) setPurchaseVersion((current) => current + 1);
      return;
    }
    if (next === view && next !== 'new') {
      // Ctrl+K on an open register only changes its search text.
      if (registerSearch) setSearch(registerSearch);
      return;
    }
    if (dirty) {
      setPendingNavigation({
        view: next,
        partyId: initialPartyId,
        invoiceId: initialInvoiceId,
        registerSearch,
      });
      return;
    }
    openPage(next, initialPartyId, initialInvoiceId, registerSearch);
  }
  function openPage(
    next: View,
    initialPartyId = '',
    initialInvoiceId = '',
    registerSearch = '',
  ) {
    if (registerSearch) setSearchFor(next, registerSearch);
    setBanner(null);
    if (next === 'reports') {
      setReportPartyId(initialPartyId);
      setReportFilter(null);
      setStockReport(null);
    }
    if (next === 'item-costs') {
      setMissingCosts(false);
      setCostsBill(null);
    }
    openPaymentForm(next, initialPartyId, initialInvoiceId);
    if (next === 'new' && view !== 'new') {
      setInitialDraft(null);
      setDraftLabel(undefined);
      setEditorVersion((current) => current + 1);
    }
    if (next === 'new-purchase') setPurchaseVersion((current) => current + 1);
    setView(next);
  }
  function fillMissingCosts() {
    navigate('item-costs');
    setMissingCosts(true);
  }
  /** "Set cost" on a bill: Item costs with that item, then back to the bill. */
  function setCostOfBill(itemName: string, date: string) {
    navigate('item-costs');
    setCostsBill({ itemName, date });
  }
  function openPaymentForm(next: View, partyId: string, billId: string) {
    if (next === 'payments') {
      setPaymentPartyId(partyId);
      setPaymentInvoiceId(billId);
      setPaymentVersion((current) => current + 1);
    } else if (next === 'payments-out') {
      setPayOutSupplierId(partyId);
      setPayOutPurchaseId(billId);
    } else return;
    setPaymentReturns((returns) => paymentReturnsAfter(returns, next, view));
  }
  /** Back from Payment-In or Payment-Out, with nothing typed or after Discard. */
  function backFromPayment(target: View) {
    setBanner(null);
    if (target === 'purchase-detail' && purchase)
      // Its Paid and To pay may have changed just now.
      return void openPurchase(purchase.purchase.id);
    if (target === 'detail' && invoice)
      // Same for Received and Balance due (#155). Its own Back stays as it was.
      return void openInvoice(invoice.id, null, detailReturn);
    if (target === 'payments' || target === 'payments-out') {
      // A money form starts empty: no second Quick Pay of the same bill.
      setPaymentPartyId('');
      setPaymentInvoiceId('');
      setPayOutSupplierId('');
      setPayOutPurchaseId('');
    }
    setView(target);
  }
  function goBackTo(target: View) {
    if (busy || backupBusy) return;
    if (dirty) {
      setPendingNavigation({
        view: target,
        partyId: '',
        invoiceId: '',
        registerSearch: '',
        back: true,
      });
      return;
    }
    backFromPayment(target);
  }
  function discardTyped() {
    const target = pendingNavigation;
    if (!target) return;
    // The form itself reports "not dirty" when it closes. If the next page
    // cannot open, the typed receipt stays and is still protected.
    toast.clear();
    setPendingNavigation(null);
    if (target.back) backFromPayment(target.view);
    else if (target.view === 'detail') void openInvoice(target.invoiceId);
    else
      openPage(
        target.view,
        target.partyId,
        target.invoiceId,
        target.registerSearch,
      );
  }
  /** Discard on a bill or purchase: the editor also removes its own draft. */
  async function discardBill() {
    setDiscarding(true);
    try {
      await (purchaseOpen
        ? purchaseEditor.current?.discard()
        : editor.current?.discard());
      setDirty(false);
      setInitialDraft(null);
      setEditorVersion((current) => current + 1);
      const target = pendingNavigation;
      if (target?.view === 'detail' && target.invoiceId)
        void openInvoice(target.invoiceId);
      // The same way as without typed work, so Reports starts fresh (#231).
      else
        openPage(
          target?.view ?? 'sales',
          target?.partyId,
          target?.invoiceId,
          target?.registerSearch,
        );
      setPendingNavigation(null);
    } catch (cause) {
      setBanner(errorMessage(cause));
      setPendingNavigation(null);
    } finally {
      setDiscarding(false);
    }
  }
  // Sidebar "+": open the page's new-entry form. Payment-In always opens an
  // empty receipt; if it is already open, focus goes to its Party field.
  function quickNew(next: View) {
    if (next === 'payments' && view === 'payments' && !busy && !backupBusy) {
      document.querySelector<HTMLElement>('#payment-entry-form input')?.focus();
      return;
    }
    if (
      next === 'payments-out' &&
      view === 'payments-out' &&
      !busy &&
      !backupBusy
    ) {
      document.querySelector<HTMLElement>('#payment-out-form input')?.focus();
      return;
    }
    navigate(next);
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
      toast.saved(
        `Bill ${record.invoiceNumber} saved · ${money(record.totalPaise)} · ${record.partyName}`,
      );
      setLastBill(`${record.invoiceNumber} · ${money(record.totalPaise)}`);
      void api
        .bootstrap()
        .then((bootstrap) => setData(bootstrap))
        .catch((cause) =>
          setBanner(
            `The bill is saved, but the lists are old. Open the app again. ${errorMessage(cause)}`,
          ),
        );
    },
    [api, setView, toast],
  );
  function moveHomePart(order: HomeOrder) {
    setHomeOrder(order);
    void api.saveHomeOrder([...order]).then(
      () => toast.saved('Order of Home saved'),
      (cause) => toast.notSaved(errorMessage(cause)),
    );
  }
  const saleDirty = useCallback((changed: boolean) => {
    setDirty(changed);
    if (changed) setLastBill(null);
  }, []);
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
    returnTo?: DetailReturn,
  ) {
    setBanner(null);
    try {
      const record = await api.getInvoice(id);
      setInvoice(record);
      setAutoPrint(action === 'print');
      setDetailAction(action === 'print' ? null : action);
      if (returnTo) setDetailReturn(returnTo);
      else if (view !== 'detail' && view !== 'edit')
        setDetailReturn(detailReturnFor(view));
      setView('detail');
      return true;
    } catch (cause) {
      setBanner(errorMessage(cause));
      return false;
    }
  }
  const clearDetailAction = useCallback(() => setDetailAction(null), []);
  // Purchases register → purchase page (#99); Back returns to the register
  // with its filters (page memory).
  async function openPurchase(id: string) {
    setBanner(null);
    try {
      setPurchase(await api.getPurchase(id));
      setView('purchase-detail');
    } catch (cause) {
      setBanner(errorMessage(cause));
    }
  }
  const purchaseAmended = useCallback(
    (bill: PurchaseBill) => {
      // The editor closes now, so release the app's guards here.
      setBusy(false);
      setDirty(false);
      setPurchase((current) =>
        current ? { ...current, purchase: bill } : current,
      );
      setView('purchase-detail');
      toast.saved(
        `Purchase ${bill.purchaseNumber} saved · ${money(bill.totalPaise)} · ${bill.supplierName}`,
      );
      void api
        .getPurchase(bill.id)
        .then(setPurchase)
        .catch((cause) =>
          setBanner(
            `The purchase is saved, but its versions are old. Open it again. ${errorMessage(cause)}`,
          ),
        );
    },
    [api, setView, toast],
  );
  // Ctrl+K invoice result: the same unsaved-work guard as any other page.
  function openSearchedInvoice(id: string) {
    if (busy || backupBusy) return;
    if (dirty) {
      setPendingNavigation({
        view: 'detail',
        partyId: '',
        invoiceId: id,
        registerSearch: '',
      });
      return;
    }
    void openInvoice(id);
  }
  // F2 opens New Sale from every page (#228), with the same question about
  // unsaved work as the sidebar. No dependency list: it uses what is open now.
  useEffect(() => {
    function newSaleKey(event: KeyboardEvent) {
      if (
        event.key !== 'F2' ||
        event.defaultPrevented ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !data?.business ||
        ownF2.includes(view) ||
        document.querySelector('[role="dialog"], [role="alertdialog"]')
      )
        return;
      event.preventDefault();
      navigate('new');
    }
    window.addEventListener('keydown', newSaleKey);
    return () => window.removeEventListener('keydown', newSaleKey);
  });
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

  const workspace = (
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
      <aside className="sidebar no-print" hidden={!sidebarVisible}>
        <Sidebar
          hidden={!sidebarVisible}
          groups={
            view !== 'new' && ownF2.includes(view)
              ? navigationGroupsWithoutF2
              : navigationGroups
          }
          page={view}
          isActive={(screen) => isActiveScreen(view, screen)}
          businessName={data.business.name}
          pendingCount={pendingInvoices.length}
          pendingView="pending-payments"
          disabled={busy || backupBusy}
          searchRef={screenSearchRef}
          parties={data.parties}
          items={data.items}
          invoices={data.invoices}
          onPage={(next) => navigate(next)}
          onQuickNew={quickNew}
          onParty={(party) => navigate('parties', '', '', party.name)}
          onItem={(item) => navigate('items', '', '', item.name)}
          onInvoice={(record) => openSearchedInvoice(record.id)}
        />
      </aside>
      <div className="app-main">
        <header className="topbar no-print">
          <span>
            Billing workspace <span className="topbar-separator">/</span>{' '}
            {navigation.find((entry) => entry.view === view)?.label ??
              (view === 'edit'
                ? 'Edit Invoice'
                : view === 'purchase-detail'
                  ? 'Purchase detail'
                  : view === 'edit-purchase'
                    ? 'Edit Purchase'
                    : 'Invoice detail')}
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
          className={`main-content ${billingOpen ? 'editor-content' : ''}`}
        >
          <ErrorBanner message={banner} />
          {view === 'dashboard' && (
            <Home
              api={api}
              shop={data.business.name}
              parties={data.parties}
              onPartyPayment={(id) => navigate('payments', id)}
              onViewStatement={(id) => navigate('reports', id)}
              onQuickPayInvoice={quickPayInvoice}
              selection={dashboardPeriod}
              presentation={dashboardPresentation}
              onPresentation={setDashboardPresentation}
              order={homeOrder}
              onOrder={moveHomePart}
              comparisonSelection={dashboardComparison}
              onComparison={setDashboardComparison}
              onSelection={setDashboardPeriod}
              onNewSale={() => navigate('new')}
              onReceivePayment={() => navigate('payments')}
              onPendingPayments={() => navigate('pending-payments')}
              onPayments={() => navigate('payments-out')}
              onNewPurchase={() => navigate('new-purchase')}
              onOpeningStock={() => navigate('opening-stock')}
              onItemCosts={fillMissingCosts}
              onStockReport={(onlyProblems) => {
                navigate('reports');
                stockVisits.current += 1;
                setStockReport({
                  view: onlyProblems ? 'STOCK_ATTENTION' : 'STOCK_SUMMARY',
                  visit: stockVisits.current,
                });
              }}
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
          {view === 'new' && !askDraft && (
            <InvoiceEditor
              key={editorVersion}
              ref={editor}
              api={api}
              parties={data.parties}
              items={data.items}
              initialDraft={initialDraft}
              draftLabel={draftLabel}
              lastSaved={lastBill}
              workspaceControls={billingControls}
              entryColumns={preferences.entryColumns ?? 'STANDARD'}
              onSettings={setSaleSettingsDate}
              numberingRevision={numberingRevision}
              onParty={partyCreated}
              onItem={itemCreated}
              onDirty={saleDirty}
              onBusy={setBusy}
              onSaved={saved}
              onCancel={() => navigate('sales')}
            />
          )}
          {view === 'new-purchase' && (
            <NewPurchasePage
              key={purchaseVersion}
              ref={purchaseEditor}
              api={api}
              parties={data.parties}
              items={data.items}
              workspaceControls={billingControls}
              onParty={partyCreated}
              onItem={itemCreated}
              onDirty={setDirty}
              onBusy={setBusy}
              onBack={() => navigate('purchases')}
              onNewSale={() => navigate('new')}
              onQuickPay={(bill) =>
                navigate('payments-out', bill.supplierId, bill.id)
              }
            />
          )}
          {view === 'purchases' && (
            <PurchasesRegister
              api={api}
              onOpenPurchase={(id) => void openPurchase(id)}
              onNewPurchase={() => navigate('new-purchase')}
            />
          )}
          {view === 'purchase-detail' && purchase && (
            <PurchaseDetailPage
              api={api}
              detail={purchase}
              onBusy={setBusy}
              onBack={() => {
                // Back keeps the register as it was: no reset of its filters.
                if (busy || backupBusy) return;
                setBanner(null);
                setView('purchases');
              }}
              onEdit={() => {
                if (busy || backupBusy) return;
                setBanner(null);
                setView('edit-purchase');
              }}
              onNew={() => navigate('new-purchase')}
              onChanged={setPurchase}
              onQuickPay={() =>
                navigate(
                  'payments-out',
                  purchase.purchase.supplierId,
                  purchase.purchase.id,
                )
              }
            />
          )}
          {view === 'edit-purchase' && purchase && (
            <PurchaseEditor
              key={`edit-${purchase.purchase.id}-${purchase.purchase.revision}`}
              ref={purchaseEditor}
              api={api}
              parties={data.parties}
              items={data.items}
              initialDraft={null}
              editingBill={purchase.purchase}
              workspaceControls={billingControls}
              onParty={partyCreated}
              onItem={itemCreated}
              onDirty={setDirty}
              onBusy={setBusy}
              onSaved={purchaseAmended}
              onCancel={() => navigate('purchase-detail')}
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
                if (record.status === 'CANCELLED') setLastBill(null);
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
              onSales={() => {
                // Back keeps the page as it was: no reset of its filters.
                if (busy || backupBusy) return;
                setBanner(null);
                if (detailReturn === 'payments')
                  // Esc there must not open a bill again: no going round (#157).
                  setPaymentReturns((returns) => ({
                    payments: billToSales(returns.payments),
                    'payments-out': billToSales(returns['payments-out']),
                  }));
                setView(detailReturn);
              }}
              backLabel={detailReturnLabels[detailReturn]}
              onSetCost={(itemName) =>
                setCostOfBill(itemName, invoice.invoiceDate)
              }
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
              memoryPage={view}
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
              key={paymentVersion}
              api={api}
              parties={data.parties}
              initialPartyId={paymentPartyId || undefined}
              initialInvoiceId={paymentInvoiceId || undefined}
              invoiceSummaries={data.invoices}
              onBusy={setBusy}
              onDirty={setDirty}
              onBack={() => goBackTo(paymentReturns.payments)}
              onQuickPayDone={() => {
                // Back from a bill must not fill it in again (#157).
                setPaymentPartyId('');
                setPaymentInvoiceId('');
              }}
              onChanged={async () => setData(await api.bootstrap())}
            />
          )}
          {view === 'payments-out' && (
            <PaymentOutPage
              key={`${payOutSupplierId || 'all-suppliers'}:${payOutPurchaseId}`}
              api={api}
              parties={data.parties}
              initialSupplierId={payOutSupplierId || undefined}
              initialPurchaseId={payOutPurchaseId || undefined}
              onBusy={setBusy}
              onDirty={setDirty}
              onBack={() => goBackTo(paymentReturns['payments-out'])}
              onChanged={async () => setData(await api.bootstrap())}
            />
          )}
          {view === 'reports' && (
            <Reports
              key={reportKey}
              memoryPage={`reports:${reportKey}`}
              api={api}
              initialFilter={reportFilter ?? undefined}
              initialView={stockReport?.view}
              parties={data.parties}
              initialPartyId={reportPartyId || undefined}
              onShowPayments={() => navigate('payments')}
              onShowParties={() => navigate('parties')}
              onItemCosts={fillMissingCosts}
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
              loadDueTotal={api.partyDueTotal}
              toPay={supplierToPay.toPay}
              unsaved={dirty}
              saving={busy}
              renderSupplier={(party) => (
                <SupplierPanel
                  key={party.id}
                  api={api}
                  party={party}
                  onPay={() => navigate('payments-out', party.id)}
                  onChanged={supplierToPay.reload}
                  onDirty={setDirty}
                  onBusy={setBusy}
                />
              )}
              renderHistory={(partyId) => (
                <Reports
                  key={partyId}
                  memoryPage={`party-history:${partyId}`}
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
            <ItemStockActions api={api} items={data.items}>
              {(rowActions) => (
                <ItemRegister
                  items={data.items}
                  search={search}
                  onSearch={setSearch}
                  onAddItem={() => setItemDialog(true)}
                  onEdit={setEditingItem}
                  rowActions={rowActions}
                  renderTrace={(item) => (
                    <ItemSalesTrace
                      api={api}
                      item={item}
                      onOpenInvoice={openInvoice}
                    />
                  )}
                />
              )}
            </ItemStockActions>
          )}
          {view === 'opening-stock' && (
            <OpeningStock
              api={api}
              onBack={() => navigate('items')}
              onBusy={setBusy}
              onDirty={setDirty}
            />
          )}
          {view === 'stock-count' && (
            <StockCount
              api={api}
              onBack={() => navigate('items')}
              onOpenOpeningStock={() => navigate('opening-stock')}
              onBusy={setBusy}
              onDirty={setDirty}
            />
          )}
          {view === 'item-costs' && (
            <ItemCosts
              api={api}
              onlyMissing={missingCosts}
              forBill={costsBill}
              onBack={() =>
                costsBill ? goBackTo('detail') : navigate('items')
              }
              onBillSaved={async () =>
                !!costsBill &&
                !!invoice &&
                openInvoice(invoice.id, null, detailReturn)
              }
              onBusy={setBusy}
              onDirty={setDirty}
            />
          )}
          {view === 'settings' && (
            <Settings
              cloud={cloud}
              api={api}
              business={data.business}
              appUpdates={appUpdates}
              wordSize={wordSize}
              previewBlocked={
                dirty || busy || askDraft || pendingNavigation !== null
              }
              onBackupBusy={setBackupBusy}
              onSaving={setBusy}
              onDirty={setDirty}
              onWorkspaceOpened={() => window.location.reload()}
              onMastersUpdated={mastersUpdated}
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
        open={askDraft}
        onOpenChange={(open) => {
          // Esc or ×: the draft stays, and New Sale asks again next time.
          if (!open && !discarding) setView('sales');
        }}
        title="Resume your saved draft?"
        description="A bill that is not finished is kept on this PC. It has no bill number yet."
      >
        <div className="dialog-actions">
          <button
            className="button"
            disabled={discarding}
            onClick={async () => {
              setDiscarding(true);
              try {
                await api.clearDraft();
                // A copied bill stays: it was waiting for this answer.
                setDraftWaiting(false);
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
              setDraftWaiting(false);
            }}
          >
            Resume draft
          </button>
        </div>
      </Modal>
      <DiscardDialog
        open={pendingNavigation !== null}
        message={
          view === 'settings'
            ? 'Some settings you changed are not saved.'
            : plainForm?.startsWith('opening')
              ? `The ${plainForm} is not saved.`
              : plainForm
                ? `This ${plainForm} is not saved.`
                : view === 'edit' || purchaseEditing
                  ? `The changes to this ${billName} are not saved. The saved ${billName} stays as it was.`
                  : `This ${billName} is not saved. Discard also removes its draft.`
        }
        busy={discarding}
        onKeepEditing={() => setPendingNavigation(null)}
        onDiscard={plainFormOpen ? discardTyped : () => void discardBill()}
      />
      <Modal
        open={closeDialog}
        onOpenChange={(open) => {
          if (!closing) setCloseDialog(open);
        }}
        title={
          backupBusy
            ? 'Backup or recovery in progress'
            : plainFormOpen && view !== 'settings' && !onlyDialogTyped
              ? `Discard this ${plainForm} and close?`
              : view === 'edit' ||
                  purchaseEditing ||
                  view === 'settings' ||
                  onlyDialogTyped
                ? 'Discard changes and close?'
                : purchaseOpen
                  ? 'Keep your unfinished purchase?'
                  : 'Keep your unfinished invoice?'
        }
        description={
          backupBusy
            ? 'Keep XL Billing open until verification finishes. You can close it normally afterwards.'
            : plainFormOpen || onlyDialogTyped
              ? 'What you typed is not saved.'
              : view === 'edit' || purchaseEditing
                ? `The changes to this ${billName} are not saved. The saved ${billName} stays as it was.`
                : `The draft stays on this PC, so you can finish the ${billName} later. It is not a saved ${billName} yet.${
                    openDialog?.typed
                      ? ` What you typed in ${openDialog.title} is not kept.`
                      : ''
                  }`
        }
      >
        <ErrorBanner message={closeError} />
        {(saving || backupBusy) && (
          <p className="muted">
            {backupBusy
              ? 'Please wait for the backup or recovery operation to finish.'
              : plainFormOpen || openDialog
                ? 'Please wait for the save to finish.'
                : `Please wait. The ${billName} is being saved.`}
          </p>
        )}
        <div className="dialog-actions">
          <button
            className="button"
            disabled={closing}
            onClick={() => setCloseDialog(false)}
          >
            {backupBusy ? 'Return to Settings' : 'Keep editing'}
          </button>
          <button
            className="button primary"
            disabled={saving || backupBusy || closing}
            onClick={keepDraftAndClose}
          >
            {view === 'edit' ||
            purchaseEditing ||
            plainFormOpen ||
            onlyDialogTyped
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
  return (
    <ShopContext.Provider value={data.business}>
      <OpenDialogContext value={setOpenDialog}>{workspace}</OpenDialogContext>
    </ShopContext.Provider>
  );
}
