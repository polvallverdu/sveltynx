package dev.sveltynx.location

import android.Manifest.permission.ACCESS_BACKGROUND_LOCATION
import android.Manifest.permission.ACCESS_COARSE_LOCATION
import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.Manifest.permission.ACTIVITY_RECOGNITION
import android.Manifest.permission.FOREGROUND_SERVICE_LOCATION
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.SensorManager
import android.location.Address
import android.location.Geocoder
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.CancellationSignal
import android.provider.Settings
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.core.content.ContextCompat
import androidx.core.location.LocationCompat
import androidx.core.location.LocationListenerCompat
import androidx.core.location.LocationManagerCompat
import androidx.core.location.LocationRequestCompat
import androidx.core.location.LocationRequestCompat.QUALITY_BALANCED_POWER_ACCURACY
import androidx.core.location.LocationRequestCompat.QUALITY_HIGH_ACCURACY
import androidx.core.location.LocationRequestCompat.QUALITY_LOW_POWER
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import dev.sveltynx.Tasks
import java.io.IOException
import java.util.Locale
import java.util.UUID
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine

/** "fused" joins GPS, Wi-Fi and the mobile network. Android has it from version 12. */
private const val FUSED = "fused"
private const val GPS = LocationManager.GPS_PROVIDER
private const val NETWORK = LocationManager.NETWORK_PROVIDER

/** For how long a position of the GPS is better than a new one of the network. */
private const val GPS_HOLDS_NANOS = 30_000_000_000L

/**
 * It uses Android's own `LocationManager`, so it also works on phones without Google. With Google
 * Play Services, "fused" is Google's provider anyway.
 */
@SuppressLint("MissingPermission")
class LocationModule : Module() {
	/** What `watchPositionAsync` and `watchHeadingAsync` started. It rests in the background. */
	private interface Watch {
		fun start()
		fun stop()
	}

	private val manager by lazy { context.getSystemService(LocationManager::class.java) }
	private val watches = mutableMapOf<Int, Watch>()

