import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './Icon';

interface MenuItem {
  label: string;
  checked?: boolean;
  onSelect: () => void;
  keepOpen?: boolean;
  primary?: boolean;
}

/** Small action/column menus. Dialogs continue to use the existing Radix Modal. */
export function ActionMenu({
  label,
  icon = 'more',
  text,
  items,
  footerItems = [],
  showChevron = false,
  onOpen,
}: {
  label: string;
  icon?: IconName;
  text?: string;
  items: MenuItem[];
  footerItems?: MenuItem[];
  showChevron?: boolean;
  onOpen?: () => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const initial = useRef(0);
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties>({});
  function close(restoreFocus: boolean) {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }
  function openMenu(index: number) {
    initial.current = index;
    if (!open) onOpen?.();
    setOpen(true);
  }
  function renderItem(item: MenuItem) {
    return (
      <button
        type="button"
        key={item.label}
        role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
        aria-checked={item.checked}
        tabIndex={-1}
        className={item.primary ? 'menu-primary' : undefined}
        onClick={() => {
          item.onSelect();
          if (item.checked === undefined && !item.keepOpen) close(true);
        }}
      >
        {item.checked !== undefined && (
          <span className="menu-check">
            {item.checked && <Icon name="check" />}
          </span>
        )}
        {item.label}
      </button>
    );
  }
  useLayoutEffect(() => {
    if (!open) return;
    function position() {
      if (!trigger.current || !menu.current) return;
      const anchor = trigger.current.getBoundingClientRect();
      const box = menu.current.getBoundingClientRect();
      setStyle({
        left: Math.max(
          8,
          Math.min(anchor.right - box.width, window.innerWidth - box.width - 8),
        ),
        top: Math.max(
          8,
          Math.min(anchor.bottom + 6, window.innerHeight - box.height - 8),
        ),
      });
    }
    position();
    const controls =
      menu.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]');
    controls?.[initial.current]?.focus({ preventScroll: true });
    function outside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !menu.current?.contains(event.target) &&
        !trigger.current?.contains(event.target)
      )
        setOpen(false);
    }
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open]);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={text ? 'button menu-trigger' : 'icon-button menu-trigger'}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          if (open) close(false);
          else openMenu(0);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            openMenu(
              event.key === 'ArrowUp'
                ? items.length + footerItems.length - 1
                : 0,
            );
          }
        }}
      >
        <Icon name={icon} />
        {text}
        {showChevron && <Icon name="chevron-down" />}
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            id={id}
            role="menu"
            aria-label={label}
            className={
              footerItems.length
                ? 'action-menu action-menu--form'
                : 'action-menu'
            }
            style={style}
            onKeyDown={(event) => {
              const controls = [
                ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
                  '[role^="menuitem"]',
                ),
              ];
              const index = controls.findIndex(
                (control) => control === document.activeElement,
              );
              if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
                event.preventDefault();
                const next =
                  event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? controls.length - 1
                      : (index +
                          (event.key === 'ArrowDown' ? 1 : -1) +
                          controls.length) %
                        controls.length;
                controls[next]?.focus();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                close(true);
              } else if (event.key === 'Tab') {
                event.preventDefault();
                const tabbable = [
                  ...document.querySelectorAll<HTMLElement>(
                    'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]',
                  ),
                ].filter(
                  (node) =>
                    node.tabIndex >= 0 &&
                    node.getClientRects().length &&
                    !menu.current?.contains(node),
                );
                const triggerIndex = tabbable.findIndex(
                  (node) => node === trigger.current,
                );
                close(false);
                (
                  tabbable[triggerIndex + (event.shiftKey ? -1 : 1)] ??
                  trigger.current
                )?.focus();
              } else if (
                event.key.length === 1 &&
                !event.ctrlKey &&
                !event.altKey &&
                event.key !== ' '
              ) {
                const match = [
                  ...controls.slice(index + 1),
                  ...controls.slice(0, index + 1),
                ].find((control) =>
                  control.textContent
                    ?.trim()
                    .toLowerCase()
                    .startsWith(event.key.toLowerCase()),
                );
                if (match) {
                  event.preventDefault();
                  match.focus();
                }
              }
            }}
          >
            {items.map(renderItem)}
            {footerItems.length > 0 && (
              <div className="action-menu-footer">
                {footerItems.map(renderItem)}
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
