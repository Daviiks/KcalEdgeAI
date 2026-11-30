package dev.hybridai.kcaledge.ai

import android.content.Context
import android.graphics.Bitmap
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import com.google.firebase.Firebase
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.InferenceSource
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.PublicPreviewAPI
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import dev.hybridai.kcaledge.KcalEdgeApp
import dev.hybridai.kcaledge.data.CoachInsight
import dev.hybridai.kcaledge.data.DeviceAiStatus
import dev.hybridai.kcaledge.data.DiaryEntry
import dev.hybridai.kcaledge.data.ExecutionSource
import dev.hybridai.kcaledge.data.FirestoreSyncRepository
import dev.hybridai.kcaledge.data.FridgeItem
import dev.hybridai.kcaledge.data.HybridResult
import dev.hybridai.kcaledge.data.InferenceModeSetting
import dev.hybridai.kcaledge.data.LocalFoodCatalog
import dev.hybridai.kcaledge.data.MealType
import dev.hybridai.kcaledge.data.ParsedFoodItem
import dev.hybridai.kcaledge.data.RecipeSuggestion
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

@OptIn(PublicPreviewAPI::class)
class HybridAiService(
    private val context: Context,
    private val catalog: LocalFoodCatalog,
    private val syncRepository: FirestoreSyncRepository
) {

    private val isAiCoreInstalled: Boolean by lazy {
        runCatching {
            context.packageManager.getPackageInfo("com.google.android.aicore", 0)
            true
        }.getOrDefault(false)
    }

    fun inspectDeviceCapabilities(remoteConfigSynced: Boolean): DeviceAiStatus {
        val deviceName = "${Build.MANUFACTURER.replaceFirstChar { it.uppercase() }} ${Build.MODEL}"
        val app = context.applicationContext as? KcalEdgeApp
        val aiCorePackageInstalled = isAiCoreInstalled

        val liveFb = syncRepository.isFirebaseLiveConfigured
        val summary = when {
            aiCorePackageInstalled ->
                "$deviceName • AICore present -> On-Device Gemini Nano 4 preferred"
            liveFb ->
                "$deviceName • No AICore NPU -> Automatic Cloud Fallback (Gemini 3.8 Flash)"
            else ->
                "$deviceName • No AICore NPU -> Edge Sandbox Catalog (drop google-services.json for live Cloud Fallback)"
        }

        return DeviceAiStatus(
            deviceName = deviceName,
            androidApiLevel = Build.VERSION.SDK_INT,
            firebaseConfigured = liveFb,
            appCheckActive = app?.appCheckInitialized == true,
            remoteConfigSynced = remoteConfigSynced,
            aiCoreAvailable = aiCorePackageInstalled,
            statusSummary = summary
        )
    }

    private fun isNetworkAvailable(simulateOffline: Boolean): Boolean {
        if (simulateOffline) return false
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return true
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun mapMode(mode: InferenceModeSetting, isOnline: Boolean): InferenceMode {
        return when {
            !isOnline && mode == InferenceModeSetting.PREFER_ON_DEVICE -> InferenceMode.ONLY_ON_DEVICE
            mode == InferenceModeSetting.ONLY_ON_DEVICE -> InferenceMode.ONLY_ON_DEVICE
            mode == InferenceModeSetting.PREFER_IN_CLOUD -> InferenceMode.PREFER_IN_CLOUD
            else -> InferenceMode.PREFER_ON_DEVICE
        }
    }

    private fun buildModel(
        modelName: String,
        mode: InferenceMode,
        systemInstructionText: String,
        includeOnDeviceConfig: Boolean
    ): GenerativeModel {
        val ai = Firebase.ai(backend = GenerativeBackend.googleAI())
        val config = generationConfig {
            responseMimeType = "application/json"
        }
        val sys = content { text(systemInstructionText) }
        return if (includeOnDeviceConfig) {
            ai.generativeModel(
                modelName = modelName,
                generationConfig = config,
                systemInstruction = sys,
                onDeviceConfig = OnDeviceConfig(mode = mode)
            )
        } else {
            ai.generativeModel(
                modelName = modelName,
                generationConfig = config,
                systemInstruction = sys
            )
        }
    }

    private fun cleanJson(raw: String): String {
        val trimmed = raw.trim()
        val fenceRegex = Regex("```(?:json)?\\s*([\\s\\S]*?)```", RegexOption.IGNORE_CASE)
        val fenced = fenceRegex.find(trimmed)?.groupValues?.getOrNull(1)?.trim()
        val body = fenced ?: trimmed
        val firstObj = body.indexOf('{')
        val firstArr = body.indexOf('[')
        if (firstArr != -1 && (firstObj == -1 || firstArr < firstObj)) {
            val lastArr = body.lastIndexOf(']')
            if (lastArr > firstArr) {
                return body.substring(firstArr, lastArr + 1)
            }
        }
        val lastObj = body.lastIndexOf('}')
        return if (firstObj != -1 && lastObj > firstObj) {
            body.substring(firstObj, lastObj + 1)
        } else {
            body
        }
    }

    private fun parseToJsonObject(raw: String, defaultArrayKey: String): JSONObject {
        val cleaned = cleanJson(raw).trim()
        return if (cleaned.startsWith("[")) {
            JSONObject().put(defaultArrayKey, JSONArray(cleaned))
        } else {
            JSONObject(cleaned)
        }
    }

    private suspend fun <T> executeHybridJson(
        prompt: String,
        systemInstruction: String,
        modeSetting: InferenceModeSetting,
        simulateOffline: Boolean,
        defaultArrayKey: String = "items",
        bitmap: Bitmap? = null,
        parser: (JSONObject) -> T,
        fallback: () -> T
    ): HybridResult<T> {
        val startMs = System.currentTimeMillis()
        val online = isNetworkAvailable(simulateOffline)
        var lastFirebaseError: String? = null

        val strictEdgeNoAiCore = !isAiCoreInstalled &&
            (modeSetting == InferenceModeSetting.ONLY_ON_DEVICE ||
                (!online && modeSetting == InferenceModeSetting.PREFER_ON_DEVICE))
        if (strictEdgeNoAiCore) {
            val latency = max(6L, System.currentTimeMillis() - startMs)
            val reason = if (!online) {
                "Offline Edge Catalog Fallback ($latency ms, 0 network bytes)"
            } else {
                "Edge Only Catalog Fallback (AICore not installed on device, $latency ms)"
            }
            return HybridResult(
                data = fallback(),
                source = ExecutionSource.LOCAL_CATALOG_EDGE,
                latencyMs = latency,
                tokensSavedEstimate = 95,
                detail = reason
            )
        }

        val canCallFirebase = syncRepository.isFirebaseLiveConfigured &&
            (online || (isAiCoreInstalled && modeSetting != InferenceModeSetting.PREFER_IN_CLOUD))
        if (canCallFirebase) {
            val includeOnDeviceConfig = isAiCoreInstalled && bitmap == null && modeSetting != InferenceModeSetting.PREFER_IN_CLOUD
            val effectiveMode = if (!includeOnDeviceConfig) {
                InferenceMode.PREFER_IN_CLOUD
            } else {
                mapMode(modeSetting, online)
            }
            val candidateModels = listOf("gemini-3.5-flash-lite", "gemini-3.8-flash")
            for (cloudModel in candidateModels) {
                val attempt = runCatching {
                    val model = buildModel(cloudModel, effectiveMode, systemInstruction, includeOnDeviceConfig)
                    val response = if (bitmap != null) {
                        model.generateContent(
                            content {
                                image(bitmap)
                                text(prompt)
                            }
                        )
                    } else {
                        model.generateContent(prompt)
                    }

                    val latency = max(12L, System.currentTimeMillis() - startMs)
                    val rawText = response.text ?: "{}"
                    val json = parseToJsonObject(rawText, defaultArrayKey)
                    val parsed = parser(json)

                    val isOnDevice = response.inferenceSource == InferenceSource.ON_DEVICE
                    val source = if (isOnDevice) {
                        ExecutionSource.ON_DEVICE_NANO
                    } else {
                        ExecutionSource.CLOUD_GEMINI_FLASH
                    }
                    val tokensSaved = if (isOnDevice) {
                        max(120, ((prompt.length + rawText.length) / 3.5).roundToInt())
                    } else {
                        0
                    }

                    val detail = if (isOnDevice) {
                        "Firebase AI Logic ($modeSetting) -> On-Device Gemini Nano 4 ($latency ms)"
                    } else {
                        "Firebase AI Logic ($modeSetting) -> Cloud $cloudModel ($latency ms)"
                    }

                    HybridResult(
                        data = parsed,
                        source = source,
                        latencyMs = latency,
                        tokensSavedEstimate = tokensSaved,
                        detail = detail
                    )
                }
                if (attempt.isSuccess) {
                    return attempt.getOrThrow()
                }
                lastFirebaseError = attempt.exceptionOrNull()?.localizedMessage ?: attempt.exceptionOrNull()?.javaClass?.simpleName
            }
        }

        val latency = max(6L, System.currentTimeMillis() - startMs)
        val detail = if (!online) {
            "Offline Edge Catalog Fallback ($latency ms, 0 network bytes)"
        } else if (lastFirebaseError != null) {
            "Local Edge Catalog Fallback ($latency ms — Firebase AI note: $lastFirebaseError)"
        } else {
            "Local Edge Catalog Engine ($latency ms — replace google-services.json for live Cloud Fallback)"
        }
        return HybridResult(
            data = fallback(),
            source = ExecutionSource.LOCAL_CATALOG_EDGE,
            latencyMs = latency,
            tokensSavedEstimate = 95,
            detail = detail
        )
    }

    suspend fun parseLiveMealText(
        mealText: String,
        mealType: MealType,
        mode: InferenceModeSetting,
        simulateOffline: Boolean
    ): HybridResult<List<ParsedFoodItem>> {
        val prompt = """
            Parse this meal description into individual food items with accurate portion weights in grams and macro totals: "$mealText".
            Return JSON: {"items":[{"name":string,"grams":number,"calories":number,"protein":number,"fat":number,"carbs":number,"confidence":"high"|"medium"|"low"}]}.
        """.trimIndent()

        return executeHybridJson(
            prompt = prompt,
            systemInstruction = "You are KcalEdge AI, a clinical nutrition parser. Always reply with strict JSON.",
            modeSetting = mode,
            simulateOffline = simulateOffline,
            defaultArrayKey = "items",
            parser = { json ->
                val arr = json.optJSONArray("items")
                    ?: json.optJSONArray("foods")
                    ?: if (json.has("name")) JSONArray().put(json) else null
                val result = if (arr == null) emptyList() else buildList(arr.length()) {
                    for (i in 0 until arr.length()) {
                        val obj = arr.optJSONObject(i) ?: continue
                        val itemName = obj.optString("name", "").trim()
                        if (itemName.isEmpty()) continue
                        add(
                            ParsedFoodItem(
                                id = "parsed-${System.currentTimeMillis()}-$i",
                                name = itemName,
                                grams = obj.optInt("grams", 100).coerceAtLeast(1),
                                calories = obj.optInt("calories", 0).coerceAtLeast(0),
                                protein = (obj.optDouble("protein", 0.0) * 10.0).roundToInt() / 10.0,
                                fat = (obj.optDouble("fat", 0.0) * 10.0).roundToInt() / 10.0,
                                carbs = (obj.optDouble("carbs", 0.0) * 10.0).roundToInt() / 10.0,
                                confidence = obj.optString("confidence", "high"),
                                mealType = mealType
                            )
                        )
                    }
                }
                if (result.isEmpty()) throw IllegalStateException("Empty meal items in response")
                result
            },
            fallback = {
                val matched = catalog.parseTextLocally(mealText, mealType)
                matched.ifEmpty {
                    listOf(
                        ParsedFoodItem(
                            id = "parsed-${System.currentTimeMillis()}-0",
                            name = mealText.trim().take(48),
                            grams = 200,
                            calories = 290,
                            protein = 18.0,
                            fat = 11.0,
                            carbs = 28.0,
                            confidence = "low",
                            mealType = mealType
                        )
                    )
                }
            }
        )
    }

    suspend fun analyzeMealPhoto(
        bitmap: Bitmap,
        mealType: MealType,
        simulateOffline: Boolean
    ): HybridResult<List<ParsedFoodItem>> {
        val prompt = """
            Analyze this meal photo. Identify each visible dish or ingredient, estimate portion weight in grams, and calculate calories, protein, fat, and carbs.
            Return JSON: {"items":[{"name":"string","grams":0,"calories":0,"protein":0,"fat":0,"carbs":0}]}.
        """.trimIndent()

        return executeHybridJson(
            prompt = prompt,
            systemInstruction = "You are a multimodal nutrition vision model. Return strict JSON.",
            modeSetting = InferenceModeSetting.PREFER_IN_CLOUD,
            simulateOffline = simulateOffline,
            defaultArrayKey = "items",
            bitmap = bitmap,
            parser = { json ->
                val arr = json.optJSONArray("items")
                    ?: json.optJSONArray("foods")
                    ?: json.optJSONArray("dishes")
                    ?: if (json.has("name")) JSONArray().put(json) else null
                val built = if (arr == null) emptyList() else buildList(arr.length()) {
                    for (i in 0 until arr.length()) {
                        val obj = arr.optJSONObject(i) ?: continue
                        val name = obj.optString("name", "").trim()
                        if (name.isEmpty()) continue
                        val p = (obj.optDouble("protein", 0.0) * 10.0).roundToInt() / 10.0
                        val f = (obj.optDouble("fat", 0.0) * 10.0).roundToInt() / 10.0
                        val c = (obj.optDouble("carbs", 0.0) * 10.0).roundToInt() / 10.0
                        val atwater = (p * 4.0 + f * 9.0 + c * 4.0).roundToInt()
                        val rawKcal = obj.optInt("calories", 0).coerceAtLeast(0)
                        val kcal = if (rawKcal == 0 || (atwater > 0 && abs(rawKcal - atwater) > rawKcal * 0.25)) {
                            atwater
                        } else {
                            rawKcal
                        }
                        add(
                            ParsedFoodItem(
                                id = "vision-meal-${System.currentTimeMillis()}-$i",
                                name = name,
                                grams = obj.optInt("grams", 200).coerceAtLeast(10),
                                calories = kcal,
                                protein = p,
                                fat = f,
                                carbs = c,
                                confidence = "high",
                                mealType = mealType
                            )
                        )
                    }
                }
                if (built.isEmpty()) throw IllegalStateException("Empty meal vision items")
                built
            },
            fallback = { emptyList() }
        )
    }

    suspend fun analyzeFridgePhoto(
        bitmap: Bitmap,
        simulateOffline: Boolean
    ): HybridResult<List<FridgeItem>> {
        val prompt = """
            Analyze this fridge or grocery receipt photo. List all visible food ingredients with category (Protein, Vegetables, Dairy, Grains, Fruits), weight in grams, and estimated shelf life in days.
            Return JSON: {"items":[{"name":string,"category":string,"grams":number,"estimatedDaysLeft":number}]}.
        """.trimIndent()

        val result = executeHybridJson(
            prompt = prompt,
            systemInstruction = "You are a smart fridge vision parser. Return strict JSON.",
            modeSetting = InferenceModeSetting.PREFER_IN_CLOUD,
            simulateOffline = simulateOffline,
            defaultArrayKey = "items",
            bitmap = bitmap,
            parser = { json ->
                val arr = json.optJSONArray("items")
                    ?: json.optJSONArray("ingredients")
                    ?: if (json.has("name")) JSONArray().put(json) else null
                val now = System.currentTimeMillis()
                val built = if (arr == null) emptyList() else buildList(arr.length()) {
                    for (i in 0 until arr.length()) {
                        val obj = arr.optJSONObject(i) ?: continue
                        val name = obj.optString("name", "").trim()
                        if (name.isEmpty()) continue
                        add(
                            FridgeItem(
                                id = "vision-fridge-$now-$i",
                                name = name,
                                category = obj.optString("category", "Produce"),
                                grams = obj.optInt("grams", 250),
                                estimatedDaysLeft = obj.optInt("estimatedDaysLeft", 4),
                                source = ExecutionSource.CLOUD_GEMINI_FLASH,
                                createdAt = now + i
                            )
                        )
                    }
                }
                if (built.isEmpty()) throw IllegalStateException("Empty fridge vision items")
                built
            },
            fallback = { emptyList() }
        )

        return result.copy(
            data = result.data.map { it.copy(source = result.source) }
        )
    }

    suspend fun generateFridgeRecipes(
        fridgeItems: List<FridgeItem>,
        remainingCalories: Int,
        remainingProtein: Int,
        swapInstruction: String,
        mode: InferenceModeSetting,
        simulateOffline: Boolean
    ): HybridResult<List<RecipeSuggestion>> {
        val targetKcal = remainingCalories.coerceIn(250, 950)
        val targetProtein = remainingProtein.coerceIn(20, 75)

        val customInput = swapInstruction.trim()
        val isGenericFilter = customInput.lowercase() in setOf(
            "use expiring items first",
            "under 15 minutes",
            "maximum protein focus"
        )
        val selectedFridgeList = fridgeItems.joinToString(", ") { "${it.name} (${it.grams}g)" }
        val ingredientContext = when {
            customInput.isNotEmpty() && !isGenericFilter ->
                if (selectedFridgeList.isNotEmpty()) {
                    "Primary required ingredients from user: \"$customInput\". Available extra fridge items (use ONLY if compatible): $selectedFridgeList."
                } else {
                    "Required ingredients: $customInput."
                }
            selectedFridgeList.isNotEmpty() ->
                "Available fridge items: $selectedFridgeList.${if (customInput.isNotEmpty()) " Rule: \"$customInput\"." else ""}"
            else ->
                "Available items: ${customInput.ifEmpty { "Eggs, Chicken Breast, Potatoes, Spinach, Greek Yogurt" }}."
        }

        val prompt = """
            $ingredientContext
            Target budget: ~$targetKcal kcal and at least ${targetProtein}g protein.
            Create 1 high-protein recipe strictly using the required/primary ingredients above. Include portion grams in ingredientsUsed (e.g. "Chicken breast 200g", "Potatoes 220g") and calculate realistic prepMinutes, protein, fat, carbs, and calories (4*P + 9*F + 4*C) for those exact ingredients.
            Return JSON: {"recipes":[{"title":"string","prepMinutes":0,"calories":0,"protein":0,"fat":0,"carbs":0,"ingredientsUsed":["item 1 (150g)","item 2 (150g)"],"steps":["step 1","step 2"],"note":"short tip"}]}.
        """.trimIndent()

        return executeHybridJson(
            prompt = prompt,
            systemInstruction = "You are KcalEdge On-Device Chef. Return strict JSON.",
            modeSetting = mode,
            simulateOffline = simulateOffline,
            defaultArrayKey = "recipes",
            parser = { json ->
                val arr = json.optJSONArray("recipes")
                    ?: json.optJSONArray("items")
                    ?: json.optJSONArray("meals")
                    ?: if (json.has("title")) JSONArray().put(json) else null
                val built = if (arr == null) emptyList() else buildList(arr.length()) {
                    for (i in 0 until arr.length()) {
                        val o = arr.optJSONObject(i) ?: continue
                        val title = o.optString("title", "Macro Power Bowl").trim()
                        val usedArr = o.optJSONArray("ingredientsUsed")
                        val stepsArr = o.optJSONArray("steps")
                        val rawIngredients = buildList {
                            if (usedArr != null) {
                                for (j in 0 until usedArr.length()) add(usedArr.getString(j).trim())
                            }
                        }.filter { it.isNotEmpty() }
                        val steps = buildList {
                            if (stepsArr != null) {
                                for (j in 0 until stepsArr.length()) add(stepsArr.getString(j).trim())
                            }
                        }.filter { it.isNotEmpty() }

                        val matchInput = rawIngredients.joinToString(", ").ifEmpty { title }
                        val catalogMatches = catalog.parseTextLocally(matchInput, MealType.DINNER)
                            .ifEmpty { catalog.parseTextLocally(title, MealType.DINNER) }

                        val ingredientsUsed = rawIngredients.map { entry ->
                            if (Regex("\\d+\\s*(?:g|grams?|ml|oz|kg|cup|tbsp|tsp)\\b", RegexOption.IGNORE_CASE).containsMatchIn(entry)) {
                                entry
                            } else {
                                val lower = entry.lowercase()
                                val stem = when {
                                    lower.endsWith("es") && lower.length > 4 -> lower.dropLast(2)
                                    lower.endsWith("s") && lower.length > 3 -> lower.dropLast(1)
                                    else -> lower
                                }
                                val matched = catalogMatches.firstOrNull { it.name.lowercase().contains(stem) }
                                if (matched != null) "$entry (${matched.grams}g)" else entry
                            }
                        }

                        val rawCalories = o.optInt("calories", 0).coerceAtLeast(0)
                        val rawProtein = o.optInt("protein", 0).coerceAtLeast(0)
                        val rawFat = o.optInt("fat", 0).coerceAtLeast(0)
                        val rawCarbs = o.optInt("carbs", 0).coerceAtLeast(0)
                        val rawAtwater = rawProtein * 4 + rawFat * 9 + rawCarbs * 4

                        val catProtein = catalogMatches.sumOf { it.protein }.roundToInt()
                        val catCarbs = catalogMatches.sumOf { it.carbs }.roundToInt()
                        val cookingText = (steps + ingredientsUsed).joinToString(" ")
                        val hasCookingFat = Regex("\\b(oil|saut[eé]|roast|fry|fried|bake|baked|skillet)\\b", RegexOption.IGNORE_CASE)
                            .containsMatchIn(cookingText)
                        val catFat = catalogMatches.sumOf { it.fat }.roundToInt() + if (hasCookingFat) 6 else 0

                        val isMissing = rawProtein <= 0 || rawCalories <= 50
                        val isAtwaterBroken = rawCalories > 0 && abs(rawCalories - rawAtwater) > 90
                        val isOffFromCatalog = catalogMatches.isNotEmpty() && catProtein > 0 &&
                            abs(rawProtein - catProtein) > max(12, (catProtein * 0.65).roundToInt())

                        val useCatalog = catalogMatches.isNotEmpty() && (isMissing || isAtwaterBroken || isOffFromCatalog)
                        val protein = if (useCatalog) catProtein else rawProtein.coerceAtLeast(1)
                        val fat = if (useCatalog) catFat else rawFat
                        val carbs = if (useCatalog) catCarbs else rawCarbs
                        val calories = (protein * 4 + fat * 9 + carbs * 4).coerceAtLeast(50)

                        var prepMinutes = o.optInt("prepMinutes", 0).coerceAtLeast(0)
                        if ((prepMinutes <= 1 || prepMinutes == 12) &&
                            Regex("\\b(roast|bake|oven)\\b", RegexOption.IGNORE_CASE).containsMatchIn(steps.joinToString(" "))
                        ) {
                            prepMinutes = 35
                        } else if (prepMinutes <= 1) {
                            prepMinutes = 12
                        }

                        add(
                            RecipeSuggestion(
                                id = "recipe-${System.currentTimeMillis()}-$i",
                                title = title,
                                prepMinutes = prepMinutes,
                                calories = calories,
                                protein = protein,
                                fat = fat,
                                carbs = carbs,
                                ingredientsUsed = ingredientsUsed,
                                steps = steps,
                                note = o.optString("note", "").ifBlank { "Calibrated with local catalog Atwater math." }
                            )
                        )
                    }
                }
                if (built.isEmpty()) throw IllegalStateException("Empty recipes in response")
                built
            },
            fallback = {
                val topProtein = fridgeItems.firstOrNull { it.category.contains("Protein", true) }?.name ?: "Atlantic Salmon Fillet"
                val topVeg = fridgeItems.firstOrNull { it.category.contains("Veg", true) }?.name ?: "Fresh Spinach"
                val topBase = fridgeItems.firstOrNull { it.category.contains("Grain", true) }?.name ?: "Cooked Quinoa"
                val suffix = if (swapInstruction.isNotBlank()) " (${swapInstruction.trim()})" else ""

                listOf(
                    RecipeSuggestion(
                        id = "rec-edge-1",
                        title = "Pan-Seared $topProtein & $topVeg Bowl$suffix",
                        prepMinutes = 14,
                        calories = (targetKcal * 0.88).roundToInt(),
                        protein = (targetProtein * 0.95).roundToInt(),
                        fat = 18,
                        carbs = 32,
                        ingredientsUsed = listOf("$topProtein (160g)", "$topVeg (90g)", "$topBase (140g)"),
                        steps = listOf(
                            "Season $topProtein and sear over medium-high heat for 4 minutes per side.",
                            "Wilt $topVeg in the warm pan for 90 seconds.",
                            "Plate over $topBase calibrated to your $targetKcal kcal budget."
                        ),
                        note = "Fits within your remaining $remainingCalories kcal daily budget."
                    ),
                    RecipeSuggestion(
                        id = "rec-edge-2",
                        title = "High-Protein Skillet Scramble with $topVeg$suffix",
                        prepMinutes = 9,
                        calories = (targetKcal * 0.65).roundToInt(),
                        protein = (targetProtein * 0.8).roundToInt(),
                        fat = 14,
                        carbs = 16,
                        ingredientsUsed = listOf("Whole Eggs (2)", "Nonfat Greek Yogurt (90g)", "$topVeg (80g)"),
                        steps = listOf(
                            "Whisk eggs with 2 tbsp Greek yogurt for creamy protein boost.",
                            "Fold in $topVeg over low heat until softly set.",
                            "Serve immediately."
                        ),
                        note = "Fast 9-minute high-protein meal."
                    )
                )
            }
        )
    }

    suspend fun generatePrivacyCoachInsight(
        diaryEntries: List<DiaryEntry>,
        goalKcal: Int,
        goalProtein: Int,
        question: String,
        allowCloudFallback: Boolean,
        simulateOffline: Boolean
    ): HybridResult<CoachInsight> {
        val totalKcal = diaryEntries.sumOf { it.calories }
        val totalProtein = diaryEntries.sumOf { it.protein }.roundToInt()
        val totalCarbs = diaryEntries.sumOf { it.carbs }.roundToInt()
        val totalFat = diaryEntries.sumOf { it.fat }.roundToInt()

        val mode = if (allowCloudFallback) {
            InferenceModeSetting.PREFER_ON_DEVICE
        } else {
            InferenceModeSetting.ONLY_ON_DEVICE
        }

        val prompt = """
            User nutrition log today: $totalKcal / $goalKcal kcal consumed across ${diaryEntries.size} meals.
            Macros: Protein ${totalProtein}g (goal ${goalProtein}g), Carbs ${totalCarbs}g, Fat ${totalFat}g.
            ${if (question.isNotBlank()) "User question: \"$question\"." else "Provide a concise metabolic assessment and one actionable next-meal tip."}
            Return JSON: {"headline":string,"summary":string,"actionTip":string}.
        """.trimIndent()

        val rawResult = executeHybridJson(
            prompt = prompt,
            systemInstruction = "You are KcalEdge Privacy Health Coach. Reply in strict JSON.",
            modeSetting = mode,
            simulateOffline = simulateOffline,
            parser = { json ->
                Triple(
                    json.optString("headline", "Daily Nutrition Insight"),
                    json.optString("summary", ""),
                    json.optString("actionTip", "")
                )
            },
            fallback = {
                val kcalDelta = goalKcal - totalKcal
                val proteinDelta = max(0, goalProtein - totalProtein)
                if (diaryEntries.isEmpty()) {
                    Triple(
                        "Ready for Private Edge Analysis",
                        "No meals logged yet today. Tap Load Demo Day or enter a meal in the Live Macro Bar.",
                        "Target ~${goalProtein / 3}g protein in your first meal."
                    )
                } else {
                    Triple(
                        if (proteinDelta <= 25) "Strong Protein Pace & Balanced Energy" else "Prioritize +${proteinDelta}g Protein Next",
                        "Logged $totalKcal kcal (${if (kcalDelta >= 0) "$kcalDelta kcal remaining" else "${-kcalDelta} kcal over target"}) with ${totalProtein}g protein, ${totalCarbs}g carbs, ${totalFat}g fat.",
                        if (proteinDelta > 0) "Use Smart Fridge to build a ${min(650, max(300, kcalDelta))} kcal meal with ~${min(45, proteinDelta)}g protein."
                        else "Protein target hit! Focus on fiber and hydration for your final meal."
                    )
                }
            }
        )

        val isStrictlyLocal = rawResult.source != ExecutionSource.CLOUD_GEMINI_FLASH
        return HybridResult(
            data = CoachInsight(
                headline = rawResult.data.first,
                summary = rawResult.data.second,
                actionTip = rawResult.data.third,
                privacyVerified = isStrictlyLocal,
                source = rawResult.source,
                latencyMs = rawResult.latencyMs,
                generatedAt = System.currentTimeMillis()
            ),
            source = rawResult.source,
            latencyMs = rawResult.latencyMs,
            tokensSavedEstimate = rawResult.tokensSavedEstimate,
            detail = rawResult.detail
        )
    }
}
