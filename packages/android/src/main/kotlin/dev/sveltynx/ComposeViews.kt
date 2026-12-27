package dev.sveltynx

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ElevatedButton
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeTopAppBar
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.OutlinedIconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/* The composables that a `native-compose-node` can be. Each is Material 3's own, with its props. */

/** With a label, these are a row with the words in it. */
private val ROWS = setOf("Switch", "Checkbox", "RadioButton")

/** A menu's anchor opens it: the buttons inside a `DropdownMenu` call this when they are pressed. */
private val LocalOpener = compositionLocalOf<(() -> Unit)?> { null }

@Composable
internal fun Children(model: ComposeModel, scope: Any?) {
	for (child in model.children) key(child) { Node(child, scope) }
}

/** The words of a button, or the views the page put in it. */
@Composable
internal fun Content(model: ComposeModel, scope: Any?) {
	if (model.children.isEmpty()) {
		Text(model.props.string("label") ?: model.text)
	} else {
		Children(model, scope)
	}
}

@Composable
internal fun color(value: Any?): Color? = MaterialTheme.colorScheme.named(value)

@Composable
internal fun Node(model: ComposeModel, scope: Any?) {
	val props = model.props
	val modifier = applied(model, scope).tvFocusOf(model.kind, isRow = model.props.string("label") != null && model.kind in ROWS)
	val enabled = props.flag("enabled", true)
	val opener = LocalOpener.current
	val press = {
		opener?.invoke()
		model.send("press", emptyMap())
	}
	when (model.kind) {
		"Row" -> Row(modifier, acrossOf(props["horizontalArrangement"]), verticalOf(props.string("verticalAlignment"))) {
			Children(model, this)
		}
		"Column" -> Column(modifier, downOf(props["verticalArrangement"]), horizontalOf(props.string("horizontalAlignment"))) {
			Children(model, this)
		}
		"Box" -> Box(modifier, alignmentOf(props.string("contentAlignment"))) { Children(model, this) }
		"Spacer" -> Spacer(modifier)
		"HorizontalDivider" -> HorizontalDivider(modifier)
		"VerticalDivider" -> VerticalDivider(modifier)
		"Surface" -> Surface(
			modifier = modifier,
			shape = shapeOf(props["shape"]) ?: RectangleShape,
			color = color(props["color"]) ?: MaterialTheme.colorScheme.surface,
			tonalElevation = (props.number("tonalElevation") ?: 0f).dp,
			shadowElevation = (props.number("shadowElevation") ?: 0f).dp,
		) { Column { Children(model, this) } }
		"Card" -> Card(modifier) { Children(model, this) }
		"ElevatedCard" -> ElevatedCard(modifier) { Children(model, this) }
		"OutlinedCard" -> OutlinedCard(modifier) { Children(model, this) }
		"Text" -> Words(model, modifier)
		"Icon" -> Icon(
			imageVector = iconOf(props) ?: Icons.Filled.Info,
			contentDescription = props.string("contentDescription"),
			modifier = props.dp("size")?.let { modifier.size(it) } ?: modifier,
			tint = color(props["tint"]) ?: LocalContentColor.current,
		)
		"Button" -> Button(
			onClick = press,
			modifier = modifier,
			enabled = enabled,
			shape = shapeOf(props["shape"]) ?: ButtonDefaults.shape,
			colors = props.map("colors")?.let {
				ButtonDefaults.buttonColors(
					containerColor = color(it["containerColor"]) ?: Color.Unspecified,
					contentColor = color(it["contentColor"]) ?: Color.Unspecified,
				)
			} ?: ButtonDefaults.buttonColors(),
		) { Content(model, this) }
		"FilledTonalButton" -> FilledTonalButton(
			onClick = press,
			modifier = modifier,
			enabled = enabled,
			shape = shapeOf(props["shape"]) ?: ButtonDefaults.filledTonalShape,
		) { Content(model, this) }
		"OutlinedButton" -> OutlinedButton(
			onClick = press,
			modifier = modifier,
			enabled = enabled,
			shape = shapeOf(props["shape"]) ?: ButtonDefaults.outlinedShape,
		) { Content(model, this) }
		"ElevatedButton" -> ElevatedButton(
			onClick = press,
			modifier = modifier,
			enabled = enabled,
			shape = shapeOf(props["shape"]) ?: ButtonDefaults.elevatedShape,
		) { Content(model, this) }
		"TextButton" -> TextButton(
			onClick = press,
			modifier = modifier,
			enabled = enabled,
			shape = shapeOf(props["shape"]) ?: ButtonDefaults.textShape,
		) { Content(model, this) }
		"IconButton" -> {
			val content = @Composable {
				if (model.children.isEmpty()) {
					Icon(iconOf(props) ?: Icons.Filled.Info, props.string("contentDescription"))
				} else {
					Children(model, null)
				}
			}
			when (props.string("variant")) {
				"filled" -> FilledIconButton(press, modifier, enabled) { content() }
				"tonal" -> FilledTonalIconButton(press, modifier, enabled) { content() }
				"outlined" -> OutlinedIconButton(press, modifier, enabled) { content() }
				else -> IconButton(press, modifier, enabled) { content() }
			}
		}
		"FloatingActionButton" -> FloatingActionButton(onClick = press, modifier = modifier) {
			if (model.children.isEmpty()) {
				Icon(iconOf(props) ?: Icons.Filled.Add, props.string("contentDescription"))
			} else {
				Children(model, null)
			}
		}
		"Switch" -> Toggle(model, modifier, enabled, switch = true)
		"Checkbox" -> Toggle(model, modifier, enabled, switch = false)
		"Slider" -> Slide(model, modifier, enabled)
		"LinearProgressIndicator" -> {
			val ink = color(props["color"]) ?: MaterialTheme.colorScheme.primary
			val track = color(props["trackColor"]) ?: MaterialTheme.colorScheme.secondaryContainer
			val progress = props.number("progress")
			if (progress == null) {
				LinearProgressIndicator(modifier = modifier, color = ink, trackColor = track)
			} else {
				LinearProgressIndicator(progress = { progress }, modifier = modifier, color = ink, trackColor = track)
			}
		}
		"CircularProgressIndicator" -> {
			val ink = color(props["color"]) ?: MaterialTheme.colorScheme.primary
			val sized = props.dp("size")?.let { modifier.size(it) } ?: modifier
			val stroke = (props.number("strokeWidth") ?: 4f).dp
			val progress = props.number("progress")
			if (progress == null) {
				CircularProgressIndicator(modifier = sized, color = ink, strokeWidth = stroke)
			} else {
				CircularProgressIndicator(
					progress = { progress },
					modifier = sized,
					color = ink,
					strokeWidth = stroke,
					trackColor = color(props["trackColor"]) ?: MaterialTheme.colorScheme.secondaryContainer,
				)
			}
		}
		"TextField", "OutlinedTextField" -> Field(model, modifier, enabled)
		"SearchBar" -> Search(model, modifier)
		"DropdownMenu" -> Menu(model, modifier)
		"NavigationBar" -> Tabs(model, modifier)
		"NavigationRail" -> Rail(model, modifier)
		"TopAppBar" -> Bar(model, modifier)
		else -> More(model, modifier, enabled, press)
	}
}

