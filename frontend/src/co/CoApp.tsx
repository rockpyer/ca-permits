import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CompactChartTooltip } from '../components/CompactChartTooltip';
import { MultiSelect } from '../components/MultiSelect';
import { NewsletterSignup } from '../components/NewsletterSignup';
import { CHART } from '../lib/palette';
import { dateRange, downloadCsv, longDate, monthLabel, shortDate } from '../state/format';
import { daysBetween, reportPeriod, withNames, type Period } from '../state/stats';
import {
  CategoryPanel,
  CsvButton,
  DataTable,
  Drawer,
  ExternalAnchor,
  FilterRail,
  Panel,
  SegmentedToggle,
  StackedColumnsPanel,
  StatePage,
  SummaryTiles,
  type Column,
  type Stage
} from '../state/ui';
import { chartFilter } from '../state/table';
import type { MapPoint } from '../state/StateMap';
import { loadCoData, locationUrl, scoutCardUrl } from './data';
import { LIFECYCLE_COLORS, LIFECYCLE_LABELS, LIFECYCLES, approvalToSpudDays, isPlannedSpud, lifecycle, wellStatusLabel } from './lifecycle';
import { NAMED_PARENT_COLORS, PARENT_MEMBERS, operatorDisplayName, operatorFor, type OperatorView } from './operators';
import {
  applyCoFilters,
  approvalsByStatus,
  categoryByLifecycle,
  companyColors,
  countBetween,
  countBy,
  defaultCoFilters,
  expirationsByMonth,
  expiringWithin,
  filterSpuds,
  filterUndrilled,
  formationOf,
  inventoryByApprovalQuarter,
  latestPerWell,
  monthsBetween,
  operatorScorecard,
  rigsIn,
  spudsByCompany,
  spudsPerRigWeek,
  summarize,
  type ScorecardRow
} from './summary';
import type { CoFilters, CoMeta, CoPermit, CoSpud, CoUndrilled, RigWeek } from './types';

const StateMap = lazy(() => import('../state/StateMap').then((module) => ({ default: module.StateMap })));
const STAGES: Stage[] = LIFECYCLES.map((key) => ({ key, label: LIFECYCLE_LABELS[key], color: LIFECYCLE_COLORS[key] }));
const LABEL_COLORS = Object.fromEntries(STAGES.map((stage) => [stage.label, stage.color]));
// Colorado's state line, for the initial map view.
const COLORADO_BOUNDS: [[number, number], [number, number]] = [
  [-109.06, 36.99],
  [-102.04, 41.0]
];

