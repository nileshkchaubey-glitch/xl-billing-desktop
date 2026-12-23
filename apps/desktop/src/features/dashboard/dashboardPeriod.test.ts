import { describe, expect, it } from 'vitest';
import {
  comparisonPeriod,
  defaultComparison,
  periodDays,
  periodError,
  periodNames,
  presetPeriod,
} from './dashboardPeriod';
import { todayInIndia } from '../../lib/money';

describe('Dashboard calendar periods', () => {
  it.each([
    ['Today', '2026-10-21', '2026-10-21', '2026-10-21'],
    ['Yesterday', '2026-01-01', '2025-12-31', '2025-12-31'],
    ['This week', '2026-10-19', '2026-10-19', '2026-10-19'],
    ['This week', '2026-10-25', '2026-10-19', '2026-10-25'],
    ['This week', '2027-01-01', '2026-12-28', '2027-01-01'],
    ['This month', '2024-02-29', '2024-02-01', '2024-02-29'],
    ['Previous month', '2024-03-01', '2024-02-01', '2024-02-29'],
    ['Previous month', '2026-03-31', '2026-02-01', '2026-02-28'],
    ['Previous month', '2026-01-31', '2025-12-01', '2025-12-31'],
    ['This year', '2026-12-31', '2026-01-01', '2026-12-31'],
    ['Previous year', '2025-01-01', '2024-01-01', '2024-12-31'],
    ['Financial year', '2026-03-31', '2025-04-01', '2026-03-31'],
    ['Financial year', '2026-04-01', '2026-04-01', '2026-04-01'],
  ] as const)('%s at %s', (preset, today, fromDate, toDate) => {
    expect(presetPeriod(preset, today)).toEqual({ preset, fromDate, toDate });
    expect(periodError({ fromDate, toDate })).toBeNull();
  });
  it('uses India date on either side of local midnight', () => {
    expect(todayInIndia(new Date('2026-12-31T18:29:59Z'))).toBe('2026-12-31');
    expect(todayInIndia(new Date('2026-12-31T18:30:00Z'))).toBe('2027-01-01');
  });
  it.each([
    ['', '2026-10-21'],
    ['2026-02-29', '2026-03-01'],
    ['2026-04-31', '2026-05-01'],
    ['2026-10-22', '2026-10-21'],
    ['1899-12-31', '1900-01-01'],
    ['9999-01-01', '9999-01-02'],
    ['2024-01-01', '2025-01-01'],
  ])('rejects invalid custom range %s to %s', (fromDate, toDate) => {
    expect(periodError({ fromDate, toDate })).not.toBeNull();
  });
  it('allows an entire leap year and an individual date', () => {
    expect(
      periodError({ fromDate: '2024-01-01', toDate: '2024-12-31' }),
    ).toBeNull();
    expect(
      periodError({ fromDate: '2026-10-21', toDate: '2026-10-21' }),
    ).toBeNull();
  });
});

describe('complete-period historical benchmarks', () => {
  it.each([
    ['This week', '2026-10-21', '2026-10-12', '2026-10-18'],
    ['This week', '2027-01-01', '2026-12-21', '2026-12-27'],
    ['This week', '2026-10-19', '2026-10-12', '2026-10-18'],
    ['This month', '2024-03-01', '2024-02-01', '2024-02-29'],
    ['This month', '2026-01-21', '2025-12-01', '2025-12-31'],
    ['Previous month', '2026-03-21', '2026-01-01', '2026-01-31'],
    ['This year', '2025-02-01', '2024-01-01', '2024-12-31'],
    ['Previous year', '2026-10-21', '2024-01-01', '2024-12-31'],
    ['Financial year', '2024-04-01', '2023-04-01', '2024-03-31'],
    ['Financial year', '2026-03-31', '2024-04-01', '2025-03-31'],
    ['Today', '2026-01-01', '2025-12-31', '2025-12-31'],
    ['Yesterday', '2026-01-01', '2025-12-30', '2025-12-30'],
  ] as const)(
    '%s at %s uses full previous period',
    (preset, today, fromDate, toDate) => {
      const current = presetPeriod(preset, today);
      const baseline = comparisonPeriod(current, defaultComparison);
      expect(baseline).toEqual({ fromDate, toDate });
      expect(periodError(baseline!)).toBeNull();
    },
  );
  it('defaults to three current days versus seven complete benchmark days on Wednesday', () => {
    const current = presetPeriod('This week', '2026-10-21');
    const baseline = comparisonPeriod(current, defaultComparison)!;
    expect(periodDays(current)).toBe(3);
    expect(periodDays(baseline)).toBe(7);
  });
  it('clamps leap-day last-year scopes, supports arbitrary custom scopes and Off', () => {
    const selected = {
      preset: 'Custom range' as const,
      fromDate: '2024-02-29',
      toDate: '2024-03-02',
    };
    expect(
      comparisonPeriod(selected, {
        mode: 'Same period last year',
        custom: null,
      }),
    ).toEqual({ fromDate: '2023-02-28', toDate: '2023-03-02' });
    expect(comparisonPeriod(selected, defaultComparison)).toEqual({
      fromDate: '2024-02-26',
      toDate: '2024-02-28',
    });
    const custom = { fromDate: '2000-01-01', toDate: '2000-01-31' };
    expect(
      comparisonPeriod(selected, { mode: 'Custom range', custom }),
    ).toEqual(custom);
    expect(comparisonPeriod(selected, { mode: 'Off', custom })).toBeNull();
  });
  it('names the period and the time before in plain words', () => {
    expect(periodNames('This week', 'Previous period')).toEqual({
      now: 'This week',
      before: 'Last week',
    });
    expect(periodNames('Custom range', 'Previous period')).toEqual({
      now: 'Chosen dates',
      before: 'The time before',
    });
    expect(periodNames('Today', 'Same period last year').before).toBe(
      'The same dates last year',
    );
    expect(periodNames('Today', 'Custom range').before).toBe('The other dates');
  });
});
