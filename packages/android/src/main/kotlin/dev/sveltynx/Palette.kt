package dev.sveltynx

import android.content.Context
import android.content.res.Configuration
import android.view.ContextThemeWrapper
import androidx.core.graphics.ColorUtils
import com.google.android.material.R
import com.google.android.material.color.DynamicColors
import com.google.android.material.color.MaterialColors
import com.google.android.material.color.utilities.Hct
import com.google.android.material.color.utilities.MaterialDynamicColors
import com.google.android.material.color.utilities.SchemeTonalSpot

/*
 * Material 3's colors, for Jetpack Compose and for the page. Each is Material's role, from the phone's
 * wallpaper (Material You, Android 12 and later), from a `seed` color, or Material's own purple below
 * Android 12.
 */

/** Material's colors come from its theme, which an app that does not use Material does not have. */
private fun themed(context: Context): Context =
	ContextThemeWrapper(context, R.style.Theme_Material3_DayNight_NoActionBar)

/**
 * A color of the theme: `#rgb`, `#rrggbb`, `#rrggbbaa` or `rgba(r, g, b, a)`. Null for none, so a
 * control keeps its role's color.
 */
internal fun cssColor(text: String?): Int? {
	val value = text?.trim()?.lowercase()?.ifEmpty { null } ?: return null
	if (value.startsWith("rgb")) {
		val parts = value.substringAfter('(').substringBefore(')').split(',', '/', ' ').filter { it.isNotBlank() }
		if (parts.size < 3) return null
		val (red, green, blue) = parts.take(3).map { it.trim().toFloat().toInt().coerceIn(0, 255) }
		val alpha = parts.getOrNull(3)?.trim()?.toFloat() ?: 1f
		return ColorUtils.setAlphaComponent(
			android.graphics.Color.rgb(red, green, blue),
			(alpha * 255).toInt().coerceIn(0, 255),
		)
	}
	if (!value.startsWith("#")) return null
	val hex = value.drop(1).let { if (it.length == 3) it.map { digit -> "$digit$digit" }.joinToString("") else it }
	return when (hex.length) {
		6 -> hex.toLong(16).toInt() or (0xFF shl 24)
		8 -> ColorUtils.setAlphaComponent(hex.take(6).toLong(16).toInt() or (0xFF shl 24), hex.drop(6).toInt(16))
		else -> null
	}
}

/** Material's color roles, light or dark, from a seed color or else from the phone. */
class Palette internal constructor(context: Context, dark: Boolean, seed: Int?) {
	private val scheme = seed?.let { SchemeTonalSpot(Hct.fromInt(it), dark, 0.0) }
	private val dynamic = MaterialDynamicColors()
	private val theme: Context = run {
		val configuration = Configuration(context.resources.configuration).apply {
			uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or
				if (dark) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
		}
		DynamicColors.wrapContextIfAvailable(themed(context.createConfigurationContext(configuration)))
	}

	/** A role by its name in Jetpack Compose, such as `onPrimary`. */
	fun role(name: String): Int {
		val seeded = ROLES[name] ?: throw IllegalArgumentException("Material has no color $name")
		scheme?.let { return dynamic.seeded().getArgb(it) }
		// Material's theme has no scrim of its own: it is black in every scheme.
		if (name == "scrim") return android.graphics.Color.BLACK
		val attribute = when (name) {
			"background" -> android.R.attr.colorBackground
			else -> theme.resources.getIdentifier(ATTRIBUTES[name] ?: "color${name.replaceFirstChar(Char::uppercase)}", "attr", theme.packageName)
		}
		return MaterialColors.getColor(theme, attribute, android.graphics.Color.MAGENTA)
	}

	/** Every role, as `#rrggbbaa`. */
	fun all(): Map<String, String> = ROLES.keys.associateWith { name ->
		val color = role(name)
		"#%06x%02x".format(color and 0xFFFFFF, color ushr 24)
	}

	val primary get() = role("primary")
	val onPrimary get() = role("onPrimary")
	val secondaryContainer get() = role("secondaryContainer")
	val onSecondaryContainer get() = role("onSecondaryContainer")
	val onSurface get() = role("onSurface")
	val onSurfaceVariant get() = role("onSurfaceVariant")
	val outline get() = role("outline")
	val outlineVariant get() = role("outlineVariant")
	val surfaceContainerHighest get() = role("surfaceContainerHighest")

	private companion object {
		val ROLES: Map<String, MaterialDynamicColors.() -> com.google.android.material.color.utilities.DynamicColor> = mapOf(
			"primary" to { primary() },
			"onPrimary" to { onPrimary() },
			"primaryContainer" to { primaryContainer() },
			"onPrimaryContainer" to { onPrimaryContainer() },
			"inversePrimary" to { inversePrimary() },
			"secondary" to { secondary() },
			"onSecondary" to { onSecondary() },
			"secondaryContainer" to { secondaryContainer() },
			"onSecondaryContainer" to { onSecondaryContainer() },
			"tertiary" to { tertiary() },
			"onTertiary" to { onTertiary() },
			"tertiaryContainer" to { tertiaryContainer() },
			"onTertiaryContainer" to { onTertiaryContainer() },
			"error" to { error() },
			"onError" to { onError() },
			"errorContainer" to { errorContainer() },
			"onErrorContainer" to { onErrorContainer() },
			"background" to { background() },
			"onBackground" to { onBackground() },
			"surface" to { surface() },
			"onSurface" to { onSurface() },
			"surfaceVariant" to { surfaceVariant() },
			"onSurfaceVariant" to { onSurfaceVariant() },
			"surfaceDim" to { surfaceDim() },
			"surfaceBright" to { surfaceBright() },
			"surfaceContainerLowest" to { surfaceContainerLowest() },
			"surfaceContainerLow" to { surfaceContainerLow() },
			"surfaceContainer" to { surfaceContainer() },
			"surfaceContainerHigh" to { surfaceContainerHigh() },
			"surfaceContainerHighest" to { surfaceContainerHighest() },
			"inverseSurface" to { inverseSurface() },
			"inverseOnSurface" to { inverseOnSurface() },
			"outline" to { outline() },
			"outlineVariant" to { outlineVariant() },
			"scrim" to { scrim() },
		)

		/** Where Material's theme names a role otherwise than Compose does. */
		val ATTRIBUTES = mapOf(
			"inversePrimary" to "colorPrimaryInverse",
			"inverseSurface" to "colorSurfaceInverse",
			"inverseOnSurface" to "colorOnSurfaceInverse",
		)
	}
}

/** `Material` in JavaScript: the colors of Material's roles, for `getMaterialColors` in `@sveltynx/kit/jetpack-compose`. */
internal class MaterialModule : Module() {
	init {
		function("colors") { args ->
			Palette(activity, args.string(0) == "dark", cssColor(args.stringOrNull(1))).all()
		}
		function("isDynamicColorAvailable") { DynamicColors.isDynamicColorAvailable() }
	}
}
