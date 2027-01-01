import { CHART, OPERATOR_SLOTS } from '../lib/palette';

// Draft parent-company table for Colorado operators of record. ECMC keeps permits under
// the legal entity that filed them, so acquired companies keep appearing. Each mapping
// below is a known acquisition; review before publishing.
const PARENTS: Array<[parent: string, members: string[]]> = [
  [
    'SM Energy (Civitas)',
    [
      'Civitas Resources Inc',
      'Crestone Peak Resources Operating LLC',
      'Extraction Oil & Gas Inc',
      'Bonanza Creek Energy Operating Company LLC',
      'HighPoint Operating Corporation'
    ]
  ],
  ['Chevron', ['Chevron USA Inc', 'Noble Energy Inc', 'PDC Energy Inc']],
  ['Occidental', ['Kerr McGee Oil & Gas Onshore LP', 'Anadarko E&P Onshore LLC']]
];

export const NAMED_PARENT_COLORS: Record<string, string> = {
  'SM Energy (Civitas)': '#2563eb',
  Chevron: '#c8102e',
  Occidental: '#0f766e'
};

// The next largest companies by spuds take the spare hues; everyone else is gray "Other".
export const SPARE_COMPANY_COLORS = OPERATOR_SLOTS.spares;
export const OTHER_COMPANY_COLOR = CHART.other;

export function normalizeOperator(value: string | null | undefined) {
  return (value || '')
    .toUpperCase()
    .replace(/[.,]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const PARENT_BY_MEMBER = new Map(PARENTS.flatMap(([parent, members]) => members.map((member) => [normalizeOperator(member), parent])));

export const PARENT_MEMBERS = PARENTS;

export function operatorDisplayName(value: string | null | undefined) {
  if (!value) return 'Unknown';
  // ECMC's list title-cases names ("Tep Rocky Mountain LLC"); restore suffixes and acronyms.
  return value
    .replace(/\b(Llc|Lp|Ii|Iii|Iv|Vi|Usa|Tep|Qb|Pdc|Gmt|Kp|Bnl|Nsc|Mds|Sg)\b/g, (word) => word.toUpperCase())
    .replace(/\bE&p\b/g, 'E&P')
    .replace(/\bMcgee\b/g, 'McGee');
}

export function parentCompany(value: string | null | undefined) {
  return PARENT_BY_MEMBER.get(normalizeOperator(value)) || operatorDisplayName(value);
}

export type OperatorView = 'parent' | 'operator';

export function operatorFor(value: string | null | undefined, view: OperatorView) {
  return view === 'parent' ? parentCompany(value) : operatorDisplayName(value);
}
