package ma.welo.prieres.ui

import android.Manifest
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bedtime
import androidx.compose.material.icons.rounded.Brightness4
import androidx.compose.material.icons.rounded.Brightness6
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.WbSunny
import androidx.compose.material.icons.rounded.WbTwilight
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeFlexibleTopAppBar
import androidx.compose.material3.LinearWavyProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import ma.welo.prieres.data.Cities
import ma.welo.prieres.data.DateFormat
import ma.welo.prieres.data.MoroccoTime
import ma.welo.prieres.data.Place
import ma.welo.prieres.data.Prayer
import ma.welo.prieres.data.PrayerCalculator
import ma.welo.prieres.data.Settings
import ma.welo.prieres.data.SettingsStore
import ma.welo.prieres.data.TimeFormat
import ma.welo.prieres.data.capitalized
import ma.welo.prieres.data.toCountdown
import ma.welo.prieres.widget.WidgetUpdates
import java.time.Duration
import java.time.ZonedDateTime
import java.util.Locale

private val Prayer.icon: ImageVector
    get() = when (this) {
        Prayer.FAJR -> Icons.Rounded.WbTwilight
        Prayer.SUNRISE -> Icons.Rounded.WbSunny
        Prayer.DHUHR -> Icons.Rounded.LightMode
        Prayer.ASR -> Icons.Rounded.Brightness6
        Prayer.MAGHRIB -> Icons.Rounded.Brightness4
        Prayer.ISHA -> Icons.Rounded.Bedtime
    }

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun PrayerScreen() {
    val context = LocalContext.current
    val store = remember { SettingsStore(context) }
    var settings by remember { mutableStateOf(store.load()) }
    fun update(s: Settings) {
        settings = s
        store.save(s)
        WidgetUpdates.refreshAsync(context)
    }

    var now by remember { mutableStateOf(MoroccoTime.now()) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(1000 - System.currentTimeMillis() % 1000)
            now = MoroccoTime.now()
        }
    }

    var dayOffset by rememberSaveable { mutableIntStateOf(0) }
    val date = now.toLocalDate().plusDays(dayOffset.toLong())
    val times = remember(settings, date) { settings.times(date) }
    val (next, previous) = remember(settings, now.toEpochSecond() / 10) { settings.nextAndPrevious(now) }

    var showCities by rememberSaveable { mutableStateOf(false) }
    var showSettings by rememberSaveable { mutableStateOf(false) }
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
        if (granted.values.none { it }) {
            scope.launch { snackbar.showSnackbar("Autorisation de localisation refusée") }
            return@rememberLauncherForActivityResult
        }
        requestLocation(context) { loc ->
            if (loc == null) {
                scope.launch { snackbar.showSnackbar("Position indisponible, choisissez une ville") }
            } else {
                val near = Cities.nearest(loc.latitude, loc.longitude)
                update(settings.copy(place = Place("Près de ${near.name}", loc.latitude, loc.longitude, fromGps = true)))
                showCities = false
            }
        }
    }
    val askLocation = {
        permission.launch(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION))
    }

    val scrollBehavior = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    Scaffold(
        modifier = Modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            LargeFlexibleTopAppBar(
                title = { Text("Heures de prière") },
                subtitle = { Text("مواقيت الصلاة") },
                actions = {
                    IconButton(onClick = { showSettings = true }) {
                        Icon(Icons.Rounded.Tune, contentDescription = "Réglages")
                    }
                },
                scrollBehavior = scrollBehavior,
            )
        },
    ) { padding ->
        LazyColumn(
            contentPadding = PaddingValues(
                start = 16.dp, end = 16.dp,
                top = padding.calculateTopPadding() + 4.dp,
                bottom = padding.calculateBottomPadding() + 24.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            item {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(bottom = 12.dp)) {
                    FilledTonalButton(onClick = { showCities = true }) {
                        Icon(Icons.Rounded.LocationOn, null, Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(settings.place.name)
                    }
                    Spacer(Modifier.width(8.dp))
                    FilledTonalIconButton(onClick = askLocation) {
                        Icon(Icons.Rounded.MyLocation, contentDescription = "Utiliser ma position")
                    }
                }
            }

            item {
                val total = Duration.between(previous, next.second).seconds.toFloat()
                val elapsed = Duration.between(previous, now).seconds.toFloat()
                NextPrayerCard(
                    prayer = next.first,
                    time = next.second,
                    remaining = Duration.between(now, next.second),
                    progress = (elapsed / total).coerceIn(0f, 1f),
                )
                Spacer(Modifier.height(16.dp))
            }

            item {
                DateNavigator(
                    title = date.format(DateFormat).capitalized(),
                    hijri = settings.hijri(date),
                    isToday = dayOffset == 0,
                    onPrevious = { dayOffset-- },
                    onNext = { dayOffset++ },
                    onToday = { dayOffset = 0 },
                )
                Spacer(Modifier.height(8.dp))
            }

            val entries = Prayer.entries
            items(entries, key = { it.name }) { p ->
                val index = entries.indexOf(p)
                PrayerRow(
                    prayer = p,
                    time = times[p],
                    first = index == 0,
                    last = index == entries.lastIndex,
                    highlighted = dayOffset == 0 && p == next.first && next.second.toLocalDate() == date,
                    passed = times[p].isBefore(now),
                )
            }

            item {
                Text(
                    "Méthode du ministère des Habous : Fajr ${PrayerCalculator.FAJR_ANGLE.toInt()}°, " +
                        "Icha ${PrayerCalculator.ISHA_ANGLE.toInt()}°, Asr malékite, " +
                        "précaution de 5 min pour Dhuhr et Maghrib.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 16.dp, start = 8.dp, end = 8.dp),
                )
            }
        }
    }

    if (showCities) {
        CitySheet(
            current = settings.place,
            onDismiss = { showCities = false },
            onLocate = askLocation,
            onSelect = {
                update(settings.copy(place = Place(it.name, it.latitude, it.longitude, fromGps = false)))
                showCities = false
            },
        )
    }
    if (showSettings) {
        SettingsSheet(settings = settings, onChange = ::update, onDismiss = { showSettings = false })
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun NextPrayerCard(prayer: Prayer, time: ZonedDateTime, remaining: Duration, progress: Float) {
    Surface(
        shape = RoundedCornerShape(32.dp),
        color = MaterialTheme.colorScheme.primaryContainer,
        contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(24.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Prochaine prière", style = MaterialTheme.typography.labelLarge, modifier = Modifier.weight(1f))
                Icon(prayer.icon, contentDescription = null)
            }
            Spacer(Modifier.height(8.dp))
            Row(verticalAlignment = Alignment.Bottom) {
                Text(prayer.label, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.width(12.dp))
                Text(prayer.arabic, style = MaterialTheme.typography.titleLarge, modifier = Modifier.alpha(0.8f))
            }
            Text(
                time.format(TimeFormat),
                style = MaterialTheme.typography.displayLarge,
                fontWeight = FontWeight.Bold,
            )
            Text("dans ${remaining.toCountdown()}", style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.height(16.dp))
            LinearWavyProgressIndicator(
                progress = { progress },
                modifier = Modifier.fillMaxWidth(),
                color = MaterialTheme.colorScheme.primary,
                trackColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.2f),
            )
        }
    }
}

