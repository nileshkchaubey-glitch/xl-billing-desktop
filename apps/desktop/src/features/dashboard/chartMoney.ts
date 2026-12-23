const units: [bigint, string][] = [
  [1000000000n, 'Cr'],
  [10000000n, 'L'],
  [100000n, 'K'],
];

/**
 * ₹24.9K, ₹1.2L, ₹3Cr. Only for the chart, where the exact amount is one press
 * away. It cuts and never rounds up, so it never says more than was sold.
 */
export function shortMoney(paise: bigint): string {
  for (const [size, name] of units)
    if (paise >= size) {
      const tenths = (paise * 10n) / size;
      const part = tenths % 10n;
      return `₹${(tenths / 10n).toLocaleString('en-IN')}${part ? `.${part}` : ''}${name}`;
    }
  return `₹${paise / 100n}`;
}

/** A round top amount and 2 to 5 lines from 0 up to it. */
export function axisTop(peak: bigint): { top: bigint; lines: bigint[] } {
  if (peak <= 0n) return { top: 0n, lines: [0n] };
  let size = 100n;
  for (;;) {
    for (const step of [size, size * 2n, size * 5n])
      if (step * 4n >= peak) {
        const count = (peak + step - 1n) / step;
        return {
          top: step * count,
          lines: Array.from(
            { length: Number(count) + 1 },
            (_, i) => step * BigInt(i),
          ),
        };
      }
    size *= 10n;
  }
}
