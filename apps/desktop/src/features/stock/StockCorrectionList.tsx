import type { StockCorrection } from '../../../../../packages/contracts';
import { displayDate } from '../../lib/money';
import { KIND_LABELS, signedMoney } from './stockCountModel';

function itemsText(correction: StockCorrection) {
  if (correction.lines.length === 1) return correction.lines[0].itemName;
  return `${correction.lines.length} items`;
}

/** Saved stock corrections, newest first (from `list_stock_corrections`). */
export function StockCorrectionList({
  rows,
  totalRows,
  error,
  loading,
  onMore,
}: {
  rows: StockCorrection[];
  totalRows: number;
  error: string | null;
  loading: boolean;
  onMore: () => void;
}) {
  return (
    <section
      className="card stock-corrections"
      aria-labelledby="stock-corrections-title"
    >
      <h2 id="stock-corrections-title">Stock corrections</h2>
      <p className="muted">
        Saved corrections cannot be edited. Fix a mistake with another
        correction.
      </p>
      {error && (
        <p className="opening-stock-error" role="alert">
          {error}
        </p>
      )}
      {rows.length > 0 ? (
        <div
          className="register-scroll stock-corrections-table"
          role="region"
          aria-label="Saved stock corrections"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Number / kind</th>
                <th scope="col">Date</th>
                <th scope="col">Reason</th>
                <th scope="col">Items</th>
                <th scope="col" className="numeric">
                  Value change
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row">
                    {row.number ? `${row.number} · ` : ''}
                    {KIND_LABELS[row.kind]}
                  </th>
                  <td>{displayDate(row.businessDate)}</td>
                  <td>{row.reason}</td>
                  <td>{itemsText(row)}</td>
                  <td className="numeric">
                    {signedMoney(BigInt(row.valueChangePaise))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        !error && (
          <p className="muted" role="status">
            {loading ? 'Loading corrections…' : 'No stock corrections yet.'}
          </p>
        )
      )}
      {rows.length < totalRows && (
        <button
          type="button"
          className="button"
          disabled={loading}
          onClick={onMore}
        >
          Show more ({totalRows - rows.length} older)
        </button>
      )}
    </section>
  );
}
