import { expect, it } from 'vitest';
import { wordZoom } from './wordSize';

/** Width of the app in px on a full screen window. */
function appWidth(
  dots: number,
  displayScale: number,
  textSize: number,
  size: 'SMALL' | 'NORMAL' | 'BIG' = 'NORMAL',
) {
  const zoom = wordZoom({ dots, displayScale, textSize }, size);
  return Math.round(dots / (displayScale * textSize * zoom));
}

it('leaves a normal screen as it is', () => {
  expect(wordZoom({ dots: 1920, displayScale: 1, textSize: 1 }, 'NORMAL')).toBe(
    1,
  );
  expect(appWidth(1366, 1, 1)).toBe(1366);
  expect(appWidth(1920, 1.25, 1)).toBe(1536);
});

it('gives the big Windows text size of the shop PC its room back', () => {
  // 1920x1080, 100%, text size 129%: it was 1488.
  expect(appWidth(1920, 1, 1.29)).toBe(1745);
  expect(appWidth(1366, 1, 1.29)).toBe(1280);
});

it('makes the words smaller only until the screen has room', () => {
  expect(appWidth(1920, 1.5, 1)).toBe(1280);
  expect(appWidth(1920, 1.75, 1)).toBe(1280);
  expect(appWidth(1366, 1.25, 1)).toBe(1280);
  // One px never gets less than one screen dot by itself.
  expect(appWidth(1024, 1, 1)).toBe(1024);
  expect(appWidth(1024, 1.25, 1.29)).toBe(1024);
});

it('has a Small and a Big size', () => {
  expect(appWidth(1920, 1, 1, 'SMALL')).toBe(2087);
  expect(appWidth(1920, 1.5, 1, 'SMALL')).toBe(1422);
  expect(appWidth(1920, 1, 1, 'BIG')).toBe(1670);
  expect(appWidth(1366, 1, 1, 'BIG')).toBe(1188);
  // Never narrower than the pages are made for.
  expect(appWidth(1100, 1, 1, 'BIG')).toBe(1024);
  expect(appWidth(1024, 1, 1, 'BIG')).toBe(1024);
});

it('changes nothing when the screen cannot be read', () => {
  expect(wordZoom({ dots: 0, displayScale: 1, textSize: 1 }, 'BIG')).toBe(1);
  expect(
    wordZoom({ dots: 1920, displayScale: Number.NaN, textSize: 1 }, 'SMALL'),
  ).toBe(1);
});
