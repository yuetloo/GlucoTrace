import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { CsvParseResult, parseLibreViewCsv } from './libreCsvParser';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfTextAtom {
  str: string;
  x: number;
  y: number;
  w: number;
}

interface PdfLine {
  page: number;
  y: number;
  atoms: PdfTextAtom[];
  text: string;
}

function joinAtomsToText(atoms: PdfTextAtom[]): string {
  if (atoms.length === 0) return '';
  let out = '';
  for (let i = 0; i < atoms.length; i++) {
    const cur = atoms[i];
    if (i === 0) {
      out += cur.str;
      continue;
    }
    const prev = atoms[i - 1];
    const gap = cur.x - (prev.x + prev.w);
    if (gap > 2.2 && !out.endsWith(' ') && !cur.str.startsWith(' ')) {
      out += ' ';
    }
    out += cur.str;
  }
  return out.trim();
}

function groupAtomsIntoLines(atoms: PdfTextAtom[], page: number): PdfLine[] {
  const sorted = [...atoms].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Array<{ y: number; atoms: PdfTextAtom[] }> = [];
  const yTolerance = 3.5;

  for (const atom of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last.y - atom.y) <= yTolerance) {
      last.atoms.push(atom);
    } else {
      rows.push({ y: atom.y, atoms: [atom] });
    }
  }

  return rows.map((row) => {
    row.atoms.sort((a, b) => a.x - b.x);
    return {
      page,
      y: row.y,
      atoms: row.atoms,
      text: joinAtomsToText(row.atoms),
    };
  });
}

function csvEscape(val: string): string {
  const cleaned = val.trim();
  if (!cleaned) return '';
  if (
    cleaned.includes(',') ||
    cleaned.includes('"') ||
    cleaned.includes('\n')
  ) {
    return `"${cleaned.replace(/"/g, '""')}"`;
  }
  return cleaned;
}

function isHeaderLineText(text: string): boolean {
  const low = text.toLowerCase();
  const hasTime =
    low.includes('device timestamp') ||
    low.includes('timestamp') ||
    low.includes('date');
  const hasMetric =
    low.includes('glucose') ||
    low.includes('record type') ||
    low.includes('value');
  return hasTime && hasMetric;
}

function looksLikeTimestampStart(text: string): boolean {
  return (
    /\d{1,4}[-/]\d{1,2}[-/]\d{1,4}/.test(text) ||
    /\d{1,2}:\d{2}/.test(text)
  );
}

/**
 * Strategy A: Extract raw comma-separated CSV lines if the PDF was generated
 * directly from plain CSV text (e.g. "Print to PDF" of a .csv file).
 */
function tryExtractRawCsvLines(lines: PdfLine[]): string | null {
  const headerIdx = lines.findIndex((l) => {
    const commaCount = (l.text.match(/,/g) || []).length;
    return commaCount >= 2 && isHeaderLineText(l.text);
  });

  if (headerIdx === -1) return null;

  const headerLine = lines[headerIdx].text;
  const expectedCommas = (headerLine.match(/,/g) || []).length;
  const csvLines: string[] = [headerLine];

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const t = lines[i].text.trim();
    if (!t) continue;
    // Skip repeated headers or page footers
    if (isHeaderLineText(t)) continue;
    if (/^page\s+\d+(\s+of\s+\d+)?$/i.test(t)) continue;

    const commas = (t.match(/,/g) || []).length;
    if (commas >= Math.max(2, Math.floor(expectedCommas * 0.5))) {
      csvLines.push(t);
    } else if (csvLines.length > 1 && commas > 0) {
      // Wrapped continuation of the previous CSV row
      csvLines[csvLines.length - 1] += t;
    }
  }

  return csvLines.length >= 2 ? csvLines.join('\n') : null;
}

/**
 * Split a PDF line's atoms into discrete cell clusters based on horizontal gap.
 */
function clusterLineIntoCells(
  atoms: PdfTextAtom[],
  gapThreshold = 9
): Array<{ xStart: number; xEnd: number; xCenter: number; text: string }> {
  if (atoms.length === 0) return [];
  const clusters: PdfTextAtom[][] = [[atoms[0]]];

  for (let i = 1; i < atoms.length; i++) {
    const prev = atoms[i - 1];
    const cur = atoms[i];
    const gap = cur.x - (prev.x + prev.w);
    if (gap > gapThreshold) {
      clusters.push([cur]);
    } else {
      clusters[clusters.length - 1].push(cur);
    }
  }

  return clusters.map((group) => {
    const xStart = group[0].x;
    const last = group[group.length - 1];
    const xEnd = last.x + last.w;
    return {
      xStart,
      xEnd,
      xCenter: (xStart + xEnd) / 2,
      text: joinAtomsToText(group),
    };
  });
}

