import type {
  BillingApi,
  SalesColumnKey,
  SalesColumnWidths,
} from '../../../../../packages/contracts';

export const salesColumnSpecs: Record<
  SalesColumnKey,
  { label: string; min: number; max: number; default: number }
> = {
  srNo: { label: 'Sr. No.', min: 72, max: 140, default: 80 },
  invoice: { label: 'Invoice', min: 140, max: 420, default: 180 },
  date: { label: 'Date', min: 120, max: 240, default: 128 },
  party: { label: 'Party', min: 140, max: 640, default: 240 },
  total: { label: 'Total', min: 160, max: 480, default: 160 },
  received: { label: 'Received', min: 160, max: 480, default: 160 },
  due: { label: 'Due', min: 160, max: 480, default: 160 },
  status: { label: 'Status', min: 140, max: 280, default: 156 },
  actions: { label: 'Actions', min: 64, max: 120, default: 64 },
};
export const salesColumnKeys: SalesColumnKey[] = [
  'srNo',
  'invoice',
  'date',
  'party',
  'total',
  'received',
  'due',
  'status',
  'actions',
];

export function clampSalesColumnWidth(key: SalesColumnKey, value: number) {
  const spec = salesColumnSpecs[key];
  return Number.isFinite(value)
    ? Math.max(spec.min, Math.min(spec.max, Math.round(value)))
    : spec.default;
}

export function resolveSalesColumnWidths(widths: SalesColumnWidths = {}) {
  const resolved: Record<SalesColumnKey, number> = {
    srNo: 80,
    invoice: 180,
    date: 128,
    party: 240,
    total: 160,
    received: 160,
    due: 160,
    status: 156,
    actions: 64,
  };
  for (const key of salesColumnKeys) {
    resolved[key] = clampSalesColumnWidth(
      key,
      widths[key] ?? salesColumnSpecs[key].default,
    );
  }
  return resolved;
}

export type SalesPreferencesApi = Pick<
  BillingApi,
  'getPreferences' | 'savePreferences'
>;
// Serializes native operations across Sales unmount/remount. No browser storage.
const preferenceQueues = new WeakMap<SalesPreferencesApi, Promise<void>>();
export function queueSalesPreferences<T>(
  api: SalesPreferencesApi,
  operation: () => Promise<T>,
): Promise<T> {
  const next = (preferenceQueues.get(api) ?? Promise.resolve()).then(operation);
  preferenceQueues.set(
    api,
    next.then(
      () => undefined,
      () => undefined,
    ),
  );
  return next;
}
