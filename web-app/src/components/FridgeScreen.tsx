import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Apple,
  ArrowRight,
  Beef,
  Camera,
  ChefHat,
  Leaf,
  Loader2,
  Milk,
  Minus,
  Package,
  Plus,
  Refrigerator,
  Trash2,
  Wheat
} from 'lucide-react';
import { ExecutionSource, FridgeItem } from '../data/types';
import { analyzeFoodOrFridgePhoto } from '../firebase/hybridAi';
import { SourceBadge } from './SourceBadge';

interface FridgeScreenProps {
  fridgeItems: FridgeItem[];
  simulateOffline: boolean;
  onAddFridgeItem: (item: Omit<FridgeItem, 'id'>) => Promise<void>;
  onUpdateFridgeItem: (
    id: string,
    updates: Partial<Pick<FridgeItem, 'grams' | 'estimatedDaysLeft'>>
  ) => Promise<void>;
  onRemoveFridgeItem: (id: string) => Promise<void>;
  onCookInAiChef: () => void;
  onRecordTelemetry: (params: {
    task: 'image_vision';
    sourceUsed: ExecutionSource;
    latencyMs: number;
    tokensSavedEstimate: number;
    detail: string;
  }) => void;
}

const CATEGORIES = [
  { id: 'All', label: 'All', icon: Package },
  { id: 'Expiring', label: 'Expiring Soon', icon: AlertTriangle },
  { id: 'Protein', label: 'Protein', icon: Beef },
  { id: 'Vegetables', label: 'Vegetables', icon: Leaf },
  { id: 'Dairy', label: 'Dairy', icon: Milk },
  { id: 'Grains', label: 'Grains', icon: Wheat },
  { id: 'Fruits', label: 'Fruits', icon: Apple }
];

const QUICK_STAPLES: Array<{ name: string; category: string; grams: number; days: number }> = [
  { name: 'Chicken Breast', category: 'Protein', grams: 400, days: 3 },
  { name: 'Whole Eggs (6)', category: 'Protein', grams: 360, days: 10 },
  { name: 'Fresh Spinach', category: 'Vegetables', grams: 150, days: 3 },
  { name: 'Nonfat Greek Yogurt', category: 'Dairy', grams: 340, days: 6 },
  { name: 'Hass Avocado', category: 'Fruits', grams: 150, days: 2 },
  { name: 'Cooked Quinoa', category: 'Grains', grams: 250, days: 4 }
];

