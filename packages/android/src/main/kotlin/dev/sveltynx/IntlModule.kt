package dev.sveltynx

import android.icu.text.CompactDecimalFormat
import android.icu.text.Collator
import android.icu.text.DateFormat
import android.icu.text.DateIntervalFormat
import android.icu.text.DateTimePatternGenerator
import android.icu.text.DecimalFormat
import android.icu.text.DisplayContext
import android.icu.text.ListFormatter
import android.icu.text.LocaleDisplayNames
import android.icu.text.MeasureFormat
import android.icu.text.NumberFormat
import android.icu.text.NumberingSystem
import android.icu.text.PluralRules
import android.icu.text.RelativeDateTimeFormatter
import android.icu.text.RelativeDateTimeFormatter.RelativeDateTimeUnit
import android.icu.text.RuleBasedCollator
import android.icu.text.SimpleDateFormat
import android.icu.number.IntegerWidth
import android.icu.number.LocalizedNumberFormatter
import android.icu.number.Notation
import android.icu.number.NumberFormatter
import android.icu.number.NumberRangeFormatter
import android.icu.number.Precision
import android.icu.number.Scale
import android.icu.number.UnlocalizedNumberFormatter
import android.icu.util.Calendar
import android.icu.util.Currency
import android.icu.util.DateInterval
import android.icu.util.GregorianCalendar
import android.icu.util.Measure
import android.icu.util.MeasureUnit
import android.icu.util.TimeZone
import android.icu.util.ULocale
import android.os.Build
import androidx.annotation.RequiresApi
import java.math.BigDecimal
import java.math.RoundingMode
import java.text.AttributedCharacterIterator
import java.text.Normalizer
import java.util.Date

/**
 * The other half of the `Intl` global, with the formatters that are in Android. `intl.ts` has
 * checked the options, and keeps the number of each formatter.
 *
 * An option that this phone cannot do throws. Nothing is formatted in another way than was asked.
 */
internal class IntlModule : Module() {
	private val made = mutableListOf<Formatter>()

	init {
		function("make") { args ->
			val formatter = make(args.string(0), args.list(1), args.options(2))
			made.add(formatter)
			mapOf("id" to made.size - 1, "about" to formatter.about())
		}
		function("about") { args -> made[args.int(0)].about() }
		function("format") { args -> made[args.int(0)].format(args) }
		function("parts") { args -> made[args.int(0)].parts(args) }
		function("range") { args -> made[args.int(0)].range(args) }
		function("sortKey") { args -> (made[args.int(0)] as Sorter).key(args.string(1)) }
		function("supported") { args -> args.list(0).strings().filter { isKnown(ULocale.forLanguageTag(it)) } }
		function("canonical") { args ->
			args.list(0).strings().map { ULocale.forLanguageTag(it).toLanguageTag() }.distinct()
		}
		function("values") { args -> values(args.string(0)) }
		// For `normalize.ts`, which has checked the form.
		function("normalize") { args ->
			Normalizer.normalize(args.string(0), Normalizer.Form.valueOf(args.string(1)))
		}
	}

	private fun make(kind: String, tags: Args, options: Options): Formatter {
		if (kind == "Locale") return Described(tags.string(0), options)
		val locale = tags.strings().map(ULocale::forLanguageTag).find(::isKnown) ?: ULocale.getDefault()
		return when (kind) {
			"NumberFormat" ->
				if (Build.VERSION.SDK_INT >= 30) Numbers(locale.with(options, "numbers"), options)
				else OldNumbers(locale.with(options, "numbers"), options)
			"DateTimeFormat" -> Dates(locale.with(options, "calendar", "numbers", "hours"), options)
			"PluralRules" -> Plurals(locale.with(options), options)
			"RelativeTimeFormat" -> Relative(locale.with(options, "numbers"), options)
			"ListFormat" -> Lists(locale.with(options), options)
			"Collator" -> Sorter(locale.with(options, "collation", "colnumeric", "colcasefirst"), options)
			"DisplayNames" -> Names(locale.with(options), options)
			else -> throw unsupported("Intl.$kind")
		}
	}
}

private fun rangeError(message: String) = ModuleError("RangeError", message)

private fun unsupported(what: String, since: String? = null) =
	rangeError("$what does not work on ${if (since == null) "Android" else "Android before version $since"}")

private fun Args.strings() = List(size, ::string)

/** The languages that the phone has data for. */
private val languages by lazy { ULocale.getAvailableLocales().mapTo(HashSet()) { it.language } }

private fun isKnown(locale: ULocale) = locale.language in languages

/** The options that can also be in the language tag, as in `ar-u-nu-latn`, by ICU's name for them. */
private val IN_TAG = mapOf("numbers" to "numberingSystem", "calendar" to "calendar", "collation" to "collation")

/** The language and the region, with only those [keywords] of the tag that mean something here. */
private fun ULocale.with(options: Options, vararg keywords: String): ULocale {
	var locale = ULocale(baseName)
	for (keyword in keywords) {
		val option = IN_TAG[keyword]?.let(options::stringOrNull)
		val value = option?.lowercase()?.let { ULocale.toLegacyType(keyword, it) } ?: getKeywordValue(keyword)
			// The calendar the phone prefers there, so that resolvedOptions() can tell it.
			?: (if (keyword == "calendar") Calendar.getKeywordValuesForLocale(keyword, this, true).firstOrNull() else null)
			?: continue
		if (isAvailable(keyword, value)) locale = locale.setKeywordValue(keyword, value)
		else if (option != null) throw rangeError("The phone has no $keyword \"$option\"")
	}
	return locale
}

