import { describe, expect, it } from 'vitest';
import {
  arrange,
  fullOrder,
  normalOrder,
  placesFor,
  type HomeOrder,
} from './homeParts';

const areas = (shown: HomeOrder) =>
  Object.fromEntries(
    [...arrange(shown).places].map(([key, { row, rows, column, columns }]) => [
      key,
      [row, rows, column, columns].join(' '),
    ]),
  );

describe('the saved order', () => {
  it('has every part once, whatever the file says', () => {
    expect(fullOrder([])).toEqual(normalOrder);
    expect(fullOrder(['recent', 'recent', 'gone', 'now'])).toEqual([
      'recent',
      'now',
      'sale',
      'plan',
      'insights',
      'stock',
    ]);
    // A part from a newer app stands after the part before it.
    expect(fullOrder(['stock', 'sale', 'now', 'recent', 'insights'])).toEqual([
      'stock',
      'sale',
      'plan',
      'now',
      'recent',
      'insights',
    ]);
  });
});

describe('where the parts stand in a wide window (row, rows, column, columns)', () => {
  it('has the sale on the left and the small parts beside it', () => {
    expect(areas(normalOrder)).toEqual({
      now: '1 1 1 10',
      sale: '2 3 1 6',
      plan: '2 1 7 4',
      insights: '3 1 7 4',
      stock: '4 1 7 4',
      recent: '5 1 1 10',
    });
    expect(arrange(normalOrder)).toMatchObject({ rows: 5, grow: 4 });
  });
  it('leaves no hole when parts are hidden or stand apart', () => {
    expect(areas(['now', 'sale'])).toEqual({
      now: '1 1 1 10',
      sale: '2 1 1 10',
    });
    expect(areas(['plan', 'insights', 'stock', 'now', 'sale'])).toEqual({
      plan: '1 1 1 5',
      insights: '1 1 6 5',
      stock: '2 1 1 10',
      now: '3 1 1 10',
      sale: '4 1 1 10',
    });
  });
});

describe('the places where a part can go', () => {
  it('has no two that look the same', () => {
    // Before or after a small part, the sale stands on the left all the same.
    const wide = placesFor(normalOrder, 'sale', normalOrder, true);
    expect(wide.list.map(({ order }) => order.indexOf('sale'))).toEqual([
      0, 1, 5,
    ]);
    expect(wide.now).toBe(1);
    expect(placesFor(normalOrder, 'sale', normalOrder, false)).toMatchObject({
      now: 1,
      list: { length: 6 },
    });
  });
  it('keeps a small part below the sale, so a small window looks right too', () => {
    const { list, now } = placesFor(normalOrder, 'stock', normalOrder, true);
    const top = list[now - 2].order;
    expect(top.join(' ')).toBe('now sale stock plan insights recent');
    expect(list[now - 2]).toMatchObject({ after: 'now' });
    // One step down and one up is the same order again.
    const down = placesFor(normalOrder, 'plan', normalOrder, true);
    const back = placesFor(
      down.list[down.now + 1].order,
      'plan',
      normalOrder,
      true,
    );
    expect(back.list[back.now - 1].order).toEqual(normalOrder);
  });
  it('keeps the place of a hidden part', () => {
    const shown = normalOrder.filter((key) => key !== 'insights');
    const { list, now } = placesFor(normalOrder, 'stock', shown, false);
    expect(list[now - 1]).toMatchObject({
      after: 'sale',
      order: ['now', 'sale', 'stock', 'plan', 'insights', 'recent'],
    });
  });
});
