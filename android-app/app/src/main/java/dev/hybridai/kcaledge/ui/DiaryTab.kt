package dev.hybridai.kcaledge.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.hybridai.kcaledge.data.DiaryEntry
import dev.hybridai.kcaledge.data.ExecutionSource
import dev.hybridai.kcaledge.data.FoodCatalogItem
import dev.hybridai.kcaledge.data.LocalFoodCatalog
import dev.hybridai.kcaledge.data.MealType
import dev.hybridai.kcaledge.data.ParsedFoodItem
import dev.hybridai.kcaledge.ui.theme.EdgeAmber
import dev.hybridai.kcaledge.ui.theme.EdgeEmerald
import dev.hybridai.kcaledge.ui.theme.EdgeSky
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

private data class GoalPreset(
    val label: String,
    val calories: Int,
    val protein: Int,
    val carbs: Int,
    val fat: Int
)

private val GOAL_PRESETS = listOf(
    GoalPreset("Fat Loss 1800", 1800, 145, 165, 60),
    GoalPreset("Maintenance 2150", 2150, 140, 230, 70),
    GoalPreset("Muscle Gain 2650", 2650, 175, 310, 80)
)

private val DIARY_SAMPLES = listOf(
    "2 boiled eggs, sourdough avocado toast",
    "180g chicken breast, 150g rice, broccoli",
    "200g Greek yogurt with blueberries"
)