private fun isAvailable(keyword: String, value: String) = when (keyword) {
	"numbers" -> NumberingSystem.getInstanceByName(value)?.isAlgorithmic == false
	"calendar" -> value in Calendar.getKeywordValuesForLocale(keyword, ULocale.ROOT, false)
	"collation" -> value in Collator.getKeywordValues(keyword)
	else -> true
}

private fun ULocale.numberingSystem() = NumberingSystem.getInstance(this).name

private fun values(key: String): List<String> = when (key) {
	"calendar" -> Calendar.getKeywordValuesForLocale(key, ULocale.ROOT, false).map { ULocale.toUnicodeLocaleType(key, it) }
	"collation" -> Collator.getKeywordValues(key).map { ULocale.toUnicodeLocaleType(key, it) } - setOf("standard", "search")
	"currency" -> Currency.getAvailableCurrencies().map { it.currencyCode }
	"numberingSystem" -> NumberingSystem.getAvailableNames().filter { isAvailable("numbers", it) }
	"timeZone" -> TimeZone.getAvailableIDs(TimeZone.SystemTimeZoneType.CANONICAL_LOCATION, null, null).toList()
	else -> throw rangeError("supportedValuesOf does not know \"$key\"")
}.filterNotNull().distinct().sorted()

private abstract class Formatter {
	/** What `resolvedOptions()` gives. */
	abstract fun about(): Map<String, Any?>

	/** The arguments start at 1, as the first one is the number of this formatter. */
	open fun format(args: Args): Any? = null

	open fun parts(args: Args): List<String> = throw unsupported("formatToParts")

	open fun range(args: Args): String = throw unsupported("formatRange")
}

/** A number, or the text of one that the bridge cannot carry or that has more digits. */
private fun Args.number(at: Int): Number = when (val value = this[at]) {
	is Number -> value.toDouble()
	"NaN" -> Double.NaN
	"Infinity" -> Double.POSITIVE_INFINITY
	"-Infinity" -> Double.NEGATIVE_INFINITY
	"-0" -> -0.0
	else -> BigDecimal(value as String)
}

/**
 * Text as type, value, type, value. ICU marks each piece with the field it is in, and [types] has
 * JavaScript's name for it. The first that fits counts, as a separator is inside the number.
 */
private fun split(text: AttributedCharacterIterator, types: Map<String, String>): List<String> {
	val parts = mutableListOf<String>()
	while (text.index < text.endIndex) {
		val names = text.attributes.keys.map { it.toString().substringAfter('(').removeSuffix(")") }
		val type = types.entries.find { it.key in names }?.value ?: "literal"
		val end = text.runLimit
		val value = buildString { while (text.index < end) { append(text.current()); text.next() } }
		if (parts.size > 1 && parts[parts.size - 2] == type && type == "literal") parts[parts.lastIndex] += value
		else parts += listOf(type, value)
	}
	return parts
}

private val NUMBER_PARTS = mapOf(
	"grouping separator" to "group",
	"decimal separator" to "decimal",
	"exponent symbol" to "exponentSeparator",
	"exponent sign" to "exponentMinusSign",
	"exponent" to "exponentInteger",
	"integer" to "integer",
	"fraction" to "fraction",
	"currency" to "currency",
	"percent" to "percentSign",
	"compact" to "compact",
	"measure unit" to "unit",
)

private fun numberParts(text: AttributedCharacterIterator, value: Number, isUnit: Boolean = false): List<String> {
	val double = value.toDouble()
	var types = mapOf("sign" to if (double < 0 || 1 / double < 0) "minusSign" else "plusSign") + NUMBER_PARTS
	if (double.isNaN()) types = types + ("integer" to "nan")
	if (double.isInfinite()) types = types + ("integer" to "infinity")
	if (isUnit) types = types + ("percent" to "unit")
	return split(text, types)
}

/** How many digits a number gets. These are the rules of the standard. */
private class Digits(options: Options, least: Int, most: Int, isCompact: Boolean) {
	val integer = options.intOrNull("minimumIntegerDigits") ?: 1
	private val fractions = options.intOrNull("minimumFractionDigits") to options.intOrNull("maximumFractionDigits")
	private val significants = options.intOrNull("minimumSignificantDigits") to options.intOrNull("maximumSignificantDigits")
	val significant = if (significants == null to null) null else
		(significants.first ?: 1).let { it to (significants.second ?: 21) }
	val fraction = when {
		significant != null -> null
		fractions == null to null -> if (isCompact) null else least to most
		else -> {
			val (first, second) = fractions
			(first ?: minOf(least, second!!)) to (second ?: maxOf(most, first!!))
		}
	}
	val roundingMode = options.stringOrNull("roundingMode") ?: "halfExpand"
	val rounding = when (roundingMode) {
		"ceil" -> RoundingMode.CEILING
		"floor" -> RoundingMode.FLOOR
		"expand" -> RoundingMode.UP
		"trunc" -> RoundingMode.DOWN
		"halfExpand" -> RoundingMode.HALF_UP
		"halfTrunc" -> RoundingMode.HALF_DOWN
		"halfEven" -> RoundingMode.HALF_EVEN
		else -> throw unsupported("The roundingMode $roundingMode")
	}

