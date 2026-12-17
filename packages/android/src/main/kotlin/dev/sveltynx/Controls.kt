package dev.sveltynx

import android.content.Context
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.content.res.Resources
import android.graphics.drawable.RippleDrawable
import android.view.ContextThemeWrapper
import android.view.View
import android.widget.CompoundButton
import androidx.core.graphics.ColorUtils
import com.google.android.material.R
import com.google.android.material.checkbox.MaterialCheckBox
import com.google.android.material.color.DynamicColors
import com.google.android.material.color.MaterialColors
import com.google.android.material.color.utilities.Hct
import com.google.android.material.color.utilities.MaterialDynamicColors
import com.google.android.material.color.utilities.SchemeTonalSpot
import com.google.android.material.materialswitch.MaterialSwitch
import com.google.android.material.progressindicator.CircularProgressIndicator
import com.google.android.material.progressindicator.LinearProgressIndicator
import com.google.android.material.shape.MaterialShapeDrawable
import com.google.android.material.shape.ShapeAppearanceModel
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import com.lynx.tasm.behavior.StylesDiffMap
import com.lynx.tasm.behavior.shadow.LayoutNode
import com.lynx.tasm.behavior.shadow.MeasureFunc
import com.lynx.tasm.behavior.shadow.MeasureMode
import com.lynx.tasm.behavior.shadow.MeasureOutput
import com.lynx.tasm.behavior.shadow.ShadowNode
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.tasm.event.LynxDetailEvent

/*
 * Material 3's own controls, for the elements `native-button`, `native-switch`, `native-checkbox`,
 * `native-progress` and `native-spinner`. Each color is Material's role for it, from the phone's wallpaper
 * (Material You, Android 12 and later), from a `seed` color, or Material's own purple below Android 12.
 * A color the page gives wins over its role. Sizes are in dp, as Lynx's `px` is.
 */

private val density get() = Resources.getSystem().displayMetrics.density
internal fun dp(value: Float) = value * density

/** Material's controls need its theme, which an app that does not use Material does not have. */
internal fun themed(context: Context): Context =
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

internal fun states(on: Int, off: Int) = ColorStateList(
	arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()),
	intArrayOf(on, off),
)

private fun faded(color: Int, opacity: Float) = ColorUtils.setAlphaComponent(color, (opacity * 255).toInt())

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
			"scrim" to "colorScrim",
		)
	}
}

/** `Material` in JavaScript: the colors of Material's roles, for `getMaterialColors` in `@sveltynx/kit/material`. */
internal class MaterialModule : Module() {
	init {
		function("colors") { args ->
			Palette(activity, args.string(0) == "dark", cssColor(args.stringOrNull(1))).all()
		}
		function("isDynamicColorAvailable") { DynamicColors.isDynamicColorAvailable() }
	}
}

/** What every control shares: light or dark, the seed color, and being disabled. */
abstract class MaterialControl<T : View>(context: LynxContext) : LynxUI<T>(context) {
	private var dark = false
	private var seed: Int? = null
	private var built: Palette? = null
	protected var disabled = false
		private set

	protected val palette: Palette
		get() = built ?: Palette(lynxContext, dark, seed).also { built = it }

	/** `light` or `dark`. The page gives the app's own choice, which may not be the phone's. */
	@LynxProp(name = "scheme")
	fun setScheme(name: String?) {
		dark = name == "dark"
		built = null
		paint()
	}

	/** One color that Material makes all the others from, as `seedColor` does in Jetpack Compose. */
	@LynxProp(name = "seed")
	fun setSeed(color: String?) {
		seed = cssColor(color)
		built = null
		paint()
	}

	@LynxProp(name = "is-disabled", defaultBoolean = false)
	fun setIsDisabled(value: Boolean) {
		disabled = value
		mView.isEnabled = !value
		paint()
	}

	/** Sets the colors on the view again. */
	protected abstract fun paint()

	protected fun tell(event: String, detail: Map<String, Any> = emptyMap()) =
		lynxContext.eventEmitter.sendCustomEvent(LynxDetailEvent(sign, event, HashMap(detail)))

	/** Lynx would paint the whole box, and so over Material's own shape. */
	override fun setBackgroundColor(color: Int) = Unit
}

/** Gives a control the size it has by itself, when the page gives none. */
internal abstract class Sized : ShadowNode(), MeasureFunc {
	init {
		setMeasureFunc(this)
	}

	abstract fun size(): Pair<Float, Float>

