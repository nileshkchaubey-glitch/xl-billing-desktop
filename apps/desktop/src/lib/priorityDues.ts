import type { Party, ReportRow } from '../../../../packages/contracts';
import { isLateBill } from './lateBill';

export interface PriorityDue {
  party: Party;
  overduePaise: bigint;
  highBalance: boolean;
}
export function priorityDues(
  parties: readonly Party[],
  receivables: ReadonlyArray<
    Pick<ReportRow, 'partyId' | 'kind' | 'date' | 'dueDate' | 'balancePaise'>
  >,
  asOf: string,
  highBalancePaise = 1000000n,
): PriorityDue[] {
  const overdue = new Map<string, bigint>();
  for (const row of receivables) {
    if (isLateBill(row, asOf))
      overdue.set(
        row.partyId,
        (overdue.get(row.partyId) ?? 0n) + BigInt(row.balancePaise),
      );
  }
  return [...new Map(parties.map((party) => [party.id, party])).values()]
    .filter((party) => BigInt(party.outstandingPaise) > 0n)
    .map((party) => ({
      party,
      overduePaise: overdue.get(party.id) ?? 0n,
      highBalance: BigInt(party.outstandingPaise) >= highBalancePaise,
    }))
    .filter((x) => x.overduePaise > 0n || x.highBalance)
    .sort((a, b) => {
      if (a.overduePaise !== b.overduePaise)
        return a.overduePaise > b.overduePaise ? -1 : 1;
      const balanceA = BigInt(a.party.outstandingPaise);
      const balanceB = BigInt(b.party.outstandingPaise);
      if (balanceA !== balanceB) return balanceA > balanceB ? -1 : 1;
      return a.party.id < b.party.id ? -1 : a.party.id > b.party.id ? 1 : 0;
    });
}