	init {
		if ((options.intOrNull("roundingIncrement") ?: 1) != 1) throw unsupported("roundingIncrement")
		for (name in listOf("roundingPriority", "trailingZeroDisplay")) {
			val value = options.stringOrNull(name) ?: "auto"
			if (value != "auto") throw unsupported("The $name $value")
		}
	}

	fun about(): Map<String, Any?> = mapOf("minimumIntegerDigits" to integer) +
		(if (fraction == null && significant == null) fractionAbout(0 to 0) + significantAbout(1 to 2) else emptyMap()) +
		(fraction?.let(::fractionAbout) ?: emptyMap()) + (significant?.let(::significantAbout) ?: emptyMap()) +
		mapOf(
			"roundingIncrement" to 1,
			"roundingMode" to roundingMode,
			"roundingPriority" to if (fraction == null && significant == null) "morePrecision" else "auto",
			"trailingZeroDisplay" to "auto",
		)

	private fun fractionAbout(it: Pair<Int, Int>) =
		mapOf("minimumFractionDigits" to it.first, "maximumFractionDigits" to it.second)

	private fun significantAbout(it: Pair<Int, Int>) =
		mapOf("minimumSignificantDigits" to it.first, "maximumSignificantDigits" to it.second)

	@RequiresApi(30)
	fun apply(formatter: UnlocalizedNumberFormatter): UnlocalizedNumberFormatter {
		val precision = fraction?.let { Precision.minMaxFraction(it.first, it.second) }
			?: significant?.let { Precision.minMaxSignificantDigits(it.first, it.second) }
		val width = formatter.integerWidth(IntegerWidth.zeroFillTo(integer)).roundingMode(rounding)
		// A compact number has its own way to round, which is also that of the standard.
		return if (precision == null) width else width.precision(precision)
	}

	fun apply(format: DecimalFormat) {
		format.minimumIntegerDigits = integer
		format.roundingMode = rounding.ordinal
		fraction?.let {
			format.maximumFractionDigits = it.second
			format.minimumFractionDigits = it.first
		}
		significant?.let {
			format.maximumSignificantDigits = it.second
			format.minimumSignificantDigits = it.first
		}
	}
}

/** The options of a number, with what they are if nobody says. */
private class NumberOptions(val locale: ULocale, options: Options) {
	val style = options.stringOrNull("style") ?: "decimal"
	val notation = options.stringOrNull("notation") ?: "standard"
	val currency = if (style == "currency") Currency.getInstance(options.string("currency")) else null
	val currencyDisplay = options.stringOrNull("currencyDisplay") ?: "symbol"
	val isAccounting = options.stringOrNull("currencySign") == "accounting"
	val unit = if (style == "unit") options.string("unit") else null
	val unitDisplay = options.stringOrNull("unitDisplay") ?: "short"
	val isLong = options.stringOrNull("compactDisplay") == "long"
	val sign = options.stringOrNull("signDisplay") ?: "auto"
	val grouping = when (val value = options.stringOrNull("useGrouping")) {
		null -> if (notation == "compact") "min2" else "auto"
		"true" -> "always"
		else -> value
	}
	val digits = run {
		val ofCurrency = if (notation == "standard") currency?.defaultFractionDigits else null
		val most = if (currency != null || style == "percent") 0 else 3
		Digits(options, ofCurrency ?: 0, ofCurrency ?: most, notation == "compact")
	}

	fun about(): Map<String, Any?> = mapOf(
		"locale" to locale.toLanguageTag(),
		"numberingSystem" to locale.numberingSystem(),
		"style" to style,
	) + (if (currency == null) emptyMap() else mapOf(
		"currency" to currency.currencyCode,
		"currencyDisplay" to currencyDisplay,
		"currencySign" to if (isAccounting) "accounting" else "standard",
	)) + (if (unit == null) emptyMap() else mapOf("unit" to unit, "unitDisplay" to unitDisplay)) +
		digits.about() + mapOf(
			"useGrouping" to if (grouping == "false") false else grouping,
			"notation" to notation,
		) + (if (notation == "compact") mapOf("compactDisplay" to if (isLong) "long" else "short") else emptyMap()) +
		("signDisplay" to sign)
}

private val UNITS by lazy { MeasureUnit.getAvailable().associateBy { it.subtype } }

private fun unit(name: String) = UNITS[name] ?: throw rangeError("This phone has no unit \"$name\"")

/** From Android 11, with the same part of ICU that Chrome uses. */
@RequiresApi(30)
private class Numbers(locale: ULocale, options: Options) : Formatter() {
	private val options = NumberOptions(locale, options)
	private val unlocalized = make(this.options)
	private val formatter: LocalizedNumberFormatter = unlocalized.locale(locale)
	private val ranges by lazy { NumberRangeFormatter.withLocale(locale).numberFormatterBoth(unlocalized) }

