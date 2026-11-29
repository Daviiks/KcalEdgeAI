import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Cpu,
  Monitor,
  Moon,
  Refrigerator,
  ShieldCheck,
  Sparkles,
  Sun,
  Utensils,
  WifiOff,
  Zap
} from 'lucide-react';
import { DiaryScreen, MacroGoals } from './components/DiaryScreen';
import { FridgeScreen } from './components/FridgeScreen';
import { HybridEngineScreen } from './components/HybridEngineScreen';
import { PrivacyCoachScreen } from './components/PrivacyCoachScreen';
import { RecipesScreen } from './components/RecipesScreen';
import { getSourceMeta } from './components/SourceBadge';
import { buildDemoDayDiary, buildDemoFridgeItems } from './data/foodsCatalog';
import {
  CoachInsight,
  DeviceAiCapabilities,
  DiaryEntry,
  ExecutionSource,
  FridgeItem,
  InferenceModeSetting,
  MealType,
  ParsedFoodItem,
  RecipeSuggestion,
  TelemetryEvent
} from './data/types';
import {
  AppUser,
  getSandboxGuestUser,
  loadRemoteConfigValues,
  signInWithGoogleAccount,
  signOutAccount,
  subscribeToAuth
} from './firebase/client';
import {
  addDiaryEntryToStore,
  addFridgeItemToStore,
  getSavedSyncRoomCode,
  removeDiaryEntryFromStore,
  removeFridgeItemFromStore,
  seedDemoDayToStore,
  setSavedSyncRoomCode,
  subscribeToDiaryEntries,
  subscribeToFridgeItems,
  updateFridgeItemInStore
} from './firebase/firestoreSync';
import {
  detectDeviceAiCapabilities,
  initializeOnDeviceNanoModel
} from './firebase/hybridAi';

type NavTab = 'diary' | 'fridge' | 'recipes' | 'coach' | 'engine';
type ThemeMode = 'system' | 'light' | 'dark';

const THEME_STORAGE_KEY = 'kcaledge_theme_mode_v1';
const GOALS_STORAGE_KEY = 'kcaledge_goals_v1';
const RECIPES_STORAGE_KEY = 'kcaledge_recipes_v1';
const INSIGHTS_STORAGE_KEY = 'kcaledge_coach_insights_v1';

function loadSavedThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'system' || raw === 'light' || raw === 'dark') return raw;
  } catch {
    // ignore storage errors
  }
  return 'system';
}

function detectSystemDark(): boolean {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  const hour = new Date().getHours();
  return hour < 7 || hour >= 19;
}

interface StoredRecipesState {
  recipes: RecipeSuggestion[];
  source: ExecutionSource | null;
  latencyMs: number | null;
}

