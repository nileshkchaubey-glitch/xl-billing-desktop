import type {
  ItemPurchaseRates,
  Party,
  PurchaseBill,
  PaymentOutMethod,
  PurchaseInput,
  PurchaseLine,
  PurchaseRateKind,
} from '../../../../../packages/contracts';
import {
  displayDate,
  money,
  parseDisplayDate,
  parseRupees,
  rupees,
  todayInIndia,
} from '../../lib/money';
import { partyTypeOf } from '../../lib/partyType';

/**
 * New Purchase form text (#98). React keeps what the owner typed; Rust owns
 * every saved amount (preview_purchase and create_purchase).
 */
export interface PurchaseEditorLine {
  itemId: string;
  packs: string;
  qty: string;
  /** Owner answer 1b: per unit or per pack on each line. */
  rateKind: PurchaseRateKind;
  rate: string;
}

export interface PurchaseForm {
  key: string;
  supplierId: string;
  supplierBillNo: string;
  /** DD/MM/YYYY as typed. */
  billDate: string;
  dueDate: string;
  notes: string;
  lines: PurchaseEditorLine[];
  discountKind: 'AMOUNT' | 'PERCENT';
  discount: string;
  otherChargesLabel: string;
  otherCharges: string;
  /** Rupees ("0.40", "-0.25"); blank = auto to the nearest rupee. */
  roundOff: string;
  /** Paid now (#101): blank or 0 = nothing paid with this bill. */
  paidNow: string;
  paidNowMethod: PaymentOutMethod;
  paidNowReference: string;
}

/** Raw typed text kept in the purchase draft (never part of the saved bill). */
interface PurchaseEditorState {
  purchaseForm: 1;
  billDate: string;
  dueDate: string;
  lines: PurchaseEditorLine[];
  discount: string;
  otherCharges: string;
  roundOff: string;
  /** Added in #101; older drafts do not have them. */
  paidNow?: string;
  paidNowMethod?: PaymentOutMethod;
  paidNowReference?: string;
}

const PAID_NOW_METHODS: readonly PaymentOutMethod[] = [
  'CASH',
  'BANK',
  'UPI',
  'OTHER',
];

export function blankPurchaseLine(): PurchaseEditorLine {
  return { itemId: '', packs: '', qty: '1', rateKind: 'UNIT', rate: '0.00' };
}

/** Also true for an empty text. */
export const isZero = (text: string) => /^0*(?:\.0*)?$/.test(text);

/**
 * A row where nothing was typed, such as the extra row that Enter adds. It is
 * not saved. "per pack" alone is a choice, not something typed.
 */
export function isEmptyRow(line: PurchaseEditorLine): boolean {
  return (
    !line.itemId &&
    !line.packs.trim() &&
    /^1?$/.test(line.qty.trim()) &&
    isZero(line.rate.trim())
  );
}

export function blankPurchaseForm(
  key: string = crypto.randomUUID(),
): PurchaseForm {
  return {
    key,
    supplierId: '',
    supplierBillNo: '',
    billDate: displayDate(todayInIndia()),
    dueDate: '',
    notes: '',
    lines: [blankPurchaseLine()],
    discountKind: 'AMOUNT',
    discount: '0.00',
    otherChargesLabel: '',
    otherCharges: '0.00',
    roundOff: '',
    paidNow: '',
    paidNowMethod: 'CASH',
    paidNowReference: '',
  };
}

/** Purchases are for Supplier and Both parties only (#97). */
export function isSupplier(party: Pick<Party, 'partyType'>): boolean {
  return partyTypeOf(party) !== 'CUSTOMER';
}

function tryPaise(text: string): string {
  try {
    return parseRupees(text.trim() || '0');
  } catch {
    return '0';
  }
}

function tryDate(text: string): string {
  try {
    return parseDisplayDate(text);
  } catch {
    return '';
  }
}

