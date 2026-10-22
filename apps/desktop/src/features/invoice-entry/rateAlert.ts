/** Advisory only. Integer paise comparison never changes the chosen rate. */
export function unusualRateAlert(
  enteredRupees: string,
  lastRatePaise: string | undefined,
): string | null {
  if (!lastRatePaise || !/^\d+$/.test(lastRatePaise)) return null;
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(enteredRupees.trim());
  if (!match) return null;
  const previous = BigInt(lastRatePaise);
  if (previous <= 0n) return null;
  const current =
    BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'));
  if (current <= 0n) return null;
  const delta = current > previous ? current - previous : previous - current;
  if (delta < 100n || delta * 100n < previous * 25n) return null;
  return current > previous
    ? 'Higher than this Party’s last rate — check before saving'
    : 'Lower than this Party’s last rate — check before saving';
}
