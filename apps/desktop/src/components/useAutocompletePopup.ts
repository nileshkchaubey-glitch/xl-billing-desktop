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
      const modal =
        popup.current.parentElement?.closest<HTMLElement>('[role="dialog"]');
      const modalBox = modal?.getBoundingClientRect();
      const topEdge = Math.max(8, (modalBox?.top ?? 0) + 8);
      const footer = document
        .querySelector('.invoice-actions')
        ?.getBoundingClientRect();
      const grid = anchor.current
        ?.closest('.line-table-wrap')
        ?.getBoundingClientRect();
      // In a small window the totals are a strip under the whole form. Beside
      // the form they take no room below.
      const totals = document
        .querySelector('.invoice-side')
        ?.getBoundingClientRect();
      const strip =
        !modal && totals && totals.left < box.right && totals.right > box.left
          ? totals.top
          : Infinity;
      // The popup may lie over the rows and the Add row line below, but never
      // over the totals strip or the Save bar.
      const bottom = Math.min(
        window.innerHeight - 8,
        footer?.top ?? Infinity,
        strip,
        modalBox ? modalBox.bottom - 8 : Infinity,
      );
      const above = Math.max(0, box.top - topEdge - 4);
      const below = Math.max(0, bottom - box.bottom - 4);
      const desired = Math.min(250, popup.current.scrollHeight);
      // Prefer a useful scrollable list below over covering preceding fields.
      const down = below >= Math.min(desired, 150) || below >= above;
      const height = Math.min(250, down ? below : above);
      // Classic Windows scrollbars occupy layout width. innerWidth includes
      // that strip, which can clip portalled choices beneath the page scrollbar.
      const viewportWidth =
        document.documentElement.clientWidth || window.innerWidth;
      const width = Math.min(
        Math.max(box.width, minimumWidth),
        460,
        viewportWidth - 16,
        modal
          ? (modal.clientWidth || modalBox?.width || viewportWidth) - 16
          : Infinity,
      );
      const top = Math.max(
        topEdge,
        Math.min(
          down
            ? box.bottom + 4
            : box.top - 4 - Math.min(height, popup.current.scrollHeight),
          bottom - Math.min(height, popup.current.scrollHeight),
        ),
      );
      const leftEdge = Math.max(8, (modalBox?.left ?? 0) + 8);
      // Inside the item table: the totals card is at its right.
      const rightEdge = Math.min(
        viewportWidth,
        modalBox?.right ?? Infinity,
        grid?.right ?? Infinity,
      );
      const left = Math.max(
        leftEdge,
        Math.min(box.left, rightEdge - width - 8),
      );
      setStyle({
        // A transformed, scrolling modal is its own containing block. Convert
        // viewport geometry to its padding box and keep choices in its trap.
        position: modal ? 'absolute' : 'fixed',
        top:
          modalBox && modal
            ? top - modalBox.top + modal.scrollTop - modal.clientTop
            : top,
        left:
          modalBox && modal
            ? left - modalBox.left + modal.scrollLeft - modal.clientLeft
            : left,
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
