package dev.sveltynx.notifications

import android.app.NotificationChannel
import android.app.NotificationChannelGroup
import android.app.NotificationManager
import android.content.Context
import android.graphics.Color
import android.media.AudioAttributes
import android.provider.Settings
import androidx.annotation.RequiresApi
import androidx.core.content.edit
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import org.json.JSONArray
import org.json.JSONObject

/** Expo counts from "unknown" and "unspecified", and Android from "none". */
private const val IMPORTANCE_OFFSET = 2

/** The kinds of notifications that the user sees in the phone's settings, from Android 8 on. */
@RequiresApi(26)
internal class Channels(private val context: Context) {
	private val manager = context.getSystemService(NotificationManager::class.java)

	fun all() = manager.notificationChannels.map(::describe)

	fun find(id: String) = manager.getNotificationChannel(id)?.let(::describe)

	fun delete(id: String) = manager.deleteNotificationChannel(id)

	/** Of a channel that is there already, Android changes only the name and the description. */
	fun set(id: String, options: Options): Map<String, Any?>? {
		val importance = options.int("importance") - IMPORTANCE_OFFSET
		val channel = NotificationChannel(
			id, options.string("name"),
			if (importance in 0..5) importance else NotificationManager.IMPORTANCE_DEFAULT,
		)
		options.booleanOrNull("bypassDnd")?.let(channel::setBypassDnd)
		options.stringOrNull("description")?.let(channel::setDescription)
		options.stringOrNull("lightColor")?.let { channel.lightColor = Color.parseColor(it) }
		options.stringOrNull("groupId")?.let {
			if (manager.notificationChannelGroups.none { group -> group.id == it }) {
				manager.createNotificationChannelGroup(NotificationChannelGroup(it, it))
			}
			channel.group = it
		}
		options.intOrNull("lockscreenVisibility")?.takeIf { it in 1..3 }?.let { channel.lockscreenVisibility = 2 - it }
		options.booleanOrNull("showBadge")?.let(channel::setShowBadge)
		if ("sound" in options.keys || "audioAttributes" in options.keys) {
			val name = options.stringOrNull("sound")
			val silent = "sound" in options.keys && name == null
			channel.setSound(if (silent) null else soundFile(context, name), attributes(options.options("audioAttributes")))
		}
		options.listOrNull("vibrationPattern")?.let {
			channel.vibrationPattern = LongArray(it.size, it::long)
		}
		options.booleanOrNull("enableLights")?.let(channel::enableLights)
		options.booleanOrNull("enableVibrate")?.let(channel::enableVibration)
		manager.createNotificationChannel(channel)
		return find(id)
	}

	/** The numbers of Expo's enums are Android's own. */
	private fun attributes(options: Options): AudioAttributes {
		val flags = options.options("flags")
		return AudioAttributes.Builder()
			.setUsage(options.intOrNull("usage") ?: AudioAttributes.USAGE_NOTIFICATION)
			.setContentType(options.intOrNull("contentType") ?: AudioAttributes.CONTENT_TYPE_SONIFICATION)
			.setFlags(
				(if (flags.booleanOrNull("enforceAudibility") == true) AudioAttributes.FLAG_AUDIBILITY_ENFORCED else 0) or
					(if (flags.booleanOrNull("requestHardwareAudioVideoSynchronization") == true) AudioAttributes.FLAG_HW_AV_SYNC else 0),
			)
			.build()
	}

	private fun describe(channel: NotificationChannel): Map<String, Any?> = mapOf(
		"id" to channel.id,
		"name" to channel.name?.toString(),
		"importance" to if (channel.importance in 0..5) channel.importance + IMPORTANCE_OFFSET else 1,
		"bypassDnd" to channel.canBypassDnd(),
		"description" to channel.description,
		"groupId" to channel.group,
		"lightColor" to String.format("#%08X", channel.lightColor),
		"lockscreenVisibility" to channel.lockscreenVisibility.let { if (it in -1..1) 2 - it else 0 },
		"showBadge" to channel.canShowBadge(),
		"sound" to channel.sound?.let { if (it == Settings.System.DEFAULT_NOTIFICATION_URI) "default" else "custom" },
		"audioAttributes" to channel.audioAttributes?.let {
			mapOf(
				"usage" to it.usage,
				"contentType" to it.contentType,
				"flags" to mapOf(
					"enforceAudibility" to (it.flags and AudioAttributes.FLAG_AUDIBILITY_ENFORCED != 0),
					"requestHardwareAudioVideoSynchronization" to (it.flags and AudioAttributes.FLAG_HW_AV_SYNC != 0),
				),
			)
		},
		"vibrationPattern" to channel.vibrationPattern?.toList(),
		"enableLights" to channel.shouldShowLights(),
		"enableVibrate" to channel.shouldVibrate(),
	)
}

/** The buttons of notifications. Android knows no such thing, so the app keeps them. */
internal class Categories(context: Context) {
	private val entries = context.getSharedPreferences("sveltynx-notification-categories", Context.MODE_PRIVATE)

	fun all() = entries.all.values.map { JSONObject(it as String) }

	fun find(id: String) = entries.getString(id, null)?.let(::JSONObject)

	fun set(id: String, actions: JSONArray, options: JSONObject): JSONObject {
		if (actions.length() == 0) {
			throw ModuleError("ERR_INVALID_ARGUMENT", "A notification category needs an action on Android")
		}
		for (index in 0 until actions.length()) {
			val action = actions.getJSONObject(index)
			for (key in listOf("identifier", "buttonTitle")) {
				if (action.text(key) == null) throw ModuleError("ERR_INVALID_ARGUMENT", "The action $index has no $key")
			}
			val given = action.optJSONObject("options") ?: JSONObject().also { action.put("options", it) }
			if (!given.has("opensAppToForeground")) given.put("opensAppToForeground", true)
		}
		val category = JSONObject().put("identifier", id).put("actions", actions).put("options", options)
		entries.edit { putString(id, category.toString()) }
		return category
	}

	fun delete(id: String): Boolean = entries.contains(id).also { entries.edit { remove(id) } }
}