export function CoApp() {
  const [rows, setRows] = useState<CoPermit[]>([]);
  const [spuds, setSpuds] = useState<CoSpud[]>([]);
  const [undrilled, setUndrilled] = useState<CoUndrilled[]>([]);
  const [rigWeeks, setRigWeeks] = useState<RigWeek[] | null>(null);
  const [meta, setMeta] = useState<CoMeta | null>(null);
  const [filters, setFilters] = useState<CoFilters>(() => defaultCoFilters({ minDate: '', maxDate: '' }));
  const [step, setStep] = useState<Period>('week');
  const [view, setView] = useState<OperatorView>('parent');
  const [selected, setSelected] = useState<CoPermit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.title = 'Colorado well permits and drilling (draft) | WellerTracker';
    loadCoData()
      .then(({ permits, spuds: loadedSpuds, undrilled: loadedUndrilled, rigWeeks: loadedRigs, meta: loaded }) => {
        setRows(permits);
        setSpuds(loadedSpuds);
        setUndrilled(loadedUndrilled);
        setRigWeeks(loadedRigs);
        setMeta(loaded);
        setFilters(defaultCoFilters(loaded.dateBounds));
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Unable to load data'))
      .finally(() => setLoading(false));
  }, []);

  const asOf = meta?.checkedDate || meta?.dateBounds.maxDate || '';
  const filtered = useMemo(() => applyCoFilters(rows, filters, view, asOf), [rows, filters, view, asOf]);
  const summary = useMemo(() => summarize(filtered, asOf), [filtered, asOf]);
  const filteredSpuds = useMemo(() => filterSpuds(spuds, filters, view), [spuds, filters, view]);
  const filteredUndrilled = useMemo(() => filterUndrilled(undrilled, filters, view), [undrilled, filters, view]);
  const months = monthsBetween(filters.startDate, filters.endDate);
  // Weekly and monthly figures stop at the last complete day the ingest saw, as the weekly email does.
  const rangeStart = filters.startDate || '2026-01-01';
  const rangeEnd = filters.endDate || rangeStart;
  const latest = useMemo(() => reportPeriod(step, rangeStart, rangeEnd, asOf), [step, rangeStart, rangeEnd, asOf]);
  const scorecard = useMemo(() => operatorScorecard(filtered, filteredSpuds, filteredUndrilled, view, months, latest), [filtered, filteredSpuds, filteredUndrilled, view, months, latest]);
  const colors = useMemo(() => companyColors(spuds), [spuds]);
  const byCompany = useMemo(() => spudsByCompany(step, filteredSpuds, colors, rigWeeks, filters.startDate, latest.end), [step, filteredSpuds, colors, rigWeeks, filters.startDate, latest]);
  const statewide = !filters.operators.length && !filters.counties.length;
  const pace = useMemo(() => spudsPerRigWeek(spuds, rigWeeks, filters.startDate, reportPeriod('week', rangeStart, rangeEnd, asOf).end), [spuds, rigWeeks, filters.startDate, rangeStart, rangeEnd, asOf]);
  const operatorNames = useMemo(() => [...spuds, ...undrilled].map((row) => operatorFor(row.operator_name, view)), [spuds, undrilled, view]);
  // Status charts and the map count each well once; approval counts keep every permit.
  const wells = useMemo(() => latestPerWell(filtered), [filtered]);
  const points = useMemo(() => mapPoints(wells, asOf), [wells, asOf]);
  // Leave out statuses that no loaded permit has.
  const stages = useMemo(() => {
    const present = new Set<string>(rows.map((row) => lifecycle(row, asOf)));
    return STAGES.filter((stage) => present.has(stage.key));
  }, [rows, asOf]);
  const historyStart = meta?.historyStart || meta?.dateBounds.minDate || '';
  // Chart titles carry the period they cover: the filter dates, or the check date for today's inventory.
  const period = dateRange(filters.startDate, filters.endDate);
  const during = period ? `, ${period}` : '';
  const stepPeriod = filters.startDate ? `, ${dateRange(filters.startDate, latest.end)}` : '';
  const Step = step === 'week' ? 'Weekly' : 'Monthly';
  const stepNote = step === 'week' ? `Weeks start Monday${latest.whole ? '; a week still in progress is left out' : ''}.` : latest.partial ? `${monthLabel(latest.end.slice(0, 7), true)} runs through ${shortDate(latest.end)}.` : '';
  const stepAxis = { xKey: 'week', xFormat: (value: string) => (step === 'week' ? shortDate(value) : monthLabel(value)), labelFormat: (value: string) => (step === 'week' ? `Week of ${longDate(value)}` : monthLabel(value, true)) };
  const stepToggle = (
    <SegmentedToggle
      label="Report by week or month"
      value={step}
      onChange={setStep}
      options={[
        ['week', 'Weekly'],
        ['month', 'Monthly']
      ]}
    />
  );
  const current = asOf ? `, as of ${longDate(asOf)}` : '';
  // Clicking a status, operator, county or formation in a chart toggles that page filter.
  const byStatus = chartFilter(filters, setFilters, 'lifecycles');
  const byOperator = chartFilter(filters, setFilters, 'operators');

  return (
    <StatePage
      contentId="co-content"
      title={['Colorado', 'well permits and drilling']}
      subtitle="Approved ECMC drilling permits (Form 2), statewide spuds, and the undrilled permit inventory."
      asOf={asOf}
      loading={loading}
      error={error}
      rail={<CoFilterRail rows={rows} extraOperators={operatorNames} filters={filters} view={view} asOf={asOf} bounds={meta?.dateBounds} onChange={setFilters} onViewChange={setView} />}
      footerCount={`${filtered.length.toLocaleString()} filtered permits from ${rows.length.toLocaleString()} loaded`}
      disclaimer="Independent service by Ryan Weller, not affiliated with or endorsed by the Colorado Energy & Carbon Management Commission. ECMC records remain the system of record."
      contactSubject="Colorado well permit activity"
      links={[
        ['/', 'All states'],
        ['/ca', 'California'],
        ['/wy', 'Wyoming']
      ]}
      drawer={selected && <CoDrawer row={selected} asOf={asOf} onClose={() => setSelected(null)} />}
    >
      <PipelineStrip step={step} toggle={stepToggle} latest={latest} range={period} permits={filtered} summary={summary} spuds={filteredSpuds} undrilled={filteredUndrilled} asOf={asOf} historyStart={historyStart} rigWeeks={rigWeeks} />
      <StackedColumnsPanel
        title={`${Step} spuds by parent company and Colorado rig count${stepPeriod}`}
        subtitle={[
          stepNote,
          statewide ? pace !== null && `Statewide, operators spudded ${(step === 'week' ? pace : (pace * 30.44) / 7).toFixed(1)} wells per rig per ${step} in this range.` : 'The rig count is statewide.',
          step === 'month' && 'Monthly rigs are the average of weekly counts.'
        ]
          .filter(Boolean)
          .join(' ')}
        controls={stepToggle}
        data={byCompany.rows}
        stages={byCompany.stages}
        rigs={rigWeeks ? 'Colorado rigs, Baker Hughes' : undefined}
        height={300}
        {...stepAxis}
      />
      <StackedColumnsPanel
        title={`${Step} approved Form 2 permits by current status${stepPeriod}`}
        subtitle={`${stepNote} Status is today's, so older permits show more spudded wells. Counts every approval.`.trim()}
        controls={stepToggle}
        data={approvalsByStatus(step, filtered, asOf, filters.startDate, latest.end)}
        stages={stages}
        stageFilter={byStatus}
        {...stepAxis}
      />
      <section className="grid grid-cols-1 gap-3 xl:grid-cols-2" aria-label="Map and operators">
        <Suspense fallback={<div className="h-[400px] border border-line bg-panel sm:h-[490px]" aria-label="Loading map" />}>
          <StateMap
            title={`Permitted well locations by status${during}`}
            subtitle={`Surface locations of wells permitted in the period, colored by status${current}.`}
            ariaLabel="Map of approved Colorado permits"
            bounds={COLORADO_BOUNDS}
            points={points}
            legend={stages}
            legendFilter={byStatus}
            selectedKey={selected?.source_key ?? null}
            onSelect={(key) => setSelected(filtered.find((row) => row.source_key === key) ?? null)}
          />
        </Suspense>
        <CategoryPanel
          title={`Permitted wells by ${view === 'parent' ? 'parent company' : 'operator'} and status${during}`}
          subtitle={`Each well counts once. ${view === 'parent' ? 'Operators roll up to their current parent (draft table, see notes).' : 'ECMC operator of record.'}`}
          data={categoryByLifecycle(wells, asOf, (row) => operatorFor(row.operator_name, view), 10)}
          stages={stages}
          nameColor={(name) => NAMED_PARENT_COLORS[name]}
          stageFilter={byStatus}
          nameFilter={byOperator}
        />
      </section>
      <section className="grid grid-cols-1 gap-3 xl:grid-cols-2" aria-label="Undrilled inventory">
        <StackedColumnsPanel
          title={`Undrilled permits by approval quarter${current}`}
          subtitle="Every approved permit ECMC lists as not yet drilled, by when it was approved."
          data={inventoryByApprovalQuarter(filteredUndrilled, asOf)}
          xKey="quarter"
          height={220}
          stages={[
            { key: 'current', label: 'Not expired', color: LIFECYCLE_COLORS.not_spudded },
            { key: 'pastExpiration', label: 'Past expiration date', color: LIFECYCLE_COLORS.expired }
          ]}
        />
        <ExpirationPanel rows={filteredUndrilled} asOf={asOf} />
      </section>
      <ScorecardPanel rows={scorecard} view={view} months={months} period={period} step={step} latest={latest} />
      <section className="grid grid-cols-1 gap-3 xl:grid-cols-2" aria-label="Counties and formations">
        <CategoryPanel
          title={`Permitted wells by county and status${during}`}
          data={categoryByLifecycle(wells, asOf, (row) => row.county || 'Unknown', 8)}
          stages={stages}
          stageFilter={byStatus}
          nameFilter={chartFilter(filters, setFilters, 'counties')}
        />
        <CategoryPanel
          title={`Permitted wells by objective formation and status${during}`}
          data={categoryByLifecycle(wells, asOf, formationOf, 8)}
          stages={stages}
          stageFilter={byStatus}
          nameFilter={chartFilter(filters, setFilters, 'formations')}
        />
      </section>
      <Panel title="Permit records" subtitle="Newest approval first. Select a row for detail and ECMC links.">
        <CsvButton onClick={() => exportCsv(filtered, asOf)} />
        <DataTable rows={filtered} columns={tableColumns(asOf)} rowKey={(row) => row.source_key} selectedKey={selected?.source_key} onSelect={setSelected} />
      </Panel>
      <Notes meta={meta} />
    </StatePage>
  );
}

