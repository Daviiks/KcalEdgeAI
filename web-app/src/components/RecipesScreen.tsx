import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Check,
  ChefHat,
  Clock,
  Loader2,
  Sparkles,
  Utensils,
  X
} from 'lucide-react';
import {
  ExecutionSource,
  FridgeItem,
  InferenceModeSetting,
  MealType,
  RecipeSuggestion
} from '../data/types';
import { generateFridgeRecipes } from '../firebase/hybridAi';
import { SourceBadge } from './SourceBadge';

interface RecipesScreenProps {
  fridgeItems: FridgeItem[];
  remainingCalories: number;
  remainingProtein: number;
  inferenceMode: InferenceModeSetting;
  simulateOffline: boolean;
  recipes: RecipeSuggestion[];
  recipeSource: ExecutionSource | null;
  recipeLatency: number | null;
  onSetRecipesState: (
    recipes: RecipeSuggestion[],
    source: ExecutionSource | null,
    latency: number | null
  ) => void;
  onToggleSaveRecipe: (id: string) => void;
  onDeleteRecipe: (id: string) => void;
  onClearUnsavedRecipes: () => void;
  onLogRecipeToDiary: (recipe: RecipeSuggestion, mealType: MealType) => Promise<void>;
  onRecordTelemetry: (params: {
    task: 'recipe_gen';
    sourceUsed: ExecutionSource;
    latencyMs: number;
    tokensSavedEstimate: number;
    detail: string;
  }) => void;
}

const CURATED_RECIPES: RecipeSuggestion[] = [
  {
    id: 'curated-salmon-quinoa',
    title: 'Seared Salmon, Spinach & Quinoa Power Bowl',
    prepMinutes: 15,
    calories: 520,
    protein: 39,
    fat: 22,
    carbs: 38,
    ingredientsUsed: ['Atlantic Salmon Fillet (150g)', 'Cooked Quinoa (150g)', 'Fresh Spinach (70g)', 'Hass Avocado (50g)'],
    missingOptional: ['Lemon juice', 'Sea salt'],
    steps: [
      'Sear seasoned salmon fillet in a non-stick skillet for 3-4 minutes per side.',
      'Wilt fresh spinach in the warm pan for 60 seconds.',
      'Serve salmon and spinach over cooked quinoa topped with sliced avocado.'
    ],
    note: 'Balanced omega-3 and complete protein dinner.'
  },
  {
    id: 'curated-greek-egg-toast',
    title: 'High-Protein Avocado Egg Sourdough Toast',
    prepMinutes: 10,
    calories: 430,
    protein: 24,
    fat: 20,
    carbs: 36,
    ingredientsUsed: ['Whole Eggs (2)', 'Sourdough Bread (60g)', 'Hass Avocado (60g)', 'Low-Fat Cottage Cheese (60g)'],
    missingOptional: ['Chili flakes', 'Black pepper'],
    steps: [
      'Toast sourdough bread until crisp.',
      'Mash avocado over toast, layer cottage cheese, and top with soft-boiled or poached eggs.',
      'Finish with cracked pepper.'
    ],
    note: 'Quick 10-minute breakfast with steady energy.'
  },
  {
    id: 'curated-chicken-broccoli-rice',
    title: 'Garlic Herb Chicken Breast with Rice & Broccoli',
    prepMinutes: 18,
    calories: 475,
    protein: 52,
    fat: 8,
    carbs: 46,
    ingredientsUsed: ['Chicken Breast (160g)', 'Cooked Brown Rice (150g)', 'Steamed Broccoli (140g)'],
    missingOptional: ['Garlic powder', 'Olive oil spray'],
    steps: [
      'Slice chicken breast thin, season with herbs, and pan-sear 4 minutes per side.',
      'Steam broccoli florets until bright green and tender-crisp.',
      'Plate alongside warm brown rice.'
    ],
    note: 'Lean high-protein meal prep staple.'
  },
  {
    id: 'curated-yogurt-berry-parfait',
    title: 'Greek Yogurt Blueberry & Almond Crunch Bowl',
    prepMinutes: 4,
    calories: 295,
    protein: 24,
    fat: 10,
    carbs: 26,
    ingredientsUsed: ['Nonfat Greek Yogurt (200g)', 'Fresh Blueberries (80g)', 'Raw Almonds (18g)', 'Chia Seeds (10g)'],
    missingOptional: ['Cinnamon'],
    steps: [
      'Spoon chilled Greek yogurt into a bowl.',
      'Top with blueberries, chopped almonds, and chia seeds.'
    ],
    note: 'Zero-cook high-protein snack or light breakfast.'
  },
  {
    id: 'curated-tuna-chickpea-salad',
    title: 'Mediterranean Tuna & Chickpea Crisp Salad',
    prepMinutes: 8,
    calories: 390,
    protein: 38,
    fat: 9,
    carbs: 37,
    ingredientsUsed: ['Canned Tuna in Water (120g)', 'Cooked Chickpeas (120g)', 'Fresh Cucumber (100g)', 'Fresh Tomato (100g)'],
    missingOptional: ['Lemon juice', 'Parsley'],
    steps: [
      'Dice cucumber and tomato and toss with drained chickpeas and tuna.',
      'Dress lightly with lemon juice and black pepper.'
    ],
    note: 'High fiber and lean protein lunch with zero stove time.'
  },
  {
    id: 'curated-tofu-edamame-stirfry',
    title: 'Crispy Tofu & Edamame Rice Skillet',
    prepMinutes: 16,
    calories: 455,
    protein: 31,
    fat: 15,
    carbs: 48,
    ingredientsUsed: ['Firm Tofu (160g)', 'Steamed Edamame (90g)', 'Cooked White Rice (140g)', 'Red Bell Pepper (90g)'],
    missingOptional: ['Soy sauce', 'Ginger'],
    steps: [
      'Cube firm tofu and sear in a hot skillet until golden on edges.',
      'Add sliced bell pepper and edamame and toss for 3 minutes.',
      'Serve over cooked white rice.'
    ],
    note: 'Plant-powered complete amino acid bowl.'
  }
];