function loadSavedGoals(): MacroGoals {
  try {
    const raw = localStorage.getItem(GOALS_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as MacroGoals;
  } catch {
    // ignore storage errors
  }
  return { calories: 2150, protein: 140, carbs: 230, fat: 70 };
}

function loadSavedRecipes(): StoredRecipesState {
  try {
    const raw = localStorage.getItem(RECIPES_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as StoredRecipesState;
  } catch {
    // ignore storage errors
  }
  return { recipes: [], source: null, latencyMs: null };
}

function loadSavedInsights(): CoachInsight[] {
  try {
    const raw = localStorage.getItem(INSIGHTS_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as CoachInsight[];
  } catch {
    // ignore storage errors
  }
  return [];
}

export default function App() {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadSavedThemeMode());
  const [systemDark, setSystemDark] = useState<boolean>(() => detectSystemDark());
  const darkMode = themeMode === 'system' ? systemDark : themeMode === 'dark';
  const [activeTab, setActiveTab] = useState<NavTab>('diary');
  const [user, setUser] = useState<AppUser>(() => getSandboxGuestUser());
  const [syncRoomCode, setSyncRoomCode] = useState<string>(() => getSavedSyncRoomCode());
  const [diaryEntries, setDiaryEntries] = useState<DiaryEntry[]>([]);
  const [fridgeItems, setFridgeItems] = useState<FridgeItem[]>([]);
  const [isCloudSynced, setIsCloudSynced] = useState(false);

  const [goals, setGoals] = useState<MacroGoals>(() => loadSavedGoals());
  const [recipesState, setRecipesState] = useState<StoredRecipesState>(() => loadSavedRecipes());
  const [coachInsights, setCoachInsights] = useState<CoachInsight[]>(() => loadSavedInsights());
  const [inferenceMode, setInferenceMode] = useState<InferenceModeSetting>('PREFER_ON_DEVICE');
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [remoteConfigLoaded, setRemoteConfigLoaded] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [capabilities, setCapabilities] = useState<DeviceAiCapabilities>({
    chromePromptApiSupported: false,
    chromeNanoStatus: 'unavailable',
    firebaseConfigured: false,
    appCheckConfigured: false,
    remoteConfigLoaded: false,
    networkOnline: true,
    userAgentSummary: 'Initializing...'
  });

  const [telemetryLog, setTelemetryLog] = useState<TelemetryEvent[]>([]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 2600);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  useEffect(() => {
    return subscribeToAuth((nextUser) => setUser(nextUser));
  }, []);

  useEffect(() => {
    loadRemoteConfigValues().then((rc) => {
      setInferenceMode(rc.aiInferenceMode);
      if (!localStorage.getItem(GOALS_STORAGE_KEY)) {
        setGoals((prev) => ({ ...prev, calories: rc.dailyCalorieGoal }));
      }
      setRemoteConfigLoaded(rc.loadedFromFirebase);
    });
  }, []);

  const refreshCapabilities = useCallback(async () => {
    const caps = await detectDeviceAiCapabilities(remoteConfigLoaded, simulateOffline);
    setCapabilities(caps);
  }, [remoteConfigLoaded, simulateOffline]);

  useEffect(() => {
    refreshCapabilities();
    const onNetChange = () => refreshCapabilities();
    window.addEventListener('online', onNetChange);
    window.addEventListener('offline', onNetChange);
    return () => {
      window.removeEventListener('online', onNetChange);
      window.removeEventListener('offline', onNetChange);
    };
  }, [refreshCapabilities]);

  useEffect(() => {
    if (!user.uid) return;
    let diarySynced = false;
    let fridgeSynced = false;

    const unsubDiary = subscribeToDiaryEntries(user.uid, syncRoomCode, (entries, synced) => {
      setDiaryEntries(entries);
      diarySynced = synced;
      setIsCloudSynced(diarySynced || fridgeSynced);
    });

    const unsubFridge = subscribeToFridgeItems(user.uid, syncRoomCode, (items, synced) => {
      setFridgeItems(items);
      fridgeSynced = synced;
      setIsCloudSynced(diarySynced || fridgeSynced);
    });

    return () => {
      unsubDiary();
      unsubFridge();
    };
  }, [user.uid, syncRoomCode]);

  const recordTelemetry = useCallback(
    (params: {
      task: TelemetryEvent['task'];
      sourceUsed: ExecutionSource;
      latencyMs: number;
      tokensSavedEstimate: number;
      detail: string;
    }) => {
      const event: TelemetryEvent = {
        id: `tel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        task: params.task,
        modeRequested: inferenceMode,
        sourceUsed: params.sourceUsed,
        latencyMs: params.latencyMs,
        tokensSavedEstimate: params.tokensSavedEstimate,
        detail: params.detail,
        timestamp: Date.now()
      };
      setTelemetryLog((prev) => [event, ...prev].slice(0, 25));
    },
    [inferenceMode]
  );

  const updateRecipesState = useCallback(
    (recipes: RecipeSuggestion[], source: ExecutionSource | null, latencyMs: number | null) => {
      const next: StoredRecipesState = { recipes, source, latencyMs };
      setRecipesState(next);
      localStorage.setItem(RECIPES_STORAGE_KEY, JSON.stringify(next));
    },
    []
  );

  const handleToggleSaveRecipe = useCallback((id: string) => {
    setRecipesState((prev) => {
      const next: StoredRecipesState = {
        ...prev,
        recipes: prev.recipes.map((r) => (r.id === id ? { ...r, isSaved: !r.isSaved } : r))
      };
      localStorage.setItem(RECIPES_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const handleDeleteRecipe = useCallback((id: string) => {
    setRecipesState((prev) => {
      const next: StoredRecipesState = {
        ...prev,
        recipes: prev.recipes.filter((r) => r.id !== id)
      };
      localStorage.setItem(RECIPES_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const handleClearUnsavedRecipes = useCallback(() => {
    setRecipesState((prev) => {
      const remaining = prev.recipes.filter((r) => r.isSaved);
      const next: StoredRecipesState = {
        recipes: remaining,
        source: remaining.length > 0 ? prev.source : null,
        latencyMs: remaining.length > 0 ? prev.latencyMs : null
      };
      localStorage.setItem(RECIPES_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const handleAddCoachInsight = useCallback((insight: CoachInsight) => {
    setCoachInsights((prev) => {
      const next = [insight, ...prev].slice(0, 6);
      localStorage.setItem(INSIGHTS_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const handleUpdateGoals = (next: MacroGoals) => {
    setGoals(next);
    localStorage.setItem(GOALS_STORAGE_KEY, JSON.stringify(next));
    showToast('Daily nutrition targets updated');
  };

  const handleLogParsedItems = async (
    items: ParsedFoodItem[],
    source: ExecutionSource,
    latencyMs: number
  ) => {
    const now = Date.now();
    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      await addDiaryEntryToStore(user.uid, syncRoomCode, {
        name: item.name,
        mealType: item.mealType,
        grams: item.grams,
        calories: item.calories,
        protein: item.protein,
        fat: item.fat,
        carbs: item.carbs,
        source,
        latencyMs,
        createdAt: now + idx
      });
    }
    showToast(`Logged ${items.length} item${items.length > 1 ? 's' : ''} to diary`);
  };

  const handleLogRecipeToDiary = async (recipe: RecipeSuggestion, mealType: MealType) => {
    await addDiaryEntryToStore(user.uid, syncRoomCode, {
      name: recipe.title,
      mealType,
      grams: 350,
      calories: recipe.calories,
      protein: recipe.protein,
      fat: recipe.fat,
      carbs: recipe.carbs,
      source: telemetryLog[0]?.sourceUsed || 'on-device-nano',
      latencyMs: telemetryLog[0]?.latencyMs || 120,
      createdAt: Date.now()
    });
    showToast(`Added "${recipe.title}" to ${mealType}`);
  };

  const handleLoadDemoDay = async () => {
    await seedDemoDayToStore(
      user.uid,
      syncRoomCode,
      buildDemoDayDiary(),
      buildDemoFridgeItems()
    );
    showToast('Sample day loaded into diary & smart fridge');
  };

  const handleUpdateSyncRoom = (code: string) => {
    const saved = setSavedSyncRoomCode(code);
    setSyncRoomCode(saved);
    showToast(saved ? `Paired with Sync Room ${saved}` : 'Switched back to private session');
  };

  const handleWarmupNano = async () => {
    const res = await initializeOnDeviceNanoModel();
    await refreshCapabilities();
    return res;
  };

  const consumed = useMemo(
    () =>
      diaryEntries.reduce(
        (acc, e) => ({
          calories: acc.calories + e.calories,
          protein: acc.protein + e.protein
        }),
        { calories: 0, protein: 0 }
      ),
    [diaryEntries]
  );

  const remainingCalories = Math.max(0, goals.calories - Math.round(consumed.calories));
  const remainingProtein = Math.max(0, goals.protein - Math.round(consumed.protein));

  const latestSource: ExecutionSource = telemetryLog[0]?.sourceUsed
    ?? (capabilities.chromeNanoStatus === 'available' ? 'on-device-nano' : 'local-catalog-edge');
  const statusMeta = getSourceMeta(latestSource);

  const navItems: Array<{
    id: NavTab;
    label: string;
    shortLabel: string;
    subtitle: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'diary', label: "Today's Diary", shortLabel: 'Diary', subtitle: 'Log meals & macros', icon: Utensils },
    { id: 'fridge', label: 'Smart Fridge', shortLabel: 'Fridge', subtitle: 'Stock & freshness', icon: Refrigerator },
    { id: 'recipes', label: 'Recipes & AI Chef', shortLabel: 'Recipes', subtitle: 'Cook from stock', icon: ChefHat },
    { id: 'coach', label: 'Privacy Coach', shortLabel: 'Coach', subtitle: 'On-device insights', icon: ShieldCheck },
    { id: 'engine', label: 'Hybrid Engine', shortLabel: 'Engine', subtitle: 'Telemetry & sync', icon: Cpu }
  ];

  const activeNav = navItems.find((n) => n.id === activeTab)!;
  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric'
  });

  return (
    <div className="min-h-screen flex bg-[var(--kcal-bg)] text-[var(--kcal-text)]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-950 px-4 py-5">
        <div className="flex items-center gap-3 px-2 mb-7">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-md shadow-emerald-500/20 text-white">
            <Zap className="w-5 h-5" />
          </div>
          <div>
            <span className="font-display font-extrabold text-base tracking-tight text-slate-900 dark:text-white block">
              KcalEdge AI
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Hybrid Nutrition OS
            </span>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border border-emerald-500/25'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-white border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <span className="text-sm font-semibold block leading-tight">{item.label}</span>
                  <span className="text-[11px] opacity-75 block truncate">{item.subtitle}</span>
                </div>
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800/80 space-y-2.5">
          <button
            type="button"
            onClick={handleLoadDemoDay}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-900 hover:bg-emerald-500/12 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
            Load Sample Day
          </button>

          <div className="px-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">{user.displayName}</span>
            <span className="font-mono">{isCloudSynced ? 'Synced' : 'Local'}</span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen pb-20 lg:pb-6">
        {/* Minimal Top Header */}
        <header className="sticky top-0 z-20 border-b border-slate-200 dark:border-slate-800/80 bg-white/85 dark:bg-slate-950/85 backdrop-blur-md">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="lg:hidden w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shrink-0">
                <Zap className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h1 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-white truncate">
                  {activeNav.label}
                </h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:block">
                  {todayLabel}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {simulateOffline && (
                <button
                  type="button"
                  onClick={() => setActiveTab('engine')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 cursor-pointer"
                >
                  <WifiOff className="w-3 h-3" />
                  <span>Offline Test</span>
                </button>
              )}

              {/* Subtle Clickable Engine Status Indicator */}
              <button
                type="button"
                onClick={() => setActiveTab('engine')}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${statusMeta.pillClass}`}
                title="View Hybrid AI Engine & Telemetry"
              >
                <span className={`w-2 h-2 rounded-full ${statusMeta.dotClass}`} />
                <span className="hidden sm:inline">{statusMeta.label}</span>
                <span className="sm:hidden">{statusMeta.shortLabel}</span>
              </button>

              <div
                className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                role="group"
                aria-label="Theme mode switcher"
              >
                {([
                  { id: 'system', label: 'Auto', icon: Monitor },
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'dark', label: 'Dark', icon: Moon }
                ] as const).map((opt) => {
                  const Icon = opt.icon;
                  const active = themeMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setThemeMode(opt.id);
                        localStorage.setItem(THEME_STORAGE_KEY, opt.id);
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-300 shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                      title={`Theme: ${opt.label}`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span className="hidden md:inline">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </header>

        {/* Active Screen */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {activeTab === 'diary' && (
            <DiaryScreen
              entries={diaryEntries}
              goals={goals}
              onUpdateGoals={handleUpdateGoals}
              inferenceMode={inferenceMode}
              simulateOffline={simulateOffline}
              onLogParsedItems={handleLogParsedItems}
              onAddCatalogFood={(entry) =>
                addDiaryEntryToStore(user.uid, syncRoomCode, entry)
              }
              onDeleteEntry={(id) => removeDiaryEntryFromStore(user.uid, syncRoomCode, id)}
              onLoadSampleDay={handleLoadDemoDay}
              onRecordTelemetry={recordTelemetry}
            />
          )}

          {activeTab === 'fridge' && (
            <FridgeScreen
              fridgeItems={fridgeItems}
              simulateOffline={simulateOffline}
              onAddFridgeItem={(item) => addFridgeItemToStore(user.uid, syncRoomCode, item)}
              onUpdateFridgeItem={(id, updates) =>
                updateFridgeItemInStore(user.uid, syncRoomCode, id, updates)
              }
              onRemoveFridgeItem={(id) =>
                removeFridgeItemFromStore(user.uid, syncRoomCode, id)
              }
              onCookInAiChef={() => setActiveTab('recipes')}
              onRecordTelemetry={recordTelemetry}
            />
          )}

          {activeTab === 'recipes' && (
            <RecipesScreen
              fridgeItems={fridgeItems}
              remainingCalories={remainingCalories}
              remainingProtein={remainingProtein}
              inferenceMode={inferenceMode}
              simulateOffline={simulateOffline}
              recipes={recipesState.recipes}
              recipeSource={recipesState.source}
              recipeLatency={recipesState.latencyMs}
              onSetRecipesState={updateRecipesState}
              onToggleSaveRecipe={handleToggleSaveRecipe}
              onDeleteRecipe={handleDeleteRecipe}
              onClearUnsavedRecipes={handleClearUnsavedRecipes}
              onLogRecipeToDiary={handleLogRecipeToDiary}
              onRecordTelemetry={recordTelemetry}
            />
          )}

          {activeTab === 'coach' && (
            <PrivacyCoachScreen
              diaryEntries={diaryEntries}
              goals={goals}
              simulateOffline={simulateOffline}
              insights={coachInsights}
              onAddInsight={handleAddCoachInsight}
              onRecordTelemetry={recordTelemetry}
            />
          )}

          {activeTab === 'engine' && (
            <HybridEngineScreen
              user={user}
              capabilities={capabilities}
              inferenceMode={inferenceMode}
              onChangeMode={setInferenceMode}
              simulateOffline={simulateOffline}
              onToggleOffline={() => setSimulateOffline((prev) => !prev)}
              telemetryLog={telemetryLog}
              isCloudSynced={isCloudSynced}
              syncRoomCode={syncRoomCode}
              onUpdateSyncRoom={handleUpdateSyncRoom}
              onLoadDemoDay={handleLoadDemoDay}
              onWarmupNano={handleWarmupNano}
              onGoogleSignIn={async () => {
                const u = await signInWithGoogleAccount();
                setUser(u);
                showToast(`Signed in as ${u.displayName}`);
              }}
              onSignOut={async () => {
                const u = await signOutAccount();
                setUser(u);
                showToast('Signed out to Guest session');
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md grid grid-cols-5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`py-2.5 flex flex-col items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer ${
                active
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-40 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-semibold shadow-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