@Composable
private fun DateNavigator(
    title: String,
    hijri: String,
    isToday: Boolean,
    onPrevious: () -> Unit,
    onNext: () -> Unit,
    onToday: () -> Unit,
) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        IconButton(onClick = onPrevious) { Icon(Icons.Rounded.ChevronLeft, "Jour précédent") }
        Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(hijri, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            AnimatedVisibility(!isToday) {
                TextButton(onClick = onToday) { Text("Revenir à aujourd'hui") }
            }
        }
        IconButton(onClick = onNext) { Icon(Icons.Rounded.ChevronRight, "Jour suivant") }
    }
}

@Composable
private fun PrayerRow(
    prayer: Prayer,
    time: ZonedDateTime,
    first: Boolean,
    last: Boolean,
    highlighted: Boolean,
    passed: Boolean,
) {
    val big = 24.dp
    val small = 6.dp
    val shape = RoundedCornerShape(
        topStart = if (first) big else small, topEnd = if (first) big else small,
        bottomStart = if (last) big else small, bottomEnd = if (last) big else small,
    )
    val colors = MaterialTheme.colorScheme
    Surface(
        shape = if (highlighted) RoundedCornerShape(big) else shape,
        color = if (highlighted) colors.secondaryContainer else colors.surfaceContainer,
        contentColor = if (highlighted) colors.onSecondaryContainer else colors.onSurface,
        modifier = Modifier.fillMaxWidth().alpha(if (passed && !highlighted) 0.6f else 1f),
    ) {
        Row(Modifier.padding(horizontal = 16.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(40.dp).clip(CircleShape)
                    .background(if (highlighted) colors.secondary else colors.surfaceContainerHighest),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    prayer.icon, contentDescription = null, modifier = Modifier.size(22.dp),
                    tint = if (highlighted) colors.onSecondary else colors.onSurfaceVariant,
                )
            }
            Spacer(Modifier.width(16.dp))
            Column(Modifier.weight(1f)) {
                Text(prayer.label, style = MaterialTheme.typography.titleMedium)
                Text(prayer.arabic, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.alpha(0.75f))
            }
            Text(
                time.format(TimeFormat),
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = if (highlighted) FontWeight.Bold else FontWeight.Medium,
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CitySheet(
    current: Place,
    onDismiss: () -> Unit,
    onLocate: () -> Unit,
    onSelect: (ma.welo.prieres.data.City) -> Unit,
) {
    var query by rememberSaveable { mutableStateOf("") }
    val filtered = remember(query) {
        val q = query.normalize()
        Cities.all.filter { q.isEmpty() || it.name.normalize().contains(q) || it.arabic.contains(query.trim()) }
            .sortedBy { it.name.normalize() }
    }
    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(Modifier.padding(horizontal = 16.dp)) {
            Text("Choisir une ville", style = MaterialTheme.typography.titleLarge)
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                leadingIcon = { Icon(Icons.Rounded.Search, null) },
                placeholder = { Text("Rechercher") },
                singleLine = true,
                shape = RoundedCornerShape(28.dp),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        LazyColumn(Modifier.navigationBarsPadding()) {
            item {
                ListItem(
                    headlineContent = { Text("Utiliser ma position") },
                    supportingContent = { Text("Calcul aux coordonnées exactes") },
                    leadingContent = { Icon(Icons.Rounded.MyLocation, null) },
                    modifier = Modifier.clickable(onClick = onLocate),
                    colors = ListItemDefaults.colors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow),
                )
                HorizontalDivider()
            }
            items(filtered, key = { it.name }) { city ->
                val selected = !current.fromGps && current.name == city.name
                ListItem(
                    headlineContent = { Text(city.name) },
                    supportingContent = { Text(city.arabic) },
                    trailingContent = { if (selected) Icon(Icons.Rounded.Check, "Sélectionnée") },
                    modifier = Modifier.clickable { onSelect(city) },
                    colors = ListItemDefaults.colors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow),
                )
            }
        }
    }
}

private fun String.normalize(): String =
    java.text.Normalizer.normalize(trim().lowercase(Locale.FRENCH), java.text.Normalizer.Form.NFD)
        .replace(Regex("\\p{Mn}+"), "")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SettingsSheet(settings: Settings, onChange: (Settings) -> Unit, onDismiss: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss) {
        LazyColumn(
            Modifier.navigationBarsPadding(),
            contentPadding = PaddingValues(horizontal = 24.dp, vertical = 8.dp),
        ) {
            item {
                Text("Réglages", style = MaterialTheme.typography.titleLarge)
                Spacer(Modifier.height(16.dp))
                Text("Date hégirienne", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
                Stepper(
                    label = settings.hijri(settings.today()),
                    value = settings.hijriOffset,
                    suffix = "j",
                    range = -2..2,
                    onChange = { onChange(settings.copy(hijriOffset = it)) },
                )
                Text(
                    "Ajustez d'un jour selon l'observation du croissant annoncée au Maroc.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(20.dp))
                Text("Ajustements (minutes)", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
                Text(
                    "Appliqués en plus de la méthode officielle, pour coller à votre mosquée.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            items(Prayer.entries) { p ->
                Stepper(
                    label = p.label,
                    value = settings.offsets[p] ?: 0,
                    suffix = "min",
                    range = -15..15,
                    onChange = { onChange(settings.copy(offsets = settings.offsets + (p to it))) },
                )
            }
            item {
                Spacer(Modifier.height(12.dp))
                OutlinedButton(
                    onClick = {
                        onChange(settings.copy(hijriOffset = 0, offsets = Prayer.entries.associateWith { 0 }))
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("Réinitialiser") }
                Spacer(Modifier.height(16.dp))
            }
        }
    }
}

@Composable
private fun Stepper(label: String, value: Int, suffix: String, range: IntRange, onChange: (Int) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
        FilledTonalIconButton(onClick = { onChange(value - 1) }, enabled = value > range.first) {
            Icon(Icons.Rounded.Remove, "Moins")
        }
        Text(
            (if (value > 0) "+$value" else "$value") + " $suffix",
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.width(64.dp),
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
        )
        FilledTonalIconButton(onClick = { onChange(value + 1) }, enabled = value < range.last) {
            Icon(Icons.Rounded.Add, "Plus")
        }
    }
}