	override fun measure(
		node: LayoutNode,
		width: Float,
		widthMode: MeasureMode,
		height: Float,
		heightMode: MeasureMode,
	): Long {
		val (wide, high) = size()
		return MeasureOutput.make(
			if (widthMode == MeasureMode.EXACTLY) width else wide,
			if (heightMode == MeasureMode.EXACTLY) height else high,
		)
	}
}

// Button

/**
 * A button as Material draws it, around what the page puts in it: `filled`, `tonal` (a light fill),
 * `outlined` or `text`. Material gives the shape, the fill, the outline and the ripple; Lynx lays out the
 * children, and the screen reader reads them, as in any `<button>`.
 */
internal class NativeButton(context: LynxContext) : SemanticView(context, null) {
	private var variant = "filled"
	private var container: Int? = null
	private var content: Int? = null
	private var disabledContainer: Int? = null
	private var outline: Int? = null
	private var radius = -1f
	private var dark = false
	private var seed: Int? = null
	private var disabled = false
	private var palette: Palette? = null
	private var visualHeight = -1f
	private val shape = MaterialShapeDrawable()
	private val mask = MaterialShapeDrawable()
	private var ripple = RippleDrawable(ColorStateList.valueOf(0), null, mask)
	private var inset = -1
	private var rippleColor = ColorStateList.valueOf(0)

	init {
		// Clickable for the ripple to follow the finger. The tap itself is Lynx's, as on any `<button>`,
		// so a screen reader's double tap is the same tap.
		mView.isClickable = true
		// The touch area may be taller than the button, as Compose's `minimumInteractiveComponentSize`
		// makes it: the shape is drawn in the middle, `visual-height` tall.
		mView.addOnLayoutChangeListener { _, _, top, _, bottom, _, _, _, _ -> place(bottom - top) }
		paint()
		place(0)
	}

	@LynxProp(name = "variant")
	fun setVariant(name: String?) {
		variant = name ?: "filled"
		paint()
	}

	@LynxProp(name = "container")
	fun setContainer(color: String?) {
		container = cssColor(color)
		paint()
	}

	/** The color of what is in it. The page colors the children; the ripple takes it too. */
	@LynxProp(name = "content")
	fun setContent(color: String?) {
		content = cssColor(color)
		paint()
	}

	@LynxProp(name = "disabled-container")
	fun setDisabledContainer(color: String?) {
		disabledContainer = cssColor(color)
		paint()
	}

	@LynxProp(name = "outline")
	fun setOutline(color: String?) {
		outline = cssColor(color)
		paint()
	}

	/** In dp. Without it the button is a pill, as Material's are. */
	@LynxProp(name = "radius", defaultFloat = -1f)
	fun setRadius(value: Float) {
		radius = value
		paint()
	}

	/** In dp: how tall the drawn button is, centred in its touch area. Without it, as tall as the area. */
	@LynxProp(name = "visual-height", defaultFloat = -1f)
	fun setVisualHeight(value: Float) {
		visualHeight = value
		place(mView.height)
	}

	@LynxProp(name = "scheme")
	fun setScheme(name: String?) {
		dark = name == "dark"
		palette = null
		paint()
	}

	@LynxProp(name = "seed")
	fun setSeed(color: String?) {
		seed = cssColor(color)
		palette = null
		paint()
	}

	@LynxProp(name = "is-disabled", defaultBoolean = false)
	fun setIsDisabled(value: Boolean) {
		disabled = value
		mView.isEnabled = !value
		paint()
	}

	/** For `NativeButton$$PropsSetter`. Gives false for an attribute that is not the button's own. */
	internal fun setOwn(name: String, props: StylesDiffMap): Boolean {
		when (name) {
			"variant" -> setVariant(props.getString(name))
			"container" -> setContainer(props.getString(name))
			"content" -> setContent(props.getString(name))
			"disabled-container" -> setDisabledContainer(props.getString(name))
			"outline" -> setOutline(props.getString(name))
			"radius" -> setRadius(props.getFloat(name, -1f))
			"visual-height" -> setVisualHeight(props.getFloat(name, -1f))
			"scheme" -> setScheme(props.getString(name))
			"seed" -> setSeed(props.getString(name))
			"is-disabled" -> setIsDisabled(props.getBoolean(name, false))
			else -> return false
		}
		return true
	}

	override fun onPropsUpdated() {
		super.onPropsUpdated()
		// Lynx may set a background of its own. This one is the button.
		inset = -1
		place(mView.height)
	}

