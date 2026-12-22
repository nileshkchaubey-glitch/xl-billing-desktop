import type { Item } from '../../../../../packages/contracts';
import {
  clientPreview,
  errorMessage,
  parseDisplayDate,
  parseRupees,
  type EditorLine,
} from '../../lib/money';
import type { InvoiceEditorValues } from './invoiceSnapshot';

/**
 * Where the mistakes are after a save was refused (#135). This never decides
 * whether a bill can be saved: the checks in the save itself do that first, and
 * Rust checks again. Keys are 'party', 'invoiceDate' …, 'qty-0' for a row,
 * or 'items' when there is no row to save.
 */
export type InvoiceProblems = Record<string, string>;

function mistake(check: () => unknown): string | null {
  try {
    check();
    return null;
  } catch (cause) {
    return errorMessage(cause);
  }
}

/** A row the user has not touched is not saved, so it has no mistakes. */
function isBlank(line: EditorLine) {
  return (
    !line.itemId && !line.packs && line.qty === '1' && line.rate === '0.00'
  );
}

/** The first mistake of one row, as [field, message]. */
function lineMistake(line: EditorLine, items: Item[]) {
  // The Item can be deleted after a draft was kept or the bill was saved.
  if (!items.some((item) => item.id === line.itemId))
    return ['item', 'Choose an Item for every line.'];
  if (!/^(?:[1-9]\d{0,8})?$/.test(line.packs))
    return ['packs', 'Packs must be a whole number, or empty'];
  const rate = mistake(() => parseRupees(line.rate));
  if (rate) return ['rate', `Rate: ${rate}`];
  const row = mistake(() => clientPreview([line], items, 'AMOUNT', '0', '0'));
  // Item, Packs and Rate are good, so only Qty is left.
  return row ? ['qty', row] : null;
}

export function findProblems(
  values: Omit<InvoiceEditorValues, 'key' | 'notes' | 'paymentMethod'>,
  items: Item[],
  /** Edit bill only. */
  reason?: string,
): InvoiceProblems {
  const { partyId, invoiceDate, dueDate, lines, discountKind } = values;
  const found: InvoiceProblems = {};
  if (reason !== undefined && !reason.trim())
    found.reason = 'Enter a reason for this change.';
  if (!partyId) found.party = 'Choose a Party.';
  const badDate = mistake(() => parseDisplayDate(invoiceDate));
  if (badDate) found.invoiceDate = badDate;
  if (dueDate) {
    const badDue = mistake(() => parseDisplayDate(dueDate));
    if (badDue) found.dueDate = badDue;
    else if (
      !badDate &&
      parseDisplayDate(dueDate) < parseDisplayDate(invoiceDate)
    )
      found.dueDate = 'Due date must be on or after the bill date.';
  }
  const used = lines.filter((line) => !isBlank(line));
  if (!used.length) found.items = 'Add at least one Item.';
  let goodLines = true;
  lines.forEach((line, row) => {
    const bad = isBlank(line) ? null : lineMistake(line, items);
    if (!bad) return;
    goodLines = false;
    found[`${bad[0]}-${row}`] = bad[1];
  });
  // Discount and Received are compared with the total, so the rows come first.
  if (goodLines) {
    const preview = (received: string) =>
      mistake(() =>
        clientPreview(used, items, discountKind, values.discount, received),
      );
    const badDiscount = preview('0');
    if (badDiscount) found.discount = badDiscount;
    else {
      const badReceived = preview(values.received);
      if (badReceived) found.received = badReceived;
    }
  }
  return found;
}

/** Changing a field takes its red text away; the other fields keep theirs. */
export function withoutProblems(
  problems: InvoiceProblems,
  match: (field: string) => boolean,
): InvoiceProblems {
  const left = Object.entries(problems).filter(([field]) => !match(field));
  return left.length === Object.keys(problems).length
    ? problems
    : Object.fromEntries(left);
}

/** The rows below a removed row move up, and their red text goes with them. */
export function withoutRow(
  problems: InvoiceProblems,
  removed: number,
): InvoiceProblems {
  return Object.fromEntries(
    Object.entries(problems).flatMap(([field, message]) => {
      const [name, row] = field.split('-');
      if (row === undefined || Number(row) < removed) return [[field, message]];
      return Number(row) === removed
        ? []
        : [[`${name}-${Number(row) - 1}`, message]];
    }),
  );
}

/** The totals cannot be worked out, and the reason is already at a field. */
export function explainsTotals(problems: InvoiceProblems) {
  return Object.keys(problems).some((field) =>
    /^(discount|received|(packs|qty|rate|item)-\d+)$/.test(field),
  );
}
