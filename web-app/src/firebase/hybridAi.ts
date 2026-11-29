import { Schema } from 'firebase/ai';
import { parseTextWithLocalCatalog } from '../data/foodsCatalog';
import {
  CoachInsight,
  DiaryEntry,
  FridgeItem,
  HybridResult,
  InferenceModeSetting,
  MealType,
  ParsedFoodItem,
  RecipeSuggestion
} from '../data/types';
import { runHybridJsonPrompt } from './hybridRouter';
import { fileToBase64, toStringArray } from './nanoRuntime';

export { detectDeviceAiCapabilities, initializeOnDeviceNanoModel } from './nanoRuntime';

function inferCategoryFromName(name: string): string {
  const lower = name.toLowerCase();
  if (/chicken|salmon|tuna|beef|turkey|egg|tofu|shrimp|cod/.test(lower)) return 'Protein';
  if (/spinach|broccoli|tomato|cucumber|onion|pepper|carrot|lettuce/.test(lower)) return 'Vegetables';
  if (/yogurt|milk|cheese|kefir|cottage/.test(lower)) return 'Dairy';
  if (/rice|oat|quinoa|bread|pasta|potato/.test(lower)) return 'Grains';
  if (/banana|apple|berry|avocado|orange|mango/.test(lower)) return 'Fruits';
  return 'Produce';
}

function filenameToCatalogMatches(fileName: string): ParsedFoodItem[] {
  const baseName = fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b(img|photo|image|pic|dsc|screenshot|scan)\b/gi, ' ')
    .trim();
  if (!baseName) return [];
  return parseTextWithLocalCatalog(baseName);
}

/**
 * Feature 1: Zero-Latency Live Macro Bar (Streaming As-You-Type Meal Parser)
 */
export async function parseLiveMealText(
  mealText: string,
  defaultMealType: MealType,
  mode: InferenceModeSetting,
  simulateOffline: boolean
): Promise<HybridResult<ParsedFoodItem[]>> {
  const foodListSchema = Schema.object({
    properties: {
      items: Schema.array({
        items: Schema.object({
          properties: {
            name: Schema.string({ description: 'Clean English food name' }),
            grams: Schema.number({ description: 'Estimated portion weight in grams' }),
            calories: Schema.number({ description: 'Total calories (kcal) for this portion' }),
            protein: Schema.number({ description: 'Protein in grams' }),
            fat: Schema.number({ description: 'Fat in grams' }),
            carbs: Schema.number({ description: 'Carbohydrates in grams' }),
            confidence: Schema.enumString({ enum: ['high', 'medium', 'low'] })
          }
        })
      })
    }
  });

  const rawResult = await runHybridJsonPrompt<{
    items: Array<{
      name: string;
      grams: number;
      calories: number;
      protein: number;
      fat: number;
      carbs: number;
      confidence?: 'high' | 'medium' | 'low';
    }>;
  }>({
    prompt: `Parse meal "${mealText}" into food items with portion grams and macros. Return ONLY compact JSON (no markdown): {"items":[{"name":"string","grams":0,"calories":0,"protein":0,"fat":0,"carbs":0,"confidence":"high"}]}`,
    systemInstruction:
      'You are KcalEdge AI, a clinical nutrition parser. Extract every food or drink mentioned, estimate realistic gram weights if not specified, and return exact calories, protein, fat, and carbs.',
    mode,
    simulateOffline,
    firebaseSchema: foodListSchema,
    normalizeResponse: (raw) => {
      const obj =
        raw && typeof raw === 'object' && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : null;
      const candidateList = Array.isArray(raw)
        ? raw
        : Array.isArray(obj?.items)
          ? obj.items
          : obj && typeof obj.name === 'string'
            ? [obj]
            : [];
      const valid = candidateList.filter(
        (x): x is Record<string, unknown> =>
          Boolean(x && typeof x === 'object' && typeof (x as Record<string, unknown>).name === 'string')
      );
      if (valid.length === 0) throw new Error('No meal items in model output');
      return {
        items: valid.map((item) => {
          const protein = Math.max(0, Number(item.protein) || 0);
          const fat = Math.max(0, Number(item.fat) || 0);
          const carbs = Math.max(0, Number(item.carbs) || 0);
          const atwaterKcal = Math.round(protein * 4 + fat * 9 + carbs * 4);
          const rawKcal = Math.max(0, Math.round(Number(item.calories) || 0));
          const calories =
            rawKcal === 0 || (atwaterKcal > 0 && Math.abs(rawKcal - atwaterKcal) > rawKcal * 0.25)
              ? atwaterKcal
              : rawKcal;
          return {
            name: String(item.name),
            grams: Number(item.grams) || 100,
            calories,
            protein,
            fat,
            carbs,
            confidence:
              item.confidence === 'high' || item.confidence === 'medium' || item.confidence === 'low'
                ? item.confidence
                : 'high'
          };
        })
      };
    },
    fallbackGenerator: () => {
      const catalogMatches = parseTextWithLocalCatalog(mealText);
      if (catalogMatches.length > 0) {
        return { items: catalogMatches };
      }
      return {
        items: [
          {
            name: mealText.trim().slice(0, 48),
            grams: 200,
            calories: 290,
            protein: 18.0,
            fat: 11.0,
            carbs: 28.0,
            confidence: 'low'
          }
        ]
      };
    }
  });

  const normalized: ParsedFoodItem[] = (rawResult.data.items || []).map((item, idx) => ({
    id: `parsed-${Date.now()}-${idx}`,
    name: item.name || 'Food Item',
    grams: Math.max(1, Math.round(Number(item.grams) || 100)),
    calories: Math.max(0, Math.round(Number(item.calories) || 0)),
    protein: Math.max(0, Math.round((Number(item.protein) || 0) * 10) / 10),
    fat: Math.max(0, Math.round((Number(item.fat) || 0) * 10) / 10),
    carbs: Math.max(0, Math.round((Number(item.carbs) || 0) * 10) / 10),
    confidence: item.confidence || 'high',
    mealType: defaultMealType
  }));

  return {
    ...rawResult,
    data: normalized
  };
}

