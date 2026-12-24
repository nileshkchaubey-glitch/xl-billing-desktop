import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { Icon } from '../../components/Icon';
import { calm, glide } from './glide';
import {
  arrange,
  partLabel,
  placesFor,
  type HomeOrder,
  type HomePart,
} from './homeParts';

/** The same width as in screen-home.css. */
const isWide = () => window.matchMedia?.('(min-width: 1280px)').matches ?? true;
/** Half of the space between two parts. */
const HALF_GAP = 6;
/** So near the edge of the window the page scrolls while dragging. */
const EDGE = 56;

interface Drag {
  key: HomePart;
  part: HTMLElement;
  pointerId: number;
  /** From the top of all parts to the pointer, at the start. */
  start: number;
  /** False until the pointer moves: a click on the handle moves nothing. */
  moved: boolean;
  clientX: number;
  clientY: number;
  frame: number;
}

/**
 * The parts of Home in the order of the user (#239). Only the handle on top of
 * a part moves it: drag it, or use the arrow keys. While dragging, only the
 * dragged part moves and a line shows its new place, so Home does not read or
 * draw anything again.
 */
export function HomeParts({
  order,
  onOrder,
  parts,
}: {
  order: HomeOrder;
  onOrder?: (order: HomeOrder) => void;
  /** Null: this part does not show now, but keeps its place. */
  parts: Record<HomePart, ReactNode>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [dragged, setDragged] = useState<HomePart | null>(null);
  const [line, setLine] = useState<{
    top: number;
    left: string;
    width: string;
  } | null>(null);
  const [said, setSaid] = useState('');
  /** Where the parts were on the screen before a move. */
  const from = useRef<Map<string, { x: number; y: number }> | null>(null);
  const focus = useRef<HomePart | null>(null);
  const shown = order.filter((key) => parts[key]);
  const { places, rows, grow } = arrange(shown);

  const elements = () => [
    ...(box.current?.querySelectorAll<HTMLElement>(':scope > [data-part]') ??
      []),
  ];
  const remember = (extra?: { part: HTMLElement; y: number }) => {
    from.current = new Map(
      elements().map((part) => [
        part.dataset.part ?? '',
        {
          x: part.offsetLeft,
          y: part.offsetTop + (part === extra?.part ? extra.y : 0),
        },
      ]),
    );
  };
  useLayoutEffect(() => {
    const before = from.current;
    from.current = null;
    if (before && !calm())
      for (const part of elements()) {
        const old = before.get(part.dataset.part ?? '');
        if (old)
          glide(part, {
            x: old.x - part.offsetLeft,
            y: old.y - part.offsetTop,
          });
      }
    // React can move the pressed handle in the page; then it loses the focus.
    if (focus.current)
      box.current
        ?.querySelector<HTMLElement>(
          `[data-part="${focus.current}"] > .home-grip`,
        )
        ?.focus();
    focus.current = null;
  });
  // The page can close in the middle of a drag.
  useLayoutEffect(
    () => () => cancelAnimationFrame(drag.current?.frame ?? 0),
    [],
  );

  function move(next: HomeOrder, key: HomePart) {
    focus.current = key;
    const seen = next.filter((one) => parts[one]);
    setSaid(
      `${partLabel(key)}: place ${seen.indexOf(key) + 1} of ${seen.length}`,
    );
    onOrder?.(next);
  }
  function keys(event: KeyboardEvent, key: HomePart) {
    if (event.key === 'Escape' && drag.current) {
      event.preventDefault();
      event.stopPropagation();
      end(false);
      return;
    }
    if (
      drag.current ||
      !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)
    )
      return;
    event.preventDefault();
    const { list, now } = placesFor(order, key, shown, isWide());
    const next =
      event.key === 'ArrowUp'
        ? now - 1
        : event.key === 'ArrowDown'
          ? now + 1
          : event.key === 'Home'
            ? 0
            : list.length - 1;
    if (next === now || !list[next]) return;
    remember();
    move(list[next].order, key);
  }

  function start(event: PointerEvent<HTMLElement>, key: HomePart) {
    const part = event.currentTarget.parentElement;
    if (event.button !== 0 || drag.current || !box.current || !part) return;
    // No text gets selected while dragging.
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      key,
      part,
      pointerId: event.pointerId,
      start: event.clientY - box.current.getBoundingClientRect().top,
      moved: false,
      clientX: event.clientX,
      clientY: event.clientY,
      frame: 0,
    };
    setDragged(key);
  }
  /**
   * The nearest place to the pointer, or null for the one it has now. Measured
   * each time, because a part can still load while the user drags.
   */
  function target({ key, moved, clientX, clientY }: Drag) {
    if (!moved || !box.current) return null;
    const page = box.current.getBoundingClientRect();
    const wide = isWide();
    const { list, now } = placesFor(order, key, shown, wide);
    const at = new Map(elements().map((one) => [one.dataset.part, one]));
    const places = list.map(({ order: next, after, before }) => {
      const above = at.get(after ?? '');
      const below = at.get(before ?? '');
      // Between two parts that stand side by side, the line is on top.
      const beside = wide && above && below?.offsetTop === above.offsetTop;
      const top =
        above && !beside
          ? above.offsetTop + above.offsetHeight + HALF_GAP
          : (below?.offsetTop ?? 0) - HALF_GAP;
      const place = arrange(next.filter((one) => parts[one])).places.get(key);
      const { column, columns } =
        wide && place ? place : { column: 1, columns: 10 };
      return {
        order: next,
        down: Math.abs(top - (clientY - page.top)),
        aside: Math.abs(
          ((column - 1 + columns / 2) / 10) * page.width -
            (clientX - page.left),
        ),
        line: {
          top,
          left: `${(column - 1) * 10}%`,
          width: `${columns * 10}%`,
        },
      };
    });
    const near = places.reduce((best, one) =>
      one.down < best.down || (one.down === best.down && one.aside < best.aside)
        ? one
        : best,
    );
    return near === places[now] ? null : near;
  }
  /** The dragged part follows the pointer, also while the page scrolls. */
  function follow() {
    const now = drag.current;
    if (!now || !box.current) return;
    now.frame = 0;
    const page = box.current.getBoundingClientRect();
    now.part.style.transform = `translateY(${now.clientY - page.top - now.start}px)`;
    const line = target(now)?.line ?? null;
    setLine((old) =>
      old?.top === line?.top && old?.left === line?.left ? old : line,
    );
    const speed =
      now.clientY < EDGE
        ? -12
        : // The dragged part makes the page longer: stop at the last part.
          now.clientY > window.innerHeight - EDGE &&
            page.bottom > window.innerHeight - HALF_GAP
          ? 12
          : 0;
    const before = window.scrollY;
    if (speed) window.scrollBy(0, speed);
    if (speed && window.scrollY !== before)
      now.frame = requestAnimationFrame(follow);
  }
  function end(drop: boolean) {
    const now = drag.current;
    if (!now || !box.current) return;
    drag.current = null;
    cancelAnimationFrame(now.frame);
    const to = drop && target(now);
    const y = now.clientY - box.current.getBoundingClientRect().top;
    now.part.style.transform = '';
    remember({ part: now.part, y: y - now.start });
    setDragged(null);
    setLine(null);
    if (to) move(to.order, now.key);
  }

  return (
    <div
      ref={box}
      className="home-parts"
      style={
        {
          '--home-rows': Array.from({ length: rows }, (_, at) =>
            at + 1 === grow ? 'minmax(auto, 1fr)' : 'auto',
          ).join(' '),
        } as CSSProperties
      }
    >
      {shown.map((key) => {
        const place = places.get(key)!;
        return (
          <div
            key={key}
            data-part={key}
            className={
              dragged === key ? 'home-part home-part--dragged' : 'home-part'
            }
            style={
              {
                '--home-place': `${place.row} / ${place.column} / span ${place.rows} / span ${place.columns}`,
              } as CSSProperties
            }
          >
            {onOrder && shown.length > 1 && (
              <button
                type="button"
                className="home-grip no-print"
                aria-label={`Move ${partLabel(key)}`}
                aria-description="Press Up or Down to move it, or drag it"
                title="Drag up or down to move. Keys: ↑ ↓"
                onKeyDown={(event) => keys(event, key)}
                onPointerDown={(event) => start(event, key)}
                onPointerMove={(event) => {
                  const now = drag.current;
                  if (now?.pointerId !== event.pointerId) return;
                  now.moved ||= Math.abs(event.clientY - now.clientY) > 3;
                  if (!now.moved) return;
                  now.clientX = event.clientX;
                  now.clientY = event.clientY;
                  if (!now.frame) follow();
                }}
                onPointerUp={(event) => {
                  if (drag.current?.pointerId === event.pointerId) end(true);
                }}
                onPointerCancel={() => end(false)}
                onLostPointerCapture={() => end(false)}
              >
                <Icon name="grip" />
              </button>
            )}
            {parts[key]}
          </div>
        );
      })}
      {line && <i className="home-drop" style={line} aria-hidden="true" />}
      <span className="sr-only" aria-live="polite">
        {said}
      </span>
    </div>
  );
}
