package dev.sveltynx

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex

/* What the page sends is JSON: these read it, and turn the modifiers of a node into Compose's. */

internal fun Map<*, *>.number(key: String): Float? = (this[key] as? Number)?.toFloat()

internal fun Map<*, *>.dp(key: String): Dp? = number(key)?.dp

internal fun Map<*, *>.string(key: String): String? = this[key] as? String

internal fun Map<*, *>.flag(key: String, otherwise: Boolean = false): Boolean = this[key] as? Boolean ?: otherwise

internal fun Map<*, *>.map(key: String): Map<*, *>? = this[key] as? Map<*, *>

internal fun Map<*, *>.maps(key: String): List<Map<*, *>> =
	(this[key] as? List<*>)?.filterIsInstance<Map<*, *>>() ?: emptyList()

/** A CSS color, or the name of one of Material's roles, such as `primaryContainer`. */
internal fun ColorScheme.named(value: Any?): Color? {
	val text = value as? String ?: return null
	cssColor(text)?.let { return Color(it) }
	return when (text) {
		"primary" -> primary
		"onPrimary" -> onPrimary
		"primaryContainer" -> primaryContainer
		"onPrimaryContainer" -> onPrimaryContainer
		"inversePrimary" -> inversePrimary
		"secondary" -> secondary
		"onSecondary" -> onSecondary
		"secondaryContainer" -> secondaryContainer
		"onSecondaryContainer" -> onSecondaryContainer
		"tertiary" -> tertiary
		"onTertiary" -> onTertiary
		"tertiaryContainer" -> tertiaryContainer
		"onTertiaryContainer" -> onTertiaryContainer
		"error" -> error
		"onError" -> onError
		"errorContainer" -> errorContainer
		"onErrorContainer" -> onErrorContainer
		"background" -> background
		"onBackground" -> onBackground
		"surface" -> surface
		"onSurface" -> onSurface
		"surfaceVariant" -> surfaceVariant
		"onSurfaceVariant" -> onSurfaceVariant
		"surfaceDim" -> surfaceDim
		"surfaceBright" -> surfaceBright
		"surfaceContainerLowest" -> surfaceContainerLowest
		"surfaceContainerLow" -> surfaceContainerLow
		"surfaceContainer" -> surfaceContainer
		"surfaceContainerHigh" -> surfaceContainerHigh
		"surfaceContainerHighest" -> surfaceContainerHighest
		"inverseSurface" -> inverseSurface
		"inverseOnSurface" -> inverseOnSurface
		"outline" -> outline
		"outlineVariant" -> outlineVariant
		"scrim" -> scrim
		"transparent" -> Color.Transparent
		else -> null
	}
}

/** `circle`, `rectangle`, or rounded corners: `{ radius }` or one for each corner. */
internal fun shapeOf(value: Any?): Shape? = when (value) {
	"circle", "pill" -> CircleShape
	"rectangle" -> RectangleShape
	is Number -> RoundedCornerShape(value.toFloat().dp)
	is Map<*, *> -> when (value.string("type")) {
		"circle", "pill" -> CircleShape
		"rectangle" -> RectangleShape
		else -> {
			val all = value.dp("radius") ?: 0.dp
			RoundedCornerShape(
				topStart = value.dp("topStart") ?: all,
				topEnd = value.dp("topEnd") ?: all,
				bottomEnd = value.dp("bottomEnd") ?: all,
				bottomStart = value.dp("bottomStart") ?: all,
			)
		}
	}
	else -> null
}

internal fun alignmentOf(name: String?): Alignment = when (name) {
	"topCenter" -> Alignment.TopCenter
	"topEnd" -> Alignment.TopEnd
	"centerStart" -> Alignment.CenterStart
	"center" -> Alignment.Center
	"centerEnd" -> Alignment.CenterEnd
	"bottomStart" -> Alignment.BottomStart
	"bottomCenter" -> Alignment.BottomCenter
	"bottomEnd" -> Alignment.BottomEnd
	else -> Alignment.TopStart
}

internal fun verticalOf(name: String?): Alignment.Vertical = when (name) {
	"center" -> Alignment.CenterVertically
	"bottom" -> Alignment.Bottom
	else -> Alignment.Top
}

internal fun horizontalOf(name: String?): Alignment.Horizontal = when (name) {
	"center" -> Alignment.CenterHorizontally
	"end" -> Alignment.End
	else -> Alignment.Start
}

/** `start`, `center`, `spaceBetween` and the others, or `{ spacedBy }`. */
internal fun acrossOf(value: Any?): Arrangement.Horizontal = when (value) {
	is Map<*, *> -> Arrangement.spacedBy((value.number("spacedBy") ?: 0f).dp)
	"end" -> Arrangement.End
	"center" -> Arrangement.Center
	"spaceBetween" -> Arrangement.SpaceBetween
	"spaceAround" -> Arrangement.SpaceAround
	"spaceEvenly" -> Arrangement.SpaceEvenly
	else -> Arrangement.Start
}

