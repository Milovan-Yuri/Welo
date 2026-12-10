package ma.welo.prieres

import android.app.Application
import android.content.Context
import android.os.Build
import java.io.File

/** Enregistre tout plantage pour l'afficher au lancement suivant (diagnostic sans câble USB). */
class PrieresApp : Application() {
    // attachBaseContext s'exécute avant l'initialisation des ContentProvider (androidx.startup) :
    // un plantage à ce stade est donc lui aussi enregistré.
    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(base)
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            runCatching {
                crashFile(this).writeText(
                    "Prières Maroc ${BuildConfigInfo.version(this)}\n" +
                        "${Build.MANUFACTURER} ${Build.MODEL} · Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})\n\n" +
                        error.stackTraceToString(),
                )
            }
            previous?.uncaughtException(thread, error)
        }
    }

    companion object {
        fun crashFile(context: Context) = File(context.filesDir, "dernier_plantage.txt")
    }
}

object BuildConfigInfo {
    fun version(context: Context): String = runCatching {
        context.packageManager.getPackageInfo(context.packageName, 0).versionName
    }.getOrNull() ?: "?"
}
