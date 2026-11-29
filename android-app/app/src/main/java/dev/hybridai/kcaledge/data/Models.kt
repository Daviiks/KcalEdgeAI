package dev.hybridai.kcaledge.data

enum class InferenceModeSetting(val wireValue: String, val label: String) {
    PREFER_ON_DEVICE("PREFER_ON_DEVICE", "Hybrid"),
    ONLY_ON_DEVICE("ONLY_ON_DEVICE", "Edge Only"),
    PREFER_IN_CLOUD("PREFER_IN_CLOUD", "Cloud First")
}

enum class ThemeModeSetting(val wireValue: String, val label: String) {
    SYSTEM("SYSTEM", "Auto"),
    LIGHT("LIGHT", "Light"),
    DARK("DARK", "Dark")
}

enum class ExecutionSource(val wireValue: String, val displayLabel: String, val shortLabel: String) {
    ON_DEVICE_NANO("on-device-nano", "On-Device • Gemini Nano 4", "Nano 4 Edge"),
    CLOUD_GEMINI_FLASH("cloud-gemini-flash", "Cloud Fallback • Gemini 3.5 Flash-Lite", "Cloud Gemini"),
    LOCAL_CATALOG_EDGE("local-catalog-edge", "Local Edge Catalog", "Edge Catalog");

    companion object {
        fun fromWire(raw: String?): ExecutionSource {
            return entries.firstOrNull { it.wireValue == raw } ?: LOCAL_CATALOG_EDGE
        }
    }
}

enum class MealType(val wireValue: String, val label: String) {
    BREAKFAST("breakfast", "Breakfast"),
    LUNCH("lunch", "Lunch"),
    DINNER("dinner", "Dinner"),
    SNACK("snack", "Snack");

    companion object {
        fun fromWire(raw: String?): MealType {
            return entries.firstOrNull { it.wireValue.equals(raw, ignoreCase = true) } ?: LUNCH
        }
    }
}

data class FoodCatalogItem(
    val id: String,
    val name: String,
    val category: String,
    val defaultGrams: Int,
    val kcalPer100g: Int,
    val proteinPer100g: Double,
    val fatPer100g: Double,
    val carbsPer100g: Double
)

data class ParsedFoodItem(
    val id: String,
    val name: String,
    val grams: Int,
    val calories: Int,
    val protein: Double,
    val fat: Double,
    val carbs: Double,
    val confidence: String,
    val mealType: MealType
)

data class DiaryEntry(
    val id: String,
    val name: String,
    val mealType: MealType,
    val grams: Int,
    val calories: Int,
    val protein: Double,
    val fat: Double,
    val carbs: Double,
    val source: ExecutionSource,
    val latencyMs: Long,
    val createdAt: Long
)

data class FridgeItem(
    val id: String,
    val name: String,
    val category: String,
    val grams: Int,
    val estimatedDaysLeft: Int,
    val source: ExecutionSource,
    val createdAt: Long
)

data class RecipeSuggestion(
    val id: String,
    val title: String,
    val prepMinutes: Int,
    val calories: Int,
    val protein: Int,
    val fat: Int,
    val carbs: Int,
    val ingredientsUsed: List<String>,
    val steps: List<String>,
    val note: String
)

data class CoachInsight(
    val headline: String,
    val summary: String,
    val actionTip: String,
    val privacyVerified: Boolean,
    val source: ExecutionSource,
    val latencyMs: Long,
    val generatedAt: Long
)

data class TelemetryEvent(
    val id: String,
    val task: String,
    val modeRequested: InferenceModeSetting,
    val sourceUsed: ExecutionSource,
    val latencyMs: Long,
    val tokensSavedEstimate: Int,
    val detail: String,
    val timestamp: Long
)

data class DeviceAiStatus(
    val deviceName: String,
    val androidApiLevel: Int,
    val firebaseConfigured: Boolean,
    val appCheckActive: Boolean,
    val remoteConfigSynced: Boolean,
    val aiCoreAvailable: Boolean,
    val statusSummary: String
)

data class HybridResult<T>(
    val data: T,
    val source: ExecutionSource,
    val latencyMs: Long,
    val tokensSavedEstimate: Int,
    val detail: String
)
