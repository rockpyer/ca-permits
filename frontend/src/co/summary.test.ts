import { describe, expect, it } from 'vitest';
import { lifecycle, approvalToSpudDays, withFirstApproval } from './lifecycle';
import { operatorDisplayName, parentCompany } from './operators';
import {
  applyCoFilters,
  approvalsByStatus,
  categoryByLifecycle,
  companyColors,
  defaultCoFilters,
  expirationsByMonth,
  expiringWithin,
  filterSpuds,
  filterUndrilled,
  inventoryByApprovalQuarter,
  latestPerWell,
  monthsBetween,
  operatorScorecard,
  spudsByCompany,
  spudsPerRigWeek,
  summarize,
  weekStart
} from './summary';
import { latestPeriod, reportPeriod } from '../state/stats';
import type { CoPermit, CoSpud, CoUndrilled, RigWeek } from './types';

const AS_OF = '2026-11-06';

let nextApi = 12300001;

function permit(overrides: Partial<CoPermit> = {}): CoPermit {
  return {
    source_key: Math.random().toString(36),
    api_display: '05-123-00001-00',
    api_8: String(nextApi++),
    operator_name: 'Noble Energy Inc',
    operator_number: '100322',
    well_name: 'Test 1',
    approved_date: '2026-09-01',
    permit_type: 'New Well',
    location_id: 1,
    location_name: 'Pad',
    form2a_approved_date: '2025-01-01',
    latitude: 40,
    longitude: -104.8,
    qtr_qtr: 'NWNW',
    section: '1',
    township: '1N',
    range: '66W',
    county: 'Weld',
    objective_formation: 'Niobrara',
    proposed_td: 18000,
    field_name: 'Wattenberg',
    field_code: '90750',
    well_status: 'AP',
    well_status_date: '2026-09-01',
    spud_date: null,
    max_md: null,
    max_tvd: null,
    well_class: 'LO',
    current_operator: 'NOBLE ENERGY INC',
    in_wells_layer: true,
    undrilled_permit: true,
    permit_expiration_date: '2028-09-01',
    ...overrides
  };
}

describe('Colorado permit lifecycle', () => {
  it('classifies undrilled, spudded, expired and existing wellbores', () => {
    expect(lifecycle(permit(), AS_OF)).toBe('not_spudded');
    expect(lifecycle(permit({ well_status: 'DG', spud_date: '2026-10-01', undrilled_permit: false }), AS_OF)).toBe('spudded');
    expect(lifecycle(permit({ well_status: 'PR', spud_date: '2026-09-10' }), AS_OF)).toBe('spudded');
    expect(lifecycle(permit({ well_status: 'EP' }), AS_OF)).toBe('expired');
    expect(lifecycle(permit({ permit_expiration_date: '2026-11-01' }), AS_OF)).toBe('expired');
    expect(lifecycle(permit({ well_status: 'PR', spud_date: '1996-08-26' }), AS_OF)).toBe('existing_wellbore');
    expect(lifecycle(permit({ in_wells_layer: false, undrilled_permit: false }), AS_OF)).toBe('unmatched');
  });

  it('counts a started well as spudded whatever its ECMC code', () => {
    ['DG', 'SO', 'WO', 'PR'].forEach((well_status) => {
      expect(lifecycle(permit({ well_status, spud_date: '2026-10-01', undrilled_permit: false }), AS_OF)).toBe('spudded');
    });
    expect(lifecycle(permit({ well_status: 'DG', spud_date: null, undrilled_permit: false }), AS_OF)).toBe('spudded');
  });

  it('keeps unconfirmed spud notices under not spudded', () => {
    expect(lifecycle(permit({ well_status: 'DG', spud_date: '2026-11-09', undrilled_permit: false }), AS_OF)).toBe('not_spudded');
    expect(lifecycle(permit({ well_status: 'AP', spud_date: '2026-10-01' }), AS_OF)).toBe('not_spudded');
  });

  it('gives a permit amended after the spud the status of its well, and counts that well once', () => {
    const well = { api_8: '12311111', well_status: 'WO', spud_date: '2026-05-10' };
    const rows = withFirstApproval([permit({ ...well, approved_date: '2026-03-19' }), permit({ ...well, approved_date: '2026-05-28' })]);
    expect(rows.map((row) => lifecycle(row, AS_OF))).toEqual(['spudded', 'spudded']);
    expect(latestPerWell(rows).map((row) => row.approved_date)).toEqual(['2026-05-28']);
    expect(summarize(rows, AS_OF)).toMatchObject({ total: 2, wells: 1, medianDaysToSpud: 52 });
  });

  it('counts days to spud only forward from approval', () => {
    const spudded = (spud_date: string) => approvalToSpudDays(permit({ well_status: 'DG', spud_date }), AS_OF);
    expect(spudded('2026-09-11')).toBe(10);
    expect(spudded('2026-08-01')).toBeNull();
    expect(spudded('2026-11-09')).toBeNull();
  });
});

