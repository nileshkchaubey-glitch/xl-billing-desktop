import { describe, expect, it } from 'vitest';
import { changeLabel } from './DashboardMetrics';

describe('compact comparison labels', () => {
  it('keeps exact paise ratios for normal and very large amounts', () => {
    expect(changeLabel('112400', '100000')).toEqual({
      text: '▲ +12.4%',
      tone: 'up',
    });
    expect(changeLabel('91500', '100000')).toEqual({
      text: '▼ -8.5%',
      tone: 'down',
    });
    expect(changeLabel('112400000000000000', '100000000000000000').text).toBe(
      '▲ +12.4%',
    );
  });

  it('never invents a growth percentage for a zero or credit baseline', () => {
    expect(changeLabel('500', '0')).toEqual({ text: 'New', tone: 'new' });
    expect(changeLabel('0', '0')).toEqual({ text: '0%', tone: 'flat' });
    expect(changeLabel('500', '-1000')).toEqual({ text: '—', tone: 'flat' });
  });
});