	/** Draws the shape and the ripple `visual-height` tall, in the middle of a view [height] px tall. */
	private fun place(height: Int) {
		val wanted = if (visualHeight < 0 || height <= 0) 0 else maxOf(0, ((height - dp(visualHeight)) / 2).toInt())
		if (wanted == inset && mView.background != null) return
		inset = wanted
		mView.background = android.graphics.drawable.InsetDrawable(shape, 0, wanted, 0, wanted)
		ripple = RippleDrawable(rippleColor, null, android.graphics.drawable.InsetDrawable(mask, 0, wanted, 0, wanted))
		mView.foreground = ripple
	}

	private fun paint() {
		val colors = palette ?: Palette(lynxContext, dark, seed).also { palette = it }
		val filled = variant == "filled" || variant == "tonal"
		val fill = when (variant) {
			"filled" -> container ?: colors.primary
			"tonal" -> container ?: colors.secondaryContainer
			else -> container ?: android.graphics.Color.TRANSPARENT
		}
		val text = content ?: when (variant) {
			"filled" -> colors.onPrimary
			"tonal" -> colors.onSecondaryContainer
			else -> colors.primary
		}
		val corners = ShapeAppearanceModel.builder().run {
			if (radius < 0) setAllCornerSizes(ShapeAppearanceModel.PILL) else setAllCornerSizes(dp(radius))
		}.build()
		shape.shapeAppearanceModel = corners
		shape.fillColor = ColorStateList.valueOf(
			if (disabled && filled) disabledContainer ?: faded(colors.onSurface, 0.12f) else fill,
		)
		if (variant == "outlined") {
			shape.setStroke(
				dp(1f),
				if (disabled) faded(colors.onSurface, 0.12f) else outline ?: colors.outlineVariant,
			)
		} else {
			shape.setStroke(0f, android.graphics.Color.TRANSPARENT)
		}
		mask.shapeAppearanceModel = corners
		rippleColor = ColorStateList.valueOf(faded(text, 0.16f))
		ripple.setColor(rippleColor)
		shape.invalidateSelf()
	}
}

// Switch

internal class SwitchSize : Sized() {
	override fun size() = Pair(dp(52f), dp(48f))
}

class NativeSwitch(context: LynxContext) : MaterialControl<MaterialSwitch>(context) {
	private var thumbOn: Int? = null
	private var thumbOff: Int? = null
	private var trackOn: Int? = null
	private var trackOff: Int? = null
	private var outline: Int? = null
	private var isSetting = false

	init {
		paint()
	}

	override fun createView(context: Context) = MaterialSwitch(themed(context)).apply {
		setOnCheckedChangeListener { _, checked -> if (!isSetting) tell("change", mapOf("checked" to checked)) }
	}

	@LynxProp(name = "checked", defaultBoolean = false)
	fun setChecked(checked: Boolean) {
		if (mView.isChecked == checked) return
		isSetting = true
		mView.isChecked = checked
		isSetting = false
	}

	@LynxProp(name = "thumb-on")
	fun setThumbOn(color: String?) = change { thumbOn = cssColor(color) }

	@LynxProp(name = "thumb-off")
	fun setThumbOff(color: String?) = change { thumbOff = cssColor(color) }

	@LynxProp(name = "track-on")
	fun setTrackOn(color: String?) = change { trackOn = cssColor(color) }

	@LynxProp(name = "track-off")
	fun setTrackOff(color: String?) = change { trackOff = cssColor(color) }

	@LynxProp(name = "outline")
	fun setOutline(color: String?) = change { outline = cssColor(color) }

	private fun change(set: () -> Unit) {
		set()
		paint()
	}

	override fun paint() {
		val colors = palette
		mView.run {
			thumbTintList = states(thumbOn ?: colors.onPrimary, thumbOff ?: colors.outline)
			trackTintList = states(trackOn ?: colors.primary, trackOff ?: colors.surfaceContainerHighest)
			trackDecorationTintList = states(android.graphics.Color.TRANSPARENT, outline ?: colors.outline)
			alpha = if (disabled) DISABLED else 1f
		}
	}
}

// Checkbox

internal class CheckboxSize : Sized() {
	override fun size() = Pair(dp(48f), dp(48f))
}

class NativeCheckbox(context: LynxContext) : MaterialControl<MaterialCheckBox>(context) {
	private var isSetting = false
	private var on: Int? = null
	private var off: Int? = null
	private var mark: Int? = null

	init {
		paint()
	}

