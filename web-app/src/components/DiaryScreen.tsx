import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Coffee,
  Loader2,
  Moon,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Sunrise,
  Trash2,
  X
} from 'lucide-react';
import { scaleCatalogFood, searchLocalCatalog } from '../data/foodsCatalog';
import {
  DiaryEntry,
  ExecutionSource,
  FoodCatalogItem,
  InferenceModeSetting,
  MealType,
  ParsedFoodItem
} from '../data/types';
import { analyzeFoodOrFridgePhoto, parseLiveMealText } from '../firebase/hybridAi';
import { SourceBadge } from './SourceBadge';

export interface MacroGoals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

interface DiaryScreenProps {
  entries: DiaryEntry[];
  goals: MacroGoals;
  onUpdateGoals: (next: MacroGoals) => void;
  inferenceMode: InferenceModeSetting;
  simulateOffline: boolean;
  onLogParsedItems: (
    items: ParsedFoodItem[],
    source: ExecutionSource,
    latencyMs: number
  ) => Promise<void>;
  onAddCatalogFood: (entry: Omit<DiaryEntry, 'id'>) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
  onLoadSampleDay: () => Promise<void>;
  onRecordTelemetry: (params: {
    task: 'live_macro_parse' | 'image_vision';
    sourceUsed: ExecutionSource;
    latencyMs: number;
    tokensSavedEstimate: number;
    detail: string;
  }) => void;
}

const MEAL_SECTIONS: Array<{
  type: MealType;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { type: 'breakfast', label: 'Breakfast', icon: Sunrise },
  { type: 'lunch', label: 'Lunch', icon: Sun },
  { type: 'dinner', label: 'Dinner', icon: Moon },
  { type: 'snack', label: 'Snacks', icon: Coffee }
];

const SAMPLE_PROMPTS = [
  '2 boiled eggs, sourdough avocado toast, and oat latte',
  '180g grilled chicken breast, 150g brown rice, steamed broccoli',
  '200g Greek yogurt with blueberries and 25g almonds'
];

const GOAL_PRESETS: Array<{ label: string; goals: MacroGoals }> = [
  { label: 'Fat Loss (1800 kcal)', goals: { calories: 1800, protein: 145, carbs: 165, fat: 60 } },
  { label: 'Maintenance (2150 kcal)', goals: { calories: 2150, protein: 140, carbs: 230, fat: 70 } },
  { label: 'Muscle Gain (2650 kcal)', goals: { calories: 2650, protein: 175, carbs: 310, fat: 80 } }
];