	private fun make(options: NumberOptions): UnlocalizedNumberFormatter {
		var made = options.digits.apply(NumberFormatter.with())
			.notation(
				when (options.notation) {
					"compact" -> if (options.isLong) Notation.compactLong() else Notation.compactShort()
					"scientific" -> Notation.scientific()
					"engineering" -> Notation.engineering()
					else -> Notation.simple()
				},
			)
			.grouping(
				when (options.grouping) {
					"false" -> NumberFormatter.GroupingStrategy.OFF
					"min2" -> NumberFormatter.GroupingStrategy.MIN2
					"always" -> NumberFormatter.GroupingStrategy.ON_ALIGNED
					else -> NumberFormatter.GroupingStrategy.AUTO
				},
			)
			.sign(sign(options.sign, options.isAccounting))
		if (options.style == "percent") made = made.unit(MeasureUnit.PERCENT).scale(Scale.powerOfTen(2))
		if (options.currency != null) {
			made = made.unit(options.currency).unitWidth(
				when (options.currencyDisplay) {
					"code" -> NumberFormatter.UnitWidth.ISO_CODE
					"name" -> NumberFormatter.UnitWidth.FULL_NAME
					"narrowSymbol" -> NumberFormatter.UnitWidth.NARROW
					else -> NumberFormatter.UnitWidth.SHORT
				},
			)
		}
		if (options.unit != null) {
			val whole = UNITS[options.unit]
			made = if (whole != null) made.unit(whole)
			else made.unit(unit(options.unit.substringBefore("-per-"))).perUnit(unit(options.unit.substringAfter("-per-")))
			made = made.unitWidth(
				when (options.unitDisplay) {
					"long" -> NumberFormatter.UnitWidth.FULL_NAME
					"narrow" -> NumberFormatter.UnitWidth.NARROW
					else -> NumberFormatter.UnitWidth.SHORT
				},
			)
		}
		return made
	}

	private fun sign(display: String, isAccounting: Boolean) = when (display) {
		"never" -> NumberFormatter.SignDisplay.NEVER
		"always" ->
			if (isAccounting) NumberFormatter.SignDisplay.ACCOUNTING_ALWAYS else NumberFormatter.SignDisplay.ALWAYS
		"exceptZero" ->
			if (isAccounting) NumberFormatter.SignDisplay.ACCOUNTING_EXCEPT_ZERO
			else NumberFormatter.SignDisplay.EXCEPT_ZERO
		"negative" ->
			if (Build.VERSION.SDK_INT < 34) throw unsupported("The signDisplay negative", "14")
			else if (isAccounting) NumberFormatter.SignDisplay.ACCOUNTING_NEGATIVE
			else NumberFormatter.SignDisplay.NEGATIVE
		else -> if (isAccounting) NumberFormatter.SignDisplay.ACCOUNTING else NumberFormatter.SignDisplay.AUTO
	}

	override fun about() = options.about()

	override fun format(args: Args) = formatter.format(args.number(1)).toString()

	override fun parts(args: Args): List<String> {
		val value = args.number(1)
		return numberParts(formatter.format(value).toCharacterIterator(), value, options.unit != null)
	}

	override fun range(args: Args): String {
		val (from, to) = args.number(1) to args.number(2)
		if (from.toDouble().isNaN() || to.toDouble().isNaN()) throw rangeError("A range has two numbers")
		return ranges.formatRange(from, to).toString()
	}
}

/** Android 7 to 10. It can do less, and throws for the rest. */
private class OldNumbers(locale: ULocale, options: Options) : Formatter() {
	private val options = NumberOptions(locale, options)
	private val format: DecimalFormat
	private val measures: MeasureFormat?

	init {
		val (isCompact, notation) = this.options.run { (notation == "compact") to notation }
		if (notation != "standard" && (!isCompact || this.options.style != "decimal")) {
			throw unsupported("The notation $notation of ${this.options.style}", "11")
		}
		if (this.options.sign !in listOf("auto", "never", "always")) {
			throw unsupported("The signDisplay ${this.options.sign}", "11")
		}
		format = (if (isCompact) {
			CompactDecimalFormat.getInstance(
				locale,
				if (this.options.isLong) CompactDecimalFormat.CompactStyle.LONG else CompactDecimalFormat.CompactStyle.SHORT,
			)
		} else {
			NumberFormat.getInstance(
				locale,
				when {
					this.options.style == "percent" -> NumberFormat.PERCENTSTYLE
					this.options.currency == null -> NumberFormat.NUMBERSTYLE
					this.options.currencyDisplay == "name" -> NumberFormat.PLURALCURRENCYSTYLE
					this.options.currencyDisplay == "code" -> NumberFormat.ISOCURRENCYSTYLE
					this.options.isAccounting -> NumberFormat.ACCOUNTINGCURRENCYSTYLE
					else -> NumberFormat.CURRENCYSTYLE
				},
			)
		}) as DecimalFormat
		this.options.currency?.let { format.currency = it }
		this.options.digits.apply(format)
		if (this.options.grouping != "auto" && !isCompact) format.isGroupingUsed = this.options.grouping != "false"
		val symbols = format.decimalFormatSymbols
		when (this.options.sign) {
			"never" -> {
				format.negativePrefix = format.positivePrefix
				format.negativeSuffix = format.positiveSuffix
			}
			"always" -> {
				format.positivePrefix = format.negativePrefix.replace(symbols.minusSign, symbols.plusSign)
				format.positiveSuffix = format.negativeSuffix.replace(symbols.minusSign, symbols.plusSign)
			}
		}
		measures = this.options.unit?.let {
			val width = when (this.options.unitDisplay) {
				"long" -> MeasureFormat.FormatWidth.WIDE
				"narrow" -> MeasureFormat.FormatWidth.NARROW
				else -> MeasureFormat.FormatWidth.SHORT
			}
			if (it !in UNITS) it.split("-per-").forEach(::unit)
			MeasureFormat.getInstance(locale, width, format)
		}
	}

