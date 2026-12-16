package dev.sveltynx.notifications

import android.graphics.Color
import dev.sveltynx.Args
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import java.util.Calendar
import org.json.JSONArray
import org.json.JSONObject

internal const val DEFAULT_ACTION = "expo.modules.notifications.actions.DEFAULT"

/** What JavaScript gave, to keep it for later. */
internal fun toJson(value: Any?): Any? = when (value) {
	is Options -> JSONObject().apply { for (key in value.keys) putOpt(key, toJson(value[key])) }
	is Args -> JSONArray().apply { for (index in 0 until value.size) put(toJson(value[index])) }
	else -> value
}

/** The other way, for JavaScript. */
internal fun fromJson(value: Any?): Any? = when (value) {
	is JSONObject -> value.keys().asSequence().associateWith { fromJson(value[it]) }
	is JSONArray -> List(value.length()) { fromJson(value[it]) }
	JSONObject.NULL -> null
	else -> value
}

internal fun JSONObject.text(key: String): String? = if (isNull(key)) null else optString(key)

/** A notification that JavaScript asked for: `{ identifier, content, trigger, at }`. */
internal class Request(val json: JSONObject) {
	constructor(id: String, content: JSONObject, trigger: JSONObject?) :
		this(JSONObject().put("identifier", id).put("content", content).putOpt("trigger", trigger))

	val id: String get() = json.getString("identifier")
	val content: JSONObject get() = json.getJSONObject("content")
	val trigger: JSONObject? get() = json.optJSONObject("trigger")
	val channelId get() = trigger?.text("channelId")

	/** When it shows next. Null if it only shows now. */
	var at: Long?
		get() = if (json.has("at")) json.getLong("at") else null
		set(value) {
			json.putOpt("at", value)
		}

	val color: Int?
		get() = content.text("color")?.let {
			try {
				Color.parseColor(it)
			} catch (wrong: IllegalArgumentException) {
				throw ModuleError("ERR_INVALID_ARGUMENT", "\"$it\" is not a color such as #RRGGBB", wrong)
			}
		}
	val vibration: LongArray?
		get() = content.optJSONArray("vibrate")?.let { list -> LongArray(list.length(), list::getLong) }

	/** "default", "custom" or null, as JavaScript names them. Without a word about it, it sounds. */
	val sound: String?
		get() = when (val sound = content.opt("sound")) {
			null, true, "default", "defaultCritical", "defaultRingtone" -> "default"
			is String -> "custom"
			else -> null
		}

	fun toMap(): Map<String, Any?> = mapOf(
		"identifier" to id,
		"content" to buildMap {
			for (key in listOf("title", "subtitle", "body", "categoryIdentifier", "threadIdentifier", "image")) {
				put(key, content.text(key))
			}
			put("dataString", content.text("dataString"))
			put("sound", sound)
			put("autoDismiss", content.optBoolean("autoDismiss", true))
			put("sticky", content.optBoolean("sticky"))
			if (content.has("badge")) put("badge", content.getInt("badge"))
			content.text("priority")?.let { put("priority", it) }
			color?.let { put("color", String.format("#%08X", it)) }
			vibration?.let { put("vibrationPattern", it.toList()) }
		},
		"trigger" to trigger?.let {
			val shown = fromJson(it) as Map<*, *> - "start"
			when (it.text("type")) {
				// The name that Expo gives it back with.
				"date" -> shown - "timestamp" + ("value" to it.getLong("timestamp")) + ("repeats" to false)
				else -> shown
			}
		},
	)
}

internal val JSONObject.repeats get() = when (text("type")) {
	"timeInterval" -> optBoolean("repeats")
	"date", "channel" -> false
	else -> true
}

/** The first time of the trigger after [now]. Null if there is none. */
internal fun JSONObject.next(now: Long): Long? = when (val type = text("type")) {
	"timeInterval" -> {
		val step = (getDouble("seconds") * 1000).toLong().coerceAtLeast(1)
		val start = optLong("start", now)
		val passed = if (optBoolean("repeats")) ((now - start) / step).coerceAtLeast(0) else 0
		(start + (passed + 1) * step).takeIf { it > now }
	}
	"date" -> getLong("timestamp").takeIf { it > now }
	"daily" -> nextDay(now, Calendar.DAY_OF_MONTH) { true }
	"weekly" -> nextDay(now, Calendar.DAY_OF_MONTH) { it.get(Calendar.DAY_OF_WEEK) == getInt("weekday") }
	// A month without that day, such as February 30, has no notification.
	"monthly" -> nextDay(now, Calendar.MONTH) { it.moveTo(getInt("day")) }
	"yearly" -> nextDay(now, Calendar.MONTH) {
		it.get(Calendar.MONTH) == getInt("month") && it.moveTo(getInt("day"))
	}
	"channel" -> null
	else -> throw ModuleError(
		"ERR_NOTIFICATIONS_FAILED_TO_SCHEDULE",
		"Failed to schedule the notification. Trigger of type: $type is not supported on Android.",
	)
}

private fun Calendar.moveTo(day: Int): Boolean {
	if (day > getActualMaximum(Calendar.DAY_OF_MONTH)) return false
	set(Calendar.DAY_OF_MONTH, day)
	return true
}

/** Walks by days or months from today to one that [fits]. February 29 can be eight years away. */
private fun JSONObject.nextDay(now: Long, step: Int, fits: (Calendar) -> Boolean): Long? {
	repeat(100) { steps ->
		val day = Calendar.getInstance().apply {
			timeInMillis = now
			if (step == Calendar.MONTH) set(Calendar.DAY_OF_MONTH, 1)
			add(step, steps)
			set(Calendar.HOUR_OF_DAY, getInt("hour"))
			set(Calendar.MINUTE, getInt("minute"))
			set(Calendar.SECOND, 0)
			set(Calendar.MILLISECOND, 0)
		}
		if (fits(day) && day.timeInMillis > now) return day.timeInMillis
	}
	return null
}
