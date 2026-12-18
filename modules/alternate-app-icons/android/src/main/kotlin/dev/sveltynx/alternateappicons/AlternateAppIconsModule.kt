package dev.sveltynx.alternateappicons

import android.content.ComponentName
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.os.Build
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import kotlinx.coroutines.Dispatchers

/** The aliases of the app's activity that `sveltynx android` makes, one for each icon. */
private const val ALIAS = "dev.sveltynx.AppIcon."

/** The extra of a `@sveltynx/quick-actions` shortcut that names its picture. */
private const val ICON = "dev.sveltynx.icon"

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
			// Android drops the shortcuts of an activity that goes off, so they are made again below.
			val shortcuts = dynamicShortcuts()
			// The new one first, so that the launcher always has one.
			setOn(target, true)
			for (alias in aliases) if (alias.name != target) setOn(alias.name, false)
			republish(shortcuts, target)
			name
		}
	}

	private val shortcutManager: ShortcutManager?
		get() = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N_MR1) context.getSystemService(ShortcutManager::class.java) else null

	private fun dynamicShortcuts(): List<ShortcutInfo> =
		if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N_MR1) shortcutManager?.dynamicShortcuts.orEmpty() else emptyList()

	/** The same shortcuts, for the activity of the new icon. Their pictures are by name in their extras. */
	private fun republish(shortcuts: List<ShortcutInfo>, alias: String) {
		if (shortcuts.isEmpty() || Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return
		val activity = ComponentName(context.packageName, alias)
		val again = shortcuts.map { old ->
			val builder = ShortcutInfo.Builder(context, old.id).setActivity(activity)
			old.shortLabel?.let(builder::setShortLabel)
			old.longLabel?.let(builder::setLongLabel)
			old.disabledMessage?.let(builder::setDisabledMessage)
			old.intents?.takeIf { it.isNotEmpty() }?.let(builder::setIntents)
			old.extras?.let(builder::setExtras)
			if (old.rank >= 0) builder.setRank(old.rank)
			iconOf(old.extras?.getString(ICON))?.let(builder::setIcon)
			builder.build()
		}
		try {
			shortcutManager?.setDynamicShortcuts(again)
		} catch (_: Exception) {
			// The icon has changed all the same; the app can set its shortcuts again.
		}
	}

	/** A picture of the app's resources by its name, as `@sveltynx/quick-actions` names them. */
	private fun iconOf(name: String?): Icon? {
		val resource = name?.removePrefix("asset:")?.takeIf { it.isNotEmpty() } ?: return null
		val resources = context.resources
		val id = listOf("mipmap", "drawable").firstNotNullOfOrNull { type ->
			@Suppress("DiscouragedApi")
			resources.getIdentifier(resource, type, context.packageName).takeIf { it != 0 }
		} ?: return null
		return Icon.createWithResource(context, id)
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
