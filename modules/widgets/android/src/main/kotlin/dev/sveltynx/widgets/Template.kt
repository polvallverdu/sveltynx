package dev.sveltynx.widgets

import java.text.SimpleDateFormat
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener

/**
 * Fills a template in with its data, as `resolve` in the package's `template.ts` does. A template is
 * JSON in which `{"$": "path"}` stands for a value and `path` for one inside a text.
 */
internal object Template {
	private const val OPEN = ''
	private val markers = Regex("([^]*)")

	/** JSON as Kotlin values: maps, lists, strings, numbers, booleans and null. */
	fun parse(text: String?): Any? = if (text.isNullOrEmpty()) null else plain(JSONTokener(text).nextValue())

	private fun plain(value: Any?): Any? = when (value) {
		null, JSONObject.NULL -> null
		is JSONObject -> value.keys().asSequence().associateWith { plain(value.opt(it)) }
		is JSONArray -> List(value.length()) { plain(value.opt(it)) }
		else -> value
	}

	fun json(value: Any?): Any? = when (value) {
		null -> JSONObject.NULL
		is Map<*, *> -> JSONObject().also { o -> value.forEach { (k, v) -> o.put(k.toString(), json(v)) } }
		is List<*> -> JSONArray().also { a -> value.forEach { a.put(json(it)) } }
		else -> value
	}

	fun resolve(template: Any?, props: Any?, scope: Map<String, Any?> = emptyMap()): Any? = when (template) {
		is String -> if (template.indexOf(OPEN) < 0) template else markers.replace(template) {
			format(lookup(it.groupValues[1], props, scope))
		}
		is List<*> -> template.flatMap { item ->
			val done = resolve(item, props, scope)
			val spreads = item is Map<*, *> && (item["t"] == "each" || item["t"] == "when")
			if (spreads && done is List<*>) done else if (done == null) emptyList() else listOf(done)
		}
		is Map<*, *> -> {
			val path = template["$"]
			when {
				template.size == 1 && path is String -> lookup(path, props, scope)
				template["t"] == "when" -> {
					val chosen = if (truthy(resolve(template["if"], props, scope))) template["yes"] else template["no"]
					resolve(chosen, props, scope)
				}
				template["t"] == "each" -> {
					val list = resolve(template["of"], props, scope)
					val name = "$" + (number(template["as"])?.toInt() ?: 0)
					if (list !is List<*>) emptyList<Any?>() else list.map { resolve(template["do"], props, scope + (name to it)) }
				}
				else -> template.entries.associate { (key, value) -> key.toString() to resolve(value, props, scope) }
			}
		}
		else -> template
	}

	private fun lookup(path: String, props: Any?, scope: Map<String, Any?>): Any? {
		val keys = path.split('.')
		var value: Any? = if (keys[0].startsWith("$")) scope[keys[0]] else (props as? Map<*, *>)?.get(keys[0])
		for (key in keys.drop(1)) {
			value = when (value) {
				is Map<*, *> -> value[key]
				is List<*> -> if (key == "length") value.size else key.toIntOrNull()?.let(value::getOrNull)
				else -> return null
			}
		}
		return value
	}

	fun truthy(value: Any?): Boolean = when (value) {
		null -> false
		is Boolean -> value
		is Number -> value.toDouble().let { it != 0.0 && !it.isNaN() }
		is String -> value.isNotEmpty()
		is List<*> -> value.isNotEmpty()
		else -> true
	}

	/** As JavaScript writes it: whole numbers without a point, others with at most two places. */
	fun format(value: Any?): String = when (value) {
		null -> ""
		is Number -> {
			val rounded = Math.round(value.toDouble() * 100) / 100.0
			if (rounded == Math.floor(rounded) && Math.abs(rounded) < 1e15) rounded.toLong().toString() else rounded.toString()
		}
		is Map<*, *>, is List<*> -> json(value).toString()
		else -> value.toString()
	}

	fun number(value: Any?): Double? = when (value) {
		is Number -> value.toDouble()
		is String -> value.toDoubleOrNull()
		else -> null
	}

	/** Milliseconds since 1970, from a number or an ISO text such as JSON makes of a `Date`. */
	fun date(value: Any?): Long? = when (value) {
		is Number -> value.toLong()
		is String -> value.toLongOrNull() ?: listOf("yyyy-MM-dd'T'HH:mm:ss.SSSX", "yyyy-MM-dd'T'HH:mm:ssX").firstNotNullOfOrNull {
			runCatching { SimpleDateFormat(it, Locale.ROOT).parse(value)?.time }.getOrNull()
		}
		else -> null
	}
}
