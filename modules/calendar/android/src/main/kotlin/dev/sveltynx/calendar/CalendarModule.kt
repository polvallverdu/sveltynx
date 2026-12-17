package dev.sveltynx.calendar

import android.Manifest
import android.content.ContentUris
import android.content.ContentValues
import android.content.Intent
import android.database.Cursor
import android.graphics.Color
import android.provider.CalendarContract
import android.provider.CalendarContract.Attendees
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Instances
import android.provider.CalendarContract.Reminders
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import java.text.SimpleDateFormat
import java.time.Instant
import java.util.Locale
import java.util.TimeZone

private const val READ = Manifest.permission.READ_CALENDAR
private const val WRITE = Manifest.permission.WRITE_CALENDAR

/** The dates that JavaScript and the calendar exchange, as text in UTC: `2026-01-31T10:00:00.000Z`. */
private fun iso(): SimpleDateFormat =
	SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply { timeZone = TimeZone.getTimeZone("GMT") }

/** The end of a repeating event in its rule, in two forms: with the time, and without for events of a whole day. */
private fun ruleDate() =
	SimpleDateFormat("yyyyMMdd'T'HHmmss'Z'", Locale.US).apply { timeZone = TimeZone.getTimeZone("GMT") }

private fun ruleDay() =
	SimpleDateFormat("yyyyMMdd", Locale.US).apply { timeZone = TimeZone.getTimeZone("GMT") }

private fun millis(value: Any?): Long = when (value) {
	is Number -> value.toLong()
	is String -> try {
		iso().parse(value)!!.time
	} catch (error: Exception) {
		try {
			Instant.parse(value).toEpochMilli()
		} catch (_: Exception) {
			throw ModuleError("ERR_INVALID_DATE", "Date '$value' could not be parsed", error)
		}
	}
	else -> throw ModuleError("ERR_INVALID_DATE", "A date has to be a text or a number, and is $value")
}

private fun text(millis: Long) = iso().format(java.util.Date(millis))

private fun Cursor.string(column: String): String? =
	getColumnIndex(column).takeIf { it >= 0 && !isNull(it) }?.let { getString(it) }

private fun Cursor.int(column: String, default: Int = 0): Int =
	getColumnIndex(column).takeIf { it >= 0 && !isNull(it) }?.let { getInt(it) } ?: default

// What the content provider calls things, and what Expo calls them.

private fun availability(value: Int) = when (value) {
	Events.AVAILABILITY_FREE -> "free"
	Events.AVAILABILITY_TENTATIVE -> "tentative"
	else -> "busy"
}

private fun availabilityOf(name: String?) = when (name) {
	"free" -> Events.AVAILABILITY_FREE
	"tentative" -> Events.AVAILABILITY_TENTATIVE
	else -> Events.AVAILABILITY_BUSY
}

private fun eventAccess(value: Int) = when (value) {
	Events.ACCESS_CONFIDENTIAL -> "confidential"
	Events.ACCESS_PRIVATE -> "private"
	Events.ACCESS_PUBLIC -> "public"
	else -> "default"
}

private fun eventAccessOf(name: String?) = when (name) {
	"confidential" -> Events.ACCESS_CONFIDENTIAL
	"private" -> Events.ACCESS_PRIVATE
	"public" -> Events.ACCESS_PUBLIC
	else -> Events.ACCESS_DEFAULT
}

private val ALARM_METHODS = mapOf(
	"alarm" to Reminders.METHOD_ALARM,
	"alert" to Reminders.METHOD_ALERT,
	"email" to Reminders.METHOD_EMAIL,
	"sms" to Reminders.METHOD_SMS,
	"default" to Reminders.METHOD_DEFAULT,
)

private fun alarmMethod(value: Int) = ALARM_METHODS.entries.firstOrNull { it.value == value }?.key ?: "default"

private val CALENDAR_ACCESS = mapOf(
	"contributor" to Calendars.CAL_ACCESS_CONTRIBUTOR,
	"editor" to Calendars.CAL_ACCESS_EDITOR,
	"freebusy" to Calendars.CAL_ACCESS_FREEBUSY,
	"override" to Calendars.CAL_ACCESS_OVERRIDE,
	"owner" to Calendars.CAL_ACCESS_OWNER,
	"read" to Calendars.CAL_ACCESS_READ,
	"respond" to Calendars.CAL_ACCESS_RESPOND,
	"root" to Calendars.CAL_ACCESS_ROOT,
	"none" to Calendars.CAL_ACCESS_NONE,
)