private val STYLES: Map<String, @Composable () -> TextStyle> = mapOf(
	"displayLarge" to { MaterialTheme.typography.displayLarge },
	"displayMedium" to { MaterialTheme.typography.displayMedium },
	"displaySmall" to { MaterialTheme.typography.displaySmall },
	"headlineLarge" to { MaterialTheme.typography.headlineLarge },
	"headlineMedium" to { MaterialTheme.typography.headlineMedium },
	"headlineSmall" to { MaterialTheme.typography.headlineSmall },
	"titleLarge" to { MaterialTheme.typography.titleLarge },
	"titleMedium" to { MaterialTheme.typography.titleMedium },
	"titleSmall" to { MaterialTheme.typography.titleSmall },
	"bodyLarge" to { MaterialTheme.typography.bodyLarge },
	"bodyMedium" to { MaterialTheme.typography.bodyMedium },
	"bodySmall" to { MaterialTheme.typography.bodySmall },
	"labelLarge" to { MaterialTheme.typography.labelLarge },
	"labelMedium" to { MaterialTheme.typography.labelMedium },
	"labelSmall" to { MaterialTheme.typography.labelSmall },
)

private fun weightOf(value: Any?): FontWeight? = when (value) {
	is Number -> FontWeight(value.toInt().coerceIn(1, 1000))
	"normal" -> FontWeight.Normal
	"medium" -> FontWeight.Medium
	"semibold" -> FontWeight.SemiBold
	"bold" -> FontWeight.Bold
	else -> null
}

