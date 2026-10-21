import { describe, expect, it } from 'vitest';
import { createLocalItemSearch } from './localItemSearch';

const catalog = [
  { id: 'typo', name: 'Cottan Soap' },
  { id: 'token', name: 'Premium Cotton Soap' },
  { id: 'prefix', name: 'Cotton Soap Extra' },
  { id: 'exact', name: 'Cotton Soap' },
  { id: 'reordered', name: 'Soap Cotton' },
];
describe('local Item ranking', () => {
  it('ranks exact, name prefix, complete tokens and typo in that order', () => {
    expect(createLocalItemSearch(catalog).search(' cotton SOAP ')).toEqual([
      'exact',
      'prefix',
      'token',
      'reordered',
      'typo',
    ]);
  });
  it('matches all words in any order and allows token prefixes after full tokens', () => {
    const search = createLocalItemSearch(catalog);
    expect(search.search('soap cotton')[0]).toBe('reordered');
    expect(search.search('soap cot')).toContain('exact');
    expect(search.search('cotton missing')).toEqual([]);
    expect(search.search('cotton cotton')).toEqual([]);
  });
  it.each(['cottn soap', 'cottonn soap', 'cottan soap', 'cototn soap'])(
    'supports a single limited typo: %s',
    (query) => {
      expect(
        createLocalItemSearch([{ id: 'i', name: 'Cotton Soap' }]).search(query),
      ).toEqual(['i']);
    },
  );
  it('rejects two typos, short fuzzy words and unrelated input', () => {
    const search = createLocalItemSearch([
      { id: 'i', name: 'Cotton Soap Oil' },
    ]);
    expect(search.search('cottan soop')).toEqual([]);
    expect(search.search('oll')).toEqual([]);
    expect(search.search('unrelated')).toEqual([]);
    expect(search.search('!!!')).toEqual([]);
  });
  it.each([
    ['250ml', ['ml250']],
    ['250 ml', ['ml250']],
    ['ml 250', ['ml250']],
    ['500ml', ['ml500']],
    ['250g', ['g250']],
    ['250', ['g250', 'ml250']],
    ['25', []],
    ['2500ml', ['ml2500']],
    ['250m', []],
  ])('keeps numeric sizes and units significant: %s', (query, ids) => {
    const search = createLocalItemSearch([
      { id: 'ml250', name: 'Synthetic Juice 250ml' },
      { id: 'ml500', name: 'Synthetic Juice 500ml' },
      { id: 'g250', name: 'Synthetic Juice 250g' },
      { id: 'ml2500', name: 'Synthetic Juice 2500ml' },
    ]);
    expect(search.search(query)).toEqual(ids);
  });
  it('does not approximate or convert units or decimal numbers', () => {
    const search = createLocalItemSearch([
      { id: 'kg', name: 'Powder 1kg' },
      { id: 'g', name: 'Powder 1000g' },
      { id: 'decimal', name: 'Liquid 2.50ml' },
    ]);
    expect(search.search('1g')).toEqual([]);
    expect(search.search('2.5ml')).toEqual([]);
    expect(search.search('2.50ml')).toEqual(['decimal']);
    expect(search.search('1k')).toEqual([]);
  });
  it('preserves Unicode and canonical equivalence without stripping accents or transliteration', () => {
    const search = createLocalItemSearch([
      { id: 'cafe', name: 'Café Crème' },
      { id: 'other', name: 'Cafe Creme' },
      { id: 'unicode', name: '\u0ab8\u0abe\u0aac\u0ac1\u0aa8 250ml' },
    ]);
    expect(search.search('CAFE\u0301')[0]).toBe('cafe');
    expect(search.search('\u0ab8\u0abe\u0aac\u0ac1\u0aa8 250ml')).toEqual([
      'unicode',
    ]);
    expect(search.search('sabun')).toEqual([]);
  });
  it('caps results, handles empty queries and uses name then ID ties independent of input order', () => {
    const items = Array.from({ length: 45 }, (_, i) => ({
      id: String(i).padStart(2, '0'),
      name: 'Same Item',
    }));
    const search = createLocalItemSearch(items);
    const expected = items.slice(0, 30).map(({ id }) => id);
    expect(search.search('same')).toEqual(expected);
    expect(search.search('  ')).toEqual(expected);
    expect(createLocalItemSearch([...items].reverse()).search('same')).toEqual(
      expected,
    );
    expect(createLocalItemSearch([]).search('')).toEqual([]);
  });
  it('does not mutate records or query state, and a replacement catalog has no old IDs', () => {
    const items = Object.freeze([Object.freeze({ id: 'old', name: 'Cotton' })]);
    const search = createLocalItemSearch(items);
    expect(search.search('cottn')).toEqual(['old']);
    expect(search.search('missing')).toEqual([]);
    expect(
      createLocalItemSearch([{ id: 'new', name: 'Cotton' }]).search('cottn'),
    ).toEqual(['new']);
    expect(items[0]).toEqual({ id: 'old', name: 'Cotton' });
  });
});
