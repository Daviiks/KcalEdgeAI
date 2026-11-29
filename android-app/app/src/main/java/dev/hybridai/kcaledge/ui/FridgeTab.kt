package dev.hybridai.kcaledge.ui

import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Kitchen
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.hybridai.kcaledge.data.FridgeItem
import dev.hybridai.kcaledge.ui.theme.EdgeAmber
import dev.hybridai.kcaledge.ui.theme.EdgeEmerald
import dev.hybridai.kcaledge.ui.theme.EdgeSky

private data class QuickStaple(
    val name: String,
    val category: String,
    val grams: Int,
    val daysLeft: Int
)

internal val FRIDGE_CATEGORIES = listOf("Protein", "Vegetables", "Dairy", "Grains", "Fruits")

private val FRIDGE_QUICK_STAPLES = listOf(
    QuickStaple("Chicken Breast", "Protein", 400, 3),
    QuickStaple("Whole Eggs (6)", "Protein", 360, 10),
    QuickStaple("Fresh Spinach", "Vegetables", 150, 3),
    QuickStaple("Nonfat Greek Yogurt", "Dairy", 340, 6),
    QuickStaple("Hass Avocado", "Fruits", 150, 2),
    QuickStaple("Cooked Quinoa", "Grains", 250, 4)
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun FridgeTab(
    fridgeItems: List<FridgeItem>,
    onAddFridgeItem: (String, String, Int, Int) -> Unit,
    onUpdateFridgeItemGrams: (String, Int) -> Unit,
    onDeleteFridgeItem: (String) -> Unit,
    onPickFridgePhoto: () -> Unit,
    onCookInAiChef: () -> Unit
) {
    var itemName by remember { mutableStateOf("") }
    var gramsText by remember { mutableStateOf("250") }
    var selectedCategory by remember { mutableStateOf("Protein") }
    var activeFilter by remember { mutableStateOf("All") }

    val totalGrams = remember(fridgeItems) { fridgeItems.sumOf { it.grams } }
    val expiringCount = remember(fridgeItems) { fridgeItems.count { it.estimatedDaysLeft <= 2 } }
    val filteredItems = remember(fridgeItems, activeFilter) {
        val sorted = fridgeItems.sortedBy { it.estimatedDaysLeft }
        when (activeFilter) {
            "All" -> sorted
            "Expiring" -> sorted.filter { it.estimatedDaysLeft <= 2 }
            else -> sorted.filter { it.category.equals(activeFilter, ignoreCase = true) }
        }
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        item {
            EdgeCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.Kitchen, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = "Smart Fridge Inventory",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                }
                Spacer(Modifier.height(4.dp))
                Text(
                    text = "Track stock and freshness across devices, then send ingredients straight to Recipes & AI Chef.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(Modifier.height(12.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    FridgeStatBox(
                        label = "In Stock",
                        value = "${fridgeItems.size} items",
                        accent = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.weight(1f)
                    )
                    FridgeStatBox(
                        label = "Total Weight",
                        value = "${totalGrams}g",
                        accent = EdgeSky,
                        modifier = Modifier.weight(1f)
                    )
                    FridgeStatBox(
                        label = "Expiring <= 2d",
                        value = "$expiringCount",
                        accent = if (expiringCount > 0) EdgeAmber else EdgeEmerald,
                        modifier = Modifier.weight(1f)
                    )
                }

                Spacer(Modifier.height(12.dp))
                Button(
                    onClick = onCookInAiChef,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.AutoMirrored.Rounded.MenuBook, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(
                        if (expiringCount > 0) "Cook Expiring Items ($expiringCount) in AI Chef"
                        else "Cook with AI Chef"
                    )
                }
                Spacer(Modifier.height(8.dp))
                OutlinedButton(onClick = onPickFridgePhoto, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Rounded.CameraAlt, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Scan Fridge / Receipt Photo (Cloud Vision)")
                }
            }
        }

        item {
            EdgeCard {
                Text(
                    text = "Add Groceries",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold
                )
                Spacer(Modifier.height(8.dp))
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedTextField(
                        value = itemName,
                        onValueChange = { itemName = it },
                        placeholder = { Text("Item (e.g. Salmon)") },
                        modifier = Modifier.weight(1f),
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = gramsText,
                        onValueChange = { raw -> gramsText = raw.filter { it.isDigit() }.take(4) },
                        placeholder = { Text("g") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.width(84.dp),
                        singleLine = true
                    )
                    Button(
                        onClick = {
                            if (itemName.isNotBlank()) {
                                val g = gramsText.toIntOrNull()?.coerceIn(10, 5000) ?: 250
                                onAddFridgeItem(itemName.trim(), selectedCategory, g, 4)
                                itemName = ""
                            }
                        }
                    ) {
                        Icon(Icons.Rounded.Add, contentDescription = "Add")
                    }
                }

                Spacer(Modifier.height(8.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    FRIDGE_CATEGORIES.forEach { cat ->
                        FilterChip(
                            selected = selectedCategory == cat,
                            onClick = { selectedCategory = cat },
                            label = { Text(cat) }
                        )
                    }
                }

                Spacer(Modifier.height(8.dp))
                Text(
                    text = "Quick Add Staples",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(Modifier.height(4.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    FRIDGE_QUICK_STAPLES.forEach { staple ->
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier.clickable {
                                onAddFridgeItem(staple.name, staple.category, staple.grams, staple.daysLeft)
                            }
                        ) {
                            Text(
                                text = "+ ${staple.name}",
                                style = MaterialTheme.typography.labelMedium,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                            )
                        }
                    }
                }
            }
        }

        item {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                (listOf("All", "Expiring") + FRIDGE_CATEGORIES).forEach { filter ->
                    FilterChip(
                        selected = activeFilter == filter,
                        onClick = { activeFilter = filter },
                        label = { Text(if (filter == "Expiring") "Expiring ($expiringCount)" else filter) }
                    )
                }
            }
        }

        if (filteredItems.isEmpty()) {
            item {
                EdgeCard {
                    Text(
                        text = if (fridgeItems.isEmpty()) "Your fridge is empty. Scan a photo, tap Demo, or add staples above."
                        else "No items in the $activeFilter filter.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        } else {
            items(filteredItems, key = { it.id }) { item ->
                val isExpiring = item.estimatedDaysLeft <= 2
                EdgeCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = item.name,
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold
                            )
                            Spacer(Modifier.height(2.dp))
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = item.category,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                Surface(
                                    shape = CircleShape,
                                    color = (if (isExpiring) EdgeAmber else EdgeEmerald).copy(alpha = 0.16f)
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                                    ) {
                                        if (isExpiring) {
                                            Icon(
                                                Icons.Rounded.Warning,
                                                contentDescription = null,
                                                tint = EdgeAmber,
                                                modifier = Modifier.size(11.dp)
                                            )
                                            Spacer(Modifier.width(3.dp))
                                        }
                                        Text(
                                            text = "${item.estimatedDaysLeft}d left",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = if (isExpiring) EdgeAmber else EdgeEmerald,
                                            fontWeight = FontWeight.SemiBold
                                        )
                                    }
                                }
                            }
                        }

                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(
                                onClick = { onUpdateFridgeItemGrams(item.id, (item.grams - 50).coerceAtLeast(10)) },
                                modifier = Modifier.size(32.dp)
                            ) {
                                Icon(Icons.Rounded.Remove, contentDescription = "Decrease 50g", modifier = Modifier.size(16.dp))
                            }
                            Text(
                                text = "${item.grams}g",
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.Bold
                            )
                            IconButton(
                                onClick = { onUpdateFridgeItemGrams(item.id, item.grams + 50) },
                                modifier = Modifier.size(32.dp)
                            ) {
                                Icon(Icons.Rounded.Add, contentDescription = "Increase 50g", modifier = Modifier.size(16.dp))
                            }
                            IconButton(
                                onClick = { onDeleteFridgeItem(item.id) },
                                modifier = Modifier.size(32.dp)
                            ) {
                                Icon(
                                    Icons.Rounded.DeleteOutline,
                                    contentDescription = "Remove",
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

@Composable
private fun FridgeStatBox(
    label: String,
    value: String,
    accent: Color,
    modifier: Modifier = Modifier
) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = accent.copy(alpha = 0.12f),
        modifier = modifier
    ) {
        Column(modifier = Modifier.padding(10.dp)) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = value,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                color = accent,
                maxLines = 1
            )
        }
    }
}
