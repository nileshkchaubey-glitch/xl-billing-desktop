import type { ReactNode } from 'react';

/** One cell of the total row; keys follow the register's visible columns. */
export interface TotalCell {
  key: string;
  content?: ReactNode;
  numeric?: boolean;
  /** Only on the screen, such as profit. */
  noPrint?: boolean;
}

/** The total row at the bottom of every register table. */
export function RegisterTotalRow({
  label,
  cells,
}: {
  label: string;
  /** Every visible column after the first, in order; empty cells keep alignment. */
  cells: TotalCell[];
}) {
  return (
    <tfoot>
      <tr className="register-total-row">
        <th scope="row">{label}</th>
        {cells.map((cell) => (
          <td
            key={cell.key}
            className={
              [cell.numeric && 'text-right', cell.noPrint && 'no-print']
                .filter(Boolean)
                .join(' ') || undefined
            }
          >
            {cell.content}
          </td>
        ))}
      </tr>
    </tfoot>
  );
}
