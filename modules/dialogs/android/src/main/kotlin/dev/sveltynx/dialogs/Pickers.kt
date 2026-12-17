package dev.sveltynx.dialogs

import android.text.format.DateFormat
import androidx.fragment.app.DialogFragment
import androidx.lifecycle.withStarted
import com.google.android.material.datepicker.CalendarConstraints
import com.google.android.material.datepicker.CompositeDateValidator
import com.google.android.material.datepicker.DateValidatorPointBackward
import com.google.android.material.datepicker.DateValidatorPointForward
import com.google.android.material.datepicker.MaterialDatePicker
import com.google.android.material.timepicker.MaterialTimePicker
import com.google.android.material.timepicker.TimeFormat
import dev.sveltynx.Options
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/**
 * The texts are what a clock on the wall shows, such as `2026-12-17T09:40`. Material's calendar counts
 * its days in UTC, so that is the only time zone in here, and it never reaches the answer.
 */
internal suspend fun DialogsModule.pick(options: Options): String? {
	val value = options.string("value")
	val title = options.stringOrNull("title")
	val is24Hour = options.booleanOrNull("is24Hour") ?: DateFormat.is24HourFormat(activity)
	return when (options.string("mode")) {
		"date" -> pickDay(value, options, title)
		"time" -> pickTime(value, is24Hour, title)
		else -> {
			val day = pickDay(value.substringBefore("T"), options, title) ?: return null
			val time = pickTime(value.substringAfter("T"), is24Hour, title) ?: return null
			"${day}T$time"
		}
	}
}

private val days = SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).apply { timeZone = TimeZone.getTimeZone("UTC") }

private fun Options.day(name: String) = stringOrNull(name)?.let { days.parse(it)?.time }

private suspend fun DialogsModule.pickDay(value: String, options: Options, title: String?): String? {
	val first = options.day("minimum")
	val last = options.day("maximum")
	val day = again(Draft(days.parse(value)!!.time, MaterialDatePicker.INPUT_MODE_CALENDAR)) { draft, answer ->
		val limits = CalendarConstraints.Builder()
			.setStart(first ?: minOf(draft.value, days.parse("1900-01-01")!!.time))
			.setEnd(last ?: maxOf(draft.value, days.parse("2100-12-31")!!.time))
			.setOpenAt(draft.value)
			.setValidator(
				CompositeDateValidator.allOf(
					listOfNotNull(first?.let(DateValidatorPointForward::from), last?.let(DateValidatorPointBackward::before)),
				),
			)
			.build()
		val picker = MaterialDatePicker.Builder.datePicker()
			.setTheme(if (isDark) R.style.Sveltynx_Dark_Window_Calendar else R.style.Sveltynx_Light_Window_Calendar)
			.setSelection(draft.value)
			.setInputMode(draft.inputMode)
			.setCalendarConstraints(limits)
			.apply { title?.let(::setTitleText) }
			.build()
		picker.addOnPositiveButtonClickListener { answer(Draft(it, picker.inputMode, isDone = true)) }
		picker.addOnDismissListener { answer(null) }
		picker to { Draft(picker.selection ?: draft.value, picker.inputMode) }
	}
	return day?.let { days.format(it) }
}

private suspend fun DialogsModule.pickTime(value: String, is24Hour: Boolean, title: String?): String? {
	val (hour, minute) = value.split(":").map(String::toInt)
	return again(Draft(hour to minute, MaterialTimePicker.INPUT_MODE_CLOCK)) { draft, answer ->
		val picker = MaterialTimePicker.Builder()
			.setTheme(if (isDark) R.style.Sveltynx_Dark_Window_Clock else R.style.Sveltynx_Light_Window_Clock)
			.setTimeFormat(if (is24Hour) TimeFormat.CLOCK_24H else TimeFormat.CLOCK_12H)
			.setHour(draft.value.first)
			.setMinute(draft.value.second)
			.setInputMode(draft.inputMode)
			.apply { title?.let(::setTitleText) }
			.build()
		val read = { isDone: Boolean -> Draft(picker.hour to picker.minute, picker.inputMode, isDone) }
		picker.addOnPositiveButtonClickListener { answer(read(true)) }
		picker.addOnDismissListener { answer(null) }
		picker to { read(false) }
	}?.let { (hour, minute) -> "%02d:%02d".format(Locale.ROOT, hour, minute) }
}

/** What a picker shows, or with [isDone] what the user chose. */
private class Draft<Value>(val value: Value, val inputMode: Int, val isDone: Boolean = false)

/**
 * Material's pickers have another layout for a turned phone, but do not change to it, and their buttons
 * can end up outside the screen. So a new one takes over, with what the old one showed.
 */
private suspend fun <Value> DialogsModule.again(
	start: Draft<Value>,
	make: (Draft<Value>, answer: (Draft<Value>?) -> Unit) -> Pair<DialogFragment, () -> Draft<Value>>,
): Value? {
	var draft = start
	while (!draft.isDone) {
		// Android lets nobody open one while the app is in the background.
		activity.lifecycle.withStarted {}
		draft = ask { answer ->
			val (picker, read) = make(draft, answer)
			val stop = onTurn { answer(read()) }
			picker.show(activity.supportFragmentManager, "sveltynx-picker")
			({
				stop()
				picker.dismissAllowingStateLoss()
			})
		} ?: return null
	}
	return draft.value
}
