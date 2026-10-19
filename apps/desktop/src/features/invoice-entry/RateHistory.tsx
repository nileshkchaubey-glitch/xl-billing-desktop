import { useRef, useState } from 'react';
import type { ItemRateHistory } from '../../../../../packages/contracts';
import { Modal } from '../../components/ui';
import { displayDate, money } from '../../lib/money';

export function RateHistory({
  row,
  rates,
  error,
  disabled,
  onLoad,
  onUse,
}: {
  row: number;
  rates: ItemRateHistory[] | undefined;
  error?: string;
  disabled: boolean;
  onLoad: () => void;
  onUse: (rate: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={trigger}
        className="text-button rate-history-trigger"
        tabIndex={-1}
        title="Rate history (Alt+Down from Rate)"
        aria-label={`Rate history row ${row + 1}`}
        disabled={disabled}
        onClick={() => {
          onLoad();
          setOpen(true);
        }}
      >
        History{rates ? ` (${rates.length})` : ''}
        <span className="sr-only"> · Alt+Down from Rate opens history</span>
      </button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={`Party Item rate history · row ${row + 1}`}
        description="Latest five active selling-rate occurrences for this Party and Item only. Repeated rates are retained. Use changes this row only; other Parties are never mixed."
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.closest('td')?.querySelector('input')?.focus();
        }}
      >
        {error ? (
          <p role="alert">{error}</p>
        ) : rates === undefined ? (
          <p role="status">Loading rates…</p>
        ) : rates.length ? (
          <div className="history-table-wrap">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Date / Invoice</th>
                  <th>Qty</th>
                  <th>Rate</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {rates.map((rate) => (
                  <tr key={`${rate.invoiceId}-${rate.position}`}>
                    <td>
                      {displayDate(rate.invoiceDate)}
                      <small>
                        {rate.invoiceNumber}
                        {rate.imported ? ' · Imported' : ''}
                      </small>
                    </td>
                    <td>
                      {rate.quantity} {rate.unit}
                    </td>
                    <td className="history-money">{money(rate.ratePaise)}</td>
                    <td>
                      <button
                        className="button"
                        aria-label={`Use ${money(rate.ratePaise)} from ${rate.invoiceNumber}, line ${rate.position + 1}`}
                        onClick={() => {
                          onUse(rate.ratePaise);
                          setOpen(false);
                        }}
                      >
                        Use
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>
            No history for this Party and Item. The Item master rate is the
            fallback; your current rate is unchanged.
          </p>
        )}
      </Modal>
    </>
  );
}
