package ma.welo.prieres.data

import kotlin.math.cos
import kotlin.math.pow

data class City(val name: String, val arabic: String, val latitude: Double, val longitude: Double)

object Cities {
    val all: List<City> = listOf(
        City("Rabat", "الرباط", 34.0209, -6.8416),
        City("Casablanca", "الدار البيضاء", 33.5731, -7.5898),
        City("Fès", "فاس", 34.0181, -5.0078),
        City("Marrakech", "مراكش", 31.6295, -7.9811),
        City("Tanger", "طنجة", 35.7595, -5.8340),
        City("Agadir", "أكادير", 30.4278, -9.5981),
        City("Meknès", "مكناس", 33.8935, -5.5473),
        City("Oujda", "وجدة", 34.6814, -1.9086),
        City("Kénitra", "القنيطرة", 34.2610, -6.5802),
        City("Tétouan", "تطوان", 35.5889, -5.3626),
        City("Salé", "سلا", 34.0531, -6.7985),
        City("Témara", "تمارة", 33.9287, -6.9063),
        City("Mohammedia", "المحمدية", 33.6866, -7.3830),
        City("El Jadida", "الجديدة", 33.2316, -8.5007),
        City("Safi", "آسفي", 32.2994, -9.2372),
        City("Essaouira", "الصويرة", 31.5085, -9.7595),
        City("Béni Mellal", "بني ملال", 32.3373, -6.3498),
        City("Khouribga", "خريبكة", 32.8811, -6.9063),
        City("Settat", "سطات", 33.0010, -7.6166),
        City("Berrechid", "برشيد", 33.2655, -7.5875),
        City("Khémisset", "الخميسات", 33.8240, -6.0663),
        City("Sidi Kacem", "سيدي قاسم", 34.2260, -5.7070),
        City("Sidi Slimane", "سيدي سليمان", 34.2648, -5.9256),
        City("Larache", "العرائش", 35.1932, -6.1557),
        City("Ksar El Kébir", "القصر الكبير", 35.0017, -5.9093),
        City("Chefchaouen", "شفشاون", 35.1688, -5.2636),
        City("Al Hoceïma", "الحسيمة", 35.2517, -3.9372),
        City("Nador", "الناظور", 35.1681, -2.9335),
        City("Berkane", "بركان", 34.9200, -2.3200),
        City("Taza", "تازة", 34.2100, -4.0100),
        City("Ifrane", "إفران", 33.5228, -5.1106),
        City("Azrou", "أزرو", 33.4340, -5.2210),
        City("Midelt", "ميدلت", 32.6852, -4.7451),
        City("Errachidia", "الراشيدية", 31.9314, -4.4246),
        City("Ouarzazate", "ورزازات", 30.9189, -6.8934),
        City("Zagora", "زاكورة", 30.3324, -5.8384),
        City("Fquih Ben Salah", "الفقيه بن صالح", 32.5000, -6.6833),
        City("Taroudant", "تارودانت", 30.4703, -8.8770),
        City("Tiznit", "تيزنيت", 29.6974, -9.7316),
        City("Guelmim", "كلميم", 28.9870, -10.0574),
        City("Tan-Tan", "طانطان", 28.4380, -11.1032),
        City("Smara", "السمارة", 26.7384, -11.6719),
        City("Laâyoune", "العيون", 27.1253, -13.1625),
        City("Boujdour", "بوجدور", 26.1253, -14.4847),
        City("Dakhla", "الداخلة", 23.6848, -15.9580),
    )

    val default: City = all.first()

    fun nearest(lat: Double, lng: Double): City = all.minBy {
        (it.latitude - lat).pow(2) + ((it.longitude - lng) * cos(Math.toRadians(lat))).pow(2)
    }
}
