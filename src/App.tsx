import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import {
  AppDataset,
  GlucoseReading,
  GlucoseUnit,
  InsulinLog,
  MealLog,
  NoteLog,
} from './types/glucose';
import { createSampleDataset } from './data/sampleData';
import { computeSummaryMetrics } from './utils/analytics';
import { CsvParseResult } from './utils/libreCsvParser';
import { SummaryMetricsBar } from './components/SummaryMetricsBar';
import { GlucoseTimelineChart } from './components/GlucoseTimelineChart';
import { CorrelationsView } from './components/CorrelationsView';
import { LogbookView } from './components/LogbookView';
import { ImportExportView } from './components/ImportExportView';
import { EditingTarget, EntryModal } from './components/EntryModal';

type ActiveTab = 'timeline' | 'correlations' | 'logbook' | 'import';
type RangePreset = '24h' | '3d' | '7d' | '14d' | 'all';

const STORAGE_KEY_DATA = 'glucotrace_dataset_v1';
const STORAGE_KEY_UNIT = 'glucotrace_unit_v1';

function loadInitialDataset(): AppDataset {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DATA);
    if (raw) {
      const parsed = JSON.parse(raw) as AppDataset;
      if (
        Array.isArray(parsed.readings) &&
        Array.isArray(parsed.meals) &&
        Array.isArray(parsed.insulins)
      ) {
        return {
          readings: parsed.readings,
          meals: parsed.meals,
          insulins: parsed.insulins,
          notes: Array.isArray(parsed.notes) ? parsed.notes : [],
          datasetLabel: parsed.datasetLabel || 'Local Dataset',
          importedAt: parsed.importedAt,
          nativeUnit: parsed.nativeUnit,
        };
      }
    }
  } catch {
    // Fall back to sample dataset
  }
  return createSampleDataset();
}

function loadInitialUnit(): GlucoseUnit {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_UNIT);
    if (saved === 'mmol/L' || saved === 'mg/dL') return saved;
  } catch {
    // ignore
  }
  return 'mg/dL';
}

const PRESET_MS: Record<Exclude<RangePreset, 'all'>, number> = {
  '24h': 24 * 3600 * 1000,
  '3d': 3 * 24 * 3600 * 1000,
  '7d': 7 * 24 * 3600 * 1000,
  '14d': 14 * 24 * 3600 * 1000,
};

