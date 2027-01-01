import { daysBetween } from '../state/stats';
import type { CoPermit } from './types';

export { daysBetween };

// COGIS facility status codes seen on wells with recent Form 2 approvals, plus the
// common completed and inactive codes. Definitions: https://ecmc.colorado.gov/data-dashboard
// and https://cogcc.state.co.us/documents/about/COGIS_Help/Status_Codes.pdf
export const WELL_STATUS_LABELS: Record<string, string> = {
  AP: 'Approved permit',
  DG: 'Spudded, not reported as completed',
  WO: 'Waiting on completion',
  PR: 'Producing',
  SI: 'Shut in',
  TA: 'Temporarily abandoned',
  IJ: 'Injecting',
  AC: 'Active',
  SO: 'Drilling suspended before planned depth',
  EP: 'Expired permit',
  AL: 'Abandoned location',
  PA: 'Plugged and abandoned',
  DA: 'Dry and abandoned'
};

export const LIFECYCLES = ['not_spudded', 'recent_spud', 'awaiting_report', 'drilled', 'existing_wellbore', 'expired', 'unmatched'] as const;
export type Lifecycle = (typeof LIFECYCLES)[number];

// How long after its spud a well counts as active. Operators spud a pad in batches, so longer
// windows run far past the rig count: on Dec 28, 2026 a 14-day window held about 24 wells
// statewide and a 30-day window about 60, against 11 rigs.
export const RECENT_SPUD_DAYS = 14;

export const LIFECYCLE_LABELS: Record<Lifecycle, string> = {
  not_spudded: 'Not spudded',
  recent_spud: `Spudded in last ${RECENT_SPUD_DAYS} days`,
  awaiting_report: 'Awaiting completion report',
  drilled: 'Drilled',
  existing_wellbore: 'Existing wellbore',
  expired: 'Expired or abandoned',
  unmatched: 'No well record'
};

// Okabe-Ito hues; gray stays reserved for "no well record".
export const LIFECYCLE_COLORS: Record<Lifecycle, string> = {
  not_spudded: '#1e3a8a',
  recent_spud: '#d55e00',
  awaiting_report: '#e69f00',
  drilled: '#009e73',
  existing_wellbore: '#56b4e9',
  expired: '#cc79a7',
  unmatched: '#a3adb8'
};

const DRILLED = new Set(['WO', 'PR', 'SI', 'TA', 'IJ', 'AC']);
const ENDED = new Set(['EP', 'AL', 'PA', 'DA']);
// A permit approved this long after the spud is new work on an old well. A shorter gap is an
// operator amending the permit while the well is being drilled.
const EXISTING_WELL_DAYS = 90;

/** Adds each well's first loaded approval to all of its permits, so a refiled permit gets the same status as the original. */
export function withFirstApproval(rows: CoPermit[]): CoPermit[] {
  const first = new Map<string, string>();
  rows.forEach((row) => {
    if (!row.api_8 || !row.approved_date) return;
    const current = first.get(row.api_8);
    if (!current || row.approved_date < current) first.set(row.api_8, row.approved_date);
  });
  return rows.map((row) => ({ ...row, first_approved_date: (row.api_8 && first.get(row.api_8)) || row.approved_date }));
}

const firstApproval = (row: CoPermit) => row.first_approved_date || row.approved_date;

/** A spud date that is only a filed notice: later than the day ECMC was checked, or on a well ECMC still lists as permitted. */
export function isPlannedSpud(row: CoPermit, asOf: string) {
  return Boolean(row.spud_date && ((asOf && row.spud_date > asOf) || row.well_status === 'AP'));
}

/**
 * Where a permitted well stands today:
 * - existing_wellbore: the well was spudded long before its first loaded approval (recompletes, sidetracks).
 * - recent_spud: spudded in the last RECENT_SPUD_DAYS days, the nearest the data comes to "drilling now".
 * - awaiting_report: spudded before that. ECMC keeps a well at DG until the operator reports it
 *   drilled, often months later. Includes SO, drilling suspended before planned depth.
 * - expired: ECMC marks the permit expired or the location abandoned, or the permit
 *   point's expiration date has passed without a spud.
 */
export function lifecycle(row: CoPermit, asOf: string): Lifecycle {
  if (!row.in_wells_layer && !row.undrilled_permit) return 'unmatched';
  const status = row.well_status || '';
  const spudded = Boolean(row.spud_date) && !isPlannedSpud(row, asOf);
  const spudToApproval = spudded ? daysBetween(row.spud_date, firstApproval(row)) : null;
  if (spudToApproval !== null && spudToApproval > EXISTING_WELL_DAYS) return 'existing_wellbore';
  if (ENDED.has(status)) return 'expired';
  if (DRILLED.has(status)) return 'drilled';
  if (spudded) {
    const age = daysBetween(row.spud_date, asOf);
    return age !== null && age < RECENT_SPUD_DAYS ? 'recent_spud' : 'awaiting_report';
  }
  if (status === 'SO' || (status === 'DG' && !row.spud_date)) return 'awaiting_report';
  if (row.permit_expiration_date && asOf && row.permit_expiration_date < asOf) return 'expired';
  return 'not_spudded';
}

export function wellStatusLabel(code: string | null | undefined) {
  if (!code) return 'No well record';
  return WELL_STATUS_LABELS[code] ? `${WELL_STATUS_LABELS[code]} (${code})` : code;
}

/** Days from a well's first approval to its spud. Planned spuds and spuds before the approval do not count. */
export function approvalToSpudDays(row: CoPermit, asOf: string) {
  if (isPlannedSpud(row, asOf)) return null;
  const days = daysBetween(firstApproval(row), row.spud_date);
  return days !== null && days >= 0 ? days : null;
}
