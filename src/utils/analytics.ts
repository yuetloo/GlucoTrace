import {
  GlucoseReading,
  GlucoseUnit,
  InsulinLog,
  MealAnalysis,
  MealLog,
  MealResponsePoint,
  SummaryMetrics,
} from '../types/glucose';
import { MGDL_PER_MMOL } from './libreCsvParser';

export function convertGlucose(valueMgDl: number, unit: GlucoseUnit): number {
  if (unit === 'mg/dL') return Math.round(valueMgDl);
  return Math.round((valueMgDl / MGDL_PER_MMOL) * 10) / 10;
}

export function formatGlucose(valueMgDl: number, unit: GlucoseUnit): string {
  if (unit === 'mg/dL') return String(Math.round(valueMgDl));
  return (valueMgDl / MGDL_PER_MMOL).toFixed(1);
}

export function formatGlucoseDelta(
  deltaMgDl: number,
  unit: GlucoseUnit
): string {
  const sign = deltaMgDl > 0 ? '+' : deltaMgDl < 0 ? '−' : '';
  const absVal = Math.abs(deltaMgDl);
  if (unit === 'mg/dL') return `${sign}${Math.round(absVal)}`;
  return `${sign}${(absVal / MGDL_PER_MMOL).toFixed(1)}`;
}

export function getGlucoseTone(valueMgDl: number): {
  label: string;
  textClass: string;
  stroke: string;
} {
  if (valueMgDl < 70) {
    return {
      label: 'Low',
      textClass: 'text-rose-600',
      stroke: '#dc2626',
    };
  }
  if (valueMgDl > 250) {
    return {
      label: 'Very High',
      textClass: 'text-amber-700',
      stroke: '#b45309',
    };
  }
  if (valueMgDl > 180) {
    return {
      label: 'Elevated',
      textClass: 'text-amber-600',
      stroke: '#d97706',
    };
  }
  return {
    label: 'In Range',
    textClass: 'text-emerald-600',
    stroke: '#16a34a',
  };
}

/**
 * Rapid-acting insulin activity curve (Walsh / bilinear 4-hour model).
 * Returns fraction [0..1] of dose still active at `elapsedMinutes`.
 */
export function remainingInsulinFraction(
  elapsedMinutes: number,
  diaHours = 4
): number {
  if (elapsedMinutes < 0) return 0;
  const diaMin = diaHours * 60;
  if (elapsedMinutes >= diaMin) return 0;

  // Exponential-style rapid analog curve (peak ~55-75 min, tail to 4h)
  const tau = 55;
  const td = diaMin;
  const a = (2 * tau) / td;
  const S = 1 / (1 - a + (1 + a) * Math.exp(-td / tau));
  const iob =
    1 -
    S *
      (1 - a) *
      ((Math.pow(elapsedMinutes, 2) / (tau * td * (1 - a))) -
        elapsedMinutes / tau -
        1) *
      Math.exp(-elapsedMinutes / tau);

  // Fallback smooth curve bounded cleanly to [0, 1]
  const tNorm = elapsedMinutes / diaMin;
  const smooth = Math.pow(1 - tNorm, 1.85) * (1 + 0.65 * tNorm);
  void iob;
  return Math.max(0, Math.min(1, smooth));
}

export function computeIOBAt(
  timestamp: number,
  rapidInsulins: InsulinLog[],
  diaHours = 4
): number {
  const windowMs = diaHours * 3600 * 1000;
  let total = 0;
  for (const ins of rapidInsulins) {
    if (ins.insulinType !== 'rapid' || ins.units <= 0) continue;
    const diffMs = timestamp - ins.timestamp;
    if (diffMs >= 0 && diffMs <= windowMs) {
      total += ins.units * remainingInsulinFraction(diffMs / 60000, diaHours);
    }
  }
  return Math.round(total * 100) / 100;
}

