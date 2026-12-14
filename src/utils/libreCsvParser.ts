import {
  AppDataset,
  GlucoseReading,
  GlucoseUnit,
  InsulinLog,
  MealCategory,
  MealLog,
  NoteLog,
} from '../types/glucose';

export const MGDL_PER_MMOL = 18.0182;

export interface CsvParseResult {
  readings: GlucoseReading[];
  meals: MealLog[];
  insulins: InsulinLog[];
  notes: NoteLog[];
  detectedUnit: GlucoseUnit;
  dateOrder: 'MDY' | 'DMY' | 'YMD';
  deviceInfo: string;
  skippedRows: number;
  errors: string[];
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function inferMealCategory(timestamp: number): MealCategory {
  const hour = new Date(timestamp).getHours();
  if (hour >= 5 && hour < 11) return 'Breakfast';
  if (hour >= 11 && hour < 15) return 'Lunch';
  if (hour >= 17 && hour < 22) return 'Dinner';
  return 'Snack';
}

function detectDateOrder(
  rawDates: string[],
  preferDMY: boolean
): 'MDY' | 'DMY' | 'YMD' {
  for (const raw of rawDates) {
    const clean = raw.trim();
    if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(clean)) {
      return 'YMD';
    }
    const m = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (m) {
      const first = parseInt(m[1], 10);
      const second = parseInt(m[2], 10);
      if (first > 12) return 'DMY';
      if (second > 12) return 'MDY';
    }
  }
  return preferDMY ? 'DMY' : 'MDY';
}

function parseTimestamp(
  raw: string,
  dateOrder: 'MDY' | 'DMY' | 'YMD'
): number | null {
  const text = raw.trim();
  if (!text) return null;

  // ISO-like YYYY-MM-DD HH:MM(:SS)?
  const isoMatch = text.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?)?/i
  );
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10) - 1;
    const day = parseInt(isoMatch[3], 10);
    let hour = isoMatch[4] ? parseInt(isoMatch[4], 10) : 0;
    const min = isoMatch[5] ? parseInt(isoMatch[5], 10) : 0;
    const sec = isoMatch[6] ? parseInt(isoMatch[6], 10) : 0;
    const ampm = isoMatch[7]?.toUpperCase();
    if (ampm === 'PM' && hour < 12) hour += 12;
    if (ampm === 'AM' && hour === 12) hour = 0;
    const d = new Date(year, month, day, hour, min, sec);
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }

  // MM-DD-YYYY HH:MM or DD-MM-YYYY HH:MM (with optional AM/PM)
  const dmyMatch = text.match(
    /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?/i
  );
  if (dmyMatch) {
    const p1 = parseInt(dmyMatch[1], 10);
    const p2 = parseInt(dmyMatch[2], 10);
    let year = parseInt(dmyMatch[3], 10);
    if (year < 100) year += 2000;
    let hour = parseInt(dmyMatch[4], 10);
    const min = parseInt(dmyMatch[5], 10);
    const sec = dmyMatch[6] ? parseInt(dmyMatch[6], 10) : 0;
    const ampm = dmyMatch[7]?.toUpperCase();
    if (ampm === 'PM' && hour < 12) hour += 12;
    if (ampm === 'AM' && hour === 12) hour = 0;

    const month = (dateOrder === 'DMY' ? p2 : p1) - 1;
    const day = dateOrder === 'DMY' ? p1 : p2;
    const d = new Date(year, month, day, hour, min, sec);
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }

  const fallback = Date.parse(text);
  return Number.isNaN(fallback) ? null : fallback;
}