private val CATALOG_CATEGORIES = listOf("All", "Protein", "Dairy", "Grains", "Vegetables", "Fruits")

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun DiaryAndLiveTab(
    totalCalories: Int,
    dailyCalorieGoal: Int,
    totalProtein: Int,
    totalCarbs: Int,
    totalFat: Int,
    diaryEntries: List<DiaryEntry>,
    parsedItems: List<ParsedFoodItem>,
    parsedSource: ExecutionSource?,
    parsedLatencyMs: Long?,
    isParsing: Boolean,
    catalog: LocalFoodCatalog,
    onUpdateDailyCalorieGoal: (Int) -> Unit,
    onLoadDemoDay: () -> Unit,
    onLiveMealTextChange: (String, MealType) -> Unit,
    onLogParsed: () -> Unit,
    onPickMealPhoto: (MealType) -> Unit,
    onAddCatalogFood: (FoodCatalogItem, MealType) -> Unit,
    onDeleteEntry: (String) -> Unit
) {
    var proteinGoal by remember { mutableIntStateOf(140) }
    var carbsGoal by remember { mutableIntStateOf(230) }
    var fatGoal by remember { mutableIntStateOf(70) }

    var editingGoals by remember { mutableStateOf(false) }
    var draftKcal by remember(dailyCalorieGoal) { mutableStateOf(dailyCalorieGoal.toString()) }
    var draftProtein by remember(proteinGoal) { mutableStateOf(proteinGoal.toString()) }
    var draftCarbs by remember(carbsGoal) { mutableStateOf(carbsGoal.toString()) }
    var draftFat by remember(fatGoal) { mutableStateOf(fatGoal.toString()) }

    var inputMode by remember { mutableIntStateOf(0) } // 0 = AI Natural Input, 1 = Food Catalog
    var selectedMealType by remember { mutableStateOf(MealType.LUNCH) }
    var mealText by remember { mutableStateOf("") }
    var catalogSearch by remember { mutableStateOf("") }
    var catalogCategory by remember { mutableStateOf("All") }

    LaunchedEffect(mealText, selectedMealType, inputMode) {
        if (inputMode != 0) return@LaunchedEffect
        if (mealText.trim().length >= 4) {
            delay(450)
            onLiveMealTextChange(mealText.trim(), selectedMealType)
        } else if (mealText.isBlank()) {
            onLiveMealTextChange("", selectedMealType)
        }
    }

    val filteredCatalog = remember(catalogSearch, catalogCategory, catalog) {
        val base = if (catalogSearch.trim().isEmpty()) catalog.items else catalog.search(catalogSearch, 75)
        val byCat = if (catalogCategory == "All") base
        else base.filter { it.category.equals(catalogCategory, ignoreCase = true) }
        byCat.take(8)
    }

    val groupedEntries = remember(diaryEntries) {
        MealType.entries.associateWith { mt -> diaryEntries.filter { it.mealType == mt } }
    }

    val remainingKcal = (dailyCalorieGoal - totalCalories).coerceAtLeast(0)
    val overKcal = (totalCalories - dailyCalorieGoal).coerceAtLeast(0)

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        // Tier 1: Daily Nutrition Overview Hero Card (Calorie Ring + Macros + Inline Target Editor)
        item {
            EdgeCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Daily Nutrition Overview",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = if (overKcal > 0) "$overKcal kcal over daily target"
                            else "$remainingKcal kcal remaining for today",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (diaryEntries.isEmpty()) {
                            TextButton(onClick = onLoadDemoDay) {
                                Text("Load Demo", style = MaterialTheme.typography.labelMedium)
                            }
                        }
                        OutlinedButton(
                            onClick = { editingGoals = !editingGoals },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                        ) {
                            Icon(Icons.Rounded.Tune, contentDescription = null, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Edit Targets", style = MaterialTheme.typography.labelSmall)
                        }
                    }
                }

                if (editingGoals) {
                    Spacer(Modifier.height(10.dp))
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                GOAL_PRESETS.forEach { p ->
                                    FilterChip(
                                        selected = draftKcal == p.calories.toString(),
                                        onClick = {
                                            draftKcal = p.calories.toString()
                                            draftProtein = p.protein.toString()
                                            draftCarbs = p.carbs.toString()
                                            draftFat = p.fat.toString()
                                        },
                                        label = { Text(p.label, style = MaterialTheme.typography.labelSmall) }
                                    )
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                GoalNumberField("kcal", draftKcal, { draftKcal = it }, Modifier.weight(1f))
                                GoalNumberField("P (g)", draftProtein, { draftProtein = it }, Modifier.weight(1f))
                                GoalNumberField("C (g)", draftCarbs, { draftCarbs = it }, Modifier.weight(1f))
                                GoalNumberField("F (g)", draftFat, { draftFat = it }, Modifier.weight(1f))
                            }
                            Button(
                                onClick = {
                                    val k = (draftKcal.toIntOrNull() ?: 2150).coerceIn(1000, 6000)
                                    proteinGoal = (draftProtein.toIntOrNull() ?: 140).coerceIn(30, 400)
                                    carbsGoal = (draftCarbs.toIntOrNull() ?: 230).coerceIn(20, 700)
                                    fatGoal = (draftFat.toIntOrNull() ?: 70).coerceIn(20, 300)
                                    onUpdateDailyCalorieGoal(k)
                                    editingGoals = false
                                },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text("Save Daily Targets")
                            }
                        }
                    }
                }

                Spacer(Modifier.height(14.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    val progress = (totalCalories.toFloat() / dailyCalorieGoal.coerceAtLeast(1)).coerceIn(0f, 1f)
                    val trackColor = MaterialTheme.colorScheme.surfaceVariant
                    val activeColor = MaterialTheme.colorScheme.primary
                    Box(contentAlignment = Alignment.Center, modifier = Modifier.size(96.dp)) {
                        Canvas(modifier = Modifier.fillMaxSize()) {
                            drawArc(
                                color = trackColor,
                                startAngle = 0f,
                                sweepAngle = 360f,
                                useCenter = false,
                                style = Stroke(width = 18f, cap = StrokeCap.Round)
                            )
                            drawArc(
                                color = activeColor,
                                startAngle = -90f,
                                sweepAngle = 360f * progress,
                                useCenter = false,
                                style = Stroke(width = 18f, cap = StrokeCap.Round)
                            )
                        }
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(
                                text = "$totalCalories",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.ExtraBold
                            )
                            Text(
                                text = "/ $dailyCalorieGoal",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }

                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        MacroBar("Protein", totalProtein, proteinGoal, EdgeEmerald)
                        MacroBar("Carbs", totalCarbs, carbsGoal, EdgeSky)
                        MacroBar("Fat", totalFat, fatGoal, EdgeAmber)
                    }
                }
            }
        }

        // Tier 2: Unified AI Natural Input / Food Catalog (75) Card
        item {
            EdgeCard {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    FilterChip(
                        selected = inputMode == 0,
                        onClick = { inputMode = 0 },
                        leadingIcon = { Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(15.dp)) },
                        label = { Text("AI Natural Input") }
                    )
                    FilterChip(
                        selected = inputMode == 1,
                        onClick = { inputMode = 1 },
                        leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, modifier = Modifier.size(15.dp)) },
                        label = { Text("Food Catalog (75)") }
                    )
                }

                Spacer(Modifier.height(6.dp))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    MealType.entries.forEach { mt ->
                        FilterChip(
                            selected = selectedMealType == mt,
                            onClick = { selectedMealType = mt },
                            label = { Text(mt.label, style = MaterialTheme.typography.labelSmall) }
                        )
                    }
                }

                Spacer(Modifier.height(8.dp))
                if (inputMode == 0) {
                    OutlinedTextField(
                        value = mealText,
                        onValueChange = { mealText = it },
                        placeholder = { Text("Log to ${selectedMealType.label}: e.g. 2 boiled eggs, toast") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        trailingIcon = {
                            if (isParsing) {
                                CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                            }
                        }
                    )

                    Spacer(Modifier.height(8.dp))
                    OutlinedButton(
                        onClick = { onPickMealPhoto(selectedMealType) },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Rounded.CameraAlt, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Scan Meal Photo (Cloud Vision)")
                    }

                    Spacer(Modifier.height(6.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        DIARY_SAMPLES.forEach { sample ->
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier.clickable { mealText = sample }
                            ) {
                                Text(
                                    text = sample,
                                    style = MaterialTheme.typography.labelSmall,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp)
                                )
                            }
                        }
                    }

                    if (parsedItems.isNotEmpty()) {
                        Spacer(Modifier.height(10.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            parsedSource?.let {
                                SourceBadgePill(source = it, latencyMs = parsedLatencyMs)
                            }
                            Button(
                                onClick = {
                                    onLogParsed()
                                    mealText = ""
                                },
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                            ) {
                                Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Add ${parsedItems.sumOf { it.calories }} kcal")
                            }
                        }
                        Spacer(Modifier.height(8.dp))
                        parsedItems.forEach { item ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 4.dp),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(item.name, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium)
                                    Text(
                                        "${item.grams}g • P ${item.protein}g • F ${item.fat}g • C ${item.carbs}g",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                Text(
                                    "${item.calories} kcal",
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.primary
                                )
                            }
                        }
                    }
                } else {
                    OutlinedTextField(
                        value = catalogSearch,
                        onValueChange = { catalogSearch = it },
                        placeholder = { Text("Search 75 offline catalog foods (0 DB reads)") },
                        leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true
                    )
                    Spacer(Modifier.height(6.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        CATALOG_CATEGORIES.forEach { cat ->
                            FilterChip(
                                selected = catalogCategory == cat,
                                onClick = { catalogCategory = cat },
                                label = { Text(cat, style = MaterialTheme.typography.labelSmall) }
                            )
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                    filteredCatalog.forEach { food ->
                        val preview = catalog.scaleFood(food, food.defaultGrams, selectedMealType)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .clickable { onAddCatalogFood(food, selectedMealType) }
                                .padding(vertical = 8.dp, horizontal = 6.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(food.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                                Text(
                                    "${food.defaultGrams}g • ${preview.calories} kcal • ${preview.protein}g P",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Icon(Icons.Rounded.Add, contentDescription = "Add", tint = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
            }
        }

        // Tier 3: Meal-Grouped Diary Cards (Breakfast, Lunch, Dinner, Snack)
        item {
            Text(
                text = "Synced Diary (${diaryEntries.size}/30)",
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }

        if (diaryEntries.isEmpty()) {
            item {
                EdgeCard {
                    Text(
                        text = "No meals logged yet. Parse a meal above or load a realistic sample day.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(8.dp))
                    Button(onClick = onLoadDemoDay, modifier = Modifier.fillMaxWidth()) {
                        Text("Load Sample Day")
                    }
                }
            }
        } else {
            items(MealType.entries, key = { it.wireValue }) { mealType ->
                val sectionItems = groupedEntries[mealType].orEmpty()
                val sectionKcal = sectionItems.sumOf { it.calories }
                EdgeCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "${mealType.label} (${sectionItems.size})",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "$sectionKcal kcal",
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                            color = if (sectionKcal > 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }

                    if (sectionItems.isEmpty()) {
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = "No items logged for ${mealType.label.lowercase()}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    } else {
                        Spacer(Modifier.height(8.dp))
                        sectionItems.forEachIndexed { idx, entry ->
                            if (idx > 0) {
                                HorizontalDivider(
                                    modifier = Modifier.padding(vertical = 6.dp),
                                    color = MaterialTheme.colorScheme.outlineVariant
                                )
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(3.dp)
                                ) {
                                    SourceBadgePill(source = entry.source, latencyMs = entry.latencyMs)
                                    Text(
                                        text = entry.name,
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "${entry.grams}g • P ${entry.protein.roundToInt()}g • F ${entry.fat.roundToInt()}g • C ${entry.carbs.roundToInt()}g",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(
                                        text = "${entry.calories} kcal",
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.Bold,
                                        color = MaterialTheme.colorScheme.primary
                                    )
                                    IconButton(
                                        onClick = { onDeleteEntry(entry.id) },
                                        modifier = Modifier.size(32.dp)
                                    ) {
                                        Icon(
                                            Icons.Rounded.DeleteOutline,
                                            contentDescription = "Delete",
                                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.size(18.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun GoalNumberField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    OutlinedTextField(
        value = value,
        onValueChange = { raw -> onValueChange(raw.filter { it.isDigit() }.take(4)) },
        label = { Text(label, maxLines = 1) },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        singleLine = true,
        modifier = modifier
    )
}