function CoFilterRail({
  rows,
  extraOperators,
  filters,
  view,
  asOf,
  bounds,
  onChange,
  onViewChange
}: {
  rows: CoPermit[];
  extraOperators: string[];
  filters: CoFilters;
  view: OperatorView;
  asOf: string;
  bounds?: { minDate: string; maxDate: string };
  onChange: (filters: CoFilters) => void;
  onViewChange: (view: OperatorView) => void;
}) {
  // Each list counts permits under the other active filters.
  const options = (key: keyof CoFilters, value: (row: CoPermit) => string) => countBy(applyCoFilters(rows, filters, view, asOf, key), value);
  const set = (patch: Partial<CoFilters>) => onChange({ ...filters, ...patch });
  const active = (['operators', 'counties', 'formations', 'permitTypes', 'lifecycles'] as const).filter((key) => filters[key].length).length;

  return (
    <FilterRail
      startDate={filters.startDate}
      endDate={filters.endDate}
      bounds={bounds}
      activeCount={active}
      onDates={set}
      onReset={bounds ? () => onChange(defaultCoFilters(bounds)) : undefined}
      note="Counts are approved permits in the date range. Operator, county and permit type also filter spuds and the undrilled inventory; formation and status apply to permits only."
    >
      <fieldset>
        <legend className="filter-label">Operator grouping</legend>
        <SegmentedToggle
          className="mt-1 grid w-full grid-cols-2"
          label="Operator grouping"
          value={view}
          onChange={(value) => {
            onViewChange(value);
            set({ operators: [] });
          }}
          options={[
            ['parent', 'Parent company'],
            ['operator', 'Operator']
          ]}
        />
      </fieldset>
      <MultiSelect
        label={view === 'parent' ? 'Parent company' : 'Operator'}
        options={withNames(options('operators', (row) => operatorFor(row.operator_name, view)), extraOperators)}
        selected={filters.operators}
        onChange={(operators) => set({ operators })}
      />
      <MultiSelect label="County" options={options('counties', (row) => row.county || 'Unknown')} selected={filters.counties} onChange={(counties) => set({ counties })} />
      <MultiSelect label="Objective formation" options={options('formations', formationOf)} selected={filters.formations} onChange={(formations) => set({ formations })} />
      <MultiSelect label="Permit type" options={options('permitTypes', (row) => row.permit_type || 'Unknown')} selected={filters.permitTypes} onChange={(permitTypes) => set({ permitTypes })} />
      <MultiSelect
        label="Current status"
        options={options('lifecycles', (row) => LIFECYCLE_LABELS[lifecycle(row, asOf)])}
        selected={filters.lifecycles}
        onChange={(lifecycles) => set({ lifecycles })}
        colorFor={(value) => LABEL_COLORS[value]}
      />
      <NewsletterSignup list="co" />
    </FilterRail>
  );
}

