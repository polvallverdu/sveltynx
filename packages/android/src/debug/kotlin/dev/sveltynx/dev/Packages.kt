package dev.sveltynx.dev

import org.json.JSONObject

/** How the packages with native code of the installed app differ from the project's now. */
internal data class Mismatch(
	/** In the project, not in the app. */
	val missing: List<String>,
	/** In both, as `name: app → project`. */
	val changed: List<String>,
)

/** `@sveltynx/camera@0.2.0,…`, as `sveltynx android` wrote it into the app. */
internal fun parsePackages(list: String): Map<String, String> =
	list.split(",").filter(String::isNotBlank).associate {
		// A scoped name starts with an @ of its own.
		val at = it.lastIndexOf('@')
		if (at <= 0) it to "" else it.substring(0, at) to it.substring(at + 1)
	}

internal fun compare(app: Map<String, String>, project: Map<String, String>): Mismatch = Mismatch(
	missing = project.keys.filter { it !in app }.sorted(),
	changed = project.filter { (name, version) -> name in app && app[name] != version }
		.map { (name, version) -> "$name: ${app[name]} → $version" }.sorted(),
)

internal fun JSONObject.toStringMap(): Map<String, String> = keys().asSequence().associateWith { optString(it) }

/**
 * What a person typed or scanned, as the bundle server's address: `192.168.1.20:8090`, a whole URL,
 * or a `sveltynx-dev://` link. Null for what is none of those.
 */
internal fun parseAddress(text: String, usualPort: Int): String? {
	var value = text.trim()
	if (value.startsWith("sveltynx-dev://")) {
		value = Regex("[?&]url=([^&]+)").find(value)?.groupValues?.get(1)
			?.let { java.net.URLDecoder.decode(it, "UTF-8") } ?: return null
	}
	if (value.isEmpty() || value.any(Char::isWhitespace)) return null
	if (!value.contains("://")) value = "http://$value"
	val match = Regex("^(https?)://([^/:?#]+)(:\\d+)?(/.*)?$").find(value) ?: return null
	val (scheme, host, port) = match.destructured
	return "$scheme://$host${port.ifEmpty { if (scheme == "http") ":$usualPort" else "" }}"
}
