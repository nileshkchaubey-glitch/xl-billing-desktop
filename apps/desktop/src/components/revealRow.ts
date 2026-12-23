/**
 * Keeps the row in use above the Save bar and the totals strip (WCAG 2.2,
 * 2.4.11), with its popup. New Sale and New Purchase use it.
 */
export function revealRow(grid: HTMLElement, target: Element) {
  const row = target.closest('tr');
  if (!row || !grid.contains(row)) return;
  const rowBox = row.getBoundingClientRect();
  if (!rowBox.height) return;
  const gridBox = grid.getBoundingClientRect();
  const targetBox = target.getBoundingClientRect();
  // Details may scroll horizontally. Keyboard focus must reveal the new Item
  // without giving the browser permission to recenter the entire page.
  if (targetBox.left < gridBox.left)
    grid.scrollLeft += targetBox.left - gridBox.left - 4;
  else if (targetBox.right > gridBox.right)
    grid.scrollLeft += targetBox.right - gridBox.right + 4;
  const top = 8 + (grid.querySelector('thead')?.clientHeight ?? 0);
  // On a small screen the totals are a strip above the Save bar.
  const bottom =
    Math.min(
      window.innerHeight,
      ...['.invoice-actions', '.invoice-side']
        .map((name) => document.querySelector(name)?.getBoundingClientRect())
        .filter((bar) => bar && bar.width >= grid.clientWidth)
        .map((bar) => bar!.top),
    ) - (row.querySelector('.line-stock') ? 48 : 8);
  // Move only as far as needed in the page. The table has no vertical scroller.
  if (rowBox.top < top) window.scrollBy(0, rowBox.top - top);
  else if (rowBox.bottom > bottom)
    window.scrollBy(0, Math.min(rowBox.top - top, rowBox.bottom - bottom));
}