/**
 * Strategy B: Reconstruct a spreadsheet/table-formatted PDF (from Excel,
 * Google Sheets, Numbers, or CSV-to-PDF tools) by aligning data atoms
 * to the x-coordinates of the detected table header columns.
 */
function tryExtractTablePdfToCsv(lines: PdfLine[]): string | null {
  const headerIdx = lines.findIndex((l) => isHeaderLineText(l.text));
  if (headerIdx === -1) return null;

  const headerLine = lines[headerIdx];
  const baseCells = clusterLineIntoCells(headerLine.atoms, 8);
  if (baseCells.length < 2) return null;

  // Merge wrapped multi-line table headers (e.g. "Historic Glucose" above "mg/dL")
  const headerCols = baseCells.map((c) => ({ ...c }));
  let dataStartIdx = headerIdx + 1;

  for (let lookahead = 1; lookahead <= 2; lookahead++) {
    const nextLine = lines[headerIdx + lookahead];
    if (!nextLine || nextLine.page !== headerLine.page) break;
    if (Math.abs(headerLine.y - nextLine.y) > 30) break;
    if (looksLikeTimestampStart(nextLine.text)) break;

    const nextCells = clusterLineIntoCells(nextLine.atoms, 8);
    // Attach each sub-header fragment to nearest header column
    for (const frag of nextCells) {
      let bestCol = headerCols[0];
      let bestDist = Math.abs(frag.xCenter - bestCol.xCenter);
      for (const col of headerCols) {
        const dist = Math.abs(frag.xCenter - col.xCenter);
        if (dist < bestDist) {
          bestDist = dist;
          bestCol = col;
        }
      }
      if (bestDist <= 48) {
        bestCol.text = `${bestCol.text} ${frag.text}`.trim();
        bestCol.xStart = Math.min(bestCol.xStart, frag.xStart);
        bestCol.xEnd = Math.max(bestCol.xEnd, frag.xEnd);
        bestCol.xCenter = (bestCol.xStart + bestCol.xEnd) / 2;
      }
    }
    dataStartIdx = headerIdx + lookahead + 1;
  }

  // Compute column horizontal intervals using midpoints between adjacent columns
  const bounds = headerCols.map((col, idx) => {
    const left =
      idx === 0
        ? -Infinity
        : (headerCols[idx - 1].xCenter + col.xCenter) / 2;
    const right =
      idx === headerCols.length - 1
        ? Infinity
        : (col.xCenter + headerCols[idx + 1].xCenter) / 2;
    return { col, left, right };
  });

  const csvRows: string[] = [
    headerCols.map((c) => csvEscape(c.text)).join(','),
  ];

  for (let i = dataStartIdx; i < lines.length; i++) {
    const line = lines[i];
    const t = line.text.trim();
    if (!t) continue;
    if (isHeaderLineText(t)) continue;
    if (/^page\s+\d+(\s+of\s+\d+)?$/i.test(t)) continue;
    // Skip wrapped sub-header text repeated at top of subsequent pages
    if (
      !looksLikeTimestampStart(t) &&
      /(mg\/dl|mmol\/l|\(grams\)|\(units\)|\(servings\))/i.test(t) &&
      t.length < 120
    ) {
      continue;
    }

    const rowCells: string[][] = Array.from(
      { length: headerCols.length },
      () => []
    );
    const cells = clusterLineIntoCells(line.atoms, 6);

    for (const cell of cells) {
      const targetIdx = bounds.findIndex(
        (b) => cell.xCenter >= b.left && cell.xCenter < b.right
      );
      if (targetIdx !== -1) {
        rowCells[targetIdx].push(cell.text);
      }
    }

    const joined = rowCells.map((parts) => parts.join(' ').trim());
    if (joined.some((v) => v.length > 0)) {
      csvRows.push(joined.map(csvEscape).join(','));
    }
  }

  return csvRows.length >= 2 ? csvRows.join('\n') : null;
}

/**
 * Strategy C: Fallback line-by-line timestamp + glucose extractor for
 * loosely formatted PDF exports.
 */
