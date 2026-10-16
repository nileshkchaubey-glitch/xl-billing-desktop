import { z } from 'zod';
import type { InvoiceInput, Item } from '../../../../packages/contracts';

const MAX = 9223372036854775807n;
export type EditorLine = {
  itemId: string;
  packs: string;
  qty: string;
  rate: string;
};
const moneyText = z
  .string()
  .regex(
    /^\d{1,17}(?:\.\d{1,2})?$/,
    'Use a positive amount with up to 2 decimals',
  );
export function parseRupees(value: string): string {
  moneyText.parse(value);
  const [whole, fraction = ''] = value.split('.');
  const result = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (result > MAX) throw new Error('Amount exceeds the supported limit');
  return result.toString();
}
export function rupees(paise: string | bigint): string {
  const value = BigInt(paise);
  const absolute = value < 0n ? -value : value;
  return `${value < 0n ? '-' : ''}${absolute / 100n}.${(absolute % 100n).toString().padStart(2, '0')}`;
}
export function money(paise: string | bigint): string {
  const [whole, fraction] = rupees(paise).split('.');
  const negative = whole.startsWith('-');
  const absolute = negative ? whole.slice(1) : whole;
  return `${negative ? '-' : ''}₹${BigInt(absolute).toLocaleString('en-IN')}.${fraction}`;
}
export function todayInIndia(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
export function displayDate(iso: string): string {
  return iso.split('-').reverse().join('/');
}
export function parseDisplayDate(value: string): string {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(value))
    throw new Error('Enter dates in DD/MM/YYYY format');
  const [day, month, year] = value.split('/');
  const iso = `${year}-${month}-${day}`;
  if (!z.iso.date().safeParse(iso).success)
    throw new Error('Enter a valid calendar date in DD/MM/YYYY format');
  return iso;
}
export function errorMessage(error: unknown): string {
  if (error instanceof z.ZodError)
    return error.issues[0]?.message ?? 'Please check the entered values';
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
  )
    return error.message;
  return 'The operation could not be completed. Your invoice has not been cleared. Please retry.';
}
export function blankLine(): EditorLine {
  return { itemId: '', packs: '', qty: '1', rate: '0.00' };
}
export function fromDraft(input: InvoiceInput): EditorLine[] {
  const restored =
    input.editorState?.lines.map(({ itemId, packs, qty, rate }) => ({
      itemId,
      packs,
      qty,
      rate,
    })) ??
    input.lines.map(({ itemId, packs, qty, ratePaise }) => ({
      itemId,
      packs,
      qty,
      rate: rupees(ratePaise),
    }));
  return restored.length ? restored : [blankLine()];
}
export function clientPreview(
  lines: EditorLine[],
  items: Item[],
  kind: 'AMOUNT' | 'PERCENT',
  discount: string,
  received: string,
) {
  const calculated = lines.map((line) => {
    if (!line.itemId) return { finalQty: '', amount: 0n };
    const item = items.find((candidate) => candidate.id === line.itemId);
    if (!item) throw new Error('Select an active item');
    if (!/^\d{1,12}(?:\.\d{1,6})?$/.test(line.qty))
      throw new Error(
        'Qty must be a positive decimal without exponent notation',
      );
    const [whole, fraction = ''] = line.qty.split('.');
    if (fraction.length > item.qtyPrecision)
      throw new Error(
        `${item.name}: Qty allows ${item.qtyPrecision} decimal places`,
      );
    if (line.packs !== '' && !/^[1-9]\d{0,8}$/.test(line.packs))
      throw new Error('Packs must be blank or a positive whole number');
    const scale = 10n ** BigInt(fraction.length);
    const qty =
      (BigInt(whole) * scale + BigInt(fraction || '0')) *
      BigInt(line.packs || '1');
    if (qty <= 0n || qty > 999999999999n * scale)
      throw new Error('Qty is outside the supported range');
    const raw = qty * BigInt(parseRupees(line.rate));
    const amount = (raw + scale / 2n) / scale;
    if (amount > MAX)
      throw new Error('Line amount exceeds the supported limit');
    const finalQty = fraction.length
      ? `${qty / scale}.${(qty % scale).toString().padStart(fraction.length, '0')}`.replace(
          /\.?0+$/,
          '',
        )
      : qty.toString();
    return { finalQty, amount };
  });
  const subtotal = calculated.reduce((sum, line) => sum + line.amount, 0n);
  if (subtotal > MAX) throw new Error('Invoice exceeds the supported limit');
  let discountPaise: bigint;
  if (kind === 'AMOUNT') discountPaise = BigInt(parseRupees(discount));
  else {
    if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(discount))
      throw new Error('Discount percent allows up to 2 decimal places');
    const basisPoints = BigInt(parseRupees(discount));
    if (basisPoints > 10000n)
      throw new Error('Discount percent must be between 0 and 100');
    discountPaise = (subtotal * basisPoints + 5000n) / 10000n;
  }
  if (discountPaise > subtotal)
    throw new Error('Discount cannot exceed the subtotal');
  const total = subtotal - discountPaise;
  const paid = BigInt(parseRupees(received));
  if (paid > total) throw new Error('Received cannot exceed the invoice total');
  return {
    lines: calculated,
    subtotal,
    discount: discountPaise,
    total,
    received: paid,
    balance: total - paid,
  };
}
export const invoiceSchema = z
  .object({
    idempotencyKey: z.string().min(1),
    partyId: z.string().min(1, 'Select a Party'),
    invoiceDate: z.iso.date(),
    dueDate: z.iso.date().nullable(),
    notes: z
      .string()
      .max(2000)
      .refine(
        (value) => new TextEncoder().encode(value).length <= 4000,
        'Notes are too long. Shorten the text before saving.',
      ),
    lines: z
      .array(
        z.object({
          itemId: z.string().min(1, 'Select an Item'),
          packs: z
            .string()
            .regex(
              /^(?:[1-9]\d{0,8})?$/,
              'Packs must be blank or a positive whole number',
            ),
          qty: z.string().regex(/^\d{1,12}(?:\.\d{1,6})?$/, 'Check Qty'),
          ratePaise: z.string().regex(/^\d+$/),
        }),
      )
      .min(1, 'Add at least one Item')
      .max(200),
    discount: z.object({
      kind: z.enum(['AMOUNT', 'PERCENT']),
      value: z.string(),
    }),
    receivedPaise: z.string().regex(/^\d+$/),
    paymentMethod: z.enum(['Cash', 'Bank', 'UPI', 'Other']),
  })
  .refine((value) => !value.dueDate || value.dueDate >= value.invoiceDate, {
    message: 'Due date must be on or after the bill date',
    path: ['dueDate'],
  });
