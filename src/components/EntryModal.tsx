import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  InsulinLog,
  InsulinType,
  MealCategory,
  MealLog,
  NoteLog,
  NoteTag,
} from '../types/glucose';

export type EntryMode = 'meal' | 'insulin' | 'note';

export interface EditingTarget {
  kind: 'meal' | 'insulin' | 'note';
  meal?: MealLog;
  insulin?: InsulinLog;
  note?: NoteLog;
}

interface EntryModalProps {
  isOpen: boolean;
  defaultTimestamp: number;
  editing: EditingTarget | null;
  onClose: () => void;
  onSaveMealAndOptionalInsulin: (
    meal: Omit<MealLog, 'id'>,
    pairedInsulin?: Omit<InsulinLog, 'id'>,
    existingMealId?: string
  ) => void;
  onSaveInsulin: (
    insulin: Omit<InsulinLog, 'id'>,
    existingId?: string
  ) => void;
  onSaveNote: (note: Omit<NoteLog, 'id'>, existingId?: string) => void;
  onDelete?: (kind: 'meal' | 'insulin' | 'note', id: string) => void;
}

function toDatetimeLocalValue(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export const EntryModal: React.FC<EntryModalProps> = ({
  isOpen,
  defaultTimestamp,
  editing,
  onClose,
  onSaveMealAndOptionalInsulin,
  onSaveInsulin,
  onSaveNote,
  onDelete,
}) => {
  const [mode, setMode] = useState<EntryMode>('meal');
  const [timestampStr, setTimestampStr] = useState(
    toDatetimeLocalValue(defaultTimestamp)
  );

  // Meal fields
  const [mealName, setMealName] = useState('');
  const [mealCategory, setMealCategory] = useState<MealCategory>('Lunch');
  const [carbsGrams, setCarbsGrams] = useState('40');
  const [proteinGrams, setProteinGrams] = useState('');
  const [fatGrams, setFatGrams] = useState('');
  const [mealNotes, setMealNotes] = useState('');

  // Optional paired rapid bolus inside Meal tab
  const [includePairedBolus, setIncludePairedBolus] = useState(true);
  const [pairedUnits, setPairedUnits] = useState('4.0');
  const [preBolusMinutes, setPreBolusMinutes] = useState('15');

  // Standalone insulin fields
  const [insulinType, setInsulinType] = useState<InsulinType>('rapid');
  const [insulinUnits, setInsulinUnits] = useState('4.0');
  const [insulinPurpose, setInsulinPurpose] = useState<
    'meal' | 'correction' | 'basal'
  >('correction');
  const [insulinBrand, setInsulinBrand] = useState('');
  const [insulinNotes, setInsulinNotes] = useState('');

  // Note fields
  const [noteTag, setNoteTag] = useState<NoteTag>('Exercise');
  const [noteText, setNoteText] = useState('');

  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editing?.kind === 'meal' && editing.meal) {
      setMode('meal');
      setTimestampStr(toDatetimeLocalValue(editing.meal.timestamp));
      setMealName(editing.meal.name);
      setMealCategory(editing.meal.category);
      setCarbsGrams(String(editing.meal.carbsGrams));
      setProteinGrams(
        editing.meal.proteinGrams !== undefined
          ? String(editing.meal.proteinGrams)
          : ''
      );
      setFatGrams(
        editing.meal.fatGrams !== undefined ? String(editing.meal.fatGrams) : ''
      );
      setMealNotes(editing.meal.notes || '');
      setIncludePairedBolus(false);
    } else if (editing?.kind === 'insulin' && editing.insulin) {
      setMode('insulin');
      setTimestampStr(toDatetimeLocalValue(editing.insulin.timestamp));
      setInsulinType(editing.insulin.insulinType);
      setInsulinUnits(String(editing.insulin.units));
      setInsulinPurpose(
        editing.insulin.purpose ||
          (editing.insulin.insulinType === 'long' ? 'basal' : 'meal')
      );
      setInsulinBrand(editing.insulin.brand || '');
      setInsulinNotes(editing.insulin.notes || '');
    } else if (editing?.kind === 'note' && editing.note) {
      setMode('note');
      setTimestampStr(toDatetimeLocalValue(editing.note.timestamp));
      setNoteTag(editing.note.tag || 'Exercise');
      setNoteText(editing.note.text);
    } else {
      setMode('meal');
      setTimestampStr(toDatetimeLocalValue(defaultTimestamp));
      const hour = new Date(defaultTimestamp).getHours();
      setMealCategory(
        hour >= 5 && hour < 11
          ? 'Breakfast'
          : hour >= 11 && hour < 15
            ? 'Lunch'
            : hour >= 17 && hour < 22
              ? 'Dinner'
              : 'Snack'
      );
      setMealName('');
      setCarbsGrams('40');
      setProteinGrams('');
      setFatGrams('');
      setMealNotes('');
      setIncludePairedBolus(true);
      setPairedUnits('4.0');
      setPreBolusMinutes('15');
      setInsulinType('rapid');
      setInsulinUnits('4.0');
      setInsulinPurpose('correction');
      setInsulinBrand('');
      setInsulinNotes('');
      setNoteTag('Exercise');
      setNoteText('');
    }
  }, [isOpen, editing, defaultTimestamp]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ts = new Date(timestampStr).getTime();
    if (Number.isNaN(ts)) {
      setError('Please enter a valid date and time.');
      return;
    }

    if (mode === 'meal') {
      const carbs = Number(carbsGrams);
      if (!mealName.trim()) {
        setError('Please enter a meal description.');
        return;
      }
      if (!Number.isFinite(carbs) || carbs < 0) {
        setError('Carbohydrates must be 0 or greater.');
        return;
      }
      let paired: Omit<InsulinLog, 'id'> | undefined;
      if (includePairedBolus && !editing) {
        const u = Number(pairedUnits);
        const leadMin = Number(preBolusMinutes) || 0;
        if (Number.isFinite(u) && u > 0) {
          paired = {
            timestamp: ts - leadMin * 60000,
            insulinType: 'rapid',
            units: u,
            purpose: 'meal',
            notes: `For ${mealName.trim()}`,
            source: 'manual',
          };
        }
      }
      onSaveMealAndOptionalInsulin(
        {
          timestamp: ts,
          name: mealName.trim(),
          category: mealCategory,
          carbsGrams: Math.round(carbs),
          proteinGrams: proteinGrams ? Number(proteinGrams) : undefined,
          fatGrams: fatGrams ? Number(fatGrams) : undefined,
          notes: mealNotes.trim() || undefined,
          source: editing?.meal?.source || 'manual',
        },
        paired,
        editing?.meal?.id
      );
      onClose();
      return;
    }

    if (mode === 'insulin') {
      const units = Number(insulinUnits);
      if (!Number.isFinite(units) || units <= 0) {
        setError('Insulin dose must be greater than 0 units.');
        return;
      }
      onSaveInsulin(
        {
          timestamp: ts,
          insulinType,
          units: Math.round(units * 10) / 10,
          purpose: insulinType === 'long' ? 'basal' : insulinPurpose,
          brand: insulinBrand.trim() || undefined,
          notes: insulinNotes.trim() || undefined,
          source: editing?.insulin?.source || 'manual',
        },
        editing?.insulin?.id
      );
      onClose();
      return;
    }

    if (mode === 'note') {
      if (!noteText.trim()) {
        setError('Please enter a note or activity description.');
        return;
      }
      onSaveNote(
        {
          timestamp: ts,
          text: noteText.trim(),
          tag: noteTag,
          source: editing?.note?.source || 'manual',
        },
        editing?.note?.id
      );
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 id="entry-modal-title" className="text-base font-semibold text-slate-900">
            {editing ? 'Edit Log Entry' : 'Log Meal, Insulin or Activity'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Entry Type Switcher (only when creating new) */}
          {!editing && (
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-md">
              {(
                [
                  { id: 'meal', label: 'Meal + Bolus' },
                  { id: 'insulin', label: 'Insulin Dose' },
                  { id: 'note', label: 'Activity / Note' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMode(tab.id);
                    setError('');
                  }}
                  className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    mode === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {/* Timestamp */}
          <div>
            <label
              htmlFor="entry-ts"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Date & Time
            </label>
            <input
              id="entry-ts"
              type="datetime-local"
              value={timestampStr}
              onChange={(e) => setTimestampStr(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
              required
            />
          </div>

          {mode === 'meal' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="meal-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Meal Description
                  </label>
                  <input
                    id="meal-name"
                    type="text"
                    value={mealName}
                    onChange={(e) => setMealName(e.target.value)}
                    placeholder="e.g. Oats, Chia & Berries"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="meal-cat"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Category
                  </label>
                  <select
                    id="meal-cat"
                    value={mealCategory}
                    onChange={(e) =>
                      setMealCategory(e.target.value as MealCategory)
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  >
                    <option value="Breakfast">Breakfast</option>
                    <option value="Lunch">Lunch</option>
                    <option value="Dinner">Dinner</option>
                    <option value="Snack">Snack</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="meal-carbs"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Carbs (g)
                  </label>
                  <input
                    id="meal-carbs"
                    type="number"
                    min="0"
                    step="1"
                    value={carbsGrams}
                    onChange={(e) => setCarbsGrams(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="meal-protein"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Protein (g, opt)
                  </label>
                  <input
                    id="meal-protein"
                    type="number"
                    min="0"
                    step="1"
                    value={proteinGrams}
                    onChange={(e) => setProteinGrams(e.target.value)}
                    placeholder="—"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="meal-fat"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Fat (g, opt)
                  </label>
                  <input
                    id="meal-fat"
                    type="number"
                    min="0"
                    step="1"
                    value={fatGrams}
                    onChange={(e) => setFatGrams(e.target.value)}
                    placeholder="—"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  />
                </div>
              </div>

              {!editing && (
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includePairedBolus}
                      onChange={(e) => setIncludePairedBolus(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Also log rapid-acting meal insulin bolus</span>
                  </label>
                  {includePairedBolus && (
                    <div className="grid grid-cols-2 gap-3 pl-5">
                      <div>
                        <label
                          htmlFor="paired-units"
                          className="block text-xs font-medium text-slate-600 mb-1"
                        >
                          Rapid Units (u)
                        </label>
                        <input
                          id="paired-units"
                          type="number"
                          min="0"
                          step="0.5"
                          value={pairedUnits}
                          onChange={(e) => setPairedUnits(e.target.value)}
                          className="w-full px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="prebolus-min"
                          className="block text-xs font-medium text-slate-600 mb-1"
                        >
                          Pre-Bolus Lead (min)
                        </label>
                        <input
                          id="prebolus-min"
                          type="number"
                          step="1"
                          value={preBolusMinutes}
                          onChange={(e) => setPreBolusMinutes(e.target.value)}
                          className="w-full px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                        />
                        <span className="text-[11px] text-slate-400">
                          Negative = after eating
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="meal-notes"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Notes (optional)
                </label>
                <input
                  id="meal-notes"
                  type="text"
                  value={mealNotes}
                  onChange={(e) => setMealNotes(e.target.value)}
                  placeholder="e.g. Walked 15m afterward, split dose"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                />
              </div>
            </>
          )}

          {mode === 'insulin' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="ins-type"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Insulin Type
                  </label>
                  <select
                    id="ins-type"
                    value={insulinType}
                    onChange={(e) => {
                      const next = e.target.value as InsulinType;
                      setInsulinType(next);
                      setInsulinPurpose(next === 'long' ? 'basal' : 'correction');
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  >
                    <option value="rapid">Rapid-Acting (Bolus)</option>
                    <option value="long">Long-Acting (Basal)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="ins-units"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Dose (units)
                  </label>
                  <input
                    id="ins-units"
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={insulinUnits}
                    onChange={(e) => setInsulinUnits(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {insulinType === 'rapid' && (
                  <div>
                    <label
                      htmlFor="ins-purpose"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Purpose
                    </label>
                    <select
                      id="ins-purpose"
                      value={insulinPurpose}
                      onChange={(e) =>
                        setInsulinPurpose(
                          e.target.value as 'meal' | 'correction'
                        )
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                    >
                      <option value="meal">Meal Bolus</option>
                      <option value="correction">Correction</option>
                    </select>
                  </div>
                )}
                <div className={insulinType === 'long' ? 'col-span-2' : ''}>
                  <label
                    htmlFor="ins-brand"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Brand / Pen (optional)
                  </label>
                  <input
                    id="ins-brand"
                    type="text"
                    value={insulinBrand}
                    onChange={(e) => setInsulinBrand(e.target.value)}
                    placeholder={
                      insulinType === 'rapid'
                        ? 'e.g. NovoLog, Humalog, Fiasp'
                        : 'e.g. Lantus, Tresiba, Toujeo'
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="ins-notes"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Notes (optional)
                </label>
                <input
                  id="ins-notes"
                  type="text"
                  value={insulinNotes}
                  onChange={(e) => setInsulinNotes(e.target.value)}
                  placeholder="e.g. High-fat tail correction"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                />
              </div>
            </>
          )}

          {mode === 'note' && (
            <>
              <div>
                <label
                  htmlFor="note-tag"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Context Type
                </label>
                <select
                  id="note-tag"
                  value={noteTag}
                  onChange={(e) => setNoteTag(e.target.value as NoteTag)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                >
                  <option value="Exercise">Exercise / Walk</option>
                  <option value="Stress">Stress / Illness</option>
                  <option value="Sleep">Sleep / Overnight</option>
                  <option value="Other">Other Note</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="note-text"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Description
                </label>
                <input
                  id="note-text"
                  type="text"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="e.g. 30 min brisk walk"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  required
                />
              </div>
            </>
          )}

          {error && (
            <p className="text-xs font-medium text-rose-600" role="alert">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-between gap-3">
            {editing && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  const id =
                    editing.meal?.id ||
                    editing.insulin?.id ||
                    editing.note?.id ||
                    '';
                  if (id) {
                    onDelete(editing.kind, id);
                    onClose();
                  }
                }}
                className="px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Delete Entry
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {editing ? 'Save Changes' : 'Save Entry'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
