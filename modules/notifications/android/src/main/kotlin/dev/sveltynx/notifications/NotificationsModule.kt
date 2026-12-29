package dev.sveltynx.notifications

import android.Manifest.permission.POST_NOTIFICATIONS
import android.Manifest.permission.SCHEDULE_EXACT_ALARM
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.core.app.NotificationManagerCompat
import androidx.lifecycle.Lifecycle
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Tasks
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

class NotificationsModule : Module() {
	private val manager by lazy { NotificationManagerCompat.from(context) }
	private val schedule by lazy { Schedule(context) }
	private val presenter by lazy { Presenter(context) }
	private val categories by lazy { Categories(context) }

	internal var hasHandler = false
		private set
	internal var hearsResponses = false
		private set
	internal val isOpen get() = activity.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)

	init {
		asyncFunction("getPermissions") { permission() }
		asyncFunction("requestPermissions") {
			if (Build.VERSION.SDK_INT >= 33) requestPermissions(POST_NOTIFICATIONS)
			permission()
		}
		asyncFunction("getExactAlarmPermissions") { exactPermission() }
		asyncFunction("requestExactAlarmPermissions") {
			if (!schedule.canBeExact) {
				val asks = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS)
				if (asks.requestedPermissions?.contains(SCHEDULE_EXACT_ALARM) != true) {
					throw ModuleError(
						"ERR_EXACT_ALARM_PERMISSION_NOT_DECLARED",
						"The app's AndroidManifest.xml does not ask for $SCHEDULE_EXACT_ALARM",
					)
				}
				launch(
					StartActivityForResult(),
					Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}")),
				)
				if (schedule.canBeExact) schedule.restore()
			}
			exactPermission()
		}

		asyncFunction("schedule") { args ->
			val request = Request(
				args.stringOrNull(0) ?: UUID.randomUUID().toString(),
				toJson(args.options(1)) as JSONObject,
				args[2]?.let { toJson(it) as JSONObject },
			)
			// Better now than when its time comes.
			request.toMap()
			val isNow = request.trigger.let { it == null || it.text("type") == "channel" }
			if (isNow) withContext(Dispatchers.Main) { Inbox.arrive(context, request) } else schedule.add(request)
			request.id
		}
		asyncFunction("nextDate") { args ->
			(toJson(args.options(0)) as JSONObject).next(System.currentTimeMillis())
		}
		asyncFunction("scheduled") { schedule.all().map(Request::toMap) }
		asyncFunction("cancel") { args -> schedule.remove(args.string(0)) }
		asyncFunction("cancelAll") { schedule.removeAll() }

		asyncFunction("presented") { presenter.shown() }
		asyncFunction("dismiss") { args -> presenter.dismiss(args.string(0)) }
		asyncFunction("dismissAll") { presenter.dismissAll() }
		asyncFunction("handle", Dispatchers.Main) { args ->
			val options = args.options(1)
			val shows = listOf("shouldShowAlert", "shouldShowBanner", "shouldShowList").any { options.booleanOrNull(it) == true }
			val behavior = Behavior(
				shows, options.booleanOrNull("shouldPlaySound") == true, options.booleanOrNull("shouldSetBadge") == true,
				options.stringOrNull("priority"),
			)
			if (!Inbox.decide(context, args.string(0), behavior)) {
				throw ModuleError("ERR_NOTIFICATION_HANDLED", "The notification ${args.string(0)} was handled already")
			}
		}

		asyncFunction("channels") { if (Build.VERSION.SDK_INT >= 26) Channels(context).all() else emptyList<Any>() }
		asyncFunction("channel") { args -> if (Build.VERSION.SDK_INT >= 26) Channels(context).find(args.string(0)) else null }
		asyncFunction("setChannel") { args ->
			if (Build.VERSION.SDK_INT >= 26) Channels(context).set(args.string(0), args.options(1)) else null
		}
		asyncFunction("deleteChannel") { args -> if (Build.VERSION.SDK_INT >= 26) Channels(context).delete(args.string(0)) }

		asyncFunction("categories") { categories.all().map(::fromJson) }
		asyncFunction("setCategory") { args ->
			fromJson(
				categories.set(args.string(0), toJson(args.list(1)) as JSONArray, toJson(args.options(2)) as JSONObject),
			)
		}
		asyncFunction("deleteCategory") { args -> categories.delete(args.string(0)) }

		asyncFunction("registerTask") { args ->
			Push.canRunTasks()
			Tasks.register(context, args.string(0), TASK, emptyMap())
		}
		asyncFunction("unregisterTask") { args -> Tasks.unregister(context, args.string(0)) }
		asyncFunction("pushToken") { Push.token() }
		asyncFunction("unregister") { Push.unregister() }

		function("lastResponse") { Inbox.last }
		function("clearResponse") { Inbox.clear() }
	}

	override fun onObserve(event: String, observed: Boolean) {
		// The inbox is the page's, also while a task runs. A task has no handler and hears of no taps.
		if (isInBackgroundTask) return
		if (Inbox.module !== this) {
			Inbox.module = this
			// Ending the app in the settings also ends its alarms.
			scope.launch(Dispatchers.IO) { schedule.restore() }
		}
		when (event) {
			"handle" -> hasHandler = observed
			"response" -> {
				hearsResponses = observed
				// Not inside `on`, as JavaScript does not have its subscription yet.
				if (observed) scope.launch(Dispatchers.Main) { Inbox.takeUnheard().forEach { emit("response", it) } }
			}
		}
	}

	override fun onDestroy() {
		if (!isInBackgroundTask) Inbox.leave(context, this)
	}

	/** Android asks from version 13 on. In all of them the settings can turn notifications off. */
	private fun permission(): Map<String, Any?> {
		val enabled = manager.areNotificationsEnabled()
		val asked = if (Build.VERSION.SDK_INT >= 33) permissions(POST_NOTIFICATIONS) else null
		val response = when {
			asked != null && asked["granted"] == false -> asked
			else -> permissionResponse(if (enabled) "granted" else "denied", enabled)
		}
		return response + (
			"android" to mapOf(
				"importance" to manager.importance,
				"interruptionFilter" to context.getSystemService(NotificationManager::class.java).currentInterruptionFilter,
			)
		)
	}

	private fun exactPermission() = permissionResponse(if (schedule.canBeExact) "granted" else "denied", true)
}

/** The kind of the tasks that a push runs, as in Expo. */
internal const val TASK = "remote-notification"