	override fun about() = options.about()

	override fun format(args: Args): String {
		val value = args.number(1)
		if (measures == null) return format.format(value)
		val name = options.unit!!
		UNITS[name]?.let { return measures.formatMeasures(Measure(value, it)) }
		val measure = Measure(value, unit(name.substringBefore("-per-")))
		return measures.formatMeasurePerUnit(
			measure, unit(name.substringAfter("-per-")), StringBuilder(), java.text.FieldPosition(0),
		).toString()
	}

	override fun parts(args: Args): List<String> {
		if (measures != null || options.notation != "standard") {
			throw unsupported("formatToParts of a unit or a compact number", "11")
		}
		val value = args.number(1)
		return numberParts(format.formatToCharacterIterator(value), value)
	}

	override fun range(args: Args) = throw unsupported("formatRange of numbers", "11")
}

private val COUNTS = listOf("zero", "one", "two", "few", "many", "other")

private class Plurals(private val locale: ULocale, options: Options) : Formatter() {
	private val type = options.stringOrNull("type") ?: "cardinal"
	private val digits = Digits(options, 0, 3, false)
	private val rules = PluralRules.forLocale(
		locale, if (type == "ordinal") PluralRules.PluralType.ORDINAL else PluralRules.PluralType.CARDINAL,
	)
	private val numbers: LocalizedNumberFormatter? =
		if (Build.VERSION.SDK_INT >= 31) digits.apply(NumberFormatter.with()).locale(locale) else null

	init {
		// "1.0 hours" is another plural than "1 hour", and older phones do not see the zero.
		if (numbers == null && ((digits.fraction?.first ?: 0) > 0 || (digits.significant?.first ?: 1) > 1)) {
			throw unsupported("PluralRules with a least number of digits", "12")
		}
	}

	override fun about() = mapOf("locale" to locale.toLanguageTag(), "type" to type) + digits.about() +
		("pluralCategories" to COUNTS.filter { it in rules.keywords })

	override fun format(args: Args): String {
		val value = args.number(1)
		if (value.toDouble().run { isNaN() || isInfinite() }) return "other"
		if (Build.VERSION.SDK_INT >= 31) return rules.select(numbers!!.format(value))
		var decimal = BigDecimal(value.toString())
		digits.fraction?.let { if (decimal.scale() > it.second) decimal = decimal.setScale(it.second, digits.rounding) }
		digits.significant?.let { decimal = decimal.round(java.math.MathContext(it.second, digits.rounding)) }
		return rules.select(decimal.toDouble())
	}
}

private val CYCLES = mapOf("h11" to 'K', "h12" to 'h', "h23" to 'H', "h24" to 'k')

private val DATE_PARTS = mapOf(
	"era" to "era",
	"year" to "year",
	"month" to "month",
	"day of month" to "day",
	"day of week" to "weekday",
	"am pm" to "dayPeriod",
	"am/pm/midnight/noon" to "dayPeriod",
	"flexible day period" to "dayPeriod",
	"hour of day" to "hour",
	"hour of day 1" to "hour",
	"hour" to "hour",
	"hour 1" to "hour",
	"minute" to "minute",
	"second" to "second",
	"millisecond" to "fractionalSecond",
	"time zone" to "timeZoneName",
	"related year" to "relatedYear",
	"cyclic year" to "yearName",
)

/** The letters of ICU's patterns, and the option that each is. */
private val LETTERS = mapOf(
	'E' to "weekday", 'c' to "weekday", 'G' to "era", 'y' to "year", 'M' to "month", 'L' to "month", 'd' to "day",
	'B' to "dayPeriod", 'h' to "hour", 'H' to "hour", 'K' to "hour", 'k' to "hour", 'm' to "minute", 's' to "second",
)

/** Visits each letter of a pattern. What is between quotes is text. */
private fun String.mapLetters(map: (Char) -> Char): String {
	var isText = false
	return buildString {
		for (letter in this@mapLetters) {
			if (letter == '\'') isText = !isText
			append(if (isText) letter else map(letter))
		}
	}
}

/** ICU has a narrow space before "PM". Browsers write a plain one, as programs looked for it. */
private fun String.withPlainSpaces() = replace(' ', ' ')

private class Dates(private val locale: ULocale, private val options: Options) : Formatter() {
	private val ownZone = options.stringOrNull("timeZone")?.let(::zone)
	private val generator = DateTimePatternGenerator.getInstance(locale)
	private val dateStyle = options.stringOrNull("dateStyle")
	private val timeStyle = options.stringOrNull("timeStyle")

