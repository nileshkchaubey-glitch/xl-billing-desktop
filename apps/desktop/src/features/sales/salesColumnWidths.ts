import type {
  BillingApi,
  SalesColumnKey,
  SalesColumnWidths,
} from '../../../../../packages/contracts';

export const salesColumnSpecs: Record<
  SalesColumnKey,
  { label: string; min: number; max: number; default: number }
> = {
  srNo: { label: 'Sr. No.', min: 72, max: 1600, default: 72 },
  invoice: { label: 'Invoice', min: 140, max: 1600, default: 158 },
  date: { label: 'Date', min: 120, max: 1600, default: 120 },
  party: { label: 'Party', min: 140, max: 1600, default: 196 },
  total: { label: 'Total', min: 160, max: 1600, default: 160 },
  received: { label: 'Received', min: 160, max: 1600, default: 160 },
  due: { label: 'Due', min: 160, max: 1600, default: 160 },
  status: { label: 'Status', min: 140, max: 1600, default: 140 },
  actions: { label: 'Actions', min: 64, max: 1600, default: 100 },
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
    srNo: 72,
    invoice: 158,
    date: 120,
    party: 196,
    total: 160,
    received: 160,
    due: 160,
    status: 140,
    actions: 100,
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