@Composable
private fun Words(model: ComposeModel, modifier: Modifier) {
	val props = model.props
	Text(
		text = props.string("text") ?: model.text,
		modifier = modifier,
		color = color(props["color"]) ?: Color.Unspecified,
		fontSize = props.number("fontSize")?.sp ?: TextUnit.Unspecified,
		fontWeight = weightOf(props["fontWeight"]),
		letterSpacing = props.number("letterSpacing")?.sp ?: TextUnit.Unspecified,
		lineHeight = props.number("lineHeight")?.sp ?: TextUnit.Unspecified,
		textAlign = when (props.string("textAlign")) {
			"center" -> TextAlign.Center
			"end", "right" -> TextAlign.End
			"start", "left" -> TextAlign.Start
			else -> null
		},
		overflow = TextOverflow.Ellipsis,
		maxLines = props.number("maxLines")?.toInt() ?: Int.MAX_VALUE,
		style = STYLES[props.string("style")]?.invoke() ?: LocalTextStyle.current,
	)
}

private val NAMED: Map<String, ImageVector> by lazy {
	mapOf(
		"arrowBack" to Icons.AutoMirrored.Filled.ArrowBack,
		"arrowForward" to Icons.AutoMirrored.Filled.ArrowForward,
		"list" to Icons.AutoMirrored.Filled.List,
		"send" to Icons.AutoMirrored.Filled.Send,
		"accountCircle" to Icons.Filled.AccountCircle,
		"add" to Icons.Filled.Add,
		"check" to Icons.Filled.Check,
		"close" to Icons.Filled.Close,
		"delete" to Icons.Filled.Delete,
		"edit" to Icons.Filled.Edit,
		"favorite" to Icons.Filled.Favorite,
		"home" to Icons.Filled.Home,
		"info" to Icons.Filled.Info,
		"keyboardArrowDown" to Icons.Filled.KeyboardArrowDown,
		"keyboardArrowUp" to Icons.Filled.KeyboardArrowUp,
		"lock" to Icons.Filled.Lock,
		"menu" to Icons.Filled.Menu,
		"moreVert" to Icons.Filled.MoreVert,
		"notifications" to Icons.Filled.Notifications,
		"person" to Icons.Filled.Person,
		"refresh" to Icons.Filled.Refresh,
		"search" to Icons.Filled.Search,
		"settings" to Icons.Filled.Settings,
		"share" to Icons.Filled.Share,
		"star" to Icons.Filled.Star,
		"warning" to Icons.Filled.Warning,
	)
}

private val DRAWN = HashMap<String, ImageVector>()

/**
 * An icon of Material's by its `name`, or one the page draws: `path` is one path or a list of them on a
 * 24 by 24 grid, drawn as lines, or filled in with `filled`.
 */
internal fun iconOf(spec: Map<*, *>): ImageVector? {
	spec.string("name")?.let { name -> NAMED[name]?.let { return it } }
	val paths = when (val path = spec["path"] ?: spec["icon"]) {
		is String -> listOf(path)
		is List<*> -> path.filterIsInstance<String>()
		else -> return null
	}
	val filled = spec.flag("filled")
	return DRAWN.getOrPut("$filled $paths") {
		val ink = SolidColor(Color.Black)
		ImageVector.Builder(defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = 24f, viewportHeight = 24f).apply {
			for (path in paths) {
				addPath(
					pathData = addPathNodes(path),
					fill = if (filled) ink else null,
					stroke = if (filled) null else ink,
					strokeLineWidth = 2f,
					strokeLineCap = StrokeCap.Round,
					strokeLineJoin = StrokeJoin.Round,
				)
			}
		}.build()
	}
}

/**
 * What the user chose shows at once, and the page hears of it. The page's own value wins when it
 * says otherwise.
 */
@Composable
internal fun <T> chosen(given: T): MutableState<T> = remember(given) { mutableStateOf(given) }

