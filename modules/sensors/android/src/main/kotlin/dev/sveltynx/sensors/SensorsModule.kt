package dev.sveltynx.sensors

import android.Manifest
import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.view.Surface
import android.view.WindowManager
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The sensors that give three numbers, one number or the steps. `read` turns a reading into what JS gets. */
private class Simple(val type: Int, val read: (SensorEvent) -> Map<String, Any?>)

private fun seconds(event: SensorEvent) = event.timestamp / 1_000_000_000.0

private fun xyz(event: SensorEvent, scale: Float = 1f) = mapOf(
	"x" to (event.values[0] / scale).toDouble(),
	"y" to (event.values[1] / scale).toDouble(),
	"z" to (event.values[2] / scale).toDouble(),
	"timestamp" to seconds(event),
)

private val SIMPLE = mapOf(
	// In g, like Expo.
	"accelerometer" to Simple(Sensor.TYPE_ACCELEROMETER) { xyz(it, SensorManager.GRAVITY_EARTH) },
	// In radians per second.
	"gyroscope" to Simple(Sensor.TYPE_GYROSCOPE) { xyz(it) },
	// In microtesla.
	"magnetometer" to Simple(Sensor.TYPE_MAGNETIC_FIELD) { xyz(it) },
	"magnetometerUncalibrated" to Simple(Sensor.TYPE_MAGNETIC_FIELD_UNCALIBRATED) { xyz(it) },
	// In hectopascals.
	"barometer" to Simple(Sensor.TYPE_PRESSURE) {
		mapOf("pressure" to it.values[0].toDouble(), "timestamp" to seconds(it))
	},
	// In lux.
	"light" to Simple(Sensor.TYPE_LIGHT) {
		mapOf("illuminance" to it.values[0].toDouble(), "timestamp" to seconds(it))
	},
)

/** What the device motion is made from. */
private val MOTION = listOf(
	Sensor.TYPE_GYROSCOPE,
	Sensor.TYPE_ACCELEROMETER,
	Sensor.TYPE_LINEAR_ACCELERATION,
	Sensor.TYPE_ROTATION_VECTOR,
	Sensor.TYPE_GRAVITY,
)

private const val DEFAULT_INTERVAL = 100.0
private const val MOTION_INTERVAL = 1000.0 / 60

/** The sensors of the phone, as expo-sensors has them. */
class SensorsModule : Module() {
	private val history by lazy { stepHistory(context) }

	private fun steps() = history ?: throw ModuleError(
		"ERR_PLAY_SERVICES_NOT_LINKED",
		"The past steps need Google Play services: set sensors.pedometerPlayServicesEnabled in sveltynx.config.js",
	)

	private val manager by lazy { context.getSystemService(Context.SENSOR_SERVICE) as SensorManager }
	private val observed = mutableSetOf<String>()
	private val listeners = mutableMapOf<String, SensorEventListener>()
	private val intervals = mutableMapOf<String, Double>()
	private var isForeground = true

	// The newest reading of each part of the device motion.
	private val motion = mutableMapOf<Int, SensorEvent>()

	// The first reading of the step counter is the one the steps are counted from.
	private var firstSteps: Float? = null