/** "0.40" → "40", "-0.25" → "-25"; only −0.99 to 0.99 rupees. */
export function roundOffPaise(text: string): string {
  const match = /^([+-])?(?:0)?(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match || !/\d/.test(text))
    throw new Error('Round-off must be between -0.99 and 0.99');
  const paise = Number((match[2] ?? '').padEnd(2, '0'));
  return `${match[1] === '-' && paise ? '-' : ''}${paise}`;
}

/** Signed rupees for round-off: "+₹0.40", "-₹0.25", "₹0.00". */
export function signedMoney(paise: string): string {
  const value = BigInt(paise);
  return value > 0n ? `+${money(value)}` : money(value);
}

export interface BuiltPurchase {
  input: PurchaseInput;
  /** Editor row of each input line, in order (rows without an Item are skipped). */
  rows: number[];
}

/**
 * The bill as Rust receives it. Throws a short message for anything React
 * can check itself (dates, rupee text, round-off); Rust checks the rest.
 * Rows without an Item are left out, so the totals show while a row is being
 * filled; a save uses purchaseToSave.
 */
export function buildPurchase(form: PurchaseForm): BuiltPurchase {
  if (!form.supplierId) throw new Error('Select a Supplier');
  const billDate = parseDisplayDate(form.billDate);
  const dueDate = form.dueDate.trim() ? parseDisplayDate(form.dueDate) : null;
  const rows: number[] = [];
  const lines = form.lines.flatMap((line, row) => {
    if (!line.itemId) return [];
    rows.push(row);
    let ratePaise: string;
    try {
      ratePaise = parseRupees(line.rate.trim());
    } catch {
      throw new Error(
        `Row ${row + 1}: Rate must be a positive amount with up to 2 decimals`,
      );
    }
    return [
      {
        itemId: line.itemId,
        packs: line.packs.trim(),
        qty: line.qty.trim(),
        rateKind: line.rateKind,
        ratePaise,
      },
    ];
  });
  if (!lines.length) throw new Error('Add at least one Item');
  let discountValue: string;
  if (form.discountKind === 'AMOUNT') {
    try {
      discountValue = parseRupees(form.discount.trim() || '0');
    } catch {
      throw new Error(
        'Discount must be a positive amount with up to 2 decimals',
      );
    }
  } else {
    discountValue = form.discount.trim() || '0';
    if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(discountValue))
      throw new Error('Discount % must be a number with up to 2 decimals');
  }
  let otherChargesPaise: string;
  try {
    otherChargesPaise = parseRupees(form.otherCharges.trim() || '0');
  } catch {
    throw new Error(
      'Other charges must be a positive amount with up to 2 decimals',
    );
  }
  let paidNowPaise: string;
  try {
    paidNowPaise = parseRupees(form.paidNow.trim() || '0');
  } catch {
    throw new Error('Paid now must be a positive amount with up to 2 decimals');
  }
  return {
    rows,
    input: {
      idempotencyKey: form.key,
      supplierId: form.supplierId,
      supplierBillNo: form.supplierBillNo.trim(),
      billDate,
      dueDate,
      notes: form.notes,
      lines,
      discount: { kind: form.discountKind, value: discountValue },
      otherChargesLabel: form.otherChargesLabel.trim(),
      otherChargesPaise,
      roundOffPaise: form.roundOff.trim() ? roundOffPaise(form.roundOff) : null,
      // Sent only when something is paid, so a bill without it keeps the
      // same request as before #101.
      ...(BigInt(paidNowPaise) > 0n
        ? {
            paidNow: {
              amountPaise: paidNowPaise,
              method: form.paidNowMethod,
              reference: form.paidNowReference.trim(),
            },
          }
        : {}),
    },
  };
}

/** The bill to save: never leaves out a row where something was typed (#175). */
export function purchaseToSave(form: PurchaseForm): PurchaseInput {
  const row = form.lines.findIndex((line) => !line.itemId && !isEmptyRow(line));
  if (row >= 0)
    throw new Error(`Row ${row + 1}: Choose an Item for this line.`);
  return buildPurchase(form).input;
}

