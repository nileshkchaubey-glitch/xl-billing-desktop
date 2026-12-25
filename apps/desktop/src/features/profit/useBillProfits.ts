import { useEffect, useMemo, useState } from 'react';
import type {
  BillingApi,
  BillProfit,
  InvoiceSummary,
} from '../../../../../packages/contracts';
import { errorMessage } from '../../lib/money';

/**
 * Profit of the bills of a list, for the eye (#104). Rust works it out only
 * while the eye is open, and only for the dates of the list. Closing the eye
 * forgets it.
 */
export function useBillProfits(
  api: Partial<Pick<BillingApi, 'profitReport'>>,
  /** All saved bills: when they change, Rust is asked again. */
  invoices: InvoiceSummary[],
  dates: { from: string; to: string; invalid: boolean },
  onError: (message: string | null) => void,
) {
  const [shown, setShown] = useState(false);
  const [bills, setBills] = useState<Map<string, BillProfit> | null>(null);
  const { from, to, invalid } = dates;
  useEffect(() => {
    if (!shown || invalid || !api.profitReport) return;
    let current = true;
    api
      .profitReport({
        fromDate: from || null,
        toDate: to || null,
        group: 'BILL',
      })
      .then(
        (report) =>
          current &&
          setBills(new Map(report.bills.map((bill) => [bill.invoiceId, bill]))),
        (cause) => {
          if (!current) return;
          setShown(false);
          setBills(null);
          onError(errorMessage(cause));
        },
      );
    return () => {
      current = false;
    };
  }, [api, shown, invoices, from, to, invalid, onError]);
  return {
    shown,
    bills,
    show: (next: boolean) => {
      onError(null);
      setShown(next);
      if (!next) setBills(null);
    },
  };
}

/** Total and count of the bills in the list; null while a bill has no answer yet. */
export function useProfitTotal(
  records: InvoiceSummary[],
  bills: Map<string, BillProfit> | null,
) {
  return useMemo(() => {
    if (!bills) return null;
    let profit = 0n;
    let counted = 0;
    let needCost = 0;
    for (const record of records) {
      if (record.status === 'CANCELLED' || record.imported) continue;
      const bill = bills.get(record.id);
      if (!bill) return null;
      if (bill.profitPaise === null) needCost += 1;
      else {
        counted += 1;
        profit += BigInt(bill.profitPaise);
      }
    }
    return { profit, counted, needCost };
  }, [records, bills]);
}
