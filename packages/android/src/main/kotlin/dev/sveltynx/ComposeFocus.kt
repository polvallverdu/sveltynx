package dev.sveltynx

import android.view.View
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Info
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import com.lynx.tasm.utils.ContextUtils
import kotlinx.coroutines.delay

// What has the focus of a TV's remote, in Compose: a little larger, with a ring, as Google's TV apps
// show it. Material only puts a faint layer over it, which cannot be seen from a sofa. The page's own
// controls have the same in the kit's `controls.css`.

/** The controls that get it, and the shape of their ring. Others keep Material's look. */
private val RINGS: Map<String, Shape> = mapOf(
	"Button" to CircleShape,
	"FilledTonalButton" to CircleShape,
	"OutlinedButton" to CircleShape,
	"ElevatedButton" to CircleShape,
	"TextButton" to CircleShape,
	"IconButton" to CircleShape,
	"Switch" to CircleShape,
	"Checkbox" to RoundedCornerShape(8.dp),
	"RadioButton" to RoundedCornerShape(12.dp),
	"AssistChip" to RoundedCornerShape(8.dp),
	"SuggestionChip" to RoundedCornerShape(8.dp),
	"FilterChip" to RoundedCornerShape(8.dp),
	"InputChip" to RoundedCornerShape(8.dp),
	"FloatingActionButton" to RoundedCornerShape(16.dp),
	"SmallFloatingActionButton" to RoundedCornerShape(12.dp),
	"LargeFloatingActionButton" to RoundedCornerShape(28.dp),
	"ExtendedFloatingActionButton" to RoundedCornerShape(16.dp),
	"ListItem" to RoundedCornerShape(12.dp),
	"ExposedDropdownMenuBox" to RoundedCornerShape(8.dp),
	"TextField" to RoundedCornerShape(4.dp),
	"OutlinedTextField" to RoundedCornerShape(4.dp),
	"SearchBar" to CircleShape,
	"Slider" to RoundedCornerShape(12.dp),
)

/** Wide ones, which would grow past what is around them. */
private val WIDE = setOf("TextField", "OutlinedTextField", "SearchBar", "Slider", "ListItem")

/** For a node of that kind, on a TV. Nothing anywhere else. One with a label is a whole row. */
@Composable
internal fun Modifier.tvFocusOf(kind: String, isRow: Boolean = false): Modifier {
	val shape = RINGS[kind] ?: return this
	return tvFocus(if (isRow) RoundedCornerShape(12.dp) else shape, grows = !isRow && kind !in WIDE)
}

@Composable
internal fun Modifier.tvFocus(shape: Shape, grows: Boolean = true): Modifier {
	if (!LocalContext.current.isTV) return this
	var focused by remember { mutableStateOf(false) }
	val scale by animateFloatAsState(if (focused && grows) 1.06f else 1f, label = "focus")
	val ring by animateDpAsState(if (focused) 3.dp else 0.dp, label = "ring")
	val color = MaterialTheme.colorScheme.onSurface
	return this
		.onFocusChanged { focused = it.isFocused || it.hasFocus }
		.graphicsLayer {
			scaleX = scale
			scaleY = scale
		}
		.then(if (ring > 0.dp) Modifier.border(ring, color, shape) else Modifier)
}

/**
 * A field or a slider, on a TV: the arrows go to what is around it. Compose lets only some remotes'
 * arrows out of a field, and a slider would take up and down for its value. On a TV the keyboard has
 * the arrows while it is open, and a field shows it when it is pressed, as on Google's TV apps.
 */
