package dev.sveltynx.location

import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.location.Location
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import dev.sveltynx.Options
import dev.sveltynx.Task
import dev.sveltynx.TaskConsumer
import dev.sveltynx.Tasks
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

private const val UPDATES = "dev.sveltynx.location.UPDATES"
private const val REGION = "dev.sveltynx.location.REGION"

/**
 * The tasks of `startLocationUpdatesAsync` and `startGeofencingAsync`. Android delivers positions and
 * regions to a `PendingIntent`, which starts the app's process if it is not running, so they go on
 * after the app is swiped away. A reboot or an update of the app ends them: [LocationBoot] starts them
 * again.
 */
@SuppressLint("MissingPermission")
class LocationTasks : TaskConsumer {
	override fun stop(context: Context, task: Task) = Companion.stop(context, task)

	companion object {
		fun start(context: Context, task: Task) {
			val manager = context.getSystemService(LocationManager::class.java)
			val options = Options(task.options)
			when (task.type) {
				"location" -> {
					val request = request(options)
					val delivery = updates(context, task.name)
					for (provider in providers(context, manager, options.accuracy())) {
						if (Build.VERSION.SDK_INT >= 31) {
							manager.requestLocationUpdates(provider, request.toLocationRequest(), delivery)
						} else {
							manager.requestLocationUpdates(provider, request.intervalMillis, request.minUpdateDistanceMeters, delivery)
						}
					}
					if (options.options("foregroundService").keys.isNotEmpty()) LocationService.update(context)
				}
				"geofencing" -> {
					if (ContextCompat.checkSelfPermission(context, ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) return
					for (region in regions(task)) {
						manager.addProximityAlert(
							region.double("latitude"), region.double("longitude"), region.double("radius").toFloat(), -1,
							alert(context, task.name, region.string("identifier")),
						)
					}
				}
			}
		}

		fun stop(context: Context, task: Task) {
			val manager = context.getSystemService(LocationManager::class.java)
			when (task.type) {
				"location" -> {
					manager.removeUpdates(updates(context, task.name))
					LocationService.update(context)
				}
				"geofencing" -> for (region in regions(task)) {
					manager.removeProximityAlert(alert(context, task.name, region.string("identifier")))
				}
			}
		}

		/** After a reboot or an update, which forgot what Android was asked for. */
		fun restore(context: Context) {
			for (task in Tasks.all(context)) {
				if (task.type == "location" || task.type == "geofencing") {
					runCatching { start(context, task) }.onFailure { Log.w("sveltynx", "Could not start ${task.name} again", it) }
				}
			}
		}

		internal fun regions(task: Task): List<Options> =
			(task.options["regions"] as? List<*>).orEmpty().map {
				@Suppress("UNCHECKED_CAST")
				Options(it as Map<String, Any?>)
			}

		/** One for each task, which the address tells apart. */
		private fun updates(context: Context, name: String) = pending(context, UPDATES, Uri.Builder().scheme("sveltynx-task").authority("location").appendPath(name).build())

		private fun alert(context: Context, name: String, region: String) = pending(
			context, REGION,
			Uri.Builder().scheme("sveltynx-task").authority("geofencing").appendPath(name).appendPath(region).build(),
		)

		/** Mutable, as Android puts the positions in it. */
		private fun pending(context: Context, action: String, address: Uri): PendingIntent {
			val intent = Intent(context, LocationReceiver::class.java).setAction(action).setData(address)
			val flags = PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
			return PendingIntent.getBroadcast(context, 0, intent, flags)
		}
	}
}

/** Gets positions and regions, and runs the task, without a page if there is none. */
class LocationReceiver : BroadcastReceiver() {
	override fun onReceive(context: Context, intent: Intent) {
		val segments = intent.data?.pathSegments.orEmpty()
		val name = segments.firstOrNull() ?: return
		val task = Tasks.find(context, name)
		if (task == null) {
			// Unregistered in another way, such as by `unregisterAllTasksAsync` before a reboot.
			Log.w("sveltynx", "Positions came for $name, which is not registered")
			return
		}
		val data: Map<String, Any?> = when (intent.action) {
			UPDATES -> {
				val locations = locations(intent)
				if (locations.isEmpty()) return
				mapOf("locations" to locations.map(Location::toMap))
			}
			REGION -> {
				val identifier = segments.getOrNull(1) ?: return
				val region = LocationTasks.regions(task).firstOrNull { it.stringOrNull("identifier") == identifier } ?: return
				val entering = intent.getBooleanExtra(LocationManager.KEY_PROXIMITY_ENTERING, false)
				val wanted = region.booleanOrNull(if (entering) "notifyOnEnter" else "notifyOnExit") ?: true
				if (!wanted) return
				mapOf(
					"eventType" to if (entering) 1 else 2,
					"region" to region.keys.associateWith { Tasks.plain(region[it]) } + ("state" to if (entering) 1 else 2),
				)
			}
			else -> return
		}
		// Android waits for a broadcast that runs on for at most a minute.
		val done = goAsync()
		scope.launch {
			try {
				order.withLock {
					val result = Tasks.run(context, name, data, timeoutMillis = 50_000)
					if (result.error != null) Log.w("sveltynx", "The location task $name failed: ${result.error}")
				}
			} finally {
				done.finish()
			}
		}
	}

