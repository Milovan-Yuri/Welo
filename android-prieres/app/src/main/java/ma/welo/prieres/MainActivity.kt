package ma.welo.prieres

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import ma.welo.prieres.ui.PrayerScreen
import ma.welo.prieres.ui.PrieresTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (!CrashReport.showIfAny(this) { showApp() }) showApp()
    }

    private fun showApp() {
        enableEdgeToEdge()
        setContent {
            PrieresTheme { PrayerScreen() }
        }
    }
}
