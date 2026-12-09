package ma.welo.prieres.widget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.LocalSize
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import ma.welo.prieres.MainActivity
import ma.welo.prieres.data.DayTimes
import ma.welo.prieres.data.MoroccoTime
import ma.welo.prieres.data.Prayer
import ma.welo.prieres.data.Settings
import ma.welo.prieres.data.SettingsStore
import ma.welo.prieres.data.TimeFormat
import java.time.ZonedDateTime

class PrayerWidget : GlanceAppWidget() {

    companion object {
        private val SMALL = DpSize(110.dp, 48.dp)
        private val TALL = DpSize(150.dp, 200.dp)
        private val WIDE = DpSize(250.dp, 100.dp)
    }

    override val sizeMode = SizeMode.Responsive(setOf(SMALL, TALL, WIDE))

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val settings = SettingsStore(context).load()
        provideContent {
            val now = MoroccoTime.now()
            val times = settings.times(now.toLocalDate())
            val (next, _) = settings.nextAndPrevious(now)
            GlanceTheme {
                Content(settings, times, next.first, next.second)
            }
        }
    }

    @Composable
    private fun Content(s: Settings, times: DayTimes, next: Prayer, nextTime: ZonedDateTime) {
        val size = LocalSize.current
        val root = GlanceModifier
            .fillMaxSize()
            .background(GlanceTheme.colors.widgetBackground)
            .cornerRadius(24.dp)
            .padding(12.dp)
            .clickable(actionStartActivity<MainActivity>())
        Box(root, contentAlignment = Alignment.Center) {
            when {
                size.width >= WIDE.width && size.height < TALL.height -> Wide(s, times, next)
                size.height >= TALL.height -> Tall(s, times, next)
                else -> Compact(s, next, nextTime)
            }
        }
    }

    @Composable
    private fun Compact(s: Settings, next: Prayer, time: ZonedDateTime) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                "${next.label} · ${next.arabic}",
                style = TextStyle(color = GlanceTheme.colors.onSurfaceVariant, fontSize = 12.sp),
                maxLines = 1,
            )
            Text(
                time.format(TimeFormat),
                style = TextStyle(color = GlanceTheme.colors.primary, fontSize = 28.sp, fontWeight = FontWeight.Bold),
            )
            Text(s.place.name, style = TextStyle(color = GlanceTheme.colors.onSurfaceVariant, fontSize = 11.sp), maxLines = 1)
        }
    }

    @Composable
    private fun Header(s: Settings, times: DayTimes) {
        Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                s.place.name,
                modifier = GlanceModifier.defaultWeight(),
                style = TextStyle(color = GlanceTheme.colors.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium),
                maxLines = 1,
            )
            Text(
                s.hijri(times.date),
                style = TextStyle(color = GlanceTheme.colors.onSurfaceVariant, fontSize = 12.sp),
                maxLines = 1,
            )
        }
    }

    @Composable
    private fun Wide(s: Settings, times: DayTimes, next: Prayer) {
        Column(GlanceModifier.fillMaxSize()) {
            Header(s, times)
            Spacer(GlanceModifier.height(8.dp))
            Row(GlanceModifier.fillMaxWidth().defaultWeight(), verticalAlignment = Alignment.CenterVertically) {
                Prayer.entries.forEach { p ->
                    val active = p == next
                    Column(
                        modifier = GlanceModifier
                            .defaultWeight()
                            .then(if (active) GlanceModifier.background(GlanceTheme.colors.primaryContainer) else GlanceModifier)
                            .cornerRadius(16.dp)
                            .padding(vertical = 6.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        val c = if (active) GlanceTheme.colors.onPrimaryContainer else GlanceTheme.colors.onSurfaceVariant
                        Text(p.label, style = TextStyle(color = c, fontSize = 11.sp, textAlign = TextAlign.Center), maxLines = 1)
                        Text(
                            times[p].format(TimeFormat),
                            style = TextStyle(
                                color = if (active) GlanceTheme.colors.onPrimaryContainer else GlanceTheme.colors.onSurface,
                                fontSize = 15.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center,
                            ),
                            maxLines = 1,
                        )
                    }
                }
            }
        }
    }

    @Composable
    private fun Tall(s: Settings, times: DayTimes, next: Prayer) {
        Column(GlanceModifier.fillMaxSize()) {
            Header(s, times)
            Spacer(GlanceModifier.height(6.dp))
            Prayer.entries.forEach { p ->
                val active = p == next
                val fg: ColorProvider = if (active) GlanceTheme.colors.onPrimaryContainer else GlanceTheme.colors.onSurface
                Row(
                    modifier = GlanceModifier
                        .fillMaxWidth()
                        .defaultWeight()
                        .then(if (active) GlanceModifier.background(GlanceTheme.colors.primaryContainer) else GlanceModifier)
                        .cornerRadius(14.dp)
                        .padding(horizontal = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(p.label, style = TextStyle(color = fg, fontSize = 14.sp), maxLines = 1)
                    Spacer(GlanceModifier.width(6.dp))
                    Text(
                        p.arabic,
                        modifier = GlanceModifier.defaultWeight(),
                        style = TextStyle(color = GlanceTheme.colors.onSurfaceVariant, fontSize = 12.sp),
                        maxLines = 1,
                    )
                    Text(
                        times[p].format(TimeFormat),
                        style = TextStyle(color = fg, fontSize = 15.sp, fontWeight = FontWeight.Bold),
                    )
                }
            }
        }
    }
}
