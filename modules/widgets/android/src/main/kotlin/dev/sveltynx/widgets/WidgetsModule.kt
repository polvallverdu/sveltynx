package dev.sveltynx.widgets

import android.Manifest
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import java.io.File
import java.util.UUID

class WidgetsModule : Module() {
	init {
		/** Android widgets are drawn in the app's own process, so any of its folders will do. */
		function("sharedDirectory") {
			android.net.Uri.fromFile(File(context.filesDir, "sveltynx-widgets").apply { mkdirs() }).toString()
		}

		asyncFunction("updateTimeline") { args ->
			val name = args.string(0)
			val entries = args.list(2)
			val timeline = List(entries.size) {
				val entry = entries.options(it)
				Store.Entry(entry.double("date").toLong(), entry.string("props"))
			}
			Store(context).save(name, args.string(1), timeline)
			redraw(context, name)
			null
		}

		asyncFunction("getTimeline") { args ->
			Store(context).timeline(args.string(0)).map { mapOf("date" to it.date.toDouble(), "props" to it.props) }
		}

		asyncFunction("reload") { args ->
			val name = args.string(0)
			Store(context).save(name, args.string(1), null)
			redraw(context, name)
			null
		}

		asyncFunction("reloadAll") {
			for (name in names()) redraw(context, name)
			null
		}

		asyncFunction("instances") { args ->
			val manager = AppWidgetManager.getInstance(context)
			placed(context, args.string(0)).map { id ->
				val options = manager.getAppWidgetOptions(id)
				// In portrait, as the phone is held most of the time.
				val width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)
				val height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)
				val family = when {
					width >= 250 && height >= 250 -> "systemLarge"
					width >= 250 -> "systemMedium"
					else -> "systemSmall"
				}
				mapOf("id" to id, "family" to family)
			}
		}

		asyncFunction("requestPin") { args ->
			val manager = AppWidgetManager.getInstance(context)
			val name = args.string(0)
			if (name !in names()) throw ModuleError("ERR_WIDGET_UNKNOWN", "sveltynx.config.js has no widget \"$name\"")
			Build.VERSION.SDK_INT >= 26 && manager.isRequestPinAppWidgetSupported &&
				manager.requestPinAppWidget(ComponentName(context.packageName, receiverClass(name)), null, null)
		}

		// Live Activities.

		function("saveActivityTemplates") { args ->
			val templates = args.options(0)
			val store = Store(context)
			for (name in templates.keys) store.saveActivityTemplate(name, templates.string(name))
			null
		}

		asyncFunction("startActivity") { args ->
			if (Build.VERSION.SDK_INT >= 33) requestPermissions(Manifest.permission.POST_NOTIFICATIONS)
			val store = Store(context)
			val name = args.string(0)
			store.saveActivityTemplate(name, args.string(1))
			val activity = Store.Activity(UUID.randomUUID().toString(), name, args.string(2), args.stringOrNull(3), false)
			if (!LiveUpdates.show(context, activity)) {
				throw ModuleError("ERR_LIVE_ACTIVITY_DISABLED", "Notifications are off for the app, so it cannot show a Live Activity")
			}
			store.saveActivity(activity)
			activity.id
		}

		asyncFunction("updateActivity") { args ->
			val store = Store(context)
			val activity = store.activity(args.string(0))?.takeIf { !it.ended }
				?: throw ModuleError("ERR_LIVE_ACTIVITY_ENDED", "The Live Activity has ended")
			val updated = Store.Activity(activity.id, activity.name, args.string(1), activity.url, false)
			store.saveActivity(updated)
			LiveUpdates.show(context, updated)
			null
		}

		asyncFunction("endActivity") { args ->
			val store = Store(context)
			val id = args.string(0)
			val activity = store.activity(id) ?: return@asyncFunction null
			// Android has nothing like the lock screen's last state: the notification goes at once.
			if (args.stringOrNull(1) == "after") {
				val at = args.double(2).toLong()
				kotlinx.coroutines.delay((at - System.currentTimeMillis()).coerceIn(0, 60_000))
			}
			store.removeActivity(activity.id)
			LiveUpdates.end(context, id)
			null
		}

		function("activities") { args ->
			val name = args.string(0)
			val store = Store(context)
			// One the user swiped away, or that went with the app's data, has ended.
			store.activities().filter { it.name == name }.mapNotNull {
				if (LiveUpdates.isShown(context, it)) it.id else null.also { _ -> store.removeActivity(it.id) }
			}
		}

		asyncFunction("activityPushToken") { null }

		function("activitiesEnabled") { NotificationManagerCompat.from(context).areNotificationsEnabled() }

		/** For the checks: what Android shows for it. */
		function("activityState") { args ->
			val id = args.string(0)
			mapOf(
				"shown" to (Store(context).activity(id)?.let { LiveUpdates.isShown(context, it) } ?: false),
				"promoted" to LiveUpdates.isPromoted(context, id),
				"canPromote" to LiveUpdates.canPromote(context),
			)
		}
	}

	/** The widgets of sveltynx.config.js, which Gradle keeps in a resource, with a receiver for each. */
	private fun names(): List<String> {
		val id = context.resources.getIdentifier("sveltynx_widget_names", "array", context.packageName)
		return if (id == 0) emptyList() else context.resources.getStringArray(id).toList()
	}
}