function parseNum(val: string | undefined): number | null {
  if (!val) return null;
  const normalized = val.replace(',', '.').trim();
  if (!normalized) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

export function parseLibreViewCsv(csvText: string): CsvParseResult {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      readings: [],
      meals: [],
      insulins: [],
      notes: [],
      detectedUnit: 'mg/dL',
      dateOrder: 'MDY',
      deviceInfo: '',
      skippedRows: 0,
      errors: ['CSV file is empty or has fewer than 2 rows.'],
    };
  }

  // Find header row (usually row 1 or row 2 in LibreView exports)
  let headerIndex = -1;
  let delimiter = ',';

  for (let i = 0; i < Math.min(lines.length, 8); i++) {
    const lineLower = lines[i].toLowerCase();
    const commaCount = (lines[i].match(/,/g) || []).length;
    const semiCount = (lines[i].match(/;/g) || []).length;
    const candidateDelimiter = semiCount > commaCount ? ';' : ',';

    if (
      (lineLower.includes('device timestamp') ||
        lineLower.includes('timestamp') ||
        lineLower.includes('date')) &&
      (lineLower.includes('glucose') ||
        lineLower.includes('record type') ||
        lineLower.includes('value'))
    ) {
      headerIndex = i;
      delimiter = candidateDelimiter;
      break;
    }
  }

  if (headerIndex === -1) {
    return {
      readings: [],
      meals: [],
      insulins: [],
      notes: [],
      detectedUnit: 'mg/dL',
      dateOrder: 'MDY',
      deviceInfo: '',
      skippedRows: 0,
      errors: [
        'Could not locate LibreView header row (expected columns like "Device Timestamp" and "Historic Glucose mg/dL" or "mmol/L").',
      ],
    };
  }

  const headers = splitCsvLine(lines[headerIndex], delimiter).map((h) =>
    h.toLowerCase()
  );

  const findCol = (...patterns: string[]): number => {
    for (const p of patterns) {
      const idx = headers.findIndex((h) => h.includes(p));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const colDevice = findCol('device');
  const colTimestamp = findCol('device timestamp', 'timestamp', 'date/time', 'date');
  const colRecordType = findCol('record type');
  const colHistoricMg = findCol('historic glucose mg/dl');
  const colScanMg = findCol('scan glucose mg/dl');
  const colStripMg = findCol('strip glucose mg/dl');
  const colHistoricMmol = findCol('historic glucose mmol/l');
  const colScanMmol = findCol('scan glucose mmol/l');
  const colStripMmol = findCol('strip glucose mmol/l');
  const colGenericGlucose = findCol('glucose', 'value');

  const colNonNumericFood = findCol('non-numeric food');
  const colCarbsGrams = findCol('carbohydrates (grams)', 'carbs');
  const colRapidUnits = findCol('rapid-acting insulin (units)');
  const colNonNumericRapid = findCol('non-numeric rapid-acting insulin');
  const colLongUnits = findCol('long-acting insulin (units)');
  const colNonNumericLong = findCol('non-numeric long-acting insulin');
  const colMealInsulin = findCol('meal insulin (units)');
  const colCorrectionInsulin = findCol('correction insulin (units)');
  const colNotes = findCol('notes');

  if (colTimestamp === -1) {
    return {
      readings: [],
      meals: [],
      insulins: [],
      notes: [],
      detectedUnit: 'mg/dL',
      dateOrder: 'MDY',
      deviceInfo: '',
      skippedRows: 0,
      errors: ['No timestamp column found in CSV header.'],
    };
  }

  const isMmol =
    colHistoricMmol !== -1 ||
    colScanMmol !== -1 ||
    colStripMmol !== -1 ||
    headers.some((h) => h.includes('mmol/l'));
  const detectedUnit: GlucoseUnit = isMmol ? 'mmol/L' : 'mg/dL';

  const dataRows = lines
    .slice(headerIndex + 1)
    .map((line) => splitCsvLine(line, delimiter));

  const sampleTimestamps = dataRows
    .slice(0, 120)
    .map((r) => r[colTimestamp] || '')
    .filter(Boolean);
  const dateOrder = detectDateOrder(sampleTimestamps, isMmol);

  const readings: GlucoseReading[] = [];
  const meals: MealLog[] = [];
  const insulins: InsulinLog[] = [];
  const notes: NoteLog[] = [];
  const devices = new Set<string>();
  let skippedRows = 0;

  dataRows.forEach((cols, idx) => {
    const rawTs = cols[colTimestamp];
    const ts = rawTs ? parseTimestamp(rawTs, dateOrder) : null;
    if (!ts) {
      skippedRows++;
      return;
    }

    if (colDevice !== -1 && cols[colDevice]) {
      devices.add(cols[colDevice]);
    }

    const recordType = colRecordType !== -1 ? cols[colRecordType]?.trim() : '';
    const noteText = colNotes !== -1 ? cols[colNotes]?.trim() || '' : '';

    // Parse glucose values
    const toMgDl = (val: number, mmolSource: boolean) =>
      mmolSource ? Math.round(val * MGDL_PER_MMOL) : Math.round(val);

    const histVal =
      colHistoricMg !== -1
        ? parseNum(cols[colHistoricMg])
        : colHistoricMmol !== -1
          ? parseNum(cols[colHistoricMmol])
          : null;
    const scanVal =
      colScanMg !== -1
        ? parseNum(cols[colScanMg])
        : colScanMmol !== -1
          ? parseNum(cols[colScanMmol])
          : null;
    const stripVal =
      colStripMg !== -1
        ? parseNum(cols[colStripMg])
        : colStripMmol !== -1
          ? parseNum(cols[colStripMmol])
          : null;

    if (histVal !== null && histVal > 0) {
      readings.push({
        id: `lv-h-${ts}-${idx}`,
        timestamp: ts,
        valueMgDl: toMgDl(histVal, colHistoricMmol !== -1 && colHistoricMg === -1),
        type: 'historic',
        source: 'libreview',
      });
    } else if (scanVal !== null && scanVal > 0) {
      readings.push({
        id: `lv-s-${ts}-${idx}`,
        timestamp: ts,
        valueMgDl: toMgDl(scanVal, colScanMmol !== -1 && colScanMg === -1),
        type: 'scan',
        source: 'libreview',
      });
    } else if (stripVal !== null && stripVal > 0) {
      readings.push({
        id: `lv-b-${ts}-${idx}`,
        timestamp: ts,
        valueMgDl: toMgDl(stripVal, colStripMmol !== -1 && colStripMg === -1),
        type: 'strip',
        source: 'libreview',
      });
    } else if (
      colHistoricMg === -1 &&
      colHistoricMmol === -1 &&
      colGenericGlucose !== -1
    ) {
      const genericVal = parseNum(cols[colGenericGlucose]);
      if (genericVal !== null && genericVal > 0) {
        readings.push({
          id: `lv-g-${ts}-${idx}`,
          timestamp: ts,
          valueMgDl: toMgDl(genericVal, isMmol || genericVal < 35),
          type: 'historic',
          source: 'libreview',
        });
      }
    }

    // Parse food / carbs
    const carbs = colCarbsGrams !== -1 ? parseNum(cols[colCarbsGrams]) : null;
    const hasFoodFlag =
      colNonNumericFood !== -1 && cols[colNonNumericFood] === '1';
    if ((carbs !== null && carbs > 0) || hasFoodFlag || recordType === '5') {
      const mealName = noteText || (carbs ? `Meal (${carbs}g carbs)` : 'Logged Meal');
      meals.push({
        id: `lv-meal-${ts}-${idx}`,
        timestamp: ts,
        name: mealName,
        category: inferMealCategory(ts),
        carbsGrams: carbs ?? 0,
        notes: noteText || undefined,
        source: 'libreview',
      });
    }

    // Parse rapid-acting insulin
    const rapidUnits =
      colRapidUnits !== -1 ? parseNum(cols[colRapidUnits]) : null;
    const mealUnits =
      colMealInsulin !== -1 ? parseNum(cols[colMealInsulin]) : null;
    const corrUnits =
      colCorrectionInsulin !== -1 ? parseNum(cols[colCorrectionInsulin]) : null;

    const totalRapid =
      rapidUnits ?? ((mealUnits ?? 0) + (corrUnits ?? 0) || null);
    if (totalRapid !== null && totalRapid > 0) {
      insulins.push({
        id: `lv-rapid-${ts}-${idx}`,
        timestamp: ts,
        insulinType: 'rapid',
        units: totalRapid,
        purpose:
          corrUnits && !mealUnits
            ? 'correction'
            : mealUnits
              ? 'meal'
              : 'meal',
        notes: noteText || undefined,
        source: 'libreview',
      });
    } else if (
      colNonNumericRapid !== -1 &&
      cols[colNonNumericRapid] === '1'
    ) {
      insulins.push({
        id: `lv-rapid-nn-${ts}-${idx}`,
        timestamp: ts,
        insulinType: 'rapid',
        units: 0,
        purpose: 'meal',
        notes: noteText || 'Non-numeric rapid insulin entry in LibreView',
        source: 'libreview',
      });
    }

    // Parse long-acting insulin
    const longUnits = colLongUnits !== -1 ? parseNum(cols[colLongUnits]) : null;
    if (longUnits !== null && longUnits > 0) {
      insulins.push({
        id: `lv-long-${ts}-${idx}`,
        timestamp: ts,
        insulinType: 'long',
        units: longUnits,
        purpose: 'basal',
        notes: noteText || undefined,
        source: 'libreview',
      });
    } else if (colNonNumericLong !== -1 && cols[colNonNumericLong] === '1') {
      insulins.push({
        id: `lv-long-nn-${ts}-${idx}`,
        timestamp: ts,
        insulinType: 'long',
        units: 0,
        purpose: 'basal',
        notes: noteText || 'Non-numeric basal insulin entry in LibreView',
        source: 'libreview',
      });
    }

    // Standalone note (Record Type 6)
    if (recordType === '6' && noteText && !carbs && !totalRapid && !longUnits) {
      notes.push({
        id: `lv-note-${ts}-${idx}`,
        timestamp: ts,
        text: noteText,
        source: 'libreview',
      });
    }
  });

  readings.sort((a, b) => a.timestamp - b.timestamp);
  meals.sort((a, b) => a.timestamp - b.timestamp);
  insulins.sort((a, b) => a.timestamp - b.timestamp);
  notes.sort((a, b) => a.timestamp - b.timestamp);

  return {
    readings,
    meals,
    insulins,
    notes,
    detectedUnit,
    dateOrder,
    deviceInfo: Array.from(devices).join(', ') || 'FreeStyle Libre',
    skippedRows,
    errors:
      readings.length === 0 && meals.length === 0 && insulins.length === 0
        ? ['No valid glucose readings or log entries found in the CSV.']
        : [],
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatLibreTimestamp(ts: number): string {
  const d = new Date(ts);
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}-${d.getFullYear()} ${pad2(
    d.getHours()
  )}:${pad2(d.getMinutes())}`;
}

export function exportLibreViewCompatibleCsv(dataset: AppDataset): string {
  const headerTop = `Glucose Data,Generated on,${formatLibreTimestamp(
    Date.now()
  )},Generated by,GlucoTrace`;
  const columns = [
    'Device',
    'Serial Number',
    'Device Timestamp',
    'Record Type',
    'Historic Glucose mg/dL',
    'Scan Glucose mg/dL',
    'Non-numeric Food',
    'Carbohydrates (grams)',
    'Carbohydrates (servings)',
    'Insulin Type',
    'Non-numeric Rapid-Acting Insulin',
    'Rapid-Acting Insulin (units)',
    'Non-numeric Long-Acting Insulin',
    'Long-Acting Insulin (units)',
    'Notes',
    'Strip Glucose mg/dL',
    'Ketone mmol/L',
    'Meal Insulin (units)',
    'Correction Insulin (units)',
    'User Change Insulin (units)',
  ].join(',');

  type RowItem = { ts: number; line: string };
  const rows: RowItem[] = [];

  for (const r of dataset.readings) {
    const isHist = r.type === 'historic';
    const isScan = r.type === 'scan';
    const isStrip = r.type === 'strip';
    const recType = isHist ? '0' : isScan ? '1' : '2';
    rows.push({
      ts: r.timestamp,
      line: [
        'FreeStyle Libre 3',
        'GLUCOTRACE-CSV',
        formatLibreTimestamp(r.timestamp),
        recType,
        isHist ? String(Math.round(r.valueMgDl)) : '',
        isScan ? String(Math.round(r.valueMgDl)) : '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        isStrip ? String(Math.round(r.valueMgDl)) : '',
        '',
        '',
        '',
        '',
      ].join(','),
    });
  }

  for (const m of dataset.meals) {
    const safeName = `"${m.name.replace(/"/g, '""')}"`;
    rows.push({
      ts: m.timestamp,
      line: [
        'GlucoTrace Log',
        'MANUAL',
        formatLibreTimestamp(m.timestamp),
        '5',
        '',
        '',
        '1',
        String(m.carbsGrams),
        '',
        '',
        '',
        '',
        '',
        '',
        safeName,
        '',
        '',
        '',
        '',
        '',
      ].join(','),
    });
  }

  for (const ins of dataset.insulins) {
    const safeNotes = ins.notes
      ? `"${ins.notes.replace(/"/g, '""')}"`
      : `"${ins.purpose || ins.insulinType}"`;
    rows.push({
      ts: ins.timestamp,
      line: [
        'GlucoTrace Log',
        'MANUAL',
        formatLibreTimestamp(ins.timestamp),
        '4',
        '',
        '',
        '',
        '',
        '',
        ins.insulinType === 'rapid' ? 'Rapid-Acting' : 'Long-Acting',
        '',
        ins.insulinType === 'rapid' ? String(ins.units) : '',
        '',
        ins.insulinType === 'long' ? String(ins.units) : '',
        safeNotes,
        '',
        '',
        ins.purpose === 'meal' ? String(ins.units) : '',
        ins.purpose === 'correction' ? String(ins.units) : '',
        '',
      ].join(','),
    });
  }

  rows.sort((a, b) => a.ts - b.ts);
  return [headerTop, columns, ...rows.map((r) => r.line)].join('\n');
}
