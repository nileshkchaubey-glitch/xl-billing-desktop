import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BenchmarkBar, changeLabel } from './DashboardMetrics';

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

describe('how far the sale is', () => {
  it.each([
    ['PROGRESS', '24', '24% of last week. ₹760.00 more to match it.', 24],
    ['MATCHED', '100', 'Same as last week.', 100],
    ['EXCEEDED', '112', '12% more than last week.', 100],
  ] as const)('says it in plain words: %s', (state, percent, text, bar) => {
    render(
      <BenchmarkBar
        benchmark={{
          state,
          achievedPercent: percent,
          remainingPercent: state === 'PROGRESS' ? '76' : '0',
          remainingPaise: state === 'PROGRESS' ? '76000' : '0',
          exceededPercent: state === 'EXCEEDED' ? '12' : '0',
        }}
        title="Last week's sales benchmark"
        before="Last week"
      />,
    );
    expect(screen.getByText(text)).toBeVisible();
    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'value',
      String(bar),
    );
  });
});