@Composable
internal fun Modifier.tvLeaves(isField: Boolean): Modifier {
	if (!LocalContext.current.isTV) return this
	val focus = LocalFocusManager.current
	val keyboard = LocalSoftwareKeyboardController.current
	val view = LocalView.current
	val inside = remember { booleanArrayOf(false) }
	return onFocusChanged { inside[0] = it.hasFocus }.onPreviewKeyEvent { event ->
		val (direction, toward) = when (event.key) {
			Key.DirectionUp -> FocusDirection.Up to View.FOCUS_UP
			Key.DirectionDown -> FocusDirection.Down to View.FOCUS_DOWN
			Key.DirectionLeft -> if (isField) FocusDirection.Left to View.FOCUS_LEFT else return@onPreviewKeyEvent false
			Key.DirectionRight -> if (isField) FocusDirection.Right to View.FOCUS_RIGHT else return@onPreviewKeyEvent false
			Key.DirectionCenter, Key.Enter, Key.NumPadEnter -> {
				if (isField && event.type == KeyEventType.KeyUp) keyboard?.show()
				return@onPreviewKeyEvent false
			}
			else -> return@onPreviewKeyEvent false
		}
		if (event.type != KeyEventType.KeyDown) return@onPreviewKeyEvent true
		focus.moveFocus(direction)
		// Nothing more there in Compose: on to the page's views.
		if (inside[0]) view.remote?.move(toward)
		true
	}
}

/**
 * On a TV, what gets the focus when it shows, such as the main button of a dialog: Compose would give
 * it to the dialog's words. Waits for its window, which a dialog opens after it composes.
 */
@Composable
internal fun Modifier.tvFirst(): Modifier {
	if (!LocalContext.current.isTV) return this
	val first = remember { FocusRequester() }
	LaunchedEffect(first) {
		repeat(10) {
			if (runCatching { first.requestFocus() }.getOrDefault(false)) return@LaunchedEffect
			delay(50)
		}
	}
	return focusRequester(first)
}

private val View.remote get() = (ContextUtils.getActivity(context) as? SveltynxActivity)?.remote

/**
 * `Tabs` on a TV: icons at the left edge, which open into a menu with the names while the remote is in
 * it, as Google's TV apps have their menu. The remote comes into it at the open tab. `expand` tells the
 * page, which makes room for it over the screens.
 */
@Composable
internal fun SideMenu(model: ComposeModel, modifier: Modifier) {
	val props = model.props
	var selected by chosen(props.number("selected")?.toInt() ?: 0)
	var open by remember { mutableStateOf(false) }
	val current = remember { FocusRequester() }
	val view = LocalView.current
	val colors = MaterialTheme.colorScheme
	val behind by animateColorAsState(if (open) colors.surface else Color.Transparent, label = "menu")
	Column(
		modifier
			.fillMaxHeight()
			.background(behind)
			.onFocusChanged {
				if (it.hasFocus == open) return@onFocusChanged
				open = it.hasFocus
				model.send("expand", mapOf("open" to open))
			}
			.focusProperties { onEnter = { current.requestFocus() } }
			.focusGroup()
			.padding(12.dp),
		verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically),
	) {
		props.maps("items").forEachIndexed { index, item ->
			var focused by remember { mutableStateOf(false) }
			val isCurrent = index == selected
			val ink = when {
				focused -> colors.surface
				isCurrent -> colors.onSurface
				else -> colors.onSurfaceVariant
			}
			Row(
				Modifier
					.fillMaxWidth()
					.then(if (isCurrent) Modifier.focusRequester(current) else Modifier)
					.onFocusChanged { focused = it.isFocused }
					.clip(CircleShape)
					.background(
						when {
							focused -> colors.onSurface
							isCurrent -> colors.surfaceContainerHighest
							else -> Color.Transparent
						},
					)
					.clickable(enabled = !item.flag("disabled")) {
						selected = index
						model.send("select", mapOf("index" to index))
						// On to the screen it shows, once it is there.
						view.postDelayed({ if (view.hasFocus()) view.remote?.intoPage() }, 150)
					}
					.padding(horizontal = 16.dp, vertical = 12.dp),
				verticalAlignment = Alignment.CenterVertically,
			) {
				Icon(iconOf(item) ?: Icons.Filled.Info, item.string("label"), Modifier.size(24.dp), tint = ink)
				if (open) item.string("label")?.let { Text(it, Modifier.padding(start = 16.dp), color = ink, maxLines = 1) }
			}
		}
	}
}