	init {
		asyncFunction("getPermissions") { permission() }
		asyncFunction("requestPermissions") {
			requestPermissions(ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION)
			permission()
		}
		// Android 10 asks for it on its own. Before, the location while open is the location always.
		asyncFunction("getBackgroundPermissions") { background() }
		asyncFunction("requestBackgroundPermissions") {
			// Android 11 sends the user to the settings for it, and only once the app has the location.
			if (Build.VERSION.SDK_INT >= 29 && background()["granted"] != true) requestPermissions(ACCESS_BACKGROUND_LOCATION)
			background()
		}
		asyncFunction("getMotionPermissions") { motion() }
		asyncFunction("requestMotionPermissions") {
			if (Build.VERSION.SDK_INT >= 29) requestPermissions(ACTIVITY_RECOGNITION)
			motion()
		}
		asyncFunction("status") {
			mapOf(
				"locationServicesEnabled" to isOn(),
				"backgroundModeEnabled" to isDeclared(ACCESS_BACKGROUND_LOCATION),
				"gpsAvailable" to isOn(GPS),
				"networkAvailable" to isOn(NETWORK),
				"passiveAvailable" to isOn(LocationManager.PASSIVE_PROVIDER),
			)
		}
		asyncFunction("openSettings") {
			if (!isOn()) launch(StartActivityForResult(), Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
			if (!isOn()) throw isOff()
		}
		asyncFunction("current") { args -> current(args.options(0)) }
		asyncFunction("lastKnown") { args ->
			needPermission()
			val maxAge = args.options(0).doubleOrNull("maxAge") ?: Double.MAX_VALUE
			val accuracy = args.options(0).doubleOrNull("requiredAccuracy") ?: Double.MAX_VALUE
			manager.getProviders(true)
				// With an approximate place only, some of them refuse.
				.mapNotNull { runCatching { manager.getLastKnownLocation(it) }.getOrNull() }
				.filter { System.currentTimeMillis() - it.time <= maxAge && it.accuracy <= accuracy }
				.maxByOrNull { it.time }
				?.toMap()
		}
		asyncFunction("watch", Dispatchers.Main) { args ->
			val id = args.int(0)
			val watch = when (args.string(1)) {
				"heading" -> headingWatch(id)
				"motion" -> motionWatch(id)
				else -> positionWatch(id, args.options(2))
			}
			if (watch is MotionWatch) watch.begin() else watch.start()
			watches[id] = watch
		}
		function("unwatch") { args -> watches.remove(args.int(0))?.stop() }
		asyncFunction("startUpdates", Dispatchers.Main) { args ->
			needPermission()
			val options = args.options(1)
			if (options.options("foregroundService").keys.isNotEmpty() && !isDeclared(FOREGROUND_SERVICE_LOCATION)) {
				throw ModuleError(
					"ERR_FOREGROUND_SERVICE",
					"The foreground service needs location.isAndroidForegroundServiceEnabled in sveltynx.config.js",
				)
			}
			val name = args.string(0)
			// Started again with the new options.
			Tasks.find(context, name)?.let { LocationTasks.stop(context, it) }
			Tasks.register(context, name, "location", Tasks.plain(options) as Map<String, Any?>)
			LocationTasks.start(context, Tasks.find(context, name)!!)
		}
		asyncFunction("stopUpdates", Dispatchers.Main) { args -> stopTask(args.string(0), "location") }
		asyncFunction("hasStarted") { args -> Tasks.find(context, args.string(0))?.type == args.string(1) }
		asyncFunction("startGeofencing", Dispatchers.Main) { args ->
			if (!has(ACCESS_FINE_LOCATION)) {
				throw ModuleError("ERR_LOCATION_UNAUTHORIZED", "Geofencing needs the precise location")
			}
			val name = args.string(0)
			val regions = Tasks.plain(args.options(1).list("regions")) as List<*>
			// Each region keeps its name, so the task can tell them apart.
			val named = regions.map { region ->
				@Suppress("UNCHECKED_CAST")
				val values = region as Map<String, Any?>
				values + ("identifier" to (values["identifier"] ?: UUID.randomUUID().toString()))
			}
			Tasks.find(context, name)?.let { LocationTasks.stop(context, it) }
			Tasks.register(context, name, "geofencing", mapOf("regions" to named))
			LocationTasks.start(context, Tasks.find(context, name)!!)
		}
		asyncFunction("stopGeofencing", Dispatchers.Main) { args -> stopTask(args.string(0), "geofencing") }
		asyncFunction("geocode") { args ->
			geocode(
				{ getFromLocationName(args.string(0), 1) },
				{ if (Build.VERSION.SDK_INT >= 33) getFromLocationName(args.string(0), 1, it) },
			).filter { it.hasLatitude() && it.hasLongitude() }
				.map { mapOf("latitude" to it.latitude, "longitude" to it.longitude) }
		}
		asyncFunction("reverseGeocode") { args ->
			val (latitude, longitude) = args.double(0) to args.double(1)
			geocode(
				{ getFromLocation(latitude, longitude, 1) },
				{ if (Build.VERSION.SDK_INT >= 33) getFromLocation(latitude, longitude, 1, it) },
			).map(::describe)
		}
	}

	override fun onForeground() = watches.values.forEach(Watch::start)

	override fun onBackground() = watches.values.forEach(Watch::stop)

	override fun onDestroy() {
		onBackground()
		watches.clear()
	}

	private fun stopTask(name: String, type: String) {
		val task = Tasks.find(context, name) ?: return
		if (task.type != type) throw ModuleError("ERR_TASK_TYPE", "The task $name is not a $type task")
		Tasks.unregister(context, name)
	}

	private fun isDeclared(permission: String) =
		permission in context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS)
			.requestedPermissions.orEmpty()

	private fun has(permission: String) =
		ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

	/** The user can give an approximate place only, and that is a yes too. */
	private fun permission(): Map<String, Any?> {
		val accuracy = when {
			has(ACCESS_FINE_LOCATION) -> "fine"
			has(ACCESS_COARSE_LOCATION) -> "coarse"
			else -> "none"
		}
		return permissions(ACCESS_COARSE_LOCATION) + ("android" to mapOf("accuracy" to accuracy))
	}

