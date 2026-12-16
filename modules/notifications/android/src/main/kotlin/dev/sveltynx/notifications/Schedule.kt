package dev.sveltynx.notifications

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.content.edit
import org.json.JSONObject

internal const val SCHEME = "sveltynx-notification"
internal const val ALARM = "dev.sveltynx.notifications.ALARM"

/**
 * The notifications for later. Android keeps an alarm for each, which starts the app's process, but
 * not over a restart of the phone. So they are also in the app's preferences.
 */
internal class Schedule(private val context: Context) {
	private val entries = context.getSharedPreferences("sveltynx-notifications", Context.MODE_PRIVATE)
	private val alarms = context.getSystemService(AlarmManager::class.java)

	/** Android 12 and newer let only some apps be on time to the second. The others can be late. */
	val canBeExact get() = Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()

	fun all(): List<Request> = entries.all.values.map { Request(JSONObject(it as String)) }

	/** One whose time has passed is not kept. */
	fun add(request: Request): Unit = synchronized(LOCK) {
		val now = System.currentTimeMillis()
		val trigger = request.trigger ?: return
		if (trigger.text("type") == "timeInterval") trigger.put("start", now)
		request.at = trigger.next(now) ?: return remove(request.id)
		keep(request)
	}

	private fun keep(request: Request) {
		arm(request)
		entries.edit { putString(request.id, request.json.toString()) }
	}

	fun remove(id: String): Unit = synchronized(LOCK) {
		alarms.cancel(alarm(id))
		entries.edit { remove(id) }
	}

	fun removeAll() = synchronized(LOCK) { entries.all.keys.forEach(::remove) }

	/** The notification whose alarm rang, if it is still wanted. Its next alarm is set. */
	fun ring(id: String): Request? = synchronized(LOCK) {
		val request = entries.getString(id, null)?.let { Request(JSONObject(it)) } ?: return null
		// The alarm can be a moment too early.
		val now = maxOf(System.currentTimeMillis(), request.at ?: 0)
		val next = request.trigger?.takeIf { it.repeats }?.next(now)
		if (next == null) {
			entries.edit { remove(id) }
		} else {
			request.at = next
			keep(request)
		}
		request
	}

	/**
	 * Sets the alarms again. One that the phone slept through while it was off rings at once, as on
	 * iOS, but one that repeats waits for its next time.
	 */
	fun restore() = synchronized(LOCK) {
		val now = System.currentTimeMillis()
		for (request in all()) {
			val trigger = request.trigger ?: continue
			val isClock = trigger.text("type").let { it != "timeInterval" && it != "date" }
			// After a trip, 9:00 is another moment.
			if (isClock || (trigger.repeats && (request.at ?: 0) <= now)) request.at = trigger.next(now)
			keep(request)
		}
	}

	private fun arm(request: Request) {
		val at = request.at ?: return
		val alarm = alarm(request.id)
		when {
			!canBeExact -> alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm)
			request.trigger?.text("delivery") == "alarmClock" ->
				alarms.setAlarmClock(AlarmManager.AlarmClockInfo(at, openApp()), alarm)
			else -> alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm)
		}
	}

	private fun openApp(): PendingIntent? =
		context.packageManager.getLaunchIntentForPackage(context.packageName)
			?.let { PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE) }

	private fun alarm(id: String): PendingIntent = PendingIntent.getBroadcast(
		context, 0,
		Intent(context, NotificationReceiver::class.java).setAction(ALARM).setData(Uri.fromParts(SCHEME, id, null)),
		PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
	)

	private companion object {
		/** The alarms ring on one thread, and JavaScript asks on others. */
		val LOCK = Any()
	}
}
