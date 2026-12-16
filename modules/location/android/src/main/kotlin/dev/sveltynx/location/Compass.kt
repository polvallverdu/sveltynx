package dev.sveltynx.location

import android.hardware.GeomagneticField
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.os.SystemClock
import kotlin.math.abs

/** Tells the heading when it turned by more than two degrees, at most 20 times in a second. */
internal class Compass private constructor(
	private val sensors: SensorManager,
	private val gravity: Sensor,
	private val magnet: Sensor,
	private val place: () -> Location?,
	private val tell: (Map<String, Any?>) -> Unit,
) : SensorEventListener {
	private val down = FloatArray(3)
	private val north = FloatArray(3)
	private var hasDown = false
	private var hasNorth = false
	private var accuracy = 0
	private var told = -1000f
	private var toldAccuracy = -1
	private var toldAt = 0L
	private var declination: Float? = null

	fun start() {
		declination = place()?.let {
			GeomagneticField(
				it.latitude.toFloat(), it.longitude.toFloat(), it.altitude.toFloat(), System.currentTimeMillis(),
			).declination
		}
		sensors.registerListener(this, gravity, SensorManager.SENSOR_DELAY_UI)
		sensors.registerListener(this, magnet, SensorManager.SENSOR_DELAY_UI)
	}

	fun stop() = sensors.unregisterListener(this)

	override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) {}

	override fun onSensorChanged(event: SensorEvent) {
		if (event.sensor.type == Sensor.TYPE_MAGNETIC_FIELD) {
			event.values.copyInto(north, endIndex = 3)
			accuracy = event.accuracy.coerceAtLeast(0)
			hasNorth = true
		} else {
			event.values.copyInto(down, endIndex = 3)
			hasDown = true
		}
		val now = SystemClock.elapsedRealtime()
		if (!hasNorth || !hasDown || now - toldAt < 50) return
		val rotation = FloatArray(9)
		if (!SensorManager.getRotationMatrix(rotation, null, down, north)) return
		val radians = SensorManager.getOrientation(rotation, FloatArray(3))[0]
		val degrees = (Math.toDegrees(radians.toDouble()).toFloat() + 360) % 360
		val turned = abs(degrees - told).let { minOf(it, 360 - it) }
		// `getHeadingAsync` waits for a better accuracy, also if the phone lies still.
		if (told >= 0 && turned < 2 && accuracy == toldAccuracy && accuracy > 1) return
		told = degrees
		toldAccuracy = accuracy
		toldAt = now
		tell(
			mapOf(
				"trueHeading" to (declination?.let { (degrees + it + 360) % 360 } ?: -1),
				"magHeading" to degrees,
				"accuracy" to accuracy,
			),
		)
	}

	companion object {
		fun of(sensors: SensorManager, place: () -> Location?, tell: (Map<String, Any?>) -> Unit): Compass? {
			// Some phones give the pull of the earth without the shaking of the hand.
			val gravity = sensors.getDefaultSensor(Sensor.TYPE_GRAVITY)
				?: sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) ?: return null
			val magnet = sensors.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD) ?: return null
			return Compass(sensors, gravity, magnet, place, tell)
		}
	}
}