describe('Colorado parent companies', () => {
  it('rolls legacy operators of record up to the current parent', () => {
    expect(parentCompany('Noble Energy Inc')).toBe('Chevron');
    expect(parentCompany('Pdc Energy Inc')).toBe('Chevron');
    expect(parentCompany('Kerr Mcgee Oil & Gas Onshore LP')).toBe('Occidental');
    expect(parentCompany('Highpoint Operating Corporation')).toBe('SM Energy (Civitas)');
    expect(parentCompany('Tep Rocky Mountain Llc')).toBe('TEP Rocky Mountain LLC');
    expect(parentCompany('Chevron Usa Inc')).toBe('Chevron');
    expect(operatorDisplayName('Kerr Mcgee Oil & Gas Onshore LP')).toBe('Kerr McGee Oil & Gas Onshore LP');
    expect(operatorDisplayName('Bison Iv Operating LLC')).toBe('Bison IV Operating LLC');
    expect(operatorDisplayName(null)).toBe('Unknown');
  });
});

describe('Colorado summaries', () => {
  const rows = [
    permit({ approved_date: '2026-09-01', spud_date: '2026-09-21', well_status: 'DG', undrilled_permit: false }),
    permit({ approved_date: '2026-09-03', permit_expiration_date: '2026-12-01' }),
    permit({ approved_date: '2026-09-15', operator_name: 'Verdad Resources LLC', county: 'Adams', permit_type: 'Recomplete' })
  ];

  it('summarizes counts, spud lag and near-term expirations', () => {
    const summary = summarize(rows, AS_OF);
    expect(summary).toMatchObject({ total: 3, newWells: 2, recompletes: 1, spudded: 1, medianDaysToSpud: 20, expiringWithin90: 1, operators: 2 });
  });

  it('filters by parent company and leaves the skipped facet open', () => {
    const filters = { ...defaultCoFilters({ minDate: '2026-08-01', maxDate: AS_OF }), operators: ['Chevron'] };
    expect(applyCoFilters(rows, filters, 'parent', AS_OF)).toHaveLength(2);
    expect(applyCoFilters(rows, filters, 'parent', AS_OF, 'operators')).toHaveLength(3);
  });

  it('buckets weeks from Monday and keeps empty weeks', () => {
    expect(weekStart('2026-09-03')).toBe('2026-08-31');
    const weeks = approvalsByStatus('week', rows, AS_OF, '2026-09-01', '2026-09-20');
    expect(weeks.map((week) => week.week)).toEqual(['2026-08-31', '2026-09-07', '2026-09-14']);
    expect(weeks[1].not_spudded).toBe(0);
    expect(weeks[0].spudded).toBe(1);
    expect(approvalsByStatus('month', rows, AS_OF, '2026-08-15', '2026-10-02').map((row) => row.week)).toEqual(['2026-08', '2026-09', '2026-10']);
  });

  it('folds small categories into Other, listed last', () => {
    const data = categoryByLifecycle(rows, AS_OF, (row) => row.county || 'Unknown', 1);
    expect(data.map((item) => item.name)).toEqual(['Weld', 'Other']);
  });

  it('counts undrilled permits by expiration month from today on', () => {
    expect(expirationsByMonth([{ permit_expiration_date: '2026-12-01' }, { permit_expiration_date: '2028-09-01' }, { permit_expiration_date: '2026-10-01' }], AS_OF)).toEqual([
      { month: '2026-12', count: 1 },
      { month: '2028-09', count: 1 }
    ]);
  });
});

