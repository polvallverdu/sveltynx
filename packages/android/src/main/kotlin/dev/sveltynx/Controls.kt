package dev.sveltynx

import android.content.Context
import android.content.res.ColorStateList
import android.content.res.Resources
import android.view.ContextThemeWrapper
import android.widget.CompoundButton
import com.google.android.material.R
import com.google.android.material.button.MaterialButton
import com.google.android.material.checkbox.MaterialCheckBox
import com.google.android.material.progressindicator.CircularProgressIndicator
import com.google.android.material.progressindicator.LinearProgressIndicator
import com.google.android.material.shape.ShapeAppearanceModel
import com.google.android.material.materialswitch.MaterialSwitch
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import com.lynx.tasm.behavior.shadow.LayoutNode
import com.lynx.tasm.behavior.shadow.MeasureFunc
import com.lynx.tasm.behavior.shadow.MeasureMode
import com.lynx.tasm.behavior.shadow.MeasureOutput
import com.lynx.tasm.behavior.shadow.ShadowNode
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.tasm.event.LynxDetailEvent
import androidx.core.graphics.ColorUtils

/*
 * Material 3's own controls, for the elements `native-button`, `native-switch`, `native-checkbox`,
 * `native-progress` and `native-spinner`. The page gives their colors, as the app's theme has them: a
 * control looks like Material, and like the app. Sizes are in dp, as Lynx's `px` is.
 */

private val density get() = Resources.getSystem().displayMetrics.density
private fun dp(value: Float) = value * density

/** Material's controls need its theme, which an app that does not use Material does not have. */
private fun themed(context: Context): Context =
	ContextThemeWrapper(context, R.style.Theme_Material3_DayNight_NoActionBar)

/**
 * A color of the theme: `#rgb`, `#rrggbb`, `#rrggbbaa` or `rgba(r, g, b, a)`. Null for none, so a
 * control keeps what it has.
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

private fun states(on: Int, off: Int) = ColorStateList(
	arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()),
	intArrayOf(on, off),
)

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

internal class ButtonSize : Sized() {
	private var label = ""

	/** Material's own button measures the text, with its font, spacing and padding. */
	private val sample by lazy {
		MaterialButton(themed(context)).apply {
			isAllCaps = false
			insetTop = 0
			insetBottom = 0
		}
	}

	@LynxProp(name = "label")
	fun setLabel(text: String?) {
		label = text.orEmpty()
		markDirty()
	}

	override fun size(): Pair<Float, Float> {
		sample.text = label
		val unspecified = android.view.View.MeasureSpec.makeMeasureSpec(0, android.view.View.MeasureSpec.UNSPECIFIED)
		sample.measure(unspecified, unspecified)
		return Pair(sample.measuredWidth.toFloat(), dp(HEIGHT))
	}
}

/** A button as Material draws it: a filled one, a tonal one with a fill that is light, an outlined one or text. */
class NativeButton(context: LynxContext) : LynxUI<MaterialButton>(context) {
	private var variant = "filled"
	private var container: Int? = null
	private var content: Int? = null
	private var outline: Int? = null
	private var radius = -1f

	// Lynx makes the view before this class has its fields, so the colors come after.
	init {
		apply()
	}

	override fun createView(context: Context) = MaterialButton(themed(context)).apply {
		isAllCaps = false
		insetTop = 0
		insetBottom = 0
		minHeight = 0
		minimumHeight = 0
		stateListAnimator = null
		setOnClickListener { tell("press") }
	}

	@LynxProp(name = "label")
	fun setLabel(text: String?) {
		mView.text = text.orEmpty()
	}

	@LynxProp(name = "variant")
	fun setVariant(name: String?) {
		variant = name ?: "filled"
		apply()
	}

	@LynxProp(name = "container")
	fun setContainer(color: String?) {
		container = cssColor(color)
		apply()
	}

	@LynxProp(name = "content")
	fun setContent(color: String?) {
		content = cssColor(color)
		apply()
	}

	@LynxProp(name = "outline")
	fun setOutline(color: String?) {
		outline = cssColor(color)
		apply()
	}

