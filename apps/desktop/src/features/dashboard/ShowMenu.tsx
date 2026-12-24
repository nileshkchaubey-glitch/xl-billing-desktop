import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/FormControls';
import { Icon } from '../../components/Icon';
import {
  countText,
  defaultPresentation,
  optionalSections,
  type DashboardPresentation,
} from './dashboardView';

/** "Choose what shows": one On/Off switch for each part. A change shows at once. */
export function ShowMenu({
  show,
  onShow,
  onNormalOrder,
}: {
  show: DashboardPresentation;
  onShow: (show: DashboardPresentation) => void;
  /** Only when the parts are not in their normal order. */
  onNormalOrder?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const hidden = optionalSections.filter(({ key }) => !show[key]).length;
  useEffect(() => {
    if (!open) return;
    const keys = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      opener.current?.focus();
    };
    const away = (event: PointerEvent) => {
      if (event.target instanceof Node && !box.current?.contains(event.target))
        setOpen(false);
    };
    window.addEventListener('keydown', keys);
    window.addEventListener('pointerdown', away);
    return () => {
      window.removeEventListener('keydown', keys);
      window.removeEventListener('pointerdown', away);
    };
  }, [open]);
  return (
    <div className="home-show" ref={box}>
      <button
        ref={opener}
        type="button"
        className="form-button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="settings" />
        Choose what shows{' '}
        {hidden > 0 && <span className="home-hidden">{hidden} hidden</span>}
      </button>
      {open && (
        <div
          className="home-show-box"
          role="group"
          aria-label="Choose what shows"
        >
          <p>
            Turn a part of Home on or off. It changes at once. To move a part,
            drag the dots on top of it.
          </p>
          <ul>
            {optionalSections.map(({ key, label, text }, index) => (
              <li key={key}>
                <label className="home-switch">
                  <span>
                    <strong>{label}</strong>
                    <small>{text}</small>
                  </span>
                  <em aria-hidden="true">{show[key] ? 'On' : 'Off'}</em>
                  <input
                    type="checkbox"
                    role="switch"
                    aria-label={label}
                    aria-description={text}
                    autoFocus={index === 0}
                    checked={show[key]}
                    onChange={(event) =>
                      onShow({ ...show, [key]: event.target.checked })
                    }
                  />
                </label>
              </li>
            ))}
          </ul>
          <div className="home-show-foot">
            <Button
              disabled={!hidden}
              onClick={() =>
                onShow({ ...defaultPresentation, format: show.format })
              }
            >
              Show everything
            </Button>
            <Button disabled={!onNormalOrder} onClick={onNormalOrder}>
              Normal order
            </Button>
            <Button
              shortcut="Esc"
              onClick={() => {
                setOpen(false);
                opener.current?.focus();
              }}
            >
              Close
            </Button>
          </div>
          <span className="sr-only" role="status">
            {hidden ? `${countText(hidden, 'part')} hidden` : 'All parts show'}
          </span>
        </div>
      )}
    </div>
  );
}
