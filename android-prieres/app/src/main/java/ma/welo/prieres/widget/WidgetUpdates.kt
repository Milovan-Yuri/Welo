package ma.welo.prieres.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.updateAll
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import ma.welo.prieres.data.MoroccoTime
import ma.welo.prieres.data.SettingsStore

class PrayerWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = PrayerWidget()

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        super.onUpdate(context, appWidgetManager, appWidgetIds)
        WidgetUpdates.scheduleNext(context)
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        WidgetUpdates.cancel(context)
    }
}

/** Rafraîchit le widget à chaque changement de prière, à minuit et après un changement d'heure. */
class WidgetRefreshReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync()
        CoroutineScope(Dispatchers.Default).launch {
            try {
                WidgetUpdates.refresh(context)
            } finally {
                pending.finish()
            }
        }
    }
}

object WidgetUpdates {
    private const val REQUEST = 42

    suspend fun refresh(context: Context) {
        PrayerWidget().updateAll(context)
        scheduleNext(context)
    }

    fun refreshAsync(context: Context) {
        val app = context.applicationContext
        CoroutineScope(Dispatchers.Default).launch { refresh(app) }
    }

    private fun hasWidgets(context: Context): Boolean =
        AppWidgetManager.getInstance(context)
            .getAppWidgetIds(ComponentName(context, PrayerWidgetReceiver::class.java))
            .isNotEmpty()

    fun scheduleNext(context: Context) {
        if (!hasWidgets(context)) return
        val s = SettingsStore(context).load()
        val now = MoroccoTime.now()
        val nextPrayer = s.nextAndPrevious(now).first.second
        val tomorrow = now.toLocalDate().plusDays(1)
        val midnight = tomorrow.atStartOfDay(MoroccoTime.zone(tomorrow))
        val at = minOf(nextPrayer, midnight).toInstant().toEpochMilli() + 1_000
        val am = context.getSystemService(AlarmManager::class.java)
        // Alarme non exacte (fenêtre d'une minute) : aucune permission spéciale requise.
        am.setWindow(AlarmManager.RTC, at, 60_000, pendingIntent(context))
    }

    fun cancel(context: Context) {
        context.getSystemService(AlarmManager::class.java).cancel(pendingIntent(context))
    }

    private fun pendingIntent(context: Context): PendingIntent = PendingIntent.getBroadcast(
        context, REQUEST,
        Intent(context, WidgetRefreshReceiver::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
}
