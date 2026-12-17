package dev.sveltynx.location

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import androidx.core.content.ContextCompat
import com.google.android.gms.location.ActivityRecognition
import com.google.android.gms.location.ActivityRecognitionResult
import com.google.android.gms.location.DetectedActivity

internal fun motionActivity(context: Context, id: Int, tell: (Map<String, Any?>) -> Unit): MotionActivity? =
	PlayServicesMotion(context, id, tell)

private val KINDS = listOf("automotive", "cycling", "running", "walking", "stationary", "unknown")

private fun kindOf(activity: DetectedActivity) = when (activity.type) {
	DetectedActivity.IN_VEHICLE -> "automotive"
	DetectedActivity.ON_BICYCLE -> "cycling"
	DetectedActivity.RUNNING -> "running"
	DetectedActivity.WALKING, DetectedActivity.ON_FOOT -> "walking"
	DetectedActivity.STILL -> "stationary"
	else -> "unknown"
}

/** The numbers are Expo's: from 50 of 100 it is that activity, and from 75 the confidence is high. */
private fun state(confidence: Int) = mapOf(
	"detected" to (confidence >= 50),
	"confidence" to if (confidence >= 75) 2 else if (confidence >= 50) 1 else 0,
)

@SuppressLint("MissingPermission")
private class PlayServicesMotion(
	private val context: Context,
	id: Int,
	private val tell: (Map<String, Any?>) -> Unit,
) : BroadcastReceiver(), MotionActivity {
	private val client = ActivityRecognition.getClient(context)
	private val action = "${context.packageName}.sveltynx.MOTION_ACTIVITY.$id"
	private var isOn = false

	// Google Play services writes the activity into it, so it cannot be immutable.
	private val intent by lazy {
		val mutable = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
		PendingIntent.getBroadcast(
			context, id, Intent(action).setPackage(context.packageName), PendingIntent.FLAG_UPDATE_CURRENT or mutable,
		)
	}

	override fun start(answer: (Throwable?) -> Unit) {
		if (isOn) return answer(null)
		isOn = true
		ContextCompat.registerReceiver(context, this, IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED)
		client.requestActivityUpdates(0, intent).addOnCompleteListener { task ->
			if (!task.isSuccessful) stop()
			answer(task.exception)
		}
	}

	override fun stop() {
		if (!isOn) return
		isOn = false
		context.unregisterReceiver(this)
		client.removeActivityUpdates(intent)
	}

	override fun onReceive(context: Context, intent: Intent) {
		val result = ActivityRecognitionResult.extractResult(intent) ?: return
		// Walking and being on foot are the same here: the surer one counts.
		val confidence = result.probableActivities.groupBy(::kindOf).mapValues { (_, same) -> same.maxOf { it.confidence } }
		tell(
			mapOf(
				"activities" to KINDS.associateWith { state(confidence[it] ?: 0) },
				"timestamp" to System.currentTimeMillis(),
			),
		)
	}
}
