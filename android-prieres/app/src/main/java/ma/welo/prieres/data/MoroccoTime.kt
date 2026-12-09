package ma.welo.prieres.data

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.ZonedDateTime

/**
 * Heure légale marocaine.
 * Décret n° 2.26.530 : retour définitif à GMT (UTC+0) le dimanche 20 septembre 2026,
 * sans changement pendant Ramadan. Avant cette date on s'appuie sur la base tz
 * (GMT+1 avec passage à GMT pendant Ramadan). Le choix est codé en dur pour rester
 * juste même sur un téléphone dont la base des fuseaux n'a pas été mise à jour.
 */
object MoroccoTime {
    private val LEGACY: ZoneId = ZoneId.of("Africa/Casablanca")
    val GMT_SINCE: LocalDate = LocalDate.of(2026, 9, 20)
    private val GMT_SINCE_INSTANT: Instant = Instant.parse("2026-09-20T01:00:00Z")

    fun zone(date: LocalDate): ZoneId = if (date >= GMT_SINCE) ZoneOffset.UTC else LEGACY

    fun now(): ZonedDateTime = at(Instant.now())

    fun at(instant: Instant): ZonedDateTime =
        instant.atZone(if (instant >= GMT_SINCE_INSTANT) ZoneOffset.UTC else LEGACY)

    fun today(): LocalDate = now().toLocalDate()
}