export default function App() {
  const [dataset, setDataset] = useState<AppDataset>(() => loadInitialDataset());
  const [unit, setUnit] = useState<GlucoseUnit>(() => loadInitialUnit());
  const [activeTab, setActiveTab] = useState<ActiveTab>('timeline');

  const [rangePreset, setRangePreset] = useState<RangePreset>('7d');
  const [windowOffsetSteps, setWindowOffsetSteps] = useState(0);

  const [overlays, setOverlays] = useState({
    targetBand: true,
    iobCurve: true,
    meals: true,
    insulins: true,
    scans: true,
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<EditingTarget | null>(
    null
  );

  // Persist locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_DATA, JSON.stringify(dataset));
    } catch {
      // ignore storage quota issues
    }
  }, [dataset]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_UNIT, unit);
    } catch {
      // ignore
    }
  }, [unit]);

  // Sorted arrays
  const allReadingsSorted = useMemo(
    () => [...dataset.readings].sort((a, b) => a.timestamp - b.timestamp),
    [dataset.readings]
  );
  const allMealsSorted = useMemo(
    () => [...dataset.meals].sort((a, b) => a.timestamp - b.timestamp),
    [dataset.meals]
  );
  const allInsulinsSorted = useMemo(
    () => [...dataset.insulins].sort((a, b) => a.timestamp - b.timestamp),
    [dataset.insulins]
  );
  const allNotesSorted = useMemo(
    () => [...dataset.notes].sort((a, b) => a.timestamp - b.timestamp),
    [dataset.notes]
  );

  // Compute active date window anchored to latest timestamp in dataset
  const { windowStart, windowEnd, dataMinTs, dataMaxTs } = useMemo(() => {
    const timestamps: number[] = [];
    if (allReadingsSorted.length > 0) {
      timestamps.push(
        allReadingsSorted[0].timestamp,
        allReadingsSorted[allReadingsSorted.length - 1].timestamp
      );
    }
    if (allMealsSorted.length > 0) {
      timestamps.push(
        allMealsSorted[0].timestamp,
        allMealsSorted[allMealsSorted.length - 1].timestamp
      );
    }
    if (allInsulinsSorted.length > 0) {
      timestamps.push(
        allInsulinsSorted[0].timestamp,
        allInsulinsSorted[allInsulinsSorted.length - 1].timestamp
      );
    }

    const now = Date.now();
    const minTs = timestamps.length > 0 ? Math.min(...timestamps) : now - 7 * 86400000;
    const maxTs = timestamps.length > 0 ? Math.max(...timestamps) : now;

    if (rangePreset === 'all') {
      return {
        windowStart: minTs,
        windowEnd: Math.max(minTs + 24 * 3600 * 1000, maxTs),
        dataMinTs: minTs,
        dataMaxTs: maxTs,
      };
    }

    const span = PRESET_MS[rangePreset];
    const end = maxTs - windowOffsetSteps * span;
    const start = end - span;
    return {
      windowStart: start,
      windowEnd: end,
      dataMinTs: minTs,
      dataMaxTs: maxTs,
    };
  }, [
    allReadingsSorted,
    allMealsSorted,
    allInsulinsSorted,
    rangePreset,
    windowOffsetSteps,
  ]);

  // Filtered items in window
  const windowReadings = useMemo(
    () =>
      allReadingsSorted.filter(
        (r) => r.timestamp >= windowStart && r.timestamp <= windowEnd
      ),
    [allReadingsSorted, windowStart, windowEnd]
  );
  const windowMeals = useMemo(
    () =>
      allMealsSorted.filter(
        (m) => m.timestamp >= windowStart && m.timestamp <= windowEnd
      ),
    [allMealsSorted, windowStart, windowEnd]
  );
  const windowInsulins = useMemo(
    () =>
      allInsulinsSorted.filter(
        (i) => i.timestamp >= windowStart && i.timestamp <= windowEnd
      ),
    [allInsulinsSorted, windowStart, windowEnd]
  );
  const windowNotes = useMemo(
    () =>
      allNotesSorted.filter(
        (n) => n.timestamp >= windowStart && n.timestamp <= windowEnd
      ),
    [allNotesSorted, windowStart, windowEnd]
  );

  const windowDays = Math.max(
    1,
    (windowEnd - windowStart) / (24 * 3600 * 1000)
  );

  const summaryMetrics = useMemo(
    () =>
      computeSummaryMetrics(
        windowReadings,
        windowMeals,
        windowInsulins,
        windowDays
      ),
    [windowReadings, windowMeals, windowInsulins, windowDays]
  );

  const windowLabel = useMemo(() => {
    const fmt = (ts: number) =>
      new Date(ts).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      });
    return `${fmt(windowStart)} – ${fmt(windowEnd)}`;
  }, [windowStart, windowEnd]);

  // Handlers
  const openCreateModal = () => {
    setEditingTarget(null);
    setModalOpen(true);
  };

  const handleSaveMealAndOptionalInsulin = (
    mealData: Omit<MealLog, 'id'>,
    pairedInsulin?: Omit<InsulinLog, 'id'>,
    existingMealId?: string
  ) => {
    setDataset((prev) => {
      const nextMeals = existingMealId
        ? prev.meals.map((m) =>
            m.id === existingMealId ? { ...mealData, id: existingMealId } : m
          )
        : [
            ...prev.meals,
            {
              ...mealData,
              id: `manual-meal-${Date.now()}-${Math.random()
                .toString(36)
                .slice(2, 6)}`,
            },
          ];

      const nextInsulins = pairedInsulin
        ? [
            ...prev.insulins,
            {
              ...pairedInsulin,
              id: `manual-ins-${Date.now()}-${Math.random()
                .toString(36)
                .slice(2, 6)}`,
            },
          ]
        : prev.insulins;

      return { ...prev, meals: nextMeals, insulins: nextInsulins };
    });
  };

  const handleSaveInsulin = (
    insData: Omit<InsulinLog, 'id'>,
    existingId?: string
  ) => {
    setDataset((prev) => {
      const nextInsulins = existingId
        ? prev.insulins.map((i) =>
            i.id === existingId ? { ...insData, id: existingId } : i
          )
        : [
            ...prev.insulins,
            {
              ...insData,
              id: `manual-ins-${Date.now()}-${Math.random()
                .toString(36)
                .slice(2, 6)}`,
            },
          ];
      return { ...prev, insulins: nextInsulins };
    });
  };

  const handleSaveNote = (
    noteData: Omit<NoteLog, 'id'>,
    existingId?: string
  ) => {
    setDataset((prev) => {
      const nextNotes = existingId
        ? prev.notes.map((n) =>
            n.id === existingId ? { ...noteData, id: existingId } : n
          )
        : [
            ...prev.notes,
            {
              ...noteData,
              id: `manual-note-${Date.now()}-${Math.random()
                .toString(36)
                .slice(2, 6)}`,
            },
          ];
      return { ...prev, notes: nextNotes };
    });
  };

  const handleDeleteEntry = (
    kind: 'meal' | 'insulin' | 'note',
    id: string
  ) => {
    setDataset((prev) => ({
      ...prev,
      meals: kind === 'meal' ? prev.meals.filter((m) => m.id !== id) : prev.meals,
      insulins:
        kind === 'insulin'
          ? prev.insulins.filter((i) => i.id !== id)
          : prev.insulins,
      notes: kind === 'note' ? prev.notes.filter((n) => n.id !== id) : prev.notes,
    }));
  };

  const handleDuplicateMeal = (meal: MealLog) => {
    const targetTs =
      allReadingsSorted.length > 0
        ? allReadingsSorted[allReadingsSorted.length - 1].timestamp
        : Date.now();
    setDataset((prev) => ({
      ...prev,
      meals: [
        ...prev.meals,
        {
          ...meal,
          id: `manual-meal-${Date.now()}-${Math.random()
            .toString(36)
            .slice(2, 6)}`,
          timestamp: targetTs,
          source: 'manual',
        },
      ],
    }));
  };

  const handleApplyCsvImport = (
    result: CsvParseResult,
    mode: 'replace-cgm-keep-manual' | 'merge' | 'replace-all',
    fileName: string
  ) => {
    setDataset((prev) => {
      if (mode === 'replace-all') {
        return {
          readings: result.readings,
          meals: result.meals,
          insulins: result.insulins,
          notes: result.notes,
          datasetLabel: fileName,
          importedAt: Date.now(),
          nativeUnit: result.detectedUnit,
        };
      }

      if (mode === 'replace-cgm-keep-manual') {
        const manualMeals = prev.meals.filter((m) => m.source === 'manual');
        const manualInsulins = prev.insulins.filter(
          (i) => i.source === 'manual'
        );
        const manualNotes = prev.notes.filter((n) => n.source === 'manual');

        return {
          readings: result.readings,
          meals: [...manualMeals, ...result.meals],
          insulins: [...manualInsulins, ...result.insulins],
          notes: [...manualNotes, ...result.notes],
          datasetLabel: fileName,
          importedAt: Date.now(),
          nativeUnit: result.detectedUnit,
        };
      }

      // Merge & deduplicate
      const seenReadings = new Set(
        prev.readings.map((r) => `${r.timestamp}-${r.type}`)
      );
      const mergedReadings: GlucoseReading[] = [...prev.readings];
      for (const r of result.readings) {
        const key = `${r.timestamp}-${r.type}`;
        if (!seenReadings.has(key)) {
          seenReadings.add(key);
          mergedReadings.push(r);
        }
      }

      const seenMeals = new Set(
        prev.meals.map((m) => `${m.timestamp}-${m.name}`)
      );
      const mergedMeals = [...prev.meals];
      for (const m of result.meals) {
        const key = `${m.timestamp}-${m.name}`;
        if (!seenMeals.has(key)) {
          seenMeals.add(key);
          mergedMeals.push(m);
        }
      }

      const seenIns = new Set(
        prev.insulins.map((i) => `${i.timestamp}-${i.insulinType}-${i.units}`)
      );
      const mergedIns = [...prev.insulins];
      for (const i of result.insulins) {
        const key = `${i.timestamp}-${i.insulinType}-${i.units}`;
        if (!seenIns.has(key)) {
          seenIns.add(key);
          mergedIns.push(i);
        }
      }

      const seenNotes = new Set(
        prev.notes.map((n) => `${n.timestamp}-${n.text}`)
      );
      const mergedNotes = [...prev.notes];
      for (const n of result.notes) {
        const key = `${n.timestamp}-${n.text}`;
        if (!seenNotes.has(key)) {
          seenNotes.add(key);
          mergedNotes.push(n);
        }
      }

      return {
        readings: mergedReadings,
        meals: mergedMeals,
        insulins: mergedIns,
        notes: mergedNotes,
        datasetLabel: fileName,
        importedAt: Date.now(),
        nativeUnit: result.detectedUnit,
      };
    });
    setRangePreset('7d');
    setWindowOffsetSteps(0);
    setActiveTab('timeline');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('timeline');
            }}
            className="text-lg font-display font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            GlucoTrace
          </a>

          {/* Zone 2: 4 Single-line Nav Links */}
          <nav
            aria-label="Primary sections"
            className="flex items-center gap-5 sm:gap-7 overflow-x-auto"
          >
            {(
              [
                { id: 'timeline', label: 'Timeline' },
                { id: 'correlations', label: 'Correlations' },
                { id: 'logbook', label: 'Logbook' },
                { id: 'import', label: 'Import CSV' },
              ] as const
            ).map((nav) => {
              const active = activeTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setActiveTab(nav.id)}
                  className={`py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-blue-600 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Entry</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Workspace Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Left: Dataset Metadata & Window Controls */}
          <div className="flex flex-wrap items-center gap-3">
            {activeTab !== 'import' && (
              <>
                <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-md">
                  {(['24h', '3d', '7d', '14d', 'all'] as RangePreset[]).map(
                    (preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setRangePreset(preset);
                          setWindowOffsetSteps(0);
                        }}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                          rangePreset === preset
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {preset === 'all' ? 'All' : preset}
                      </button>
                    )
                  )}
                </div>

                {rangePreset !== 'all' && (
                  <div className="inline-flex items-center bg-white border border-slate-200 rounded-md">
                    <button
                      type="button"
                      onClick={() => setWindowOffsetSteps((s) => s + 1)}
                      disabled={windowStart <= dataMinTs}
                      aria-label="Previous time window"
                      className="p-1.5 text-slate-600 hover:text-slate-900 disabled:opacity-35"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="px-2 text-xs font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {windowLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setWindowOffsetSteps((s) => Math.max(0, s - 1))
                      }
                      disabled={windowOffsetSteps === 0 || windowEnd >= dataMaxTs}
                      aria-label="Next time window"
                      className="p-1.5 text-slate-600 hover:text-slate-900 disabled:opacity-35"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </>
            )}

            <div className="text-xs text-slate-500 flex items-center gap-2">
              <span className="font-medium text-slate-700">
                {dataset.datasetLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {dataset.readings.length} readings
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {dataset.meals.length} meals
              </span>
            </div>
          </div>

          {/* Right: Overlay toggles (on Timeline) + Unit Switch */}
          <div className="flex flex-wrap items-center gap-3">
            {activeTab === 'timeline' && (
              <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-slate-200 rounded-md">
                {(
                  [
                    { key: 'targetBand', label: 'Target' },
                    { key: 'iobCurve', label: 'IOB' },
                    { key: 'meals', label: 'Meals' },
                    { key: 'insulins', label: 'Insulin' },
                    { key: 'scans', label: 'Scans' },
                  ] as const
                ).map((ov) => (
                  <button
                    key={ov.key}
                    type="button"
                    onClick={() =>
                      setOverlays((prev) => ({
                        ...prev,
                        [ov.key]: !prev[ov.key],
                      }))
                    }
                    className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      overlays[ov.key]
                        ? 'bg-slate-100 text-slate-900'
                        : 'text-slate-400 hover:text-slate-700'
                    }`}
                  >
                    {ov.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-md">
              {(['mg/dL', 'mmol/L'] as GlucoseUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUnit(u)}
                  className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    unit === u
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Active View Content */}
        {activeTab === 'timeline' && (
          <div className="space-y-6">
            <SummaryMetricsBar
              metrics={summaryMetrics}
              unit={unit}
              windowLabel={windowLabel}
            />
            <GlucoseTimelineChart
              readings={windowReadings}
              allReadingsSorted={allReadingsSorted}
              meals={windowMeals}
              insulins={windowInsulins}
              allInsulinsSorted={allInsulinsSorted}
              notes={windowNotes}
              windowStart={windowStart}
              windowEnd={windowEnd}
              unit={unit}
              overlays={overlays}
              onEditMeal={(meal) => {
                setEditingTarget({ kind: 'meal', meal });
                setModalOpen(true);
              }}
              onEditInsulin={(insulin) => {
                setEditingTarget({ kind: 'insulin', insulin });
                setModalOpen(true);
              }}
            />
          </div>
        )}

        {activeTab === 'correlations' && (
          <CorrelationsView
            meals={windowMeals}
            allReadingsSorted={allReadingsSorted}
            allInsulinsSorted={allInsulinsSorted}
            unit={unit}
            onLogClick={openCreateModal}
          />
        )}

        {activeTab === 'logbook' && (
          <LogbookView
            meals={windowMeals}
            insulins={windowInsulins}
            notes={windowNotes}
            allReadingsSorted={allReadingsSorted}
            allInsulinsSorted={allInsulinsSorted}
            unit={unit}
            onEditMeal={(meal) => {
              setEditingTarget({ kind: 'meal', meal });
              setModalOpen(true);
            }}
            onEditInsulin={(insulin) => {
              setEditingTarget({ kind: 'insulin', insulin });
              setModalOpen(true);
            }}
            onEditNote={(note) => {
              setEditingTarget({ kind: 'note', note });
              setModalOpen(true);
            }}
            onDuplicateMeal={handleDuplicateMeal}
            onDelete={handleDeleteEntry}
            onAddNew={openCreateModal}
          />
        )}

        {activeTab === 'import' && (
          <ImportExportView
            dataset={dataset}
            onApplyCsvImport={handleApplyCsvImport}
            onRestoreJsonBackup={(next) => {
              setDataset(next);
              setRangePreset('7d');
              setWindowOffsetSteps(0);
            }}
            onResetToSample={() => {
              setDataset(createSampleDataset());
              setRangePreset('7d');
              setWindowOffsetSteps(0);
            }}
            onClearAll={() => {
              setDataset({
                readings: [],
                meals: [],
                insulins: [],
                notes: [],
                datasetLabel: 'Empty Local Workspace',
              });
            }}
            onChangeUnit={(u) => setUnit(u)}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            GlucoTrace · Client-side LibreView CSV & glycemic correlation analyzer (informational only, not medical advice)
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className="hover:text-slate-900 transition-colors"
            >
              Import / Backup Data
            </button>
          </div>
        </div>
      </footer>

      {/* Log / Edit Entry Modal */}
      <EntryModal
        isOpen={modalOpen}
        defaultTimestamp={dataMaxTs}
        editing={editingTarget}
        onClose={() => {
          setModalOpen(false);
          setEditingTarget(null);
        }}
        onSaveMealAndOptionalInsulin={handleSaveMealAndOptionalInsulin}
        onSaveInsulin={handleSaveInsulin}
        onSaveNote={handleSaveNote}
        onDelete={handleDeleteEntry}
      />
    </div>
  );
}