@Composable
private fun Toggle(model: ComposeModel, modifier: Modifier, enabled: Boolean, switch: Boolean) {
	val props = model.props
	var checked by chosen(props.flag("checked"))
	val change = { next: Boolean ->
		checked = next
		model.send("change", mapOf("value" to next))
	}
	val label = props.string("label")
	if (label == null) {
		if (switch) Switch(checked, change, modifier, enabled = enabled) else Checkbox(checked, change, modifier, enabled = enabled)
		return
	}
	// The whole row is the control, as Material's lists have it.
	Row(
		modifier
			.defaultMinSize(minHeight = 48.dp)
			.toggleable(value = checked, enabled = enabled, role = if (switch) Role.Switch else Role.Checkbox, onValueChange = change),
		verticalAlignment = Alignment.CenterVertically,
	) {
		if (switch) {
			Text(label, Modifier.weight(1f).padding(end = 16.dp))
			Switch(checked, null, enabled = enabled)
		} else {
			Checkbox(checked, null, enabled = enabled)
			Text(label, Modifier.padding(start = 12.dp))
		}
	}
}

@Composable
private fun Slide(model: ComposeModel, modifier: Modifier, enabled: Boolean) {
	val props = model.props
	var value by chosen(props.number("value") ?: 0f)
	Slider(
		value = value,
		onValueChange = {
			value = it
			model.send("change", mapOf("value" to it.toDouble()))
		},
		modifier = modifier.keepsDrags().tvLeaves(isField = false),
		enabled = enabled,
		valueRange = (props.number("min") ?: 0f)..(props.number("max") ?: 1f),
		steps = props.number("steps")?.toInt() ?: 0,
		onValueChangeFinished = { model.send("commit", mapOf("value" to value.toDouble())) },
	)
}

/** Tells what is around the host, a drawer or a pager, that a drag from here is not theirs. */
@Composable
internal fun Modifier.keepsDrags(): Modifier {
	val view = LocalView.current
	return pointerInput(view) {
		awaitEachGesture {
			awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
			view.parent?.requestDisallowInterceptTouchEvent(true)
		}
	}
}

/** What is typed shows at once. The page answers each change with the same words, which are let by. */
private class Typed(first: String) {
	var text by mutableStateOf(first)
	val sent = ArrayDeque<String>()
}

@Composable
private fun typed(model: ComposeModel): Pair<String, (String) -> Unit> {
	val given = model.props.string("value").orEmpty()
	val typed = remember { Typed(given) }
	LaunchedEffect(given) {
		val echo = typed.sent.indexOf(given)
		if (echo >= 0) {
			repeat(echo + 1) { typed.sent.removeFirst() }
		} else if (given != typed.text) {
			typed.sent.clear()
			typed.text = given
		}
	}
	return typed.text to { next ->
		if (next != typed.text) {
			typed.text = next
			typed.sent.addLast(next)
			model.send("change", mapOf("value" to next))
		}
	}
}

private fun keyboard(props: Map<*, *>, action: ImeAction) = KeyboardOptions(
	keyboardType = when (props.string("keyboardType")) {
		"number" -> KeyboardType.Number
		"decimal" -> KeyboardType.Decimal
		"email" -> KeyboardType.Email
		"phone" -> KeyboardType.Phone
		"uri" -> KeyboardType.Uri
		"password" -> KeyboardType.Password
		else -> KeyboardType.Text
	},
	imeAction = action,
)

@Composable
private fun Field(model: ComposeModel, modifier: Modifier, enabled: Boolean) {
	val props = model.props
	val (text, change) = typed(model)
	val single = props.flag("singleLine", true)
	val label: (@Composable () -> Unit)? = props.string("label")?.let { { Text(it) } }
	val placeholder: (@Composable () -> Unit)? = props.string("placeholder")?.let { { Text(it) } }
	val leading: (@Composable () -> Unit)? = props.map("leadingIcon")?.let(::iconOf)?.let { { Icon(it, null) } }
	val shown = if (props.flag("secure")) PasswordVisualTransformation() else VisualTransformation.None
	val options = keyboard(props, if (single) ImeAction.Done else ImeAction.Default)
	val actions = KeyboardActions(onDone = { model.send("commit", mapOf("value" to text)) })
	if (model.kind == "TextField") {
		TextField(
			value = text,
			onValueChange = change,
			modifier = modifier.tvLeaves(isField = true),
			enabled = enabled,
			label = label,
			placeholder = placeholder,
			leadingIcon = leading,
			visualTransformation = shown,
			keyboardOptions = options,
			keyboardActions = actions,
			singleLine = single,
		)
	} else {
		OutlinedTextField(
			value = text,
			onValueChange = change,
			modifier = modifier.tvLeaves(isField = true),
			enabled = enabled,
			label = label,
			placeholder = placeholder,
			leadingIcon = leading,
			visualTransformation = shown,
			keyboardOptions = options,
			keyboardActions = actions,
			singleLine = single,
		)
	}
}

