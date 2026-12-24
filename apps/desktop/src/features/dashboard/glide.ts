/** True when nothing may move: Windows has animations off, or no browser. */
export const calm = () =>
  typeof document.body.animate !== 'function' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Lets a part glide from where it was. The browser does it; no library, no wait. */
export function glide(
  part: HTMLElement,
  from: { x: number; y: number; fade?: boolean },
) {
  if (Math.abs(from.x) <= 1 && Math.abs(from.y) <= 1) return;
  part.animate(
    [
      {
        transform: `translate(${from.x}px, ${from.y}px)`,
        opacity: from.fade ? 0 : 1,
      },
      { transform: 'none', opacity: 1 },
    ],
    { duration: 200, easing: 'ease-out' },
  );
}
