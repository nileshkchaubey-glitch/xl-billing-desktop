import type { StockCorrection } from '../../../../../packages/contracts';
import { Button } from '../../components/FormControls';
import { ListTable } from '../../components/register/ListTable';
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
      className="stock-corrections"
      aria-labelledby="stock-corrections-title"
    >
      <h2 id="stock-corrections-title">Stock corrections</h2>
      <p>
        Saved corrections cannot be edited. Fix a mistake with another
        correction.
      </p>
      {error && (
        <p className="stock-problem" role="alert">
          {error}
        </p>
      )}
      {rows.length > 0 ? (
        <div
          className="stock-sheet"
          role="region"
          aria-label="Saved stock corrections"
          tabIndex={0}
        >
          <ListTable name="Stock corrections">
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
          </ListTable>
        </div>
      ) : (
        !error && (
          <p role="status">
            {loading ? 'Loading corrections…' : 'No stock corrections yet.'}
          </p>
        )
      )}
      {rows.length < totalRows && (
        <Button disabled={loading} onClick={onMore}>
          Show more ({totalRows - rows.length} older)
        </Button>
      )}
    </section>
  );
}