describe('Colorado pipeline views', () => {
  const spud = (overrides: Partial<CoSpud>): CoSpud => ({
    api_8: '12399999',
    spud_date: '2026-09-02',
    well_name: 'W',
    operator_name: 'Pdc Energy Inc',
    operator_number: '69175',
    county: 'Weld',
    field_name: 'Wattenberg',
    well_status: 'DG',
    max_md: null,
    latitude: 40,
    longitude: -104.8,
    ...overrides
  });
  const undrilled = (overrides: Partial<CoUndrilled>): CoUndrilled => ({
    api_8: '12388888',
    approved_date: '2025-02-10',
    permit_expiration_date: '2027-02-10',
    permit_type: 'New Well',
    well_name: 'U',
    operator_name: 'Noble Energy Inc',
    operator_number: '100322',
    county: 'Weld',
    field_name: 'Wattenberg',
    proposed_td: 18000,
    ...overrides
  });
  const permits = [permit({ approved_date: '2026-09-01' }), permit({ approved_date: '2026-09-08', operator_name: 'Verdad Resources LLC' })];
  const spuds = [spud({}), spud({ api_8: '1', spud_date: '2026-09-09', operator_name: 'Verdad Resources LLC', county: 'Adams' })];
  const inventory = [
    undrilled({}),
    undrilled({ api_8: '2', approved_date: '2024-05-13', permit_expiration_date: '2026-10-01' }),
    undrilled({ api_8: '3', permit_expiration_date: '2026-12-15', operator_name: 'Verdad Resources LLC', permit_type: 'Recomplete' })
  ];
  const filters = defaultCoFilters({ minDate: '2026-09-01', maxDate: '2026-09-30' });

  const rigWeeks = [{ date: '2026-09-04', colorado: 1 }, { date: '2026-09-11', colorado: 2 }] as RigWeek[];

  it('reports the latest full Monday week, or the month to date', () => {
    expect(latestPeriod('week', '2026-12-27')).toMatchObject({ start: '2026-12-21', end: '2026-12-27', prevStart: '2026-12-14', prevEnd: '2026-12-20' });
    expect(latestPeriod('week', '2026-12-30')).toMatchObject({ start: '2026-12-21', end: '2026-12-27' });
    expect(latestPeriod('month', '2026-12-27')).toMatchObject({ start: '2026-12-01', end: '2026-12-27', prevStart: '2026-11-01', prevEnd: '2026-11-30', partial: true });
    expect(latestPeriod('month', '2026-12-31').partial).toBe(false);
  });

  it('keeps the reported week inside the filter range', () => {
    const week = (start: string, end: string) => reportPeriod('week', start, end, '2026-12-28');
    expect(week('2026-01-01', '2026-12-28')).toMatchObject({ start: '2026-12-21', end: '2026-12-27', whole: true, hasPrior: true });
    expect(week('2026-06-03', '2026-06-17')).toMatchObject({ start: '2026-06-08', end: '2026-06-14', whole: true, hasPrior: false });
    expect(week('2026-05-06', '2026-05-07')).toMatchObject({ start: '2026-05-06', end: '2026-05-07', whole: false, hasPrior: false });
    expect(week('2026-12-28', '2026-12-28')).toMatchObject({ start: '2026-12-28', end: '2026-12-28', whole: false });
  });

  it('stacks spuds by parent company with the rig count, by week and month', () => {
    const colors = companyColors(spuds);
    expect(Array.from(colors.keys())).toEqual(['SM Energy (Civitas)', 'Chevron', 'Occidental', 'Verdad Resources LLC']);
    const weeks = spudsByCompany('week', spuds, colors, rigWeeks, '2026-09-01', '2026-09-13').rows;
    expect(weeks).toMatchObject([
      { week: '2026-08-31', Chevron: 1, rigs: 1 },
      { week: '2026-09-07', 'Verdad Resources LLC': 1, rigs: 2 }
    ]);
    expect(spudsByCompany('month', spuds, colors, rigWeeks, '2026-09-01', '2026-09-30').rows).toMatchObject([{ week: '2026-09', Chevron: 1, 'Verdad Resources LLC': 1, rigs: 1.5 }]);
  });

  it('leaves out spuds after the last full week', () => {
    const rows = spudsByCompany('week', [...spuds, spud({ spud_date: '2026-09-14' })], companyColors(spuds), rigWeeks, '2026-09-01', '2026-09-13').rows;
    expect(rows.map((row) => row.Chevron)).toEqual([1, 0]);
  });

  it('names a single smaller company instead of Other', () => {
    const small = [spud({ operator_name: 'Small Oil LLC' })];
    const { stages, rows } = spudsByCompany('week', small, companyColors(spuds), rigWeeks, '2026-09-01', '2026-09-06');
    expect(stages[stages.length - 1].label).toBe('Small Oil LLC');
    expect(rows[0].other).toBe(1);
  });

  it('measures spuds per rig per week', () => {
    expect(spudsPerRigWeek(spuds, rigWeeks, '2026-09-01', '2026-09-13')).toBeCloseTo(2 / 3);
    expect(spudsPerRigWeek(spuds, null, '2026-09-01', '2026-09-13')).toBeNull();
  });

  it('filters spuds by date, operator and county, and inventory by operator and permit type only', () => {
    expect(filterSpuds(spuds, { ...filters, counties: ['Adams'] }, 'parent')).toHaveLength(1);
    expect(filterSpuds(spuds, { ...filters, endDate: '2026-09-05' }, 'parent')).toHaveLength(1);
    expect(filterUndrilled(inventory, { ...filters, operators: ['Chevron'] }, 'parent')).toHaveLength(2);
    expect(filterUndrilled(inventory, { ...filters, permitTypes: ['Recomplete'], startDate: '2030-01-01' }, 'parent')).toHaveLength(1);
  });

  it('builds the operator scorecard with months of inventory at the spud pace', () => {
    const months = monthsBetween('2026-09-01', '2026-09-30');
    expect(months).toBeCloseTo(30 / 30.44);
    const rows = operatorScorecard(permits, spuds, inventory, 'parent', months, latestPeriod('week', '2026-09-13'));
    const chevron = rows.find((row) => row.name === 'Chevron')!;
    expect(chevron).toMatchObject({ approvals: 1, spuds: 1, latestSpuds: 0, priorSpuds: 1, inventory: 2 });
    expect(chevron.monthsOfInventory).toBeCloseTo(2 / (1 / months));
    expect(operatorScorecard([], [], inventory, 'parent', months, latestPeriod('week', '2026-09-13'))[0].monthsOfInventory).toBeNull();
  });

  it('groups inventory by approval quarter and flags passed expirations', () => {
    expect(inventoryByApprovalQuarter(inventory, AS_OF)).toEqual([
      { quarter: '2024 Q2', current: 0, pastExpiration: 1 },
      { quarter: '2025 Q1', current: 2, pastExpiration: 0 }
    ]);
    expect(expiringWithin(inventory, AS_OF, 90)).toBe(1);
  });
});
