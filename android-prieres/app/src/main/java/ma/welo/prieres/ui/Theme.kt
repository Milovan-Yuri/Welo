package ma.welo.prieres.ui

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext

// Palette de secours (avant Android 12) inspirée du vert marocain.
private val Light = lightColorScheme(
    primary = Color(0xFF1B6B4A), onPrimary = Color.White,
    primaryContainer = Color(0xFFA6F2C8), onPrimaryContainer = Color(0xFF002113),
    secondary = Color(0xFF4D6357), secondaryContainer = Color(0xFFCFE9D9), onSecondaryContainer = Color(0xFF0A1F16),
    tertiary = Color(0xFF9C4235), tertiaryContainer = Color(0xFFFFDAD4), onTertiaryContainer = Color(0xFF410001),
    surface = Color(0xFFF6FBF5), surfaceContainer = Color(0xFFEAEFEA),
    surfaceContainerLow = Color(0xFFF0F5EF), surfaceContainerHigh = Color(0xFFE5EAE4),
)
private val Dark = darkColorScheme(
    primary = Color(0xFF8BD5AD), onPrimary = Color(0xFF003823),
    primaryContainer = Color(0xFF005235), onPrimaryContainer = Color(0xFFA6F2C8),
    secondary = Color(0xFFB4CCBE), secondaryContainer = Color(0xFF364B40), onSecondaryContainer = Color(0xFFCFE9D9),
    tertiary = Color(0xFFFFB4A7), tertiaryContainer = Color(0xFF7E2B20), onTertiaryContainer = Color(0xFFFFDAD4),
    surface = Color(0xFF0F1511), surfaceContainer = Color(0xFF1B211D),
    surfaceContainerLow = Color(0xFF171D19), surfaceContainerHigh = Color(0xFF252B27),
)

@Composable
fun PrieresTheme(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    val colors = when {
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
            val ctx = LocalContext.current
            if (dark) dynamicDarkColorScheme(ctx) else dynamicLightColorScheme(ctx)
        }
        dark -> Dark
        else -> Light
    }
    MaterialTheme(colorScheme = colors, content = content)
}