export const DiaryScreen: React.FC<DiaryScreenProps> = ({
  entries,
  goals,
  onUpdateGoals,
  inferenceMode,
  simulateOffline,
  onLogParsedItems,
  onAddCatalogFood,
  onDeleteEntry,
  onLoadSampleDay,
  onRecordTelemetry
}) => {
  const [editingGoals, setEditingGoals] = useState(false);
  const [draftGoals, setDraftGoals] = useState<MacroGoals>(goals);

  const [inputMode, setInputMode] = useState<'ai' | 'catalog'>('ai');
  const [selectedMealType, setSelectedMealType] = useState<MealType>('lunch');
  const [mealText, setMealText] = useState('');
  const [catalogQuery, setCatalogQuery] = useState('');

  const [isParsing, setIsParsing] = useState(false);
  const [parsedItems, setParsedItems] = useState<ParsedFoodItem[]>([]);
  const [lastSource, setLastSource] = useState<ExecutionSource | null>(null);
  const [lastLatency, setLastLatency] = useState<number | null>(null);
  const [justLogged, setJustLogged] = useState(false);
  const [visionNotice, setVisionNotice] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const requestCounter = useRef(0);

  useEffect(() => {
    setDraftGoals(goals);
  }, [goals]);

  // Streaming As-You-Type Parser (450 ms debounce)
  useEffect(() => {
    if (inputMode !== 'ai') return;
    const trimmed = mealText.trim();
    if (trimmed.length < 4) {
      setParsedItems([]);
      setLastSource(null);
      setLastLatency(null);
      return;
    }

    const reqId = ++requestCounter.current;
    const timer = window.setTimeout(async () => {
      setIsParsing(true);
      const res = await parseLiveMealText(trimmed, selectedMealType, inferenceMode, simulateOffline);
      if (requestCounter.current !== reqId) return;

      setParsedItems(res.data);
      setLastSource(res.source);
      setLastLatency(res.latencyMs);
      setIsParsing(false);

      onRecordTelemetry({
        task: 'live_macro_parse',
        sourceUsed: res.source,
        latencyMs: res.latencyMs,
        tokensSavedEstimate: res.tokensSavedEstimate,
        detail: res.detail
      });
    }, 450);

    return () => window.clearTimeout(timer);
  }, [mealText, selectedMealType, inputMode, inferenceMode, simulateOffline, onRecordTelemetry]);

  const totals = useMemo(() => {
    return entries.reduce(
      (acc, item) => ({
        calories: acc.calories + item.calories,
        protein: acc.protein + item.protein,
        fat: acc.fat + item.fat,
        carbs: acc.carbs + item.carbs
      }),
      { calories: 0, protein: 0, fat: 0, carbs: 0 }
    );
  }, [entries]);

  const groupedEntries = useMemo(() => {
    const map: Record<MealType, DiaryEntry[]> = {
      breakfast: [],
      lunch: [],
      dinner: [],
      snack: []
    };
    entries.forEach((e) => {
      map[e.mealType].push(e);
    });
    return map;
  }, [entries]);

  const catalogMatches = useMemo(
    () => searchLocalCatalog(catalogQuery, 8),
    [catalogQuery]
  );

  const remainingKcal = Math.max(0, goals.calories - Math.round(totals.calories));
  const overKcal = Math.max(0, Math.round(totals.calories) - goals.calories);
  const progressPct = Math.min(100, Math.round((totals.calories / Math.max(1, goals.calories)) * 100));

  const ringRadius = 48;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (progressPct / 100) * ringCircumference;

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setVisionNotice(null);
    setInputMode('ai');
    setIsParsing(true);
    const res = await analyzeFoodOrFridgePhoto(file, 'meal', selectedMealType, simulateOffline);
    const items = res.data.mealItems || [];
    setParsedItems(items);
    setLastSource(res.source);
    setLastLatency(res.latencyMs);
    setIsParsing(false);
    if (items.length === 0) {
      setVisionNotice(
        'Photo analysis requires an active Cloud Gemini connection (disable Offline Test in the top bar).'
      );
    }

    onRecordTelemetry({
      task: 'image_vision',
      sourceUsed: res.source,
      latencyMs: res.latencyMs,
      tokensSavedEstimate: res.tokensSavedEstimate,
      detail: res.detail
    });
  };

  const handleLogAllParsed = async () => {
    if (parsedItems.length === 0) return;
    const withSelectedMeal = parsedItems.map((p) => ({ ...p, mealType: selectedMealType }));
    await onLogParsedItems(
      withSelectedMeal,
      lastSource || 'on-device-nano',
      lastLatency || 40
    );
    setMealText('');
    setParsedItems([]);
    setJustLogged(true);
    window.setTimeout(() => setJustLogged(false), 1800);
  };

  const handleLogSingleParsed = async (item: ParsedFoodItem) => {
    await onLogParsedItems(
      [{ ...item, mealType: selectedMealType }],
      lastSource || 'on-device-nano',
      lastLatency || 40
    );
    setParsedItems((prev) => {
      const next = prev.filter((p) => p.id !== item.id);
      if (next.length === 0) setMealText('');
      return next;
    });
    setJustLogged(true);
    window.setTimeout(() => setJustLogged(false), 1800);
  };

  const handleUpdateParsedGrams = (itemId: string, nextGramsRaw: string) => {
    const nextGrams = Math.max(1, Math.min(5000, parseInt(nextGramsRaw, 10) || 0));
    if (!nextGrams) return;
    setParsedItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId || item.grams <= 0) return item;
        const ratio = nextGrams / item.grams;
        return {
          ...item,
          grams: nextGrams,
          calories: Math.round(item.calories * ratio),
          protein: Math.round(item.protein * ratio * 10) / 10,
          fat: Math.round(item.fat * ratio * 10) / 10,
          carbs: Math.round(item.carbs * ratio * 10) / 10
        };
      })
    );
  };

  const handleQuickAddCatalog = async (food: FoodCatalogItem) => {
    const scaled = scaleCatalogFood(food, food.defaultGrams);
    await onAddCatalogFood({
      name: scaled.name,
      mealType: selectedMealType,
      grams: scaled.grams,
      calories: scaled.calories,
      protein: scaled.protein,
      fat: scaled.fat,
      carbs: scaled.carbs,
      source: 'local-catalog-edge',
      latencyMs: 3,
      createdAt: Date.now()
    });
    setJustLogged(true);
    window.setTimeout(() => setJustLogged(false), 1500);
  };

  const focusMealLogger = (meal: MealType) => {
    setSelectedMealType(meal);
    inputRef.current?.focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveGoals = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateGoals({
      calories: Math.max(1000, Math.min(6000, Number(draftGoals.calories) || 2150)),
      protein: Math.max(30, Math.min(400, Number(draftGoals.protein) || 140)),
      carbs: Math.max(20, Math.min(700, Number(draftGoals.carbs) || 230)),
      fat: Math.max(20, Math.min(300, Number(draftGoals.fat) || 70))
    });
    setEditingGoals(false);
  };

  return (
    <div className="space-y-6">
      {/* Daily Macro Summary Hero Card */}
      <section className="edge-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white">
              Daily Nutrition Overview
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {overKcal > 0
                ? `${overKcal} kcal over daily target`
                : `${remainingKcal} kcal remaining for today`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {entries.length === 0 && (
              <button
                type="button"
                onClick={onLoadSampleDay}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Load Sample Day
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditingGoals((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Edit Targets
            </button>
          </div>
        </div>

        {/* Inline Goal Editor */}
        {editingGoals && (
          <form
            onSubmit={handleSaveGoals}
            className="mb-5 p-4 edge-subcard space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Customize Daily Targets
              </span>
              <div className="flex flex-wrap gap-1.5">
                {GOAL_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setDraftGoals(preset.goals)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-500 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  { key: 'calories', label: 'Calories (kcal)' },
                  { key: 'protein', label: 'Protein (g)' },
                  { key: 'carbs', label: 'Carbs (g)' },
                  { key: 'fat', label: 'Fat (g)' }
                ] as const
              ).map((field) => (
                <label key={field.key} className="block space-y-1">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {field.label}
                  </span>
                  <input
                    type="number"
                    value={draftGoals[field.key]}
                    onChange={(e) =>
                      setDraftGoals((prev) => ({
                        ...prev,
                        [field.key]: parseInt(e.target.value, 10) || 0
                      }))
                    }
                    className="w-full px-3 py-1.5 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </label>
              ))}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingGoals(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
              >
                Save Targets
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] items-center gap-6">
          {/* Calorie Ring */}
          <div className="relative w-32 h-32 mx-auto md:mx-0 flex items-center justify-center">
            <svg className="w-32 h-32 -rotate-90" viewBox="0 0 116 116">
              <circle
                cx="58"
                cy="58"
                r={ringRadius}
                stroke="currentColor"
                strokeWidth="10"
                fill="transparent"
                className="text-slate-200 dark:text-slate-800"
              />
              <circle
                cx="58"
                cy="58"
                r={ringRadius}
                stroke="currentColor"
                strokeWidth="10"
                strokeLinecap="round"
                fill="transparent"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="text-emerald-500 transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-display font-extrabold text-2xl text-slate-900 dark:text-white">
                {Math.round(totals.calories)}
              </span>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                of {goals.calories} kcal
              </span>
            </div>
          </div>

          {/* Macro Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              {
                label: 'Protein',
                value: Math.round(totals.protein),
                goal: goals.protein,
                barClass: 'bg-emerald-500',
                textClass: 'text-emerald-600 dark:text-emerald-400'
              },
              {
                label: 'Carbohydrates',
                value: Math.round(totals.carbs),
                goal: goals.carbs,
                barClass: 'bg-sky-500',
                textClass: 'text-sky-600 dark:text-sky-400'
              },
              {
                label: 'Fat',
                value: Math.round(totals.fat),
                goal: goals.fat,
                barClass: 'bg-amber-500',
                textClass: 'text-amber-600 dark:text-amber-400'
              }
            ].map((macro) => {
              const pct = Math.min(100, Math.round((macro.value / Math.max(1, macro.goal)) * 100));
              const left = Math.max(0, macro.goal - macro.value);
              return (
                <div key={macro.label} className="p-3.5 edge-subcard space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {macro.label}
                    </span>
                    <span className={`text-xs font-mono font-bold ${macro.textClass}`}>
                      {pct}%
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="font-display font-bold text-lg text-slate-900 dark:text-white">
                      {macro.value}g
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      / {macro.goal}g ({left}g left)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${macro.barClass} transition-all duration-500`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Unified Meal Logger */}
      <section className="edge-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 self-start">
            <button
              type="button"
              onClick={() => setInputMode('ai')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                inputMode === 'ai'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              AI Natural Input
            </button>
            <button
              type="button"
              onClick={() => setInputMode('catalog')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                inputMode === 'catalog'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              Food Catalog (75)
            </button>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 self-start">
            {MEAL_SECTIONS.map((m) => (
              <button
                key={m.type}
                type="button"
                onClick={() => setSelectedMealType(m.type)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  selectedMealType === m.type
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {inputMode === 'ai' ? (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <input
                  ref={inputRef}
                  type="text"
                  value={mealText}
                  onChange={(e) => setMealText(e.target.value)}
                  placeholder={`Log to ${selectedMealType}: e.g. "2 boiled eggs, sourdough avocado toast, oat latte"`}
                  className="w-full px-4 py-3 pr-10 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
                {isParsing && (
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-500 absolute right-3.5 top-1/2 -translate-y-1/2" />
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30 transition-all cursor-pointer shrink-0"
              >
                <Camera className="w-4 h-4" />
                Scan Meal Photo
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-slate-400">Examples:</span>
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setMealText(sample)}
                  className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 hover:bg-emerald-500/10 text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-300 border border-slate-200 dark:border-slate-700/70 transition-colors cursor-pointer truncate max-w-[260px]"
                >
                  {sample}
                </button>
              ))}
              {justLogged && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-500 ml-auto">
                  <Check className="w-3.5 h-3.5" /> Added to {selectedMealType}
                </span>
              )}
            </div>

            {visionNotice && (
              <p className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300">
                {visionNotice}
              </p>
            )}

            {parsedItems.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {lastSource && <SourceBadge source={lastSource} latencyMs={lastLatency} />}
                  <button
                    type="button"
                    onClick={handleLogAllParsed}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    {parsedItems.length > 1
                      ? `Add All (${parsedItems.length}) to ${MEAL_SECTIONS.find((m) => m.type === selectedMealType)?.label}`
                      : `Add to ${MEAL_SECTIONS.find((m) => m.type === selectedMealType)?.label}`}{' '}
                    ({parsedItems.reduce((s, i) => s + i.calories, 0)} kcal)
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {parsedItems.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 edge-subcard flex flex-col justify-between gap-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {item.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            P {item.protein}g • F {item.fat}g • C {item.carbs}g
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setParsedItems((prev) => prev.filter((p) => p.id !== item.id))
                          }
                          className="p-1 rounded-md text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                          aria-label={`Remove ${item.name}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            max={5000}
                            value={item.grams}
                            onChange={(e) => handleUpdateParsedGrams(item.id, e.target.value)}
                            className="w-16 px-2 py-1 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                            aria-label={`Grams for ${item.name}`}
                          />
                          <span className="text-xs text-slate-400">g</span>
                          <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 ml-1">
                            {item.calories} kcal
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleLogSingleParsed(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-600/15 hover:bg-emerald-600 text-emerald-600 dark:text-emerald-300 hover:text-white border border-emerald-500/30 transition-colors cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={catalogQuery}
                onChange={(e) => setCatalogQuery(e.target.value)}
                placeholder="Search local 75-food nutrition database (zero database reads)..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {catalogMatches.map((food) => {
                const scaled = scaleCatalogFood(food, food.defaultGrams);
                return (
                  <button
                    key={food.id}
                    type="button"
                    onClick={() => handleQuickAddCatalog(food)}
                    className="p-3 edge-subcard hover:border-emerald-500/50 flex items-center justify-between gap-2 text-left transition-all cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {food.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {food.defaultGrams}g • {scaled.calories} kcal • {scaled.protein}g P
                      </p>
                    </div>
                    <Plus className="w-4 h-4 text-emerald-500 shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Grouped Meal Timeline */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {MEAL_SECTIONS.map((section) => {
          const sectionItems = groupedEntries[section.type];
          const sectionKcal = sectionItems.reduce((s, i) => s + i.calories, 0);
          const sectionProtein =
            Math.round(sectionItems.reduce((s, i) => s + i.protein, 0) * 10) / 10;
          const MealIcon = section.icon;

          return (
            <div key={section.type} className="edge-card p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                    <MealIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                      {section.label}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {sectionKcal} kcal • {sectionProtein}g protein
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => focusMealLogger(section.type)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>

              {sectionItems.length === 0 ? (
                <p className="text-xs text-slate-400 py-3">
                  Nothing logged for {section.label.toLowerCase()} yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {sectionItems.map((entry) => (
                    <div
                      key={entry.id}
                      className="p-3 edge-subcard flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {entry.name}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {entry.grams}g • P {entry.protein}g • F {entry.fat}g • C {entry.carbs}g
                          </span>
                          <SourceBadge
                            source={entry.source}
                            latencyMs={entry.latencyMs}
                            compact
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {entry.calories}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteEntry(entry.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          aria-label={`Delete ${entry.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
};
