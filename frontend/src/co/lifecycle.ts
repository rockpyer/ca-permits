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

export const LIFECYCLES = ['not_spudded', 'spudded', 'existing_wellbore', 'expired', 'unmatched'] as const;
export type Lifecycle = (typeof LIFECYCLES)[number];

export const LIFECYCLE_LABELS: Record<Lifecycle, string> = {
  not_spudded: 'Not spudded',
  spudded: 'Spudded',
  existing_wellbore: 'Existing wellbore',
  expired: 'Expired or abandoned',
  unmatched: 'No well record'
};

// Okabe-Ito hues; gray stays reserved for "no well record".
export const LIFECYCLE_COLORS: Record<Lifecycle, string> = {
  not_spudded: '#1e3a8a',
  spudded: '#009e73',
  existing_wellbore: '#56b4e9',
  expired: '#cc79a7',
  unmatched: '#a3adb8'
};

const STARTED = new Set(['DG', 'SO', 'WO', 'PR', 'SI', 'TA', 'IJ', 'AC']);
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
 * - spudded: a confirmed spud, whatever ECMC's status code. Wells are drilled in about a week, but ECMC keeps them
 *   coded DG ("Drilling") until the completion report, often months later, so the code is not split out.
 *   Drilling activity comes from weekly spuds and the rig count instead.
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
  if (STARTED.has(status) && !isPlannedSpud(row, asOf)) return 'spudded';
  if (spudded) return 'spudded';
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
