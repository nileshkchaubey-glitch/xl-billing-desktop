import { describe, expect, it } from 'vitest';
import { dateRange, matchingReportParties } from './reportFilters';
import type { Party } from '../../../../../packages/contracts';

describe('report date ranges', () => {
  it('handles year, leap day and financial year boundaries', () => {
    expect(dateRange('yesterday', '2027-01-01')).toEqual({
      fromDate: '2026-12-31',
      toDate: '2026-12-31',
    });
    expect(dateRange('last-month', '2024-03-01')).toEqual({
      fromDate: '2024-02-01',
      toDate: '2024-02-29',
    });
    expect(dateRange('last-month', '2027-01-01')).toEqual({
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
    });
    expect(dateRange('financial-year', '2027-03-31')).toEqual({
      fromDate: '2026-04-01',
      toDate: '2027-03-31',
    });
    expect(dateRange('financial-year', '2027-04-01')).toEqual({
      fromDate: '2027-04-01',
      toDate: '2027-04-01',
    });
    expect(dateRange('this-month', '2026-12-06')).toEqual({
      fromDate: '2026-12-01',
      toDate: '2026-12-06',
    });
    expect(dateRange('today', '2026-12-06')).toEqual({
      fromDate: '2026-12-06',
      toDate: '2026-12-06',
    });
    expect(dateRange('all', '2026-12-06')).toEqual({
      fromDate: '',
      toDate: '',
    });
  });
});

describe('report Party search', () => {
  const parties: Party[] = [
    {
      id: 'p1',
      name: 'Cafe One',
      city: 'Surat',
      phone: '12345',
      address: '',
      partyType: 'CUSTOMER',
      outstandingPaise: '0',
    },
    {
      id: 'p2',
      name: 'Cafe Two',
      city: 'Delhi',
      phone: '67890',
      address: '',
      partyType: 'CUSTOMER',
      outstandingPaise: '0',
    },
    {
      id: 'p3',
      name: 'Hotel',
      city: 'Surat',
      phone: '98765',
      address: '',
      partyType: 'CUSTOMER',
      outstandingPaise: '0',
    },
  ];
  it('matches terms across name, city and phone', () => {
    expect(
      matchingReportParties(parties, ' CAFE surat ', '').map((p) => p.id),
    ).toEqual(['p1']);
    expect(matchingReportParties(parties, '7890', '').map((p) => p.id)).toEqual(
      ['p2'],
    );
    expect(matchingReportParties(parties, '', '')).toEqual(parties);
  });
  it('keeps the selected identity present despite a nonmatching search', () => {
    expect(
      matchingReportParties(parties, 'unknown', 'p2').map((p) => p.id),
    ).toEqual(['p2']);
  });
});
