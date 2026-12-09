package ma.welo.prieres.ui

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationManager
import android.os.Build

/** Position approximative sans Google Play Services (LocationManager du système). */
@SuppressLint("MissingPermission")
fun requestLocation(context: Context, onResult: (Location?) -> Unit) {
    val lm = context.getSystemService(LocationManager::class.java)
    val providers = lm.getProviders(true)
    val last = providers.mapNotNull { runCatching { lm.getLastKnownLocation(it) }.getOrNull() }
        .maxByOrNull { it.time }
    val fresh = last != null && System.currentTimeMillis() - last.time < 30 * 60_000
    if (fresh || Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
        onResult(last)
        return
    }
    val provider = when {
        LocationManager.NETWORK_PROVIDER in providers -> LocationManager.NETWORK_PROVIDER
        LocationManager.GPS_PROVIDER in providers -> LocationManager.GPS_PROVIDER
        else -> null
    }
    if (provider == null) {
        onResult(last)
        return
    }
    lm.getCurrentLocation(provider, null, context.mainExecutor) { onResult(it ?: last) }
}
