import catalogJson from '../../../shared/foods-catalog.json';
import { DiaryEntry, FoodCatalogItem, FridgeItem, ParsedFoodItem } from './types';

export const FOODS_CATALOG: FoodCatalogItem[] = catalogJson as FoodCatalogItem[];

export function scaleCatalogFood(
  item: FoodCatalogItem,
  grams: number = item.defaultGrams
): Omit<ParsedFoodItem, 'confidence' | 'mealType'> {
  const ratio = grams / 100;
  return {
    id: `${item.id}-${Date.now()}`,
    name: item.name,
    grams: Math.round(grams),
    calories: Math.round(item.kcalPer100g * ratio),
    protein: Math.round(item.proteinPer100g * ratio * 10) / 10,
    fat: Math.round(item.fatPer100g * ratio * 10) / 10,
    carbs: Math.round(item.carbsPer100g * ratio * 10) / 10
  };
}

export function searchLocalCatalog(query: string, limit = 8): FoodCatalogItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return FOODS_CATALOG.slice(0, limit);
  const tokens = normalized.split(/\s+/);
  return FOODS_CATALOG.filter((item) => {
    const haystack = `${item.name} ${item.category}`.toLowerCase();
    return tokens.every((t) => haystack.includes(t));
  }).slice(0, limit);
}

/**
 * Deterministic lightweight edge parser for local catalog foods when the browser
 * has neither Chrome Gemini Nano 4 enabled nor cloud connectivity.
 */
export function parseTextWithLocalCatalog(text: string): ParsedFoodItem[] {
  const segments = text
    .split(/[,;\n]+|\band\b|\bwith\b/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  const parsed: ParsedFoodItem[] = [];

  for (const segment of segments) {
    const gramMatch = segment.match(/(\d+(?:\.\d+)?)\s*(?:g|grams?|ml)\b/i);
    const countMatch = segment.match(/^(\d+(?:\.\d+)?)\s+/);
    const cleaned = segment
      .replace(/(\d+(?:\.\d+)?)\s*(?:g|grams?|ml)\b/gi, '')
      .replace(/[()[\]]/g, ' ')
      .replace(/^(\d+(?:\.\d+)?)\s+/, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

    if (!cleaned) continue;

    // Prioritize matching words against catalog item names
    const words = cleaned.split(/\s+/).filter((w) => w.length >= 3);
    let bestMatch: FoodCatalogItem | undefined;
    let bestScore = 0;

    for (const item of FOODS_CATALOG) {
      const itemLower = item.name.toLowerCase();
      let score = 0;
      if (itemLower.includes(cleaned)) score += 5;
      for (const word of words) {
        const stem =
          word.endsWith('es') && word.length > 4
            ? word.slice(0, -2)
            : word.endsWith('s') && word.length > 3
              ? word.slice(0, -1)
              : word;
        if (itemLower.includes(stem)) score += 2;
      }
      if (score > bestScore) {
        bestScore = score;
        bestMatch = item;
      }
    }

    if (bestMatch && bestScore >= 2) {
      const targetGrams = gramMatch
        ? parseFloat(gramMatch[1])
        : countMatch
          ? bestMatch.defaultGrams * Math.min(parseFloat(countMatch[1]), 6)
          : /\beggs?\b/.test(cleaned)
            ? 150
            : bestMatch.defaultGrams;

      const scaled = scaleCatalogFood(bestMatch, targetGrams);
      parsed.push({
        ...scaled,
        confidence: 'medium',
        mealType: 'lunch'
      });
    }
  }

  return parsed;
}

export function buildDemoDayDiary(): Array<Omit<DiaryEntry, 'id'>> {
  const now = Date.now();
  return [
    {
      name: '2 Boiled Eggs & Sourdough Avocado Toast',
      mealType: 'breakfast',
      grams: 235,
      calories: 426,
      protein: 19.6,
      fat: 22.4,
      carbs: 37.8,
      source: 'on-device-nano',
      latencyMs: 148,
      createdAt: now - 1000 * 60 * 240
    },
    {
      name: 'Oat Milk Latte (250ml)',
      mealType: 'breakfast',
      grams: 250,
      calories: 110,
      protein: 2.8,
      fat: 3.5,
      carbs: 16.3,
      source: 'on-device-nano',
      latencyMs: 92,
      createdAt: now - 1000 * 60 * 225
    },
    {
      name: 'Grilled Chicken Breast with Quinoa & Broccoli',
      mealType: 'lunch',
      grams: 430,
      calories: 482,
      protein: 56.4,
      fat: 8.9,
      carbs: 42.7,
      source: 'cloud-gemini-flash',
      latencyMs: 740,
      createdAt: now - 1000 * 60 * 90
    },
    {
      name: 'Nonfat Greek Yogurt with Blueberries',
      mealType: 'snack',
      grams: 250,
      calories: 146,
      protein: 17.9,
      fat: 0.9,
      carbs: 17.7,
      source: 'on-device-nano',
      latencyMs: 115,
      createdAt: now - 1000 * 60 * 30
    }
  ];
}

export function buildDemoFridgeItems(): Array<Omit<FridgeItem, 'id'>> {
  const now = Date.now();
  return [
    {
      name: 'Atlantic Salmon Fillet',
      category: 'Protein',
      grams: 300,
      estimatedDaysLeft: 2,
      source: 'cloud-gemini-flash',
      createdAt: now - 1000 * 60 * 180
    },
    {
      name: 'Fresh Spinach',
      category: 'Vegetables',
      grams: 150,
      estimatedDaysLeft: 3,
      source: 'cloud-gemini-flash',
      createdAt: now - 1000 * 60 * 179
    },
    {
      name: 'Nonfat Greek Yogurt',
      category: 'Dairy',
      grams: 340,
      estimatedDaysLeft: 5,
      source: 'local-catalog-edge',
      createdAt: now - 1000 * 60 * 178
    },
    {
      name: 'Whole Eggs',
      category: 'Protein',
      grams: 300,
      estimatedDaysLeft: 9,
      source: 'cloud-gemini-flash',
      createdAt: now - 1000 * 60 * 177
    },
    {
      name: 'Hass Avocado',
      category: 'Fruits',
      grams: 150,
      estimatedDaysLeft: 2,
      source: 'local-catalog-edge',
      createdAt: now - 1000 * 60 * 176
    },
    {
      name: 'Cooked Quinoa',
      category: 'Grains',
      grams: 240,
      estimatedDaysLeft: 3,
      source: 'local-catalog-edge',
      createdAt: now - 1000 * 60 * 175
    }
  ];
}