	private val usual = generator.getBestPattern("j").first { it in "hHkK" }
	private val hour: Char = when (options.booleanOrNull("hour12")) {
		true -> if (usual == 'K' || (usual != 'h' && locale.country == "JP")) 'K' else 'h'
		false -> 'H'
		null -> CYCLES[options.stringOrNull("hourCycle") ?: locale.getKeywordValue("hours")] ?: usual
	}
	private val pattern = if (dateStyle != null || timeStyle != null) ofStyles() else best(skeleton())
	private val format = SimpleDateFormat(pattern, locale).apply {
		timeZone = ownZone ?: TimeZone.getDefault()
		// JavaScript's calendar has no jump in 1582.
		(calendar as? GregorianCalendar)?.let {
			calendar = (it.clone() as GregorianCalendar).apply { gregorianChange = Date(Long.MIN_VALUE) }
		}
	}
	private val ranges by lazy { DateIntervalFormat.getInstance(generator.getSkeleton(pattern), locale) }

	private fun zone(name: String): TimeZone {
		Regex("([+-]\\d\\d)(?::?(\\d\\d))?").matchEntire(name)?.let {
			return TimeZone.getTimeZone("GMT${it.groupValues[1]}:${it.groupValues[2].ifEmpty { "00" }}")
		}
		val id = TimeZone.getAvailableIDs().find { it.equals(name, ignoreCase = true) }
			?: throw rangeError("The phone has no time zone \"$name\"")
		return TimeZone.getTimeZone(id)
	}

	private fun skeleton() = buildString {
		fun add(name: String, letter: Char, vararg lengths: Pair<String, Int>) {
			val value = options.stringOrNull(name) ?: return
			val length = lengths.toMap()[value] ?: if (value == "2-digit") 2 else 1
			repeat(length) { append(letter) }
		}
		val words = arrayOf("short" to 3, "long" to 4, "narrow" to 5)
		add("era", 'G', *words)
		add("year", 'y')
		add("month", 'M', *words)
		add("weekday", 'E', *words)
		add("day", 'd')
		add("dayPeriod", 'B', *words)
		add("hour", if (hour in "hK") 'h' else 'H')
		add("minute", 'm')
		add("second", 's')
		repeat(options.intOrNull("fractionalSecondDigits") ?: 0) { append('S') }
		when (options.stringOrNull("timeZoneName")) {
			"short" -> append("z")
			"long" -> append("zzzz")
			"shortOffset" -> append("O")
			"longOffset" -> append("OOOO")
			"shortGeneric" -> append("v")
			"longGeneric" -> append("vvvv")
		}
	}

	private fun best(skeleton: String) =
		generator.getBestPattern(skeleton, DateTimePatternGenerator.MATCH_HOUR_FIELD_LENGTH)
			.mapLetters { if (it in "hHkK") hour else it }

	private fun ofStyles(): String {
		val styles = listOf("full", "long", "medium", "short")
		val (date, time) = styles.indexOf(dateStyle) to styles.indexOf(timeStyle)
		val format = when {
			timeStyle == null -> DateFormat.getDateInstance(date, locale)
			dateStyle == null -> DateFormat.getTimeInstance(time, locale)
			else -> DateFormat.getDateTimeInstance(date, time, locale)
		} as SimpleDateFormat
		val pattern = format.toPattern()
		if (timeStyle == null || hour == usual) return pattern
		return best(generator.getSkeleton(pattern).mapLetters { if (it in "hHkK") (if (hour in "hK") 'h' else 'H') else it })
	}

	/** Without a time zone of its own it follows the phone, which may be on a journey. */
	private fun date(args: Args, at: Int): Date {
		if (ownZone == null) TimeZone.getDefault().let { if (it.id != format.timeZone.id) format.timeZone = it }
		return Date(args.long(at))
	}

	override fun about(): Map<String, Any?> {
		val about = mutableMapOf<String, Any?>(
			"locale" to locale.toLanguageTag(),
			"calendar" to ULocale.toUnicodeLocaleType("calendar", format.calendar.type),
			"numberingSystem" to locale.numberingSystem(),
			"timeZone" to (ownZone ?: TimeZone.getDefault()).id.removePrefix("GMT").ifEmpty { "UTC" },
		)
		if (pattern.mapLetters { if (it in "hHkK") '\u0000' else it }.contains('\u0000')) {
			about["hourCycle"] = CYCLES.entries.first { it.value == hour }.key
			about["hour12"] = hour in "hK"
		}
		if (dateStyle != null) about["dateStyle"] = dateStyle
		if (timeStyle != null) about["timeStyle"] = timeStyle
		if (dateStyle != null || timeStyle != null) return about
		for ((letters) in Regex("'[^']*'|([a-zA-Z])\\1*").findAll(pattern).map { it.groupValues }) {
			val name = LETTERS[letters[0]] ?: continue
			about[name] = when {
				letters.length == 2 -> "2-digit"
				letters.length == 4 -> "long"
				letters.length == 5 -> "narrow"
				letters.length == 3 || name in listOf("weekday", "era", "dayPeriod") -> "short"
				else -> "numeric"
			}
		}
		options.intOrNull("fractionalSecondDigits")?.let { about["fractionalSecondDigits"] = it }
		options.stringOrNull("timeZoneName")?.let { about["timeZoneName"] = it }
		return about
	}