const SWAP_CHIPS = [
  'Use expiring items first',
  'Under 15 minutes',
  'Maximum protein focus',
  'Swap yogurt for avocado'
];

export const RecipesScreen: React.FC<RecipesScreenProps> = ({
  fridgeItems,
  remainingCalories,
  remainingProtein,
  inferenceMode,
  simulateOffline,
  recipes,
  recipeSource,
  recipeLatency,
  onSetRecipesState,
  onToggleSaveRecipe,
  onDeleteRecipe,
  onClearUnsavedRecipes,
  onLogRecipeToDiary,
  onRecordTelemetry
}) => {
  const [subTab, setSubTab] = useState<'chef' | 'saved' | 'curated'>('chef');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [swapInstruction, setSwapInstruction] = useState('');
  const [targetMeal, setTargetMeal] = useState<MealType>('dinner');
  const [generating, setGenerating] = useState(false);
  const [loggedId, setLoggedId] = useState<string | null>(null);

  // Sort fridge items so soon-to-expire ingredients appear first
  const sortedFridge = useMemo(() => {
    return [...fridgeItems].sort(
      (a, b) => (a.estimatedDaysLeft ?? 99) - (b.estimatedDaysLeft ?? 99)
    );
  }, [fridgeItems]);

  const hasAutoSelectedRef = useRef(false);

  // Keep selectedIds synced with existing fridge items without undoing "Deselect all"
  useEffect(() => {
    if (sortedFridge.length === 0) {
      hasAutoSelectedRef.current = false;
      setSelectedIds([]);
      return;
    }
    setSelectedIds((prev) => {
      if (!hasAutoSelectedRef.current) {
        hasAutoSelectedRef.current = true;
        return sortedFridge.map((f) => f.id);
      }
      const validSet = new Set(sortedFridge.map((f) => f.id));
      return prev.filter((id) => validSet.has(id));
    });
  }, [sortedFridge]);

  const savedRecipes = useMemo(() => recipes.filter((r) => r.isSaved), [recipes]);

  const toggleIngredient = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleGenerate = async () => {
    setGenerating(true);
    const chosenFridge = sortedFridge.filter((f) => selectedIds.includes(f.id));

    const res = await generateFridgeRecipes({
      fridgeItems: chosenFridge,
      remainingCalories,
      remainingProtein,
      swapInstruction,
      mode: inferenceMode,
      simulateOffline
    });

    const pinned = recipes.filter((r) => r.isSaved);
    onSetRecipesState([...res.data, ...pinned].slice(0, 8), res.source, res.latencyMs);
    setGenerating(false);
    setSubTab('chef');

    onRecordTelemetry({
      task: 'recipe_gen',
      sourceUsed: res.source,
      latencyMs: res.latencyMs,
      tokensSavedEstimate: res.tokensSavedEstimate,
      detail: res.detail
    });
  };

  const handleLog = async (recipe: RecipeSuggestion) => {
    await onLogRecipeToDiary(recipe, targetMeal);
    setLoggedId(recipe.id);
    window.setTimeout(() => setLoggedId(null), 1800);
  };

  const displayedRecipes =
    subTab === 'chef' ? recipes : subTab === 'saved' ? savedRecipes : CURATED_RECIPES;

  return (
    <div className="space-y-6">
      {/* Top Sub-Navigation + Remaining Macro Budget */}
      <section className="edge-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setSubTab('chef')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                subTab === 'chef'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ChefHat className="w-3.5 h-3.5" />
              AI Chef ({recipes.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('saved')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                subTab === 'saved'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              Saved ({savedRecipes.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('curated')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                subTab === 'curated'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Classics ({CURATED_RECIPES.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="px-3 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-xs font-semibold text-emerald-600 dark:text-emerald-300 font-mono">
              Remaining Budget: {remainingCalories} kcal • {Math.max(0, remainingProtein)}g P
            </span>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Log as:</span>
              <select
                value={targetMeal}
                onChange={(e) => setTargetMeal(e.target.value as MealType)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold"
              >
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="snack">Snack</option>
              </select>
            </div>
          </div>
        </div>

        {/* AI Chef Controls */}
        {subTab === 'chef' && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
            {sortedFridge.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Ingredients from Smart Fridge ({selectedIds.length}/{sortedFridge.length} selected)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds(
                        selectedIds.length === sortedFridge.length
                          ? []
                          : sortedFridge.map((f) => f.id)
                      )
                    }
                    className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    {selectedIds.length === sortedFridge.length ? 'Deselect all' : 'Select all'}
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {sortedFridge.map((item) => {
                    const isPicked = selectedIds.includes(item.id);
                    const isExpiring =
                      item.estimatedDaysLeft !== undefined && item.estimatedDaysLeft <= 2;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => toggleIngredient(item.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                          isPicked
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800 opacity-70'
                        }`}
                      >
                        {isExpiring && <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />}
                        <span>{item.name}</span>
                        <span className="text-[10px] opacity-75 font-mono">{item.grams}g</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={swapInstruction}
                onChange={(e) => setSwapInstruction(e.target.value)}
                placeholder='Type custom ingredients or rules (e.g. "chicken, potato", "egg, onion, tomato", "Under 15 minutes")...'
                className="flex-1 px-4 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={handleGenerate}
                disabled={generating}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors cursor-pointer disabled:opacity-50 shrink-0"
              >
                {generating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>{generating ? 'Cooking Ideas...' : 'Generate Recipes with AI Chef'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-400">Filters:</span>
                {SWAP_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setSwapInstruction(chip)}
                    className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 hover:bg-emerald-500/12 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/70 cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {recipeSource && <SourceBadge source={recipeSource} latencyMs={recipeLatency} />}
                {recipes.some((r) => !r.isSaved) && (
                  <button
                    type="button"
                    onClick={onClearUnsavedRecipes}
                    className="text-[11px] text-slate-500 hover:text-rose-500 underline cursor-pointer"
                  >
                    Clear unsaved
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Recipes Grid */}
      {displayedRecipes.length === 0 ? (
        <section className="edge-card p-10 text-center space-y-2">
          <ChefHat className="w-8 h-8 text-emerald-500/70 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {subTab === 'saved'
              ? 'No saved recipes yet'
              : 'Generate personalized recipes from your Smart Fridge'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {subTab === 'saved'
              ? 'Click the Save button on any AI Chef recipe to keep it in your personal cookbook.'
              : 'Select ingredients above or click Generate Recipes with AI Chef to create meals calibrated to your remaining calories and protein.'}
          </p>
        </section>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {displayedRecipes.map((recipe) => {
            const isLogged = loggedId === recipe.id;
            const isCurated = subTab === 'curated';
            return (
              <article
                key={recipe.id}
                className="edge-card p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                        {recipe.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs">
                        <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                          <Clock className="w-3.5 h-3.5" /> {recipe.prepMinutes} min
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-semibold">
                          {recipe.calories} kcal
                        </span>
                        <span className="text-slate-600 dark:text-slate-300 font-medium">
                          P {recipe.protein}g • F {recipe.fat}g • C {recipe.carbs}g
                        </span>
                      </div>
                    </div>

                    {!isCurated && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleSaveRecipe(recipe.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                            recipe.isSaved
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
                              : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500/40'
                          }`}
                        >
                          <Bookmark className="w-3.5 h-3.5" />
                          <span>{recipe.isSaved ? 'Saved' : 'Save'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRecipe(recipe.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          aria-label={`Delete ${recipe.title}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    <strong>Ingredients:</strong> {recipe.ingredientsUsed.join(', ')}
                  </p>

                  <ol className="list-decimal list-inside space-y-1 text-xs text-slate-500 dark:text-slate-400">
                    {recipe.steps.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ol>
                </div>

                <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-[11px] text-slate-400 truncate">{recipe.note}</span>
                  <button
                    type="button"
                    onClick={() => handleLog(recipe)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                      isLogged
                        ? 'bg-emerald-500 text-white'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    }`}
                  >
                    {isLogged ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Logged
                      </>
                    ) : (
                      <>
                        <Utensils className="w-3.5 h-3.5" /> Log to Diary
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
};
