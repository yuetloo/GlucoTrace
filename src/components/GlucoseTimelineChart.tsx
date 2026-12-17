import React, { useMemo, useRef, useState } from 'react';
import {
  GlucoseReading,
  GlucoseUnit,
  InsulinLog,
  MealAnalysis,
  MealLog,
  NoteLog,
} from '../types/glucose';
import {
  analyzeMealResponse,
  computeIOBAt,
  formatGlucose,
  formatGlucoseDelta,
  getGlucoseTone,
  interpolateGlucoseAt,
} from '../utils/analytics';

interface TimelineOverlays {
  targetBand: boolean;
  iobCurve: boolean;
  meals: boolean;
  insulins: boolean;
  scans: boolean;
}

interface GlucoseTimelineChartProps {
  readings: GlucoseReading[];
  allReadingsSorted: GlucoseReading[];
  meals: MealLog[];
  insulins: InsulinLog[];
  allInsulinsSorted: InsulinLog[];
  notes: NoteLog[];
  windowStart: number;
  windowEnd: number;
  unit: GlucoseUnit;
  overlays: TimelineOverlays;
  onSelectMeal?: (meal: MealLog) => void;
  onEditMeal?: (meal: MealLog) => void;
  onEditInsulin?: (ins: InsulinLog) => void;
}

interface SelectedEvent {
  kind: 'meal' | 'insulin' | 'note';
  id: string;
  timestamp: number;
}

