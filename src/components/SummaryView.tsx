import React, { useMemo } from 'react';
import {
  GlucoseReading,
  GlucoseUnit,
  InsulinLog,
  MealLog,
  SummaryMetrics,
} from '../types/glucose';
import {
  computeSummaryMetrics,
  formatGlucose,
  getGlucoseTone,
} from '../utils/analytics';
import { SummaryMetricsBar } from './SummaryMetricsBar';

interface SummaryViewProps {
  metrics: SummaryMetrics;
  readings: GlucoseReading[];
  meals: MealLog[];
  insulins: InsulinLog[];
  unit: GlucoseUnit;
  windowLabel: string;
}

interface DaySummaryRow {
  dateKey: string;
  dateLabel: string;
  readingCount: number;
  avgMgDl: number | null;
  tirPercent: number;
  carbsGrams: number;
  rapidUnits: number;
  longUnits: number;
}

function getLocalDateKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const SummaryView: React.FC<SummaryViewProps> = ({
  metrics,
  readings,
  meals,
  insulins,
  unit,
  windowLabel,
}) => {
  const dailyRows = useMemo<DaySummaryRow[]>(() => {
    const dayMap = new Map<
      string,
      {
        ts: number;
        readings: GlucoseReading[];
        meals: MealLog[];
        insulins: InsulinLog[];
      }
    >();

    const ensureDay = (ts: number) => {
      const key = getLocalDateKey(ts);
      let entry = dayMap.get(key);
      if (!entry) {
        entry = { ts, readings: [], meals: [], insulins: [] };
        dayMap.set(key, entry);
      }
      return entry;
    };

    for (const r of readings) ensureDay(r.timestamp).readings.push(r);
    for (const m of meals) ensureDay(m.timestamp).meals.push(m);
    for (const i of insulins) ensureDay(i.timestamp).insulins.push(i);

    return Array.from(dayMap.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([dateKey, bucket]) => {
        const dayStats = computeSummaryMetrics(
          bucket.readings,
          bucket.meals,
          bucket.insulins,
          1
        );
        return {
          dateKey,
          dateLabel: new Date(bucket.ts).toLocaleDateString(undefined, {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
          }),
          readingCount: dayStats.readingCount,
          avgMgDl: dayStats.avgMgDl,
          tirPercent: dayStats.tirPercent,
          carbsGrams: dayStats.totalCarbs,
          rapidUnits: dayStats.totalRapidUnits,
          longUnits: dayStats.totalLongUnits,
        };
      });
  }, [readings, meals, insulins]);

  const inRange54to69 = Math.max(
    0,
    metrics.tbrPercent - metrics.veryLowPercent
  );
  const elevated181to250 = Math.max(
    0,
    metrics.tarPercent - metrics.veryHighPercent
  );

  return (
    <div className="space-y-6">
      <SummaryMetricsBar
        metrics={metrics}
        unit={unit}
        windowLabel={windowLabel}
      />

      {/* Detailed Glycemic Range Distribution */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 lg:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Glycemic Distribution ({windowLabel})
            </h2>
            <p className="text-xs text-slate-500">
              Standardized clinical time-in-range tiers across {metrics.readingCount} readings
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {unit}
          </span>
        </div>

        <div className="p-4 lg:p-5 space-y-4">
          <div className="h-3.5 w-full bg-slate-100 rounded-sm overflow-hidden flex">
            {metrics.readingCount > 0 && (
              <>
                <div
                  className="bg-rose-700 h-full"
                  style={{ width: `${metrics.veryLowPercent}%` }}
                  title={`Very Low: ${metrics.veryLowPercent.toFixed(1)}%`}
                />
                <div
                  className="bg-rose-500 h-full"
                  style={{ width: `${inRange54to69}%` }}
                  title={`Low: ${inRange54to69.toFixed(1)}%`}
                />
                <div
                  className="bg-emerald-600 h-full"
                  style={{ width: `${metrics.tirPercent}%` }}
                  title={`In Range: ${metrics.tirPercent.toFixed(1)}%`}
                />
                <div
                  className="bg-amber-500 h-full"
                  style={{ width: `${elevated181to250}%` }}
                  title={`High: ${elevated181to250.toFixed(1)}%`}
                />
                <div
                  className="bg-amber-700 h-full"
                  style={{ width: `${metrics.veryHighPercent}%` }}
                  title={`Very High: ${metrics.veryHighPercent.toFixed(1)}%`}
                />
              </>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            {[
              {
                label: 'Very Low',
                range: unit === 'mg/dL' ? '<54' : '<3.0',
                pct: metrics.veryLowPercent,
                color: 'bg-rose-700',
              },
              {
                label: 'Low',
                range: unit === 'mg/dL' ? '54–69' : '3.0–3.8',
                pct: inRange54to69,
                color: 'bg-rose-500',
              },
              {
                label: 'Target Range',
                range: unit === 'mg/dL' ? '70–180' : '3.9–10.0',
                pct: metrics.tirPercent,
                color: 'bg-emerald-600',
              },
              {
                label: 'High',
                range: unit === 'mg/dL' ? '181–250' : '10.1–13.9',
                pct: elevated181to250,
                color: 'bg-amber-500',
              },
              {
                label: 'Very High',
                range: unit === 'mg/dL' ? '>250' : '>13.9',
                pct: metrics.veryHighPercent,
                color: 'bg-amber-700',
              },
            ].map((tier) => (
              <div
                key={tier.label}
                className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 sm:border-b-0"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2.5 h-2.5 rounded-xs shrink-0 ${tier.color}`}
                  />
                  <div className="truncate">
                    <div className="font-medium text-slate-800">
                      {tier.label}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {tier.range}
                    </div>
                  </div>
                </div>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {metrics.readingCount > 0 ? `${tier.pct.toFixed(0)}%` : '—'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Day-by-Day Breakdown Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 lg:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Daily Breakdown
            </h2>
            <p className="text-xs text-slate-500">
              Per-day glucose averages, target adherence, carbs, and insulin totals
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {dailyRows.length} {dailyRows.length === 1 ? 'day' : 'days'}
          </span>
        </div>

        {dailyRows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No readings or logs in this time window.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-3 text-right">Readings</th>
                  <th className="py-2.5 px-3 text-right">Avg Glucose</th>
                  <th className="py-2.5 px-3 text-right">In Range</th>
                  <th className="py-2.5 px-3 text-right">Carbs</th>
                  <th className="py-2.5 px-3 text-right">Rapid</th>
                  <th className="py-2.5 px-4 text-right">Basal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dailyRows.map((row) => {
                  const tone =
                    row.avgMgDl !== null ? getGlucoseTone(row.avgMgDl) : null;
                  return (
                    <tr
                      key={row.dateKey}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {row.dateLabel}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                        {row.readingCount}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                          tone ? tone.textClass : 'text-slate-500'
                        }`}
                      >
                        {row.avgMgDl !== null
                          ? `${formatGlucose(row.avgMgDl, unit)} ${unit}`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                        {row.readingCount > 0
                          ? `${row.tirPercent.toFixed(0)}%`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                        {row.carbsGrams > 0 ? `${row.carbsGrams}g` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-violet-700">
                        {row.rapidUnits > 0
                          ? `${row.rapidUnits.toFixed(1)}u`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {row.longUnits > 0
                          ? `${row.longUnits.toFixed(1)}u`
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