/** Same bill with any request key: used to reuse the key only on a retry. */
export function purchaseSignature(input: PurchaseInput): string {
  return JSON.stringify({ ...input, idempotencyKey: '' });
}

/** Draft copy: never throws, keeps the raw text for Resume. */
export function draftInput(form: PurchaseForm): PurchaseInput {
  const editorState: PurchaseEditorState = {
    purchaseForm: 1,
    billDate: form.billDate,
    dueDate: form.dueDate,
    lines: form.lines,
    discount: form.discount,
    otherCharges: form.otherCharges,
    roundOff: form.roundOff,
    paidNow: form.paidNow,
    paidNowMethod: form.paidNowMethod,
    paidNowReference: form.paidNowReference,
  };
  return {
    idempotencyKey: form.key,
    supplierId: form.supplierId,
    supplierBillNo: form.supplierBillNo,
    billDate: tryDate(form.billDate) || todayInIndia(),
    dueDate: tryDate(form.dueDate) || null,
    notes: form.notes,
    lines: form.lines
      .filter((line) => line.itemId)
      .map((line) => ({
        itemId: line.itemId,
        packs: line.packs,
        qty: line.qty,
        rateKind: line.rateKind,
        ratePaise: tryPaise(line.rate),
      })),
    discount: {
      kind: form.discountKind,
      value:
        form.discountKind === 'AMOUNT'
          ? tryPaise(form.discount)
          : form.discount.trim() || '0',
    },
    otherChargesLabel: form.otherChargesLabel,
    otherChargesPaise: tryPaise(form.otherCharges),
    roundOffPaise: null,
    editorState,
  };
}

function isEditorState(value: unknown): value is PurchaseEditorState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Partial<PurchaseEditorState>;
  return (
    state.purchaseForm === 1 &&
    typeof state.billDate === 'string' &&
    typeof state.dueDate === 'string' &&
    typeof state.discount === 'string' &&
    typeof state.otherCharges === 'string' &&
    typeof state.roundOff === 'string' &&
    Array.isArray(state.lines) &&
    state.lines.every(
      (line) =>
        line &&
        typeof line.itemId === 'string' &&
        typeof line.packs === 'string' &&
        typeof line.qty === 'string' &&
        typeof line.rate === 'string' &&
        (line.rateKind === 'UNIT' || line.rateKind === 'PACK'),
    )
  );
}

/** Form from a saved purchase draft (Resume). */
export function formFromDraft(input: PurchaseInput): PurchaseForm {
  const state = isEditorState(input.editorState) ? input.editorState : null;
  const lines: PurchaseEditorLine[] = state
    ? state.lines.map(({ itemId, packs, qty, rateKind, rate }) => ({
        itemId,
        packs,
        qty,
        rateKind,
        rate,
      }))
    : input.lines.map((line) => ({
        itemId: line.itemId,
        packs: line.packs,
        qty: line.qty,
        rateKind: line.rateKind,
        rate: rupees(line.ratePaise || '0'),
      }));
  const amountDiscount = input.discount.kind === 'AMOUNT';
  return {
    key: input.idempotencyKey,
    supplierId: input.supplierId,
    supplierBillNo: input.supplierBillNo ?? '',
    billDate: state?.billDate ?? displayDate(input.billDate || todayInIndia()),
    dueDate:
      state?.dueDate ?? (input.dueDate ? displayDate(input.dueDate) : ''),
    notes: input.notes ?? '',
    lines: lines.length ? lines : [blankPurchaseLine()],
    discountKind: amountDiscount ? 'AMOUNT' : 'PERCENT',
    discount:
      state?.discount ??
      (amountDiscount
        ? rupees(input.discount.value || '0')
        : input.discount.value),
    otherChargesLabel: input.otherChargesLabel ?? '',
    otherCharges: state?.otherCharges ?? rupees(input.otherChargesPaise || '0'),
    roundOff: state?.roundOff ?? '',
    paidNow: typeof state?.paidNow === 'string' ? state.paidNow : '',
    paidNowMethod: PAID_NOW_METHODS.includes(
      state?.paidNowMethod as PaymentOutMethod,
    )
      ? (state?.paidNowMethod as PaymentOutMethod)
      : 'CASH',
    paidNowReference:
      typeof state?.paidNowReference === 'string' ? state.paidNowReference : '',
  };
}