type LatestPeriod = ReturnType<typeof reportPeriod>;

function PipelineStrip({
  step,
  toggle,
  latest,
  range,
  permits,
  summary,
  spuds,
  undrilled,
  asOf,
  historyStart,
  rigWeeks
}: {
  step: Period;
  toggle: ReactNode;
  latest: LatestPeriod;
  range: string;
  permits: CoPermit[];
  summary: ReturnType<typeof summarize>;
  spuds: CoSpud[];
  undrilled: CoUndrilled[];
  asOf: string;
  historyStart: string;
  rigWeeks: RigWeek[] | null;
}) {
  const approvals = permits.map((row) => row.approved_date);
  const spudDates = spuds.map((row) => row.spud_date);
  const rigs = rigsIn(step, rigWeeks, latest.start, latest.end);
  const priorRigs = rigsIn(step, rigWeeks, latest.prevStart, latest.prevEnd);
  const pastExpiration = undrilled.filter((row) => row.permit_expiration_date && row.permit_expiration_date < asOf).length;
  const prior = step === 'week' ? 'Prior week' : monthLabel(latest.prevStart.slice(0, 7), true);
  const counts = (dates: Array<string | null>) => `${latest.hasPrior ? `${prior}: ${countBetween(dates, latest.prevStart, latest.prevEnd)}. ` : ''}Full range: ${dates.length.toLocaleString()}`;
  return (
    <SummaryTiles
      label="Permit and drilling summary"
      header={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {toggle}
          <span>
            {!latest.whole ? 'Selected dates' : step === 'week' ? 'Latest full week' : latest.partial ? 'Month to date' : 'Latest month'}:{' '}
            <span className="font-semibold text-slate-200">{dateRange(latest.start, latest.end)}</span>. Full range: {range}.
          </span>
        </div>
      }
      tiles={[
        ['Approved permits', countBetween(approvals, latest.start, latest.end).toLocaleString(), counts(approvals)],
        ['Spuds', countBetween(spudDates, latest.start, latest.end).toLocaleString(), counts(spudDates)],
        ['Colorado rigs', rigs === null ? '–' : String(rigs), rigs === null ? 'Rig count unavailable' : `${latest.hasPrior ? `${prior}: ${priorRigs ?? '–'}. ` : ''}Baker Hughes${step === 'month' ? ', average of weeks' : ''}`],
        ['Undrilled inventory', undrilled.length.toLocaleString(), pastExpiration ? `As of ${shortDate(asOf)}, any approval date; ${pastExpiration} past expiration` : `As of ${shortDate(asOf)}, any approval date`],
        ['Expiring within 90 days', expiringWithin(undrilled, asOf, 90).toLocaleString(), `Undrilled permits, as of ${shortDate(asOf)}`],
        ['Median days to spud', summary.medianDaysToSpud === null ? '–' : String(summary.medianDaysToSpud), `Permits approved since ${historyStart ? shortDate(historyStart) : 'the history start'}`]
      ]}
    />
  );
}