	private fun background(): Map<String, Any?> {
		if (Build.VERSION.SDK_INT < 29) return permission()
		val requested = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS)
			.requestedPermissions.orEmpty()
		// Not in this package's manifest: an app that has it must say so to the Play Store.
		if (ACCESS_BACKGROUND_LOCATION !in requested) {
			throw ModuleError(
				"ERR_NO_PERMISSION_IN_MANIFEST",
				"You need to add `ACCESS_BACKGROUND_LOCATION` to the AndroidManifest",
			)
		}
		return permissions(ACCESS_BACKGROUND_LOCATION)
	}

	private fun motion() =
		if (Build.VERSION.SDK_INT < 29) permissionResponse("granted", true) else permissions(ACTIVITY_RECOGNITION)

	private fun needPermission() {
		if (has(ACCESS_COARSE_LOCATION) || has(ACCESS_FINE_LOCATION)) return
		throw ModuleError("ERR_LOCATION_UNAUTHORIZED", "Not authorized to use location services")
	}

	private fun isOn() = LocationManagerCompat.isLocationEnabled(manager)

	private fun isOn(provider: String) = runCatching { manager.isProviderEnabled(provider) }.getOrDefault(false)

	private fun isOff() = ModuleError(
		"ERR_LOCATION_SETTINGS_UNSATISFIED", "Location request failed due to unsatisfied device settings",
	)

	/** Who can tell the position, the best one first. */
	private fun providers(accuracy: Int): List<String> {
		needPermission()
		if (!isOn()) throw isOff()
		return providers(context, manager, accuracy)
	}


	private suspend fun current(options: Options): Map<String, Any?> {
		for (provider in providers(options.accuracy())) {
			// Android gives up after half a minute.
			val found = suspendCancellableCoroutine<Location?> { waiting ->
				val signal = CancellationSignal()
				waiting.invokeOnCancellation { signal.cancel() }
				val executor = ContextCompat.getMainExecutor(context)
				val answer = { location: Location? -> if (waiting.isActive) waiting.resume(location) }
				if (Build.VERSION.SDK_INT >= 31) {
					manager.getCurrentLocation(provider, request(options).toLocationRequest(), signal, executor, answer)
				} else {
					LocationManagerCompat.getCurrentLocation(manager, provider, signal, executor, answer)
				}
			}
			if (found != null) return found.toMap()
		}
		throw ModuleError(
			"ERR_CURRENT_LOCATION_IS_UNAVAILABLE",
			"Current location is unavailable. Make sure that location services are enabled",
		)
	}

	private fun positionWatch(id: Int, options: Options): Watch {
		val request = request(options)
		val found = providers(options.accuracy())
		return object : Watch, LocationListenerCompat {
			private var gps = 0L

			override fun start() {
				// The user can take the permission back in the settings, and then come back.
				try {
					for (provider in found) {
						LocationManagerCompat.requestLocationUpdates(
							manager, provider, request, ContextCompat.getMainExecutor(context), this,
						)
					}
				} catch (refused: SecurityException) {
					fail(id, "Not authorized to use location services")
				}
			}

			override fun stop() = LocationManagerCompat.removeUpdates(manager, this)

			override fun onLocationChanged(location: Location) {
				val now = location.elapsedRealtimeNanos
				if (location.provider == GPS) gps = now
				if (location.provider == NETWORK && gps > 0 && now - gps < GPS_HOLDS_NANOS) return
				emit("position", mapOf("id" to id, "data" to location.toMap()))
			}
		}
	}

	private fun headingWatch(id: Int): Watch {
		val sensors = context.getSystemService(SensorManager::class.java)
		val compass = Compass.of(sensors, ::lastPlace) { heading ->
			emit("heading", mapOf("id" to id, "data" to heading))
		} ?: throw ModuleError("ERR_HEADING_UNAVAILABLE", "The phone has no compass")
		return object : Watch {
			override fun start() = compass.start()
			override fun stop() = compass.stop()
		}
	}

	private fun motionWatch(id: Int): Watch {
		val motion = motionActivity(context, id) { emit("motion", mapOf("id" to id, "data" to it)) } ?: throw ModuleError(
			"ERR_UNAVAILABLE",
			"The motion activity needs Google Play services: set location.motionActivityPlayServicesEnabled in sveltynx.config.js",
		)
		if (motion()["granted"] != true) {
			throw ModuleError("ERR_MOTION_ACTIVITY_UNAUTHORIZED", "It needs the permission ACTIVITY_RECOGNITION")
		}
		return MotionWatch(id, motion)
	}

	private inner class MotionWatch(private val id: Int, private val motion: MotionActivity) : Watch {
		/** The first time it waits for Google Play services, so that a refusal is an error of the function. */
		suspend fun begin() = suspendCancellableCoroutine { waiting ->
			waiting.invokeOnCancellation { motion.stop() }
			motion.start { error ->
				if (!waiting.isActive) return@start
				if (error == null) waiting.resume(Unit) else waiting.resumeWithException(refused(error))
			}
		}

		override fun start() = motion.start { error -> if (error != null) fail(id, refused(error).message.orEmpty()) }

		override fun stop() = motion.stop()

		private fun refused(error: Throwable) = ModuleError(
			"ERR_MOTION_ACTIVITY_UNAVAILABLE",
			"Activity recognition is not available. Is Google Play services installed and up to date? ${error.message.orEmpty()}",
			error,
		)
	}

	/** The North Pole is not where a compass points to, and the difference depends on the place. */
	private fun lastPlace(): Location? = manager.getProviders(true)
		.firstNotNullOfOrNull { runCatching { manager.getLastKnownLocation(it) }.getOrNull() }

	private fun fail(id: Int, reason: String) = emit("error", mapOf("id" to id, "reason" to reason))


	/** Android 13 has a way to ask without holding a thread. [ask] is for the older ones. */
	private suspend fun geocode(
		ask: Geocoder.() -> List<Address>?,
		askLater: Geocoder.(Geocoder.GeocodeListener) -> Unit,
	): List<Address> {
		if (!Geocoder.isPresent()) throw ModuleError("ERR_NO_GEOCODE", "Could not find the Geocoder")
		val geocoder = Geocoder(context, Locale.getDefault())
		if (Build.VERSION.SDK_INT < 33) {
			return try {
				geocoder.ask().orEmpty()
			} catch (failed: IOException) {
				throw noAnswer(failed.message)
			}
		}
		return suspendCancellableCoroutine { waiting ->
			geocoder.askLater(object : Geocoder.GeocodeListener {
				override fun onGeocode(addresses: MutableList<Address>) {
					if (waiting.isActive) waiting.resume(addresses)
				}

				override fun onError(message: String?) {
					if (waiting.isActive) waiting.resumeWithException(noAnswer(message))
				}
			})
		}
	}

	private fun noAnswer(message: String?) =
		ModuleError("ERR_GEOCODE", "An exception occurred when accessing the geocode: ${message.orEmpty()}")

	private fun describe(address: Address) = mapOf(
		"city" to address.locality,
		"district" to address.subLocality,
		"streetNumber" to address.subThoroughfare,
		"street" to address.thoroughfare,
		"region" to address.adminArea,
		"subregion" to address.subAdminArea,
		"country" to address.countryName,
		"postalCode" to address.postalCode,
		"name" to address.featureName,
		"isoCountryCode" to address.countryCode,
		"timezone" to null,
		"formattedAddress" to
			(0..address.maxAddressLineIndex).mapNotNull(address::getAddressLine).joinToString(", ").ifEmpty { null },
	)
}