	override fun format(args: Args) = format.format(date(args, 1)).withPlainSpaces()

	override fun parts(args: Args) =
		split(format.formatToCharacterIterator(date(args, 1)), DATE_PARTS).map { it.withPlainSpaces() }

	override fun range(args: Args): String {
		val (from, to) = date(args, 1) to date(args, 2)
		ranges.timeZone = format.timeZone
		return ranges.format(DateInterval(from.time, to.time), StringBuffer(), java.text.FieldPosition(0))
			.toString().withPlainSpaces()
	}
}

private class Relative(private val locale: ULocale, options: Options) : Formatter() {
	private val style = options.stringOrNull("style") ?: "long"
	private val numeric = options.stringOrNull("numeric") ?: "always"
	private val numbers = NumberFormat.getInstance(locale)
	private val formatter: RelativeDateTimeFormatter

	init {
		if (Build.VERSION.SDK_INT < 28) throw unsupported("Intl.RelativeTimeFormat", "9")
		formatter = RelativeDateTimeFormatter.getInstance(
			locale, numbers, RelativeDateTimeFormatter.Style.valueOf(style.uppercase()), DisplayContext.CAPITALIZATION_NONE,
		)
	}

	override fun about() = mapOf(
		"locale" to locale.toLanguageTag(),
		"style" to style,
		"numeric" to numeric,
		"numberingSystem" to locale.numberingSystem(),
	)

	@RequiresApi(28)
	override fun format(args: Args): String {
		val unit = RelativeDateTimeUnit.valueOf(args.string(2).uppercase())
		val value = args.number(1).toDouble()
		return if (numeric == "auto") formatter.format(value, unit) else formatter.formatNumeric(value, unit)
	}

	override fun parts(args: Args): List<String> {
		@Suppress("NewApi") val whole = format(args)
		val value = Math.abs(args.number(1).toDouble())
		val number = numbers.format(value)
		val at = whole.indexOf(number)
		if (at < 0) return listOf("literal", whole)
		val (before, after) = whole.substring(0, at) to whole.substring(at + number.length)
		return listOf("literal", before).takeIf { before.isNotEmpty() }.orEmpty() +
			numberParts(numbers.formatToCharacterIterator(value), value) +
			listOf("literal", after).takeIf { after.isNotEmpty() }.orEmpty()
	}
}

private class Lists(private val locale: ULocale, options: Options) : Formatter() {
	private val type = options.stringOrNull("type") ?: "conjunction"
	private val style = options.stringOrNull("style") ?: "long"
	private val formatter: ListFormatter = when {
		Build.VERSION.SDK_INT >= 33 -> ListFormatter.getInstance(
			locale,
			when (type) {
				"conjunction" -> ListFormatter.Type.AND
				"disjunction" -> ListFormatter.Type.OR
				else -> ListFormatter.Type.UNITS
			},
			when (style) {
				"long" -> ListFormatter.Width.WIDE
				"short" -> ListFormatter.Width.SHORT
				else -> ListFormatter.Width.NARROW
			},
		)
		Build.VERSION.SDK_INT < 26 -> throw unsupported("Intl.ListFormat", "8")
		type != "conjunction" || style != "long" -> throw unsupported("A $style $type in Intl.ListFormat", "13")
		else -> ListFormatter.getInstance(locale)
	}

	override fun about() = mapOf("locale" to locale.toLanguageTag(), "type" to type, "style" to style)

	override fun format(args: Args): String =
		if (Build.VERSION.SDK_INT >= 26) formatter.format(args.list(1).strings()) else ""
}

/**
 * Sorts by keys: each text has one, and these compare as plain texts. So a list of 1,000 asks the
 * phone 1,000 times, and not once for each two that are compared.
 */
private class Sorter(private val locale: ULocale, options: Options) : Formatter() {
	private val usage = options.stringOrNull("usage") ?: "sort"
	private val sensitivity = options.stringOrNull("sensitivity") ?: "variant"
	private val isNumeric = options.booleanOrNull("numeric") ?: (locale.getKeywordValue("colnumeric") == "yes")
	private val caseFirst = options.stringOrNull("caseFirst")
		?: locale.getKeywordValue("colcasefirst")?.replace("no", "false") ?: "false"
	private val collator = Collator.getInstance(
		ULocale(locale.baseName).run {
			val collation = if (usage == "search") "search" else locale.getKeywordValue("collation")
			if (collation == null) this else setKeywordValue("collation", collation)
		},
	) as RuleBasedCollator
	private val ignoresPunctuation: Boolean

	init {
		collator.strength = when (sensitivity) {
			"base", "case" -> Collator.PRIMARY
			"accent" -> Collator.SECONDARY
			else -> Collator.TERTIARY
		}
		collator.isCaseLevel = sensitivity == "case"
		collator.numericCollation = isNumeric
		if (caseFirst == "upper") collator.isUpperCaseFirst = true
		if (caseFirst == "lower") collator.isLowerCaseFirst = true
		options.booleanOrNull("ignorePunctuation")?.let { collator.isAlternateHandlingShifted = it }
		ignoresPunctuation = collator.isAlternateHandlingShifted
		// So that a letter and its accent are the same as the letter that has it.
		collator.decomposition = Collator.CANONICAL_DECOMPOSITION
	}

