import type { Party } from '../../../../../packages/contracts';

export interface PriorityDue {
  party: Party;
  overduePaise: bigint;
  highBalance: boolean;
}
export function priorityDues(
  parties: readonly Party[],
  receivables: ReadonlyArray<{
    partyId: string;
    dueDate: string | null;
    balancePaise: string;
  }>,
  asOf: string,
  highBalancePaise = 1000000n,
): PriorityDue[] {
  const overdue = new Map<string, bigint>();
  for (const row of receivables) {
    if (row.dueDate && row.dueDate < asOf && BigInt(row.balancePaise) > 0n)
      overdue.set(
        row.partyId,
        (overdue.get(row.partyId) ?? 0n) + BigInt(row.balancePaise),
      );
  }
  return parties
    .filter((party) => BigInt(party.outstandingPaise) > 0n)
    .map((party) => ({
      party,
      overduePaise: overdue.get(party.id) ?? 0n,
      highBalance: BigInt(party.outstandingPaise) >= highBalancePaise,
    }))
    .filter((x) => x.overduePaise > 0n || x.highBalance)
    .sort((a, b) =>
      a.overduePaise === b.overduePaise
        ? BigInt(a.party.outstandingPaise) > BigInt(b.party.outstandingPaise)
          ? -1
          : 1
        : a.overduePaise > b.overduePaise
          ? -1
          : 1,
    );
}