private val ATTENDEE_ROLES = mapOf(
	"attendee" to Attendees.RELATIONSHIP_ATTENDEE,
	"organizer" to Attendees.RELATIONSHIP_ORGANIZER,
	"performer" to Attendees.RELATIONSHIP_PERFORMER,
	"speaker" to Attendees.RELATIONSHIP_SPEAKER,
	"none" to Attendees.RELATIONSHIP_NONE,
)

private val ATTENDEE_STATUSES = mapOf(
	"accepted" to Attendees.ATTENDEE_STATUS_ACCEPTED,
	"declined" to Attendees.ATTENDEE_STATUS_DECLINED,
	"invited" to Attendees.ATTENDEE_STATUS_INVITED,
	"tentative" to Attendees.ATTENDEE_STATUS_TENTATIVE,
	"none" to Attendees.ATTENDEE_STATUS_NONE,
)

private val ATTENDEE_TYPES = mapOf(
	"optional" to Attendees.TYPE_OPTIONAL,
	"required" to Attendees.TYPE_REQUIRED,
	"resource" to Attendees.TYPE_RESOURCE,
	"none" to Attendees.TYPE_NONE,
)

private fun nameOf(names: Map<String, Int>, value: Int, default: String) =
	names.entries.firstOrNull { it.value == value }?.key ?: default

/** Android has only the names that it has; any other name is "none", as in Expo. */
private fun valueOf(names: Map<String, Int>, name: String?, default: String = "none") =
	names[name] ?: names.getValue(default)

/** A column of numbers such as "0,1,2" that the calendars have for what they allow. */
private fun <T> Cursor.list(column: String, name: (Int) -> T): List<T> =
	string(column).orEmpty().split(",").mapNotNull { it.trim().toIntOrNull()?.let(name) }

/** "#RGB", "#RRGGBB" and "#RRGGBBAA" as CSS has them, "rgb(…)", or what Android's own parser knows. */
private fun color(value: Any?): Int = when (value) {
	is Number -> value.toInt()
	is String -> {
		val css = value.trim()
		val hex = css.removePrefix("#")
		val rgb = Regex("""rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)""").matchEntire(css)
		when {
			css.startsWith("#") && hex.length == 3 && hex.all { it.isLetterOrDigit() } ->
				Color.parseColor("#" + hex.map { "$it$it" }.joinToString(""))
			css.startsWith("#") && hex.length == 8 ->
				// CSS puts the opacity last, Android first.
				Color.parseColor("#" + hex.substring(6) + hex.substring(0, 6))
			rgb != null -> Color.argb(
				((rgb.groupValues[4].toDoubleOrNull() ?: 1.0) * 255).toInt(),
				rgb.groupValues[1].toInt(), rgb.groupValues[2].toInt(), rgb.groupValues[3].toInt(),
			)
			else -> try {
				Color.parseColor(css)
			} catch (error: IllegalArgumentException) {
				throw ModuleError("ERR_INVALID_ARGUMENT", "\"color\" is not a color: $value", error)
			}
		}
	}
	else -> throw ModuleError("ERR_INVALID_ARGUMENT", "\"color\" is missing")
}

/** The calendars, events and attendees of the phone, as expo-calendar's legacy functions have them. */
class CalendarModule : Module() {
	private val resolver get() = context.contentResolver

