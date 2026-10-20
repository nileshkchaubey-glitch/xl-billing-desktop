import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';

/** Keep choices outside a grid's clipping area, within the usable viewport. */
export function useAutocompletePopup(
  anchor: RefObject<HTMLDivElement | null>,
  open: boolean,
  content: string,
  minimumWidth = 230,
) {
  const popup = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    if (!open) return;
    function position() {
      const input = anchor.current?.querySelector('input');
      if (!input || !popup.current) return;
      const box = input.getBoundingClientRect();
      const footer = document
        .querySelector('.invoice-actions')
        ?.getBoundingClientRect();
      const grid = anchor.current?.closest('.line-table-wrap');
      // Reserve both fixed actions and the grid's Add row controls. The popup
      // may escape the scroll clip above, but must not cover actions below it.
      const bottom = Math.min(
        window.innerHeight - 8,
        footer?.top ?? Infinity,
        grid?.getBoundingClientRect().bottom ?? Infinity,
      );
      const above = Math.max(0, box.top - 12);
      const below = Math.max(0, bottom - box.bottom - 4);
      const desired = Math.min(250, popup.current.scrollHeight);
      const down = below >= desired || below >= above;
      const height = Math.min(250, down ? below : above);
      // Classic Windows scrollbars occupy layout width. innerWidth includes
      // that strip, which can clip portalled choices beneath the page scrollbar.
      const viewportWidth =
        document.documentElement.clientWidth || window.innerWidth;
      const width = Math.min(
        Math.max(box.width, minimumWidth),
        460,
        viewportWidth - 16,
      );
      setStyle({
        position: 'fixed',
        top: Math.max(
          8,
          Math.min(
            down
              ? box.bottom + 4
              : box.top - 4 - Math.min(height, popup.current.scrollHeight),
            bottom - Math.min(height, popup.current.scrollHeight),
          ),
        ),
        left: Math.max(8, Math.min(box.left, viewportWidth - width - 8)),
        width,
        maxHeight: height,
        visibility: 'visible',
      });
    }
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(position);
    if (anchor.current) observer?.observe(anchor.current);
    if (popup.current) observer?.observe(popup.current);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      observer?.disconnect();
    };
  }, [anchor, open, content, minimumWidth]);
  return { popup, style };
}