export function interpolateGlucoseAt(
  timestamp: number,
  sortedReadings: GlucoseReading[],
  maxGapMs = 40 * 60 * 1000
): number | null {
  if (sortedReadings.length === 0) return null;

  // Binary search for insertion point
  let lo = 0;
  let hi = sortedReadings.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const ts = sortedReadings[mid].timestamp;
    if (ts === timestamp) return sortedReadings[mid].valueMgDl;
    if (ts < timestamp) lo = mid + 1;
    else hi = mid - 1;
  }

  const prev = hi >= 0 ? sortedReadings[hi] : null;
  const next = lo < sortedReadings.length ? sortedReadings[lo] : null;

  if (prev && next) {
    const gap = next.timestamp - prev.timestamp;
    if (gap <= maxGapMs && gap > 0) {
      const ratio = (timestamp - prev.timestamp) / gap;
      return prev.valueMgDl + ratio * (next.valueMgDl - prev.valueMgDl);
    }
  }

  if (prev && timestamp - prev.timestamp <= 20 * 60 * 1000) {
    return prev.valueMgDl;
  }
  if (next && next.timestamp - timestamp <= 20 * 60 * 1000) {
    return next.valueMgDl;
  }
  return null;
}

export function computeSummaryMetrics(
  readings: GlucoseReading[],
  meals: MealLog[],
  insulins: InsulinLog[],
  windowDays: number
): SummaryMetrics {
  const totalCarbs = meals.reduce((sum, m) => sum + (m.carbsGrams || 0), 0);
  const totalRapidUnits = insulins
    .filter((i) => i.insulinType === 'rapid')
    .reduce((sum, i) => sum + (i.units || 0), 0);
  const totalLongUnits = insulins
    .filter((i) => i.insulinType === 'long')
    .reduce((sum, i) => sum + (i.units || 0), 0);

  const days = Math.max(1, windowDays);

  if (readings.length === 0) {
    return {
      readingCount: 0,
      avgMgDl: null,
      gmiPercent: null,
      sdMgDl: null,
      cvPercent: null,
      minMgDl: null,
      maxMgDl: null,
      tirPercent: 0,
      tbrPercent: 0,
      tarPercent: 0,
      veryLowPercent: 0,
      veryHighPercent: 0,
      totalCarbs,
      avgDailyCarbs: totalCarbs / days,
      totalRapidUnits,
      totalLongUnits,
      avgDailyInsulin: (totalRapidUnits + totalLongUnits) / days,
    };
  }

  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  let inRange = 0;
  let below = 0;
  let above = 0;
  let veryLow = 0;
  let veryHigh = 0;

  for (const r of readings) {
    const v = r.valueMgDl;
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
    if (v < 54) veryLow++;
    if (v < 70) below++;
    else if (v > 180) above++;
    else inRange++;
    if (v > 250) veryHigh++;
  }

  const n = readings.length;
  const avg = sum / n;
  const variance =
    readings.reduce((acc, r) => acc + Math.pow(r.valueMgDl - avg, 2), 0) / n;
  const sd = Math.sqrt(variance);
  const cv = avg > 0 ? (sd / avg) * 100 : 0;
  const gmi = 3.31 + 0.02392 * avg;

  return {
    readingCount: n,
    avgMgDl: avg,
    gmiPercent: gmi,
    sdMgDl: sd,
    cvPercent: cv,
    minMgDl: min,
    maxMgDl: max,
    tirPercent: (inRange / n) * 100,
    tbrPercent: (below / n) * 100,
    tarPercent: (above / n) * 100,
    veryLowPercent: (veryLow / n) * 100,
    veryHighPercent: (veryHigh / n) * 100,
    totalCarbs,
    avgDailyCarbs: totalCarbs / days,
    totalRapidUnits,
    totalLongUnits,
    avgDailyInsulin: (totalRapidUnits + totalLongUnits) / days,
  };
}

