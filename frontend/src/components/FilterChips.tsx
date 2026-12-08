import { X } from 'lucide-react';
import { defaultFilters } from '../lib/filters';
import { functionalTypeLabel, workActivityLabel, type FunctionalTypeGroup, type WorkActivityGroup } from '../lib/grouping';
import type { Filters } from '../lib/types';

type DateBounds = { minDate: string; maxDate: string };
type Chip = { key: string; label: string; remove: (filters: Filters, defaults: Filters) => Filters };
type ListKey = 'operators' | 'fields' | 'counties' | 'districts' | 'wellStatuses';

const LIST_PREFIX: Record<ListKey, string> = {
  operators: 'Operator',
  fields: 'Field',
  counties: 'County',
  districts: 'District',
  wellStatuses: 'Status'
};

// One chip per filter that differs from the default view. Removing a chip puts that filter back to its default.
export function filterChips(filters: Filters, dateBounds: DateBounds): Chip[] {
  const defaults = defaultFilters(dateBounds);
  const chips: Chip[] = [];
  const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((value) => b.includes(value));

  if (!sameSet(filters.workActivities, defaults.workActivities)) {
    chips.push({
      key: 'work',
      label: `Work: ${filters.workActivities.map((value) => workActivityLabel(value as WorkActivityGroup)).join(', ') || 'All'}`,
      remove: (current, base) => ({ ...current, workActivities: base.workActivities })
    });
  }
  for (const value of filters.functionalTypes) {
    chips.push({
      key: `type:${value}`,
      label: `Type: ${functionalTypeLabel(value as FunctionalTypeGroup)}`,
      remove: (current) => ({ ...current, functionalTypes: current.functionalTypes.filter((item) => item !== value) })
    });
  }
  for (const key of Object.keys(LIST_PREFIX) as ListKey[]) {
    for (const value of filters[key]) {
      chips.push({
        key: `${key}:${value}`,
        label: `${LIST_PREFIX[key]}: ${value}`,
        remove: (current) => ({ ...current, [key]: current[key].filter((item) => item !== value) })
      });
    }
  }
  if (filters.directional !== 'all') {
    chips.push({
      key: 'directional',
      label: filters.directional === 'directional' ? 'Directional' : 'Non-directional',
      remove: (current) => ({ ...current, directional: 'all' })
    });
  }
  if (dateBounds.maxDate && (filters.startDate !== defaults.startDate || filters.endDate !== defaults.endDate)) {
    chips.push({
      key: 'dates',
      label: `${shortDate(filters.startDate)} – ${shortDate(filters.endDate)}`,
      remove: (current, base) => ({ ...current, startDate: base.startDate, endDate: base.endDate })
    });
  }
  return chips;
}

/** Applied filters as removable chips, with Clear filters. Shows the default scope when nothing is changed. */
export function FilterChips({
  filters,
  dateBounds,
  onChange,
  count,
  className = ''
}: {
  filters: Filters;
  dateBounds: DateBounds;
  onChange: (filters: Filters) => void;
  count?: number;
  className?: string;
}) {
  const chips = filterChips(filters, dateBounds);
  const defaults = defaultFilters(dateBounds);

  return (
    <div className={`flex flex-wrap items-center gap-1.5 text-xs ${className}`} aria-label="Applied filters">
      {count != null && (
        <span className="mr-1 font-semibold text-slate-300">
          {count.toLocaleString()} {count === 1 ? 'permit' : 'permits'}
        </span>
      )}
      {chips.length === 0 && <span className="text-slate-500">New Drill and Existing, last 12 months (default view)</span>}
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          className="inline-flex max-w-[260px] items-center gap-1 border border-line bg-panel py-0.5 pl-2 pr-1 text-slate-200 hover:border-accent"
          onClick={() => onChange(chip.remove(filters, defaults))}
          aria-label={`Remove filter ${chip.label}`}
          title="Remove filter"
        >
          <span className="truncate">{chip.label}</span>
          <X size={12} className="shrink-0 text-slate-500" aria-hidden="true" />
        </button>
      ))}
      {chips.length > 0 && (
        <button type="button" className="px-1 font-semibold text-accent hover:underline" onClick={() => onChange(defaults)}>
          Clear filters
        </button>
      )}
    </div>
  );
}

function shortDate(value: string) {
  if (!value) return '…';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}
