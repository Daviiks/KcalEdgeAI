package dev.hybridai.kcaledge.ui

import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.hybridai.kcaledge.data.ExecutionSource
import dev.hybridai.kcaledge.data.FridgeItem
import dev.hybridai.kcaledge.data.MealType
import dev.hybridai.kcaledge.data.RecipeSuggestion
import kotlinx.coroutines.delay

private val RECIPE_SWAP_CHIPS = listOf(
    "Use expiring items first",
    "Under 15 minutes",
    "Maximum protein focus",
    "Swap yogurt for avocado"
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun RecipesTab(
    fridgeItems: List<FridgeItem>,
    remainingCalories: Int,
    remainingProtein: Int,
    recipes: List<RecipeSuggestion>,
    savedRecipes: List<RecipeSuggestion>,
    curatedRecipes: List<RecipeSuggestion>,
    recipeSource: ExecutionSource?,
    recipeLatencyMs: Long?,
    isGenerating: Boolean,
    onGenerateRecipes: (List<FridgeItem>, String) -> Unit,
    onToggleSaveRecipe: (RecipeSuggestion) -> Unit,
    onLogRecipeToDiary: (RecipeSuggestion, MealType) -> Unit
) {
    var subTab by remember { mutableIntStateOf(0) }
    var swapNote by remember { mutableStateOf("") }
    var excludedIds by remember { mutableStateOf(setOf<String>()) }

    val sortedFridge = remember(fridgeItems) { fridgeItems.sortedBy { it.estimatedDaysLeft } }
    val selectedFridge = remember(sortedFridge, excludedIds) {
        sortedFridge.filterNot { it.id in excludedIds }
    }
    val savedIds = remember(savedRecipes) { savedRecipes.map { it.id }.toSet() }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        item {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                FilterChip(
                    selected = subTab == 0,
                    onClick = { subTab = 0 },
                    label = { Text("AI Chef") }
                )
                FilterChip(
                    selected = subTab == 1,
                    onClick = { subTab = 1 },
                    label = { Text("Saved (${savedRecipes.size})") }
                )
                FilterChip(
                    selected = subTab == 2,
                    onClick = { subTab = 2 },
                    label = { Text("Classics (${curatedRecipes.size})") }
                )
            }
        }

        when (subTab) {
            0 -> {
                item {
                    EdgeCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                                Spacer(Modifier.width(8.dp))
                                Text(
                                    text = "AI Chef Recipe Builder",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = "Budget target: ~${remainingCalories.coerceIn(250, 950)} kcal • ${remainingProtein.coerceIn(20, 75)}g+ protein left today.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.primary
                        )

                        Spacer(Modifier.height(10.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "Use Fridge Ingredients (${selectedFridge.size}/${sortedFridge.size})",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold
                            )
                            if (sortedFridge.isNotEmpty()) {
                                Row {
                                    TextButton(
                                        onClick = { excludedIds = emptySet() },
                                        contentPadding = PaddingValues(horizontal = 6.dp, vertical = 0.dp)
                                    ) {
                                        Text("All", style = MaterialTheme.typography.labelSmall)
                                    }
                                    TextButton(
                                        onClick = {
                                            val nonExpiring = sortedFridge.filter { it.estimatedDaysLeft > 2 }.map { it.id }.toSet()
                                            excludedIds = if (nonExpiring.size == sortedFridge.size) emptySet() else nonExpiring
                                        },
                                        contentPadding = PaddingValues(horizontal = 6.dp, vertical = 0.dp)
                                    ) {
                                        Text("Expiring", style = MaterialTheme.typography.labelSmall)
                                    }
                                    TextButton(
                                        onClick = { excludedIds = sortedFridge.map { it.id }.toSet() },
                                        contentPadding = PaddingValues(horizontal = 6.dp, vertical = 0.dp)
                                    ) {
                                        Text("None", style = MaterialTheme.typography.labelSmall)
                                    }
                                }
                            }
                        }

                        if (sortedFridge.isEmpty()) {
                            Text(
                                text = "Fridge is empty. AI Chef will use high-protein defaults or add items in Fridge tab.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        } else {
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                sortedFridge.forEach { item ->
                                    val included = item.id !in excludedIds
                                    val label = if (item.estimatedDaysLeft <= 2) {
                                        "${item.name} (${item.estimatedDaysLeft}d)"
                                    } else {
                                        "${item.name} (${item.grams}g)"
                                    }
                                    FilterChip(
                                        selected = included,
                                        onClick = {
                                            excludedIds = if (included) excludedIds + item.id else excludedIds - item.id
                                        },
                                        label = { Text(label, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                                    )
                                }
                            }
                        }

                        Spacer(Modifier.height(8.dp))
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            RECIPE_SWAP_CHIPS.forEach { chip ->
                                FilterChip(
                                    selected = swapNote == chip,
                                    onClick = { swapNote = if (swapNote == chip) "" else chip },
                                    label = { Text(chip, style = MaterialTheme.typography.labelSmall) }
                                )
                            }
                        }

                        Spacer(Modifier.height(8.dp))
                        OutlinedTextField(
                            value = swapNote,
                            onValueChange = { swapNote = it },
                            placeholder = { Text("Type custom ingredients or rules (e.g. chicken, potato)") },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true
                        )

                        Spacer(Modifier.height(10.dp))
                        Button(
                            onClick = { onGenerateRecipes(selectedFridge, swapNote) },
                            enabled = !isGenerating,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            if (isGenerating) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(16.dp),
                                    strokeWidth = 2.dp,
                                    color = MaterialTheme.colorScheme.onPrimary
                                )
                                Spacer(Modifier.width(8.dp))
                                Text("Generating Recipes...")
                            } else {
                                Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Generate Hybrid Recipes")
                            }
                        }
                    }
                }

                if (recipes.isNotEmpty()) {
                    recipeSource?.let { src ->
                        item { SourceBadgePill(source = src, latencyMs = recipeLatencyMs) }
                    }
                    items(recipes, key = { it.id }) { r ->
                        RecipeCard(
                            recipe = r,
                            isSaved = r.id in savedIds,
                            onToggleSave = { onToggleSaveRecipe(r) },
                            onLogToDiary = { mt -> onLogRecipeToDiary(r, mt) }
                        )
                    }
                } else {
                    item {
                        EdgeCard {
                            Text(
                                text = "Select ingredients above and tap Generate Hybrid Recipes, or browse Classics for offline zero-token meals.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }

            1 -> {
                if (savedRecipes.isEmpty()) {
                    item {
                        EdgeCard {
                            Text(
                                text = "No Saved Recipes Yet",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = "Tap the bookmark icon on any AI Chef or Classic recipe to keep it here permanently.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                } else {
                    items(savedRecipes, key = { "saved-${it.id}" }) { r ->
                        RecipeCard(
                            recipe = r,
                            isSaved = true,
                            onToggleSave = { onToggleSaveRecipe(r) },
                            onLogToDiary = { mt -> onLogRecipeToDiary(r, mt) }
                        )
                    }
                }
            }

            2 -> {
                item {
                    EdgeCard {
                        Text(
                            text = "Curated High-Protein Classics",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold
                        )
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = "0 cloud tokens, instant edge access offline. Bookmark favorites or log directly to Diary.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
                items(curatedRecipes, key = { it.id }) { r ->
                    RecipeCard(
                        recipe = r,
                        isSaved = r.id in savedIds,
                        onToggleSave = { onToggleSaveRecipe(r) },
                        onLogToDiary = { mt -> onLogRecipeToDiary(r, mt) }
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RecipeCard(
    recipe: RecipeSuggestion,
    isSaved: Boolean,
    onToggleSave: () -> Unit,
    onLogToDiary: (MealType) -> Unit
) {
    var logMealType by remember { mutableStateOf(MealType.DINNER) }
    var justLogged by remember { mutableStateOf(false) }

    LaunchedEffect(justLogged) {
        if (justLogged) {
            delay(2000)
            justLogged = false
        }
    }

    EdgeCard {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Top
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = recipe.title,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold
                )
                Spacer(Modifier.height(2.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Icon(
                        Icons.Rounded.Schedule,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(14.dp)
                    )
                    Text(
                        text = "${recipe.prepMinutes}m • ${recipe.calories} kcal • P ${recipe.protein}g • F ${recipe.fat}g • C ${recipe.carbs}g",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            }
            IconButton(
                onClick = onToggleSave,
                modifier = Modifier.size(32.dp)
            ) {
                Icon(
                    imageVector = if (isSaved) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                    contentDescription = if (isSaved) "Remove Bookmark" else "Save Recipe",
                    tint = if (isSaved) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }

        if (recipe.note.isNotBlank()) {
            Spacer(Modifier.height(4.dp))
            Text(
                text = recipe.note,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }

        Spacer(Modifier.height(6.dp))
        Text(
            text = "Ingredients: ${recipe.ingredientsUsed.joinToString(", ")}",
            style = MaterialTheme.typography.bodySmall
        )
        Spacer(Modifier.height(6.dp))
        recipe.steps.forEachIndexed { idx, step ->
            Text(
                text = "${idx + 1}. $step",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }

        Spacer(Modifier.height(10.dp))
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            MealType.entries.forEach { mt ->
                FilterChip(
                    selected = logMealType == mt,
                    onClick = { logMealType = mt },
                    label = { Text(mt.label, style = MaterialTheme.typography.labelSmall) }
                )
            }
        }
        Spacer(Modifier.height(6.dp))
        Button(
            onClick = {
                onLogToDiary(logMealType)
                justLogged = true
            },
            modifier = Modifier.fillMaxWidth()
        ) {
            Icon(
                imageVector = if (justLogged) Icons.Rounded.Check else Icons.Rounded.Add,
                contentDescription = null,
                modifier = Modifier.size(16.dp)
            )
            Spacer(Modifier.width(6.dp))
            Text(if (justLogged) "Logged to ${logMealType.label}" else "Log to ${logMealType.label}")
        }
    }
}
