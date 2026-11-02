import type { InvoiceInput } from '../../../../../packages/contracts';
import {
  clientPreview,
  parseDisplayDate,
  parseRupees,
  todayInIndia,
  type EditorLine,
} from '../../lib/money';

// The client preview is provisional; Rust validates and calculates issued invoices.
export type InvoicePreview = ReturnType<typeof clientPreview>;

export interface InvoiceEditorValues {
  key: string;
  partyId: string;
  invoiceDate: string;
  dueDate: string;
  notes: string;
  lines: EditorLine[];
  discountKind: 'AMOUNT' | 'PERCENT';
  discount: string;
  received: string;
  paymentMethod: InvoiceInput['paymentMethod'];
}

export function invoiceSnapshot(
  {
    key,
    partyId,
    invoiceDate,
    dueDate,
    notes,
    lines,
    discountKind,
    discount,
    received,
    paymentMethod,
  }: InvoiceEditorValues,
  includeEmpty = false,
): InvoiceInput {
  // Drafts must preserve partially typed/invalid text. Safe placeholders
  // keep the legacy envelope readable; restored editors use editorState.
  // Final invoices always parse strictly and omit the raw draft metadata.
  const parsed = (
    value: string,
    parse: (text: string) => string,
    fallback: string,
  ) => {
    try {
      return parse(value);
    } catch (cause) {
      if (!includeEmpty) throw cause;
      return fallback;
    }
  };
  return {
    idempotencyKey: key,
    partyId,
    invoiceDate: parsed(invoiceDate, parseDisplayDate, todayInIndia()),
    dueDate: dueDate ? parsed(dueDate, parseDisplayDate, '') || null : null,
    notes,
    lines: lines
      .filter(
        (line) =>
          includeEmpty ||
          line.itemId ||
          line.packs ||
          line.qty !== '1' ||
          line.rate !== '0.00',
      )
      .map((line) => ({
        itemId: line.itemId,
        packs: line.packs,
        qty: line.qty,
        ratePaise: parsed(line.rate, parseRupees, '0'),
      })),
    discount: {
      kind: discountKind,
      value:
        discountKind === 'AMOUNT'
          ? parsed(discount, parseRupees, '0')
          : discount,
    },
    receivedPaise: parsed(received, parseRupees, '0'),
    paymentMethod,
    ...(includeEmpty
      ? {
          editorState: {
            invoiceDate,
            dueDate,
            lines,
            discount,
            received,
          },
        }
      : {}),
  };
}
