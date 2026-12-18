package dev.sveltynx.alternateappicons

import android.content.ComponentName
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import kotlinx.coroutines.Dispatchers

/** The aliases of the app's activity that `sveltynx android` makes, one for each icon. */
private const val ALIAS = "dev.sveltynx.AppIcon."

/**
 * expo-alternate-app-icons. Each icon is an alias of the activity in the launcher, and only one of
 * them is on.
 */
class AlternateAppIconsModule : Module() {
	init {
		function("supportsAlternateIcons") { true }
		function("getAppIconName") {
			aliases().firstOrNull(::isOn)?.name?.removePrefix(ALIAS)?.takeIf { it != "Default" }
		}
		asyncFunction("setAlternateAppIcon", Dispatchers.Main) { args ->
			val name = args.stringOrNull(0)
			val aliases = aliases()
			val target = "$ALIAS${name ?: "Default"}"
			if (aliases.none { it.name == target }) {
				val known = aliases.map { it.name.removePrefix(ALIAS) }.filter { it != "Default" }
				throw ModuleError(
					"ERR_UNKNOWN_ICON",
					if (known.isEmpty()) "The app has no alternate icons. Add them to alternateAppIcons in sveltynx.config.js"
					else "The app has no icon \"$name\". It has ${known.joinToString(", ")}",
				)
			}
			// The new one first, so that the launcher always has one.
			setOn(target, true)
			for (alias in aliases) if (alias.name != target) setOn(alias.name, false)
			name
		}
	}

	private fun aliases(): List<ActivityInfo> {
		val flags = PackageManager.GET_ACTIVITIES or PackageManager.GET_DISABLED_COMPONENTS
		@Suppress("DEPRECATION")
		val activities = context.packageManager.getPackageInfo(context.packageName, flags).activities.orEmpty()
		return activities.filter { it.name.startsWith(ALIAS) }
	}

	private fun isOn(alias: ActivityInfo): Boolean =
		when (context.packageManager.getComponentEnabledSetting(ComponentName(context.packageName, alias.name))) {
			PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
			PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> alias.enabled
			else -> false
		}

	private fun setOn(name: String, on: Boolean) = context.packageManager.setComponentEnabledSetting(
		ComponentName(context.packageName, name),
		if (on) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
		PackageManager.DONT_KILL_APP,
	)
}
