import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// Vitest stubs CSS imports, so read the real files.
const folder = 'apps/desktop/src/design-system';
const read = (file: string) =>
  readFileSync(`${folder}/${file}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tokensCss = read('tokens.css');
const tokens = new Map(
  [...tokensCss.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((match) => [
    match[1],
    match[2],
  ]),
);

function luminance(name: string) {
  const hex = tokens.get(name);
  if (!hex || !/^#[0-9a-f]{6}$/.test(hex))
    throw new Error(`${name} is not a full hex colour`);
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: string, second: string) {
  const [dark, light] = [luminance(first), luminance(second)].sort(
    (a, b) => a - b,
  );
  return (light + 0.05) / (dark + 0.05);
}

it.each([
  ...['--page', '--panel', '--subtle', '--accent-soft'].flatMap((surface) =>
    ['--text', '--text-2', '--accent', '--accent-hover'].map((text) => [
      text,
      surface,
    ]),
  ),
  ['--danger', '--panel'],
  ['--saved', '--panel'],
  ['--side-text', '--side'],
  ['--side-text', '--side-on'],
  ['--paid', '--paid-soft'],
  ['--part', '--part-soft'],
  ['--due', '--due-soft'],
  ['--off', '--off-soft'],
])('%s is easy to read on %s', (text, surface) => {
  expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5);
});

it('shows the field border clearly on a panel', () => {
  expect(contrast('--field-line', '--panel')).toBeGreaterThanOrEqual(3);
});

it('keeps every token on screen only, so print layouts do not change', () => {
  expect(tokensCss.trim()).toMatch(
    /^@media screen \{\s*:root \{[^{}]*\}\s*\}$/,
  );
  expect(tokensCss).not.toContain('!important');
});

it('sets each token in tokens.css and nowhere else', () => {
  for (const file of readdirSync(folder)) {
    if (!file.endsWith('.css') || file === 'tokens.css') continue;
    const again = [...read(file).matchAll(/(--[\w-]+)\s*:/g)]
      .map((match) => match[1])
      .filter((name) => tokens.has(name));
    expect(again, file).toEqual([]);
  }
});
