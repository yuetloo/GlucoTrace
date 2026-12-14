export type GlucoseUnit = 'mg/dL' | 'mmol/L';

export type GlucoseReadingType = 'historic' | 'scan' | 'strip';

export type DataSource = 'libreview' | 'manual' | 'sample';

export interface GlucoseReading {
  id: string;
  timestamp: number; // Unix epoch ms
  valueMgDl: number;
  type: GlucoseReadingType;
  source: DataSource;
}

export type MealCategory = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';

export interface MealLog {
  id: string;
  timestamp: number;
  name: string;
  category: MealCategory;
  carbsGrams: number;
  proteinGrams?: number;
  fatGrams?: number;
  notes?: string;
  source: DataSource;
}

export type InsulinType = 'rapid' | 'long';

export interface InsulinLog {
  id: string;
  timestamp: number;
  insulinType: InsulinType;
  units: number;
  purpose?: 'meal' | 'correction' | 'basal';
  brand?: string;
  notes?: string;
  source: DataSource;
}

export type NoteTag = 'Exercise' | 'Stress' | 'Sleep' | 'Other';

export interface NoteLog {
  id: string;
  timestamp: number;
  text: string;
  tag?: NoteTag;
  source: DataSource;
}

export interface AppDataset {
  readings: GlucoseReading[];
  meals: MealLog[];
  insulins: InsulinLog[];
  notes: NoteLog[];
  datasetLabel: string;
  importedAt?: number;
  nativeUnit?: GlucoseUnit;
}

export interface MealResponsePoint {
  offsetMin: number;
  valueMgDl: number;
  deltaMgDl: number;
}

export interface MealAnalysis {
  meal: MealLog;
  baselineMgDl: number | null;
  peakMgDl: number | null;
  peakDeltaMgDl: number | null;
  timeToPeakMin: number | null;
  deltaAt60: number | null;
  deltaAt120: number | null;
  deltaAt240: number | null;
  aucIncremental: number | null;
  pairedInsulinUnits: number;
  preBolusMinutes: number | null; // positive = dosed BEFORE meal
  effectiveIcr: number | null;
  points: MealResponsePoint[];
}

export interface SummaryMetrics {
  readingCount: number;
  avgMgDl: number | null;
  gmiPercent: number | null;
  sdMgDl: number | null;
  cvPercent: number | null;
  minMgDl: number | null;
  maxMgDl: number | null;
  tirPercent: number;
  tbrPercent: number;
  tarPercent: number;
  veryLowPercent: number;
  veryHighPercent: number;
  totalCarbs: number;
  avgDailyCarbs: number;
  totalRapidUnits: number;
  totalLongUnits: number;
  avgDailyInsulin: number;
}
