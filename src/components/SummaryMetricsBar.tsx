import React from 'react';
import { GlucoseUnit, SummaryMetrics } from '../types/glucose';
import { formatGlucose, getGlucoseTone } from '../utils/analytics';

interface SummaryMetricsBarProps {
  metrics: SummaryMetrics;
  unit: GlucoseUnit;
  windowLabel: string;
}

export const SummaryMetricsBar: React.FC<SummaryMetricsBarProps> = ({
  metrics,
  unit,
  windowLabel,
}) => {
  const avgTone =
    metrics.avgMgDl !== null ? getGlucoseTone(metrics.avgMgDl) : null;

  const tirRounded = Math.round(metrics.tirPercent);
  const tbrRounded = Math.round(metrics.tbrPercent);
  const tarRounded = Math.max(0, 100 - tirRounded - tbrRounded);

  return (
    <section
      aria-label="Glucose and nutrition summary"
      className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
    >
      {/* Metric 1: Mean Glucose & GMI */}
      <div className="p-4 lg:p-5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">
            Average Glucose
          </span>
          <span className="text-xs text-slate-400 font-mono tabular-nums">
            {windowLabel}
          </span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl lg:text-3xl font-semibold font-mono tabular-nums text-slate-900">
            {metrics.avgMgDl !== null
              ? formatGlucose(metrics.avgMgDl, unit)
              : '—'}
          </span>
          <span className="text-xs font-mono text-slate-500">{unit}</span>
          {avgTone && (
            <span className={`text-xs font-medium ml-auto ${avgTone.textClass}`}>
              {avgTone.label}
            </span>
          )}
        </div>
        <div className="text-xs text-slate-500 font-mono tabular-nums flex items-center gap-2">
          <span>
            Est. GMI{' '}
            {metrics.gmiPercent !== null
              ? `${metrics.gmiPercent.toFixed(1)}%`
              : '—'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Range{' '}
            {metrics.minMgDl !== null && metrics.maxMgDl !== null
              ? `${formatGlucose(metrics.minMgDl, unit)}–${formatGlucose(
                  metrics.maxMgDl,
                  unit
                )}`
              : '—'}
          </span>
        </div>
      </div>

      {/* Metric 2: Time in Range */}
      <div className="p-4 lg:p-5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">
            Time in Target
          </span>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {unit === 'mg/dL' ? '70–180' : '3.9–10.0'}
          </span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl lg:text-3xl font-semibold font-mono tabular-nums text-emerald-700">
            {metrics.readingCount > 0 ? `${metrics.tirPercent.toFixed(0)}%` : '—'}
          </span>
          <span className="text-xs text-slate-500 font-mono tabular-nums ml-auto">
            {metrics.readingCount} pts
          </span>
        </div>
        <div className="space-y-1.5">
          <div
            className="h-2 w-full bg-slate-100 rounded-sm overflow-hidden flex"
            role="img"
            aria-label={`Low ${tbrRounded}%, In Range ${tirRounded}%, High ${tarRounded}%`}
          >
            {metrics.readingCount > 0 && (
              <>
                <div
                  className="bg-rose-500 h-full"
                  style={{ width: `${metrics.tbrPercent}%` }}
                />
                <div
                  className="bg-emerald-600 h-full"
                  style={{ width: `${metrics.tirPercent}%` }}
                />
                <div
                  className="bg-amber-500 h-full"
                  style={{ width: `${metrics.tarPercent}%` }}
                />
              </>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
            <span>Low {tbrRounded}%</span>
            <span>In {tirRounded}%</span>
            <span>High {tarRounded}%</span>
          </div>
        </div>
      </div>

      {/* Metric 3: Glycemic Variability */}
      <div className="p-4 lg:p-5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">
            Variability (CV)
          </span>
          <span className="text-xs text-slate-400 font-mono">Target ≤36%</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl lg:text-3xl font-semibold font-mono tabular-nums text-slate-900">
            {metrics.cvPercent !== null
              ? `${metrics.cvPercent.toFixed(1)}%`
              : '—'}
          </span>
          {metrics.cvPercent !== null && (
            <span
              className={`text-xs font-medium ml-auto ${
                metrics.cvPercent <= 36 ? 'text-emerald-600' : 'text-amber-600'
              }`}
            >
              {metrics.cvPercent <= 36 ? 'Stable' : 'Elevated'}
            </span>
          )}
        </div>
        <div className="text-xs text-slate-500 font-mono tabular-nums flex items-center gap-2">
          <span>
            SD{' '}
            {metrics.sdMgDl !== null
              ? `${formatGlucose(metrics.sdMgDl, unit)} ${unit}`
              : '—'}
          </span>
          <span aria-hidden="true">·</span>
          <span>&gt;250 {metrics.veryHighPercent.toFixed(0)}%</span>
        </div>
      </div>

      {/* Metric 4: Carbs & Insulin Totals */}
      <div className="p-4 lg:p-5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">
            Carbs & Insulin
          </span>
          <span className="text-xs text-slate-400 font-mono">Daily avg</span>
        </div>
        <div className="flex items-baseline gap-3">
          <div>
            <span className="text-2xl lg:text-3xl font-semibold font-mono tabular-nums text-slate-900">
              {Math.round(metrics.avgDailyCarbs)}
            </span>
            <span className="text-xs font-mono text-slate-500 ml-1">g/d</span>
          </div>
          <span className="text-slate-300">/</span>
          <div>
            <span className="text-2xl lg:text-3xl font-semibold font-mono tabular-nums text-violet-700">
              {metrics.avgDailyInsulin.toFixed(1)}
            </span>
            <span className="text-xs font-mono text-slate-500 ml-1">u/d</span>
          </div>
        </div>
        <div className="text-xs text-slate-500 font-mono tabular-nums flex items-center gap-2">
          <span>Rapid {metrics.totalRapidUnits.toFixed(1)}u</span>
          <span aria-hidden="true">·</span>
          <span>Basal {metrics.totalLongUnits.toFixed(1)}u</span>
        </div>
      </div>
    </section>
  );
};
