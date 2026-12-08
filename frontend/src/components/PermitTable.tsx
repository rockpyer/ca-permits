import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type VisibilityState } from '@tanstack/react-table';
import { ChevronDown, ChevronUp, Columns3, Download } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  functionalTypeGroup,
  functionalTypeLabel,
  noticeType,
  sourceType,
  workActivityGroup,
  workActivityLabel
} from '../lib/grouping';
import { buildPermitCsv } from '../lib/csvExport';
import { rowOperatorDisplayName } from '../lib/operators';
import { permitDate } from '../lib/permitDates';
import type { PermitActivity } from '../lib/types';

type Props = {
  rows: PermitActivity[];
  selected: PermitActivity | null;
  onSelect: (row: PermitActivity) => void;
  onClearFilters?: () => void;
};

const COLUMN_STORAGE_KEY = 'permit-table-columns';
// Phones start with the columns that fit; desktop starts with everything. A reader's own choice is saved.
const MOBILE_HIDDEN: VisibilityState = { activity_detail: false, functional_type: false, source_type: false, field_name: false };

function initialVisibility(): VisibilityState {
  if (typeof window === 'undefined') return {};
  try {
    const saved = window.localStorage.getItem(COLUMN_STORAGE_KEY);
    if (saved) return JSON.parse(saved) as VisibilityState;
  } catch {
    // Storage blocked or bad JSON: fall back to the default.
  }
  return defaultVisibility();
}

function defaultVisibility(): VisibilityState {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches ? { ...MOBILE_HIDDEN } : {};
}

const columns: ColumnDef<PermitActivity>[] = [
  {
    accessorKey: 'notice_date_determination',
    header: 'Determination',
    cell: ({ row }) => formatCompactDate(permitDate(row.original))
  },
  {
    id: 'work_activity',
    header: 'Work',
    cell: ({ row }) => workActivityLabel(workActivityGroup(row.original))
  },
  {
    id: 'activity_detail',
    header: 'Activity Detail',
    cell: ({ row }) => noticeType(row.original)
  },
  {
    id: 'functional_type',
    header: 'Functional Type',
    cell: ({ row }) => functionalTypeLabel(functionalTypeGroup(row.original))
  },
  {
    id: 'source_type',
    header: 'Source Type',
    cell: ({ row }) => sourceType(row.original)
  },
  {
    id: 'operator',
    header: 'Operator',
    cell: ({ row }) => rowOperatorDisplayName(row.original)
  },
  { accessorKey: 'field_name', header: 'Field' },
  {
    accessorKey: 'api_display',
    header: 'API',
    cell: ({ row }) =>
      row.original.api_10 ? (
        <a
          className="text-accent hover:underline"
          href={`https://wellstar-public.conservation.ca.gov/Well/Well/Detail?api=${row.original.api_10}`}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => event.stopPropagation()}
        >
          {row.original.api_display || row.original.api_10}
        </a>
      ) : (
        row.original.api_display || '—'
      )
  }
];

export function PermitTable({ rows, selected, onSelect, onClearFilters }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(initialVisibility);
  const table = useReactTable({
    data: rows,
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: (updater) => {
      setColumnVisibility((current) => {
        const next = typeof updater === 'function' ? updater(current) : updater;
        try {
          window.localStorage.setItem(COLUMN_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Not saved; the choice still applies for this visit.
        }
        return next;
      });
    },
    getCoreRowModel: getCoreRowModel()
  });
  const resetColumns = () => {
    try {
      window.localStorage.removeItem(COLUMN_STORAGE_KEY);
    } catch {
      // Ignore.
    }
    setColumnVisibility(defaultVisibility());
  };

  return (
    <div className="border border-line bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-300">Permit Records</h2>
          <p className="text-[11px] text-slate-500">
            {expanded ? `${rows.length.toLocaleString()} filtered records` : `Previewing ${Math.min(rows.length, 11).toLocaleString()} of ${rows.length.toLocaleString()} records`}
          </p>
        </div>
        <div className="flex gap-2">
          <ColumnPicker table={table} onReset={resetColumns} />
          <button className="button secondary-button h-8 px-2 text-xs" type="button" onClick={() => exportCsv(rows)}>
            <Download size={14} />
            CSV
          </button>
          <button className="button h-8 px-3 text-xs" type="button" onClick={() => setExpanded((value) => !value)}>
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            {expanded ? 'Compact' : 'Expand'}
          </button>
        </div>
      </div>
      <div className={`permit-table overflow-auto ${expanded ? 'max-h-[590px]' : 'max-h-[350px]'}`}>
        <table className="min-w-full text-left text-xs">
          <thead className="sticky top-0 z-10 bg-ink text-[10px] uppercase tracking-wide text-slate-400">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <th key={header.id} className="border-b border-line px-2 py-2 font-semibold">
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.original.source_key}
                className={`cursor-pointer border-b border-line/70 text-slate-200 hover:bg-slate-900/60 ${
                  selected?.source_key === row.original.source_key ? 'bg-accent/10' : ''
                }`}
                onClick={() => onSelect(row.original)}
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="max-w-[190px] truncate px-2 py-1.5">
                    {flexRender(cell.column.columnDef.cell, cell.getContext()) || '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <div className="flex flex-wrap items-center gap-3 p-6 text-sm text-slate-400">
            <span>No permits match the current filters.</span>
            {onClearFilters && (
              <button type="button" className="font-semibold text-accent hover:underline" onClick={onClearFilters}>
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

type PermitTableInstance = ReturnType<typeof useReactTable<PermitActivity>>;

function ColumnPicker({ table, onReset }: { table: PermitTableInstance; onReset: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const columnsList = table.getAllLeafColumns();
  const shown = columnsList.filter((column) => column.getIsVisible()).length;

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        className="button secondary-button h-8 px-2 text-xs"
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((value) => !value)}
      >
        <Columns3 size={14} />
        Columns
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-56 border border-line bg-ink p-2 text-xs shadow-lg" role="group" aria-label="Visible columns">
          <div className="mb-1.5 flex items-center justify-between px-1 text-slate-500">
            <span>
              Showing {shown} of {columnsList.length}
            </span>
            <button type="button" className="font-semibold text-accent hover:underline" onClick={onReset}>
              Reset
            </button>
          </div>
          {columnsList.map((column) => {
            const visible = column.getIsVisible();
            // Keep at least one column on screen.
            const locked = visible && shown === 1;
            return (
              <label key={column.id} className={`flex items-center gap-2 px-1 py-1 text-slate-200 ${locked ? 'opacity-60' : 'cursor-pointer hover:bg-panel'}`}>
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-accent"
                  checked={visible}
                  disabled={locked}
                  onChange={column.getToggleVisibilityHandler()}
                />
                {String(column.columnDef.header)}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

function exportCsv(rows: PermitActivity[]) {
  const csv = buildPermitCsv(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `california-well-permits-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function formatCompactDate(value: string | null) {
  if (!value) return '—';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date);
}