export const FridgeScreen: React.FC<FridgeScreenProps> = ({
  fridgeItems,
  simulateOffline,
  onAddFridgeItem,
  onUpdateFridgeItem,
  onRemoveFridgeItem,
  onCookInAiChef,
  onRecordTelemetry
}) => {
  const [activeCategory, setActiveCategory] = useState('All');
  const [newName, setNewName] = useState('');
  const [newGrams, setNewGrams] = useState('250');
  const [newCategory, setNewCategory] = useState('Protein');
  const [newDays, setNewDays] = useState('4');
  const [scanning, setScanning] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [lastScanMeta, setLastScanMeta] = useState<{
    source: ExecutionSource;
    latencyMs: number;
    count: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const summary = useMemo(() => {
    const totalGrams = fridgeItems.reduce((sum, i) => sum + i.grams, 0);
    const expiringItems = fridgeItems.filter(
      (i) => i.estimatedDaysLeft !== undefined && i.estimatedDaysLeft <= 2
    );
    const categoriesCount = new Set(fridgeItems.map((i) => i.category)).size;
    return {
      totalItems: fridgeItems.length,
      totalWeightLabel:
        totalGrams >= 1000 ? `${(totalGrams / 1000).toFixed(1)} kg` : `${totalGrams} g`,
      expiringCount: expiringItems.length,
      categoriesCount
    };
  }, [fridgeItems]);

  const filteredItems = useMemo(() => {
    if (activeCategory === 'All') return fridgeItems;
    if (activeCategory === 'Expiring') {
      return fridgeItems.filter(
        (i) => i.estimatedDaysLeft !== undefined && i.estimatedDaysLeft <= 2
      );
    }
    return fridgeItems.filter((item) =>
      item.category.toLowerCase().includes(activeCategory.toLowerCase())
    );
  }, [fridgeItems, activeCategory]);

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newName.trim();
    if (!cleaned) return;
    await onAddFridgeItem({
      name: cleaned,
      category: newCategory,
      grams: Math.max(10, Math.min(20000, parseInt(newGrams, 10) || 250)),
      estimatedDaysLeft: Math.max(1, Math.min(60, parseInt(newDays, 10) || 4)),
      source: 'local-catalog-edge',
      createdAt: Date.now()
    });
    setNewName('');
  };

  const handleScanPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setScanNotice(null);
    setScanning(true);
    const res = await analyzeFoodOrFridgePhoto(file, 'fridge', 'dinner', simulateOffline);
    const detected = res.data.fridgeItems || [];
    for (const item of detected) {
      await onAddFridgeItem(item);
    }
    setScanning(false);
    setLastScanMeta({
      source: res.source,
      latencyMs: res.latencyMs,
      count: detected.length
    });
    if (detected.length === 0) {
      setScanNotice(
        'Fridge photo scanning requires an active Cloud Gemini connection (disable Offline Test in the top bar).'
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

  const getFreshnessMeta = (days?: number) => {
    if (days === undefined) {
      return {
        dotClass: 'bg-slate-400',
        badgeClass: 'bg-slate-500/10 text-slate-500',
        label: 'No expiry'
      };
    }
    if (days <= 2) {
      return {
        dotClass: 'bg-rose-500',
        badgeClass: 'bg-rose-500/12 text-rose-500 border border-rose-500/25',
        label: `Use within ${days}d`
      };
    }
    if (days <= 4) {
      return {
        dotClass: 'bg-amber-500',
        badgeClass: 'bg-amber-500/12 text-amber-600 dark:text-amber-300 border border-amber-500/25',
        label: `~${days}d fresh`
      };
    }
    return {
      dotClass: 'bg-emerald-500',
      badgeClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border border-emerald-500/25',
      label: `~${days}d fresh`
    };
  };

  return (
    <div className="space-y-6">
      {/* Top Inventory Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="edge-card p-4 flex items-center justify-between gap-3">
          <div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
              Tracked Stock
            </span>
            <span className="font-display font-extrabold text-2xl text-slate-900 dark:text-white mt-0.5 block">
              {summary.totalItems} items
            </span>
            <span className="text-[11px] text-slate-400">
              {summary.totalWeightLabel} across {summary.categoriesCount} categories
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/12 text-emerald-500 flex items-center justify-center shrink-0">
            <Refrigerator className="w-5 h-5" />
          </div>
        </div>

        <div className="edge-card p-4 flex items-center justify-between gap-3">
          <div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
              Expiring Soon (&le; 2d)
            </span>
            <span className="font-display font-extrabold text-2xl text-slate-900 dark:text-white mt-0.5 block">
              {summary.expiringCount} items
            </span>
            <span className="text-[11px] text-slate-400">
              Prioritized automatically by AI Chef
            </span>
          </div>
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              summary.expiringCount > 0
                ? 'bg-rose-500/12 text-rose-500'
                : 'bg-slate-500/10 text-slate-400'
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        <div className="edge-card p-4 flex flex-col justify-between gap-2.5">
          <div>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
              Turn Stock into Meals
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Send your current ingredients directly to Recipes &amp; AI Chef.
            </span>
          </div>
          <button
            type="button"
            onClick={onCookInAiChef}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
          >
            <ChefHat className="w-4 h-4" />
            <span>
              {summary.expiringCount > 0
                ? `Cook ${summary.expiringCount} Expiring Item${summary.expiringCount > 1 ? 's' : ''}`
                : 'Open Recipes & AI Chef'}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* Add & Scan Bar */}
      <section className="edge-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-white">
              Restock Smart Fridge
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add groceries manually or snap a fridge/receipt photo via Cloud Vision fallback.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {lastScanMeta && (
              <SourceBadge
                source={lastScanMeta.source}
                latencyMs={lastScanMeta.latencyMs}
                compact
              />
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleScanPhoto}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={scanning}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600/12 hover:bg-indigo-600/20 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30 transition-colors cursor-pointer disabled:opacity-50"
            >
              {scanning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              <span>{scanning ? 'Scanning Image...' : 'Scan Fridge / Receipt Photo'}</span>
            </button>
          </div>
        </div>

        {scanNotice && (
          <p className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300">
            {scanNotice}
          </p>
        )}

        <form onSubmit={handleManualAdd} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Ingredient name (e.g. Atlantic Salmon Fillet)..."
            className="sm:col-span-5 px-3.5 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
          />
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            className="sm:col-span-3 px-3 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
          >
            {CATEGORIES.filter((c) => c.id !== 'All' && c.id !== 'Expiring').map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <div className="sm:col-span-2 flex items-center gap-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5">
            <input
              type="number"
              min={10}
              max={20000}
              value={newGrams}
              onChange={(e) => setNewGrams(e.target.value)}
              className="w-full py-2 text-xs font-mono bg-transparent text-slate-900 dark:text-white focus:outline-none"
              aria-label="Weight in grams"
            />
            <span className="text-[11px] text-slate-400">g</span>
          </div>
          <div className="sm:col-span-2 flex gap-2">
            <div className="w-16 flex items-center gap-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2">
              <input
                type="number"
                min={1}
                max={60}
                value={newDays}
                onChange={(e) => setNewDays(e.target.value)}
                className="w-full py-2 text-xs font-mono bg-transparent text-slate-900 dark:text-white focus:outline-none"
                aria-label="Estimated days fresh"
              />
              <span className="text-[11px] text-slate-400">d</span>
            </div>
            <button
              type="submit"
              className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add</span>
            </button>
          </div>
        </form>

        {/* Quick Staples */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] text-slate-400">Quick staples:</span>
          {QUICK_STAPLES.map((st) => (
            <button
              key={st.name}
              type="button"
              onClick={() =>
                onAddFridgeItem({
                  name: st.name,
                  category: st.category,
                  grams: st.grams,
                  estimatedDaysLeft: st.days,
                  source: 'local-catalog-edge',
                  createdAt: Date.now()
                })
              }
              className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 hover:bg-emerald-500/12 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/70 transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3 text-emerald-500" />
              {st.name}
            </button>
          ))}
        </div>
      </section>

      {/* Filter Tabs + Inventory Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const isSelected = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-emerald-600 text-white border-emerald-500'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {cat.label}
              </button>
            );
          })}
        </div>

        {filteredItems.length === 0 ? (
          <div className="edge-card p-10 text-center space-y-2">
            <Refrigerator className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No ingredients in this view
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add groceries above, scan a fridge photo, or click <strong>Load Sample Day</strong> in
              the sidebar.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredItems.map((item) => {
              const freshness = getFreshnessMeta(item.estimatedDaysLeft);
              return (
                <div
                  key={item.id}
                  className="edge-card p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${freshness.dotClass}`} />
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          {item.category}
                        </span>
                      </div>
                      <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white truncate mt-1">
                        {item.name}
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveFridgeItem(item.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                      aria-label={`Delete ${item.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${freshness.badgeClass}`}
                    >
                      {freshness.label}
                    </span>

                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateFridgeItem(item.id, {
                            grams: Math.max(10, item.grams - 50)
                          })
                        }
                        className="p-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                        aria-label={`Decrease weight of ${item.name}`}
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="text-xs font-mono font-bold text-slate-900 dark:text-white min-w-[46px] text-center">
                        {item.grams}g
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateFridgeItem(item.id, {
                            grams: Math.min(20000, item.grams + 50)
                          })
                        }
                        className="p-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                        aria-label={`Increase weight of ${item.name}`}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
