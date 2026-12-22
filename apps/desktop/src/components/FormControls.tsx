import type { ComponentProps } from 'react';
import { useFieldControl } from './ui';

const join = (...names: (string | false | undefined)[]) =>
  names.filter(Boolean).join(' ');

/** Text input. `money` aligns the figures to the right. */
export function Input({
  money = false,
  className,
  ...props
}: ComponentProps<'input'> & { money?: boolean }) {
  return (
    <input
      autoComplete="off"
      inputMode={money ? 'decimal' : undefined}
      {...useFieldControl()}
      {...props}
      className={join('form-input', money && 'form-input--money', className)}
    />
  );
}

/** For a reason or a note of more than one line. */
export function TextArea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      {...useFieldControl()}
      {...props}
      className={join('form-input', className)}
    />
  );
}

/** Only for short fixed lists such as Method. Party and Item use Autocomplete. */
export function Select({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select
      {...useFieldControl()}
      {...props}
      className={join('form-select', className)}
    />
  );
}

/**
 * `main` is the one main button of a screen, in the screen's work colour
 * (set `--screen-work` in the screen's CSS file). `danger` is only for delete,
 * cancel, reverse and discard. `busyText` ("Saving…") also locks the button.
 */
export function Button({
  kind = 'plain',
  shortcut,
  busyText,
  disabled,
  className,
  children,
  ...props
}: ComponentProps<'button'> & {
  kind?: 'main' | 'plain' | 'danger';
  /** Key shown on the button, such as F8, Esc or Alt+A. */
  shortcut?: string;
  busyText?: string;
}) {
  return (
    <button
      type="button"
      aria-keyshortcuts={shortcut
        ?.replace('Esc', 'Escape')
        .replace('Ctrl', 'Control')}
      {...props}
      disabled={disabled || Boolean(busyText)}
      className={join('form-button', `form-button--${kind}`, className)}
    >
      {busyText || children}
      {shortcut && !busyText && <kbd aria-hidden="true">{shortcut}</kbd>}
    </button>
  );
}