	/** In dp. Without it the button is a pill, as Material's are. */
	@LynxProp(name = "radius", defaultFloat = -1f)
	fun setRadius(value: Float) {
		radius = value
		apply()
	}

	@LynxProp(name = "is-disabled", defaultBoolean = false)
	fun setIsDisabled(disabled: Boolean) {
		mView.isEnabled = !disabled
		mView.alpha = if (disabled) DISABLED else 1f
	}

	private fun apply() = mView.run {
		val text = content ?: currentTextColor
		setTextColor(text)
		rippleColor = ColorStateList.valueOf(ColorUtils.setAlphaComponent(text, 0x29))
		val isOutlined = variant == "outlined"
		backgroundTintList = ColorStateList.valueOf(
			if (isOutlined || variant == "text") android.graphics.Color.TRANSPARENT else container ?: android.graphics.Color.TRANSPARENT,
		)
		strokeWidth = if (isOutlined) dp(1f).toInt() else 0
		strokeColor = ColorStateList.valueOf(outline ?: text)
		shapeAppearanceModel = shapeAppearanceModel.toBuilder().run {
			if (radius < 0) setAllCornerSizes(ShapeAppearanceModel.PILL) else setAllCornerSizes(dp(radius))
		}.build()
		elevation = 0f
	}

	private fun tell(event: String) =
		lynxContext.eventEmitter.sendCustomEvent(LynxDetailEvent(sign, event, hashMapOf<String, Any>()))

	/** Lynx would paint the whole box, and so over Material's own shape. */
	override fun setBackgroundColor(color: Int) = Unit
}

// Switch

internal class SwitchSize : Sized() {
	override fun size() = Pair(dp(52f), dp(48f))
}

class NativeSwitch(context: LynxContext) : LynxUI<MaterialSwitch>(context) {
	private var thumbOn = 0xFFFFFFFF.toInt()
	private var thumbOff = 0xFF79747E.toInt()
	private var trackOn = 0xFF6750A4.toInt()
	private var trackOff = 0xFFE6E0E9.toInt()
	private var outline = 0xFF79747E.toInt()
	private var isSetting = false

	// Lynx makes the view before this class has its fields, so the colors come after.
	init {
		mView.apply()
	}

	override fun createView(context: Context) = MaterialSwitch(themed(context)).apply {
		setOnCheckedChangeListener { _, checked ->
			if (!isSetting) lynxContext.eventEmitter.sendCustomEvent(
				LynxDetailEvent(sign, "change", hashMapOf<String, Any>("checked" to checked)),
			)
		}
	}

	@LynxProp(name = "checked", defaultBoolean = false)
	fun setChecked(checked: Boolean) {
		if (mView.isChecked == checked) return
		isSetting = true
		mView.isChecked = checked
		isSetting = false
	}

	@LynxProp(name = "is-disabled", defaultBoolean = false)
	fun setIsDisabled(disabled: Boolean) {
		mView.isEnabled = !disabled
	}

	@LynxProp(name = "thumb-on")
	fun setThumbOn(color: String?) = update { thumbOn = cssColor(color) ?: thumbOn }

	@LynxProp(name = "thumb-off")
	fun setThumbOff(color: String?) = update { thumbOff = cssColor(color) ?: thumbOff }

	@LynxProp(name = "track-on")
	fun setTrackOn(color: String?) = update { trackOn = cssColor(color) ?: trackOn }

	@LynxProp(name = "track-off")
	fun setTrackOff(color: String?) = update { trackOff = cssColor(color) ?: trackOff }

	@LynxProp(name = "outline")
	fun setOutline(color: String?) = update { outline = cssColor(color) ?: outline }

	private fun update(change: () -> Unit) {
		change()
		mView.apply()
	}

	private fun MaterialSwitch.apply() {
		thumbTintList = states(thumbOn, thumbOff)
		trackTintList = states(trackOn, trackOff)
		trackDecorationTintList = states(android.graphics.Color.TRANSPARENT, outline)
	}

	override fun setBackgroundColor(color: Int) = Unit
}

// Checkbox

internal class CheckboxSize : Sized() {
	override fun size() = Pair(dp(48f), dp(48f))
}

