package dev.sveltynx.sensors

import android.content.Context
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.fitness.FitnessLocal
import com.google.android.gms.fitness.LocalRecordingClient
import com.google.android.gms.fitness.data.LocalDataType
import com.google.android.gms.fitness.data.LocalField
import com.google.android.gms.fitness.request.LocalDataReadRequest
import com.google.android.gms.tasks.Task
import dev.sveltynx.ModuleError
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeout

internal fun stepHistory(context: Context): StepHistory? = PlayServicesSteps(context)

/** Google's Recording API, as in Expo. It keeps the steps on the phone, for up to ten days. */
private class PlayServicesSteps(private val context: Context) : StepHistory {
	private val client by lazy { FitnessLocal.getLocalRecordingClient(context) }

	override fun isAvailable() = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(
		context,
		LocalRecordingClient.LOCAL_RECORDING_CLIENT_MIN_VERSION_CODE,
	) == ConnectionResult.SUCCESS

	private fun needAvailable() {
		if (!isAvailable()) throw ModuleError("ERR_UNAVAILABLE", "Pedometer Recording API is not available on this device.")
	}

	override suspend fun subscribe() {
		needAvailable()
		client.subscribe(LocalDataType.TYPE_STEP_COUNT_DELTA).await()
	}

	override suspend fun unsubscribe() {
		if (isAvailable()) client.unsubscribe(LocalDataType.TYPE_STEP_COUNT_DELTA).await()
	}

	override suspend fun count(start: Long, end: Long): Long {
		needAvailable()
		// The request refuses an end that is not after the start.
		if (end <= start) return 0
		val request = LocalDataReadRequest.Builder()
			.aggregate(LocalDataType.TYPE_STEP_COUNT_DELTA)
			.bucketByTime(1, TimeUnit.DAYS)
			.setTimeRange(start, end, TimeUnit.MILLISECONDS)
			.build()
		val response = client.readData(request).await()
		if (!response.status.isSuccess) {
			throw ModuleError("ERR_READ_DATA_FAILED", "Reading the steps failed: ${response.status.statusMessage}")
		}
		return response.buckets.flatMap { it.dataSets }.flatMap { it.dataPoints }
			.sumOf { it.getValue(LocalField.FIELD_STEPS).asInt().toLong() }
	}
}

private suspend fun <T> Task<T>.await(): T = withTimeout(30_000) {
	suspendCancellableCoroutine { continuation ->
		addOnCompleteListener { task ->
			when {
				task.isSuccessful -> continuation.resume(task.result)
				task.exception is SecurityException -> continuation.resumeWithException(
					ModuleError("ERR_MISSING_PERMISSIONS", "It needs the permission ACTIVITY_RECOGNITION", task.exception),
				)
				else -> continuation.resumeWithException(
					ModuleError("ERR_TASK_FAILED", task.exception?.message ?: "Google Play services failed", task.exception),
				)
			}
		}
	}
}
