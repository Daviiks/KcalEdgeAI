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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.hybridai.kcaledge.data.CoachInsight
import dev.hybridai.kcaledge.data.DeviceAiStatus
import dev.hybridai.kcaledge.data.InferenceModeSetting
import dev.hybridai.kcaledge.data.TelemetryEvent
import dev.hybridai.kcaledge.data.ThemeModeSetting

@Composable
internal fun PrivacyCoachTab(
    insight: CoachInsight?,
    isLoading: Boolean,
    aiCoreAvailable: Boolean,
    onAnalyze: (String, Boolean) -> Unit
) {
    var question by remember { mutableStateOf("") }
    var allowCloudFallback by remember { mutableStateOf(!aiCoreAvailable) }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        item {
            EdgeCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.Shield, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = "Privacy Health Coach",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                }
                Spacer(Modifier.height(4.dp))
                Text(
                    text = "Uses ONLY_ON_DEVICE by default so nutrition trends never leave your phone. Opt in below if this device lacks AICore.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(Modifier.height(10.dp))
                OutlinedTextField(
                    value = question,
                    onValueChange = { question = it },
                    placeholder = { Text("Ask about your protein or evening meal...") },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true
                )
                Spacer(Modifier.height(8.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Allow Cloud Fallback if no local AICore",
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.weight(1f)
                    )
                    Switch(
                        checked = allowCloudFallback,
                        onCheckedChange = { allowCloudFallback = it }
                    )
                }
                Spacer(Modifier.height(8.dp))
                Button(
                    onClick = { onAnalyze(question, allowCloudFallback) },
                    enabled = !isLoading,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(if (isLoading) "Analyzing..." else "Analyze My Day")
                }
            }
        }

        insight?.let { data ->
            item {
                EdgeCard {
                    SourceBadgePill(source = data.source, latencyMs = data.latencyMs)
                    Spacer(Modifier.height(8.dp))
                    Text(data.headline, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(6.dp))
                    Text(data.summary, style = MaterialTheme.typography.bodyMedium)
                    Spacer(Modifier.height(8.dp))
                    Surface(
                        color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.5f),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Text(
                            text = "Next Action: ${data.actionTip}",
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.padding(10.dp)
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun TelemetryTab(
    deviceStatus: DeviceAiStatus,
    themeMode: ThemeModeSetting,
    inferenceMode: InferenceModeSetting,
    simulateOffline: Boolean,
    isCloudSynced: Boolean,
    syncRoomCode: String,
    telemetryLog: List<TelemetryEvent>,
    onChangeThemeMode: (ThemeModeSetting) -> Unit,
    onChangeMode: (InferenceModeSetting) -> Unit,
    onToggleOffline: () -> Unit,
    onOpenSyncDialog: () -> Unit
) {
    val tokensSaved = telemetryLog.sumOf { it.tokensSavedEstimate }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        item {
            EdgeCard {
                Text("Device Hardware & SDK Diagnostics", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(6.dp))
                Text(deviceStatus.statusSummary, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                Spacer(Modifier.height(8.dp))
                Text("Device: ${deviceStatus.deviceName} (API ${deviceStatus.androidApiLevel})", style = MaterialTheme.typography.bodySmall)
                Text("AICore On-Device Runtime: ${if (deviceStatus.aiCoreAvailable) "Available" else "Not Present -> Auto Cloud Fallback"}", style = MaterialTheme.typography.bodySmall)
                Text("Firebase App Check: ${if (deviceStatus.appCheckActive) "Active (Debug/PlayIntegrity)" else "Pending"}", style = MaterialTheme.typography.bodySmall)
                Text("Firestore Sync (limit 30): ${if (isCloudSynced) "Live Cloud" else "Local Cache"}", style = MaterialTheme.typography.bodySmall)
                Text("Remote Config: ${if (deviceStatus.remoteConfigSynced) "Synced" else "Defaults"}", style = MaterialTheme.typography.bodySmall)
            }
        }

        item {
            EdgeCard {
                Text("Firebase AI Logic Inference Mode", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(8.dp))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    InferenceModeSetting.entries.forEach { m ->
                        FilterChip(
                            selected = inferenceMode == m,
                            onClick = { onChangeMode(m) },
                            label = { Text(m.label) }
                        )
                    }
                }
                Spacer(Modifier.height(8.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Simulate Offline Mode", style = MaterialTheme.typography.bodyMedium)
                    Switch(checked = simulateOffline, onCheckedChange = { onToggleOffline() })
                }
                Spacer(Modifier.height(6.dp))
                OutlinedButton(onClick = onOpenSyncDialog, modifier = Modifier.fillMaxWidth()) {
                    Text(if (syncRoomCode.isNotBlank()) "Sync Room: $syncRoomCode (Change)" else "Pair with Web App (Sync Code)")
                }
                Spacer(Modifier.height(10.dp))
                Text("Appearance Theme", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(6.dp))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ThemeModeSetting.entries.forEach { tm ->
                        FilterChip(
                            selected = themeMode == tm,
                            onClick = { onChangeThemeMode(tm) },
                            label = {
                                Text(if (tm == ThemeModeSetting.SYSTEM) "Auto (System)" else tm.label)
                            }
                        )
                    }
                }
            }
        }

        item {
            EdgeCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("Call History (${telemetryLog.size})", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                    Text("~$tokensSaved tokens saved", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                }
                Spacer(Modifier.height(8.dp))
                if (telemetryLog.isEmpty()) {
                    Text("No inference calls yet.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                } else {
                    telemetryLog.take(10).forEach { ev ->
                        Column(modifier = Modifier.padding(vertical = 4.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text("${ev.task} • ${ev.sourceUsed.shortLabel}", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
                                Text("${ev.latencyMs}ms", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Text(ev.detail, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
    }
}
