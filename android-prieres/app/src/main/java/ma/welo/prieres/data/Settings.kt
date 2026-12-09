package ma.welo.prieres.data

import android.content.Context
import java.time.LocalDate
import java.time.ZonedDateTime
import java.time.chrono.HijrahDate
import java.time.temporal.ChronoField

data class Place(val name: String, val latitude: Double, val longitude: Double, val fromGps: Boolean)

data class Settings(
    val place: Place,
    val hijriOffset: Int,
    val offsets: Map<Prayer, Int>,
) {
    fun times(date: LocalDate): DayTimes =
        PrayerCalculator.compute(date, place.latitude, place.longitude, MoroccoTime.zone(date), offsets)

    fun today(): LocalDate = MoroccoTime.today()

    /** Prochaine prière (le chourouk n'est pas une prière) et la précédente. */
    fun nextAndPrevious(now: ZonedDateTime = MoroccoTime.now()): Pair<Pair<Prayer, ZonedDateTime>, ZonedDateTime> {
        val today = now.toLocalDate()
        val list = listOf(today.minusDays(1), today, today.plusDays(1)).flatMap { d ->
            val t = times(d)
            Prayer.entries.filter { it.isPrayer }.map { it to t[it] }
        }
        val idx = list.indexOfFirst { it.second.isAfter(now) }
        return list[idx] to list[idx - 1].second
    }

    fun hijri(date: LocalDate): String = runCatching {
        val h = HijrahDate.from(date.plusDays(hijriOffset.toLong()))
        val month = HIJRI_MONTHS[h.get(ChronoField.MONTH_OF_YEAR) - 1]
        "${h.get(ChronoField.DAY_OF_MONTH)} $month ${h.get(ChronoField.YEAR)}"
    }.getOrDefault("")

    companion object {
        val HIJRI_MONTHS = listOf(
            "Mouharram", "Safar", "Rabia I", "Rabia II", "Joumada I", "Joumada II",
            "Rajab", "Chaabane", "Ramadan", "Chawwal", "Dhou al-Qi'da", "Dhou al-Hijja",
        )
    }
}

class SettingsStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("prieres", Context.MODE_PRIVATE)

    fun load(): Settings {
        val def = Cities.default
        val place = Place(
            name = prefs.getString("place_name", def.name) ?: def.name,
            latitude = prefs.getString("place_lat", null)?.toDoubleOrNull() ?: def.latitude,
            longitude = prefs.getString("place_lng", null)?.toDoubleOrNull() ?: def.longitude,
            fromGps = prefs.getBoolean("place_gps", false),
        )
        val offsets = Prayer.entries.associateWith { prefs.getInt("offset_${it.name}", 0) }
        return Settings(place, prefs.getInt("hijri_offset", 0), offsets)
    }

    fun save(s: Settings) {
        prefs.edit().apply {
            putString("place_name", s.place.name)
            putString("place_lat", s.place.latitude.toString())
            putString("place_lng", s.place.longitude.toString())
            putBoolean("place_gps", s.place.fromGps)
            putInt("hijri_offset", s.hijriOffset)
            s.offsets.forEach { (p, v) -> putInt("offset_${p.name}", v) }
        }.apply()
    }
}
