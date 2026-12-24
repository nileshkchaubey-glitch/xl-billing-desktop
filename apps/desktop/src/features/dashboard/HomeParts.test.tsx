import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HomeParts } from './HomeParts';
import { homeParts, normalOrder, partLabel, type HomePart } from './homeOrder';

const moved = vi.fn();
const opened = vi.fn();
const animate = vi.fn();
let wide = false;
let calm = false;

/** jsdom draws nothing: every part is 100 high with 12 between, one below the other. */
beforeEach(() => {
  wide = false;
  calm = false;
  vi.stubGlobal('scrollBy', vi.fn());
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion') ? calm : wide,
  }));
  Object.defineProperties(HTMLElement.prototype, {
    offsetTop: {
      configurable: true,
      get(this: HTMLElement) {
        return [...(this.parentElement?.children ?? [])].indexOf(this) * 112;
      },
    },
    offsetHeight: { configurable: true, get: () => 100 },
    setPointerCapture: { configurable: true, value: vi.fn() },
    animate: { configurable: true, value: animate },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  for (const name of [
    'offsetTop',
    'offsetHeight',
    'setPointerCapture',
    'animate',
  ])
    Reflect.deleteProperty(HTMLElement.prototype, name);
});

function setup(hidden: HomePart[] = []) {
  function Subject() {
    const [order, setOrder] = useState(normalOrder);
    return (
      <HomeParts
        order={order}
        onOrder={(next) => {
          moved(next);
          setOrder(next);
        }}
        parts={
          Object.fromEntries(
            homeParts.map(({ key, label }) => [
              key,
              !hidden.includes(key) && (
                <button type="button" onClick={() => opened(key)}>
                  {label}
                </button>
              ),
            ]),
          ) as Record<HomePart, React.ReactNode>
        }
      />
    );
  }
  const view = render(<Subject />);
  return { user: userEvent.setup(), ...view };
}
const handle = (key: HomePart) =>
  screen.getByRole('button', { name: `Move ${partLabel(key)}` });
const onScreen = () =>
  [...document.querySelectorAll<HTMLElement>('[data-part]')].map(
    (part) => part.dataset.part,
  );
const line = () => document.querySelector<HTMLElement>('.home-drop');
/** Six parts: the lines are at -6, 106, 218, 330, 442, 554 and 666. */
function drag(key: HomePart, from: number, to: number) {
  fireEvent.pointerDown(handle(key), {
    button: 0,
    pointerId: 1,
    clientY: from,
  });
  fireEvent.pointerMove(handle(key), { pointerId: 1, clientY: to });
}

it('drags a part to the line and glides the others', () => {
  setup();
  drag('plan', 224, 100);
  expect(line()).toHaveStyle({ top: '106px', width: '100%' });
  const part = document.querySelector<HTMLElement>('[data-part="plan"]');
  expect(part).toHaveStyle({ transform: 'translateY(-124px)' });
  // Nothing changed places yet: only a drop does that.
  expect(onScreen()).toEqual(normalOrder);
  fireEvent.pointerUp(handle('plan'), { pointerId: 1, clientY: 100 });
  expect(moved).toHaveBeenCalledExactlyOnceWith([
    'now',
    'plan',
    'sale',
    'insights',
    'stock',
    'recent',
  ]);
  expect(onScreen()).toEqual(moved.mock.calls[0][0]);
  expect(part?.style.transform).toBe('');
  expect(line()).toBeNull();
  // The dragged part from where it was dropped, and the sale that made room.
  expect(animate).toHaveBeenCalledTimes(2);
  expect(screen.getByText('Planner: place 2 of 6')).toBeInTheDocument();
});

it('leaves everything as it was after Esc, a lost pointer or a small move', () => {
  setup();
  const key = vi.fn();
  window.addEventListener('keydown', key);
  drag('stock', 448, 0);
  expect(line()).not.toBeNull();
  fireEvent.keyDown(handle('stock'), { key: 'Escape' });
  // Esc ends the drag only: Home stays open.
  expect(key).not.toHaveBeenCalled();
  window.removeEventListener('keydown', key);
  fireEvent.pointerUp(handle('stock'), { pointerId: 1 });
  drag('stock', 448, 0);
  fireEvent.pointerCancel(handle('stock'), { pointerId: 1 });
  drag('stock', 448, 470);
  expect(line()).toBeNull();
  fireEvent.pointerUp(handle('stock'), { pointerId: 1 });
  expect(moved).not.toHaveBeenCalled();
  expect(onScreen()).toEqual(normalOrder);
});

