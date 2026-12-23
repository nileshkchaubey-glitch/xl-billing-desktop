import { ROW_FOCUS } from '../../components/register/rowKeyboard';
import { displayDate } from '../../lib/money';

// Small parts that the Business tips reports share (#138).

export const RESULTS_CHANGED =
  'Saved bills changed or some rows are missing. Run the report again.';

/** Bill number that opens the bill, with its date. */
export function TipsBill({
  bill,
  row = false,
  disabled,
  onOpen,
}: {
  bill: { id: string; number: string; date?: string };
  /** The one bill of the row that ↑ and ↓ move to. */
  row?: boolean;
  disabled: boolean;
  onOpen?: (id: string) => void;
}) {
  return (
    <>
      {onOpen ? (
        <button
          type="button"
          className="invoice-link tips-bill"
          {...(row ? { [ROW_FOCUS]: '' } : {})}
          disabled={disabled}
          onClick={() => onOpen(bill.id)}
        >
          {bill.number}
        </button>
      ) : (
        bill.number
      )}
      {bill.date && ` ${displayDate(bill.date)}`}
    </>
  );
}

/** Up to which day bills of the old software were brought in. */
export function oldRecordsText(cutoff: string | null) {
  return cutoff
    ? `Old records were brought in up to ${displayDate(cutoff)}.`
    : 'No old records were brought in.';
}