	private fun locations(intent: Intent): List<Location> {
		if (Build.VERSION.SDK_INT >= 31) {
			val many = intent.getParcelableArrayListExtra(LocationManager.KEY_LOCATIONS, Location::class.java)
			if (!many.isNullOrEmpty()) return many
		}
		@Suppress("DEPRECATION")
		val one = if (Build.VERSION.SDK_INT >= 33) {
			intent.getParcelableExtra(LocationManager.KEY_LOCATION_CHANGED, Location::class.java)
		} else {
			intent.getParcelableExtra(LocationManager.KEY_LOCATION_CHANGED)
		}
		return listOfNotNull(one)
	}

	private companion object {
		val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

		/** One task after the other, in the order the positions came. */
		val order = Mutex()
	}
}

/** Starts the tasks again after a reboot or an update of the app. */
class LocationBoot : BroadcastReceiver() {
	override fun onReceive(context: Context, intent: Intent) {
		if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
			LocationTasks.restore(context)
		}
	}
}

/**
 * Keeps the app's process running while a task with `foregroundService` follows the phone, so
 * positions come as often as asked. Android shows its notification.
 */
class LocationService : Service() {
	override fun onBind(intent: Intent?): IBinder? = null

	override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
		val wanted = wanted(this)
		if (wanted == null) {
			stopSelf()
			return START_NOT_STICKY
		}
		val manager = getSystemService(NotificationManager::class.java)
		if (Build.VERSION.SDK_INT >= 26) {
			manager.createNotificationChannel(NotificationChannel(CHANNEL, "Location", NotificationManager.IMPORTANCE_LOW))
		}
		val service = Options(wanted.options).options("foregroundService")
		val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
			PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE)
		}
		val notification = NotificationCompat.Builder(this, CHANNEL)
			.setContentTitle(service.stringOrNull("notificationTitle"))
			.setContentText(service.stringOrNull("notificationBody"))
			.setSmallIcon(applicationInfo.icon)
			.setOngoing(true)
			.setContentIntent(open)
			.apply { service.stringOrNull("notificationColor")?.let { runCatching { setColor(Color.parseColor(it)) } } }
			.build()
		// A Live Activity that took this one's place before the service got here keeps it.
		val shown = if (Build.VERSION.SDK_INT < 26) null else manager.activeNotifications
			.firstOrNull { it.id == ID && it.tag == null && it.notification.channelId != CHANNEL }?.notification
		val type = if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION else 0
		try {
			ServiceCompat.startForeground(this, ID, shown ?: notification, type)
		} catch (refused: Exception) {
			// Android refuses one from the background, as after a reboot without the background permission.
			Log.w("sveltynx", "The location service could not start", refused)
			stopSelf()
		}
		return START_STICKY
	}

	override fun onTaskRemoved(rootIntent: Intent?) {
		val service = wanted(this)?.let { Options(it.options).options("foregroundService") }
		if (service?.booleanOrNull("killServiceOnDestroy") == true) {
			for (task in Tasks.ofType(this, "location")) Tasks.unregister(this, task.name)
			stopSelf()
		}
		super.onTaskRemoved(rootIntent)
	}

	internal companion object {
		private const val CHANNEL = "sveltynx-location"
		private const val ID = 0x5e17

		/** The first task that wants the service. */
		fun wanted(context: Context): Task? = Tasks.ofType(context, "location")
			.firstOrNull { Options(it.options).options("foregroundService").keys.isNotEmpty() }

		/** Starts it while a task wants it, and stops it after. */
		fun update(context: Context) {
			val intent = Intent(context, LocationService::class.java)
			val isDeclared = context.packageManager.queryIntentServices(intent, 0).isNotEmpty()
			if (!isDeclared) return
			if (wanted(context) == null) context.stopService(intent)
			else runCatching { ContextCompat.startForegroundService(context, intent) }
				.onFailure { Log.w("sveltynx", "The location service could not start", it) }
		}
	}
}
