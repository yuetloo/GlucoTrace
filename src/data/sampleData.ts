import {
  AppDataset,
  GlucoseReading,
  InsulinLog,
  MealCategory,
  MealLog,
  NoteLog,
} from '../types/glucose';

interface MealTemplate {
  hour: number;
  minute: number;
  name: string;
  category: MealCategory;
  carbs: number;
  protein: number;
  fat: number;
  rapidUnits: number;
  preBolusMin: number; // positive = insulin taken BEFORE meal
  peakOffsetMin: number;
  spikeFactor: number; // mg/dL per uncompensated carb effect
  notes?: string;
}

const DAILY_PLANS: MealTemplate[][] = [
  // Day 0 (6 days ago)
  [
    {
      hour: 7,
      minute: 45,
      name: 'Rolled Oats, Chia & Berries',
      category: 'Breakfast',
      carbs: 48,
      protein: 14,
      fat: 11,
      rapidUnits: 4.5,
      preBolusMin: 18,
      peakOffsetMin: 70,
      spikeFactor: 1.05,
    },
    {
      hour: 12,
      minute: 30,
      name: 'Chicken Quinoa Bowl',
      category: 'Lunch',
      carbs: 42,
      protein: 34,
      fat: 15,
      rapidUnits: 4.0,
      preBolusMin: 12,
      peakOffsetMin: 85,
      spikeFactor: 0.72,
    },
    {
      hour: 15,
      minute: 45,
      name: 'Greek Yogurt & Almonds',
      category: 'Snack',
      carbs: 14,
      protein: 16,
      fat: 12,
      rapidUnits: 1.0,
      preBolusMin: 5,
      peakOffsetMin: 60,
      spikeFactor: 0.55,
    },
    {
      hour: 19,
      minute: 15,
      name: 'Salmon, Roasted Sweet Potato & Greens',
      category: 'Dinner',
      carbs: 38,
      protein: 36,
      fat: 19,
      rapidUnits: 3.5,
      preBolusMin: 15,
      peakOffsetMin: 90,
      spikeFactor: 0.68,
    },
  ],
  // Day 1
  [
    {
      hour: 8,
      minute: 0,
      name: 'Sourdough Toast & Scrambled Eggs',
      category: 'Breakfast',
      carbs: 34,
      protein: 20,
      fat: 16,
      rapidUnits: 3.5,
      preBolusMin: 15,
      peakOffsetMin: 75,
      spikeFactor: 0.85,
    },
    {
      hour: 13,
      minute: 0,
      name: 'Sushi Roll Combo & Edamame',
      category: 'Lunch',
      carbs: 68,
      protein: 24,
      fat: 10,
      rapidUnits: 6.0,
      preBolusMin: 0,
      peakOffsetMin: 65,
      spikeFactor: 1.42,
      notes: 'Dosed right at first bite (0m pre-bolus)',
    },
    {
      hour: 19,
      minute: 30,
      name: 'Turkey Chili & Side Salad',
      category: 'Dinner',
      carbs: 32,
      protein: 30,
      fat: 12,
      rapidUnits: 3.0,
      preBolusMin: 15,
      peakOffsetMin: 95,
      spikeFactor: 0.62,
    },
  ],
  // Day 2
  [
    {
      hour: 7,
      minute: 30,
      name: 'Rolled Oats, Chia & Berries',
      category: 'Breakfast',
      carbs: 48,
      protein: 14,
      fat: 11,
      rapidUnits: 5.0,
      preBolusMin: 22,
      peakOffsetMin: 75,
      spikeFactor: 0.78,
      notes: 'Extended pre-bolus to 22m — much flatter curve',
    },
    {
      hour: 12,
      minute: 45,
      name: 'Mediterranean Lentil Wrap',
      category: 'Lunch',
      carbs: 46,
      protein: 18,
      fat: 14,
      rapidUnits: 4.5,
      preBolusMin: 10,
      peakOffsetMin: 80,
      spikeFactor: 0.88,
    },
    {
      hour: 16,
      minute: 15,
      name: 'Apple & Peanut Butter',
      category: 'Snack',
      carbs: 22,
      protein: 7,
      fat: 15,
      rapidUnits: 2.0,
      preBolusMin: 10,
      peakOffsetMin: 70,
      spikeFactor: 0.75,
    },
    {
      hour: 19,
      minute: 0,
      name: 'Wood-Fired Margherita Pizza (3 slices)',
      category: 'Dinner',
      carbs: 78,
      protein: 26,
      fat: 28,
      rapidUnits: 6.5,
      preBolusMin: -5,
      peakOffsetMin: 135,
      spikeFactor: 1.25,
      notes: 'Late high-fat pizza curve peaked after 2 hours',
    },
  ],
  // Day 3
  [
    {
      hour: 8,
      minute: 10,
      name: 'Veggie Omelette & 1 Slice Rye',
      category: 'Breakfast',
      carbs: 18,
      protein: 24,
      fat: 18,
      rapidUnits: 1.5,
      preBolusMin: 12,
      peakOffsetMin: 60,
      spikeFactor: 0.55,
    },
    {
      hour: 12,
      minute: 20,
      name: 'Chicken Quinoa Bowl',
      category: 'Lunch',
      carbs: 42,
      protein: 34,
      fat: 15,
      rapidUnits: 4.0,
      preBolusMin: 15,
      peakOffsetMin: 85,
      spikeFactor: 0.65,
    },
    {
      hour: 18,
      minute: 50,
      name: 'Teriyaki Tofu & Jasmine Rice',
      category: 'Dinner',
      carbs: 64,
      protein: 22,
      fat: 11,
      rapidUnits: 6.0,
      preBolusMin: 8,
      peakOffsetMin: 65,
      spikeFactor: 1.32,
    },
  ],
  // Day 4
  [
    {
      hour: 7,
      minute: 50,
      name: 'Sourdough Toast & Scrambled Eggs',
      category: 'Breakfast',
      carbs: 34,
      protein: 20,
      fat: 16,
      rapidUnits: 3.5,
      preBolusMin: 18,
      peakOffsetMin: 75,
      spikeFactor: 0.75,
    },
    {
      hour: 13,
      minute: 10,
      name: 'Cobb Salad & Sourdough Roll',
      category: 'Lunch',
      carbs: 28,
      protein: 32,
      fat: 22,
      rapidUnits: 2.5,
      preBolusMin: 12,
      peakOffsetMin: 90,
      spikeFactor: 0.64,
    },
    {
      hour: 16,
      minute: 0,
      name: 'Dark Chocolate & Walnuts',
      category: 'Snack',
      carbs: 12,
      protein: 5,
      fat: 16,
      rapidUnits: 0,
      preBolusMin: 0,
      peakOffsetMin: 55,
      spikeFactor: 0.9,
    },
    {
      hour: 19,
      minute: 20,
      name: 'Pasta Bolognese & Parmesan',
      category: 'Dinner',
      carbs: 62,
      protein: 29,
      fat: 21,
      rapidUnits: 5.5,
      preBolusMin: 10,
      peakOffsetMin: 115,
      spikeFactor: 1.12,
    },
  ],
  // Day 5
  [
    {
      hour: 8,
      minute: 15,
      name: 'Protein Smoothie & Banana',
      category: 'Breakfast',
      carbs: 40,
      protein: 28,
      fat: 8,
      rapidUnits: 4.0,
      preBolusMin: 15,
      peakOffsetMin: 55,
      spikeFactor: 0.95,
    },
    {
      hour: 12,
      minute: 40,
      name: 'Sushi Roll Combo & Edamame',
      category: 'Lunch',
      carbs: 66,
      protein: 24,
      fat: 10,
      rapidUnits: 6.5,
      preBolusMin: 18,
      peakOffsetMin: 70,
      spikeFactor: 0.92,
      notes: '18m pre-bolus blunted the sushi spike significantly',
    },
    {
      hour: 19,
      minute: 10,
      name: 'Salmon, Roasted Sweet Potato & Greens',
      category: 'Dinner',
      carbs: 38,
      protein: 36,
      fat: 19,
      rapidUnits: 3.5,
      preBolusMin: 15,
      peakOffsetMin: 85,
      spikeFactor: 0.62,
    },
  ],
  // Day 6 (Yesterday / Today window)
  [
    {
      hour: 7,
      minute: 40,
      name: 'Rolled Oats, Chia & Berries',
      category: 'Breakfast',
      carbs: 48,
      protein: 14,
      fat: 11,
      rapidUnits: 5.0,
      preBolusMin: 20,
      peakOffsetMin: 75,
      spikeFactor: 0.8,
    },
    {
      hour: 12,
      minute: 30,
      name: 'Turkey Avocado Sandwich',
      category: 'Lunch',
      carbs: 39,
      protein: 27,
      fat: 17,
      rapidUnits: 3.5,
      preBolusMin: 14,
      peakOffsetMin: 80,
      spikeFactor: 0.82,
    },
    {
      hour: 18,
      minute: 45,
      name: 'Grilled Steak, Asparagus & Farro',
      category: 'Dinner',
      carbs: 35,
      protein: 40,
      fat: 20,
      rapidUnits: 3.0,
      preBolusMin: 15,
      peakOffsetMin: 95,
      spikeFactor: 0.6,
    },
  ],
];

