package dev.sveltynx.dev

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/** The colors of the development app's own screens, which do not follow the app's theme. */
internal class Palette(dark: Boolean) {
	val background = if (dark) Color.rgb(0x12, 0x12, 0x14) else Color.rgb(0xf6, 0xf6, 0xf7)
	val surface = if (dark) Color.rgb(0x22, 0x22, 0x26) else Color.WHITE
	val text = if (dark) Color.rgb(0xee, 0xee, 0xf0) else Color.rgb(0x16, 0x16, 0x18)
	val muted = if (dark) Color.rgb(0xa0, 0xa0, 0xa8) else Color.rgb(0x60, 0x60, 0x68)
	val accent = Color.rgb(0xff, 0x3e, 0x00)
	val warning = if (dark) Color.rgb(0xff, 0x9b, 0x8a) else Color.rgb(0xb0, 0x20, 0x10)
}

internal fun Context.dp(value: Int) = (value * resources.displayMetrics.density).toInt()

/** A screen of its own: a column that scrolls, inside the system's bars. */
internal fun Context.page(colors: Palette, fill: LinearLayout.() -> Unit): ScrollView {
	val column = LinearLayout(this).apply {
		orientation = LinearLayout.VERTICAL
		val side = dp(20)
		setPadding(side, dp(24), side, dp(24))
		fill()
	}
	return ScrollView(this).apply {
		setBackgroundColor(colors.background)
		isFillViewport = true
		// Taps do not reach the page under it.
		isClickable = true
		addView(column)
		ViewCompat.setOnApplyWindowInsetsListener(this) { view, insets ->
			val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
			view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
			insets
		}
	}
}

internal fun LinearLayout.label(
	text: String,
	color: Int,
	size: Float = 15f,
	bold: Boolean = false,
	mono: Boolean = false,
	top: Int = 8,
): TextView = TextView(context).apply {
	this.text = text
	textSize = size
	setTextColor(color)
	if (bold) setTypeface(typeface, Typeface.BOLD)
	if (mono) typeface = Typeface.MONOSPACE
	setTextIsSelectable(mono)
	this@label.addView(this, margins(top))
}

internal fun LinearLayout.button(
	text: String,
	colors: Palette,
	primary: Boolean = false,
	detail: String? = null,
	onClick: () -> Unit,
): TextView = TextView(context).apply {
	this.text = if (detail == null) text else "$text\n$detail"
	textSize = 16f
	setTextColor(if (primary) Color.WHITE else colors.text)
	gravity = Gravity.CENTER_VERTICAL
	minHeight = context.dp(52)
	val side = context.dp(16)
	setPadding(side, context.dp(12), side, context.dp(12))
	background = GradientDrawable().apply {
		cornerRadius = context.dp(12).toFloat()
		setColor(if (primary) colors.accent else colors.surface)
	}
	isClickable = true
	isFocusable = true
	contentDescription = text
	setOnClickListener { onClick() }
	this@button.addView(this, margins(10))
}

internal fun View.margins(top: Int) = LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
	topMargin = context.dp(top)
}
