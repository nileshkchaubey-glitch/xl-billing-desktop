/**
 * The parts of Home from top to bottom, and where each one stands (#239).
 * In a wide window the sale stands on the left with the small parts beside it.
 * The other two are as wide as the page.
 */
export const homeParts = [
  { key: 'now', label: 'Numbers of now', size: 'full' },
  { key: 'sale', label: 'Sale of the period', size: 'left' },
  { key: 'plan', label: 'Planner', size: 'small' },
  { key: 'insights', label: 'Ask for payment', size: 'small' },
  { key: 'stock', label: 'Stock', size: 'small' },
  { key: 'recent', label: 'Last bills', size: 'full' },
] as const;
export type HomePart = (typeof homeParts)[number]['key'];
export type HomeOrder = readonly HomePart[];

export const normalOrder: HomeOrder = homeParts.map(({ key }) => key);
export const sameOrder = (a: HomeOrder, b: HomeOrder) => a.join() === b.join();
const partOf = (key: HomePart) => homeParts.find((part) => part.key === key)!;
export const partLabel = (key: HomePart) => partOf(key).label;

/** A saved order with every part once. A part it does not know gets its normal place. */
export function fullOrder(saved: readonly string[]): HomeOrder {
  const order = normalOrder.filter((key) => saved.includes(key));
  order.sort((a, b) => saved.indexOf(a) - saved.indexOf(b));
  normalOrder.forEach((key, at) => {
    if (order.includes(key)) return;
    order.splice(at ? order.indexOf(normalOrder[at - 1]) + 1 : 0, 0, key);
  });
  return order;
}

interface Place {
  row: number;
  rows: number;
  column: number;
  columns: number;
}
/** The page has 10 columns in a wide window. */
export function arrange(shown: HomeOrder) {
  const places = new Map<HomePart, Place>();
  let row = 1;
  /** The last row beside the sale takes the empty room below it. */
  let grow = 0;
  let group: HomePart[] = [];
  const put = (key: HomePart, column = 1, columns = 10, rows = 1) =>
    places.set(key, { row, rows, column, columns });
  function endGroup() {
    const small = group.filter((key) => key !== 'sale');
    const sale = small.length < group.length;
    if (sale) put('sale', 1, small.length ? 6 : 10, small.length || 1);
    if (sale && !small.length) row++;
    small.forEach((key, at) => {
      if (sale) {
        put(key, 7, 4);
        grow = row++;
      } else if (at % 2) {
        put(key, 6, 5);
        row++;
      } else if (at === small.length - 1) {
        put(key);
        row++;
      } else put(key, 1, 5);
    });
    group = [];
  }
  for (const key of shown) {
    if (partOf(key).size !== 'full') {
      group.push(key);
      continue;
    }
    endGroup();
    put(key);
    row++;
  }
  endGroup();
  return { places, rows: row - 1, grow };
}

/** Two orders with the same picture look the same on the screen. */
function picture(order: HomeOrder, shown: HomeOrder, wide: boolean) {
  const seen = order.filter((key) => shown.includes(key));
  if (!wide) return seen.join();
  const { places } = arrange(seen);
  return shown
    .map((key) => Object.values(places.get(key) ?? {}).join())
    .join('|');
}

/** Every place where a part can go, from top to bottom. `after` is the part above it. */
export function placesFor(
  order: HomeOrder,
  moved: HomePart,
  shown: HomeOrder,
  wide: boolean,
) {
  const others = order.filter((key) => key !== moved);
  const found: { order: HomeOrder; after: HomePart | null; look: string }[] =
    [];
  let after: HomePart | null = null;
  for (let at = 0; at <= others.length; at++) {
    if (at && shown.includes(others[at - 1])) after = others[at - 1];
    const next = [...others.slice(0, at), moved, ...others.slice(at)];
    const look = picture(next, shown, wide);
    if (!found.some((one) => one.look === look))
      found.push({ order: next, after, look });
  }
  const now = picture(order, shown, wide);
  return { list: found, now: found.findIndex((one) => one.look === now) };
}
