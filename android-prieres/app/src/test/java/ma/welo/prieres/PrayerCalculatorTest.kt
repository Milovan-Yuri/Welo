package ma.welo.prieres

import ma.welo.prieres.data.Cities
import ma.welo.prieres.data.Prayer
import ma.welo.prieres.data.PrayerCalculator
import ma.welo.prieres.data.MoroccoTime
import ma.welo.prieres.data.TimeFormat
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class PrayerCalculatorTest {

    private fun times(city: String, date: LocalDate) =
        Cities.all.first { it.name == city }.let {
            PrayerCalculator.compute(date, it.latitude, it.longitude, MoroccoTime.zone(date))
        }

    @Test
    fun ordreChronologique() {
        for (city in Cities.all) {
            var d = LocalDate.of(2026, 1, 1)
            while (d.year == 2026) {
                val t = PrayerCalculator.compute(d, city.latitude, city.longitude, MoroccoTime.zone(d))
                Prayer.entries.zipWithNext().forEach { (a, b) ->
                    assertTrue("${city.name} $d $a<$b", t[a].isBefore(t[b]))
                }
                d = d.plusDays(1)
            }
        }
    }

    @Test
    fun rabatDecembre() {
        val t = times("Rabat", LocalDate.of(2026, 12, 9))
        Prayer.entries.forEach { println("${it.label}\t${t[it].format(TimeFormat)}") }
        // Heure GMT depuis le 20/09/2026.
        assertEquals("05:47", t[Prayer.FAJR].format(TimeFormat))
        assertEquals("07:21", t[Prayer.SUNRISE].format(TimeFormat))
        assertEquals("12:25", t[Prayer.DHUHR].format(TimeFormat))
        assertEquals("15:00", t[Prayer.ASR].format(TimeFormat))
        assertEquals("17:23", t[Prayer.MAGHRIB].format(TimeFormat))
        assertEquals("18:42", t[Prayer.ISHA].format(TimeFormat))
    }

    @Test
    fun heureLegale() {
        fun offset(d: String) = times("Casablanca", LocalDate.parse(d))[Prayer.DHUHR].offset.totalSeconds
        assertEquals(0, offset("2026-03-01"))     // Ramadan 1447 sous l'ancien régime
        assertEquals(3600, offset("2026-04-15"))  // GMT+1
        assertEquals(0, offset("2026-09-20"))     // retour définitif à GMT
        assertEquals(0, offset("2027-02-20"))     // Ramadan 1448 : plus de changement
        assertEquals(0, offset("2027-07-01"))
    }
}
