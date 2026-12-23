import { useEffect, type RefObject } from 'react';

/**
 * The Save bar and the totals strip above it get higher with a long message.
 * Their real heights go to CSS (`--save-bar`, `--totals-side`), so the bar
 * never covers the strip and the last row can always be scrolled above both.
 */
export function useEntryBars(workspace: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = workspace.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const bars = [
      ['--save-bar', root.querySelector<HTMLElement>('.invoice-actions')],
      ['--totals-side', root.querySelector<HTMLElement>('.invoice-side')],
    ] as const;
    const observer = new ResizeObserver(() => {
      for (const [name, bar] of bars)
        if (bar) root.style.setProperty(name, `${bar.offsetHeight}px`);
    });
    for (const [, bar] of bars) if (bar) observer.observe(bar);
    return () => observer.disconnect();
  }, [workspace]);
}
