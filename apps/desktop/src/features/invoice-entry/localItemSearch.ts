import type { Item } from '../../../../../packages/contracts';
import type { ItemSearch } from './itemSearch';

const units = new Set([
  'g',
  'kg',
  'mg',
  'gm',
  'gms',
  'gram',
  'grams',
  'ml',
  'cl',
  'l',
  'ltr',
  'litre',
  'liter',
  'litres',
  'liters',
  'mm',
  'cm',
  'm',
  'pcs',
  'pc',
]);
const normalize = (text: string) =>
  text.normalize('NFC').toLowerCase().trim().replace(/\s+/gu, ' ');
const tokens = (text: string) =>
  text.match(/\p{N}+(?:[.,]\p{N}+)?|[\p{L}\p{M}]+/gu) ?? [];
const significant = (token: string) => /\p{N}/u.test(token) || units.has(token);
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** One insertion, deletion, substitution or adjacent transposition; no phonetics. */
function oneTypo(a: string, b: string): boolean {
  const left = Array.from(a);
  const right = Array.from(b);
  if (
    left.length < 4 ||
    right.length < 4 ||
    Math.abs(left.length - right.length) > 1
  )
    return false;
  let index = 0;
  while (
    index < Math.min(left.length, right.length) &&
    left[index] === right[index]
  )
    index++;
  if (left.length === right.length) {
    return (
      left.slice(index + 1).join('') === right.slice(index + 1).join('') ||
      (left[index] === right[index + 1] &&
        left[index + 1] === right[index] &&
        left.slice(index + 2).join('') === right.slice(index + 2).join(''))
    );
  }
  const [longer, shorter] =
    left.length > right.length ? [left, right] : [right, left];
  return longer.slice(index + 1).join('') === shorter.slice(index).join('');
}

/** Catalog-scoped index: replace it when the catalog changes. No global cache or IO. */
export function createLocalItemSearch(
  items: readonly Pick<Item, 'id' | 'name'>[],
): ItemSearch {
  const catalog = items.map(({ id, name }) => {
    const normalized = normalize(name);
    return { id, name: normalized, tokens: tokens(normalized) };
  });
  return {
    search(query) {
      const normalized = normalize(query);
      const words = tokens(normalized);
      if (normalized && !words.length) return [];
      const ranked: { id: string; name: string; rank: number }[] = [];
      for (const item of catalog) {
        // Consume exact tokens first. Repeated query tokens need separate tokens;
        // sizes and units cannot be satisfied by prefixes or approximate matches.
        const remaining = [...item.tokens];
        const missing: string[] = [];
        for (const word of words) {
          const index = remaining.indexOf(word);
          if (index >= 0) remaining.splice(index, 1);
          else missing.push(word);
        }
        if (missing.some(significant)) continue;
        let rank: number;
        if (!normalized || item.name === normalized) rank = 0;
        else if (item.name.startsWith(normalized)) rank = 1;
        else if (!missing.length) rank = 2;
        else {
          let typoCount = 0;
          let matched = true;
          for (const word of missing) {
            let index = remaining.findIndex(
              (token) =>
                !significant(token) &&
                word.length >= 2 &&
                token.startsWith(word),
            );
            if (index < 0 && typoCount === 0) {
              index = remaining.findIndex(
                (token) => !significant(token) && oneTypo(word, token),
              );
              if (index >= 0) typoCount++;
            }
            if (index < 0) {
              matched = false;
              break;
            }
            remaining.splice(index, 1);
          }
          if (!matched) continue;
          rank = typoCount ? 4 : 3;
        }
        ranked.push({ id: item.id, name: item.name, rank });
      }
      return ranked
        .sort(
          (a, b) =>
            a.rank - b.rank || compare(a.name, b.name) || compare(a.id, b.id),
        )
        .slice(0, 30)
        .map(({ id }) => id);
    },
  };
}
