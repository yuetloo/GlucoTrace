import React, { useMemo, useState } from 'react';
import { Copy, Pencil, Search, Trash2 } from 'lucide-react';
import {
  GlucoseReading,
  GlucoseUnit,
  InsulinLog,
  MealLog,
  NoteLog,
} from '../types/glucose';
import {
  analyzeMealResponse,
  formatGlucose,
  formatGlucoseDelta,
  interpolateGlucoseAt,
} from '../utils/analytics';

interface LogbookViewProps {
  meals: MealLog[];
  insulins: InsulinLog[];
  notes: NoteLog[];
  allReadingsSorted: GlucoseReading[];
  allInsulinsSorted: InsulinLog[];
  unit: GlucoseUnit;
  onEditMeal: (meal: MealLog) => void;
  onEditInsulin: (ins: InsulinLog) => void;
  onEditNote: (note: NoteLog) => void;
  onDuplicateMeal: (meal: MealLog) => void;
  onDelete: (kind: 'meal' | 'insulin' | 'note', id: string) => void;
  onAddNew: () => void;
}

type LogFilter = 'all' | 'meal' | 'insulin' | 'note';

type UnifiedEntry =
  | { kind: 'meal'; timestamp: number; id: string; data: MealLog }
  | { kind: 'insulin'; timestamp: number; id: string; data: InsulinLog }
  | { kind: 'note'; timestamp: number; id: string; data: NoteLog };

export const LogbookView: React.FC<LogbookViewProps> = ({
  meals,
  insulins,
  notes,
  allReadingsSorted,
  allInsulinsSorted,
  unit,
  onEditMeal,
  onEditInsulin,
  onEditNote,
  onDuplicateMeal,
  onDelete,
  onAddNew,
}) => {
  const [filter, setFilter] = useState<LogFilter>('all');
  const [query, setQuery] = useState('');

  const entries = useMemo(() => {
    const list: UnifiedEntry[] = [
      ...meals.map((m) => ({
        kind: 'meal' as const,
        timestamp: m.timestamp,
        id: m.id,
        data: m,
      })),
      ...insulins.map((i) => ({
        kind: 'insulin' as const,
        timestamp: i.timestamp,
        id: i.id,
        data: i,
      })),
      ...notes.map((n) => ({
        kind: 'note' as const,
        timestamp: n.timestamp,
        id: n.id,
        data: n,
      })),
    ];

    const q = query.trim().toLowerCase();
    return list
      .filter((item) => {
        if (filter !== 'all' && item.kind !== filter) return false;
        if (!q) return true;
        if (item.kind === 'meal') {
          return (
            item.data.name.toLowerCase().includes(q) ||
            item.data.category.toLowerCase().includes(q) ||
            (item.data.notes || '').toLowerCase().includes(q)
          );
        }
        if (item.kind === 'insulin') {
          return (
            item.data.insulinType.toLowerCase().includes(q) ||
            (item.data.brand || '').toLowerCase().includes(q) ||
            (item.data.notes || '').toLowerCase().includes(q)
          );
        }
        return (
          item.data.text.toLowerCase().includes(q) ||
          (item.data.tag || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [meals, insulins, notes, filter, query]);

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-4 lg:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'all', label: 'All Logs' },
                { id: 'meal', label: 'Meals' },
                { id: 'insulin', label: 'Insulin' },
                { id: 'note', label: 'Notes' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {entries.length} entries
          </span>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search logs..."
              className="w-full sm:w-56 pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
            />
          </div>
          <button
            type="button"
            onClick={onAddNew}
            className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            Add Entry
          </button>
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            No logbook entries match this view
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Add meals, insulin doses, or notes to track alongside your LibreView CGM data.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                <th className="py-2.5 px-4">Date & Time</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Entry Details</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3 text-right">Glucose at Log</th>
                <th className="py-2.5 px-3 text-right">Post-Event Δ</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((entry) => {
                const glucoseAt = interpolateGlucoseAt(
                  entry.timestamp,
                  allReadingsSorted
                );

                let postDeltaText = '—';
                if (entry.kind === 'meal') {
                  const res = analyzeMealResponse(
                    entry.data,
                    allReadingsSorted,
                    allInsulinsSorted
                  );
                  if (res.peakDeltaMgDl !== null) {
                    postDeltaText = `Peak ${formatGlucoseDelta(
                      res.peakDeltaMgDl,
                      unit
                    )}`;
                  }
                } else if (entry.kind === 'insulin' && glucoseAt !== null) {
                  const later = interpolateGlucoseAt(
                    entry.timestamp + 120 * 60000,
                    allReadingsSorted
                  );
                  if (later !== null) {
                    postDeltaText = `+2h ${formatGlucoseDelta(
                      later - glucoseAt,
                      unit
                    )}`;
                  }
                }

                return (
                  <tr
                    key={entry.id}
                    className="hover:bg-slate-50 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {entry.kind === 'meal' ? (
                        <span className="font-medium text-amber-700">
                          Meal · {entry.data.category}
                        </span>
                      ) : entry.kind === 'insulin' ? (
                        <span className="font-medium text-violet-700">
                          {entry.data.insulinType === 'rapid'
                            ? 'Rapid Insulin'
                            : 'Basal Insulin'}
                        </span>
                      ) : (
                        <span className="font-medium text-teal-700">
                          {entry.data.tag || 'Note'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-900">
                      {entry.kind === 'meal' && (
                        <div>
                          <span className="font-medium">{entry.data.name}</span>
                          {entry.data.notes && (
                            <span className="text-slate-500 ml-2">
                              — {entry.data.notes}
                            </span>
                          )}
                        </div>
                      )}
                      {entry.kind === 'insulin' && (
                        <div>
                          <span className="font-medium capitalize">
                            {entry.data.purpose || entry.data.insulinType}
                          </span>
                          {entry.data.brand && (
                            <span className="text-slate-500 ml-1.5">
                              · {entry.data.brand}
                            </span>
                          )}
                          {entry.data.notes && (
                            <span className="text-slate-500 ml-2">
                              — {entry.data.notes}
                            </span>
                          )}
                        </div>
                      )}
                      {entry.kind === 'note' && <span>{entry.data.text}</span>}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-800 whitespace-nowrap">
                      {entry.kind === 'meal'
                        ? `${entry.data.carbsGrams}g carbs`
                        : entry.kind === 'insulin'
                          ? `${entry.data.units}u`
                          : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {glucoseAt !== null
                        ? `${formatGlucose(glucoseAt, unit)} ${unit}`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {postDeltaText}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {entry.kind === 'meal' && (
                          <button
                            type="button"
                            onClick={() => onDuplicateMeal(entry.data)}
                            title="Duplicate meal to current time"
                            aria-label="Duplicate meal to now"
                            className="p-1.5 text-slate-400 hover:text-blue-600 rounded transition-colors"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (entry.kind === 'meal') onEditMeal(entry.data);
                            else if (entry.kind === 'insulin')
                              onEditInsulin(entry.data);
                            else onEditNote(entry.data);
                          }}
                          title="Edit entry"
                          aria-label="Edit entry"
                          className="p-1.5 text-slate-400 hover:text-slate-800 rounded transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(entry.kind, entry.id)}
                          title="Delete entry"
                          aria-label="Delete entry"
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
