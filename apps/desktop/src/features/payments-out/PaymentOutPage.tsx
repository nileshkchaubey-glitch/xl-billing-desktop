import { useCallback, useState } from 'react';
import type { BillingApi, Party } from '../../../../../packages/contracts';
import { ListHeading } from '../../components/register/ListParts';
import { ErrorBanner } from '../../components/ui';
import { errorMessage } from '../../lib/money';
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
  onDirty,
  onBack,
}: {
  api: BillingApi;
  parties: Party[];
  initialSupplierId?: string;
  initialPurchaseId?: string;
  onChanged: () => Promise<void>;
  onBusy: (busy: boolean) => void;
  onDirty?: (dirty: boolean) => void;
  onBack?: () => void;
}) {
  const [supplierId, setSupplierId] = useState(initialSupplierId ?? '');
  const [saves, setSaves] = useState(0);
  const [reversals, setReversals] = useState(0);
  const refresh = saves + reversals;
  const [error, setError] = useState<string | null>(null);
  /** The payment is saved by now, so a failed refresh must not say "Not saved". */
  const reloadApp = useCallback(
    async (done: string) => {
      setError(null);
      try {
        await onChanged();
      } catch (cause) {
        setError(`${done}; list refresh failed: ${errorMessage(cause)}`);
      }
    },
    [onChanged],
  );
  return (
    <>
      <ListHeading title="Payment-Out" chip="Payment-Out" />
      <ErrorBanner message={error} />
      <PaymentOutForm
        api={api}
        parties={parties}
        supplierId={supplierId}
        onSupplier={setSupplierId}
        initialPurchaseId={initialPurchaseId}
        refresh={refresh}
        reversals={reversals}
        onSaved={() => {
          setSaves((value) => value + 1);
          return reloadApp('Payment-Out saved');
        }}
        onBusy={onBusy}
        onDirty={onDirty}
        onBack={onBack}
      />
      <PaymentOutRegister
        api={api}
        supplierId={supplierId}
        saves={saves}
        refresh={refresh}
        onReversed={() => {
          setReversals((value) => value + 1);
          return reloadApp('Payment-Out reversed');
        }}
        onBusy={onBusy}
      />
    </>
  );
}