	init {
		asyncFunction("getCalendarPermissionsAsync") { permissions(READ, WRITE) }
		asyncFunction("requestCalendarPermissionsAsync") { requestPermissions(READ, WRITE) }

		asyncFunction("getCalendarsAsync") { args ->
			checkPermissions()
			if (args.stringOrNull(0) == "reminder") {
				throw ModuleError("E_CALENDARS_NOT_FOUND", "Calendars of type `reminder` are not supported on Android")
			}
			findCalendars()
		}

		asyncFunction("saveCalendarAsync") { args ->
			checkPermissions()
			val input = args.options(0)
			val id = input.stringOrNull("id")
			try {
				(if (id.isNullOrEmpty()) createCalendar(input) else updateCalendar(id, input)).toString()
			} catch (error: ModuleError) {
				throw error
			} catch (error: Exception) {
				throw ModuleError("E_CALENDARS_NOT_SAVED", "Calendar could not be saved: ${error.message}", error)
			}
		}

		asyncFunction("deleteCalendarAsync") { args ->
			checkPermissions()
			val id = args.string(0)
			val uri = ContentUris.withAppendedId(Calendars.CONTENT_URI, id.toLong())
			if (resolver.delete(uri, null, null) <= 0) {
				throw ModuleError("E_CALENDARS_NOT_DELETED", "Calendar with id '$id' could not be deleted")
			}
			Unit
		}

		asyncFunction("getEventsAsync") { args ->
			checkPermissions()
			val calendars = args.list(2).let { list -> List(list.size) { list.string(it) } }
			try {
				findEvents(millis(args[0]), millis(args[1]), calendars)
			} catch (error: ModuleError) {
				throw error
			} catch (error: Exception) {
				throw ModuleError("E_EVENTS_NOT_FOUND", "Events could not be found", error)
			}
		}

		asyncFunction("getEventByIdAsync") { args ->
			checkPermissions()
			val id = args.string(0)
			findEvent(id) ?: throw ModuleError("E_EVENT_NOT_FOUND", "Event with id $id could not be found")
		}

		asyncFunction("saveEventAsync") { args ->
			checkPermissions()
			val input = args.options(0)
			try {
				val id = input.stringOrNull("id")
				(if (id.isNullOrEmpty()) createEvent(input) else updateEvent(id, input)).toString()
			} catch (error: ModuleError) {
				if (error.code.startsWith("ERR_INVALID_DATE")) throw ModuleError("E_EVENT_NOT_SAVED", error.message ?: "", error)
				throw error
			} catch (error: Exception) {
				throw ModuleError("E_EVENT_NOT_SAVED", error.message ?: "Event could not be saved", error)
			}
		}

		asyncFunction("deleteEventAsync") { args ->
			checkPermissions()
			val details = args.options(0)
			val id = details.string("id")
			val deleted = try {
				removeEvent(id, details["instanceStartDate"])
			} catch (error: Exception) {
				throw ModuleError("E_EVENT_NOT_DELETED", "Event with id '$id' could not be deleted", error)
			}
			if (!deleted) throw ModuleError("E_EVENT_NOT_DELETED", "Event with id '$id' could not be deleted")
			Unit
		}

		asyncFunction("getAttendeesForEventAsync") { args ->
			checkPermissions()
			findAttendees(args.string(0).toLong())
		}

		asyncFunction("saveAttendeeForEventAsync") { args ->
			checkPermissions()
			val details = args.options(0)
			val eventId = args.stringOrNull(1)
			try {
				saveAttendee(details, eventId).toString()
			} catch (error: Exception) {
				throw ModuleError(
					"E_ATTENDEE_NOT_SAVED",
					"Attendees for event with id '$eventId' could not be saved",
					error,
				)
			}
		}

		asyncFunction("deleteAttendeeAsync") { args ->
			checkPermissions()
			val id = args.string(0)
			val uri = ContentUris.withAppendedId(Attendees.CONTENT_URI, id.toLong())
			if (resolver.delete(uri, null, null) <= 0) {
				throw ModuleError("E_ATTENDEE_NOT_DELETED", "Attendee with id $id could not be deleted")
			}
			Unit
		}

		// The dialogs of the calendar app. Android does not say what was done there: always "done".
		asyncFunction("createEventInCalendarAsync") { args ->
			launch(StartActivityForResult(), createIntent(args.options(0)))
			mapOf("action" to "done", "id" to null)
		}

		asyncFunction("openEventInCalendarAsync") { args ->
			launch(StartActivityForResult(), viewIntent(args.options(0)))
			mapOf("action" to "done")
		}

		asyncFunction("editEventInCalendarAsync") { args ->
			launch(StartActivityForResult(), viewIntent(args.options(0)))
			mapOf("action" to "done", "id" to null)
		}

		// Old and without an answer, as in Expo.
		function("openEventInCalendar") { args ->
			val uri = ContentUris.withAppendedId(Events.CONTENT_URI, args.string(0).toLong())
			val intent = Intent(Intent.ACTION_VIEW).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).setData(uri)
			if (intent.resolveActivity(context.packageManager) != null) context.startActivity(intent)
			null
		}
	}

	private fun checkPermissions() {
		if (permissions(READ, WRITE)["granted"] != true) {
			throw ModuleError("E_MISSING_PERMISSIONS", "CALENDAR permission is required to do this operation.")
		}
	}

	// Calendars

	private val calendarColumns = arrayOf(
		Calendars._ID, Calendars.CALENDAR_DISPLAY_NAME, Calendars.ACCOUNT_NAME, Calendars.IS_PRIMARY,
		Calendars.CALENDAR_ACCESS_LEVEL, Calendars.ALLOWED_AVAILABILITY, Calendars.NAME, Calendars.ACCOUNT_TYPE,
		Calendars.CALENDAR_COLOR, Calendars.OWNER_ACCOUNT, Calendars.CALENDAR_TIME_ZONE, Calendars.ALLOWED_REMINDERS,
		Calendars.ALLOWED_ATTENDEE_TYPES, Calendars.VISIBLE, Calendars.SYNC_EVENTS,
	)

	private fun Cursor.calendar(): Map<String, Any?> {
		val access = int(Calendars.CALENDAR_ACCESS_LEVEL)
		val type = string(Calendars.ACCOUNT_TYPE)
		return mapOf(
			"id" to string(Calendars._ID),
			"name" to string(Calendars.NAME),
			"title" to string(Calendars.CALENDAR_DISPLAY_NAME),
			"isPrimary" to (int(Calendars.IS_PRIMARY) == 1),
			"color" to String.format("#%06X", 0xFFFFFF and int(Calendars.CALENDAR_COLOR)),
			"ownerAccount" to string(Calendars.OWNER_ACCOUNT),
			"timeZone" to string(Calendars.CALENDAR_TIME_ZONE),
			"allowedAvailabilities" to list(Calendars.ALLOWED_AVAILABILITY) { availability(it) },
			"allowedReminders" to list(Calendars.ALLOWED_REMINDERS) { alarmMethod(it) },
			"allowedAttendeeTypes" to list(Calendars.ALLOWED_ATTENDEE_TYPES) { nameOf(ATTENDEE_TYPES, it, "none") },
			"isVisible" to (int(Calendars.VISIBLE) != 0),
			"isSynced" to (int(Calendars.SYNC_EVENTS) != 0),
			"accessLevel" to nameOf(CALENDAR_ACCESS, access, "none"),
			"allowsModifications" to (
				access == Calendars.CAL_ACCESS_ROOT || access == Calendars.CAL_ACCESS_OWNER ||
					access == Calendars.CAL_ACCESS_EDITOR || access == Calendars.CAL_ACCESS_CONTRIBUTOR
				),
			"source" to mapOf(
				"name" to string(Calendars.ACCOUNT_NAME),
				"type" to type,
				"isLocalAccount" to (type == CalendarContract.ACCOUNT_TYPE_LOCAL),
			),
		)
	}

	private fun findCalendars(): List<Map<String, Any?>> {
		val cursor = resolver.query(Calendars.CONTENT_URI, calendarColumns, null, null, null)
			?: throw ModuleError("E_CALENDARS_NOT_FOUND", "Calendars could not be found")
		return cursor.use { generateSequence { if (it.moveToNext()) it.calendar() else null }.toList() }
	}

	private fun findCalendar(id: String): Map<String, Any?>? {
		val uri = ContentUris.withAppendedId(Calendars.CONTENT_URI, id.toLong())
		return resolver.query(uri, calendarColumns, null, null, null)?.use { if (it.moveToFirst()) it.calendar() else null }
	}

	private fun createCalendar(input: Options): Long {
		val source = input.options("source")
		val sourceName = source.stringOrNull("name")
			?: throw ModuleError("ERR_INVALID_ARGUMENT", "new calendars require a `source` object with a `name`")
		val local = source.booleanOrNull("isLocalAccount") == true
		val sourceType = if (local) CalendarContract.ACCOUNT_TYPE_LOCAL else source.stringOrNull("type")
			?: throw ModuleError(
				"ERR_INVALID_ARGUMENT",
				"new calendars require a `source` object with a `type`, or `isLocalAccount`: true",
			)
		val values = ContentValues().apply {
			put(Calendars.NAME, input.string("name"))
			put(Calendars.CALENDAR_DISPLAY_NAME, input.string("title"))
			put(Calendars.VISIBLE, input.booleanOrNull("isVisible"))
			// Android leaves the events of a calendar that is not synced out when it lists more dates, so
			// `getEventsAsync` would miss some. Expo leaves this unset.
			put(Calendars.SYNC_EVENTS, input.booleanOrNull("isSynced") ?: true)
			put(Calendars.ACCOUNT_NAME, sourceName)
			put(Calendars.ACCOUNT_TYPE, sourceType)
			put(Calendars.CALENDAR_COLOR, color(input["color"]))
			put(Calendars.CALENDAR_ACCESS_LEVEL, valueOf(CALENDAR_ACCESS, input.string("accessLevel")))
			put(Calendars.OWNER_ACCOUNT, input.string("ownerAccount"))
			put(Calendars.CALENDAR_TIME_ZONE, input.stringOrNull("timeZone") ?: TimeZone.getDefault().id)
			input.listOrNull("allowedReminders")?.let { list ->
				put(Calendars.ALLOWED_REMINDERS, List(list.size) { valueOf(ALARM_METHODS, list.string(it), "default") }.joinToString(","))
			}
			input.listOrNull("allowedAvailabilities")?.let { list ->
				put(Calendars.ALLOWED_AVAILABILITY, List(list.size) { availabilityOf(list.string(it)) }.joinToString(","))
			}
			input.listOrNull("allowedAttendeeTypes")?.let { list ->
				put(Calendars.ALLOWED_ATTENDEE_TYPES, List(list.size) { valueOf(ATTENDEE_TYPES, list.string(it)) }.joinToString(","))
			}
		}
		// Only a sync adapter may make a calendar. The one of the phone's own account (LOCAL) needs no account.
		val uri = Calendars.CONTENT_URI.buildUpon()
			.appendQueryParameter(CalendarContract.CALLER_IS_SYNCADAPTER, "true")
			.appendQueryParameter(Calendars.ACCOUNT_NAME, sourceName)
			.appendQueryParameter(Calendars.ACCOUNT_TYPE, sourceType)
			.build()
		val inserted = resolver.insert(uri, values)
		return inserted?.lastPathSegment?.toLong()
			?: throw ModuleError("E_CALENDARS_NOT_SAVED", "Couldn't decode calendar ID from inserted content URI")
	}

	private fun updateCalendar(id: String, input: Options): Long {
		val values = ContentValues().apply {
			input.stringOrNull("name")?.let { put(Calendars.NAME, it) }
			input.stringOrNull("title")?.let { put(Calendars.CALENDAR_DISPLAY_NAME, it) }
			input.booleanOrNull("isVisible")?.let { put(Calendars.VISIBLE, it) }
			input.booleanOrNull("isSynced")?.let { put(Calendars.SYNC_EVENTS, it) }
		}
		val uri = ContentUris.withAppendedId(Calendars.CONTENT_URI, id.toLong())
		if (values.size() > 0) resolver.update(uri, values, null, null)
		return id.toLong()
	}

	// Events

	private val instanceColumns = arrayOf(
		Instances.EVENT_ID, Instances.TITLE, Instances.DESCRIPTION, Instances.BEGIN, Instances.END,
		Instances.ALL_DAY, Instances.EVENT_LOCATION, Instances.RRULE, Instances.CALENDAR_ID,
		Instances.AVAILABILITY, Instances.ORGANIZER, Instances.EVENT_TIMEZONE, Instances.EVENT_END_TIMEZONE,
		Instances.ACCESS_LEVEL, Instances.GUESTS_CAN_MODIFY, Instances.GUESTS_CAN_INVITE_OTHERS,
		Instances.GUESTS_CAN_SEE_GUESTS, Instances.ORIGINAL_ID, Instances._ID,
	)

	private val eventColumns = arrayOf(
		Events._ID, Events.TITLE, Events.DESCRIPTION, Events.DTSTART, Events.DTEND, Events.ALL_DAY,
		Events.EVENT_LOCATION, Events.RRULE, Events.CALENDAR_ID, Events.AVAILABILITY, Events.ORGANIZER,
		Events.EVENT_TIMEZONE, Events.EVENT_END_TIMEZONE, Events.ACCESS_LEVEL, Events.GUESTS_CAN_MODIFY,
		Events.GUESTS_CAN_INVITE_OTHERS, Events.GUESTS_CAN_SEE_GUESTS, Events.ORIGINAL_ID,
	)

	/** The columns 3 and 4 are the start and the end: `BEGIN` and `END` of an instance, or `DTSTART` and `DTEND`. */
	private fun Cursor.event(): Map<String, Any?> {
		val id = getString(0)
		return mapOf(
			"id" to id,
			"calendarId" to string(Events.CALENDAR_ID),
			"title" to string(Events.TITLE),
			"notes" to string(Events.DESCRIPTION),
			"startDate" to if (isNull(3)) "" else text(getLong(3)),
			"endDate" to if (isNull(4)) "" else text(getLong(4)),
			"alarms" to alarms(id.toLong()),
			"availability" to availability(int(Events.AVAILABILITY)),
			"allDay" to (int(Events.ALL_DAY) != 0),
			"location" to string(Events.EVENT_LOCATION),
			"organizerEmail" to string(Events.ORGANIZER),
			"guestsCanModify" to (int(Events.GUESTS_CAN_MODIFY) != 0),
			"guestsCanInviteOthers" to (int(Events.GUESTS_CAN_INVITE_OTHERS) != 0),
			"guestsCanSeeGuests" to (int(Events.GUESTS_CAN_SEE_GUESTS) != 0),
			"timeZone" to string(Events.EVENT_TIMEZONE),
			"endTimeZone" to string(Events.EVENT_END_TIMEZONE),
			"accessLevel" to eventAccess(int(Events.ACCESS_LEVEL)),
			"recurrenceRule" to string(Events.RRULE)?.let(::parseRule),
			"originalId" to string(Events.ORIGINAL_ID),
			"instanceId" to if (columnCount > 18) getString(18) else null,
		)
	}

	private fun alarms(eventId: Long): List<Map<String, Any?>> {
		val cursor = Reminders.query(resolver, eventId, arrayOf(Reminders.MINUTES, Reminders.METHOD)) ?: return emptyList()
		return cursor.use {
			generateSequence {
				if (it.moveToNext()) {
					mapOf("relativeOffset" to -it.int(Reminders.MINUTES), "method" to alarmMethod(it.int(Reminders.METHOD)))
				} else null
			}.toList()
		}
	}

	/** Only what Android keeps in the rule: how often, how many times, and until when. */
	private fun parseRule(rule: String): Map<String, Any?>? {
		val parts = rule.split(";").mapNotNull { part ->
			part.split("=", limit = 2).takeIf { it.size == 2 }?.let { it[0] to it[1] }
		}.toMap()
		val frequency = parts["FREQ"]?.lowercase(Locale.ROOT) ?: return null
		val until = parts["UNTIL"]?.let {
			try {
				ruleDate().parse(it)
			} catch (_: Exception) {
				try {
					ruleDay().parse(it)
				} catch (_: Exception) {
					null
				}
			}
		}?.let { text(it.time) }
		return mapOf(
			"frequency" to frequency,
			"interval" to parts["INTERVAL"]?.toIntOrNull(),
			"occurrence" to if (until == null) parts["COUNT"]?.toIntOrNull() else null,
			"endDate" to until,
		)
	}

	private fun ruleOf(input: Options): String? {
		val frequency = when (input.stringOrNull("frequency")) {
			"daily" -> "FREQ=DAILY"
			"weekly" -> "FREQ=WEEKLY"
			"monthly" -> "FREQ=MONTHLY"
			"yearly" -> "FREQ=YEARLY"
			else -> return null
		}
		val interval = input.intOrNull("interval")?.let { ";INTERVAL=$it" }.orEmpty()
		val until = input["endDate"]?.let { ";UNTIL=${ruleDate().format(java.util.Date(millis(it)))}" }
		val count = input.intOrNull("occurrence")?.let { ";COUNT=$it" }
		return frequency + interval + (until ?: count.orEmpty())
	}

	private fun findEvents(start: Long, end: Long, calendars: List<String>): List<Map<String, Any?>> {
		val uri = Instances.CONTENT_URI.buildUpon().also {
			ContentUris.appendId(it, start)
			ContentUris.appendId(it, end)
		}.build()
		// Like Expo: an event has to be inside the dates from start to end.
		var selection = "((${Instances.BEGIN} >= ?) AND (${Instances.END} <= ?) AND (${Instances.VISIBLE} = ?)"
		val arguments = mutableListOf(start.toString(), end.toString(), "1")
		if (calendars.isNotEmpty()) {
			selection += " AND (${Instances.CALENDAR_ID} IN (${calendars.joinToString(",") { "?" }}))"
			arguments += calendars
		}
		selection += ")"
		val cursor = resolver.query(uri, instanceColumns, selection, arguments.toTypedArray(), "${Instances.BEGIN} ASC")
			?: throw ModuleError("E_EVENTS_NOT_FOUND", "Events could not be found")
		return cursor.use { generateSequence { if (it.moveToNext()) it.event() else null }.toList() }
	}

	private fun findEvent(id: String): Map<String, Any?>? {
		val uri = ContentUris.withAppendedId(Events.CONTENT_URI, id.toLong())
		return resolver.query(uri, eventColumns, "((${Events.DELETED} != 1))", null, null)
			?.use { if (it.moveToFirst()) it.event() else null }
	}

	private fun eventValues(input: Options): ContentValues = ContentValues().apply {
		input["startDate"]?.let { put(Events.DTSTART, millis(it)) }
		input["endDate"]?.let { put(Events.DTEND, millis(it)) }
		input.options("recurrenceRule").takeIf { input["recurrenceRule"] != null }?.let { recurrence ->
			val rule = ruleOf(recurrence)
			if (rule != null) {
				// Android repeats an event only when it has how long each one lasts, not an end date.
				// Expo does this only for a rule without an end, so its other rules give one event.
				val start = getAsLong(Events.DTSTART)
				val end = getAsLong(Events.DTEND)
				if (start != null && end != null) {
					putNull(Events.LAST_DATE)
					putNull(Events.DTEND)
					put(Events.DURATION, "PT${(end - start) / 1000}S")
				}
				put(Events.RRULE, rule)
			}
		}
		if (input["alarms"] != null) put(Events.HAS_ALARM, true)
		input.stringOrNull("availability")?.let { put(Events.AVAILABILITY, availabilityOf(it)) }
		input.stringOrNull("title")?.let { put(Events.TITLE, it) }
		input.stringOrNull("notes")?.let { put(Events.DESCRIPTION, it) }
		input.stringOrNull("location")?.let { put(Events.EVENT_LOCATION, it) }
		input.stringOrNull("organizerEmail")?.let { put(Events.ORGANIZER, it) }
		input.booleanOrNull("allDay")?.let { put(Events.ALL_DAY, it) }
		input.booleanOrNull("guestsCanModify")?.let { put(Events.GUESTS_CAN_MODIFY, it) }
		input.booleanOrNull("guestsCanInviteOthers")?.let { put(Events.GUESTS_CAN_INVITE_OTHERS, it) }
		input.booleanOrNull("guestsCanSeeGuests")?.let { put(Events.GUESTS_CAN_SEE_GUESTS, it) }
		input.stringOrNull("accessLevel")?.let { put(Events.ACCESS_LEVEL, eventAccessOf(it)) }
		put(Events.EVENT_TIMEZONE, input.stringOrNull("timeZone") ?: TimeZone.getDefault().id)
		put(Events.EVENT_END_TIMEZONE, input.stringOrNull("endTimeZone") ?: TimeZone.getDefault().id)
	}

	private fun createEvent(input: Options): Long {
		val calendarId = input.string("calendarId")
		if (findCalendar(calendarId) == null) {
			throw ModuleError("E_EVENT_NOT_SAVED", "Couldn't find calendar with given id: $calendarId")
		}
		val values = eventValues(input).apply { put(Events.CALENDAR_ID, calendarId.toLong()) }
		val id = resolver.insert(Events.CONTENT_URI, values)?.lastPathSegment?.toLong()
			?: throw ModuleError("E_EVENT_NOT_SAVED", "Event could not be saved")
		input.listOrNull("alarms")?.let { addAlarms(id, it) }
		return id
	}

	private fun updateEvent(id: String, input: Options): Long {
		val uri = ContentUris.withAppendedId(Events.CONTENT_URI, id.toLong())
		resolver.update(uri, eventValues(input), null, null)
		// Expo removes the alarms at every update. Here they stay when the update has none.
		input.listOrNull("alarms")?.let {
			removeAlarms(id.toLong())
			addAlarms(id.toLong(), it)
		}
		return id.toLong()
	}

	private fun addAlarms(eventId: Long, alarms: dev.sveltynx.Args) {
		for (index in 0 until alarms.size) {
			val alarm = alarms.options(index)
			val offset = alarm.intOrNull("relativeOffset") ?: continue
			val values = ContentValues().apply {
				put(Reminders.EVENT_ID, eventId)
				put(Reminders.MINUTES, -offset)
				put(Reminders.METHOD, valueOf(ALARM_METHODS, alarm.stringOrNull("method"), "default"))
			}
			resolver.insert(Reminders.CONTENT_URI, values)
		}
	}

	private fun removeAlarms(eventId: Long) {
		val cursor = Reminders.query(resolver, eventId, arrayOf(Reminders._ID)) ?: return
		cursor.use {
			while (it.moveToNext()) {
				resolver.delete(ContentUris.withAppendedId(Reminders.CONTENT_URI, it.getLong(0)), null, null)
			}
		}
	}

	private fun removeEvent(id: String, instanceStart: Any?): Boolean {
		if (instanceStart == null) {
			return resolver.delete(ContentUris.withAppendedId(Events.CONTENT_URI, id.toLong()), null, null) > 0
		}
		// One time of a repeating event: it is left out of the repetition, and the others stay.
		// Expo inserts a cancelled exception. Tried here, it stayed listed and the other times went.
		val uri = ContentUris.withAppendedId(Events.CONTENT_URI, id.toLong())
		// The times are worked out again only when the change has all that makes them.
		val columns = arrayOf(Events.EXDATE, Events.DTSTART, Events.DURATION, Events.RRULE, Events.EVENT_TIMEZONE, Events.ALL_DAY)
		val values = resolver.query(uri, columns, null, null, null)?.use {
			if (!it.moveToFirst()) return@use null
			val excluded = it.getString(0).orEmpty()
			val time = ruleDate().format(java.util.Date(millis(instanceStart)))
			ContentValues().apply {
				put(Events.EXDATE, if (excluded.isEmpty()) time else "$excluded,$time")
				put(Events.DTSTART, it.getLong(1))
				put(Events.DURATION, it.getString(2))
				put(Events.RRULE, it.getString(3))
				put(Events.EVENT_TIMEZONE, it.getString(4))
				put(Events.ALL_DAY, it.getInt(5))
			}
		} ?: return false
		return resolver.update(uri, values, null, null) > 0
	}

	// Attendees

	private fun findAttendees(eventId: Long): List<Map<String, Any?>> {
		val columns = arrayOf(
			Attendees._ID, Attendees.ATTENDEE_NAME, Attendees.ATTENDEE_EMAIL, Attendees.ATTENDEE_RELATIONSHIP,
			Attendees.ATTENDEE_TYPE, Attendees.ATTENDEE_STATUS,
		)
		val cursor = Attendees.query(resolver, eventId, columns) ?: return emptyList()
		return cursor.use {
			generateSequence {
				if (it.moveToNext()) {
					mapOf(
						"id" to it.string(Attendees._ID),
						// Expo fails for an attendee without a name. Here it is an empty text.
						"name" to it.string(Attendees.ATTENDEE_NAME).orEmpty(),
						"email" to it.string(Attendees.ATTENDEE_EMAIL),
						"role" to nameOf(ATTENDEE_ROLES, it.int(Attendees.ATTENDEE_RELATIONSHIP), "none"),
						"type" to nameOf(ATTENDEE_TYPES, it.int(Attendees.ATTENDEE_TYPE), "none"),
						"status" to nameOf(ATTENDEE_STATUSES, it.int(Attendees.ATTENDEE_STATUS), "none"),
					)
				} else null
			}.toList()
		}
	}

	private fun saveAttendee(details: Options, eventId: String?): Long {
		val id = details.stringOrNull("id")
		val isNew = id.isNullOrEmpty()
		if (isNew) {
			for (key in listOf("email", "role", "type", "status")) {
				if (details.stringOrNull(key) == null) throw ModuleError("ERR_INVALID_ARGUMENT", "new attendees require `$key`")
			}
		}
		val values = ContentValues().apply {
			details.stringOrNull("name")?.let { put(Attendees.ATTENDEE_NAME, it) }
			details.stringOrNull("email")?.let { put(Attendees.ATTENDEE_EMAIL, it) }
			details.stringOrNull("role")?.let { put(Attendees.ATTENDEE_RELATIONSHIP, valueOf(ATTENDEE_ROLES, it)) }
			details.stringOrNull("type")?.let { put(Attendees.ATTENDEE_TYPE, valueOf(ATTENDEE_TYPES, it)) }
			details.stringOrNull("status")?.let { put(Attendees.ATTENDEE_STATUS, valueOf(ATTENDEE_STATUSES, it)) }
		}
		if (isNew) {
			values.put(Attendees.EVENT_ID, eventId?.toLong())
			return resolver.insert(Attendees.CONTENT_URI, values)?.lastPathSegment?.toLong()
				?: throw ModuleError("E_ATTENDEE_NOT_SAVED", "Couldn't decode attendee ID from inserted content URI")
		}
		resolver.update(ContentUris.withAppendedId(Attendees.CONTENT_URI, id!!.toLong()), values, null, null)
		return id.toLong()
	}

	// The calendar app

	private fun createIntent(input: Options) = Intent(Intent.ACTION_INSERT).setData(Events.CONTENT_URI).apply {
		input.stringOrNull("title")?.let { putExtra(Events.TITLE, it) }
		input.booleanOrNull("allDay")?.let { putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, it) }
		input.stringOrNull("notes")?.let { putExtra(Events.DESCRIPTION, it) }
		input.stringOrNull("location")?.let { putExtra(Events.EVENT_LOCATION, it) }
		input["startDate"]?.let { putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, millis(it)) }
		input["endDate"]?.let { putExtra(CalendarContract.EXTRA_EVENT_END_TIME, millis(it)) }
		input.stringOrNull("timeZone")?.let { putExtra(Events.EVENT_TIMEZONE, it) }
		input.stringOrNull("availability")?.let { putExtra(Events.AVAILABILITY, availabilityOf(it)) }
		if (input["recurrenceRule"] != null) ruleOf(input.options("recurrenceRule"))?.let { putExtra(Events.RRULE, it) }
		// With a new task the answer comes at once, and says nothing, as in Expo.
		if (input.booleanOrNull("startNewActivityTask") != false) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
	}

	private fun viewIntent(input: Options) =
		Intent(Intent.ACTION_VIEW).setData(ContentUris.withAppendedId(Events.CONTENT_URI, input.string("id").toLong())).apply {
			if (input.booleanOrNull("startNewActivityTask") != false) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
		}
}
