package dev.sveltynx.widgets

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONObject

/**
 * Live Activities on Android: an ongoing notification with progress. Android 16 promotes it to a
 * Live Update, with a chip in the status bar, when it asks for that and uses a style of the
 * platform. Custom views cannot be promoted, so the layout's `android` part names a notification's
 * parts instead.
 */
internal object LiveUpdates {
	private const val CHANNEL = "sveltynx-live-activities"
	private const val TAG = "sveltynx-live-activity"
	/** The notification of `LocationService` in `@sveltynx/location`. */
	private const val LOCATION_ID = 0x5e17
	private const val LOCATION_SERVICE = "dev.sveltynx.location.LocationService"

	/** In place of no timeout at all: a year. */
	private const val NEVER = 365L * 24 * 60 * 60 * 1000

	/**
	 * Shows or updates it. False if its template is not there, or notifications are off. One whose
	 * `dismissAt` has passed goes, or never shows, such as when its push came late.
	 */
	@SuppressLint("MissingPermission")
	fun show(context: Context, activity: Store.Activity): Boolean {
		val parts = parts(context, activity) ?: return false
		val manager = NotificationManagerCompat.from(context)
		if (!manager.areNotificationsEnabled()) return false
		// The service's own notification is changed by its number. Without the service, it is one like others.
		val isService = parts["replaces"] == "location" && followsLocation(context)
		// Android never takes the notification of a running service away by itself.
		val timeLeft = if (isService) null else Template.date(parts["dismissAt"])?.let { it - System.currentTimeMillis() }
		if (timeLeft != null && timeLeft <= 0) {
			end(context, activity.id)
			return true
		}
		channel(context)
		val title = parts["title"] as? String ?: context.applicationInfo.loadLabel(context.packageManager).toString()
		val text = parts["text"] as? String
		val progress = Template.number(parts["progress"])?.coerceIn(0.0, 1.0)
		val timer = Template.date(parts["timer"])
		val color = (parts["color"] as? String)?.let { runCatching { Color.parseColor(it) }.getOrNull() }
		val icon = (parts["icon"] as? String)?.let { context.resources.getIdentifier(it, "drawable", context.packageName) }
			?.takeIf { it != 0 } ?: R.drawable.sveltynx_live_activity
		val open = activity.url?.let { link(context, it) } ?: context.packageManager.getLaunchIntentForPackage(context.packageName)
		val tap = open?.let {
			PendingIntent.getActivity(context, activity.id.hashCode(), it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
		}
		val notification = if (Build.VERSION.SDK_INT >= 36) {
			Notification.Builder(context, CHANNEL).apply {
				setSmallIcon(icon)
				setContentTitle(title)
				text?.let(::setContentText)
				setOngoing(true)
				setOnlyAlertOnce(true)
				// In the place of a service's notification, which Android would show ten seconds later.
				setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
				setContentIntent(tap)
				color?.let(::setColor)
				timeLeft?.let(::setTimeoutAfter)
				// What makes it a Live Update. The methods for them came with Android 16 QPR1 (36.1), the
				// extras that they set with Android 16 itself.
				addExtras(
					Bundle().apply {
						putBoolean("android.requestPromotedOngoing", true)
						(parts["shortText"] as? String)?.takeIf { it.isNotEmpty() }?.let { putString("android.shortCriticalText", it) }
					},
				)
				if (progress != null) {
					setStyle(
						Notification.ProgressStyle()
							.setProgressSegments(listOf(Notification.ProgressStyle.Segment(1000)))
							.setProgress((progress * 1000).toInt()),
					)
				}
				if (timer != null) {
					setWhen(timer)
					setShowWhen(true)
					setUsesChronometer(true)
					setChronometerCountDown(timer > System.currentTimeMillis())
				}
			}.build()
		} else {
			NotificationCompat.Builder(context, CHANNEL).apply {
				setSmallIcon(icon)
				setContentTitle(title)
				text?.let(::setContentText)
				setOngoing(true)
				setOnlyAlertOnce(true)
				setContentIntent(tap)
				setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
				setCategory(NotificationCompat.CATEGORY_PROGRESS)
				color?.let(::setColor)
				// Android 14 and older keep the alarm of the last timeout until another one takes its place.
				(timeLeft ?: NEVER.takeIf { hasTimeout(context, activity.id) })?.let(::setTimeoutAfter)
				(parts["shortText"] as? String)?.let(::setSubText)
				if (progress != null) setProgress(1000, (progress * 1000).toInt(), false)
				if (timer != null) {
					setWhen(timer)
					setShowWhen(true)
					setUsesChronometer(true)
					setChronometerCountDown(timer > System.currentTimeMillis())
				}
			}.build()
		}
		if (isService) {
			manager.cancel(TAG, activity.id.hashCode())
			manager.notify(LOCATION_ID, notification)
		} else {
			manager.notify(TAG, activity.id.hashCode(), notification)
		}
		return true
	}

	/**
	 * Whether the service was started. Its notification may come seconds later, as Android holds those of
	 * new services back, and looking for that one would show two.
	 */
	@Suppress("DEPRECATION") // It still tells an app about its own services.
	private fun followsLocation(context: Context) = context.getSystemService(ActivityManager::class.java)
		.getRunningServices(Int.MAX_VALUE).any { it.service.packageName == context.packageName && it.service.className == LOCATION_SERVICE }

	private fun isLocationShown(context: Context) = context.getSystemService(NotificationManager::class.java)
		.activeNotifications.any { it.id == LOCATION_ID && it.tag == null }

	fun end(context: Context, id: String) {
		val manager = NotificationManagerCompat.from(context)
		manager.cancel(TAG, id.hashCode())
		// Left behind if Android refused the service. That of a running service stays.
		manager.cancel(LOCATION_ID)
	}

	private fun shown(context: Context, id: String): Notification? =
		context.getSystemService(NotificationManager::class.java).activeNotifications
			.firstOrNull { it.tag == TAG && it.id == id.hashCode() }?.notification

	private fun hasTimeout(context: Context, id: String) =
		Build.VERSION.SDK_INT >= 26 && (shown(context, id)?.timeoutAfter ?: 0) > 0

	/** Whether Android 16 would show it as a Live Update. */
	fun canPromote(context: Context): Boolean = Build.VERSION.SDK_INT >= 36 && try {
		context.getSystemService(NotificationManager::class.java).canPostPromotedNotifications()
	} catch (_: NoSuchMethodError) {
		true
	}

	/** Whether the shown notification is promoted, for the checks. */
	fun isPromoted(context: Context, id: String): Boolean? {
		if (Build.VERSION.SDK_INT < 36) return null
		val shown = shown(context, id) ?: return null
		return try {
			shown.hasPromotableCharacteristics()
		} catch (_: NoSuchMethodError) {
			// Before 36.1: the flag that Android sets on one it promoted.
			shown.flags and 0x40000 != 0
		}
	}

	fun isShown(context: Context, activity: Store.Activity): Boolean = Build.VERSION.SDK_INT < 23 ||
		shown(context, activity.id) != null ||
		(parts(context, activity)?.get("replaces") == "location" && isLocationShown(context))

	/** What the layout's `android` part says, with the activity's props. Nothing without the template. */
	private fun parts(context: Context, activity: Store.Activity): Map<*, *>? {
		val template = Template.parse(Store(context).activityTemplate(activity.name)) as? Map<*, *> ?: return null
		return Template.resolve(template["android"], Template.parse(activity.props)) as? Map<*, *> ?: emptyMap<String, Any?>()
	}

	private fun channel(context: Context) {
		if (Build.VERSION.SDK_INT < 26) return
		val manager = context.getSystemService(NotificationManager::class.java)
		if (manager.getNotificationChannel(CHANNEL) != null) return
		// Not MIN: Android does not promote a notification from such a channel.
		manager.createNotificationChannel(
			NotificationChannel(CHANNEL, context.getString(R.string.sveltynx_live_activities), NotificationManager.IMPORTANCE_DEFAULT).apply {
				setSound(null, null)
				enableVibration(false)
			},
		)
	}

	/** A server's start, update or end, which `@sveltynx/notifications` hands over from Firebase. */
	fun push(context: Context, payload: String) {
		val json = runCatching { JSONObject(payload) }.getOrNull() ?: return
		val id = json.optString("id").ifEmpty { return }
		val store = Store(context)
		val known = store.activity(id)
		val name = json.optString("name").ifEmpty { known?.name } ?: return
		val props = json.optJSONObject("props")?.toString() ?: known?.props ?: "{}"
		val url = json.optString("url").ifEmpty { known?.url }
		when (json.optString("event", "update")) {
			"end" -> {
				store.removeActivity(id)
				end(context, id)
			}
			"start", "update" -> {
				if (json.optString("event") == "update" && known == null) return
				val activity = Store.Activity(id, name, props, url, false)
				store.saveActivity(activity)
				show(context, activity)
			}
		}
	}
}

/** Hears `dev.sveltynx.widgets.PUSH`, which only this app can send, as it names the app's package. */
class LiveActivityPushReceiver : BroadcastReceiver() {
	override fun onReceive(context: Context, intent: Intent) {
		if (intent.`package` != context.packageName) return
		intent.getStringExtra("payload")?.let { LiveUpdates.push(context, it) }
	}
}