	init {
		asyncFunction("isAvailable") { args ->
			val name = args.string(0)
			if (name == "deviceMotion") {
				MOTION.all { manager.getDefaultSensor(it) != null }
			} else {
				val type = if (name == "pedometer") Sensor.TYPE_STEP_COUNTER else SIMPLE[name]?.type
				type != null && manager.getDefaultSensor(type) != null
			}
		}
		// Android needs the permission to see the physical activity for the step counter, from Android 10.
		asyncFunction("getPedometerPermissions") {
			if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
				permissions(Manifest.permission.ACTIVITY_RECOGNITION)
			} else {
				permissionResponse("granted", true)
			}
		}
		asyncFunction("requestPedometerPermissions") {
			if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
				val response = requestPermissions(Manifest.permission.ACTIVITY_RECOGNITION)
				// A listener that was waiting for the permission starts now.
				if (response["granted"] == true && "pedometer" in observed && isForeground) {
					withContext(Dispatchers.Main) { start("pedometer") }
				}
				response
			} else {
				permissionResponse("granted", true)
			}
		}
		asyncFunction("getStepCount") { args ->
			mapOf("steps" to steps().count(args.double(0).toLong(), args.double(1).toLong()).toDouble())
		}
		asyncFunction("isRecordingAvailable") { history?.isAvailable() ?: false }
		asyncFunction("subscribeRecording") { steps().subscribe() }
		asyncFunction("unsubscribeRecording") { history?.unsubscribe() }
		// Sync, so that a running sensor gets its new pace at once.
		function("setUpdateInterval") { args ->
			val name = args.string(0)
			val interval = args.double(1)
			intervals[name] = interval
			if (name in listeners) {
				stop(name)
				start(name)
			}
			null
		}
	}

	private fun interval(name: String) =
		intervals[name] ?: if (name == "deviceMotion") MOTION_INTERVAL else DEFAULT_INTERVAL

	/** Android takes microseconds, and the fastest ones need a permission that this module does not ask for. */
	// Since Android 12 only an app with HIGH_SAMPLING_RATE_SENSORS in its manifest may go faster than
	// 200 times a second; the others get a SecurityException. The module does not ask for it, as Expo's.
	private val fast by lazy {
		Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
			context.checkSelfPermission("android.permission.HIGH_SAMPLING_RATE_SENSORS") ==
			android.content.pm.PackageManager.PERMISSION_GRANTED
	}

	private fun period(name: String) = maxOf((interval(name) * 1000).toInt(), if (fast) 0 else 5000)

	override fun onObserve(event: String, observed: Boolean) {
		stop(event)
		if (observed) {
			this.observed.add(event)
			if (isForeground) start(event)
		} else {
			this.observed.remove(event)
		}
	}

	private fun start(name: String) {
		if (name in listeners) return
		when {
			name == "deviceMotion" -> startMotion()
			name == "pedometer" -> startSteps()
			else -> SIMPLE[name]?.let { startSimple(name, it) }
		}
	}

	private fun stop(name: String) {
		listeners.remove(name)?.let(manager::unregisterListener)
		if (name == "deviceMotion") motion.clear()
		if (name == "pedometer") firstSteps = null
	}

	private fun register(name: String, listener: SensorEventListener, type: Int, period: Int) {
		val sensor = manager.getDefaultSensor(type) ?: return
		manager.registerListener(listener, sensor, period)
		listeners[name] = listener
	}

	private fun startSimple(name: String, sensor: Simple) {
		var last = 0L
		val listener = object : SensorEventListener {
			override fun onSensorChanged(event: SensorEvent) {
				val now = System.currentTimeMillis()
				if (now - last <= interval(name)) return
				last = now
				emit(name, sensor.read(event))
			}

			override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) = Unit
		}
		register(name, listener, sensor.type, period(name))
	}

	private fun startSteps() {
		if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
			// Without it Android gives no steps, and no error.
			val granted = permissions(Manifest.permission.ACTIVITY_RECOGNITION)["granted"] == true
			if (!granted) return
		}
		firstSteps = null
		val listener = object : SensorEventListener {
			override fun onSensorChanged(event: SensorEvent) {
				// The counter counts since the phone started: the first reading is the zero.
				val first = firstSteps ?: (event.values[0] - 1).also { firstSteps = it }
				emit("pedometer", mapOf("steps" to (event.values[0] - first).toDouble()))
			}

			override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) = Unit
		}
		register("pedometer", listener, Sensor.TYPE_STEP_COUNTER, SensorManager.SENSOR_DELAY_NORMAL)
	}

	private fun startMotion() {
		var last = 0L
		val listener = object : SensorEventListener {
			override fun onSensorChanged(event: SensorEvent) {
				motion[event.sensor.type] = event
				val now = System.currentTimeMillis()
				if (now - last <= interval("deviceMotion")) return
				last = now
				emit("deviceMotion", motionMap())
			}

			override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) = Unit
		}
		val period = period("deviceMotion")
		for (type in MOTION) {
			val sensor = manager.getDefaultSensor(type) ?: continue
			manager.registerListener(listener, sensor, period)
		}
		listeners["deviceMotion"] = listener
	}

	// The parts of the device motion that the phone has not sent yet are missing, as in Expo.
	private fun motionMap(): Map<String, Any?> {
		val rotationMatrix = FloatArray(9)
		val angles = FloatArray(3)
		val map = mutableMapOf<String, Any?>(
			"acceleration" to null,
			"rotationRate" to null,
			"interval" to interval("deviceMotion") / 1000,
			"orientation" to orientation(),
		)
		motion[Sensor.TYPE_LINEAR_ACCELERATION]?.let { map["acceleration"] = xyz(it) }
		val accelerometer = motion[Sensor.TYPE_ACCELEROMETER]
		val gravity = motion[Sensor.TYPE_GRAVITY]
		if (accelerometer != null && gravity != null) {
			// What Expo makes of the two: not the raw reading.
			map["accelerationIncludingGravity"] = mapOf(
				"x" to (accelerometer.values[0] - 2 * gravity.values[0]).toDouble(),
				"y" to (accelerometer.values[1] - 2 * gravity.values[1]).toDouble(),
				"z" to (accelerometer.values[2] - 2 * gravity.values[2]).toDouble(),
				"timestamp" to seconds(accelerometer),
			)
		}
		motion[Sensor.TYPE_GYROSCOPE]?.let {
			map["rotationRate"] = mapOf(
				"alpha" to Math.toDegrees(it.values[0].toDouble()),
				"beta" to Math.toDegrees(it.values[1].toDouble()),
				"gamma" to Math.toDegrees(it.values[2].toDouble()),
				"timestamp" to seconds(it),
			)
		}
		motion[Sensor.TYPE_ROTATION_VECTOR]?.let {
			SensorManager.getRotationMatrixFromVector(rotationMatrix, it.values)
			SensorManager.getOrientation(rotationMatrix, angles)
			map["rotation"] = mapOf(
				"alpha" to (-angles[0]).toDouble(),
				"beta" to (-angles[1]).toDouble(),
				"gamma" to angles[2].toDouble(),
				"timestamp" to seconds(it),
			)
		}
		return map
	}

	private fun orientation(): Int {
		@Suppress("DEPRECATION")
		val rotation = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
			activity.display?.rotation
		} else {
			(context.getSystemService(Context.WINDOW_SERVICE) as WindowManager).defaultDisplay.rotation
		}
		return when (rotation) {
			Surface.ROTATION_90 -> 90
			Surface.ROTATION_180 -> 180
			Surface.ROTATION_270 -> -90
			else -> 0
		}
	}

	// No sensor runs while the app is not in front, and they start again when it comes back.
	override fun onBackground() {
		isForeground = false
		for (name in listeners.keys.toList()) stop(name)
	}

	override fun onForeground() {
		isForeground = true
		for (name in observed) start(name)
	}

	override fun onDestroy() {
		for (name in listeners.keys.toList()) stop(name)
	}
}
