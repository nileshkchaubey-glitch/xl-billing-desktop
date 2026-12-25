import { useEffect } from 'react';
import { Button } from '../../components/FormControls';
import { Icon } from '../../components/Icon';

/**
 * The eye: show or hide profit with a click or Alt+P (#104), the same on every
 * page. Hidden at the start and never saved: a page keeps `shown` in its own
 * state, so leaving the page hides it again. Ask Rust for a profit or a cost
 * only while `shown` is true.
 */
export function ProfitEye({
  shown,
  onChange,
}: {
  shown: boolean;
  onChange: (shown: boolean) => void;
}) {
  useEffect(() => {
    function profitKey(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        !event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== 'p'
      )
        return;
      event.preventDefault();
      if (
        document.querySelector(
          '[role=dialog]:not([aria-modal="false"]), [role=alertdialog]',
        )
      )
        return;
      onChange(!shown);
    }
    window.addEventListener('keydown', profitKey);
    return () => window.removeEventListener('keydown', profitKey);
  }, [shown, onChange]);
  return (
    <Button
      className="no-print"
      shortcut="Alt+P"
      onClick={() => onChange(!shown)}
    >
      <Icon name={shown ? 'eye-off' : 'eye'} />
      {shown ? 'Hide profit' : 'Show profit'}
    </Button>
  );
}
