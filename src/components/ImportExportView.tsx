import React, { useRef, useState } from 'react';
import { Download, FileSpreadsheet, RotateCcw, Upload } from 'lucide-react';
import { AppDataset, GlucoseUnit } from '../types/glucose';
import {
  CsvParseResult,
  exportLibreViewCompatibleCsv,
  parseLibreViewCsv,
} from '../utils/libreCsvParser';
import { parseLibreViewPdf } from '../utils/librePdfParser';
import { createSampleDataset } from '../data/sampleData';

interface ImportExportViewProps {
  dataset: AppDataset;
  onApplyCsvImport: (
    result: CsvParseResult,
    mode: 'replace-cgm-keep-manual' | 'merge' | 'replace-all',
    fileName: string
  ) => void;
  onRestoreJsonBackup: (nextDataset: AppDataset) => void;
  onResetToSample: () => void;
  onClearAll: () => void;
  onChangeUnit: (unit: GlucoseUnit) => void;
}

export const ImportExportView: React.FC<ImportExportViewProps> = ({
  dataset,
  onApplyCsvImport,
  onRestoreJsonBackup,
  onResetToSample,
  onClearAll,
  onChangeUnit,
}) => {
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [pendingCsv, setPendingCsv] = useState<{
    fileName: string;
    result: CsvParseResult;
    sourceNote?: string;
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleImportFile = async (file: File) => {
    setErrorMessage(null);
    setStatusMessage(null);
    const lowerName = file.name.toLowerCase();
    const isPdf =
      lowerName.endsWith('.pdf') || file.type === 'application/pdf';

    if (isPdf) {
      setIsParsing(true);
      try {
        const { result, pageCount, extractionMode } =
          await parseLibreViewPdf(file);
        if (result.errors.length > 0) {
          setErrorMessage(result.errors.join(' '));
          setPendingCsv(null);
          return;
        }
        const modeLabel =
          extractionMode === 'raw-csv'
            ? 'raw CSV text'
            : extractionMode === 'table-columns'
              ? 'table columns'
              : 'timestamp rows';
        setPendingCsv({
          fileName: file.name,
          result,
          sourceNote: `PDF (${pageCount} ${
            pageCount === 1 ? 'page' : 'pages'
          } · ${modeLabel})`,
        });
      } catch {
        setErrorMessage('Could not read or parse the selected PDF file.');
      } finally {
        setIsParsing(false);
      }
      return;
    }

    try {
      const text = await file.text();
      const parsed = parseLibreViewCsv(text);
      if (parsed.errors.length > 0) {
        setErrorMessage(parsed.errors.join(' '));
        setPendingCsv(null);
        return;
      }
      setPendingCsv({ fileName: file.name, result: parsed });
    } catch {
      setErrorMessage('Could not read the selected CSV file.');
    }
  };

  const handleJsonRestore = async (file: File) => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as AppDataset;
      if (
        !Array.isArray(parsed.readings) ||
        !Array.isArray(parsed.meals) ||
        !Array.isArray(parsed.insulins)
      ) {
        setErrorMessage('Invalid GlucoTrace JSON backup file.');
        return;
      }
      onRestoreJsonBackup(parsed);
      setStatusMessage(
        `Restored backup (${parsed.readings.length} readings, ${parsed.meals.length} meals, ${parsed.insulins.length} doses).`
      );
    } catch {
      setErrorMessage('Failed to parse JSON backup file.');
    }
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadSampleCsv = () => {
    const sample = createSampleDataset();
    const csv = exportLibreViewCompatibleCsv(sample);
    downloadFile(csv, 'libreview_sample_7day.csv', 'text/csv;charset=utf-8');
  };

  const handleExportEnrichedCsv = () => {
    const csv = exportLibreViewCompatibleCsv(dataset);
    downloadFile(
      csv,
      `glucotrace_enriched_${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv;charset=utf-8'
    );
  };

  const handleExportJson = () => {
    downloadFile(
      JSON.stringify(dataset, null, 2),
      `glucotrace_backup_${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
  };

  const pendingRange =
    pendingCsv && pendingCsv.result.readings.length > 0
      ? `${new Date(
          pendingCsv.result.readings[0].timestamp
        ).toLocaleDateString()} – ${new Date(
          pendingCsv.result.readings[
            pendingCsv.result.readings.length - 1
          ].timestamp
        ).toLocaleDateString()}`
      : '—';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Left 2 Columns: LibreView CSV / PDF Uploader */}
      <section className="lg:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Import LibreView CSV or PDF
            </h2>
            <p className="text-xs text-slate-500">
              Parsed 100% locally in your browser. Your health data never leaves this device.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadSampleCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Download Sample CSV</span>
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleImportFile(file);
            }}
            className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${
              isDragging
                ? 'border-blue-500 bg-blue-50/60'
                : 'border-slate-300 bg-slate-50/50 hover:border-slate-400'
            }`}
          >
            <Upload className="w-6 h-6 text-slate-400 mx-auto mb-2.5" />
            <p className="text-sm font-medium text-slate-900">
              {isParsing
                ? 'Extracting glucose data from PDF...'
                : 'Drop your LibreView CSV or converted PDF here'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Supports US (mg/dL) and International (mmol/L) LibreView CSV exports as well as PDFs converted from CSV
            </p>
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,.pdf,text/csv,application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleImportFile(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={isParsing}
              onClick={() => csvInputRef.current?.click()}
              className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {isParsing ? 'Parsing PDF...' : 'Choose CSV or PDF File'}
            </button>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="p-3.5 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-700"
            >
              {errorMessage}
            </div>
          )}

          {statusMessage && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800">
              {statusMessage}
            </div>
          )}

          {/* Pending Import Preview & Mode Selection */}
          {pendingCsv && (
            <div className="border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Ready to Import: {pendingCsv.fileName}
                  </h3>
                  <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                    {pendingCsv.sourceNote ? `${pendingCsv.sourceNote} · ` : ''}
                    {pendingCsv.result.deviceInfo} · Unit:{' '}
                    {pendingCsv.result.detectedUnit} · Date format:{' '}
                    {pendingCsv.result.dateOrder}
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-600">
                  {pendingRange}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-white border border-slate-200 rounded-md p-3">
                <div>
                  <div className="text-slate-500">CGM Readings</div>
                  <div className="text-base font-semibold font-mono tabular-nums text-slate-900">
                    {pendingCsv.result.readings.length}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">CSV Meals</div>
                  <div className="text-base font-semibold font-mono tabular-nums text-amber-700">
                    {pendingCsv.result.meals.length}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">CSV Insulin</div>
                  <div className="text-base font-semibold font-mono tabular-nums text-violet-700">
                    {pendingCsv.result.insulins.length}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">CSV Notes</div>
                  <div className="text-base font-semibold font-mono tabular-nums text-slate-700">
                    {pendingCsv.result.notes.length}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onApplyCsvImport(
                      pendingCsv.result,
                      'replace-cgm-keep-manual',
                      pendingCsv.fileName
                    );
                    onChangeUnit(pendingCsv.result.detectedUnit);
                    setStatusMessage(
                      `Imported ${pendingCsv.result.readings.length} CGM readings while preserving your manual logs.`
                    );
                    setPendingCsv(null);
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  Update CGM & Keep My Manual Logs
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApplyCsvImport(
                      pendingCsv.result,
                      'merge',
                      pendingCsv.fileName
                    );
                    onChangeUnit(pendingCsv.result.detectedUnit);
                    setStatusMessage(
                      `Merged ${pendingCsv.result.readings.length} readings into existing local dataset.`
                    );
                    setPendingCsv(null);
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  Merge & Deduplicate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApplyCsvImport(
                      pendingCsv.result,
                      'replace-all',
                      pendingCsv.fileName
                    );
                    onChangeUnit(pendingCsv.result.detectedUnit);
                    setStatusMessage(
                      `Replaced dataset with ${pendingCsv.result.readings.length} readings from ${pendingCsv.fileName}.`
                    );
                    setPendingCsv(null);
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  Replace Everything
                </button>
                <button
                  type="button"
                  onClick={() => setPendingCsv(null)}
                  className="px-3 py-2 text-xs font-medium text-slate-500 hover:text-slate-800 ml-auto"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* How to Export from LibreView */}
          <div className="pt-2 border-t border-slate-200 space-y-2">
            <h3 className="text-xs font-semibold text-slate-800">
              How to export your CSV from LibreView / LibreLinkUp
            </h3>
            <ol className="text-xs text-slate-600 space-y-1.5 list-decimal list-inside">
              <li>
                Sign in at <span className="font-mono text-slate-800">libreview.com</span> using the patient or connected account credentials.
              </li>
              <li>
                Open <span className="font-medium text-slate-800">Glucose History</span> (or click the blue <span className="font-medium text-slate-800">Download Glucose Data</span> button in the top right).
              </li>
              <li>
                Complete the verification prompt and save the <span className="font-mono text-slate-800">.csv</span> file (or a <span className="font-mono text-slate-800">.pdf</span> converted from it), then drop it above.
              </li>
            </ol>
          </div>
        </div>
      </section>

      {/* Right Column: Local Storage, Backups & Reset */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col justify-between">
        <div>
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Local Storage & Backups
            </h2>
            <p className="text-xs text-slate-500">
              Saved automatically in browser storage
            </p>
          </div>

          <div className="p-5 space-y-4">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Active Dataset</span>
                <span className="font-medium text-slate-900 truncate max-w-[180px]">
                  {dataset.datasetLabel}
                </span>
              </div>
              <div className="flex justify-between text-slate-600 font-mono tabular-nums">
                <span>CGM Readings</span>
                <span className="text-slate-900">{dataset.readings.length}</span>
              </div>
              <div className="flex justify-between text-slate-600 font-mono tabular-nums">
                <span>Logged Meals</span>
                <span className="text-slate-900">{dataset.meals.length}</span>
              </div>
              <div className="flex justify-between text-slate-600 font-mono tabular-nums">
                <span>Logged Insulin</span>
                <span className="text-slate-900">{dataset.insulins.length}</span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              <button
                type="button"
                onClick={handleExportEnrichedCsv}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Enriched LibreView CSV</span>
              </button>

              <button
                type="button"
                onClick={handleExportJson}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Full JSON Backup</span>
              </button>

              <input
                ref={jsonInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleJsonRestore(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => jsonInputRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Restore JSON Backup</span>
              </button>
            </div>
          </div>
        </div>

        <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 space-y-2">
          <button
            type="button"
            onClick={() => {
              onResetToSample();
              setStatusMessage('Loaded 7-day sample CGM & meal dataset.');
              setErrorMessage(null);
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Load 7-Day Sample Dataset</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClearAll();
              setStatusMessage('Cleared all local readings and logs.');
              setErrorMessage(null);
            }}
            className="w-full px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
          >
            Clear All Local Data
          </button>
        </div>
      </section>
    </div>
  );
};
