import { useCallback, useEffect, useState } from 'react';
import type { BillingApi, Party } from '../../../../../packages/contracts';
import { partyTypeOf } from '../../lib/partyType';

/**
 * To pay per Supplier and Both party, each read from Rust (supplier_to_pay,
 * FIN-15). Never netted with the party's To receive. A party whose read
 * fails is left out (shown as "—").
 */
export function useSupplierToPay(
  api: BillingApi,
  parties: Party[] | undefined,
): { toPay: Record<string, string>; reload: () => Promise<void> } {
  const [toPay, setToPay] = useState<Record<string, string>>({});
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    if (!parties) return;
    const suppliers = parties.filter(
      (party) => partyTypeOf(party) !== 'CUSTOMER',
    );
    void Promise.all(
      suppliers.map((party) =>
        Promise.resolve()
          .then(() => api.supplierToPay(party.id))
          .then((result) =>
            result ? ([party.id, result.toPayPaise] as const) : null,
          )
          .catch(() => null),
      ),
    ).then((rows) => {
      if (!active) return;
      const next: Record<string, string> = {};
      for (const row of rows) if (row) next[row[0]] = row[1];
      setToPay(next);
    });
    return () => {
      active = false;
    };
  }, [api, parties, version]);
  const reload = useCallback(async () => {
    setVersion((value) => value + 1);
  }, []);
  return { toPay, reload };
}
