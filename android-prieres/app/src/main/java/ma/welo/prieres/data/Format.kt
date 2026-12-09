package ma.welo.prieres.data

import java.time.Duration
import java.time.format.DateTimeFormatter
import java.util.Locale

val TimeFormat: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")
val DateFormat: DateTimeFormatter = DateTimeFormatter.ofPattern("EEEE d MMMM yyyy", Locale.FRENCH)

fun Duration.toCountdown(): String {
    val totalMin = (seconds + 59) / 60
    val h = totalMin / 60
    val m = totalMin % 60
    return when {
        h > 0 -> "${h} h ${"%02d".format(m)} min"
        else -> "$m min"
    }
}

fun String.capitalized() = replaceFirstChar { it.titlecase(Locale.FRENCH) }
