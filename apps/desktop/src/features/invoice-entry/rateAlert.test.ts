import { describe, expect, it } from 'vitest';
import { unusualRateAlert } from './rateAlert';

describe('advisory last-rate check', () => {
  it('flags significant manual variance without mutating the price', () => {
    expect(unusualRateAlert('13.00', '1000')).toMatch(/Higher/);
    expect(unusualRateAlert('7.00', '1000')).toMatch(/Lower/);
    expect(unusualRateAlert('10.50', '1000')).toBeNull();
  });
  it('ignores missing/invalid/insignificant or zero references', () => {
    expect(unusualRateAlert('1.50', '100')).toBeNull();
    expect(unusualRateAlert('12abc', '1000')).toBeNull();
    expect(unusualRateAlert('12.00', '0')).toBeNull();
    expect(unusualRateAlert('12.00', undefined)).toBeNull();
  });
  it('uses exact integer paise at large amounts', () => {
    expect(
      unusualRateAlert('90071992547409.93', '9007199254740993'),
    ).toBeNull();
  });
});
