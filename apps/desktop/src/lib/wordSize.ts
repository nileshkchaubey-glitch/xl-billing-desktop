import type { WordSize } from '../../../../packages/contracts';

export interface PcScreen {
  /** Display scale of Windows: 1 is 100%. */
  displayScale: number;
  /** Text size of Windows: 1 is 100%. The web view adds it to everything. */
  textSize: number;
  /** Real screen dots from left to right. */
  dots: number;
}

/** Below this width the lists and the bill form get tight. */
const ROOMY = 1280;
/** The smallest width that the pages are made for. */
const SMALLEST = 1024;

/**
 * How much the web view is zoomed so the app fits this screen (#207).
 *
 * Windows asks for display scale x text size. A big text size makes only the
 * words of other programs bigger, but here it makes every box bigger too, so
 * Normal follows it for 10% at most. A screen without room gets smaller words
 * until ROOMY fits, but by itself never less than one screen dot for one px.
 */
export function wordZoom(
  { displayScale, textSize, dots }: PcScreen,
  size: WordSize,
): number {
  const asked = displayScale * textSize;
  if (!(asked > 0) || !(dots > 0)) return 1;
  const comfortable = displayScale * Math.min(textSize, 1.1);
  const normal = Math.min(comfortable, Math.max(1, dots / ROOMY));
  const wanted = {
    SMALL: Math.max(normal * 0.9, Math.min(normal, 0.92)),
    NORMAL: normal,
    BIG: Math.max(normal, Math.min(normal * 1.15, dots / SMALLEST)),
  }[size];
  return Math.round((wanted / asked) * 1000) / 1000;
}