	override fun createView(context: Context) = MaterialCheckBox(themed(context)).apply {
		setOnCheckedChangeListener { _: CompoundButton, checked ->
			if (!isSetting) tell("change", mapOf("checked" to checked))
		}
	}

	@LynxProp(name = "checked", defaultBoolean = false)
	fun setChecked(checked: Boolean) {
		if (mView.isChecked == checked) return
		isSetting = true
		mView.isChecked = checked
		isSetting = false
	}

	@LynxProp(name = "color-on")
	fun setOn(color: String?) = change { on = cssColor(color) }

	@LynxProp(name = "color-off")
	fun setOff(color: String?) = change { off = cssColor(color) }

	@LynxProp(name = "mark")
	fun setMark(color: String?) = change { mark = cssColor(color) }

	private fun change(set: () -> Unit) {
		set()
		paint()
	}

	override fun paint() {
		val colors = palette
		mView.run {
			buttonTintList = states(on ?: colors.primary, off ?: colors.onSurfaceVariant)
			buttonIconTintList = ColorStateList.valueOf(mark ?: colors.onPrimary)
			alpha = if (disabled) DISABLED else 1f
		}
	}
}

// Progress

internal class BarSize : Sized() {
	override fun size() = Pair(dp(160f), dp(4f))
}

/** A line that fills up, or slides when it has no value. */
class NativeProgress(context: LynxContext) : MaterialControl<LinearProgressIndicator>(context) {
	private var indicator: Int? = null
	private var track: Int? = null

	init {
		paint()
	}

	override fun createView(context: Context) = LinearProgressIndicator(themed(context)).apply {
		trackCornerRadius = dp(2f).toInt()
		max = PRECISION
	}

	/** 0 to 1. Under 0 it has no value, and slides. */
	@LynxProp(name = "value", defaultFloat = -1f)
	fun setValue(value: Float) = show(mView, value)

	/** Not `color`, which Lynx keeps for text. */
	@LynxProp(name = "indicator")
	fun setIndicator(color: String?) {
		indicator = cssColor(color)
		paint()
	}

	@LynxProp(name = "track")
	fun setTrack(color: String?) {
		track = cssColor(color)
		paint()
	}

	/** In dp. */
	@LynxProp(name = "thickness", defaultFloat = 4f)
	fun setThickness(value: Float) {
		mView.trackThickness = dp(value).toInt()
		mView.trackCornerRadius = dp(value / 2).toInt()
	}

	override fun paint() {
		val colors = palette
		mView.setIndicatorColor(indicator ?: colors.primary)
		mView.trackColor = track ?: colors.secondaryContainer
	}
}

internal class RingSize : Sized() {
	override fun size() = Pair(dp(40f), dp(40f))
}

/** A ring that turns while something loads, or fills up when it has a value. */
class NativeSpinner(context: LynxContext) : MaterialControl<CircularProgressIndicator>(context) {
	private var indicator: Int? = null
	private var track: Int? = null

	init {
		paint()
	}

	override fun createView(context: Context) = CircularProgressIndicator(themed(context)).apply {
		isIndeterminate = true
		max = PRECISION
	}

	/** 0 to 1. Under 0 it has no value, and turns. */
	@LynxProp(name = "value", defaultFloat = -1f)
	fun setValue(value: Float) = show(mView, value)

	@LynxProp(name = "indicator")
	fun setIndicator(color: String?) {
		indicator = cssColor(color)
		paint()
	}

	@LynxProp(name = "track")
	fun setTrack(color: String?) {
		track = cssColor(color)
		paint()
	}

	/** In dp. The ring's size is its box. */
	@LynxProp(name = "size", defaultFloat = 40f)
	fun setSize(value: Float) {
		mView.indicatorSize = dp(value).toInt()
		mView.trackThickness = dp(value / 10).toInt().coerceAtLeast(dp(2f).toInt())
	}

	override fun paint() {
		mView.setIndicatorColor(indicator ?: palette.primary)
		// Material's spinner shows no track while it turns, and the track only behind a value.
		mView.trackColor = track ?: android.graphics.Color.TRANSPARENT
	}
}

private fun show(view: com.google.android.material.progressindicator.BaseProgressIndicator<*>, value: Float) {
	if (value < 0) {
		view.isIndeterminate = true
	} else {
		view.isIndeterminate = false
		view.setProgressCompat((value.coerceIn(0f, 1f) * PRECISION).toInt(), false)
	}
}

private const val DISABLED = 0.38f
private const val PRECISION = 1000
