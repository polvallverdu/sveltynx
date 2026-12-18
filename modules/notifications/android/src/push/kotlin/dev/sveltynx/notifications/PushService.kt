package dev.sveltynx.notifications

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.util.Log
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import dev.sveltynx.Tasks
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/** Firebase's marks of a message that has a notification, new and old, and where it is meanwhile. */
private val MARKS = listOf("gcm.n.e", "gcm.notification.e")
private const val HIDDEN_MARK = "gcm.sveltynx"
private const val LIVE_ACTIVITY = "sveltynx.liveActivity"

/** Takes what a server sent, and lets it go the way of the app's own notifications. */
class PushService : FirebaseMessagingService() {
	/**
	 * With the app closed Firebase would show a notification itself, without its buttons, and a tap
	 * would not tell what was in it. Without the mark it leaves that to the app.
	 */
	override fun handleIntent(intent: Intent) {
		for (mark in MARKS) if (intent.getStringExtra(mark) == "1") {
			intent.removeExtra(mark)
			intent.putExtra(HIDDEN_MARK, "1")
		}
		super.handleIntent(intent)
	}

	override fun onMessageReceived(message: RemoteMessage) {
		// A Live Activity's start, update or end: `@sveltynx/widgets` shows it, if the app has it.
		message.data[LIVE_ACTIVITY]?.let { payload ->
			sendBroadcast(Intent("dev.sveltynx.widgets.PUSH").setPackage(packageName).putExtra("payload", payload))
			return
		}
		val extras = message.toIntent().extras
		if (extras?.getString(HIDDEN_MARK) == "1") extras.putString(MARKS[0], "1")
		val request = request(if (extras == null) message else RemoteMessage(extras))
		// Android can end the app as soon as this returns.
		runBlocking { withContext(Dispatchers.Main) { Inbox.arrive(this@PushService, request) }?.join() }
		runTasks(message)
	}

	/** The tasks of `registerTaskAsync`, without a page if the app has none. Firebase gives about 20 s. */
	private fun runTasks(message: RemoteMessage) {
		val tasks = Tasks.ofType(this, TASK)
		if (tasks.isEmpty()) return
		val shown = message.notification
		val payload = mapOf(
			"notification" to shown?.let { mapOf("title" to it.title, "body" to it.body) },
			"data" to message.data + ("dataString" to JSONObject(message.data.toMap()).toString()),
		)
		runBlocking {
			for (task in tasks) {
				val result = Tasks.run(this@PushService, task.name, payload, timeoutMillis = 15_000)
				if (result.error != null) Log.w("sveltynx", "The push task ${task.name} failed: ${result.error}")
			}
		}
	}

	override fun onNewToken(token: String) {
		ContextCompat.getMainExecutor(this).execute { Inbox.module?.emit("token", token) }
	}

	/** Without a notification, its parts can be in `data`, with the names that Expo has for them. */
	private fun request(message: RemoteMessage): Request {
		val data = message.data
		val shown = message.notification
		val content = JSONObject()
			.putOpt("title", text(shown?.title, shown?.titleLocalizationKey, shown?.titleLocalizationArgs) ?: data["title"])
			.putOpt("body", text(shown?.body, shown?.bodyLocalizationKey, shown?.bodyLocalizationArgs) ?: data["message"])
			.putOpt("subtitle", data["subtitle"])
			.putOpt("sound", shown?.sound ?: data["sound"])
			.putOpt("badge", shown?.notificationCount ?: data["badge"]?.toIntOrNull())
			.putOpt("image", (shown?.imageUrl ?: data["image"])?.toString())
			.putOpt("color", (shown?.color ?: data["color"])?.takeIf { runCatching { Color.parseColor(it) }.isSuccess })
			.putOpt("vibrate", shown?.vibrateTimings?.let { JSONArray(it.toList()) })
			.putOpt("sticky", shown?.sticky ?: data["sticky"]?.toBoolean())
			.putOpt("priority", shown?.notificationPriority?.let { PRIORITIES.getOrNull(it + 2) } ?: data["priority"])
			.putOpt("categoryIdentifier", data["categoryId"] ?: shown?.clickAction)
			.putOpt("threadIdentifier", data["threadId"])
			.put("dataString", data["body"]?.takeIf { runCatching { JSONObject(it) }.isSuccess } ?: JSONObject(data.toMap()).toString())
		val trigger = JSONObject()
			.put("type", "push")
			.putOpt("channelId", shown?.channelId ?: data["channelId"])
			.put("remoteMessage", describe(message))
		return Request(shown?.tag ?: data["tag"] ?: message.messageId ?: UUID.randomUUID().toString(), content, trigger)
	}

	private fun describe(message: RemoteMessage) = JSONObject()
		.put("data", JSONObject(message.data.toMap()))
		.putOpt("messageId", message.messageId)
		.putOpt("messageType", message.messageType)
		.putOpt("from", message.from)
		.putOpt("to", message.to)
		.putOpt("collapseKey", message.collapseKey)
		.put("priority", message.priority)
		.put("originalPriority", message.originalPriority)
		.put("sentTime", message.sentTime)
		.put("ttl", message.ttl)

	/** A server can name a text of the app instead, for the phone's language. */
	@SuppressLint("DiscouragedApi")
	private fun text(plain: String?, key: String?, values: Array<String>?): String? {
		if (plain != null || key == null) return plain
		val id = resources.getIdentifier(key, "string", packageName)
		return if (id == 0) null else getString(id, *values.orEmpty())
	}

	private companion object {
		val PRIORITIES = listOf("min", "low", "default", "high", "max")
	}
}
