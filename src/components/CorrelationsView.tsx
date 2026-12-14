import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  GlucoseReading,
  GlucoseUnit,
  InsulinLog,
  MealAnalysis,
  MealCategory,
  MealLog,
} from '../types/glucose';
import {
  analyzeMealResponse,
  computeLinearRegression,
  formatGlucose,
  formatGlucoseDelta,
} from '../utils/analytics';
import { MGDL_PER_MMOL } from '../utils/libreCsvParser';

interface CorrelationsViewProps {
  meals: MealLog[];
  allReadingsSorted: GlucoseReading[];
  allInsulinsSorted: InsulinLog[];
  unit: GlucoseUnit;
  onLogClick: () => void;
}

type CategoryFilter = 'All' | MealCategory;
type CarbFilter = 'all' | 'low' | 'med' | 'high';
type TableMode = 'individual' | 'grouped';

export const CorrelationsView: React.FC<CorrelationsViewProps> = ({
  meals,
  allReadingsSorted,
  allInsulinsSorted,
  unit,
  onLogClick,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('All');
  const [carbFilter, setCarbFilter] = useState<CarbFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMealId, setSelectedMealId] = useState<string | null>(null);
  const [tableMode, setTableMode] = useState<TableMode>('individual');

  const analyses = useMemo(() => {
    return meals
      .map((m) => analyzeMealResponse(m, allReadingsSorted, allInsulinsSorted))
      .filter((a) => a.points.length >= 2 && a.baselineMgDl !== null);
  }, [meals, allReadingsSorted, allInsulinsSorted]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return analyses.filter((a) => {
      if (categoryFilter !== 'All' && a.meal.category !== categoryFilter) {
        return false;
      }
      if (carbFilter === 'low' && a.meal.carbsGrams >= 30) return false;
      if (
        carbFilter === 'med' &&
        (a.meal.carbsGrams < 30 || a.meal.carbsGrams > 60)
      ) {
        return false;
      }
      if (carbFilter === 'high' && a.meal.carbsGrams <= 60) return false;
      if (q && !a.meal.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [analyses, categoryFilter, carbFilter, searchQuery]);

  const selectedAnalysis: MealAnalysis | null = useMemo(() => {
    if (!selectedMealId) return null;
    return filtered.find((a) => a.meal.id === selectedMealId) || null;
  }, [filtered, selectedMealId]);

  // Average curve across filtered meals
  const meanCurve = useMemo(() => {
    const offsets = [
      -30, -15, 0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 195,
      210, 225, 240,
    ];
    return offsets
      .map((offsetMin) => {
        const vals = filtered
          .map((a) => a.points.find((p) => p.offsetMin === offsetMin)?.deltaMgDl)
          .filter((v): v is number => v !== undefined);
        if (vals.length === 0) return null;
        const avg = vals.reduce((s, v) => s + v, 0) / vals.length;
        return { offsetMin, deltaMgDl: avg };
      })
      .filter((pt): pt is { offsetMin: number; deltaMgDl: number } => pt !== null);
  }, [filtered]);

  // Scatter 1: Carbs vs Peak Spike
  const carbsVsSpike = useMemo(() => {
    const items = filtered
      .filter((a) => a.meal.carbsGrams > 0 && a.peakDeltaMgDl !== null)
      .map((a) => ({
        analysis: a,
        x: a.meal.carbsGrams,
        y: a.peakDeltaMgDl as number,
      }));
    const reg = computeLinearRegression(items.map((i) => ({ x: i.x, y: i.y })));
    return { items, reg };
  }, [filtered]);

  // Scatter 2: Pre-Bolus Lead Time vs Peak Spike
  const preBolusVsSpike = useMemo(() => {
    const items = filtered
      .filter(
        (a) =>
          a.pairedInsulinUnits > 0 &&
          a.preBolusMinutes !== null &&
          a.peakDeltaMgDl !== null
      )
      .map((a) => ({
        analysis: a,
        x: a.preBolusMinutes as number,
        y: a.peakDeltaMgDl as number,
      }));
    const reg = computeLinearRegression(items.map((i) => ({ x: i.x, y: i.y })));
    return { items, reg };
  }, [filtered]);

  // Grouped dish summary
  const groupedDishes = useMemo(() => {
    const map = new Map<string, MealAnalysis[]>();
    for (const a of filtered) {
      const key = a.meal.name.trim();
      const arr = map.get(key) || [];
      arr.push(a);
      map.set(key, arr);
    }
    return Array.from(map.entries())
      .map(([name, items]) => {
        const avgCarbs =
          items.reduce((s, i) => s + i.meal.carbsGrams, 0) / items.length;
        const validPeaks = items
          .map((i) => i.peakDeltaMgDl)
          .filter((v): v is number => v !== null);
        const avgPeakDelta =
          validPeaks.length > 0
            ? validPeaks.reduce((s, v) => s + v, 0) / validPeaks.length
            : null;
        const valid2h = items
          .map((i) => i.deltaAt120)
          .filter((v): v is number => v !== null);
        const avg2hDelta =
          valid2h.length > 0
            ? valid2h.reduce((s, v) => s + v, 0) / valid2h.length
            : null;
        const avgInsulin =
          items.reduce((s, i) => s + i.pairedInsulinUnits, 0) / items.length;
        return {
          name,
          category: items[0].meal.category,
          count: items.length,
          avgCarbs,
          avgInsulin,
          avgPeakDelta,
          avg2hDelta,
          latestId: items[items.length - 1].meal.id,
        };
      })
      .sort((a, b) => (b.avgPeakDelta ?? -999) - (a.avgPeakDelta ?? -999));
  }, [filtered]);

  if (analyses.length === 0) {
    return (
      <section className="bg-white border border-slate-200 rounded-lg p-10 text-center">
        <h2 className="text-base font-semibold text-slate-900">
          No meal + CGM pairs available for correlation yet
        </h2>
        <p className="text-sm text-slate-500 mt-1.5 max-w-lg mx-auto">
          Log meals within the timestamps covered by your CGM readings (or import a LibreView CSV) to compute aligned 4-hour post-meal curves, carb-to-spike regressions, and pre-bolus impact.
        </p>
        <button
          type="button"
          onClick={onLogClick}
          className="mt-5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
        >
          Log Meal or Insulin
        </button>
      </section>
    );
  }

  // Aligned Overlay Chart Geometry
  const ovW = 1040;
  const ovH = 310;
  const ovPadL = 56;
  const ovPadR = 24;
  const ovPadT = 22;
  const ovPadB = 34;
  const ovPlotW = ovW - ovPadL - ovPadR;
  const ovPlotH = ovH - ovPadT - ovPadB;

  const { minDelta, maxDelta } = useMemo(() => {
    let minD = -30;
    let maxD = 90;
    for (const a of filtered) {
      for (const p of a.points) {
        if (p.deltaMgDl < minD) minD = p.deltaMgDl;
        if (p.deltaMgDl > maxD) maxD = p.deltaMgDl;
      }
    }
    return {
      minDelta: Math.floor((minD - 10) / 10) * 10,
      maxDelta: Math.ceil((maxD + 10) / 10) * 10,
    };
  }, [filtered]);

  const ovX = (offsetMin: number) =>
    ovPadL + ((offsetMin + 30) / 270) * ovPlotW;
  const ovY = (deltaMgDl: number) =>
    ovPadT +
    ovPlotH -
    ((deltaMgDl - minDelta) / Math.max(20, maxDelta - minDelta)) * ovPlotH;

  const buildCurvePath = (pts: Array<{ offsetMin: number; deltaMgDl: number }>) =>
    pts
      .map(
        (p, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${ovX(p.offsetMin).toFixed(1)} ${ovY(
            p.deltaMgDl
          ).toFixed(1)}`
      )
      .join(' ');

  const deltaTicks = [-40, -20, 0, 30, 60, 90, 120, 150].filter(
    (d) => d >= minDelta && d <= maxDelta
  );

  // Scatter geometry helper
  const scW = 480;
  const scH = 250;
  const scPadL = 52;
  const scPadR = 20;
  const scPadT = 20;
  const scPadB = 36;
  const scPlotW = scW - scPadL - scPadR;
  const scPlotH = scH - scPadT - scPadB;

  const maxCarbsX = Math.max(
    80,
    ...carbsVsSpike.items.map((i) => Math.ceil((i.x + 10) / 10) * 10)
  );
  const maxSpikeY = Math.max(
    100,
    ...filtered.map((a) => Math.ceil(((a.peakDeltaMgDl ?? 0) + 15) / 20) * 20)
  );
  const minSpikeY = Math.min(
    0,
    ...filtered.map((a) => Math.floor(((a.peakDeltaMgDl ?? 0) - 10) / 10) * 10)
  );

  const pbMinX = Math.min(
    -15,
    ...preBolusVsSpike.items.map((i) => Math.floor((i.x - 5) / 5) * 5)
  );
  const pbMaxX = Math.max(
    30,
    ...preBolusVsSpike.items.map((i) => Math.ceil((i.x + 5) / 5) * 5)
  );

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Category Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(['All', 'Breakfast', 'Lunch', 'Dinner', 'Snack'] as CategoryFilter[]).map(
              (cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    categoryFilter === cat
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              )
            )}
          </div>

          {/* Carb Tier Filter */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'all', label: 'All Carbs' },
                { id: 'low', label: '<30g' },
                { id: 'med', label: '30–60g' },
                { id: 'high', label: '>60g' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCarbFilter(opt.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  carbFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Search */}
        <div className="relative min-w-[220px] flex-1 sm:flex-initial">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter meal name (e.g. Oats, Sushi)"
            className="w-full sm:w-64 pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
          />
        </div>
      </section>

      {/* Aligned Post-Meal Response Curves */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 lg:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Post-Meal Glucose Excursion Overlay (T = 0 to +4 Hours)
            </h2>
            <p className="text-xs text-slate-500">
              All {filtered.length} matching meals aligned to pre-meal baseline (Δ {unit}). Click any trace or table row to isolate.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-slate-900 inline-block" />
              <span>Mean Response</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-blue-600 inline-block" />
              <span>Selected Meal</span>
            </span>
          </div>
        </div>

        <div className="p-3 sm:p-4">
          {filtered.length === 0 ? (
            <div className="h-[240px] flex items-center justify-center text-sm text-slate-500">
              No meals match the current filters.
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${ovW} ${ovH}`}
              className="w-full h-auto select-none overflow-visible"
              role="img"
              aria-label="Aligned 4-hour post-meal glucose delta curves"
            >
              {/* Horizontal Grid */}
              {deltaTicks.map((d) => {
                const y = ovY(d);
                return (
                  <g key={d}>
                    <line
                      x1={ovPadL}
                      y1={y}
                      x2={ovPadL + ovPlotW}
                      y2={y}
                      stroke={d === 0 ? '#94a3b8' : '#e2e8f0'}
                      strokeWidth={d === 0 ? 1.2 : 0.8}
                      strokeDasharray={d === 0 ? '4 4' : undefined}
                    />
                    <text
                      x={ovPadL - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-slate-500 text-[11px] font-mono tabular-nums"
                    >
                      {d === 0
                        ? '0'
                        : `${d > 0 ? '+' : ''}${
                            unit === 'mg/dL'
                              ? d
                              : (d / MGDL_PER_MMOL).toFixed(1)
                          }`}
                    </text>
                  </g>
                );
              })}

              {/* Vertical Time Markers */}
              {[-30, 0, 30, 60, 90, 120, 150, 180, 210, 240].map((m) => {
                const x = ovX(m);
                return (
                  <g key={m}>
                    <line
                      x1={x}
                      y1={ovPadT}
                      x2={x}
                      y2={ovPadT + ovPlotH}
                      stroke={m === 0 ? '#d97706' : '#f1f5f9'}
                      strokeWidth={m === 0 ? 1.25 : 1}
                      strokeDasharray={m === 0 ? '4 4' : undefined}
                    />
                    <text
                      x={x}
                      y={ovPadT + ovPlotH + 18}
                      textAnchor="middle"
                      className={`text-[11px] font-mono tabular-nums ${
                        m === 0 ? 'fill-amber-700 font-medium' : 'fill-slate-400'
                      }`}
                    >
                      {m === 0 ? 'Meal T=0' : `${m > 0 ? '+' : ''}${m}m`}
                    </text>
                  </g>
                );
              })}

              {/* Plot Frame */}
              <rect
                x={ovPadL}
                y={ovPadT}
                width={ovPlotW}
                height={ovPlotH}
                fill="none"
                stroke="#cbd5e1"
              />

              {/* Individual Meal Traces */}
              {filtered.map((a) => {
                const isSelected = selectedMealId === a.meal.id;
                if (isSelected) return null; // draw selected last on top
                return (
                  <path
                    key={a.meal.id}
                    d={buildCurvePath(a.points)}
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth={1.3}
                    opacity={selectedMealId ? 0.28 : 0.52}
                    className="cursor-pointer hover:stroke-blue-500 hover:opacity-100 transition-opacity"
                    onClick={() => setSelectedMealId(a.meal.id)}
                  />
                );
              })}

              {/* Mean Response Curve */}
              {meanCurve.length >= 2 && (
                <path
                  d={buildCurvePath(meanCurve)}
                  fill="none"
                  stroke="#0f172a"
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  opacity={selectedMealId ? 0.45 : 0.95}
                  className="pointer-events-none"
                />
              )}

              {/* Selected Meal Curve Highlight */}
              {selectedAnalysis && (
                <path
                  d={buildCurvePath(selectedAnalysis.points)}
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth={3}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}
            </svg>
          )}

          {/* Selected Meal Inspection Strip */}
          {selectedAnalysis && (
            <div className="mt-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-md flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-semibold text-slate-900">
                  {selectedAnalysis.meal.name}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono tabular-nums text-slate-600">
                  {selectedAnalysis.meal.carbsGrams}g carbs
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono tabular-nums text-blue-700">
                  Peak{' '}
                  {selectedAnalysis.peakDeltaMgDl !== null
                    ? `${formatGlucoseDelta(
                        selectedAnalysis.peakDeltaMgDl,
                        unit
                      )} ${unit}`
                    : '—'}{' '}
                  at +{selectedAnalysis.timeToPeakMin}m
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono tabular-nums text-violet-700">
                  {selectedAnalysis.pairedInsulinUnits > 0
                    ? `${selectedAnalysis.pairedInsulinUnits}u rapid (${
                        selectedAnalysis.preBolusMinutes !== null &&
                        selectedAnalysis.preBolusMinutes >= 0
                          ? `${selectedAnalysis.preBolusMinutes}m pre-bolus`
                          : `${Math.abs(
                              selectedAnalysis.preBolusMinutes ?? 0
                            )}m post-meal`
                      })`
                    : 'No paired rapid insulin'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMealId(null)}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                Clear Selection
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Two Correlation Scatter Plots */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Scatter 1: Carbs vs Peak Glucose Spike */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Carbohydrates vs. Peak Glucose Spike
              </h3>
              <p className="text-xs text-slate-500">
                Colored by pre-bolus timing relative to meal start
              </p>
            </div>
            {carbsVsSpike.reg && (
              <span className="text-xs font-mono tabular-nums text-slate-700">
                r = {carbsVsSpike.reg.r.toFixed(2)}
              </span>
            )}
          </div>
          <div className="p-3 sm:p-4">
            <svg viewBox={`0 0 ${scW} ${scH}`} className="w-full h-auto">
              {[0, 30, 60, 90, 120].map((v) => {
                if (v < minSpikeY || v > maxSpikeY) return null;
                const y =
                  scPadT +
                  scPlotH -
                  ((v - minSpikeY) / Math.max(20, maxSpikeY - minSpikeY)) *
                    scPlotH;
                return (
                  <g key={v}>
                    <line
                      x1={scPadL}
                      y1={y}
                      x2={scPadL + scPlotW}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeWidth={0.8}
                    />
                    <text
                      x={scPadL - 6}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-slate-500 text-[10px] font-mono tabular-nums"
                    >
                      {formatGlucoseDelta(v, unit)}
                    </text>
                  </g>
                );
              })}
              {[0, 20, 40, 60, 80, 100].map((g) => {
                if (g > maxCarbsX) return null;
                const x = scPadL + (g / maxCarbsX) * scPlotW;
                return (
                  <g key={g}>
                    <line
                      x1={x}
                      y1={scPadT}
                      x2={x}
                      y2={scPadT + scPlotH}
                      stroke="#f1f5f9"
                    />
                    <text
                      x={x}
                      y={scPadT + scPlotH + 16}
                      textAnchor="middle"
                      className="fill-slate-400 text-[10px] font-mono tabular-nums"
                    >
                      {g}g
                    </text>
                  </g>
                );
              })}
              <rect
                x={scPadL}
                y={scPadT}
                width={scPlotW}
                height={scPlotH}
                fill="none"
                stroke="#cbd5e1"
              />

              {/* Regression Line */}
              {carbsVsSpike.reg && (
                <line
                  x1={scPadL}
                  y1={
                    scPadT +
                    scPlotH -
                    ((carbsVsSpike.reg.intercept - minSpikeY) /
                      Math.max(20, maxSpikeY - minSpikeY)) *
                      scPlotH
                  }
                  x2={scPadL + scPlotW}
                  y2={
                    scPadT +
                    scPlotH -
                    ((carbsVsSpike.reg.slope * maxCarbsX +
                      carbsVsSpike.reg.intercept -
                      minSpikeY) /
                      Math.max(20, maxSpikeY - minSpikeY)) *
                      scPlotH
                  }
                  stroke="#334155"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                />
              )}

              {/* Data Points */}
              {carbsVsSpike.items.map(({ analysis, x, y }) => {
                const cx = scPadL + (x / maxCarbsX) * scPlotW;
                const cy =
                  scPadT +
                  scPlotH -
                  ((y - minSpikeY) / Math.max(20, maxSpikeY - minSpikeY)) *
                    scPlotH;
                const pb = analysis.preBolusMinutes;
                const fill =
                  pb !== null && pb >= 12
                    ? '#16a34a'
                    : pb !== null && pb > 0
                      ? '#d97706'
                      : '#dc2626';
                const isSel = selectedMealId === analysis.meal.id;
                return (
                  <circle
                    key={analysis.meal.id}
                    cx={cx}
                    cy={cy}
                    r={isSel ? 6.5 : 4.5}
                    fill={fill}
                    stroke="#ffffff"
                    strokeWidth={1.5}
                    className="cursor-pointer"
                    onClick={() => setSelectedMealId(analysis.meal.id)}
                  >
                    <title>
                      {`${analysis.meal.name}: ${x}g carbs, peak ${formatGlucoseDelta(
                        y,
                        unit
                      )} ${unit}`}
                    </title>
                  </circle>
                );
              })}
            </svg>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block" />
                  <span>≥12m pre-bolus</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-600 inline-block" />
                  <span>1–11m pre-bolus</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-rose-600 inline-block" />
                  <span>0m / post / none</span>
                </span>
              </div>
              {carbsVsSpike.reg && (
                <span className="font-mono tabular-nums text-slate-700">
                  Slope: {carbsVsSpike.reg.slope >= 0 ? '+' : ''}
                  {unit === 'mg/dL'
                    ? (carbsVsSpike.reg.slope * 10).toFixed(1)
                    : ((carbsVsSpike.reg.slope * 10) / MGDL_PER_MMOL).toFixed(2)}{' '}
                  {unit}/10g
                </span>
              )}
            </div>
          </div>
        </section>

        {/* Scatter 2: Pre-Bolus Lead Time vs Peak Glucose Spike */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Pre-Bolus Lead Time vs. Peak Glucose Spike
              </h3>
              <p className="text-xs text-slate-500">
                Positive minutes = rapid insulin dosed before first bite
              </p>
            </div>
            {preBolusVsSpike.reg && (
              <span className="text-xs font-mono tabular-nums text-slate-700">
                r = {preBolusVsSpike.reg.r.toFixed(2)}
              </span>
            )}
          </div>
          <div className="p-3 sm:p-4">
            {preBolusVsSpike.items.length < 2 ? (
              <div className="h-[220px] flex items-center justify-center text-xs text-slate-500 text-center px-4">
                Log rapid-acting insulin doses within ±45 minutes of meals to analyze pre-bolus timing correlations.
              </div>
            ) : (
              <>
                <svg viewBox={`0 0 ${scW} ${scH}`} className="w-full h-auto">
                  {[0, 30, 60, 90, 120].map((v) => {
                    if (v < minSpikeY || v > maxSpikeY) return null;
                    const y =
                      scPadT +
                      scPlotH -
                      ((v - minSpikeY) /
                        Math.max(20, maxSpikeY - minSpikeY)) *
                        scPlotH;
                    return (
                      <g key={v}>
                        <line
                          x1={scPadL}
                          y1={y}
                          x2={scPadL + scPlotW}
                          y2={y}
                          stroke="#e2e8f0"
                          strokeWidth={0.8}
                        />
                        <text
                          x={scPadL - 6}
                          y={y + 3.5}
                          textAnchor="end"
                          className="fill-slate-500 text-[10px] font-mono tabular-nums"
                        >
                          {formatGlucoseDelta(v, unit)}
                        </text>
                      </g>
                    );
                  })}

                  {[-10, 0, 10, 20, 30].map((m) => {
                    if (m < pbMinX || m > pbMaxX) return null;
                    const x =
                      scPadL +
                      ((m - pbMinX) / Math.max(10, pbMaxX - pbMinX)) * scPlotW;
                    return (
                      <g key={m}>
                        <line
                          x1={x}
                          y1={scPadT}
                          x2={x}
                          y2={scPadT + scPlotH}
                          stroke={m === 0 ? '#cbd5e1' : '#f1f5f9'}
                          strokeDasharray={m === 0 ? '3 3' : undefined}
                        />
                        <text
                          x={x}
                          y={scPadT + scPlotH + 16}
                          textAnchor="middle"
                          className="fill-slate-400 text-[10px] font-mono tabular-nums"
                        >
                          {m > 0 ? `+${m}m` : `${m}m`}
                        </text>
                      </g>
                    );
                  })}

                  <rect
                    x={scPadL}
                    y={scPadT}
                    width={scPlotW}
                    height={scPlotH}
                    fill="none"
                    stroke="#cbd5e1"
                  />

                  {preBolusVsSpike.reg && (
                    <line
                      x1={scPadL}
                      y1={
                        scPadT +
                        scPlotH -
                        ((preBolusVsSpike.reg.slope * pbMinX +
                          preBolusVsSpike.reg.intercept -
                          minSpikeY) /
                          Math.max(20, maxSpikeY - minSpikeY)) *
                          scPlotH
                      }
                      x2={scPadL + scPlotW}
                      y2={
                        scPadT +
                        scPlotH -
                        ((preBolusVsSpike.reg.slope * pbMaxX +
                          preBolusVsSpike.reg.intercept -
                          minSpikeY) /
                          Math.max(20, maxSpikeY - minSpikeY)) *
                          scPlotH
                      }
                      stroke="#7c3aed"
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                    />
                  )}

                  {preBolusVsSpike.items.map(({ analysis, x, y }) => {
                    const cx =
                      scPadL +
                      ((x - pbMinX) / Math.max(10, pbMaxX - pbMinX)) * scPlotW;
                    const cy =
                      scPadT +
                      scPlotH -
                      ((y - minSpikeY) /
                        Math.max(20, maxSpikeY - minSpikeY)) *
                        scPlotH;
                    const isSel = selectedMealId === analysis.meal.id;
                    return (
                      <circle
                        key={analysis.meal.id}
                        cx={cx}
                        cy={cy}
                        r={isSel ? 6.5 : 4.5}
                        fill="#7c3aed"
                        stroke="#ffffff"
                        strokeWidth={1.5}
                        className="cursor-pointer"
                        onClick={() => setSelectedMealId(analysis.meal.id)}
                      >
                        <title>
                          {`${analysis.meal.name}: ${x}m pre-bolus, peak ${formatGlucoseDelta(
                            y,
                            unit
                          )} ${unit}`}
                        </title>
                      </circle>
                    );
                  })}
                </svg>
                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Negative = dosed after eating</span>
                  {preBolusVsSpike.reg && (
                    <span className="font-mono tabular-nums text-slate-700">
                      Trend:{' '}
                      {preBolusVsSpike.reg.slope <= 0 ? '−' : '+'}
                      {unit === 'mg/dL'
                        ? Math.abs(preBolusVsSpike.reg.slope * 10).toFixed(1)
                        : Math.abs(
                            (preBolusVsSpike.reg.slope * 10) / MGDL_PER_MMOL
                          ).toFixed(2)}{' '}
                      {unit} per 10m lead
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      {/* Meal Impact Breakdown Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 lg:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Meal Glycemic Impact Breakdown
            </h3>
            <p className="text-xs text-slate-500">
              Sorted by peak glucose rise so you can spot highest-impact meals and repeated dishes
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setTableMode('individual')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                tableMode === 'individual'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Individual Meals
            </button>
            <button
              type="button"
              onClick={() => setTableMode('grouped')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                tableMode === 'grouped'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Grouped by Dish
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {tableMode === 'individual' ? (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                  <th className="py-2.5 px-4">Meal</th>
                  <th className="py-2.5 px-3">Date & Time</th>
                  <th className="py-2.5 px-3 text-right">Carbs</th>
                  <th className="py-2.5 px-3 text-right">Rapid Insulin</th>
                  <th className="py-2.5 px-3 text-right">Pre-Bolus</th>
                  <th className="py-2.5 px-3 text-right">Baseline</th>
                  <th className="py-2.5 px-3 text-right">Peak Δ</th>
                  <th className="py-2.5 px-3 text-right">+2h Δ</th>
                  <th className="py-2.5 px-4 text-right">Peak Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...filtered]
                  .sort(
                    (a, b) => (b.peakDeltaMgDl ?? -999) - (a.peakDeltaMgDl ?? -999)
                  )
                  .map((a) => {
                    const isSel = selectedMealId === a.meal.id;
                    const spikeHigh = (a.peakDeltaMgDl ?? 0) >= 60;
                    return (
                      <tr
                        key={a.meal.id}
                        onClick={() =>
                          setSelectedMealId(isSel ? null : a.meal.id)
                        }
                        className={`cursor-pointer transition-colors ${
                          isSel
                            ? 'bg-blue-50/70'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          <div>{a.meal.name}</div>
                          <div className="text-[11px] font-normal text-slate-500">
                            {a.meal.category}
                            {a.effectiveIcr ? ` · 1u:${a.effectiveIcr}g` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {new Date(a.meal.timestamp).toLocaleString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                          {a.meal.carbsGrams}g
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-violet-700">
                          {a.pairedInsulinUnits > 0
                            ? `${a.pairedInsulinUnits}u`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {a.preBolusMinutes !== null
                            ? `${a.preBolusMinutes >= 0 ? '+' : ''}${
                                a.preBolusMinutes
                              }m`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {a.baselineMgDl !== null
                            ? formatGlucose(a.baselineMgDl, unit)
                            : '—'}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                            spikeHigh ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {a.peakDeltaMgDl !== null
                            ? formatGlucoseDelta(a.peakDeltaMgDl, unit)
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {a.deltaAt120 !== null
                            ? formatGlucoseDelta(a.deltaAt120, unit)
                            : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                          {a.timeToPeakMin !== null ? `+${a.timeToPeakMin}m` : '—'}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                  <th className="py-2.5 px-4">Dish Name</th>
                  <th className="py-2.5 px-3 text-right">Occurrences</th>
                  <th className="py-2.5 px-3 text-right">Avg Carbs</th>
                  <th className="py-2.5 px-3 text-right">Avg Rapid</th>
                  <th className="py-2.5 px-3 text-right">Avg Peak Δ</th>
                  <th className="py-2.5 px-4 text-right">Avg +2h Δ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupedDishes.map((d) => (
                  <tr
                    key={d.name}
                    onClick={() => setSelectedMealId(d.latestId)}
                    className="cursor-pointer hover:bg-slate-50 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      <div>{d.name}</div>
                      <div className="text-[11px] font-normal text-slate-500">
                        {d.category}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {d.count}×
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {Math.round(d.avgCarbs)}g
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-violet-700">
                      {d.avgInsulin > 0 ? `${d.avgInsulin.toFixed(1)}u` : '—'}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                        (d.avgPeakDelta ?? 0) >= 60
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {d.avgPeakDelta !== null
                        ? formatGlucoseDelta(d.avgPeakDelta, unit)
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {d.avg2hDelta !== null
                        ? formatGlucoseDelta(d.avg2hDelta, unit)
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};