/**
 * Feature 2: Multimodal Cloud Fallback for Meal & Fridge Photos (no fake dish stubs).
 */
export async function analyzeFoodOrFridgePhoto(
  file: File,
  target: 'meal' | 'fridge',
  defaultMealType: MealType,
  simulateOffline: boolean
): Promise<HybridResult<{ mealItems?: ParsedFoodItem[]; fridgeItems?: Array<Omit<FridgeItem, 'id'>> }>> {
  const imagePayload = await fileToBase64(file);

  if (target === 'meal') {
    const mealVisionSchema = Schema.object({
      properties: {
        items: Schema.array({
          items: Schema.object({
            properties: {
              name: Schema.string(),
              grams: Schema.number(),
              calories: Schema.number(),
              protein: Schema.number(),
              fat: Schema.number(),
              carbs: Schema.number()
            }
          })
        })
      }
    });

    const res = await runHybridJsonPrompt<{
      items: Array<{
        name: string;
        grams: number;
        calories: number;
        protein: number;
        fat: number;
        carbs: number;
      }>;
    }>({
      prompt:
        'Analyze this food photo. Identify each visible dish or ingredient, estimate portion weight in grams, and calculate calories, protein, fat, and carbs. Return ONLY compact JSON: {"items":[{"name":"string","grams":0,"calories":0,"protein":0,"fat":0,"carbs":0}]}',
      systemInstruction:
        'You are a multimodal nutrition vision model. Return JSON with an "items" array of detected foods and their macros.',
      mode: 'PREFER_IN_CLOUD',
      simulateOffline,
      firebaseSchema: mealVisionSchema,
      inlineImage: imagePayload,
      normalizeResponse: (raw) => {
        const obj =
          raw && typeof raw === 'object' && !Array.isArray(raw)
            ? (raw as Record<string, unknown>)
            : null;
        const candidateList = Array.isArray(raw)
          ? raw
          : Array.isArray(obj?.items)
            ? obj.items
            : Array.isArray(obj?.foods)
              ? obj.foods
              : Array.isArray(obj?.dishes)
                ? obj.dishes
                : obj &&
                    (typeof obj.name === 'string' ||
                      typeof obj.dish === 'string' ||
                      typeof obj.food === 'string')
                  ? [obj]
                  : [];

        const items = candidateList
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .map((item) => {
            const name = String(item.name ?? item.dish ?? item.food ?? item.title ?? '').trim();
            const grams = Math.max(
              10,
              Math.round(Number(item.grams ?? item.weight ?? item.portionGrams) || 200)
            );
            const protein = Math.max(0, Math.round((Number(item.protein) || 0) * 10) / 10);
            const fat = Math.max(0, Math.round((Number(item.fat) || 0) * 10) / 10);
            const carbs = Math.max(0, Math.round((Number(item.carbs) || 0) * 10) / 10);
            const atwaterKcal = Math.round(protein * 4 + fat * 9 + carbs * 4);
            const rawKcal = Math.max(0, Math.round(Number(item.calories ?? item.kcal) || 0));
            const calories =
              rawKcal === 0 || (atwaterKcal > 0 && Math.abs(rawKcal - atwaterKcal) > rawKcal * 0.25)
                ? atwaterKcal
                : rawKcal;
            return { name, grams, calories, protein, fat, carbs };
          })
          .filter((item) => item.name.length > 0);

        if (items.length === 0) throw new Error('No meal items detected in photo');
        return { items };
      },
      fallbackGenerator: () => {
        const matched = filenameToCatalogMatches(file.name);
        return { items: matched };
      }
    });

    const mealItems: ParsedFoodItem[] = (res.data.items || []).map((item, idx) => ({
      id: `vision-meal-${Date.now()}-${idx}`,
      name: item.name,
      grams: Math.round(Number(item.grams) || 250),
      calories: Math.round(Number(item.calories) || 350),
      protein: Math.round((Number(item.protein) || 20) * 10) / 10,
      fat: Math.round((Number(item.fat) || 12) * 10) / 10,
      carbs: Math.round((Number(item.carbs) || 30) * 10) / 10,
      confidence: res.source === 'cloud-gemini-flash' ? 'high' : 'medium',
      mealType: defaultMealType
    }));

    return {
      ...res,
      detail:
        mealItems.length === 0
          ? `Photo analysis requires active Cloud Gemini Vision (${res.detail})`
          : res.detail,
      data: { mealItems }
    };
  }

  const fridgeVisionSchema = Schema.object({
    properties: {
      items: Schema.array({
        items: Schema.object({
          properties: {
            name: Schema.string(),
            category: Schema.string(),
            grams: Schema.number(),
            estimatedDaysLeft: Schema.number()
          }
        })
      })
    }
  });

  const res = await runHybridJsonPrompt<{
    items: Array<{
      name: string;
      category: string;
      grams: number;
      estimatedDaysLeft: number;
    }>;
  }>({
    prompt:
      'Analyze this fridge or grocery photo. List visible food ingredients with category (Protein, Vegetables, Dairy, Grains, Fruits), weight in grams, and estimatedDaysLeft. Return ONLY compact JSON: {"items":[{"name":"string","category":"Protein","grams":0,"estimatedDaysLeft":0}]}',
    systemInstruction:
      'You are a smart fridge vision parser. Return JSON with an "items" array containing name, category, grams, and estimatedDaysLeft.',
    mode: 'PREFER_IN_CLOUD',
    simulateOffline,
    firebaseSchema: fridgeVisionSchema,
    inlineImage: imagePayload,
    normalizeResponse: (raw) => {
      const obj =
        raw && typeof raw === 'object' && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : null;
      const candidateList = Array.isArray(raw)
        ? raw
        : Array.isArray(obj?.items)
          ? obj.items
          : Array.isArray(obj?.ingredients)
            ? obj.ingredients
            : Array.isArray(obj?.foods)
              ? obj.foods
              : obj && typeof obj.name === 'string'
                ? [obj]
                : [];

      const items = candidateList
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map((item) => ({
          name: String(item.name ?? item.ingredient ?? '').trim(),
          category: String(item.category ?? 'Produce').trim() || 'Produce',
          grams: Math.max(10, Math.round(Number(item.grams ?? item.weight) || 200)),
          estimatedDaysLeft: Math.max(
            1,
            Math.round(Number(item.estimatedDaysLeft ?? item.daysLeft) || 4)
          )
        }))
        .filter((item) => item.name.length > 0);

      if (items.length === 0) throw new Error('No fridge items detected in photo');
      return { items };
    },
    fallbackGenerator: () => {
      const matched = filenameToCatalogMatches(file.name);
      return {
        items: matched.map((m) => ({
          name: m.name,
          category: inferCategoryFromName(m.name),
          grams: m.grams,
          estimatedDaysLeft: 4
        }))
      };
    }
  });

  const now = Date.now();
  const fridgeItems = (res.data.items || []).map((item) => ({
    name: item.name,
    category: item.category || 'Produce',
    grams: Math.round(Number(item.grams) || 200),
    estimatedDaysLeft: Math.round(Number(item.estimatedDaysLeft) || 4),
    source: res.source,
    createdAt: now
  }));

  return {
    ...res,
    detail:
      fridgeItems.length === 0
        ? `Fridge scan requires active Cloud Gemini Vision (${res.detail})`
        : res.detail,
    data: { fridgeItems }
  };
}

