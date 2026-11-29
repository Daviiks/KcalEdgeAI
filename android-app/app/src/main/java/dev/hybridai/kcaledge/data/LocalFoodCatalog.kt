package dev.hybridai.kcaledge.data

import android.content.Context
import org.json.JSONArray
import kotlin.math.min
import kotlin.math.roundToInt

class LocalFoodCatalog(context: Context) {

    val items: List<FoodCatalogItem> by lazy { loadCatalog(context) }

    private fun loadCatalog(context: Context): List<FoodCatalogItem> {
        return try {
            val raw = context.assets.open("foods_catalog.json").bufferedReader().use { it.readText() }
            val array = JSONArray(raw)
            buildList(array.length()) {
                for (i in 0 until array.length()) {
                    val obj = array.getJSONObject(i)
                    add(
                        FoodCatalogItem(
                            id = obj.getString("id"),
                            name = obj.getString("name"),
                            category = obj.getString("category"),
                            defaultGrams = obj.getInt("defaultGrams"),
                            kcalPer100g = obj.getInt("kcalPer100g"),
                            proteinPer100g = obj.getDouble("proteinPer100g"),
                            fatPer100g = obj.getDouble("fatPer100g"),
                            carbsPer100g = obj.getDouble("carbsPer100g")
                        )
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun search(query: String, limit: Int = 8): List<FoodCatalogItem> {
        val cleaned = query.trim().lowercase()
        if (cleaned.isEmpty()) return items.take(limit)
        val tokens = cleaned.split(Regex("\\s+")).filter { it.isNotEmpty() }
        return items.filter { item ->
            val haystack = "${item.name} ${item.category}".lowercase()
            tokens.all { token -> haystack.contains(token) }
        }.take(limit)
    }

    fun scaleFood(
        item: FoodCatalogItem,
        grams: Int = item.defaultGrams,
        mealType: MealType = MealType.SNACK
    ): ParsedFoodItem {
        val ratio = grams / 100.0
        return ParsedFoodItem(
            id = "${item.id}-${System.currentTimeMillis()}",
            name = item.name,
            grams = grams,
            calories = (item.kcalPer100g * ratio).roundToInt(),
            protein = ((item.proteinPer100g * ratio) * 10.0).roundToInt() / 10.0,
            fat = ((item.fatPer100g * ratio) * 10.0).roundToInt() / 10.0,
            carbs = ((item.carbsPer100g * ratio) * 10.0).roundToInt() / 10.0,
            confidence = "high",
            mealType = mealType
        )
    }

    fun parseTextLocally(text: String, mealType: MealType): List<ParsedFoodItem> {
        val segments = text.split(Regex("[,;\\n]+|\\band\\b|\\bwith\\b", RegexOption.IGNORE_CASE))
            .map { it.trim() }
            .filter { it.length >= 2 }

        val gramRegex = Regex("(\\d+(?:\\.\\d+)?)\\s*(?:g|grams?|ml)\\b", RegexOption.IGNORE_CASE)
        val countRegex = Regex("^(\\d+(?:\\.\\d+)?)\\s+")

        val results = mutableListOf<ParsedFoodItem>()

        for (segment in segments) {
            val gramMatch = gramRegex.find(segment)
            val countMatch = countRegex.find(segment)
            val cleaned = segment
                .replace(gramRegex, "")
                .replace(countRegex, "")
                .trim()
                .lowercase()

            if (cleaned.isEmpty()) continue

            val words = cleaned.split(Regex("\\s+")).filter { it.length >= 3 }
            var bestMatch: FoodCatalogItem? = null
            var bestScore = 0

            for (item in items) {
                val lowerName = item.name.lowercase()
                var score = 0
                if (lowerName.contains(cleaned)) score += 5
                for (word in words) {
                    val stem = if (word.endsWith("s") && word.length > 3) word.dropLast(1) else word
                    if (lowerName.contains(stem)) score += 2
                }
                if (score > bestScore) {
                    bestScore = score
                    bestMatch = item
                }
            }

            if (bestMatch != null && bestScore >= 2) {
                val targetGrams = when {
                    gramMatch != null -> gramMatch.groupValues[1].toDoubleOrNull()?.roundToInt() ?: bestMatch.defaultGrams
                    countMatch != null -> {
                        val mult = min(countMatch.groupValues[1].toDoubleOrNull() ?: 1.0, 6.0)
                        (bestMatch.defaultGrams * mult).roundToInt()
                    }
                    else -> bestMatch.defaultGrams
                }
                results += scaleFood(bestMatch, targetGrams.coerceAtLeast(10), mealType)
            }
        }

        return results
    }

    fun buildDemoDayDiary(): List<DiaryEntry> {
        val now = System.currentTimeMillis()
        return listOf(
            DiaryEntry(
                id = "demo-1",
                name = "2 Boiled Eggs & Sourdough Avocado Toast",
                mealType = MealType.BREAKFAST,
                grams = 235,
                calories = 426,
                protein = 19.6,
                fat = 22.4,
                carbs = 37.8,
                source = ExecutionSource.ON_DEVICE_NANO,
                latencyMs = 148,
                createdAt = now - 1000L * 60 * 240
            ),
            DiaryEntry(
                id = "demo-2",
                name = "Oat Milk Latte (250ml)",
                mealType = MealType.BREAKFAST,
                grams = 250,
                calories = 110,
                protein = 2.8,
                fat = 3.5,
                carbs = 16.3,
                source = ExecutionSource.ON_DEVICE_NANO,
                latencyMs = 92,
                createdAt = now - 1000L * 60 * 225
            ),
            DiaryEntry(
                id = "demo-3",
                name = "Grilled Chicken Breast with Quinoa & Broccoli",
                mealType = MealType.LUNCH,
                grams = 430,
                calories = 482,
                protein = 56.4,
                fat = 8.9,
                carbs = 42.7,
                source = ExecutionSource.CLOUD_GEMINI_FLASH,
                latencyMs = 740,
                createdAt = now - 1000L * 60 * 90
            ),
            DiaryEntry(
                id = "demo-4",
                name = "Nonfat Greek Yogurt with Blueberries",
                mealType = MealType.SNACK,
                grams = 250,
                calories = 146,
                protein = 17.9,
                fat = 0.9,
                carbs = 17.7,
                source = ExecutionSource.ON_DEVICE_NANO,
                latencyMs = 115,
                createdAt = now - 1000L * 60 * 30
            )
        )
    }

    fun buildDemoFridgeItems(): List<FridgeItem> {
        val now = System.currentTimeMillis()
        return listOf(
            FridgeItem("f-1", "Atlantic Salmon Fillet", "Protein", 300, 2, ExecutionSource.CLOUD_GEMINI_FLASH, now - 1000L * 60 * 180),
            FridgeItem("f-2", "Fresh Spinach", "Vegetables", 150, 3, ExecutionSource.CLOUD_GEMINI_FLASH, now - 1000L * 60 * 179),
            FridgeItem("f-3", "Nonfat Greek Yogurt", "Dairy", 340, 5, ExecutionSource.LOCAL_CATALOG_EDGE, now - 1000L * 60 * 178),
            FridgeItem("f-4", "Whole Eggs", "Protein", 300, 9, ExecutionSource.CLOUD_GEMINI_FLASH, now - 1000L * 60 * 177),
            FridgeItem("f-5", "Hass Avocado", "Fruits", 150, 2, ExecutionSource.LOCAL_CATALOG_EDGE, now - 1000L * 60 * 176),
            FridgeItem("f-6", "Cooked Quinoa", "Grains", 240, 3, ExecutionSource.LOCAL_CATALOG_EDGE, now - 1000L * 60 * 175)
        )
    }

    fun buildCuratedRecipes(): List<RecipeSuggestion> {
        return listOf(
            RecipeSuggestion(
                id = "curated-salmon-quinoa",
                title = "Seared Salmon, Spinach & Quinoa Power Bowl",
                prepMinutes = 15,
                calories = 520,
                protein = 39,
                fat = 22,
                carbs = 38,
                ingredientsUsed = listOf("Atlantic Salmon Fillet (150g)", "Cooked Quinoa (150g)", "Fresh Spinach (70g)", "Hass Avocado (50g)"),
                steps = listOf(
                    "Sear seasoned salmon fillet in a non-stick skillet for 3-4 minutes per side.",
                    "Wilt fresh spinach in the warm pan for 60 seconds.",
                    "Serve salmon and spinach over cooked quinoa topped with sliced avocado."
                ),
                note = "Balanced omega-3 and complete protein dinner."
            ),
            RecipeSuggestion(
                id = "curated-greek-egg-toast",
                title = "High-Protein Avocado Egg Sourdough Toast",
                prepMinutes = 10,
                calories = 430,
                protein = 24,
                fat = 20,
                carbs = 36,
                ingredientsUsed = listOf("Whole Eggs (2)", "Sourdough Bread (60g)", "Hass Avocado (60g)", "Low-Fat Cottage Cheese (60g)"),
                steps = listOf(
                    "Toast sourdough bread until crisp.",
                    "Mash avocado over toast, layer cottage cheese, and top with soft-boiled or poached eggs.",
                    "Finish with cracked pepper."
                ),
                note = "Quick 10-minute breakfast with steady energy."
            ),
            RecipeSuggestion(
                id = "curated-chicken-broccoli-rice",
                title = "Garlic Herb Chicken Breast with Rice & Broccoli",
                prepMinutes = 18,
                calories = 475,
                protein = 52,
                fat = 8,
                carbs = 46,
                ingredientsUsed = listOf("Chicken Breast (160g)", "Cooked Brown Rice (150g)", "Steamed Broccoli (140g)"),
                steps = listOf(
                    "Slice chicken breast thin, season with herbs, and pan-sear 4 minutes per side.",
                    "Steam broccoli florets until bright green and tender-crisp.",
                    "Plate alongside warm brown rice."
                ),
                note = "Lean high-protein meal prep staple."
            ),
            RecipeSuggestion(
                id = "curated-yogurt-berry-parfait",
                title = "Greek Yogurt Blueberry & Almond Crunch Bowl",
                prepMinutes = 4,
                calories = 295,
                protein = 24,
                fat = 10,
                carbs = 26,
                ingredientsUsed = listOf("Nonfat Greek Yogurt (200g)", "Fresh Blueberries (80g)", "Raw Almonds (18g)", "Chia Seeds (10g)"),
                steps = listOf(
                    "Spoon chilled Greek yogurt into a bowl.",
                    "Top with blueberries, chopped almonds, and chia seeds."
                ),
                note = "Zero-cook high-protein snack or light breakfast."
            ),
            RecipeSuggestion(
                id = "curated-tuna-chickpea-salad",
                title = "Mediterranean Tuna & Chickpea Crisp Salad",
                prepMinutes = 8,
                calories = 390,
                protein = 38,
                fat = 9,
                carbs = 37,
                ingredientsUsed = listOf("Canned Tuna in Water (120g)", "Cooked Chickpeas (120g)", "Fresh Cucumber (100g)", "Fresh Tomato (100g)"),
                steps = listOf(
                    "Dice cucumber and tomato and toss with drained chickpeas and tuna.",
                    "Dress lightly with lemon juice and black pepper."
                ),
                note = "High fiber and lean protein lunch with zero stove time."
            ),
            RecipeSuggestion(
                id = "curated-tofu-edamame-stirfry",
                title = "Crispy Tofu & Edamame Rice Skillet",
                prepMinutes = 16,
                calories = 455,
                protein = 31,
                fat = 15,
                carbs = 48,
                ingredientsUsed = listOf("Firm Tofu (160g)", "Steamed Edamame (90g)", "Cooked White Rice (140g)", "Red Bell Pepper (90g)"),
                steps = listOf(
                    "Cube firm tofu and sear in a hot skillet until golden on edges.",
                    "Add sliced bell pepper and edamame and toss for 3 minutes.",
                    "Serve over cooked white rice."
                ),
                note = "Plant-powered complete amino acid bowl."
            )
        )
    }
}