/** Material's search bar: a pill with the search icon, the words, and a button that clears them. */
@Composable
private fun Search(model: ComposeModel, modifier: Modifier) {
	val props = model.props
	val (text, change) = typed(model)
	val colors = MaterialTheme.colorScheme
	Surface(
		modifier = modifier.fillMaxWidth().height(56.dp),
		shape = CircleShape,
		color = color(props["containerColor"]) ?: colors.surfaceContainerHigh,
	) {
		Row(Modifier.padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
			Box(Modifier.size(48.dp), Alignment.Center) {
				Icon(Icons.Filled.Search, null, tint = colors.onSurface)
			}
			BasicTextField(
				value = text,
				onValueChange = change,
				modifier = Modifier.weight(1f).tvLeaves(isField = true),
				textStyle = MaterialTheme.typography.bodyLarge.copy(color = colors.onSurface),
				singleLine = true,
				cursorBrush = SolidColor(colors.primary),
				keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
				keyboardActions = KeyboardActions(onSearch = { model.send("commit", mapOf("value" to text)) }),
				decorationBox = { field ->
					Box(contentAlignment = Alignment.CenterStart) {
						if (text.isEmpty()) {
							Text(props.string("placeholder").orEmpty(), color = colors.onSurfaceVariant, maxLines = 1)
						}
						field()
					}
				},
			)
			if (text.isNotEmpty()) {
				IconButton(onClick = { change("") }) {
					Icon(Icons.Filled.Close, props.string("clearLabel") ?: "Clear", tint = colors.onSurfaceVariant)
				}
			} else {
				Spacer(Modifier.width(12.dp))
			}
		}
	}
}

/** The rows of a menu: `{ id, label, icon, enabled, destructive }`. */
@Composable
private fun Entries(entries: List<Map<*, *>>, model: ComposeModel, close: () -> Unit) {
	for (entry in entries) {
		val ink = if (entry.flag("destructive")) MaterialTheme.colorScheme.error else Color.Unspecified
		DropdownMenuItem(
			modifier = Modifier.tvFocus(RectangleShape, grows = false),
			text = { Text(entry.string("label").orEmpty(), color = ink) },
			onClick = {
				close()
				model.send("select", mapOf("id" to entry["id"]))
			},
			leadingIcon = iconOf(entry)?.let { { Icon(it, null) } },
			enabled = !entry.flag("disabled") && entry.flag("enabled", true),
		)
	}
}

/** Its children are what opens it: a button among them does when it is pressed. */
@Composable
private fun Menu(model: ComposeModel, modifier: Modifier) {
	var open by remember { mutableStateOf(false) }
	Box(modifier) {
		CompositionLocalProvider(LocalOpener provides { open = true }) { Children(model, this) }
		DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
			Entries(model.props.maps("items"), model) { open = false }
		}
	}
}

@Composable
private fun Tabs(model: ComposeModel, modifier: Modifier) {
	val props = model.props
	var selected by chosen(props.number("selected")?.toInt() ?: 0)
	NavigationBar(
		modifier = modifier,
		containerColor = color(props["containerColor"]) ?: MaterialTheme.colorScheme.surfaceContainer,
		// The page keeps clear of the system's bars itself.
		windowInsets = WindowInsets(0, 0, 0, 0),
	) {
		props.maps("items").forEachIndexed { index, item ->
			NavigationBarItem(
				selected = index == selected,
				onClick = {
					selected = index
					model.send("select", mapOf("index" to index))
				},
				icon = { Icon(iconOf(item) ?: Icons.Filled.Info, null) },
				label = item.string("label")?.let { { Text(it, maxLines = 1) } },
				enabled = !item.flag("disabled"),
			)
		}
	}
}

/** The tabs at the side of a wide window. */
@Composable
private fun Rail(model: ComposeModel, modifier: Modifier) {
	val props = model.props
	if (props.flag("expands")) return SideMenu(model, modifier)
	var selected by chosen(props.number("selected")?.toInt() ?: 0)
	NavigationRail(
		modifier = modifier,
		containerColor = color(props["containerColor"]) ?: MaterialTheme.colorScheme.surface,
		windowInsets = WindowInsets(0, 0, 0, 0),
	) {
		props.maps("items").forEachIndexed { index, item ->
			NavigationRailItem(
				selected = index == selected,
				onClick = {
					selected = index
					model.send("select", mapOf("index" to index))
				},
				icon = { Icon(iconOf(item) ?: Icons.Filled.Info, null) },
				label = item.string("label")?.let { { Text(it, maxLines = 1) } },
				enabled = !item.flag("disabled"),
			)
		}
	}
}