internal fun downOf(value: Any?): Arrangement.Vertical = when (value) {
	is Map<*, *> -> Arrangement.spacedBy((value.number("spacedBy") ?: 0f).dp)
	"bottom" -> Arrangement.Bottom
	"center" -> Arrangement.Center
	"spaceBetween" -> Arrangement.SpaceBetween
	"spaceAround" -> Arrangement.SpaceAround
	"spaceEvenly" -> Arrangement.SpaceEvenly
	else -> Arrangement.Top
}

/**
 * The modifiers of a node, in the order the page gave them. [scope] is the `Row`, `Column` or `Box`
 * around it, which `weight` and `align` belong to.
 */
@Composable
internal fun applied(model: ComposeModel, scope: Any?): Modifier {
	val colors = MaterialTheme.colorScheme
	return model.modifiers.fold(Modifier as Modifier) { modifier, it ->
		when (it.string("type")) {
			"padding" -> it.number("all")?.let { all -> modifier.padding(all.dp) } ?: modifier.padding(
				start = it.dp("start") ?: it.dp("horizontal") ?: 0.dp,
				top = it.dp("top") ?: it.dp("vertical") ?: 0.dp,
				end = it.dp("end") ?: it.dp("horizontal") ?: 0.dp,
				bottom = it.dp("bottom") ?: it.dp("vertical") ?: 0.dp,
			)
			"size" -> modifier.size(it.dp("width") ?: Dp.Unspecified, it.dp("height") ?: Dp.Unspecified)
			"width" -> modifier.width(it.dp("value") ?: Dp.Unspecified)
			"height" -> modifier.height(it.dp("value") ?: Dp.Unspecified)
			"fillMaxWidth" -> modifier.fillMaxWidth(it.number("fraction") ?: 1f)
			"fillMaxHeight" -> modifier.fillMaxHeight(it.number("fraction") ?: 1f)
			"fillMaxSize" -> modifier.fillMaxSize(it.number("fraction") ?: 1f)
			"wrapContentWidth" -> modifier.wrapContentWidth(horizontalOf(it.string("alignment") ?: "center"))
			"wrapContentHeight" -> modifier.wrapContentHeight(verticalOf(it.string("alignment") ?: "center"))
			"defaultMinSize" -> modifier.defaultMinSize(
				it.dp("minWidth") ?: Dp.Unspecified,
				it.dp("minHeight") ?: Dp.Unspecified,
			)
			"weight" -> {
				val weight = it.number("value") ?: 1f
				val fill = it.flag("fill", true)
				when (scope) {
					is RowScope -> with(scope) { modifier.weight(weight, fill) }
					is ColumnScope -> with(scope) { modifier.weight(weight, fill) }
					else -> modifier
				}
			}
			"align" -> {
				val name = it.string("alignment")
				when (scope) {
					is RowScope -> with(scope) { modifier.align(verticalOf(name)) }
					is ColumnScope -> with(scope) { modifier.align(horizontalOf(name)) }
					is BoxScope -> with(scope) { modifier.align(alignmentOf(name)) }
					else -> modifier
				}
			}
			"background" -> modifier.background(
				colors.named(it["color"]) ?: Color.Transparent,
				shapeOf(it["shape"]) ?: RectangleShape,
			)
			"border" -> modifier.border(
				BorderStroke((it.number("width") ?: 1f).dp, colors.named(it["color"]) ?: colors.outline),
				shapeOf(it["shape"]) ?: RectangleShape,
			)
			"clip" -> modifier.clip(shapeOf(it["shape"]) ?: RectangleShape)
			"shadow" -> modifier.shadow((it.number("elevation") ?: 0f).dp, shapeOf(it["shape"]) ?: RectangleShape)
			"alpha" -> modifier.alpha(it.number("value") ?: 1f)
			"rotate" -> modifier.rotate(it.number("degrees") ?: 0f)
			"offset" -> modifier.offset(it.dp("x") ?: 0.dp, it.dp("y") ?: 0.dp)
			"zIndex" -> modifier.zIndex(it.number("value") ?: 0f)
			"clickable" -> {
				val id = it["id"]
				modifier.clickable(enabled = it.flag("enabled", true)) { model.send("modifier", mapOf("id" to id)) }
			}
			"testTag" -> modifier.testTag(it.string("tag").orEmpty())
			"semantics" -> {
				val words = it.string("contentDescription").orEmpty()
				modifier.semantics { contentDescription = words }
			}
			else -> modifier
		}
	}
}
