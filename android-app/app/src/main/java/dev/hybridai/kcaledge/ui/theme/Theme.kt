package dev.hybridai.kcaledge.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

val EdgeEmerald = Color(0xFF10B981)
val EdgeEmeraldBright = Color(0xFF34D399)
val EdgeIndigo = Color(0xFF6366F1)
val EdgeIndigoLight = Color(0xFF818CF8)
val EdgeAmber = Color(0xFFF59E0B)
val EdgeSky = Color(0xFF0EA5E9)

private val DarkColors = darkColorScheme(
    primary = EdgeEmeraldBright,
    onPrimary = Color(0xFF022C22),
    primaryContainer = Color(0xFF064E3B),
    onPrimaryContainer = Color(0xFFA7F3D0),
    secondary = EdgeIndigoLight,
    onSecondary = Color(0xFF1E1B4B),
    secondaryContainer = Color(0xFF312E81),
    onSecondaryContainer = Color(0xFFE0E7FF),
    background = Color(0xFF0C0D10),
    onBackground = Color(0xFFF5F5F4),
    surface = Color(0xFF14161B),
    onSurface = Color(0xFFF5F5F4),
    surfaceVariant = Color(0xFF1C1F26),
    onSurfaceVariant = Color(0xFF9CA0AB),
    outline = Color(0xFF3A3D4A),
    outlineVariant = Color(0xFF262932),
    error = Color(0xFFFB7185)
)

private val LightColors = lightColorScheme(
    primary = EdgeEmerald,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFD1FAE5),
    onPrimaryContainer = Color(0xFF064E3B),
    secondary = EdgeIndigo,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFE0E7FF),
    onSecondaryContainer = Color(0xFF1E1B4B),
    background = Color(0xFFF8F7F3),
    onBackground = Color(0xFF141518),
    surface = Color.White,
    onSurface = Color(0xFF141518),
    surfaceVariant = Color(0xFFF3F2ED),
    onSurfaceVariant = Color(0xFF5C5B57),
    outline = Color(0xFFD6D3CD),
    outlineVariant = Color(0xFFE6E4DE),
    error = Color(0xFFE11D48)
)

private val EdgeShapes = Shapes(
    small = androidx.compose.foundation.shape.RoundedCornerShape(10.dp),
    medium = androidx.compose.foundation.shape.RoundedCornerShape(16.dp),
    large = androidx.compose.foundation.shape.RoundedCornerShape(20.dp)
)

@Composable
fun KcalEdgeTheme(
    darkTheme: Boolean = true,
    content: @Composable () -> Unit
) {
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColors else LightColors,
        shapes = EdgeShapes,
        content = content
    )
}