function tryFallbackLineExtraction(lines: PdfLine[]): string | null {
  const fullText = lines.map((l) => l.text).join('\n');
  const isMmol = /mmol\/l/i.test(fullText);
  const glucoseCol = isMmol
    ? 'Historic Glucose mmol/L'
    : 'Historic Glucose mg/dL';

  const tsRegex =
    /(\d{1,4}[-/]\d{1,2}[-/]\d{1,4}\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM))?)/i;

  const rows: string[] = [`Device Timestamp,Record Type,${glucoseCol}`];
  for (const line of lines) {
    const m = line.text.match(tsRegex);
    if (!m) continue;
    const tsText = m[1];
    const afterTs = line.text.slice((m.index ?? 0) + tsText.length);
    // Look for numeric tokens after timestamp (skip single-digit record type 0/1/2 if followed by glucose)
    const nums = Array.from(afterTs.matchAll(/\b(\d{1,3}(?:[.,]\d{1,2})?)\b/g))
      .map((x) => Number(x[1].replace(',', '.')))
      .filter((n) => Number.isFinite(n));

    const glucoseCandidate = nums.find((n) =>
      isMmol ? n >= 1.5 && n <= 35 : n >= 35 && n <= 500
    );
    if (glucoseCandidate !== undefined) {
      rows.push(`${csvEscape(tsText)},0,${glucoseCandidate}`);
    }
  }

  return rows.length >= 2 ? rows.join('\n') : null;
}

export interface PdfParseOutput {
  result: CsvParseResult;
  pageCount: number;
  extractionMode: 'raw-csv' | 'table-columns' | 'fallback-lines';
}

export async function parseLibreViewPdf(file: File): Promise<PdfParseOutput> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const allLines: PdfLine[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const atoms: PdfTextAtom[] = [];

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const str = item.str;
      if (!str || !str.trim()) continue;
      atoms.push({
        str,
        x: item.transform[4],
        y: item.transform[5],
        w: item.width,
      });
    }

    allLines.push(...groupAtomsIntoLines(atoms, pageNum));
  }

  if (allLines.length === 0) {
    return {
      pageCount: pdf.numPages,
      extractionMode: 'fallback-lines',
      result: {
        readings: [],
        meals: [],
        insulins: [],
        notes: [],
        detectedUnit: 'mg/dL',
        dateOrder: 'MDY',
        deviceInfo: '',
        skippedRows: 0,
        errors: [
          'No selectable text found in this PDF. Scanned image-only PDFs are not supported—please export a text PDF from your spreadsheet or upload the original LibreView CSV.',
        ],
      },
    };
  }

  // Try Strategy A (raw CSV lines inside PDF)
  const rawCsv = tryExtractRawCsvLines(allLines);
  if (rawCsv) {
    const parsed = parseLibreViewCsv(rawCsv);
    if (
      parsed.errors.length === 0 &&
      (parsed.readings.length > 0 ||
        parsed.meals.length > 0 ||
        parsed.insulins.length > 0)
    ) {
      return {
        result: parsed,
        pageCount: pdf.numPages,
        extractionMode: 'raw-csv',
      };
    }
  }

  // Try Strategy B (table/spreadsheet layout converted to PDF)
  const tableCsv = tryExtractTablePdfToCsv(allLines);
  if (tableCsv) {
    const parsed = parseLibreViewCsv(tableCsv);
    if (
      parsed.errors.length === 0 &&
      (parsed.readings.length > 0 ||
        parsed.meals.length > 0 ||
        parsed.insulins.length > 0)
    ) {
      return {
        result: parsed,
        pageCount: pdf.numPages,
        extractionMode: 'table-columns',
      };
    }
  }

  // Try Strategy C (timestamp + glucose fallback)
  const fallbackCsv = tryFallbackLineExtraction(allLines);
  if (fallbackCsv) {
    const parsed = parseLibreViewCsv(fallbackCsv);
    if (parsed.errors.length === 0 && parsed.readings.length > 0) {
      return {
        result: parsed,
        pageCount: pdf.numPages,
        extractionMode: 'fallback-lines',
      };
    }
  }

  return {
    pageCount: pdf.numPages,
    extractionMode: 'table-columns',
    result: {
      readings: [],
      meals: [],
      insulins: [],
      notes: [],
      detectedUnit: 'mg/dL',
      dateOrder: 'MDY',
      deviceInfo: '',
      skippedRows: 0,
      errors: [
        'Could not detect LibreView glucose columns or timestamp rows in this PDF. Ensure the PDF was converted directly from a LibreView CSV with selectable text.',
      ],
    },
  };
}