function gaussian(x: number, mu: number, sigma: number): number {
  const z = (x - mu) / sigma;
  return Math.exp(-0.5 * z * z);
}

export function createSampleDataset(): AppDataset {
  const now = new Date();
  // End near the current hour today, spanning 7 full days back
  const endTs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    Math.max(21, now.getHours()),
    0,
    0,
    0
  ).getTime();

  const startDay = new Date(endTs);
  startDay.setDate(startDay.getDate() - 6);
  startDay.setHours(0, 0, 0, 0);
  const startTs = startDay.getTime();

  const meals: MealLog[] = [];
  const insulins: InsulinLog[] = [];
  const notes: NoteLog[] = [];
  const mealEffects: Array<{
    ts: number;
    peakOffsetMin: number;
    amplitude: number;
    sigma: number;
  }> = [];

  DAILY_PLANS.forEach((dayMeals, dayIdx) => {
    const dayBase = new Date(startTs);
    dayBase.setDate(dayBase.getDate() + dayIdx);

    // Daily basal insulin at 21:30
    const basalTs = new Date(
      dayBase.getFullYear(),
      dayBase.getMonth(),
      dayBase.getDate(),
      21,
      30,
      0
    ).getTime();

    if (basalTs <= endTs) {
      insulins.push({
        id: `sample-basal-${dayIdx}`,
        timestamp: basalTs,
        insulinType: 'long',
        units: 14,
        purpose: 'basal',
        brand: 'Lantus / Glargine',
        notes: 'Evening basal dose',
        source: 'sample',
      });
    }

    // Exercise notes on days 1, 3, 5
    if (dayIdx === 1 || dayIdx === 3 || dayIdx === 5) {
      const exTs = new Date(
        dayBase.getFullYear(),
        dayBase.getMonth(),
        dayBase.getDate(),
        17,
        15,
        0
      ).getTime();
      if (exTs <= endTs) {
        notes.push({
          id: `sample-note-ex-${dayIdx}`,
          timestamp: exTs,
          text:
            dayIdx === 3
              ? '35 min brisk walk after work'
              : '45 min Zone 2 cycling',
          tag: 'Exercise',
          source: 'sample',
        });
      }
    }

    dayMeals.forEach((tpl, mealIdx) => {
      const mealTs = new Date(
        dayBase.getFullYear(),
        dayBase.getMonth(),
        dayBase.getDate(),
        tpl.hour,
        tpl.minute,
        0
      ).getTime();

      if (mealTs > endTs) return;

      meals.push({
        id: `sample-meal-${dayIdx}-${mealIdx}`,
        timestamp: mealTs,
        name: tpl.name,
        category: tpl.category,
        carbsGrams: tpl.carbs,
        proteinGrams: tpl.protein,
        fatGrams: tpl.fat,
        notes: tpl.notes,
        source: 'sample',
      });

      if (tpl.rapidUnits > 0) {
        const doseTs = mealTs - tpl.preBolusMin * 60000;
        insulins.push({
          id: `sample-rapid-${dayIdx}-${mealIdx}`,
          timestamp: doseTs,
          insulinType: 'rapid',
          units: tpl.rapidUnits,
          purpose: 'meal',
          brand: 'NovoLog / Aspart',
          notes: `For ${tpl.name}`,
          source: 'sample',
        });
      }

      mealEffects.push({
        ts: mealTs,
        peakOffsetMin: tpl.peakOffsetMin,
        amplitude: tpl.carbs * tpl.spikeFactor,
        sigma: tpl.peakOffsetMin > 100 ? 62 : 42,
      });
    });
  });

  // Add one correction dose on Day 2 evening after pizza spike
  const corrDay = new Date(startTs);
  corrDay.setDate(corrDay.getDate() + 2);
  const corrTs = new Date(
    corrDay.getFullYear(),
    corrDay.getMonth(),
    corrDay.getDate(),
    21,
    15,
    0
  ).getTime();
  if (corrTs <= endTs) {
    insulins.push({
      id: 'sample-corr-pizza',
      timestamp: corrTs,
      insulinType: 'rapid',
      units: 1.5,
      purpose: 'correction',
      brand: 'NovoLog / Aspart',
      notes: 'Late correction for pizza tail',
      source: 'sample',
    });
  }

  // Generate 15-minute historic CGM readings across the 7 days
  const readings: GlucoseReading[] = [];
  const stepMs = 15 * 60 * 1000;

  for (let t = startTs, i = 0; t <= endTs; t += stepMs, i++) {
    const d = new Date(t);
    const hourFloat = d.getHours() + d.getMinutes() / 60;

    // Gentle circadian baseline (dawn phenomenon bump around 5-8am)
    const dawnBump = 11 * gaussian(hourFloat, 6.5, 1.8);
    const circadian =
      104 + dawnBump + 5 * Math.sin((hourFloat / 24) * Math.PI * 2 - 1.2);

    let mealContribution = 0;
    for (const eff of mealEffects) {
      const diffMin = (t - eff.ts) / 60000;
      if (diffMin >= -10 && diffMin <= 300) {
        mealContribution +=
          eff.amplitude * gaussian(diffMin, eff.peakOffsetMin, eff.sigma);
      }
    }

    // Small exercise dip around 17:15 on days 1, 3, 5
    let exerciseDip = 0;
    for (const note of notes) {
      const diffMin = (t - note.timestamp) / 60000;
      if (diffMin >= 0 && diffMin <= 140) {
        exerciseDip -= 18 * gaussian(diffMin, 50, 32);
      }
    }

    // Deterministic sensor micro-noise
    const noise = Math.sin(i * 1.7) * 3.5 + Math.cos(i * 0.63) * 2.5;
    const rawVal = Math.max(
      58,
      Math.min(285, Math.round(circadian + mealContribution + exerciseDip + noise))
    );

    readings.push({
      id: `sample-cgm-${i}`,
      timestamp: t,
      valueMgDl: rawVal,
      type: 'historic',
      source: 'sample',
    });

    // Add occasional manual scan points around meals
    if (i % 24 === 7) {
      readings.push({
        id: `sample-scan-${i}`,
        timestamp: t + 4 * 60000,
        valueMgDl: Math.max(58, Math.round(rawVal + Math.sin(i) * 3)),
        type: 'scan',
        source: 'sample',
      });
    }
  }

  readings.sort((a, b) => a.timestamp - b.timestamp);
  meals.sort((a, b) => a.timestamp - b.timestamp);
  insulins.sort((a, b) => a.timestamp - b.timestamp);
  notes.sort((a, b) => a.timestamp - b.timestamp);

  return {
    readings,
    meals,
    insulins,
    notes,
    datasetLabel: 'Sample 7-Day CGM & Meal Dataset',
    nativeUnit: 'mg/dL',
  };
}