/**
 * Feature 3: Smart Fridge-to-Meal Hybrid Recipe Generator (On-Device Gemini Nano 4)
 */
export async function generateFridgeRecipes(params: {
  fridgeItems: FridgeItem[];
  remainingCalories: number;
  remainingProtein: number;
  swapInstruction?: string;
  mode: InferenceModeSetting;
  simulateOffline: boolean;
}): Promise<HybridResult<RecipeSuggestion[]>> {
  const { fridgeItems, remainingCalories, remainingProtein, swapInstruction, mode, simulateOffline } =
    params;

  const targetKcal = Math.max(250, Math.min(remainingCalories, 950));
  const targetProtein = Math.max(20, Math.min(remainingProtein, 75));

  const customInput = swapInstruction?.trim() || '';
  const isGenericFilter = [
    'use expiring items first',
    'under 15 minutes',
    'maximum protein focus'
  ].includes(customInput.toLowerCase());

  const selectedFridgeList = fridgeItems.map((i) => `${i.name} (${i.grams}g)`).join(', ');

  const ingredientContext =
    customInput && !isGenericFilter
      ? selectedFridgeList
        ? `Primary required ingredients from user: "${customInput}". Available extra fridge items (use ONLY if compatible): ${selectedFridgeList}.`
        : `Required ingredients: ${customInput}.`
      : selectedFridgeList
        ? `Available fridge items: ${selectedFridgeList}.${customInput ? ` Rule: "${customInput}".` : ''}`
        : `Available items: ${customInput || 'Eggs, Chicken Breast, Potatoes, Spinach, Greek Yogurt'}.`;

  const prompt = [
    ingredientContext,
    `Target budget: ~${targetKcal} kcal, ${targetProtein}g+ protein.`,
    'Create 1 high-protein recipe strictly using the required/primary ingredients above (do not invent unrelated main dishes). Include portion grams in ingredientsUsed (e.g. "Chicken breast 200g", "Potatoes 220g") and calculate realistic prepMinutes, protein, fat, carbs, and calories (4*P + 9*F + 4*C) for those exact ingredients. Keep steps under 10 words. Return ONLY compact JSON (no markdown):',
    '{"recipes":[{"title":"string","prepMinutes":0,"calories":0,"protein":0,"fat":0,"carbs":0,"ingredientsUsed":["item 1 (150g)","item 2 (150g)"],"steps":["step 1","step 2"],"note":"short tip"}]}'
  ].join(' ');

  const recipeSchema = Schema.object({
    properties: {
      recipes: Schema.array({
        items: Schema.object({
          properties: {
            title: Schema.string(),
            prepMinutes: Schema.number(),
            calories: Schema.number(),
            protein: Schema.number(),
            fat: Schema.number(),
            carbs: Schema.number(),
            ingredientsUsed: Schema.array({ items: Schema.string() }),
            missingOptional: Schema.array({ items: Schema.string() }),
            steps: Schema.array({ items: Schema.string() }),
            note: Schema.string()
          }
        })
      })
    }
  });

  const res = await runHybridJsonPrompt<{
    recipes: Array<Omit<RecipeSuggestion, 'id'>>;
  }>({
    prompt,
    systemInstruction:
      'You are KcalEdge On-Device Chef. Create macro-calibrated recipes strictly matching the user fridge inventory and remaining calorie/protein targets.',
    mode,
    simulateOffline,
    firebaseSchema: recipeSchema,
    normalizeResponse: (raw) => {
      const obj =
        raw && typeof raw === 'object' && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : null;
      const candidateList = Array.isArray(raw)
        ? raw
        : Array.isArray(obj?.recipes)
          ? obj.recipes
          : obj?.recipe && typeof obj.recipe === 'object'
            ? [obj.recipe]
            : obj && typeof obj.title === 'string'
              ? [obj]
              : [];
      const recipes = candidateList
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map((r) => {
          const title = String(r.title ?? '').trim();
          const rawIngredients = toStringArray(r.ingredientsUsed);
          const steps = toStringArray(r.steps);
          const missingOptional = toStringArray(r.missingOptional);

          const matchInput = rawIngredients.length > 0 ? rawIngredients.join(', ') : title;
          const catalogMatches =
            parseTextWithLocalCatalog(matchInput).length > 0
              ? parseTextWithLocalCatalog(matchInput)
              : parseTextWithLocalCatalog(title);

          const ingredientsUsed = rawIngredients.map((entry) => {
            if (/\d+\s*(?:g|grams?|ml|oz|kg|cup|tbsp|tsp)\b/i.test(entry)) return entry;
            const lower = entry.toLowerCase();
            const stem =
              lower.endsWith('es') && lower.length > 4
                ? lower.slice(0, -2)
                : lower.endsWith('s') && lower.length > 3
                  ? lower.slice(0, -1)
                  : lower;
            const matched = catalogMatches.find((m) => m.name.toLowerCase().includes(stem));
            return matched ? `${entry} (${matched.grams}g)` : entry;
          });

          const rawCalories = Math.max(0, Math.round(Number(r.calories) || 0));
          const rawProtein = Math.max(0, Math.round(Number(r.protein) || 0));
          const rawFat = Math.max(0, Math.round(Number(r.fat) || 0));
          const rawCarbs = Math.max(0, Math.round(Number(r.carbs) || 0));
          const rawAtwater = Math.round(rawProtein * 4 + rawFat * 9 + rawCarbs * 4);

          const catProtein = Math.round(catalogMatches.reduce((s, m) => s + m.protein, 0));
          const catCarbs = Math.round(catalogMatches.reduce((s, m) => s + m.carbs, 0));
          const cookingText = `${steps.join(' ')} ${ingredientsUsed.join(' ')}`;
          const hasAddedCookingFat = /\b(oil|saut[eé]|roast|fry|fried|bake|baked|skillet)\b/i.test(
            cookingText
          );
          const catFat =
            Math.round(catalogMatches.reduce((s, m) => s + m.fat, 0)) +
            (hasAddedCookingFat ? 6 : 0);

          const isMissing = rawProtein <= 0 || rawCalories <= 50;
          const isAtwaterBroken = rawCalories > 0 && Math.abs(rawCalories - rawAtwater) > 90;
          const isOffFromCatalog =
            catalogMatches.length > 0 &&
            catProtein > 0 &&
            Math.abs(rawProtein - catProtein) > Math.max(12, catProtein * 0.65);

          const useCatalogMacros =
            catalogMatches.length > 0 && (isMissing || isAtwaterBroken || isOffFromCatalog);

          const protein = useCatalogMacros ? catProtein : Math.max(1, rawProtein);
          const fat = useCatalogMacros ? catFat : rawFat;
          const carbs = useCatalogMacros ? catCarbs : rawCarbs;
          const calories = Math.max(50, Math.round(protein * 4 + fat * 9 + carbs * 4));

          let prepMinutes = Math.max(0, Math.round(Number(r.prepMinutes) || 0));
          if (
            (prepMinutes <= 1 || prepMinutes === 12) &&
            /\b(roast|bake|oven)\b/i.test(steps.join(' '))
          ) {
            prepMinutes = 35;
          } else if (prepMinutes <= 1) {
            prepMinutes = 12;
          }

          return {
            title,
            prepMinutes,
            calories,
            protein,
            fat,
            carbs,
            ingredientsUsed,
            missingOptional,
            steps,
            note:
              typeof r.note === 'string' && r.note.trim()
                ? r.note.trim()
                : 'Calibrated with local catalog Atwater math.'
          };
        })
        .filter((r) => r.title.length > 0);
      if (recipes.length === 0) throw new Error('No recipes in model output');
      return { recipes };
    },
    fallbackGenerator: () => {
      const topProtein =
        fridgeItems.find((i) => i.category.toLowerCase().includes('protein'))?.name ||
        'Chicken Breast';
      const topVeg =
        fridgeItems.find((i) => i.category.toLowerCase().includes('veg'))?.name || 'Fresh Spinach';
      const topBase =
        fridgeItems.find(
          (i) =>
            i.category.toLowerCase().includes('grain') || i.category.toLowerCase().includes('dairy')
        )?.name || 'Cooked Quinoa';

      const swapSuffix = swapInstruction?.trim() ? ` (${swapInstruction.trim()})` : '';

      return {
        recipes: [
          {
            title: `Pan-Seared ${topProtein} & ${topVeg} Bowl${swapSuffix}`,
            prepMinutes: 14,
            calories: Math.round(targetKcal * 0.88),
            protein: Math.round(targetProtein * 0.95),
            fat: 18,
            carbs: 32,
            ingredientsUsed: [`${topProtein} (160g)`, `${topVeg} (90g)`, `${topBase} (140g)`],
            missingOptional: ['Lemon juice', 'Cracked black pepper'],
            steps: [
              `Season ${topProtein} and sear over medium-high heat for 4 minutes per side.`,
              `Wilt ${topVeg} in the warm pan for 90 seconds with a pinch of salt.`,
              `Serve over ${topBase} calibrated to your ${targetKcal} kcal remaining budget.`
            ],
            note: `Fits within your remaining ${remainingCalories} kcal daily allowance.`
          }
        ]
      };
    }
  });

  return {
    ...res,
    data: (res.data.recipes || []).map((r, idx) => ({
      ...r,
      id: `recipe-${Date.now()}-${idx}`
    }))
  };
}

