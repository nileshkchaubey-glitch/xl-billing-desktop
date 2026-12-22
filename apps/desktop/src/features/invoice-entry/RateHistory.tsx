import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ItemRateHistory } from '../../../../../packages/contracts';
import { useAutocompletePopup } from '../../components/useAutocompletePopup';
import { displayDate, money } from '../../lib/money';

export function RateHistory({
  row,
  rates,
  error,
  disabled,
  historyEnabled,
  value,
  onChange,
  onNextItem,
  onLoad,
  onUse,
  label = `Rate ${row + 1}`,
  required,
  loading = false,
  onRetry,
  problemId,
}: {
  row: number;
  rates: ItemRateHistory[] | undefined;
  error?: string;
  disabled: boolean;
  historyEnabled: boolean;
  value: string;
  onChange: (value: string) => void;
  onNextItem: () => void;
  onLoad: () => void;
  onUse: (rate: string) => void;
  label?: string;
  required?: boolean;
  loading?: boolean;
  onRetry?: () => void;
  /** The id of the red text about this rate. */
  problemId?: string;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const restoringFocus = useRef(false);
  const enterPopup = useRef(false);
  const id = useId();
  const visible =
    open &&
    !disabled &&
    historyEnabled &&
    (loading ||
      !!error ||
      !!rates?.length ||
      (!!onRetry && rates !== undefined));
  const { popup, style } = useAutocompletePopup(
    anchor,
    visible,
    `${rates?.length}-${error}`,
    440,
  );

  function close(restoreFocus = false) {
    enterPopup.current = false;
    setOpen(false);
    if (restoreFocus) {
      restoringFocus.current = true;
      input.current?.focus({ preventScroll: true });
      restoringFocus.current = false;
    }
  }

  useLayoutEffect(() => {
    if (visible && style.visibility === 'visible' && enterPopup.current) {
      enterPopup.current = false;
      popup.current?.focus({ preventScroll: true });
    }
  }, [visible, popup, style.visibility]);

  return (
    <div
      ref={anchor}
      data-escape-layer={visible ? '' : undefined}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (
          !(next instanceof Node) ||
          (!anchor.current?.contains(next) && !popup.current?.contains(next))
        )
          close();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          // Only a shown popup consumes Escape; otherwise it reaches the
          // editor, where it works like Cancel / Back (#75).
          if (visible) {
            event.preventDefault();
            event.stopPropagation();
          }
          close(popup.current?.contains(event.target as Node));
        }
      }}
    >
      <input
        ref={input}
        aria-label={label}
        required={required}
        aria-haspopup={historyEnabled ? 'dialog' : undefined}
        aria-controls={visible ? `${id}-prices` : undefined}
        aria-keyshortcuts={historyEnabled ? 'Alt+ArrowDown' : undefined}
        aria-invalid={problemId ? true : undefined}
        aria-describedby={
          [problemId, historyEnabled && `${id}-hint`]
            .filter(Boolean)
            .join(' ') || undefined
        }
        inputMode="decimal"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => {
          if (restoringFocus.current || !historyEnabled) return;
          setOpen(true);
          onLoad();
        }}
        onKeyDown={(event) => {
          if (event.altKey && event.key === 'ArrowDown' && historyEnabled) {
            event.preventDefault();
            enterPopup.current = true;
            setOpen(true);
            if (visible && style.visibility === 'visible') {
              enterPopup.current = false;
              popup.current?.focus({ preventScroll: true });
            } else onLoad();
          } else if (event.key === 'Enter') {
            event.preventDefault();
            close();
            onNextItem();
          }
        }}
      />
      {historyEnabled && (
        <span id={`${id}-hint`} className="sr-only">
          Recent Party and Item prices appear on focus. Alt+Down enters prices;
          Escape closes. Tab continues invoice entry.
        </span>
      )}
      {visible &&
        createPortal(
          <div
            ref={popup}
            id={`${id}-prices`}
            style={style}
            className="rate-history-popup"
            data-escape-layer=""
            role="dialog"
            aria-modal="false"
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-description`}
            tabIndex={-1}
            onPointerDown={(event) => {
              // Reading/clicking a saved date or price must not blur Rate and
              // dismiss the choices before the operator reaches Use.
              if (
                event.target instanceof Element &&
                event.target !== event.currentTarget &&
                !event.target.closest('button')
              )
                event.preventDefault();
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Tab') return;
              const buttons = event.currentTarget.querySelectorAll('button');
              // Exit the portalled choices back into the row's normal Tab order.
              if (
                event.shiftKey &&
                (event.target === event.currentTarget ||
                  event.target === buttons[0])
              ) {
                event.preventDefault();
                close(true);
              } else if (
                !event.shiftKey &&
                (buttons.length === 0 ||
                  event.target === buttons[buttons.length - 1])
              ) {
                close(true);
              }
            }}
          >
            <h3 id={`${id}-title`}>Recent prices · row {row + 1}</h3>
            <p id={`${id}-description`} className="sr-only">
              Latest five saved prices for this Party and Item only. Use changes
              this row only.
            </p>
            {loading ? (
              <p role="status">Loading recent prices…</p>
            ) : error ? (
              <>
                <p role="alert">{error}</p>
                {onRetry && (
                  <button type="button" className="button" onClick={onRetry}>
                    Retry prices
                  </button>
                )}
              </>
            ) : !rates?.length ? (
              <p role="status">No saved prices for this Party and Item.</p>
            ) : (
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
                    {rates?.slice(0, 5).map((rate) => (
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
                        <td className="history-money">
                          {money(rate.ratePaise)}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="button"
                            aria-label={`Use ${money(rate.ratePaise)} from ${rate.invoiceNumber}, line ${rate.position + 1}`}
                            onClick={() => {
                              onUse(rate.ratePaise);
                              close(true);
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
            )}
          </div>,
          anchor.current?.closest('[role="dialog"]') ?? document.body,
        )}
    </div>
  );
}
