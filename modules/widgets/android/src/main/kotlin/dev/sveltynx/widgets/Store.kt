package dev.sveltynx.widgets

import android.content.Context
import android.content.SharedPreferences
import androidx.core.content.edit
import org.json.JSONArray
import org.json.JSONObject

/** What the app last gave each widget and Live Activity. It outlives the app's process. */
internal class Store(context: Context) {
	private val prefs: SharedPreferences =
		context.applicationContext.getSharedPreferences("sveltynx-widgets", Context.MODE_PRIVATE)

	class Entry(val date: Long, val props: String)

	fun template(widget: String): String? = prefs.getString("widget.$widget.template", null)

	fun timeline(widget: String): List<Entry> {
		val list = runCatching { JSONArray(prefs.getString("widget.$widget.timeline", "[]")) }.getOrNull() ?: return emptyList()
		return List(list.length()) { list.getJSONObject(it).let { Entry(it.getLong("date"), it.getString("props")) } }
	}

	fun save(widget: String, template: String?, timeline: List<Entry>?) = prefs.edit {
		if (template != null) putString("widget.$widget.template", template)
		if (timeline != null) {
			val list = JSONArray()
			for (entry in timeline) list.put(JSONObject().put("date", entry.date).put("props", entry.props))
			putString("widget.$widget.timeline", list.toString())
		}
	}

	/** The entry to show at `now`: the last that has begun, or the first if none has. */
	fun current(widget: String, now: Long = System.currentTimeMillis()): Entry? {
		val entries = timeline(widget)
		return entries.lastOrNull { it.date <= now } ?: entries.firstOrNull()
	}

	fun next(widget: String, now: Long = System.currentTimeMillis()): Entry? = timeline(widget).firstOrNull { it.date > now }

	// Live Activities.

	class Activity(val id: String, val name: String, val props: String, val url: String?, val ended: Boolean)

	fun activityTemplate(name: String): String? = prefs.getString("activity.template.$name", null)

	fun saveActivityTemplate(name: String, template: String) = prefs.edit { putString("activity.template.$name", template) }

	fun activity(id: String): Activity? {
		val json = prefs.getString("activity.$id", null)?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return null
		return Activity(id, json.getString("name"), json.getString("props"), json.optString("url").ifEmpty { null }, json.optBoolean("ended"))
	}

	fun saveActivity(activity: Activity) = prefs.edit {
		putString(
			"activity.${activity.id}",
			JSONObject().put("name", activity.name).put("props", activity.props).put("url", activity.url ?: "").put("ended", activity.ended).toString(),
		)
	}

	fun removeActivity(id: String) = prefs.edit { remove("activity.$id") }

	fun activities(): List<Activity> = prefs.all.keys
		.filter { it.startsWith("activity.") && !it.startsWith("activity.template.") }
		.mapNotNull { activity(it.removePrefix("activity.")) }
}
