import { vi } from 'vitest';
import type { BillingApi } from '../../../../../packages/contracts';
import { todayInIndia } from '../../lib/money';

/** Every action of Home, as mocks. */
export const homeActions = () => ({
  onNewSale: vi.fn(),
  onReceivePayment: vi.fn(),
  onPartyPayment: vi.fn(),
  onViewStatement: vi.fn(),
  onQuickPayInvoice: vi.fn().mockResolvedValue(undefined),
  onViewInvoices: vi.fn(),
  onOpenInvoice: vi.fn(),
  onPendingPayments: vi.fn(),
  onPayments: vi.fn(),
  shop: 'Synthetic Shop',
  onNewPurchase: vi.fn(),
  onOpeningStock: vi.fn(),
  onItemCosts: vi.fn(),
  onStockReport: vi.fn(),
});

/**
 * Home reads `dashboard` twice: for the cards of now, and for the chosen
 * period. The read of today never answers here, so `period` sees only the
 * reads of the chosen period.
 */
export const periodOnly =
  (period: BillingApi['dashboard']): BillingApi['dashboard'] =>
  (scope, before) =>
    scope.fromDate === todayInIndia()
      ? new Promise(() => undefined)
      : period(scope, before);
