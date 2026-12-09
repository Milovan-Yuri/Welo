package ma.welo.prieres

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Typeface
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

/** Écran minimal en vues classiques (indépendant de Compose) pour montrer le dernier plantage. */
object CrashReport {
    fun showIfAny(activity: Activity, onContinue: () -> Unit): Boolean {
        val file = PrieresApp.crashFile(activity)
        if (!file.exists()) return false
        val report = file.readText()
        file.delete()

        val pad = (16 * activity.resources.displayMetrics.density).toInt()
        val root = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad * 3, pad, pad * 2)
            fitsSystemWindows = true
        }
        root.addView(TextView(activity).apply {
            text = "L'application s'est arrêtée lors du dernier lancement.\nEnvoyez ce rapport pour corriger le problème."
            textSize = 16f
        })
        val buttons = LinearLayout(activity).apply { orientation = LinearLayout.HORIZONTAL }
        buttons.addView(Button(activity).apply {
            text = "Copier"
            setOnClickListener {
                activity.getSystemService(ClipboardManager::class.java)
                    .setPrimaryClip(ClipData.newPlainText("Rapport", report))
                Toast.makeText(activity, "Rapport copié", Toast.LENGTH_SHORT).show()
            }
        })
        buttons.addView(Button(activity).apply {
            text = "Partager"
            setOnClickListener {
                val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, report)
                activity.startActivity(Intent.createChooser(send, "Partager le rapport"))
            }
        })
        buttons.addView(Button(activity).apply {
            text = "Continuer"
            setOnClickListener { onContinue() }
        })
        root.addView(buttons)
        root.addView(ScrollView(activity).apply {
            addView(TextView(activity).apply {
                text = report
                typeface = Typeface.MONOSPACE
                textSize = 11f
                setTextIsSelectable(true)
            })
        })
        activity.setContentView(root)
        return true
    }
}
