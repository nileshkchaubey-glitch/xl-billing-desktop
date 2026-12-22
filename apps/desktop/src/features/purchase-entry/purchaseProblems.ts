import type { Item } from '../../../../../packages/contracts';
import type { FieldProblems } from '../../lib/fieldProblems';
import { errorMessage, parseDisplayDate, parseRupees } from '../../lib/money';
import {
  roundOffPaise,
  type PurchaseEditorLine,
  type PurchaseForm,
} from './purchaseModel';

/**
 * Where the mistakes are after a purchase was refused (#136). This never
 * decides whether a purchase can be saved: that is the save itself and Rust.
 */
export type PurchaseProblems = FieldProblems;

function mistake(check: () => unknown): string | null {
  try {
    check();
    return null;
  } catch (cause) {
    return errorMessage(cause);
  }
}

const isZero = (text: string) => /^0*(?:\.0*)?$/.test(text);

/** The first mistake of one row with an Item, as [field, message]. */
function lineMistake(line: PurchaseEditorLine, items: Item[]) {
  const packs = line.packs.trim();
  const qty = line.qty.trim();
  // The Item can be deleted after a draft was kept or the bill was saved.
  const item = items.find((candidate) => candidate.id === line.itemId);
  if (!item) return ['item', 'Choose an Item for this line.'];
  if (packs && (!/^\d+$/.test(packs) || isZero(packs)))
    return ['packs', 'Packs must be a whole number, or empty'];
  if (!packs && line.rateKind === 'PACK')
    return ['packs', 'Enter Packs, or change the rate to per unit.'];
  if (!/^\d+(?:\.\d+)?$/.test(qty))
    return ['qty', 'Qty must be a number, such as 5 or 2.5'];
  // As in Rust: 2.50 is 2.5, and never more than 3 decimals.
  const decimals = qty.split('.')[1] ?? '';
  if (
    decimals.length > 3 ||
    decimals.replace(/0+$/, '').length > item.qtyPrecision
  )
    return ['qty', `Qty allows ${item.qtyPrecision} decimal places`];
  if (isZero(qty)) return ['qty', 'Qty must be more than 0'];
  const rate = mistake(() => parseRupees(line.rate.trim()));
  return rate ? ['rate', `Rate: ${rate}`] : null;
}

/** A refusal starts with the name of its field, in Rust and in the save. */
const NAMED_FIELDS: [RegExp, string][] = [
  [/^Bill date /, 'billDate'],
  [/^Due date /, 'dueDate'],
  [/^Discount /, 'discount'],
  [/^Other charges label /, 'otherChargesLabel'],
  [/^Other charges /, 'otherCharges'],
  [/^Round-off /, 'roundOff'],
  [/^Paid now /, 'paidNow'],
];

export function findPurchaseProblems(
  form: PurchaseForm,
  items: Item[],
  /** Why the save was refused. */
  refusal: string,
  /** Edit Purchase only. */
  reason?: string,
): PurchaseProblems {
  const found: PurchaseProblems = {};
  const add = (field: string, message: string | null) => {
    if (message) found[field] = message;
  };
  if (reason !== undefined && !reason.trim())
    found.reason = 'Enter a reason for this change.';
  if (!form.supplierId) found.supplier = 'Choose a Supplier.';
  add(
    'billDate',
    mistake(() => parseDisplayDate(form.billDate)),
  );
  if (form.dueDate.trim())
    add(
      'dueDate',
      mistake(() => parseDisplayDate(form.dueDate)),
    );
  // Rows without an Item are not saved, so they have no mistakes.
  if (!form.lines.some((line) => line.itemId))
    found.items = 'Add at least one Item.';
  form.lines.forEach((line, row) => {
    const bad = line.itemId ? lineMistake(line, items) : null;
    if (bad) found[`${bad[0]}-${row}`] = bad[1];
  });
  const amount = (field: string, text: string) =>
    add(
      field,
      mistake(() => parseRupees(text.trim() || '0')),
    );
  if (form.discountKind === 'AMOUNT') amount('discount', form.discount);
  else if (!/^\d{0,3}(?:\.\d{1,2})?$/.test(form.discount.trim()))
    found.discount = 'Discount % must be a number with up to 2 decimals';
  amount('otherCharges', form.otherCharges);
  if (form.roundOff.trim())
    add(
      'roundOff',
      mistake(() => roundOffPaise(form.roundOff)),
    );
  amount('paidNow', form.paidNow);
  // A repeated bill no., or a discount above the subtotal, is only known from
  // the words of the refusal.
  if (/^Supplier bill no\. .* is already saved /.test(refusal))
    // The refusal names the other purchase and is long: it is in the Save bar.
    found.supplierBillNo = 'This bill no. is already saved.';
  else if (!Object.keys(found).length) {
    const named = NAMED_FIELDS.find(([words]) => words.test(refusal));
    if (named) found[named[1]] = refusal;
  }
  return found;
}

/** The totals cannot be worked out, and the reason is already at a field. */
export function explainsTotals(problems: PurchaseProblems) {
  return Object.keys(problems).some(
    (field) => !/^(reason|supplierBillNo)$/.test(field),
  );
}