class NativeCheckbox(context: LynxContext) : LynxUI<MaterialCheckBox>(context) {
	private var isSetting = false
	private var on = 0xFF6750A4.toInt()
	private var off = 0xFF79747E.toInt()
	private var mark = 0xFFFFFFFF.toInt()

	// Lynx makes the view before this class has its fields, so the colors come after.
	init {
		mView.apply()
	}

	override fun createView(context: Context) = MaterialCheckBox(themed(context)).apply {
		setOnCheckedChangeListener { _: CompoundButton, checked ->
			if (!isSetting) lynxContext.eventEmitter.sendCustomEvent(
				LynxDetailEvent(sign, "change", hashMapOf<String, Any>("checked" to checked)),
			)
		}
	}

	@LynxProp(name = "checked", defaultBoolean = false)
	fun setChecked(checked: Boolean) {
		if (mView.isChecked == checked) return
		isSetting = true
		mView.isChecked = checked
		isSetting = false
	}

	@LynxProp(name = "is-disabled", defaultBoolean = false)
	fun setIsDisabled(disabled: Boolean) {
		mView.isEnabled = !disabled
	}

	@LynxProp(name = "color-on")
	fun setOn(color: String?) = update { on = cssColor(color) ?: on }

	@LynxProp(name = "color-off")
	fun setOff(color: String?) = update { off = cssColor(color) ?: off }

	@LynxProp(name = "mark")
	fun setMark(color: String?) = update { mark = cssColor(color) ?: mark }

	private fun update(change: () -> Unit) {
		change()
		mView.apply()
	}

	private fun MaterialCheckBox.apply() {
		buttonTintList = states(on, off)
		buttonIconTintList = ColorStateList.valueOf(mark)
	}

	override fun setBackgroundColor(color: Int) = Unit
}

// Progress

internal class BarSize : Sized() {
	override fun size() = Pair(dp(160f), dp(4f))
}

/** A line that fills up, or slides when it has no value. */
class NativeProgress(context: LynxContext) : LynxUI<LinearProgressIndicator>(context) {
	override fun createView(context: Context) = LinearProgressIndicator(themed(context)).apply {
		trackCornerRadius = dp(2f).toInt()
		max = 100
	}

	/** 0 to 100. Under 0 it has no value, and slides. */
	@LynxProp(name = "value", defaultFloat = -1f)
	fun setValue(value: Float) {
		if (value < 0) {
			mView.isIndeterminate = true
		} else {
			mView.isIndeterminate = false
			mView.setProgressCompat(value.toInt().coerceIn(0, 100), false)
		}
	}

	/** Not `color`, which Lynx keeps for text. */
	@LynxProp(name = "indicator")
	fun setIndicator(color: String?) {
		cssColor(color)?.let { mView.setIndicatorColor(it) }
	}

	@LynxProp(name = "track")
	fun setTrack(color: String?) {
		cssColor(color)?.let { mView.trackColor = it }
	}

	/** In dp. */
	@LynxProp(name = "thickness", defaultFloat = 4f)
	fun setThickness(value: Float) {
		mView.trackThickness = dp(value).toInt()
		mView.trackCornerRadius = dp(value / 2).toInt()
	}

	override fun setBackgroundColor(color: Int) = Unit
}

internal class RingSize : Sized() {
	override fun size() = Pair(dp(40f), dp(40f))
}

/** A ring that turns while something loads. */
class NativeSpinner(context: LynxContext) : LynxUI<CircularProgressIndicator>(context) {
	override fun createView(context: Context) = CircularProgressIndicator(themed(context)).apply {
		isIndeterminate = true
	}

	/** Not `color`, which Lynx keeps for text. */
	@LynxProp(name = "indicator")
	fun setIndicator(color: String?) {
		cssColor(color)?.let { mView.setIndicatorColor(it) }
	}

	/** In dp. The ring's size is its box. */
	@LynxProp(name = "size", defaultFloat = 40f)
	fun setSize(value: Float) {
		mView.indicatorSize = dp(value).toInt()
		mView.trackThickness = dp(value / 10).toInt().coerceAtLeast(dp(2f).toInt())
	}

	override fun setBackgroundColor(color: Int) = Unit
}

private const val HEIGHT = 40f
private const val DISABLED = 0.38f
