import type { InvoiceSummary } from '../../../../../packages/contracts';

/** Actions a Sales row can ask for. The invoice page checks each one again. */
export type SalesRowAction =
  'print' | 'edit' | 'history' | 'duplicate' | 'cancel' | 'delete';

interface MenuItem {
  label: string;
  onSelect: () => void;
}

/**
 * Row ⋮ menu for one invoice. Only actions that fit its state are listed;
 * every change still opens the invoice page and asks for confirmation there.
 */
export function salesRowMenu(
  record: InvoiceSummary,
  handlers: {
    onOpenInvoice: (id: string) => void;
    onInvoiceAction?: (id: string, action: SalesRowAction) => void;
    onQuickPayInvoice?: (id: string) => void;
  },
): MenuItem[] {
  const { onOpenInvoice, onInvoiceAction, onQuickPayInvoice } = handlers;
  const issued = record.status === 'ISSUED';
  const unpaid = BigInt(record.receivedPaise) === 0n;
  const editable = issued && unpaid && !record.imported;
  const action = (label: string, kind: SalesRowAction): MenuItem[] =>
    onInvoiceAction
      ? [{ label, onSelect: () => onInvoiceAction(record.id, kind) }]
      : [];
  return [
    { label: 'Open invoice', onSelect: () => onOpenInvoice(record.id) },
    ...(editable ? action('Edit invoice', 'edit') : []),
    ...(onQuickPayInvoice && issued && BigInt(record.balancePaise) > 0n
      ? [
          {
            label: 'Receive payment',
            onSelect: () => onQuickPayInvoice(record.id),
          },
        ]
      : []),
    ...action('Print', 'print'),
    ...(record.imported ? [] : action('Duplicate', 'duplicate')),
    ...action('View history', 'history'),
    ...(editable ? action('Cancel invoice', 'cancel') : []),
    ...(editable && BigInt(record.totalPaise) > 0n
      ? action('Move to Recycle Bin', 'delete')
      : []),
  ];
}