	override fun about() = mapOf(
		"sortKeys" to true,
		"locale" to locale.toLanguageTag(),
		"usage" to usage,
		"sensitivity" to sensitivity,
		"ignorePunctuation" to ignoresPunctuation,
		"collation" to (locale.getKeywordValue("collation") ?: "default"),
		"numeric" to isNumeric,
		"caseFirst" to caseFirst,
	)

	/** The last byte is zero, and no other one is. */
	fun key(text: String) = collator.getCollationKey(text).toByteArray().run { String(this, 0, size - 1, Charsets.ISO_8859_1) }
}

private class Names(private val locale: ULocale, options: Options) : Formatter() {
	private val type = options.string("type")
	private val style = options.stringOrNull("style") ?: "long"
	private val fallback = options.stringOrNull("fallback") ?: "code"
	private val dialects = options.stringOrNull("languageDisplay") ?: "dialect"
	private val names = LocaleDisplayNames.getInstance(
		locale,
		if (dialects == "dialect") DisplayContext.DIALECT_NAMES else DisplayContext.STANDARD_NAMES,
		if (style == "long") DisplayContext.LENGTH_FULL else DisplayContext.LENGTH_SHORT,
	)

	init {
		if (type == "calendar" || type == "dateTimeField") throw unsupported("The type $type of Intl.DisplayNames")
	}

	override fun about() = mapOf(
		"locale" to locale.toLanguageTag(),
		"style" to style,
		"type" to type,
		"fallback" to fallback,
	) + if (type == "language") mapOf("languageDisplay" to dialects) else emptyMap()

	override fun format(args: Args): String? {
		val code = args.string(1)
		fun check(pattern: String) {
			if (!Regex(pattern).matches(code)) throw rangeError("\"$code\" is not the code of a $type")
		}
		val (wanted, name) = when (type) {
			"region" -> {
				check("[a-zA-Z]{2}|\\d{3}")
				code.uppercase().let { it to names.regionDisplayName(it) }
			}
			"script" -> {
				check("[a-zA-Z]{4}")
				code.lowercase().replaceFirstChar(Char::uppercase).let { it to names.scriptDisplayName(it) }
			}
			"currency" -> {
				check("[a-zA-Z]{3}")
				val kind = when {
					style == "long" -> Currency.LONG_NAME
					style == "narrow" && Build.VERSION.SDK_INT >= 30 -> Currency.NARROW_SYMBOL_NAME
					else -> Currency.SYMBOL_NAME
				}
				code.uppercase().let { it to Currency.getInstance(it).getName(locale, kind, BooleanArray(1)) }
			}
			else -> {
				check("[a-zA-Z]{2,8}(-[a-zA-Z0-9]{2,8})*")
				ULocale.forLanguageTag(code).let { it.toLanguageTag() to names.localeDisplayName(it) }
			}
		}
		if (name != null && !name.equals(wanted, ignoreCase = true)) return name
		return if (fallback == "code") wanted else null
	}
}

/** What `Intl.Locale` knows of a language tag. */
private class Described(tag: String, private val options: Options) : Formatter() {
	private val locale: ULocale = ULocale.Builder().apply {
		setLanguageTag(tag)
		options.stringOrNull("language")?.let(::setLanguage)
		options.stringOrNull("script")?.let(::setScript)
		options.stringOrNull("region")?.let(::setRegion)
		for ((key, name) in KEYS) options[name]?.let { setUnicodeLocaleKeyword(key, it.toString()) }
	}.build()

	override fun about(): Map<String, Any?> {
		val base = ULocale(locale.baseName)
		val likely = ULocale.addLikelySubtags(base)
		val week = Calendar.getInstance(locale).weekData
		// Here a week starts with Monday, and ICU's with Sunday.
		val day = { icu: Int -> (icu + 5) % 7 + 1 }
		val weekend = generateSequence(week.weekendOnset) { if (it == week.weekendCease) null else it % 7 + 1 }
		return mapOf(
			"tag" to locale.toLanguageTag(),
			"maximal" to locale.withBase(likely),
			"minimal" to locale.withBase(ULocale.minimizeSubtags(base)),
			"direction" to if (locale.isRightToLeft) "rtl" else "ltr",
			"weekInfo" to mapOf("firstDay" to day(week.firstDayOfWeek), "weekend" to weekend.map(day).sorted().toList()),
			"own" to mapOf(
				"baseName" to base.toLanguageTag(),
				"language" to locale.language.ifEmpty { "und" },
				"script" to locale.script.ifEmpty { null },
				"region" to locale.country.ifEmpty { null },
			).plus(KEYS.map { (key, name) ->
				val value = locale.getUnicodeLocaleType(key)
				name to if (name == "numeric") value == "" || value == "true" || value == "yes" else value
			}).filterValues { it != null },
		)
	}

	private fun ULocale.withBase(base: ULocale) =
		ULocale.Builder().setLocale(this).setLanguage(base.language).setScript(base.script).setRegion(base.country)
			.build().toLanguageTag()

	private companion object {
		val KEYS = mapOf(
			"ca" to "calendar", "co" to "collation", "hc" to "hourCycle", "kf" to "caseFirst", "kn" to "numeric",
			"nu" to "numberingSystem",
		)
	}
}
