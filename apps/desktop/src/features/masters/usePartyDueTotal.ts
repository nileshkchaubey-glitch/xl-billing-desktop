import { useEffect, useState } from 'react';
import type { BillingApi, Party } from '../../../../../packages/contracts';
import { errorMessage } from '../../lib/money';

const TYPING_MS = 150;

/**
 * Due total of the shown Parties, added up in Rust (party_due_total). It is
 * null while a new list is being added up, so an old total never stands under
 * other rows.
 */
export function usePartyDueTotal(
  load: BillingApi['partyDueTotal'] | undefined,
  shown: Party[],
): { duePaise: string | null; error: string | null } {
  const [result, setResult] = useState<{
    shown: Party[];
    duePaise: string | null;
    error: string | null;
  } | null>(null);
  useEffect(() => {
    if (!load || !shown.length) return;
    let active = true;
    const timer = setTimeout(() => {
      load(shown.map((party) => party.id))
        .then(({ duePaise }) => {
          if (active) setResult({ shown, duePaise, error: null });
        })
        .catch((cause) => {
          if (active)
            setResult({ shown, duePaise: null, error: errorMessage(cause) });
        });
    }, TYPING_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [load, shown]);
  return result?.shown === shown ? result : { duePaise: null, error: null };
}