export function analyzeMealResponse(
  meal: MealLog,
  sortedReadings: GlucoseReading[],
  sortedInsulins: InsulinLog[]
): MealAnalysis {
  const baseline = interpolateGlucoseAt(meal.timestamp, sortedReadings);

  const offsets = [
    -30, -15, 0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 195,
    210, 225, 240,
  ];
  const points: MealResponsePoint[] = [];

  if (baseline !== null) {
    for (const offsetMin of offsets) {
      const val = interpolateGlucoseAt(
        meal.timestamp + offsetMin * 60000,
        sortedReadings
      );
      if (val !== null) {
        points.push({
          offsetMin,
          valueMgDl: val,
          deltaMgDl: val - baseline,
        });
      }
    }
  }

  const postPoints = points.filter((p) => p.offsetMin >= 0);
  let peakMgDl: number | null = null;
  let peakDeltaMgDl: number | null = null;
  let timeToPeakMin: number | null = null;

  if (postPoints.length > 0 && baseline !== null) {
    let best = postPoints[0];
    for (const pt of postPoints) {
      if (pt.valueMgDl > best.valueMgDl) best = pt;
    }
    peakMgDl = best.valueMgDl;
    peakDeltaMgDl = best.deltaMgDl;
    timeToPeakMin = best.offsetMin;
  }

  const findAt = (targetOffset: number): number | null => {
    const pt = points.find((p) => p.offsetMin === targetOffset);
    return pt ? pt.deltaMgDl : null;
  };

  // Positive incremental AUC (trapezoidal) from T=0..240 in (mg/dL * hr)
  let aucIncremental: number | null = null;
  if (postPoints.length >= 3) {
    let area = 0;
    for (let i = 1; i < postPoints.length; i++) {
      const p1 = postPoints[i - 1];
      const p2 = postPoints[i];
      const dtHours = (p2.offsetMin - p1.offsetMin) / 60;
      const d1 = Math.max(0, p1.deltaMgDl);
      const d2 = Math.max(0, p2.deltaMgDl);
      area += ((d1 + d2) / 2) * dtHours;
    }
    aucIncremental = Math.round(area);
  }

  // Pair rapid-acting insulin within [-60m, +45m] of meal
  const pairedRapid = sortedInsulins.filter(
    (ins) =>
      ins.insulinType === 'rapid' &&
      ins.units > 0 &&
      ins.timestamp >= meal.timestamp - 60 * 60000 &&
      ins.timestamp <= meal.timestamp + 45 * 60000
  );

  const pairedInsulinUnits = pairedRapid.reduce((s, i) => s + i.units, 0);
  let preBolusMinutes: number | null = null;
  if (pairedRapid.length > 0) {
    // Choose closest or earliest meal-related dose
    const primaryDose = pairedRapid[0];
    preBolusMinutes = Math.round(
      (meal.timestamp - primaryDose.timestamp) / 60000
    );
  }

  const effectiveIcr =
    pairedInsulinUnits > 0 && meal.carbsGrams > 0
      ? Math.round((meal.carbsGrams / pairedInsulinUnits) * 10) / 10
      : null;

  return {
    meal,
    baselineMgDl: baseline,
    peakMgDl,
    peakDeltaMgDl,
    timeToPeakMin,
    deltaAt60: findAt(60),
    deltaAt120: findAt(120),
    deltaAt240: findAt(240),
    aucIncremental,
    pairedInsulinUnits,
    preBolusMinutes,
    effectiveIcr,
    points,
  };
}

export function computeLinearRegression(
  pairs: Array<{ x: number; y: number }>
): { slope: number; intercept: number; r: number } | null {
  const n = pairs.length;
  if (n < 3) return null;

  let sumX = 0;
  let sumY = 0;
  for (const p of pairs) {
    sumX += p.x;
    sumY += p.y;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let num = 0;
  let denX = 0;
  let denY = 0;
  for (const p of pairs) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  if (denX === 0 || denY === 0) return null;
  const slope = num / denX;
  const intercept = meanY - slope * meanX;
  const r = num / Math.sqrt(denX * denY);
  return { slope, intercept, r };
}
