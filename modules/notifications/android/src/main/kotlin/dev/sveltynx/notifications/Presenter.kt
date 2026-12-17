package dev.sveltynx.notifications

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.service.notification.StatusBarNotification
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.RemoteInput
import androidx.core.content.ContextCompat
import java.net.URL
import org.json.JSONObject

internal const val REQUEST = "dev.sveltynx.notifications.REQUEST"
internal const val DATE = "dev.sveltynx.notifications.DATE"
internal const val TEXT = "text"

private const val OTHER_CHANNEL = "sveltynx-other"
private const val GROUP = "group:"

/** What JavaScript's handler said about a notification. */
internal class Behavior(val shows: Boolean, val sounds: Boolean, val setsBadge: Boolean, val priority: String? = null) {
	companion object {
		val ALL = Behavior(shows = true, sounds = true, setsBadge = true)
	}
}

/** Puts notifications in the phone's shade. */
internal class Presenter(private val context: Context) {
	private val manager = NotificationManagerCompat.from(context)
	private val metaData by lazy {
		context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA).metaData
	}

	// Without the permission Android shows nothing, and says nothing.
	@SuppressLint("MissingPermission")
	fun show(request: Request, date: Long, behavior: Behavior) {
		// For data alone there is nothing to show.
		if (request.content.text("title") == null && request.content.text("body") == null) return
		if (!behavior.shows) {
			if (behavior.sounds && request.sound != null) RingtoneManager.getRingtone(context, sound(request))?.play()
			return
		}
		val notification = build(request, date, behavior)
		manager.notify(request.id, 0, notification)
		request.content.text("threadIdentifier")?.let { manager.notify(GROUP + it, 1, summary(it, notification)) }
	}

	fun shown(): List<Map<String, Any?>> = manager.activeNotifications.mapNotNull {
		val request = it.notification.extras.getString(REQUEST) ?: return@mapNotNull null
		Inbox.describe(Request(JSONObject(request)), it.postTime)
	}

	fun dismiss(id: String) {
		manager.cancel(id, 0)
		tidyGroups(id)
	}

	fun dismissAll() = manager.cancelAll()

	/** Takes away the head of a group that has nothing left. [gone] can still be in Android's list. */
	fun tidyGroups(gone: String?) {
		val (heads, others) = manager.activeNotifications.partition { it.isHead }
		val groups = others.filter { it.tag != gone }.map { it.notification.group }.toSet()
		for (head in heads) if (head.notification.group !in groups) manager.cancel(head.tag, head.id)
	}

	private val StatusBarNotification.isHead get() = id == 1 && tag?.startsWith(GROUP) == true

	private fun build(request: Request, date: Long, behavior: Behavior): Notification {
		val content = request.content
		val silent = !behavior.sounds || request.sound == null
		return NotificationCompat.Builder(context, channel(request.channelId)).apply {
			setSmallIcon(icon)
			setContentTitle(content.text("title"))
			setContentText(content.text("body"))
			setSubText(content.text("subtitle"))
			setStyle(NotificationCompat.BigTextStyle().bigText(content.text("body")))
			setWhen(date)
			setAutoCancel(content.optBoolean("autoDismiss", true))
			setOngoing(content.optBoolean("sticky"))
			setSilent(silent)
			(request.color ?: defaultColor)?.let(::setColor)
			if (behavior.setsBadge && content.has("badge")) setNumber(content.getInt("badge"))
			content.text("image")?.let(::image)?.let {
				setLargeIcon(it)
				// Opened up, the picture is below the text instead of beside it.
				setStyle(
					NotificationCompat.BigPictureStyle().bigPicture(it).bigLargeIcon(null as Bitmap?)
						.setSummaryText(content.text("body")),
				)
			}
			setContentIntent(answer(request, date, DEFAULT_ACTION, opensApp = true, takesText = false))
			addExtras(android.os.Bundle().apply { putString(REQUEST, request.json.toString()) })
			content.text("threadIdentifier")?.let {
				setGroup(it)
				setDeleteIntent(PendingIntent.getBroadcast(
					context, 0, intent(NotificationReceiver::class.java, request.id, "").setAction(DISMISSED),
					PendingIntent.FLAG_IMMUTABLE,
				))
			}
			content.text("categoryIdentifier")?.let { addButtons(it, request, date) }
			// The channel says these from Android 8 on.
			priority = priority(behavior.priority ?: content.text("priority"))
			if (Build.VERSION.SDK_INT < 26 && !silent) {
				setSound(sound(request))
				request.vibration?.let(::setVibrate) ?: setDefaults(NotificationCompat.DEFAULT_VIBRATE)
			}
		}.build()
	}

	private fun NotificationCompat.Builder.addButtons(category: String, request: Request, date: Long) {
		val actions = Categories(context).find(category)?.optJSONArray("actions") ?: return
		for (index in 0 until actions.length()) {
			val action = actions.getJSONObject(index)
			val options = action.optJSONObject("options") ?: JSONObject()
			val text = action.optJSONObject("textInput")
			val intent = answer(
				request, date, action.getString("identifier"),
				opensApp = options.optBoolean("opensAppToForeground", true), takesText = text != null,
			)
			addAction(NotificationCompat.Action.Builder(0, action.getString("buttonTitle"), intent).apply {
				setAuthenticationRequired(options.optBoolean("isAuthenticationRequired"))
				if (text != null) addRemoteInput(RemoteInput.Builder(TEXT).setLabel(text.text("placeholder")).build())
			}.build())
		}
	}

	/** The address makes each intent another one. Android would join them without it. */
	private fun intent(target: Class<*>, id: String, action: String) =
		Intent(context, target).setData(Uri.fromParts(SCHEME, id, action))

	private fun answer(request: Request, date: Long, action: String, opensApp: Boolean, takesText: Boolean): PendingIntent {
		val flags = PendingIntent.FLAG_UPDATE_CURRENT or when {
			!takesText -> PendingIntent.FLAG_IMMUTABLE
			// Android writes the user's text in it.
			Build.VERSION.SDK_INT >= 31 -> PendingIntent.FLAG_MUTABLE
			else -> 0
		}
		val target = if (opensApp) TapActivity::class.java else NotificationReceiver::class.java
		val intent = intent(target, request.id, action)
			.setAction(ACTION)
			.putExtra(REQUEST, request.json.toString())
			.putExtra(DATE, date)
			.putExtra(ACTION, action)
		return if (opensApp) {
			PendingIntent.getActivity(context, 0, intent, flags)
		} else {
			PendingIntent.getBroadcast(context, 0, intent, flags)
		}
	}

	/** Android joins the notifications of a group only under one like this. */
	private fun summary(group: String, child: Notification) =
		NotificationCompat.Builder(context, NotificationCompat.getChannelId(child) ?: OTHER_CHANNEL)
			.setSmallIcon(icon)
			.setColor(child.color)
			.setGroup(group)
			.setGroupSummary(true)
			.setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
			.setAutoCancel(true)
			.build()

	private fun channel(wanted: String?): String {
		if (Build.VERSION.SDK_INT < 26) return OTHER_CHANNEL
		if (wanted != null) {
			if (manager.getNotificationChannel(wanted) != null) return wanted
			Log.w("sveltynx", "There is no notification channel $wanted. Make it with setNotificationChannelAsync")
		}
		if (manager.getNotificationChannel(OTHER_CHANNEL) == null) {
			val name = context.getString(R.string.sveltynx_notifications_channel)
			manager.createNotificationChannel(
				NotificationChannel(OTHER_CHANNEL, name, NotificationManager.IMPORTANCE_HIGH)
					.apply { enableVibration(true) },
			)
		}
		return OTHER_CHANNEL
	}

	private fun priority(name: String?) = when (name) {
		"min" -> NotificationCompat.PRIORITY_MIN
		"low" -> NotificationCompat.PRIORITY_LOW
		"default" -> NotificationCompat.PRIORITY_DEFAULT
		"max" -> NotificationCompat.PRIORITY_MAX
		else -> NotificationCompat.PRIORITY_HIGH
	}

	private val icon: Int
		get() = metaData?.getInt("dev.sveltynx.notifications.icon")?.takeIf { it != 0 }
			?: R.drawable.sveltynx_notification

	private val defaultColor: Int?
		get() = metaData?.getInt("dev.sveltynx.notifications.color")?.takeIf { it != 0 }
			?.let { ContextCompat.getColor(context, it) }

	private fun sound(request: Request): Uri {
		if (Build.VERSION.SDK_INT >= 26) {
			return manager.getNotificationChannel(channel(request.channelId))?.sound
				?: Settings.System.DEFAULT_NOTIFICATION_URI
		}
		return soundFile(context, request.content.text("sound"))
	}

	/** Android gives a message from a server 20 seconds, and the notification has to show without it too. */
	private fun download(address: String): ByteArray = URL(address).openConnection().run {
		connectTimeout = 5000
		readTimeout = 5000
		getInputStream().use { it.readBytes() }
	}

	private fun image(address: String): Bitmap? = runCatching {
		val file = Uri.parse(address)
		// A server's notification can have one from the web.
		val bytes = if (file.scheme == "https") download(address) else context.contentResolver.openInputStream(file)?.use { it.readBytes() }
		val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
		BitmapFactory.decodeByteArray(bytes!!, 0, bytes.size, size)
		// A phone's own photo would not fit in the notification.
		val sample = maxOf(1, Integer.highestOneBit(maxOf(size.outWidth, size.outHeight) / 1024))
		BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
	}.onFailure { Log.w("sveltynx", "The notification's image cannot be read: $address", it) }.getOrNull()
}

/** A sound of the app, in `res/raw`. The phone's own one if it has no such. */
@SuppressLint("DiscouragedApi")
internal fun soundFile(context: Context, name: String?): Uri {
	val file = name?.substringBeforeLast('.')
	if (file.isNullOrEmpty() || context.resources.getIdentifier(file, "raw", context.packageName) == 0) {
		return Settings.System.DEFAULT_NOTIFICATION_URI
	}
	return Uri.parse("android.resource://${context.packageName}/raw/$file")
}
