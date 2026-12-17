package dev.sveltynx

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager

private const val PREFIX = "dev.sveltynx.links."

/**
 * Looks at each link that opens the app, before the app shows the screen it names. A login uses it, as the
 * browser comes back to an address that is no screen. The package's manifest has the class, under
 * `dev.sveltynx.links.` and any name. It may run before the page and its modules are there.
 */
interface LinkHandler {
	/** Whether the link was for this one. Then nobody else gets it. */
	fun handle(context: Context, intent: Intent): Boolean
}

internal fun Context.handleLink(intent: Intent): Boolean {
	if (intent.data == null) return false
	val data = packageManager.getApplicationInfo(packageName, PackageManager.GET_META_DATA).metaData ?: return false
	return data.keySet().filter { it.startsWith(PREFIX) }.any {
		val handler = Class.forName(data.getString(it).orEmpty()).getDeclaredConstructor().newInstance()
		(handler as LinkHandler).handle(this, intent)
	}
}
