package dev.hybridai.kcaledge

import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import dev.hybridai.kcaledge.ai.HybridAiService
import dev.hybridai.kcaledge.data.CoachInsight
import dev.hybridai.kcaledge.data.DiaryEntry
import dev.hybridai.kcaledge.data.ExecutionSource
import dev.hybridai.kcaledge.data.FirestoreSyncRepository
import dev.hybridai.kcaledge.data.FridgeItem
import dev.hybridai.kcaledge.data.InferenceModeSetting
import dev.hybridai.kcaledge.data.LocalFoodCatalog
import dev.hybridai.kcaledge.data.MealType
import dev.hybridai.kcaledge.data.ParsedFoodItem
import dev.hybridai.kcaledge.data.RecipeSuggestion
import dev.hybridai.kcaledge.data.TelemetryEvent
import dev.hybridai.kcaledge.data.ThemeModeSetting
import dev.hybridai.kcaledge.ui.KcalEdgeDashboard
import dev.hybridai.kcaledge.ui.theme.KcalEdgeTheme
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val catalog = LocalFoodCatalog(applicationContext)
        val syncRepo = FirestoreSyncRepository(applicationContext)
        val aiService = HybridAiService(applicationContext, catalog, syncRepo)

        setContent {
            var themeMode by remember { mutableStateOf(syncRepo.loadThemeMode()) }
            val isDark = when (themeMode) {
                ThemeModeSetting.SYSTEM -> isSystemInDarkTheme()
                ThemeModeSetting.DARK -> true
                ThemeModeSetting.LIGHT -> false
            }

            KcalEdgeTheme(darkTheme = isDark) {
                val scope = rememberCoroutineScope()

                val diaryEntries by syncRepo.diaryEntries.collectAsState()
                val fridgeItems by syncRepo.fridgeItems.collectAsState()
                val syncRoomCode by syncRepo.syncRoomCode.collectAsState()
                val isCloudSynced by syncRepo.isCloudSynced.collectAsState()
                val remoteConfigSynced by syncRepo.remoteConfigSynced.collectAsState()

                var inferenceMode by remember { mutableStateOf(InferenceModeSetting.PREFER_ON_DEVICE) }
                var simulateOffline by remember { mutableStateOf(false) }
                var dailyCalorieGoal by remember { mutableIntStateOf(2150) }

                var parsedMealItems by remember { mutableStateOf<List<ParsedFoodItem>>(emptyList()) }
                var parsedSource by remember { mutableStateOf<ExecutionSource?>(null) }
                var parsedLatencyMs by remember { mutableStateOf<Long?>(null) }
                var isParsingMeal by remember { mutableStateOf(false) }

                var recipes by remember { mutableStateOf(syncRepo.loadLastAiRecipes()) }
                var recipeSource by remember { mutableStateOf<ExecutionSource?>(null) }
                var recipeLatencyMs by remember { mutableStateOf<Long?>(null) }
                var isGeneratingRecipes by remember { mutableStateOf(false) }
                var savedRecipes by remember { mutableStateOf(syncRepo.loadSavedRecipes()) }

                var coachInsight by remember { mutableStateOf<CoachInsight?>(null) }
                var isAnalyzingCoach by remember { mutableStateOf(false) }

                var telemetryLog by remember { mutableStateOf<List<TelemetryEvent>>(emptyList()) }

                var pendingPhotoTarget by remember { mutableStateOf("meal") }
                var pendingMealType by remember { mutableStateOf(MealType.LUNCH) }

                LaunchedEffect(Unit) {
                    val (mode, goal) = syncRepo.initializeSession()
                    inferenceMode = mode
                    dailyCalorieGoal = goal
                }

                fun recordEvent(
                    task: String,
                    source: ExecutionSource,
                    latencyMs: Long,
                    tokensSaved: Int,
                    detail: String
                ) {
                    val ev = TelemetryEvent(
                        id = "tel-${System.currentTimeMillis()}",
                        task = task,
                        modeRequested = inferenceMode,
                        sourceUsed = source,
                        latencyMs = latencyMs,
                        tokensSavedEstimate = tokensSaved,
                        detail = detail,
                        timestamp = System.currentTimeMillis()
                    )
                    telemetryLog = (listOf(ev) + telemetryLog).take(25)
                }

                val photoPicker = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.PickVisualMedia()
                ) { uri: Uri? ->
                    if (uri == null) return@rememberLauncherForActivityResult
                    val bitmap = decodeScaledBitmap(uri) ?: return@rememberLauncherForActivityResult

                    scope.launch {
                        if (pendingPhotoTarget == "meal") {
                            isParsingMeal = true
                            val res = aiService.analyzeMealPhoto(bitmap, pendingMealType, simulateOffline)
                            parsedMealItems = res.data
                            parsedSource = res.source
                            parsedLatencyMs = res.latencyMs
                            isParsingMeal = false
                            recordEvent("image_vision", res.source, res.latencyMs, res.tokensSavedEstimate, res.detail)
                        } else {
                            val res = aiService.analyzeFridgePhoto(bitmap, simulateOffline)
                            res.data.forEach { syncRepo.addFridgeItem(it) }
                            recordEvent("fridge_vision", res.source, res.latencyMs, res.tokensSavedEstimate, res.detail)
                        }
                    }
                }

                val deviceStatus = remember(remoteConfigSynced) {
                    aiService.inspectDeviceCapabilities(remoteConfigSynced)
                }

                KcalEdgeDashboard(
                    deviceStatus = deviceStatus,
                    themeMode = themeMode,
                    inferenceMode = inferenceMode,
                    simulateOffline = simulateOffline,
                    syncRoomCode = syncRoomCode,
                    isCloudSynced = isCloudSynced,
                    dailyCalorieGoal = dailyCalorieGoal,
                    diaryEntries = diaryEntries,
                    fridgeItems = fridgeItems,
                    parsedMealItems = parsedMealItems,
                    parsedSource = parsedSource,
                    parsedLatencyMs = parsedLatencyMs,
                    isParsingMeal = isParsingMeal,
                    recipes = recipes,
                    recipeSource = recipeSource,
                    recipeLatencyMs = recipeLatencyMs,
                    isGeneratingRecipes = isGeneratingRecipes,
                    savedRecipes = savedRecipes,
                    coachInsight = coachInsight,
                    isAnalyzingCoach = isAnalyzingCoach,
                    telemetryLog = telemetryLog,
                    catalog = catalog,
                    onChangeThemeMode = { next ->
                        themeMode = next
                        syncRepo.saveThemeMode(next)
                    },
                    onChangeMode = { inferenceMode = it },
                    onUpdateDailyCalorieGoal = { dailyCalorieGoal = it },
                    onToggleOffline = { simulateOffline = !simulateOffline },
                    onLoadDemoDay = {
                        scope.launch {
                            syncRepo.seedDemoDay(
                                catalog.buildDemoDayDiary(),
                                catalog.buildDemoFridgeItems()
                            )
                        }
                    },
                    onUpdateSyncRoom = { syncRepo.updateSyncRoomCode(it) },
                    onLiveMealTextChange = { text, mt ->
                        if (text.isBlank()) {
                            parsedMealItems = emptyList()
                            parsedSource = null
                            parsedLatencyMs = null
                        } else {
                            scope.launch {
                                isParsingMeal = true
                                val res = aiService.parseLiveMealText(text, mt, inferenceMode, simulateOffline)
                                parsedMealItems = res.data
                                parsedSource = res.source
                                parsedLatencyMs = res.latencyMs
                                isParsingMeal = false
                                recordEvent("live_macro_parse", res.source, res.latencyMs, res.tokensSavedEstimate, res.detail)
                            }
                        }
                    },
                    onLogParsedMealItems = {
                        scope.launch {
                            val src = parsedSource ?: ExecutionSource.LOCAL_CATALOG_EDGE
                            val lat = parsedLatencyMs ?: 20L
                            parsedMealItems.forEachIndexed { idx, item ->
                                syncRepo.addDiaryEntry(
                                    DiaryEntry(
                                        id = "local-${System.currentTimeMillis()}-$idx",
                                        name = item.name,
                                        mealType = item.mealType,
                                        grams = item.grams,
                                        calories = item.calories,
                                        protein = item.protein,
                                        fat = item.fat,
                                        carbs = item.carbs,
                                        source = src,
                                        latencyMs = lat,
                                        createdAt = System.currentTimeMillis() + idx
                                    )
                                )
                            }
                            parsedMealItems = emptyList()
                        }
                    },
                    onPickMealPhoto = { mt ->
                        pendingPhotoTarget = "meal"
                        pendingMealType = mt
                        photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                    },
                    onAddCatalogFood = { food, mt ->
                        scope.launch {
                            val scaled = catalog.scaleFood(food, food.defaultGrams, mt)
                            syncRepo.addDiaryEntry(
                                DiaryEntry(
                                    id = "local-${System.currentTimeMillis()}",
                                    name = scaled.name,
                                    mealType = mt,
                                    grams = scaled.grams,
                                    calories = scaled.calories,
                                    protein = scaled.protein,
                                    fat = scaled.fat,
                                    carbs = scaled.carbs,
                                    source = ExecutionSource.LOCAL_CATALOG_EDGE,
                                    latencyMs = 4L,
                                    createdAt = System.currentTimeMillis()
                                )
                            )
                        }
                    },
                    onDeleteDiaryEntry = { id -> scope.launch { syncRepo.deleteDiaryEntry(id) } },
                    onAddFridgeItem = { name, category, grams, daysLeft ->
                        scope.launch {
                            syncRepo.addFridgeItem(
                                FridgeItem(
                                    id = "local-f-${System.currentTimeMillis()}",
                                    name = name,
                                    category = category,
                                    grams = grams,
                                    estimatedDaysLeft = daysLeft,
                                    source = ExecutionSource.LOCAL_CATALOG_EDGE,
                                    createdAt = System.currentTimeMillis()
                                )
                            )
                        }
                    },
                    onUpdateFridgeItemGrams = { id, newGrams ->
                        scope.launch { syncRepo.updateFridgeItemGrams(id, newGrams) }
                    },
                    onDeleteFridgeItem = { id -> scope.launch { syncRepo.deleteFridgeItem(id) } },
                    onPickFridgePhoto = {
                        pendingPhotoTarget = "fridge"
                        photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                    },
                    onGenerateRecipes = { selectedItems, swap ->
                        scope.launch {
                            isGeneratingRecipes = true
                            val totalKcal = diaryEntries.sumOf { it.calories }
                            val totalProtein = diaryEntries.sumOf { it.protein }.toInt()
                            val res = aiService.generateFridgeRecipes(
                                fridgeItems = selectedItems,
                                remainingCalories = (dailyCalorieGoal - totalKcal).coerceAtLeast(250),
                                remainingProtein = (140 - totalProtein).coerceAtLeast(20),
                                swapInstruction = swap,
                                mode = inferenceMode,
                                simulateOffline = simulateOffline
                            )
                            recipes = res.data
                            syncRepo.saveLastAiRecipes(res.data)
                            recipeSource = res.source
                            recipeLatencyMs = res.latencyMs
                            isGeneratingRecipes = false
                            recordEvent("recipe_gen", res.source, res.latencyMs, res.tokensSavedEstimate, res.detail)
                        }
                    },
                    onToggleSaveRecipe = { recipe ->
                        val exists = savedRecipes.any { it.id == recipe.id }
                        val updated = if (exists) {
                            savedRecipes.filterNot { it.id == recipe.id }
                        } else {
                            listOf(recipe) + savedRecipes
                        }
                        savedRecipes = updated
                        syncRepo.saveSavedRecipes(updated)
                    },
                    onLogRecipeToDiary = { recipe, mealType ->
                        scope.launch {
                            val src = if (recipe.id.startsWith("curated-")) {
                                ExecutionSource.LOCAL_CATALOG_EDGE
                            } else {
                                recipeSource ?: ExecutionSource.LOCAL_CATALOG_EDGE
                            }
                            val lat = recipeLatencyMs ?: 5L
                            syncRepo.addDiaryEntry(
                                DiaryEntry(
                                    id = "local-rec-${System.currentTimeMillis()}",
                                    name = recipe.title,
                                    mealType = mealType,
                                    grams = 350,
                                    calories = recipe.calories,
                                    protein = recipe.protein.toDouble(),
                                    fat = recipe.fat.toDouble(),
                                    carbs = recipe.carbs.toDouble(),
                                    source = src,
                                    latencyMs = lat,
                                    createdAt = System.currentTimeMillis()
                                )
                            )
                        }
                    },
                    onAnalyzeCoach = { q, allowCloud ->
                        scope.launch {
                            isAnalyzingCoach = true
                            val res = aiService.generatePrivacyCoachInsight(
                                diaryEntries = diaryEntries,
                                goalKcal = dailyCalorieGoal,
                                goalProtein = 140,
                                question = q,
                                allowCloudFallback = allowCloud,
                                simulateOffline = simulateOffline
                            )
                            coachInsight = res.data
                            isAnalyzingCoach = false
                            recordEvent("privacy_coach", res.source, res.latencyMs, res.tokensSavedEstimate, res.detail)
                        }
                    }
                )
            }
        }
    }

    private fun decodeScaledBitmap(uri: Uri): Bitmap? {
        return runCatching {
            val source = ImageDecoder.createSource(contentResolver, uri)
            ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
                val maxSide = 1024f
                val scale = maxOf(info.size.width / maxSide, info.size.height / maxSide, 1f)
                decoder.setTargetSize(
                    (info.size.width / scale).toInt().coerceAtLeast(1),
                    (info.size.height / scale).toInt().coerceAtLeast(1)
                )
            }
        }.getOrNull()
    }
}