/**
 * Feature 4: 100% On-Device Privacy Health Coach (Default ONLY_ON_DEVICE)
 */
export async function generatePrivacyCoachInsight(params: {
  diaryEntries: DiaryEntry[];
  goalKcal: number;
  goalProtein: number;
  userQuestion?: string;
  allowCloudFallbackIfNoNano: boolean;
  simulateOffline: boolean;
}): Promise<HybridResult<CoachInsight>> {
  const {
    diaryEntries,
    goalKcal,
    goalProtein,
    userQuestion,
    allowCloudFallbackIfNoNano,
    simulateOffline
  } = params;

  const totalKcal = diaryEntries.reduce((acc, e) => acc + e.calories, 0);
  const totalProtein = Math.round(diaryEntries.reduce((acc, e) => acc + e.protein, 0));
  const totalCarbs = Math.round(diaryEntries.reduce((acc, e) => acc + e.carbs, 0));
  const totalFat = Math.round(diaryEntries.reduce((acc, e) => acc + e.fat, 0));

  const mode: InferenceModeSetting = allowCloudFallbackIfNoNano
    ? 'PREFER_ON_DEVICE'
    : 'ONLY_ON_DEVICE';

  const mealSummary =
    diaryEntries
      .slice(0, 8)
      .map((e) => `${e.name} (${e.calories} kcal, ${Math.round(e.protein)}g P)`)
      .join(', ') || 'No meals logged yet';

  const prompt = [
    `Daily nutrition log: ${mealSummary}.`,
    `Totals: ${totalKcal}/${goalKcal} kcal, protein ${totalProtein}/${goalProtein}g, carbs ${totalCarbs}g, fat ${totalFat}g.`,
    userQuestion?.trim()
      ? `User question: "${userQuestion.trim()}".`
      : 'Provide a concise metabolic assessment and one next-meal recommendation.',
    'Keep each value under 20 words. Return ONLY compact JSON (no markdown): {"headline":"string","summary":"string","actionTip":"string"}'
  ].join(' ');

  const coachSchema = Schema.object({
    properties: {
      headline: Schema.string(),
      summary: Schema.string(),
      actionTip: Schema.string()
    }
  });

  const res = await runHybridJsonPrompt<{
    headline: string;
    summary: string;
    actionTip: string;
  }>({
    prompt,
    systemInstruction:
      'You are KcalEdge Privacy Health Coach running on the user device. Analyze nutrition balance concisely, empathetically, and scientifically.',
    mode,
    simulateOffline,
    firebaseSchema: coachSchema,
    normalizeResponse: (raw) => {
      const obj =
        raw && typeof raw === 'object' && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : null;
      const sourceObj =
        obj?.insight && typeof obj.insight === 'object'
          ? (obj.insight as Record<string, unknown>)
          : obj;
      const headline = typeof sourceObj?.headline === 'string' ? sourceObj.headline.trim() : '';
      const summary = typeof sourceObj?.summary === 'string' ? sourceObj.summary.trim() : '';
      const actionTip = typeof sourceObj?.actionTip === 'string' ? sourceObj.actionTip.trim() : '';
      if (!headline && !summary) throw new Error('Empty privacy coach insight');
      return {
        headline: headline || 'Daily Metabolic Check-In',
        summary: summary || `${totalKcal} kcal logged with ${totalProtein}g protein.`,
        actionTip: actionTip || 'Prioritize lean protein and fiber in your next meal.'
      };
    },
    fallbackGenerator: () => {
      const kcalDelta = goalKcal - totalKcal;
      const proteinDelta = Math.max(0, goalProtein - totalProtein);

      if (diaryEntries.length === 0) {
        return {
          headline: 'Ready for Private Edge Analysis',
          summary:
            'No meals logged today yet. Load the Demo Day preset or type a meal in the Live Macro Bar to run private on-device metabolic analysis.',
          actionTip: `Target ~${Math.round(goalProtein / 3)}g protein in your first meal to stabilize satiety.`
        };
      }

      return {
        headline:
          proteinDelta <= 25
            ? 'Strong Protein Pace & Balanced Energy'
            : `Prioritize +${proteinDelta}g Protein in Your Next Meal`,
        summary: `You have logged ${totalKcal} kcal (${kcalDelta >= 0 ? `${kcalDelta} kcal remaining` : `${Math.abs(kcalDelta)} kcal over target`}) with ${totalProtein}g protein, ${totalCarbs}g carbs, and ${totalFat}g fat.${
          userQuestion
            ? ` Regarding "${userQuestion.trim()}": focus on whole-food protein density while keeping evening refined carbs moderate.`
            : ''
        }`,
        actionTip:
          proteinDelta > 0
            ? `Use Recipes & AI Chef to generate a ${Math.max(300, Math.min(kcalDelta, 650))} kcal dinner with ~${Math.min(45, proteinDelta)}g protein.`
            : 'Protein goal achieved! Focus on hydration and fiber-rich vegetables for your final meal.'
      };
    }
  });

  const isStrictlyLocal = res.source !== 'cloud-gemini-flash';

  return {
    ...res,
    data: {
      headline: res.data.headline,
      summary: res.data.summary,
      actionTip: res.data.actionTip,
      privacyVerified: isStrictlyLocal,
      source: res.source,
      latencyMs: res.latencyMs,
      generatedAt: Date.now()
    }
  };
}
