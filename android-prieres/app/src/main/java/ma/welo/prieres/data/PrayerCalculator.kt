package ma.welo.prieres.data

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.ZonedDateTime
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.asin
import kotlin.math.atan
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.roundToLong
import kotlin.math.sin
import kotlin.math.tan

enum class Prayer(val label: String, val arabic: String, val isPrayer: Boolean = true) {
    FAJR("Fajr", "الفجر"),
    SUNRISE("Chourouk", "الشروق", isPrayer = false),
    DHUHR("Dhuhr", "الظهر"),
    ASR("Asr", "العصر"),
    MAGHRIB("Maghrib", "المغرب"),
    ISHA("Icha", "العشاء"),
}

data class DayTimes(val date: LocalDate, val times: Map<Prayer, ZonedDateTime>) {
    operator fun get(p: Prayer): ZonedDateTime = times.getValue(p)
}

/**
 * Calcul astronomique des heures de prière selon la méthode du ministère marocain
 * des Habous et des Affaires islamiques :
 *  - Fajr : soleil à 19° sous l'horizon
 *  - Icha : soleil à 17° sous l'horizon
 *  - Asr  : ombre = longueur de l'objet + ombre de midi (rite malékite)
 *  - Dhuhr : passage au méridien + 5 min de précaution (ihtiyat)
 *  - Maghrib : coucher du soleil + 5 min de précaution
 * Les heures sont arrondies à la minute et exprimées dans le fuseau donné
 * (voir [MoroccoTime] pour l'heure légale marocaine).
 */
object PrayerCalculator {
    const val FAJR_ANGLE = 19.0
    const val ISHA_ANGLE = 17.0
    const val ASR_SHADOW = 1.0
    private const val RISE_SET_ANGLE = 0.833

    /** Minutes de précaution appliquées par le ministère. */
    val MOROCCO_OFFSETS: Map<Prayer, Int> = mapOf(Prayer.DHUHR to 5, Prayer.MAGHRIB to 5)

    fun compute(
        date: LocalDate,
        latitude: Double,
        longitude: Double,
        zone: ZoneId,
        userOffsets: Map<Prayer, Int> = emptyMap(),
    ): DayTimes {
        val jd = julian(date.year, date.monthValue, date.dayOfMonth) - longitude / (15.0 * 24.0)
        val calc = DayCalc(jd, latitude)

        // Valeurs initiales (heures solaires locales), affinées par itérations.
        var fajr = 5.0; var sunrise = 6.0; var dhuhr = 12.0
        var asr = 13.0; var sunset = 18.0; var isha = 18.0
        repeat(2) {
            fajr = calc.angleTime(FAJR_ANGLE, fajr, before = true)
            sunrise = calc.angleTime(RISE_SET_ANGLE, sunrise, before = true)
            dhuhr = calc.midDay(dhuhr)
            asr = calc.asrTime(ASR_SHADOW, asr)
            sunset = calc.angleTime(RISE_SET_ANGLE, sunset, before = false)
            isha = calc.angleTime(ISHA_ANGLE, isha, before = false)
        }

        val solarToUtc = -longitude / 15.0
        val raw = mapOf(
            Prayer.FAJR to fajr, Prayer.SUNRISE to sunrise, Prayer.DHUHR to dhuhr,
            Prayer.ASR to asr, Prayer.MAGHRIB to sunset, Prayer.ISHA to isha,
        )
        val midnightUtc = date.atStartOfDay(ZoneOffset.UTC).toInstant()
        val result = raw.mapValues { (prayer, hours) ->
            val minutes = (MOROCCO_OFFSETS[prayer] ?: 0) + (userOffsets[prayer] ?: 0)
            val seconds = ((hours + solarToUtc) * 3600.0).roundToLong() + minutes * 60L
            roundToMinute(midnightUtc.plusSeconds(seconds)).atZone(zone)
        }
        return DayTimes(date, result)
    }

    private fun roundToMinute(i: Instant): Instant {
        val s = i.epochSecond
        val r = Math.floorMod(s, 60L)
        return Instant.ofEpochSecond(if (r >= 30) s - r + 60 else s - r)
    }

    private class DayCalc(val jd: Double, val lat: Double) {
        fun sun(t: Double): Pair<Double, Double> = sunPosition(jd + t / 24.0)

        fun midDay(t: Double): Double = fixHour(12.0 - sun(t).second)

        fun angleTime(angle: Double, t: Double, before: Boolean): Double {
            val decl = sun(t).first
            val noon = midDay(t)
            val x = (-dSin(angle) - dSin(decl) * dSin(lat)) / (dCos(decl) * dCos(lat))
            val tt = dAcos(x.coerceIn(-1.0, 1.0)) / 15.0
            return noon + if (before) -tt else tt
        }

        fun asrTime(factor: Double, t: Double): Double {
            val decl = sun(t).first
            val angle = -dAcot(factor + dTan(abs(lat - decl)))
            return angleTime(angle, t, before = false)
        }
    }

    /** Retourne (déclinaison en degrés, équation du temps en heures). */
    private fun sunPosition(jd: Double): Pair<Double, Double> {
        val d = jd - 2451545.0
        val g = fixAngle(357.529 + 0.98560028 * d)
        val q = fixAngle(280.459 + 0.98564736 * d)
        val l = fixAngle(q + 1.915 * dSin(g) + 0.020 * dSin(2 * g))
        val e = 23.439 - 0.00000036 * d
        val ra = fixHour(dAtan2(dCos(e) * dSin(l), dCos(l)) / 15.0)
        val eqt = q / 15.0 - ra
        val decl = dAsin(dSin(e) * dSin(l))
        return decl to eqt
    }

    private fun julian(year: Int, month: Int, day: Int): Double {
        var y = year; var m = month
        if (m <= 2) { y -= 1; m += 12 }
        val a = floor(y / 100.0)
        val b = 2 - a + floor(a / 4.0)
        return floor(365.25 * (y + 4716)) + floor(30.6001 * (m + 1)) + day + b - 1524.5
    }

    private fun dSin(d: Double) = sin(Math.toRadians(d))
    private fun dCos(d: Double) = cos(Math.toRadians(d))
    private fun dTan(d: Double) = tan(Math.toRadians(d))
    private fun dAsin(x: Double) = Math.toDegrees(asin(x))
    private fun dAcos(x: Double) = Math.toDegrees(acos(x))
    private fun dAtan2(y: Double, x: Double) = Math.toDegrees(atan2(y, x))
    private fun dAcot(x: Double) = Math.toDegrees(atan(1.0 / x))
    private fun fixAngle(a: Double) = a - 360.0 * floor(a / 360.0)
    private fun fixHour(a: Double) = a - 24.0 * floor(a / 24.0)
}
