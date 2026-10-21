// Synthetic pure-search measurement, not a browser/native latency guarantee.
import { performance } from 'node:perf_hooks';
import { createLocalItemSearch } from '../apps/desktop/src/features/invoice-entry/localItemSearch.ts';

const queries = [
  '',
  'Synthetic',
  'cotton',
  'cottn',
  '250ml cotton',
  '500ml',
  '250g',
  'unrelated',
];
const measurements = [];
let resultCount = 0;
for (const size of [300, 3000, 10000]) {
  const catalog = Array.from({ length: size }, (_, index) => ({
    id: `synthetic-${String(index).padStart(5, '0')}`,
    name: `Synthetic ${['Cotton', 'Soap', 'Bottle', 'Powder'][index % 4]} ${['250ml', '500ml', '250g'][index % 3]} Series ${index}`,
  }));
  const started = performance.now();
  const search = createLocalItemSearch(catalog);
  const indexMs = performance.now() - started;
  for (let warmup = 0; warmup < 3; warmup++)
    for (const query of queries) search.search(query);
  const timings = [];
  for (let repeat = 0; repeat < 20; repeat++) {
    for (const query of queries) {
      const before = performance.now();
      resultCount += search.search(query).length;
      timings.push(performance.now() - before);
    }
  }
  timings.sort((a, b) => a - b);
  measurements.push({
    size,
    samples: timings.length,
    indexMs,
    medianMs: timings[Math.floor(timings.length / 2)],
    p95Ms: timings[Math.ceil(timings.length * 0.95) - 1],
    maxMs: timings.at(-1),
  });
}
console.log(
  JSON.stringify(
    {
      node: process.version,
      platform: process.platform,
      queries,
      warmupRounds: 3,
      repeats: 20,
      resultCount,
      measurements,
    },
    null,
    2,
  ),
);
