import type { ReportRow } from '../../../../packages/contracts';

/**
 * The day a bill has to be paid by. A bill without a Due date is a cash sale,
 * so it is its Bill date (FIN-17). Rust ages the Ageing report the same way.
 */
export const payBy = (dueDate: string | null | undefined, billDate: string) =>
  dueDate || billDate;

/** Not paid, and the day to pay it by is over. Only a bill can be late. */
export const isLateBill = (
  row: Pick<ReportRow, 'kind' | 'date' | 'dueDate' | 'balancePaise'>,
  today: string,
) =>
  row.kind === 'INVOICE' &&
  BigInt(row.balancePaise) > 0n &&
  payBy(row.dueDate, row.date) < today;