export const GlucoseTimelineChart: React.FC<GlucoseTimelineChartProps> = ({
  readings,
  allReadingsSorted,
  meals,
  insulins,
  allInsulinsSorted,
  notes,
  windowStart,
  windowEnd,
  unit,
  overlays,
  onEditMeal,
  onEditInsulin,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverTs, setHoverTs] = useState<number | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<SelectedEvent | null>(null);

  const width = 1120;
  const height = 400;
  const padLeft = 54;
  const padRight = 52;
  const padTop = 44; // Space for meal & insulin event markers
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const spanMs = Math.max(60 * 60 * 1000, windowEnd - windowStart);

  // Y scale in mg/dL
  const { yMin, yMax } = useMemo(() => {
    let maxVal = 240;
    let minVal = 50;
    for (const r of readings) {
      if (r.valueMgDl > maxVal) maxVal = r.valueMgDl;
      if (r.valueMgDl < minVal) minVal = r.valueMgDl;
    }
    const roundedMax = Math.min(400, Math.ceil((maxVal + 20) / 20) * 20);
    const roundedMin = Math.max(30, Math.floor((minVal - 10) / 10) * 10);
    return { yMin: roundedMin, yMax: Math.max(220, roundedMax) };
  }, [readings]);

  const xScale = (ts: number) =>
    padLeft + ((ts - windowStart) / spanMs) * plotW;

  const yScale = (mgDl: number) => {
    const ratio = (mgDl - yMin) / (yMax - yMin);
    return padTop + plotH - ratio * plotH;
  };

  // Build segmented SVG paths (break segments across >45min gaps)
  const historicPaths = useMemo(() => {
    const pts = readings.filter((r) => r.type === 'historic' || r.type === 'strip');
    const sourcePts = pts.length > 0 ? pts : readings;
    const segments: string[] = [];
    let currentPath = '';
    let prevTs = 0;

    for (const pt of sourcePts) {
      if (pt.timestamp < windowStart || pt.timestamp > windowEnd) continue;
      const x = xScale(pt.timestamp).toFixed(1);
      const y = yScale(pt.valueMgDl).toFixed(1);
      if (!currentPath || pt.timestamp - prevTs > 45 * 60 * 1000) {
        if (currentPath) segments.push(currentPath);
        currentPath = `M ${x} ${y}`;
      } else {
        currentPath += ` L ${x} ${y}`;
      }
      prevTs = pt.timestamp;
    }
    if (currentPath) segments.push(currentPath);
    return segments;
  }, [readings, windowStart, windowEnd, yMin, yMax]);

  const scanPoints = useMemo(
    () =>
      readings.filter(
        (r) =>
          r.type === 'scan' &&
          r.timestamp >= windowStart &&
          r.timestamp <= windowEnd
      ),
    [readings, windowStart, windowEnd]
  );

  // Build IOB series across the window
  const iobData = useMemo(() => {
    if (!overlays.iobCurve) return { path: '', areaPath: '', maxIob: 4 };
    const rapidInsulins = allInsulinsSorted.filter(
      (i) => i.insulinType === 'rapid'
    );
    const steps = 140;
    const samples: Array<{ ts: number; iob: number }> = [];
    let maxIob = 2;

    for (let i = 0; i <= steps; i++) {
      const ts = windowStart + (i / steps) * spanMs;
      const iob = computeIOBAt(ts, rapidInsulins);
      if (iob > maxIob) maxIob = iob;
      samples.push({ ts, iob });
    }

    const iobScaleMax = Math.ceil(maxIob * 1.15);
    const iobZoneHeight = plotH * 0.28;
    const baseY = padTop + plotH;

    const iobY = (val: number) =>
      baseY - (val / iobScaleMax) * iobZoneHeight;

    let path = '';
    samples.forEach((s, idx) => {
      const x = xScale(s.ts).toFixed(1);
      const y = iobY(s.iob).toFixed(1);
      path += idx === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
    });

    const areaPath =
      samples.length > 0
        ? `${path} L ${xScale(samples[samples.length - 1].ts).toFixed(
            1
          )} ${baseY.toFixed(1)} L ${xScale(samples[0].ts).toFixed(
            1
          )} ${baseY.toFixed(1)} Z`
        : '';

    return { path, areaPath, maxIob: iobScaleMax };
  }, [overlays.iobCurve, allInsulinsSorted, windowStart, spanMs, plotH]);

  // X-axis ticks
  const xTicks = useMemo(() => {
    const hours = spanMs / (3600 * 1000);
    const stepHours =
      hours <= 14 ? 2 : hours <= 26 ? 3 : hours <= 76 ? 12 : hours <= 180 ? 24 : 48;
    const stepMs = stepHours * 3600 * 1000;

    const first = new Date(windowStart);
    if (stepHours >= 24) {
      first.setHours(0, 0, 0, 0);
    } else {
      first.setMinutes(0, 0, 0);
      const rem = first.getHours() % stepHours;
      if (rem !== 0) first.setHours(first.getHours() + (stepHours - rem));
    }

    const ticks: Array<{ ts: number; label: string; isMidnight: boolean }> = [];
    for (let t = first.getTime(); t <= windowEnd; t += stepMs) {
      if (t < windowStart) continue;
      const d = new Date(t);
      const isMidnight = d.getHours() === 0 && d.getMinutes() === 0;
      const label =
        stepHours >= 24 || isMidnight
          ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
          : d.toLocaleTimeString(undefined, {
              hour: 'numeric',
              minute: '2-digit',
            });
      ticks.push({ ts: t, label, isMidnight });
    }
    return ticks;
  }, [windowStart, windowEnd, spanMs]);

  // Y-axis ticks
  const yTicks = useMemo(() => {
    const candidates = [54, 70, 120, 180, 250, 300, 350];
    return candidates.filter((v) => v >= yMin + 5 && v <= yMax - 5);
  }, [yMin, yMax]);

  // Hover inspection
  const hoverInfo = useMemo(() => {
    if (hoverTs === null) return null;
    const glucose = interpolateGlucoseAt(hoverTs, allReadingsSorted);
    const iob = computeIOBAt(hoverTs, allInsulinsSorted);
    const nearbyMeal = meals.find(
      (m) => Math.abs(m.timestamp - hoverTs) <= 25 * 60 * 1000
    );
    const nearbyInsulin = insulins.find(
      (i) => Math.abs(i.timestamp - hoverTs) <= 25 * 60 * 1000
    );
    return { ts: hoverTs, glucose, iob, nearbyMeal, nearbyInsulin };
  }, [hoverTs, allReadingsSorted, allInsulinsSorted, meals, insulins]);

  // Selected event inspection
  const selectedMealAnalysis: MealAnalysis | null = useMemo(() => {
    if (!selectedEvent || selectedEvent.kind !== 'meal') return null;
    const meal = meals.find((m) => m.id === selectedEvent.id);
    if (!meal) return null;
    return analyzeMealResponse(meal, allReadingsSorted, allInsulinsSorted);
  }, [selectedEvent, meals, allReadingsSorted, allInsulinsSorted]);

  const selectedInsulinObj = useMemo(() => {
    if (!selectedEvent || selectedEvent.kind !== 'insulin') return null;
    return insulins.find((i) => i.id === selectedEvent.id) || null;
  }, [selectedEvent, insulins]);

  const selectedNoteObj = useMemo(() => {
    if (!selectedEvent || selectedEvent.kind !== 'note') return null;
    return notes.find((n) => n.id === selectedEvent.id) || null;
  }, [selectedEvent, notes]);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    if (relX < padLeft || relX > padLeft + plotW) {
      setHoverTs(null);
      return;
    }
    const ts = windowStart + ((relX - padLeft) / plotW) * spanMs;
    setHoverTs(ts);
  };

  const targetTopY = yScale(180);
  const targetBotY = yScale(70);

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Chart Header */}
      <div className="px-4 lg:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Glucose Timeline & Event Overlay
          </h2>
          <p className="text-xs text-slate-500">
            Click any meal or insulin marker to highlight its 4-hour post-event glucose window
          </p>
        </div>

        {/* Clean unboxed legend */}
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-blue-600 inline-block" />
            <span>CGM Trace</span>
          </span>
          {overlays.targetBand && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-2.5 bg-emerald-500/20 border border-emerald-600/30 inline-block" />
              <span>Target ({unit === 'mg/dL' ? '70–180' : '3.9–10.0'})</span>
            </span>
          )}
          {overlays.meals && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
              <span>Meal</span>
            </span>
          )}
          {overlays.insulins && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-violet-600 inline-block" />
              <span>Insulin</span>
            </span>
          )}
          {overlays.iobCurve && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-2 bg-violet-500/25 border-t border-violet-600 inline-block" />
              <span>Est. IOB (u)</span>
            </span>
          )}
        </div>
      </div>

      {/* Main SVG Viewport */}
      <div className="relative p-2 sm:p-4">
        {readings.length === 0 && meals.length === 0 && insulins.length === 0 ? (
          <div className="h-[320px] flex flex-col items-center justify-center text-center px-4">
            <p className="text-sm font-medium text-slate-700">
              No readings in this time window
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md">
              Shift the date window above, switch to All Data, or import a LibreView CSV file to inspect glucose trends.
            </p>
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto select-none cursor-crosshair overflow-visible"
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setHoverTs(null)}
            role="img"
            aria-label="Continuous glucose monitor timeline with meal and insulin events"
          >
            {/* Target Range Shaded Band */}
            {overlays.targetBand && (
              <rect
                x={padLeft}
                y={Math.max(padTop, targetTopY)}
                width={plotW}
                height={Math.max(
                  0,
                  Math.min(padTop + plotH, targetBotY) -
                    Math.max(padTop, targetTopY)
                )}
                fill="rgba(22, 163, 74, 0.08)"
              />
            )}

            {/* Selected 4-hour post-event highlight window */}
            {selectedEvent && (
              <rect
                x={Math.max(padLeft, xScale(selectedEvent.timestamp))}
                y={padTop}
                width={Math.max(
                  0,
                  Math.min(
                    padLeft + plotW,
                    xScale(selectedEvent.timestamp + 4 * 3600 * 1000)
                  ) - Math.max(padLeft, xScale(selectedEvent.timestamp))
                )}
                height={plotH}
                fill={
                  selectedEvent.kind === 'meal'
                    ? 'rgba(217, 119, 6, 0.09)'
                    : 'rgba(124, 58, 237, 0.08)'
                }
              />
            )}

            {/* Horizontal Grid Lines & Left Y-Axis Labels */}
            {yTicks.map((val) => {
              const y = yScale(val);
              const isBoundary = val === 70 || val === 180;
              return (
                <g key={val}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={padLeft + plotW}
                    y2={y}
                    stroke={
                      val === 70
                        ? '#ef4444'
                        : val === 180
                          ? '#f59e0b'
                          : '#e2e8f0'
                    }
                    strokeWidth={isBoundary ? 1 : 0.8}
                    strokeDasharray={isBoundary ? '4 4' : undefined}
                    opacity={isBoundary ? 0.65 : 0.9}
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-slate-500 text-[11px] font-mono tabular-nums"
                  >
                    {formatGlucose(val, unit)}
                  </text>
                </g>
              );
            })}

            {/* Vertical Grid Lines & X-Axis Labels */}
            {xTicks.map((tk) => {
              const x = xScale(tk.ts);
              return (
                <g key={tk.ts}>
                  <line
                    x1={x}
                    y1={padTop}
                    x2={x}
                    y2={padTop + plotH}
                    stroke={tk.isMidnight ? '#cbd5e1' : '#f1f5f9'}
                    strokeWidth={tk.isMidnight ? 1.2 : 1}
                  />
                  <text
                    x={x}
                    y={padTop + plotH + 18}
                    textAnchor="middle"
                    className={`text-[11px] font-mono tabular-nums ${
                      tk.isMidnight
                        ? 'fill-slate-700 font-medium'
                        : 'fill-slate-400'
                    }`}
                  >
                    {tk.label}
                  </text>
                </g>
              );
            })}

            {/* Right Y-Axis IOB Labels */}
            {overlays.iobCurve && (
              <g>
                <text
                  x={padLeft + plotW + 8}
                  y={padTop + plotH}
                  textAnchor="start"
                  className="fill-violet-500 text-[10px] font-mono tabular-nums"
                >
                  0u
                </text>
                <text
                  x={padLeft + plotW + 8}
                  y={padTop + plotH * 0.72 + 4}
                  textAnchor="start"
                  className="fill-violet-500 text-[10px] font-mono tabular-nums"
                >
                  {iobData.maxIob}u IOB
                </text>
              </g>
            )}

            {/* Plot frame border */}
            <rect
              x={padLeft}
              y={padTop}
              width={plotW}
              height={plotH}
              fill="none"
              stroke="#cbd5e1"
              strokeWidth={1}
            />

            {/* IOB Area & Line */}
            {overlays.iobCurve && iobData.areaPath && (
              <g>
                <path d={iobData.areaPath} fill="rgba(124, 58, 237, 0.12)" />
                <path
                  d={iobData.path}
                  fill="none"
                  stroke="#7c3aed"
                  strokeWidth={1.35}
                  opacity={0.85}
                />
              </g>
            )}

            {/* Historic CGM Line Segments */}
            {historicPaths.map((d, idx) => (
              <path
                key={idx}
                d={d}
                fill="none"
                stroke="#2563eb"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}

            {/* Scan Points */}
            {overlays.scans &&
              scanPoints.map((pt) => {
                const cx = xScale(pt.timestamp);
                const cy = yScale(pt.valueMgDl);
                const tone = getGlucoseTone(pt.valueMgDl);
                return (
                  <circle
                    key={pt.id}
                    cx={cx}
                    cy={cy}
                    r={3.5}
                    fill="#ffffff"
                    stroke={tone.stroke}
                    strokeWidth={1.8}
                  />
                );
              })}

            {/* Notes Markers */}
            {notes.map((n) => {
              if (n.timestamp < windowStart || n.timestamp > windowEnd) {
                return null;
              }
              const x = xScale(n.timestamp);
              const isSelected = selectedEvent?.id === n.id;
              return (
                <g
                  key={n.id}
                  className="cursor-pointer"
                  onClick={() =>
                    setSelectedEvent(
                      isSelected
                        ? null
                        : { kind: 'note', id: n.id, timestamp: n.timestamp }
                    )
                  }
                >
                  <line
                    x1={x}
                    y1={padTop}
                    x2={x}
                    y2={padTop + plotH}
                    stroke="#0d9488"
                    strokeWidth={1}
                    strokeDasharray="2 3"
                    opacity={isSelected ? 0.9 : 0.45}
                  />
                  <polygon
                    points={`${x},${padTop - 10} ${x + 5},${padTop - 5} ${x},${padTop} ${x - 5},${padTop - 5}`}
                    fill={isSelected ? '#0f766e' : '#14b8a6'}
                  />
                </g>
              );
            })}

            {/* Insulin Markers */}
            {overlays.insulins &&
              insulins.map((ins) => {
                if (ins.timestamp < windowStart || ins.timestamp > windowEnd) {
                  return null;
                }
                const x = xScale(ins.timestamp);
                const isSelected = selectedEvent?.id === ins.id;
                const isRapid = ins.insulinType === 'rapid';
                return (
                  <g
                    key={ins.id}
                    className="cursor-pointer"
                    onClick={() =>
                      setSelectedEvent(
                        isSelected
                          ? null
                          : {
                              kind: 'insulin',
                              id: ins.id,
                              timestamp: ins.timestamp,
                            }
                      )
                    }
                  >
                    <line
                      x1={x}
                      y1={padTop}
                      x2={x}
                      y2={padTop + plotH}
                      stroke={isRapid ? '#7c3aed' : '#64748b'}
                      strokeWidth={isSelected ? 1.6 : 1}
                      strokeDasharray="3 3"
                      opacity={isSelected ? 0.9 : 0.45}
                    />
                    <circle
                      cx={x}
                      cy={padTop - 12}
                      r={isSelected ? 6.5 : 5}
                      fill={isRapid ? '#7c3aed' : '#475569'}
                      stroke="#ffffff"
                      strokeWidth={1.5}
                    />
                    <text
                      x={x}
                      y={padTop - 21}
                      textAnchor="middle"
                      className="fill-violet-700 text-[10px] font-mono tabular-nums font-medium"
                    >
                      {ins.units > 0 ? `${ins.units}u` : ''}
                    </text>
                  </g>
                );
              })}

            {/* Meal Markers */}
            {overlays.meals &&
              meals.map((meal) => {
                if (meal.timestamp < windowStart || meal.timestamp > windowEnd) {
                  return null;
                }
                const x = xScale(meal.timestamp);
                const isSelected = selectedEvent?.id === meal.id;
                const anchorGlucose = interpolateGlucoseAt(
                  meal.timestamp,
                  allReadingsSorted
                );
                const dotY =
                  anchorGlucose !== null ? yScale(anchorGlucose) : padTop + 20;

                return (
                  <g
                    key={meal.id}
                    className="cursor-pointer"
                    onClick={() =>
                      setSelectedEvent(
                        isSelected
                          ? null
                          : {
                              kind: 'meal',
                              id: meal.id,
                              timestamp: meal.timestamp,
                            }
                      )
                    }
                  >
                    <line
                      x1={x}
                      y1={padTop}
                      x2={x}
                      y2={padTop + plotH}
                      stroke="#d97706"
                      strokeWidth={isSelected ? 1.75 : 1}
                      opacity={isSelected ? 0.9 : 0.45}
                    />
                    <rect
                      x={x - (isSelected ? 6 : 5)}
                      y={padTop - 34}
                      width={isSelected ? 12 : 10}
                      height={isSelected ? 12 : 10}
                      rx={2}
                      fill="#d97706"
                      stroke="#ffffff"
                      strokeWidth={1.5}
                    />
                    <text
                      x={x}
                      y={padTop - 37}
                      textAnchor="middle"
                      className="fill-amber-700 text-[10px] font-mono tabular-nums font-medium"
                    >
                      {meal.carbsGrams}g
                    </text>
                    {anchorGlucose !== null && (
                      <circle
                        cx={x}
                        cy={dotY}
                        r={isSelected ? 5 : 3.5}
                        fill="#d97706"
                        stroke="#ffffff"
                        strokeWidth={1.5}
                      />
                    )}
                  </g>
                );
              })}

            {/* Interactive Crosshair */}
            {hoverInfo && (
              <g className="pointer-events-none">
                <line
                  x1={xScale(hoverInfo.ts)}
                  y1={padTop}
                  x2={xScale(hoverInfo.ts)}
                  y2={padTop + plotH}
                  stroke="#334155"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                {hoverInfo.glucose !== null && (
                  <circle
                    cx={xScale(hoverInfo.ts)}
                    cy={yScale(hoverInfo.glucose)}
                    r={4.5}
                    fill="#2563eb"
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                )}
              </g>
            )}
          </svg>
        )}

        {/* Monospace Crosshair Readout Strip */}
        <div className="mt-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-md flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums">
          {hoverInfo ? (
            <>
              <div className="flex flex-wrap items-center gap-3 text-slate-700">
                <span className="font-medium text-slate-900">
                  {new Date(hoverInfo.ts).toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span>
                  Glucose:{' '}
                  <strong className="text-slate-900">
                    {hoverInfo.glucose !== null
                      ? `${formatGlucose(hoverInfo.glucose, unit)} ${unit}`
                      : 'No reading'}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="text-violet-700">
                  Est. IOB: {hoverInfo.iob.toFixed(2)}u
                </span>
              </div>
              <div className="text-slate-600 truncate max-w-md">
                {hoverInfo.nearbyMeal
                  ? `Meal: ${hoverInfo.nearbyMeal.name} (${hoverInfo.nearbyMeal.carbsGrams}g)`
                  : hoverInfo.nearbyInsulin
                    ? `Insulin: ${hoverInfo.nearbyInsulin.units}u ${hoverInfo.nearbyInsulin.insulinType}`
                    : 'Move cursor across chart to inspect points'}
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between w-full text-slate-500">
              <span>Hover across the chart to inspect glucose and IOB at any timestamp</span>
              <span>
                {meals.length} meals · {insulins.length} doses in window
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Selected Event Inspector Drawer */}
      {(selectedMealAnalysis || selectedInsulinObj || selectedNoteObj) && (
        <div className="px-4 lg:px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
          {selectedMealAnalysis && (
            <>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-medium text-amber-700">Meal Event</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedMealAnalysis.meal.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {new Date(selectedMealAnalysis.meal.timestamp).toLocaleString(
                      undefined,
                      {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      }
                    )}
                  </span>
                </div>
                <div className="text-sm font-semibold text-slate-900">
                  {selectedMealAnalysis.meal.name} ({selectedMealAnalysis.meal.carbsGrams}g carbs)
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-600">
                  <span>
                    Baseline:{' '}
                    {selectedMealAnalysis.baselineMgDl !== null
                      ? `${formatGlucose(selectedMealAnalysis.baselineMgDl, unit)} ${unit}`
                      : '—'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Peak Δ:{' '}
                    {selectedMealAnalysis.peakDeltaMgDl !== null
                      ? `${formatGlucoseDelta(
                          selectedMealAnalysis.peakDeltaMgDl,
                          unit
                        )} ${unit} at +${selectedMealAnalysis.timeToPeakMin}m`
                      : '—'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Paired Rapid:{' '}
                    {selectedMealAnalysis.pairedInsulinUnits > 0
                      ? `${selectedMealAnalysis.pairedInsulinUnits}u (${
                          selectedMealAnalysis.preBolusMinutes !== null &&
                          selectedMealAnalysis.preBolusMinutes >= 0
                            ? `${selectedMealAnalysis.preBolusMinutes}m pre-bolus`
                            : `${Math.abs(
                                selectedMealAnalysis.preBolusMinutes ?? 0
                              )}m post-meal`
                        })`
                      : 'None'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {onEditMeal && (
                  <button
                    type="button"
                    onClick={() => onEditMeal(selectedMealAnalysis.meal)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    Edit Meal
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedEvent(null)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  Dismiss
                </button>
              </div>
            </>
          )}

          {selectedInsulinObj && (
            <>
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-medium text-violet-700">
                    {selectedInsulinObj.insulinType === 'rapid'
                      ? 'Rapid-Acting Insulin'
                      : 'Long-Acting Basal'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {new Date(selectedInsulinObj.timestamp).toLocaleString(
                      undefined,
                      {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      }
                    )}
                  </span>
                </div>
                <div className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                  {selectedInsulinObj.units} units
                  {selectedInsulinObj.brand ? ` · ${selectedInsulinObj.brand}` : ''}
                </div>
                {selectedInsulinObj.notes && (
                  <p className="text-xs text-slate-600">{selectedInsulinObj.notes}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {onEditInsulin && (
                  <button
                    type="button"
                    onClick={() => onEditInsulin(selectedInsulinObj)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    Edit Dose
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedEvent(null)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  Dismiss
                </button>
              </div>
            </>
          )}

          {selectedNoteObj && (
            <>
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-medium text-teal-700">
                    {selectedNoteObj.tag || 'Activity Note'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {new Date(selectedNoteObj.timestamp).toLocaleString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <div className="text-sm font-medium text-slate-900">
                  {selectedNoteObj.text}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
};