/** Rate per final unit of an entry line, for the "last buy" comparison only. */
export function currentUnitRate(
  line: PurchaseEditorLine,
  preview: PurchaseLine | undefined,
): bigint | null {
  if (line.rateKind === 'PACK')
    return preview && preview.itemId === line.itemId
      ? BigInt(preview.unitRatePaise)
      : null;
  try {
    return BigInt(parseRupees(line.rate.trim()));
  } catch {
    return null;
  }
}

export interface LastBuyHint {
  /** "Last buy ₹137.00 /unit · 12/12/2026" */
  last: string;
  /** "+5.1%" against the last buy rate per unit, when a rate is typed. */
  change: string | null;
  /** Rate jump over 25% (either way): warns, never blocks Save. */
  warning: string | null;
}

const MINUS = '−';

/** Advisory text under a line. Integer paise only; never changes the rate. */
export function lastBuyHint(
  rates: ItemPurchaseRates | undefined,
  current: bigint | null,
): LastBuyHint | null {
  // Goods given free have no rate (#242).
  const newest = rates?.history.find((row) => row.unitRatePaise !== '0');
  const lastText = newest?.unitRatePaise ?? rates?.lastRatePaise ?? null;
  if (!lastText || !/^\d+$/.test(lastText)) return null;
  const last = BigInt(lastText);
  const hint: LastBuyHint = {
    last: `Last buy ${money(last)} /unit${newest ? ` · ${displayDate(newest.billDate)}` : ''}`,
    change: null,
    warning: null,
  };
  if (last <= 0n || current === null || current <= 0n) return hint;
  const delta = current - last;
  const absolute = delta < 0n ? -delta : delta;
  // Tenths of a percent, rounded half up.
  const tenths = (absolute * 2000n + last) / (2n * last);
  const percent = `${tenths / 10n}.${tenths % 10n}%`;
  hint.change = delta === 0n ? '0.0%' : `${delta > 0n ? '+' : MINUS}${percent}`;
  if (absolute * 100n > last * 25n)
    hint.warning = `Rate ${delta > 0n ? 'jump' : 'drop'}: ${percent} ${delta > 0n ? 'higher' : 'lower'} than last buy — check before saving`;
  return hint;
}

/**
 * Edit form of a saved bill (#99). Round-off stays blank (automatic) when the
 * saved round-off is the automatic one: a whole-rupee total with round-off
 * between −0.49 and +0.50. Otherwise the saved round-off is shown as typed.
 */
export function formFromBill(
  bill: PurchaseBill,
  key: string = crypto.randomUUID(),
): PurchaseForm {
  const form = formFromDraft({
    idempotencyKey: key,
    supplierId: bill.supplierId,
    supplierBillNo: bill.supplierBillNo ?? '',
    billDate: bill.billDate,
    dueDate: bill.dueDate,
    notes: bill.notes,
    lines: bill.lines.map((line) => ({
      itemId: line.itemId,
      packs: line.packs,
      qty: line.qty,
      rateKind: line.rateKind,
      ratePaise: line.ratePaise,
    })),
    discount: bill.discount,
    otherChargesLabel: bill.otherChargesLabel,
    otherChargesPaise: bill.otherChargesPaise,
    roundOffPaise: bill.roundOffPaise,
  });
  const round = BigInt(bill.roundOffPaise);
  const automatic =
    BigInt(bill.totalPaise) % 100n === 0n && round >= -49n && round <= 50n;
  return { ...form, roundOff: automatic ? '' : roundOffText(round) };
}

/** -25 → "-0.25", 40 → "0.40" (round-off is always under one rupee). */
function roundOffText(paise: bigint): string {
  const absolute = paise < 0n ? -paise : paise;
  return `${paise < 0n ? '-' : ''}0.${absolute.toString().padStart(2, '0')}`;
}
