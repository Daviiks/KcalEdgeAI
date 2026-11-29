package dev.hybridai.kcaledge.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.BrightnessAuto
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.Kitchen
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.Memory
import androidx.compose.material.icons.rounded.RestaurantMenu
import androidx.compose.material.icons.rounded.Security
import androidx.compose.material.icons.rounded.Wifi
import androidx.compose.material.icons.rounded.WifiOff
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.hybridai.kcaledge.data.CoachInsight
import dev.hybridai.kcaledge.data.DeviceAiStatus
import dev.hybridai.kcaledge.data.DiaryEntry
import dev.hybridai.kcaledge.data.ExecutionSource
import dev.hybridai.kcaledge.data.FoodCatalogItem
import dev.hybridai.kcaledge.data.FridgeItem
import dev.hybridai.kcaledge.data.InferenceModeSetting
import dev.hybridai.kcaledge.data.LocalFoodCatalog
import dev.hybridai.kcaledge.data.MealType
import dev.hybridai.kcaledge.data.ParsedFoodItem
import dev.hybridai.kcaledge.data.RecipeSuggestion
import dev.hybridai.kcaledge.data.TelemetryEvent
import dev.hybridai.kcaledge.data.ThemeModeSetting
import dev.hybridai.kcaledge.ui.theme.EdgeAmber
import dev.hybridai.kcaledge.ui.theme.EdgeIndigo
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun KcalEdgeDashboard(
    deviceStatus: DeviceAiStatus,
    themeMode: ThemeModeSetting,
    inferenceMode: InferenceModeSetting,
    simulateOffline: Boolean,
    syncRoomCode: String,
    isCloudSynced: Boolean,
    dailyCalorieGoal: Int,
    diaryEntries: List<DiaryEntry>,
    fridgeItems: List<FridgeItem>,
    parsedMealItems: List<ParsedFoodItem>,
    parsedSource: ExecutionSource?,
    parsedLatencyMs: Long?,
    isParsingMeal: Boolean,
    recipes: List<RecipeSuggestion>,
    recipeSource: ExecutionSource?,
    recipeLatencyMs: Long?,
    isGeneratingRecipes: Boolean,
    savedRecipes: List<RecipeSuggestion>,
    coachInsight: CoachInsight?,
    isAnalyzingCoach: Boolean,
    telemetryLog: List<TelemetryEvent>,
    catalog: LocalFoodCatalog,
    onChangeThemeMode: (ThemeModeSetting) -> Unit,
    onChangeMode: (InferenceModeSetting) -> Unit,
    onUpdateDailyCalorieGoal: (Int) -> Unit = {},
    onToggleOffline: () -> Unit,
    onLoadDemoDay: () -> Unit,
    onUpdateSyncRoom: (String) -> Unit,
    onLiveMealTextChange: (String, MealType) -> Unit,
    onLogParsedMealItems: () -> Unit,
    onPickMealPhoto: (MealType) -> Unit,
    onAddCatalogFood: (FoodCatalogItem, MealType) -> Unit,
    onDeleteDiaryEntry: (String) -> Unit,
    onAddFridgeItem: (String, String, Int, Int) -> Unit,
    onUpdateFridgeItemGrams: (String, Int) -> Unit,
    onDeleteFridgeItem: (String) -> Unit,
    onPickFridgePhoto: () -> Unit,
    onGenerateRecipes: (List<FridgeItem>, String) -> Unit,
    onToggleSaveRecipe: (RecipeSuggestion) -> Unit,
    onLogRecipeToDiary: (RecipeSuggestion, MealType) -> Unit,
    onAnalyzeCoach: (String, Boolean) -> Unit
) {
    var selectedTab by remember { mutableIntStateOf(0) }
    var showSyncDialog by remember { mutableStateOf(false) }

    val totalCalories = diaryEntries.sumOf { it.calories }
    val totalProtein = diaryEntries.sumOf { it.protein }.roundToInt()
    val totalCarbs = diaryEntries.sumOf { it.carbs }.roundToInt()
    val totalFat = diaryEntries.sumOf { it.fat }.roundToInt()

    val remainingKcal = (dailyCalorieGoal - totalCalories).coerceAtLeast(0)
    val remainingProtein = (140 - totalProtein).coerceAtLeast(0)

    val latestEvent = telemetryLog.firstOrNull()
    val activeSource = latestEvent?.sourceUsed
        ?: if (deviceStatus.aiCoreAvailable) ExecutionSource.ON_DEVICE_NANO else ExecutionSource.LOCAL_CATALOG_EDGE

    Scaffold(
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background
                ),
                title = {
                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Rounded.Bolt,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(Modifier.width(6.dp))
                            Text(
                                text = "KcalEdge AI",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.ExtraBold
                            )
                        }
                        SourceBadgePill(
                            source = activeSource,
                            latencyMs = latestEvent?.latencyMs,
                            onClick = { selectedTab = 4 }
                        )
                    }
                },
                actions = {
                    IconButton(
                        onClick = {
                            val next = when (themeMode) {
                                ThemeModeSetting.SYSTEM -> ThemeModeSetting.LIGHT
                                ThemeModeSetting.LIGHT -> ThemeModeSetting.DARK
                                ThemeModeSetting.DARK -> ThemeModeSetting.SYSTEM
                            }
                            onChangeThemeMode(next)
                        }
                    ) {
                        Icon(
                            imageVector = when (themeMode) {
                                ThemeModeSetting.SYSTEM -> Icons.Rounded.BrightnessAuto
                                ThemeModeSetting.LIGHT -> Icons.Rounded.LightMode
                                ThemeModeSetting.DARK -> Icons.Rounded.DarkMode
                            },
                            contentDescription = "Theme: ${themeMode.label}",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    IconButton(onClick = onToggleOffline) {
                        Icon(
                            imageVector = if (simulateOffline) Icons.Rounded.WifiOff else Icons.Rounded.Wifi,
                            contentDescription = "Toggle Offline Mode",
                            tint = if (simulateOffline) EdgeAmber else MaterialTheme.colorScheme.primary
                        )
                    }
                    IconButton(onClick = { showSyncDialog = true }) {
                        Icon(
                            imageVector = Icons.Rounded.Link,
                            contentDescription = "Pair Device",
                            tint = if (syncRoomCode.isNotBlank()) EdgeIndigo else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    TextButton(onClick = onLoadDemoDay) {
                        Text("Demo", fontWeight = FontWeight.Bold)
                    }
                }
            )
        },
        bottomBar = {
            NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                val tabs = listOf(
                    Triple("Diary", Icons.Rounded.RestaurantMenu, 0),
                    Triple("Fridge", Icons.Rounded.Kitchen, 1),
                    Triple("Recipes", Icons.AutoMirrored.Rounded.MenuBook, 2),
                    Triple("Coach", Icons.Rounded.Security, 3),
                    Triple("Engine", Icons.Rounded.Memory, 4)
                )
                tabs.forEach { (label, icon, idx) ->
                    NavigationBarItem(
                        selected = selectedTab == idx,
                        onClick = { selectedTab = idx },
                        icon = { Icon(icon, contentDescription = label) },
                        label = { Text(label, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    )
                }
            }
        }
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            when (selectedTab) {
                0 -> DiaryAndLiveTab(
                    totalCalories = totalCalories,
                    dailyCalorieGoal = dailyCalorieGoal,
                    totalProtein = totalProtein,
                    totalCarbs = totalCarbs,
                    totalFat = totalFat,
                    diaryEntries = diaryEntries,
                    parsedItems = parsedMealItems,
                    parsedSource = parsedSource,
                    parsedLatencyMs = parsedLatencyMs,
                    isParsing = isParsingMeal,
                    catalog = catalog,
                    onUpdateDailyCalorieGoal = onUpdateDailyCalorieGoal,
                    onLoadDemoDay = onLoadDemoDay,
                    onLiveMealTextChange = onLiveMealTextChange,
                    onLogParsed = onLogParsedMealItems,
                    onPickMealPhoto = onPickMealPhoto,
                    onAddCatalogFood = onAddCatalogFood,
                    onDeleteEntry = onDeleteDiaryEntry
                )

                1 -> FridgeTab(
                    fridgeItems = fridgeItems,
                    onAddFridgeItem = onAddFridgeItem,
                    onUpdateFridgeItemGrams = onUpdateFridgeItemGrams,
                    onDeleteFridgeItem = onDeleteFridgeItem,
                    onPickFridgePhoto = onPickFridgePhoto,
                    onCookInAiChef = { selectedTab = 2 }
                )

                2 -> RecipesTab(
                    fridgeItems = fridgeItems,
                    remainingCalories = remainingKcal,
                    remainingProtein = remainingProtein,
                    recipes = recipes,
                    savedRecipes = savedRecipes,
                    curatedRecipes = remember(catalog) { catalog.buildCuratedRecipes() },
                    recipeSource = recipeSource,
                    recipeLatencyMs = recipeLatencyMs,
                    isGenerating = isGeneratingRecipes,
                    onGenerateRecipes = onGenerateRecipes,
                    onToggleSaveRecipe = onToggleSaveRecipe,
                    onLogRecipeToDiary = onLogRecipeToDiary
                )

                3 -> PrivacyCoachTab(
                    insight = coachInsight,
                    isLoading = isAnalyzingCoach,
                    aiCoreAvailable = deviceStatus.aiCoreAvailable,
                    onAnalyze = onAnalyzeCoach
                )

                4 -> TelemetryTab(
                    deviceStatus = deviceStatus,
                    themeMode = themeMode,
                    inferenceMode = inferenceMode,
                    simulateOffline = simulateOffline,
                    isCloudSynced = isCloudSynced,
                    syncRoomCode = syncRoomCode,
                    telemetryLog = telemetryLog,
                    onChangeThemeMode = onChangeThemeMode,
                    onChangeMode = onChangeMode,
                    onToggleOffline = onToggleOffline,
                    onOpenSyncDialog = { showSyncDialog = true }
                )
            }
        }
    }

    if (showSyncDialog) {
        SyncRoomDialog(
            currentCode = syncRoomCode,
            onDismiss = { showSyncDialog = false },
            onSave = { code ->
                onUpdateSyncRoom(code)
                showSyncDialog = false
            }
        )
    }
}
