import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  ItemPurchaseRates,
  PurchaseRateHistory,
} from '../../../../../packages/contracts';
import { useAutocompletePopup } from '../../components/useAutocompletePopup';
import { displayDate, money } from '../../lib/money';

/**
 * Rate cell of a purchase line. Alt+Down opens the Item's last 5 buy rates
 * (any supplier); Use copies one into this line only. Escape closes the list
 * first and returns to Rate.
 */
export function BuyRateInput({
  row,
  value,
  disabled,
  itemChosen,
  rates,
  error,
  problemId,
  onChange,
  onEnter,
  onOpen,
  onUse,
}: {
  row: number;
  value: string;
  disabled: boolean;
  itemChosen: boolean;
  rates: ItemPurchaseRates | undefined;
  error?: string;
  /** The id of the red text about this rate. */
  problemId?: string;
  onChange: (value: string) => void;
  onEnter: () => void;
  /** Loads the Item's rates when they are not loaded yet. */
  onOpen: () => void;
  onUse: (rate: PurchaseRateHistory) => void;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const visible = open && !disabled && itemChosen;
  const history = rates?.history.slice(0, 5);
  const { popup, style } = useAutocompletePopup(
    anchor,
    visible,
    `${history?.length}-${error}`,
    460,
  );
  useLayoutEffect(() => {
    if (visible && style.visibility === 'visible')
      popup.current?.focus({ preventScroll: true });
  }, [visible, popup, style.visibility]);

  function close(restoreFocus: boolean) {
    setOpen(false);
    if (restoreFocus) input.current?.focus({ preventScroll: true });
  }

  return (
    <div
      ref={anchor}
      className="buy-rate"
      data-escape-layer={visible ? '' : undefined}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (
          !(next instanceof Node) ||
          (!anchor.current?.contains(next) && !popup.current?.contains(next))
        )
          setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && visible) {
          event.preventDefault();
          event.stopPropagation();
          close(true);
        }
      }}
    >
      <input
        ref={input}
        aria-label={`Rate ${row + 1}`}
        aria-haspopup={itemChosen ? 'dialog' : undefined}
        aria-expanded={itemChosen ? visible : undefined}
        aria-controls={visible ? `${id}-rates` : undefined}
        aria-keyshortcuts={itemChosen ? 'Alt+ArrowDown' : undefined}
        aria-invalid={problemId ? true : undefined}
        aria-describedby={
          [problemId, itemChosen && `${id}-hint`].filter(Boolean).join(' ') ||
          undefined
        }
        inputMode="decimal"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.altKey && event.key === 'ArrowDown' && itemChosen) {
            event.preventDefault();
            onOpen();
            setOpen(true);
          } else if (
            event.key === 'Enter' &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.shiftKey
          ) {
            event.preventDefault();
            setOpen(false);
            onEnter();
          }
        }}
      />
      {itemChosen && (
        <span id={`${id}-hint`} className="sr-only">
          Alt+Down shows the last 5 buy rates of this Item. Escape closes them.
        </span>
      )}
      {visible &&
        createPortal(
          <div
            ref={popup}
            id={`${id}-rates`}
            style={style}
            className="rate-history-popup buy-rate-popup"
            data-escape-layer=""
            role="dialog"
            aria-modal="false"
            aria-labelledby={`${id}-title`}
            tabIndex={-1}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                close(true);
                return;
              }
              if (event.key !== 'Tab') return;
              const buttons = event.currentTarget.querySelectorAll('button');
              if (
                (event.shiftKey &&
                  (event.target === event.currentTarget ||
                    event.target === buttons[0])) ||
                (!event.shiftKey &&
                  (buttons.length === 0 ||
                    event.target === buttons[buttons.length - 1]))
              ) {
                event.preventDefault();
                close(true);
              }
            }}
          >
            <h3 id={`${id}-title`}>Last buy rates · row {row + 1}</h3>
            {error ? (
              <p role="alert">{error}</p>
            ) : !rates ? (
              <p role="status">Loading last buy rates…</p>
            ) : !history?.length ? (
              <p role="status">No saved purchase for this Item yet.</p>
            ) : (
              <div className="history-table-wrap">
                <table className="history-table">
                  <thead>
                    <tr>
                      <th>Date / Purchase</th>
                      <th>Supplier</th>
                      <th>Qty</th>
                      <th>Rate</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((rate, index) => {
                      const per = rate.rateKind === 'PACK' ? 'pack' : 'unit';
                      return (
                        <tr key={`${rate.purchaseId}-${index}`}>
                          <td>
                            {displayDate(rate.billDate)}
                            <small>{rate.purchaseNumber}</small>
                          </td>
                          <td>{rate.supplierName}</td>
                          <td>
                            {rate.finalQty} {rate.unit}
                          </td>
                          <td className="history-money">
                            {money(rate.ratePaise)} /{per}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="button"
                              aria-label={`Use ${money(rate.ratePaise)} per ${per} from ${rate.purchaseNumber}`}
                              onClick={() => {
                                onUse(rate);
                                close(true);
                              }}
                            >
                              Use
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
