package dev.sveltynx.widgets

import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.SystemClock
import android.util.TypedValue
import android.widget.RemoteViews
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.action.clickable
import androidx.glance.appwidget.AndroidRemoteViews
import androidx.glance.appwidget.LinearProgressIndicator
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.color.ColorProvider
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ColumnScope
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.RowScope
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontFamily
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider as SingleColor
import androidx.glance.unit.ColorProvider as Provider

/** Where an element is: what its parent lets it do along the parent's direction. */
private enum class Parent { Column, Row, Box }

private fun Map<*, *>.number(key: String) = Template.number(this[key])
private fun Map<*, *>.text(key: String) = this[key] as? String

private fun hex(text: String): Color? {
	val digits = text.removePrefix("#")
	val value = digits.toLongOrNull(16) ?: return null
	return when (digits.length) {
		6 -> Color(0xFF000000 or value)
		8 -> Color(((value and 0xFF) shl 24) or (value ushr 8))
		else -> null
	}
}

private val named = mapOf(
	"clear" to Color.Transparent,
	"white" to Color.White,
	"black" to Color.Black,
	"gray" to Color(0xFF8E8E93),
	"red" to Color(0xFFFF3B30),
	"orange" to Color(0xFFFF9500),
	"yellow" to Color(0xFFFFCC00),
	"green" to Color(0xFF34C759),
	"blue" to Color(0xFF007AFF),
	"purple" to Color(0xFFAF52DE),
	"pink" to Color(0xFFFF2D55),
)

/** A color of a template: `#rrggbb`, `{light, dark}`, or a name, with the phone's for the first four. */
@Composable
private fun color(value: Any?): Provider? = when (value) {
	"primary" -> GlanceTheme.colors.onSurface
	"secondary" -> GlanceTheme.colors.onSurfaceVariant
	"accent" -> GlanceTheme.colors.primary
	"background" -> GlanceTheme.colors.widgetBackground
	is String -> (named[value] ?: hex(value))?.let { SingleColor(it) }
	is Map<*, *> -> {
		val light = (value["light"] as? String)?.let { named[it] ?: hex(it) }
		val dark = (value["dark"] as? String)?.let { named[it] ?: hex(it) }
		if (light != null && dark != null) ColorProvider(day = light, night = dark) else null
	}
	else -> null
}

/** The style that every element has: padding, background, corners, size and a link. */
@Composable
private fun modifier(node: Map<*, *>, parent: Parent, grow: (GlanceModifier) -> GlanceModifier): GlanceModifier {
	val context = LocalContext.current
	var modifier: GlanceModifier = GlanceModifier
	when (val width = node["width"]) {
		"fill" -> modifier = modifier.fillMaxWidth()
		is Number -> modifier = modifier.width(width.toFloat().dp)
	}
	when (val height = node["height"]) {
		"fill" -> modifier = modifier.fillMaxHeight()
		is Number -> modifier = modifier.height(height.toFloat().dp)
	}
	if (node["grow"] == true && parent != Parent.Box) modifier = grow(modifier)
	color(node["background"])?.let { modifier = modifier.background(it) }
	node.number("radius")?.let { modifier = modifier.cornerRadius(it.toFloat().dp) }
	modifier = modifier.then(padding(node["padding"]))
	(node["link"] as? String)?.takeIf { it.isNotEmpty() }?.let { modifier = modifier.clickable(actionStartActivity(link(context, it))) }
	return modifier
}

private fun padding(value: Any?): GlanceModifier = when (value) {
	is Number -> GlanceModifier.padding(value.toFloat().dp)
	is List<*> -> {
		val vertical = Template.number(value.getOrNull(0)) ?: 0.0
		val horizontal = Template.number(value.getOrNull(1)) ?: 0.0
		GlanceModifier.padding(vertical = vertical.toFloat().dp, horizontal = horizontal.toFloat().dp)
	}
	is Map<*, *> -> GlanceModifier.padding(
		start = (value.number("start") ?: 0.0).toFloat().dp,
		top = (value.number("top") ?: 0.0).toFloat().dp,
		end = (value.number("end") ?: 0.0).toFloat().dp,
		bottom = (value.number("bottom") ?: 0.0).toFloat().dp,
	)
	else -> GlanceModifier
}

/** A link of the app opens it, the same way as from outside. */
internal fun link(context: Context, url: String): Intent =
	Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

/** Draws a filled-in template. */
@Composable
internal fun Draw(node: Map<*, *>, root: Boolean = false) = Element(node, Parent.Box, { it }, root)