function ScorecardPanel({
  rows,
  view,
  months,
  period,
  step,
  latest
}: {
  rows: ScorecardRow[];
  view: OperatorView;
  months: number;
  period: string;
  step: Period;
  latest: LatestPeriod;
}) {
  const span = (start: string, end: string) => (step === 'week' || (latest.partial && start === latest.start) ? `${shortDate(start)} – ${start.slice(0, 7) === end.slice(0, 7) ? Number(end.slice(8)) : shortDate(end)}` : monthLabel(start.slice(0, 7)));
  const columns: Column<ScorecardRow>[] = [
    { label: view === 'parent' ? 'Parent company' : 'Operator', value: (row) => row.name, color: (row) => NAMED_PARENT_COLORS[row.name] },
    { label: 'Approved', value: (row) => row.approvals || '–', sortValue: (row) => row.approvals, numeric: true },
    { label: `Spuds, ${span(latest.start, latest.end)}`, value: (row) => row.latestSpuds || '–', sortValue: (row) => row.latestSpuds, numeric: true },
    ...(latest.hasPrior
      ? [{ label: `Spuds, ${span(latest.prevStart, latest.prevEnd)}`, value: (row: ScorecardRow) => row.priorSpuds || '–', sortValue: (row: ScorecardRow) => row.priorSpuds, numeric: true }]
      : []),
    { label: 'Spuds, all', value: (row) => row.spuds || '–', sortValue: (row) => row.spuds, numeric: true },
    { label: 'Spuds / month', value: (row) => (row.spuds ? row.spudsPerMonth.toFixed(1) : '–'), sortValue: (row) => row.spudsPerMonth, numeric: true },
    { label: 'Undrilled', value: (row) => row.inventory || '–', sortValue: (row) => row.inventory, numeric: true },
    {
      label: 'Months left',
      value: (row) => (row.monthsOfInventory === null ? (row.inventory ? 'No spuds' : '–') : row.monthsOfInventory.toFixed(1)),
      sortValue: (row) => row.monthsOfInventory,
      numeric: true
    }
  ];
  return (
    <Panel
      title={`${view === 'parent' ? 'Parent company' : 'Operator'} permits, spuds, and undrilled inventory${period ? `, ${period}` : ''}`}
      subtitle={`Approvals and spuds in the date range (${months.toFixed(1)} months). Undrilled is today's permit inventory. Months left = undrilled ÷ spuds per month in the range.`}
    >
      <DataTable rows={rows} columns={columns} rowKey={(row) => row.name} initial={12} step={1000} />
    </Panel>
  );
}

