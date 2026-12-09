package ma.welo.prieres.ui

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.sin

/** Barre de progression ondulée façon Material 3 Expressive (dessinée à la main). */
@Composable
fun WavyProgress(progress: Float, color: Color, trackColor: Color, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val stroke = 4.dp.toPx()
        val amplitude = 3.dp.toPx()
        val wavelength = 24.dp.toPx()
        val gap = 6.dp.toPx()
        val midY = size.height / 2
        val end = (size.width * progress.coerceIn(0f, 1f)).coerceAtLeast(stroke)

        if (end + gap < size.width) {
            drawLine(trackColor, Offset(end + gap, midY), Offset(size.width - stroke / 2, midY), stroke, StrokeCap.Round)
            drawCircle(color, stroke / 2, Offset(size.width - stroke / 2, midY))
        }
        val path = Path()
        var x = stroke / 2
        path.moveTo(x, midY)
        while (x <= end) {
            path.lineTo(x, midY + amplitude * sin(2 * PI * x / wavelength).toFloat())
            x += 1f
        }
        drawPath(path, color, style = Stroke(width = stroke, cap = StrokeCap.Round))
    }
}