/** Who can tell the position, the best one first. */
internal fun providers(context: Context, manager: LocationManager, accuracy: Int): List<String> {
	val isOn = { provider: String -> runCatching { manager.isProviderEnabled(provider) }.getOrDefault(false) }
	if (Build.VERSION.SDK_INT >= 31 && isOn(FUSED)) return listOf(FUSED)
	val fine = ContextCompat.checkSelfPermission(context, ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
	val all = if (accuracy > 3) listOf(GPS, NETWORK) else listOf(NETWORK, GPS)
	return all.filter { isOn(it) && (it != GPS || fine) }
}

internal fun request(options: Options): LocationRequestCompat {
	val (meters, milliseconds) = when (options.accuracy()) {
		1 -> 3000f to 10_000L
		2 -> 1000f to 5000L
		3 -> 100f to 3000L
		4 -> 50f to 2000L
		5 -> 25f to 1000L
		else -> 0f to 500L
	}
	val quality = when (options.accuracy()) {
		1, 2 -> QUALITY_LOW_POWER
		3 -> QUALITY_BALANCED_POWER_ACCURACY
		else -> QUALITY_HIGH_ACCURACY
	}
	return LocationRequestCompat.Builder(options.longOrNull("timeInterval") ?: milliseconds)
		.setMinUpdateDistanceMeters(options.doubleOrNull("distanceInterval")?.toFloat() ?: meters)
		.setQuality(quality)
		// The positions of meanwhile come together, which saves the battery.
		.setMaxUpdateDelayMillis(options.longOrNull("deferredUpdatesInterval") ?: 0)
		.build()
}

internal fun Options.accuracy() = intOrNull("accuracy") ?: 3

internal fun Location.toMap(): Map<String, Any?> = mapOf(
	"coords" to mapOf(
		"latitude" to latitude,
		"longitude" to longitude,
		"altitude" to if (hasAltitude()) altitude else null,
		"accuracy" to if (hasAccuracy()) accuracy else null,
		"altitudeAccuracy" to
			if (LocationCompat.hasVerticalAccuracy(this)) LocationCompat.getVerticalAccuracyMeters(this) else null,
		"heading" to if (hasBearing()) bearing else null,
		"speed" to if (hasSpeed()) speed else null,
	),
	"timestamp" to time,
	"mocked" to LocationCompat.isMock(this),
)
