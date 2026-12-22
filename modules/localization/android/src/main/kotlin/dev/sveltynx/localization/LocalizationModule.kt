package dev.sveltynx.localization

import android.content.BroadcastReceiver
import android.content.ComponentCallbacks
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.res.Configuration
import android.icu.text.DecimalFormatSymbols
import android.icu.util.Calendar
import android.icu.util.Currency
import android.icu.util.LocaleData
import android.icu.util.ULocale
import android.os.Build
import android.text.TextUtils
import android.text.format.DateFormat
import android.view.View
import androidx.core.text.util.LocalePreferences
import dev.sveltynx.Module
import java.util.Locale
import java.util.TimeZone

private val DAYS = listOf("sun", "mon", "tue", "wed", "thu", "fri", "sat")

class LocalizationModule : Module() {
	private var told: Any? = null

	/** Tells of a language, also when the user chose it only for this app. */
	private val configuration = object : ComponentCallbacks {
		override fun onConfigurationChanged(configuration: Configuration) = tell()

		override fun onLowMemory() = Unit
	}

	/** Tells of the clock and the time zone, which are not in the configuration. */
	private val clock = object : BroadcastReceiver() {
		override fun onReceive(context: Context, intent: Intent) = tell()
	}

	init {
		function("locales") { locales() }
		function("calendars") { calendars() }
	}

	/** The activity's, as the app's own may still have the ones it started with. A background task has no activity. */
	private fun chosen() = (if (isInBackgroundTask) context else activity).resources.configuration.locales.run { List(size(), ::get) }

	private fun locales() = chosen().map(::describe)

	private fun describe(locale: Locale): Map<String, Any?> {
		val region = locale.country.ifEmpty { null }
		val symbols = DecimalFormatSymbols.getInstance(locale)
		val currency = region?.let { Currency.getInstance(locale) }
		val symbol = currency?.getName(locale, Currency.SYMBOL_NAME, BooleanArray(1))
		return mapOf(
			// Without what else was chosen, such as `-u-fw-mon`, as a tag is looked up in lists.
			"languageTag" to locale.stripExtensions().toLanguageTag(),
			"languageCode" to ULocale.forLocale(locale).language,
			"languageScriptCode" to locale.script.ifEmpty { null },
			"regionCode" to region,
			"languageRegionCode" to region,
			"currencyCode" to currency?.currencyCode,
			"currencySymbol" to symbol,
			"languageCurrencyCode" to currency?.currencyCode,
			"languageCurrencySymbol" to symbol,
			"decimalSeparator" to symbols.decimalSeparator.toString(),
			"digitGroupingSeparator" to symbols.groupingSeparator.toString(),
			"textDirection" to
				if (TextUtils.getLayoutDirectionFromLocale(locale) == View.LAYOUT_DIRECTION_RTL) "rtl" else "ltr",
			"measurementSystem" to measurementSystem(locale),
			"temperatureUnit" to region?.let {
				if (LocalePreferences.getTemperatureUnit(locale) == LocalePreferences.TemperatureUnit.FAHRENHEIT) "fahrenheit"
				else "celsius"
			},
		)
	}

	private fun measurementSystem(locale: Locale): String {
		if (Build.VERSION.SDK_INT >= 28) {
			return when (LocaleData.getMeasurementSystem(ULocale.forLocale(locale))) {
				LocaleData.MeasurementSystem.US -> "us"
				LocaleData.MeasurementSystem.UK -> "uk"
				else -> "metric"
			}
		}
		return when (locale.country) {
			"US", "LR", "MM" -> "us"
			"GB" -> "uk"
			else -> "metric"
		}
	}

	private fun calendars(): List<Map<String, Any?>> {
		val locale = chosen().first()
		return listOf(
			mapOf(
				"calendar" to
					ULocale.toUnicodeLocaleType("calendar", Calendar.getInstance(ULocale.forLocale(locale)).type),
				"uses24hourClock" to DateFormat.is24HourFormat(activity),
				// Since Android 14 the user can choose it.
				"firstWeekday" to DAYS.indexOf(LocalePreferences.getFirstDayOfWeek(locale)) + 1,
				"timeZone" to TimeZone.getDefault().id,
			),
		)
	}

	/** Turning the phone changes the configuration too, so it looks whether something here did. */
	private fun tell() {
		val fresh = locales() to calendars()
		if (fresh == told) return
		told = fresh
		emit("change")
	}

	override fun onObserve(event: String, observed: Boolean) {
		if (!observed) return stop()
		told = locales() to calendars()
		activity.registerComponentCallbacks(configuration)
		val news = IntentFilter().apply {
			addAction(Intent.ACTION_TIME_CHANGED)
			addAction(Intent.ACTION_TIMEZONE_CHANGED)
		}
		context.registerReceiver(clock, news)
	}

	private fun stop() {
		if (told == null) return
		told = null
		activity.unregisterComponentCallbacks(configuration)
		context.unregisterReceiver(clock)
	}

	override fun onDestroy() = stop()
}
