import { PanelLeftClose, PanelLeftOpen, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { FilterChips, filterChips } from './FilterChips';
import { defaultFilters, facetOptions, toggleListValue, type FacetKey } from '../lib/filters';
import { MultiSelect } from './MultiSelect';
import {
  FUNCTIONAL_TYPE_GROUPS,
  WORK_ACTIVITY_GROUPS,
  functionalTypeLabel,
  workActivityTextColor,
  workActivityLabel,
  type WorkActivityGroup,
  type FunctionalTypeGroup
} from '../lib/grouping';
import { hasOperatorColor } from '../lib/operatorColors';
import type { OperatorView } from '../lib/operators';
import type { Filters, PermitActivity } from '../lib/types';
import { NewsletterSignup } from './NewsletterSignup';

type Props = {
  rows: PermitActivity[];
  filters: Filters;
  dateBounds: { minDate: string; maxDate: string };
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  onChange: (filters: Filters) => void;
  operatorColor?: (operator: string) => string;
  operatorView: OperatorView;
  onOperatorViewChange: (view: OperatorView) => void;
  /** Active query shown in the collapsed mobile bar. */
  summary?: string;
  /** Matching permits, shown on the mobile sheet's apply button. */
  resultCount?: number;
};

export function FilterRail({
  rows,
  filters,
  dateBounds,
  collapsed,
  onCollapsedChange,
  onChange,
  operatorColor,
  operatorView,
  onOperatorViewChange,
  summary,
  resultCount
}: Props) {
  // Below lg the expanded rail is a full-screen sheet; keep the page behind it from scrolling.
  useEffect(() => {
    if (collapsed || !window.matchMedia('(max-width: 1023px)').matches) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [collapsed]);
  const activeCount = filterChips(filters, dateBounds).length;

  const facet = (key: FacetKey, label: string, colorFor?: (value: string) => string | undefined) => (
    <MultiSelect
      label={label}
      options={facetOptions(rows, filters, key, operatorView)}
      selected={filters[key]}
      colorFor={colorFor}
      onChange={(values) => onChange({ ...filters, [key]: values })}
    />
  );

  return (
    <aside
      className={`flex min-h-0 flex-col border-line bg-ink lg:static lg:z-auto lg:h-full lg:border-b-0 lg:border-r lg:p-2.5 ${
        collapsed ? 'sticky top-0 z-40 border-b px-3 py-1.5' : 'fixed inset-0 z-[70]'
      }`}
      aria-label="Filters"
    >
      <div
        className={`flex items-center justify-between gap-2 ${
          collapsed ? 'lg:mb-2' : 'border-b border-line px-3 py-2.5 lg:mb-2 lg:border-b-0 lg:p-0'
        }`}
      >
        {!collapsed && (
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-50">Filters</h2>
            <p className="text-xs text-slate-500">Development scope by default</p>
          </div>
        )}
        {collapsed && (
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2 text-left lg:hidden"
            onClick={() => onCollapsedChange(false)}
            aria-label="Open filters"
          >
            <SlidersHorizontal size={14} className="shrink-0 text-slate-300" aria-hidden="true" />
            <h2 className="shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-50">
              Filters{activeCount ? ` (${activeCount})` : ''}
            </h2>
            <span className="truncate text-xs text-slate-400">{summary}</span>
          </button>
        )}
        <div className={`flex shrink-0 gap-2 ${collapsed ? 'lg:flex-col' : ''}`}>
          <button
            className={`icon-button ${collapsed ? 'hidden h-8 w-8 lg:inline-flex lg:h-9 lg:w-9' : ''}`}
            title="Reset filters"
            onClick={() => onChange(defaultFilters(dateBounds))}
            type="button"
          >
            <RotateCcw size={16} />
          </button>
          <button
            className={`icon-button border-slate-500 bg-panel/80 ${collapsed ? 'hidden h-8 w-8 lg:inline-flex lg:h-9 lg:w-9' : ''}`}
            title={collapsed ? 'Expand filters' : 'Close filters'}
            onClick={() => onCollapsedChange(!collapsed)}
            type="button"
          >
            {collapsed ? (
              <PanelLeftOpen size={16} />
            ) : (
              <>
                <X size={16} className="lg:hidden" />
                <PanelLeftClose size={16} className="hidden lg:block" />
              </>
            )}
          </button>
        </div>
      </div>

      {!collapsed && <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 lg:p-0 lg:pr-1">
        <FilterChips filters={filters} dateBounds={dateBounds} onChange={onChange} className="pb-1 lg:hidden" />
        <FilterSection title="Work Activity" defaultOpen>
          <FilterGroup
            options={WORK_ACTIVITY_GROUPS.map((item) => item.key)}
            selected={filters.workActivities}
            labelFor={(value) => workActivityLabel(value as WorkActivityGroup)}
            colorFor={(value) => workActivityTextColor(value as WorkActivityGroup)}
            onToggle={(value) => onChange({ ...filters, workActivities: toggleListValue(filters.workActivities, value) })}
          />
        </FilterSection>

        <FilterSection title="Functional Type" defaultOpen>
          <FilterGroup
            options={FUNCTIONAL_TYPE_GROUPS.map((item) => item.key)}
            selected={filters.functionalTypes}
            labelFor={(value) => functionalTypeLabel(value as FunctionalTypeGroup)}
            onToggle={(value) =>
              onChange({ ...filters, functionalTypes: toggleListValue(filters.functionalTypes, value) })
            }
          />
        </FilterSection>

        <FilterSection title="Well And Geography" defaultOpen>
          <OperatorViewToggle value={operatorView} onChange={onOperatorViewChange} />
          {facet('operators', 'Operator', operatorColor && ((value) => (hasOperatorColor(operatorColor, value) ? operatorColor(value) : undefined)))}
          {facet('fields', 'Field')}
          {facet('counties', 'County')}
          {facet('districts', 'District')}
        </FilterSection>

        <FilterSection
          title="Approval date"
          defaultOpen
          actions={<DateRangeChips filters={filters} dateBounds={dateBounds} onChange={onChange} />}
        >
          <InlineInput
            label="From"
            value={filters.startDate}
            min={dateBounds.minDate}
            max={dateBounds.maxDate}
            onChange={(value) => onChange({ ...filters, startDate: value })}
          />
          <InlineInput
            label="To"
            value={filters.endDate}
            min={dateBounds.minDate}
            max={dateBounds.maxDate}
            onChange={(value) => onChange({ ...filters, endDate: value })}
          />
        </FilterSection>

        <FilterSection title="Well Details">
          {facet('wellStatuses', 'Status')}
          <InlineSelect
            label="Direction"
            value={filters.directional}
            options={[
              ['all', 'All'],
              ['directional', 'Directional'],
              ['non_directional', 'Non-directional']
            ]}
            onChange={(value) => onChange({ ...filters, directional: value as Filters['directional'] })}
          />
        </FilterSection>

        <NewsletterSignup />
      </div>}
      {!collapsed && (
        <div className="flex gap-2 border-t border-line bg-ink p-3 lg:hidden">
          <button className="button secondary-button h-10 px-3" type="button" onClick={() => onChange(defaultFilters(dateBounds))}>
            Clear
          </button>
          <button className="button h-10 flex-1" type="button" onClick={() => onCollapsedChange(true)}>
            {resultCount == null ? 'Show results' : `Show ${resultCount.toLocaleString()} ${resultCount === 1 ? 'permit' : 'permits'}`}
          </button>
        </div>
      )}
    </aside>
  );
}

function FilterSection({
  title,
  defaultOpen,
  actions,
  children
}: {
  title: string;
  defaultOpen?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="border border-line bg-panel/30" open={defaultOpen}>
      <summary className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
        <span>{title}</span>
        {actions && <span onClick={(event) => event.preventDefault()}>{actions}</span>}
      </summary>
      <div className="space-y-1.5 border-t border-line p-2">{children}</div>
    </details>
  );
}

function FilterGroup({
  options,
  selected,
  labelFor,
  colorFor,
  onToggle
}: {
  options: string[];
  selected: string[];
  labelFor?: (value: string) => string;
  colorFor?: (value: string) => string;
  onToggle: (value: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 sm:grid-cols-3 lg:grid-cols-2">
      {options.map((option) => (
        <label key={option} className="flex items-center gap-1.5 text-sm text-slate-200">
          <input
            type="checkbox"
            className="h-4 w-4 accent-accent"
            checked={selected.includes(option)}
            onChange={() => onToggle(option)}
          />
          <span style={{ color: colorFor?.(option) }}>{labelFor?.(option) || option}</span>
        </label>
      ))}
    </div>
  );
}

function DateRangeChips({
  filters,
  dateBounds,
  onChange
}: {
  filters: Filters;
  dateBounds: { minDate: string; maxDate: string };
  onChange: (filters: Filters) => void;
}) {
  const setQuickRange = (days: number | 'all') => {
    if (!dateBounds.maxDate) return;
    if (days === 'all') {
      onChange({ ...filters, startDate: dateBounds.minDate, endDate: dateBounds.maxDate });
      return;
    }
    const startDate = shiftDate(dateBounds.maxDate, -(days - 1));
    onChange({
      ...filters,
      startDate: dateBounds.minDate && startDate < dateBounds.minDate ? dateBounds.minDate : startDate,
      endDate: dateBounds.maxDate
    });
  };

  return (
    <span className="inline-flex gap-1 normal-case tracking-normal">
      {[30, 60, 90].map((days) => (
        <button
          key={days}
          className="border border-line bg-ink px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 hover:border-accent hover:text-slate-50"
          type="button"
          onClick={() => setQuickRange(days)}
        >
          {days}D
        </button>
      ))}
      <button
        className="border border-line bg-ink px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 hover:border-accent hover:text-slate-50"
        type="button"
        onClick={() => setQuickRange('all')}
      >
        All
      </button>
    </span>
  );
}

function InlineSelect({
  label,
  options,
  value,
  onChange
}: {
  label: string;
  options: string[] | [string, string][];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="filter-row">
      <span>{label}</span>
      <select className="input compact-input" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">All</option>
        {options.map((option) => {
          const value = Array.isArray(option) ? option[0] : option;
          const label = Array.isArray(option) ? option[1] : option;
          return (
            <option key={value} value={value}>
              {label}
            </option>
          );
        })}
      </select>
    </label>
  );
}

function shiftDate(dateText: string, days: number) {
  const date = new Date(`${dateText}T00:00:00`);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function InlineInput({
  label,
  value,
  min,
  max,
  onChange
}: {
  label: string;
  value: string;
  min: string;
  max: string;
  onChange: (value: string) => void;
}) {
  const openPicker = (input: HTMLInputElement) => {
    const dateInput = input as HTMLInputElement & { showPicker?: () => void };
    try {
      dateInput.showPicker?.();
    } catch {
      // Browsers only allow showPicker during direct user activation; the native input still works.
    }
  };
  return (
    <label className="filter-row">
      <span>{label}</span>
      <input
        className="input compact-input"
        type="date"
        min={min}
        max={max}
        value={value}
        onClick={(event) => openPicker(event.currentTarget)}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function OperatorViewToggle({ value, onChange }: { value: OperatorView; onChange: (view: OperatorView) => void }) {
  const options: Array<[OperatorView, string]> = [
    ['parent', 'Parent company'],
    ['operator', 'Operator']
  ];
  return (
    <div className="grid grid-cols-2 border border-line text-xs" role="group" aria-label="Operator grouping">
      {options.map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          title={key === 'parent' ? 'Roll operator entities up to their parent company, e.g. Aera, Berry and THUMS into California Resources Corp.' : 'CalGEM operator names as filed'}
          className={`px-2 py-1.5 font-semibold transition ${value === key ? 'bg-slate-50 text-panel' : 'bg-panel text-slate-500 hover:text-slate-200'}`}
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
