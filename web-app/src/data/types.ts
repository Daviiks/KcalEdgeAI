export type InferenceModeSetting =
  | 'PREFER_ON_DEVICE'
  | 'ONLY_ON_DEVICE'
  | 'PREFER_IN_CLOUD';

export type ExecutionSource =
  | 'on-device-nano'
  | 'cloud-gemini-flash'
  | 'local-catalog-edge';

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface FoodCatalogItem {
  id: string;
  name: string;
  category: string;
  defaultGrams: number;
  kcalPer100g: number;
  proteinPer100g: number;
  fatPer100g: number;
  carbsPer100g: number;
}

export interface ParsedFoodItem {
  id: string;
  name: string;
  grams: number;
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
  confidence: 'high' | 'medium' | 'low';
  mealType: MealType;
}

export interface DiaryEntry {
  id: string;
  name: string;
  mealType: MealType;
  grams: number;
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
  source: ExecutionSource;
  latencyMs: number;
  createdAt: number;
}

export interface FridgeItem {
  id: string;
  name: string;
  category: string;
  grams: number;
  estimatedDaysLeft?: number;
  source: ExecutionSource;
  createdAt: number;
}

export interface RecipeSuggestion {
  id: string;
  title: string;
  prepMinutes: number;
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
  ingredientsUsed: string[];
  missingOptional: string[];
  steps: string[];
  note: string;
  isSaved?: boolean;
}

export interface CoachInsight {
  headline: string;
  summary: string;
  actionTip: string;
  privacyVerified: boolean;
  source: ExecutionSource;
  latencyMs: number;
  generatedAt: number;
}

export interface TelemetryEvent {
  id: string;
  task: 'live_macro_parse' | 'image_vision' | 'recipe_gen' | 'privacy_coach';
  modeRequested: InferenceModeSetting;
  sourceUsed: ExecutionSource;
  latencyMs: number;
  tokensSavedEstimate: number;
  detail: string;
  timestamp: number;
}

export interface DeviceAiCapabilities {
  chromePromptApiSupported: boolean;
  chromeNanoStatus: 'available' | 'downloadable' | 'downloading' | 'unavailable';
  firebaseConfigured: boolean;
  appCheckConfigured: boolean;
  remoteConfigLoaded: boolean;
  networkOnline: boolean;
  userAgentSummary: string;
}

export interface HybridResult<T> {
  data: T;
  source: ExecutionSource;
  latencyMs: number;
  tokensSavedEstimate: number;
  detail: string;
}
