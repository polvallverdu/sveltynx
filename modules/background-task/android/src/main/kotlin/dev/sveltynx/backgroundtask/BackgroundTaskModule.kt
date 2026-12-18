package dev.sveltynx.backgroundtask

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.util.Log
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import dev.sveltynx.Module
import dev.sveltynx.Task
import dev.sveltynx.TaskConsumer
import dev.sveltynx.Tasks
import java.util.concurrent.TimeUnit

private const val TYPE = "backgroundTask"
private const val WORK = "sveltynx-background-task"

class BackgroundTaskModule : Module() {
	init {
		asyncFunction("status") {
			val manager = context.getSystemService(ActivityManager::class.java)
			// The user can stop an app's work in the battery settings.
			if (Build.VERSION.SDK_INT >= 28 && manager.isBackgroundRestricted) 1 else 2
		}
		asyncFunction("register") { args ->
			Tasks.register(context, args.string(0), TYPE, Tasks.plain(args.options(1)) as Map<String, Any?>)
			BackgroundTaskScheduler.schedule(context)
		}
		asyncFunction("trigger") {
			WorkManager.getInstance(context).enqueueUniqueWork(
				"$WORK-now", ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<BackgroundTaskWorker>().build(),
			)
			true
		}
	}
}

/**
 * One periodic work for all tasks, as often as the one with the shortest interval asks. WorkManager
 * keeps it after a reboot. Android runs it in a window of the interval, later when the phone sleeps.
 */
class BackgroundTaskScheduler : TaskConsumer {
	override fun stop(context: Context, task: Task) = schedule(context)

	companion object {
		fun schedule(context: Context) {
			val manager = WorkManager.getInstance(context)
			val tasks = Tasks.ofType(context, TYPE)
			if (tasks.isEmpty()) {
				manager.cancelUniqueWork(WORK)
				return
			}
			val minutes = tasks.minOf { (it.options["minimumInterval"] as? Number)?.toLong() ?: (12 * 60L) }
				.coerceAtLeast(15)
			val request = PeriodicWorkRequestBuilder<BackgroundTaskWorker>(minutes, TimeUnit.MINUTES)
				.setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
				.addTag(WORK)
				.build()
			// Kept as it is if the interval did not change, so the next run is not put off.
			manager.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.UPDATE, request)
		}
	}
}

class BackgroundTaskWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
	override suspend fun doWork(): Result {
		var failed = false
		for (task in Tasks.ofType(applicationContext, TYPE)) {
			// WorkManager gives a worker 10 minutes.
			val result = Tasks.run(applicationContext, task.name, null, timeoutMillis = 9 * 60_000L)
			if (result.error != null) Log.w("sveltynx", "The background task ${task.name} failed: ${result.error}")
			failed = failed || result.error != null || result.value == 2
		}
		return if (failed) Result.failure() else Result.success()
	}
}