it('moves a part with the keys, keeps the focus and says the new place', async () => {
  const { user } = setup();
  handle('recent').focus();
  await user.keyboard('{ArrowUp}');
  expect(onScreen().slice(-2)).toEqual(['recent', 'stock']);
  expect(handle('recent')).toHaveFocus();
  expect(screen.getByText('Last bills: place 5 of 6')).toBeInTheDocument();
  await user.keyboard('{Home}');
  expect(onScreen()[0]).toBe('recent');
  await user.keyboard('{ArrowUp}');
  expect(moved).toHaveBeenCalledTimes(2);
  await user.keyboard('{End}');
  expect(onScreen()).toEqual(normalOrder);
});

it('steps over places that look the same in a wide window', async () => {
  wide = true;
  const { user } = setup();
  handle('sale').focus();
  await user.keyboard('{ArrowDown}');
  expect(onScreen()).toEqual([
    'now',
    'plan',
    'insights',
    'stock',
    'recent',
    'sale',
  ]);
});

it('puts a part between two that stand side by side', () => {
  wide = true;
  setup(['sale']);
  // Planner and Ask for payment stand side by side: both at 112.
  const part = document.querySelector('[data-part="insights"]')!;
  Object.defineProperty(part, 'offsetTop', { value: 112 });
  drag('stock', 336, 104);
  expect(line()).toHaveStyle({ top: '106px', left: '0%', width: '50%' });
  document.querySelector('.home-parts')!.getBoundingClientRect = () =>
    new DOMRect(0, 0, 1000, 700);
  fireEvent.pointerMove(handle('stock'), {
    pointerId: 1,
    clientX: 800,
    clientY: 104,
  });
  expect(line()).toHaveStyle({ top: '106px', left: '50%', width: '50%' });
  fireEvent.pointerUp(handle('stock'), { pointerId: 1 });
  expect(onScreen()).toEqual(['now', 'plan', 'stock', 'insights', 'recent']);
});

it('stops scrolling at the last part', () => {
  const frame = vi.fn(() => 1);
  vi.stubGlobal('requestAnimationFrame', frame);
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  setup();
  let bottom = 2000;
  document.querySelector('.home-parts')!.getBoundingClientRect = () =>
    new DOMRect(0, 0, 1000, bottom);
  drag('now', 5, window.innerHeight - 10);
  expect(window.scrollBy).toHaveBeenCalledExactlyOnceWith(0, 12);
  bottom = window.innerHeight - 20;
  fireEvent.pointerMove(handle('now'), {
    pointerId: 1,
    clientY: window.innerHeight - 9,
  });
  expect(window.scrollBy).toHaveBeenCalledOnce();
});

it('does not animate when Windows has animations off', async () => {
  calm = true;
  const { user } = setup();
  handle('plan').focus();
  await user.keyboard('{ArrowDown}');
  expect(moved).toHaveBeenCalledOnce();
  expect(animate).not.toHaveBeenCalled();
});

it('opens a card with a click, and only the handle moves it', async () => {
  const { user } = setup(['insights']);
  const card = screen.getByRole('button', { name: 'Stock' });
  fireEvent.pointerDown(card, { button: 0, pointerId: 1, clientY: 300 });
  fireEvent.pointerMove(card, { pointerId: 1, clientY: 0 });
  fireEvent.pointerUp(card, { pointerId: 1, clientY: 0 });
  await user.click(card);
  expect(opened).toHaveBeenCalledExactlyOnceWith('stock');
  await user.click(handle('stock'));
  expect(moved).not.toHaveBeenCalled();
  // A hidden part has no handle, and the order still has its place.
  expect(screen.queryByRole('button', { name: /^Move Ask/ })).toBeNull();
  drag('stock', 336, 0);
  fireEvent.pointerUp(handle('stock'), { pointerId: 1 });
  expect(moved).toHaveBeenCalledExactlyOnceWith([
    'stock',
    'now',
    'sale',
    'plan',
    'insights',
    'recent',
  ]);
});