function ExpirationPanel({ rows, asOf }: { rows: CoUndrilled[]; asOf: string }) {
  const data = useMemo(() => expirationsByMonth(rows, asOf), [rows, asOf]);
  const lifetimes = rows.map((row) => daysBetween(row.approved_date, row.permit_expiration_date)).filter((days): days is number => days !== null);
  const shortest = lifetimes.length ? Math.min(...lifetimes) : null;
  const longest = lifetimes.length ? Math.max(...lifetimes) : null;
  return (
    <Panel
      title={`Undrilled permits by expiration month${asOf ? `, as of ${longDate(asOf)}` : ''}`}
      subtitle={
        shortest === null
          ? 'No undrilled permits with an expiration date in the current filter.'
          : `Time from approval to expiration ranges from ${shortest.toLocaleString()} to ${longest?.toLocaleString()} days, so the term is not fixed.`
      }
    >
      <div className="h-[220px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="month" tick={{ fill: CHART.axis, fontSize: 10 }} />
            <YAxis allowDecimals={false} tick={{ fill: CHART.axis, fontSize: 10 }} />
            <Tooltip content={<CompactChartTooltip />} cursor={{ fill: CHART.cursorFill }} />
            <Bar dataKey="count" name="Undrilled permits" fill={LIFECYCLE_COLORS.not_spudded} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

function mapPoints(rows: CoPermit[], asOf: string): MapPoint[] {
  return rows.map((row) => {
    const stage = lifecycle(row, asOf);
    return {
      key: row.source_key,
      latitude: row.latitude,
      longitude: row.longitude,
      color: LIFECYCLE_COLORS[stage],
      stage,
      title: row.well_name || row.api_display || '',
      detail: `${operatorDisplayName(row.operator_name)} · ${LIFECYCLE_LABELS[stage]} · approved ${row.approved_date || ''}`
    };
  });
}

function tableColumns(asOf: string): Column<CoPermit>[] {
  return [
    { label: 'Approved', value: (row) => row.approved_date },
    { label: 'Type', value: (row) => row.permit_type },
    { label: 'Operator', value: (row) => operatorDisplayName(row.operator_name) },
    { label: 'Well', value: (row) => row.well_name },
    { label: 'API', value: (row) => row.api_display },
    { label: 'County', value: (row) => row.county },
    { label: 'Formation', value: (row) => row.objective_formation },
    { label: 'Proposed TD', value: (row) => row.proposed_td, numeric: true },
    { label: 'Status', value: (row) => LIFECYCLE_LABELS[lifecycle(row, asOf)] },
    { label: 'Spud', value: (row) => row.spud_date },
    { label: 'Expires', value: (row) => row.permit_expiration_date }
  ];
}

function exportCsv(rows: CoPermit[], asOf: string) {
  const columns = tableColumns(asOf);
  downloadCsv(
    `colorado-permits-${asOf}.csv`,
    [...columns.map((column) => column.label), 'Well status code', 'Scout card'],
    rows.map((row) => [...columns.map((column) => column.value(row)), row.well_status, scoutCardUrl(row)])
  );
}

function CoDrawer({ row, asOf, onClose }: { row: CoPermit; asOf: string; onClose: () => void }) {
  const scout = scoutCardUrl(row);
  const location = locationUrl(row);
  const lag = approvalToSpudDays(row, asOf);
  const sections: Array<[string, Array<[string, ReactNode]>]> = [
    [
      'Permit',
      [
        ['API', scout ? <ExternalAnchor href={scout}>{row.api_display}</ExternalAnchor> : row.api_display],
        ['Type', row.permit_type],
        ['Approved', row.approved_date],
        ['Expires', row.permit_expiration_date || (row.undrilled_permit ? 'Not listed' : 'Not in undrilled layer')],
        ['Objective formation', row.objective_formation],
        ['Proposed TD', row.proposed_td?.toLocaleString()]
      ]
    ],
    [
      'Location',
      [
        ['Location', location ? <ExternalAnchor href={location}>{row.location_name || row.location_id}</ExternalAnchor> : row.location_name],
        ['Form 2A approved', row.form2a_approved_date],
        ['County', row.county],
        ['Field', row.field_name],
        ['Legal', [row.qtr_qtr, row.section, row.township, row.range].filter(Boolean).join(' ')],
        ['Lat / Long', row.latitude !== null ? `${row.latitude}, ${row.longitude}` : null]
      ]
    ],
    [
      'Well today',
      [
        ['Status', LIFECYCLE_LABELS[lifecycle(row, asOf)]],
        ['ECMC status', wellStatusLabel(row.well_status)],
        ['Status date', row.well_status_date],
        [isPlannedSpud(row, asOf) ? 'Planned spud' : 'Spud', row.spud_date],
        ['Days first approval to spud', lag ?? null],
        ['Measured depth', row.max_md?.toLocaleString()],
        ['True vertical depth', row.max_tvd?.toLocaleString()],
        ['Current operator', row.current_operator]
      ]
    ]
  ];
  return <Drawer title={row.well_name} subtitle={operatorDisplayName(row.operator_name)} sections={sections} onClose={onClose} />;
}

function Notes({ meta }: { meta: CoMeta | null }) {
  return (
    <Panel title="Sources and definitions">
      <div className="grid gap-4 text-xs leading-5 text-slate-400 md:grid-cols-2">
        <div className="space-y-2">
          <p>
            Permits are ECMC <ExternalAnchor href="https://ecmc.state.co.us/permits/?t=1">approved Permits to Drill (Form 2)</ExternalAnchor>, loaded from{' '}
            {meta?.dateBounds.minDate ? longDate(meta.dateBounds.minDate) : 'the history start'} forward. ECMC lists only the last 12 months, so the weekly ingest
            keeps every permit it has seen.
          </p>
          <p>
            Status, spud date and drilled depth come from ECMC&apos;s{' '}
            <ExternalAnchor href="https://ecmc.state.co.us/documents/data/downloads/gis/WELLS_SHP.ZIP">wells layer</ExternalAnchor>. Expiration dates come from the{' '}
            <ExternalAnchor href="https://ecmc.state.co.us/documents/data/downloads/gis/PERMITS_SHP.ZIP">undrilled permit layer</ExternalAnchor>, which drops a permit
            once the well is drilled.
          </p>
          <p>
            Spuds are every Colorado well with a spud date in the range, from the wells layer, whether or not its permit is loaded here. Days to spud only covers
            permits approved since the history start, so it leaves out slower permits until more history builds up. Rig counts are Baker Hughes weekly oil and gas
            rigs for Colorado.
          </p>
          <p>
            &ldquo;{LIFECYCLE_LABELS.spudded}&rdquo; means ECMC lists the well as started, whether or not it is finished. ECMC keeps a well{' '}
            <ExternalAnchor href="https://ecmc.colorado.gov/data-dashboard">coded &ldquo;Drilling&rdquo; (DG)</ExternalAnchor> until the operator files a completion
            report, often two to three months after the spud, so that code is not used as a count of wells drilling now. Weekly spuds and the rig count show current
            activity. One rig can spud several wells on a pad within days, so a single week can run above the rig count.
          </p>
          <p>
            A spud date after the day ECMC was checked, or on a well ECMC still lists as permitted, is a notice. Those wells stay under &ldquo;Not spudded&rdquo; and out of
            the spud counts.
          </p>
          <p>&ldquo;Existing wellbore&rdquo; means the well was spudded more than 90 days before its first approval here, as with recompletes and sidetracks.</p>
        </div>
        <div className="space-y-2">
          <p>Draft parent-company table:</p>
          <ul className="list-disc space-y-1 pl-4">
            {PARENT_MEMBERS.map(([parent, members]) => (
              <li key={parent}>
                <span className="font-semibold text-slate-300">{parent}</span>: {members.join(', ')}
              </li>
            ))}
          </ul>
          <p>Development plans (OGDPs) and location approvals (Form 2A) usually precede Form 2 approval by months and are not shown yet.</p>
        </div>
      </div>
    </Panel>
  );
}