/** A round button of a bar. One that floats over a map or a photo has a surface of its own. */
@Composable
private fun RoundButton(floats: Boolean, enabled: Boolean, press: () -> Unit, icon: @Composable () -> Unit) =
	if (floats) {
		FilledTonalIconButton(press, Modifier.tvFocus(CircleShape), enabled = enabled, content = icon)
	} else {
		IconButton(press, Modifier.tvFocus(CircleShape), enabled = enabled, content = icon)
	}

/** A button of the bar at the top: an icon, or else its label. With a `menu`, it opens that. */
@Composable
private fun BarItem(item: Map<*, *>, model: ComposeModel, floats: Boolean) {
	var open by remember { mutableStateOf(false) }
	val menu = item.maps("menu")
	val press = {
		if (menu.isEmpty()) model.send("press", mapOf("id" to item["id"])) else open = true
	}
	val enabled = !item.flag("disabled")
	Box {
		// A menu without an icon of its own is Material's three dots.
		val icon = iconOf(item) ?: Icons.Filled.MoreVert.takeIf { menu.isNotEmpty() }
		if (icon != null) {
			RoundButton(floats, enabled, press) { Icon(icon, item.string("label")) }
		} else if (floats) {
			FilledTonalButton(onClick = press, modifier = Modifier.tvFocus(CircleShape), enabled = enabled) {
				Text(item.string("label").orEmpty())
			}
		} else {
			TextButton(onClick = press, modifier = Modifier.tvFocus(CircleShape), enabled = enabled) {
				Text(item.string("label").orEmpty())
			}
		}
		DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
			for (entry in menu) {
				DropdownMenuItem(
					modifier = Modifier.tvFocus(RectangleShape, grows = false),
					text = {
						Text(
							entry.string("label").orEmpty(),
							color = if (entry.flag("destructive")) MaterialTheme.colorScheme.error else Color.Unspecified,
						)
					},
					onClick = {
						open = false
						model.send("press", mapOf("id" to entry["id"]))
					},
					leadingIcon = iconOf(entry)?.let { { Icon(it, null) } },
					enabled = !entry.flag("disabled"),
				)
			}
		}
	}
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Bar(model: ComposeModel, modifier: Modifier) {
	val props = model.props
	val container = color(props["containerColor"]) ?: Color.Transparent
	val colors = TopAppBarDefaults.topAppBarColors(containerColor = container, scrolledContainerColor = container)
	val floats = props.flag("transparent")
	val title = @Composable {
		Text(props.string("title").orEmpty(), Modifier.semantics { heading() }, maxLines = 1, overflow = TextOverflow.Ellipsis)
	}
	val leading = @Composable {
		Row(verticalAlignment = Alignment.CenterVertically) {
			if (props.flag("back")) {
				RoundButton(floats, true, { model.send("back", emptyMap()) }) {
					Icon(Icons.AutoMirrored.Filled.ArrowBack, props.string("backLabel") ?: "Back")
				}
			}
			for (item in props.maps("leadingItems")) BarItem(item, model, floats)
		}
	}
	val actions: @Composable RowScope.() -> Unit = { for (item in props.maps("items")) BarItem(item, model, floats) }
	// The page keeps clear of the status bar itself.
	val insets = WindowInsets(0, 0, 0, 0)
	if (floats) {
		// Material's bar keeps every touch. This one leaves those between its buttons to what is under it.
		Row(modifier.fillMaxWidth().height(64.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
			leading()
			Spacer(Modifier.weight(1f))
			actions()
		}
	} else if (props.flag("large")) {
		LargeTopAppBar(
			title = title,
			modifier = modifier,
			navigationIcon = leading,
			actions = actions,
			windowInsets = insets,
			colors = colors,
		)
	} else {
		TopAppBar(
			title = title,
			modifier = modifier,
			navigationIcon = leading,
			actions = actions,
			windowInsets = insets,
			colors = colors,
		)
	}
}
