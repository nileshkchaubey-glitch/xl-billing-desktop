import { useCallback, useState } from 'react';
import type { BillingApi, Party } from '../../../../../packages/contracts';
import { PaymentOutForm } from './PaymentOutForm';
import { PaymentOutRegister } from './PaymentOutRegister';

/**
 * Payment-Out page (#101) in the Purchase group, in amber
 * (--work-payment-out). Quick Pay opens it with a supplier and a purchase
 * bill; the bill's due is read again from Rust before it is prefilled.
 */
export function PaymentOutPage({
  api,
  parties,
  initialSupplierId,
  initialPurchaseId,
  onChanged,
  onBusy,
}: {
  api: BillingApi;
  parties: Party[];
  initialSupplierId?: string;
  initialPurchaseId?: string;
  onChanged: () => Promise<void>;
  onBusy: (busy: boolean) => void;
}) {
  const [supplierId, setSupplierId] = useState(initialSupplierId ?? '');
  const [refresh, setRefresh] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const changed = useCallback(async () => {
    setRefresh((value) => value + 1);
    await onChanged();
  }, [onChanged]);
  return (
    <div
      className="payment-out-workspace"
      role="region"
      aria-label="Payment-Out"
    >
      <header className="page-heading payment-out-heading">
        <div className="payment-out-title">
          <span className="work-chip">Payment-Out</span>
          <h1>Payment-Out</h1>
        </div>
        <p className="muted">
          Pay a supplier and allocate the payment to open bills
        </p>
      </header>
      <PaymentOutForm
        api={api}
        parties={parties}
        supplierId={supplierId}
        onSupplier={setSupplierId}
        initialPurchaseId={initialPurchaseId}
        refresh={refresh}
        keysEnabled={!dialogOpen}
        onSaved={changed}
        onBusy={onBusy}
      />
      <PaymentOutRegister
        api={api}
        supplierId={supplierId}
        refresh={refresh}
        onDialog={setDialogOpen}
        onChanged={changed}
      />
    </div>
  );
}