@Composable
private fun Element(node: Map<*, *>, parent: Parent, grow: (GlanceModifier) -> GlanceModifier, root: Boolean = false) {
	var modifier = modifier(node, parent, grow)
	if (root) modifier = GlanceModifier.fillMaxWidth().fillMaxHeight().then(modifier)
	val children = (node["c"] as? List<*>).orEmpty().filterIsInstance<Map<*, *>>()
	val spacing = node.number("spacing")?.toFloat() ?: 0f
	when (node["t"]) {
		"column" -> Column(
			modifier,
			horizontalAlignment = when (node["align"]) {
				"center" -> Alignment.Horizontal.CenterHorizontally
				"end" -> Alignment.Horizontal.End
				else -> Alignment.Horizontal.Start
			},
		) {
			children.forEachIndexed { index, child ->
				if (index > 0 && spacing > 0) Spacer(GlanceModifier.height(spacing.dp))
				InColumn(child)
			}
		}
		"row" -> Row(
			modifier,
			verticalAlignment = when (node["align"]) {
				"start" -> Alignment.Vertical.Top
				"end" -> Alignment.Vertical.Bottom
				else -> Alignment.Vertical.CenterVertically
			},
		) {
			children.forEachIndexed { index, child ->
				if (index > 0 && spacing > 0) Spacer(GlanceModifier.width(spacing.dp))
				InRow(child)
			}
		}
		"stack" -> Box(
			modifier,
			contentAlignment = when (node["align"]) {
				"start" -> Alignment.TopStart
				"end" -> Alignment.BottomEnd
				else -> Alignment.Center
			},
		) { for (child in children) Element(child, Parent.Box, { it }) }
		"text" -> Text(
			node.text("v").orEmpty(),
			modifier,
			style = textStyle(node),
			maxLines = node.number("lines")?.toInt() ?: Int.MAX_VALUE,
		)
		"image" -> bitmap(node.text("v"))?.let {
			Image(
				ImageProvider(it),
				contentDescription = null,
				modifier = modifier,
				contentScale = if (node["fit"] == "cover") ContentScale.Crop else ContentScale.Fit,
			)
		}
		"spacer" -> {
			val size = node.number("size")?.toFloat()
			Spacer(
				when {
					size == null -> grow(GlanceModifier)
					parent == Parent.Row -> GlanceModifier.width(size.dp)
					else -> GlanceModifier.height(size.dp)
				},
			)
		}
		"progress" -> LinearProgressIndicator(
			progress = (node.number("v") ?: 0.0).toFloat().coerceIn(0f, 1f),
			modifier = (if (node["width"] == null) modifier.fillMaxWidth() else modifier)
				.let { if (node["height"] == null) it.height(6.dp) else it },
			color = color(node["color"]) ?: GlanceTheme.colors.primary,
			backgroundColor = color(node["track"]) ?: GlanceTheme.colors.secondaryContainer,
		)
		"timer" -> Timer(node, modifier)
	}
}

@Composable
private fun ColumnScope.InColumn(node: Map<*, *>) = Element(node, Parent.Column, { it.defaultWeight() })

@Composable
private fun RowScope.InRow(node: Map<*, *>) = Element(node, Parent.Row, { it.defaultWeight() })

@Composable
private fun textStyle(node: Map<*, *>) = TextStyle(
	color = color(node["color"]) ?: GlanceTheme.colors.onSurface,
	fontSize = (node.number("size") ?: 14.0).toFloat().sp,
	fontWeight = when (node["weight"]) {
		"medium" -> FontWeight.Medium
		"semibold", "bold" -> FontWeight.Bold
		else -> FontWeight.Normal
	},
	textAlign = when (node["align"]) {
		"center" -> TextAlign.Center
		"end" -> TextAlign.End
		else -> TextAlign.Start
	},
	fontFamily = if (node["design"] == "monospaced") FontFamily.Monospace else null,
)

/** Android counts it itself, in a `Chronometer`, which Glance has no element for. */
@Composable
private fun Timer(node: Map<*, *>, modifier: GlanceModifier) {
	val context = LocalContext.current
	val date = Template.date(node["v"]) ?: System.currentTimeMillis()
	val now = System.currentTimeMillis()
	val views = RemoteViews(context.packageName, R.layout.sveltynx_widget_timer).apply {
		setChronometer(R.id.sveltynx_timer, SystemClock.elapsedRealtime() + (date - now), null, true)
		setChronometerCountDown(R.id.sveltynx_timer, date > now)
		setTextViewTextSize(R.id.sveltynx_timer, TypedValue.COMPLEX_UNIT_SP, (node.number("size") ?: 14.0).toFloat())
		staticColor(context, node["color"])?.let { setTextColor(R.id.sveltynx_timer, it) }
	}
	AndroidRemoteViews(views, modifier)
}

/** A `Chronometer` takes one color, so this is the one for the phone's mode now. */
private fun staticColor(context: Context, value: Any?): Int? {
	val night = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
	val color = when (value) {
		null, "primary" -> if (night) Color.White else Color.Black
		"secondary" -> Color(0xFF8E8E93)
		is String -> named[value] ?: hex(value)
		is Map<*, *> -> ((if (night) value["dark"] else value["light"]) as? String)?.let { named[it] ?: hex(it) }
		else -> null
	} ?: return null
	return android.graphics.Color.argb(
		(color.alpha * 255).toInt(),
		(color.red * 255).toInt(),
		(color.green * 255).toInt(),
		(color.blue * 255).toInt(),
	)
}

/** A picture from a file, small enough for a widget, which Android sends to the launcher whole. */
private fun bitmap(uri: String?): Bitmap? {
	val path = uri?.let { Uri.parse(it) }?.takeIf { it.scheme == "file" || it.scheme == null }?.path ?: return null
	val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
	BitmapFactory.decodeFile(path, bounds)
	if (bounds.outWidth <= 0) return null
	var sample = 1
	while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 720) sample *= 2
	return BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample })
}
