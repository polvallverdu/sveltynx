package dev.sveltynx

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.selection.selectable
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.BasicAlertDialog
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DisplayMode
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.InputChip
import androidx.compose.material3.LargeFloatingActionButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.MultiChoiceSegmentedButtonRow
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.PlainTooltip
import androidx.compose.material3.RadioButton
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.SmallFloatingActionButton
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimeInput
import androidx.compose.material3.TimePicker
import androidx.compose.material3.TooltipAnchorPosition
import androidx.compose.material3.TooltipBox
import androidx.compose.material3.TooltipDefaults
import androidx.compose.material3.carousel.HorizontalMultiBrowseCarousel
import androidx.compose.material3.carousel.rememberCarouselState
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.material3.rememberTooltipState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.flow.drop

/*
 * More of Material 3: dialogs and sheets, the controls that choose, and the views that hold many
 * others. A dialog or a sheet is in a window of its own, so it takes no room in its host.
 */

/** The children the page gave a place, such as `trailing` in a list item. */
private fun ComposeModel.slot(name: String) = children.filter { it.props["placement"] == name }

/** The children without a place of their own. */
private val ComposeModel.body get() = children.filter { it.props["placement"] == null }

@Composable
private fun Nodes(models: List<ComposeModel>, scope: Any?) {
	for (child in models) key(child) { Node(child, scope) }
}

/** The words of a chip, a badge or a segment: its `label`, or what the page wrote inside it. */
private fun ComposeModel.label() = props.string("label") ?: text

/** A moment as the page gives it: milliseconds, which are too many for a float. */
private fun Map<*, *>.millis(key: String) = (this[key] as? Number)?.toLong()

@OptIn(
	ExperimentalMaterial3Api::class,
	ExperimentalLayoutApi::class,
	ExperimentalFoundationApi::class,
)
@Composable
internal fun More(model: ComposeModel, modifier: Modifier, enabled: Boolean, press: () -> Unit) {
	val props = model.props
	val dismiss = { model.send("dismiss", emptyMap()) }
	val leading: (@Composable () -> Unit)? = iconOf(props)?.let { image -> { Icon(image, null, Modifier.size(18.dp)) } }
	when (model.kind) {
		"AlertDialog" -> if (props.flag("visible", true)) {
			AlertDialog(
				onDismissRequest = dismiss,
				confirmButton = {
					props.string("confirmButtonText")?.let {
						TextButton(
							onClick = { model.send("press", mapOf("id" to "confirm")) },
							modifier = Modifier.tvFirst().tvFocus(CircleShape),
						) { Text(it) }
					}
				},
				modifier = modifier,
				dismissButton = props.string("dismissButtonText")?.let { words ->
					{
						TextButton(
							onClick = { model.send("press", mapOf("id" to "dismiss")) },
							modifier = Modifier.tvFocus(CircleShape),
						) { Text(words) }
					}
				},
				icon = iconOf(props)?.let { image -> { Icon(image, null) } },
				title = props.string("title")?.let { words -> { Text(words) } },
				text = when {
					model.children.isNotEmpty() -> ({ Column { Children(model, this) } })
					else -> (props.string("text") ?: model.text.ifEmpty { null })?.let { words -> { Text(words) } }
				},
			)
		}
		"BasicAlertDialog" -> if (props.flag("visible", true)) {
			BasicAlertDialog(onDismissRequest = dismiss, modifier = modifier) {
				Surface(shape = MaterialTheme.shapes.extraLarge, tonalElevation = 6.dp) {
					Column(Modifier.padding(24.dp)) { Children(model, this) }
				}
			}
		}
		"ModalBottomSheet" -> if (props.flag("visible", true)) {
			ModalBottomSheet(
				onDismissRequest = dismiss,
				modifier = modifier,
				sheetState = rememberModalBottomSheetState(props.flag("skipPartiallyExpanded")),
			) { Children(model, this) }
		}
		"RadioButton" -> {
			val selected = props.flag("selected")
			val words = props.string("label")
			if (words == null) {
				RadioButton(selected = selected, onClick = press, modifier = modifier, enabled = enabled)
			} else {
				// The whole row is the control, as Material's lists have it.
				Row(
					modifier.fillMaxWidth().selectable(selected, enabled, Role.RadioButton, onClick = press).padding(vertical = 12.dp),
					verticalAlignment = Alignment.CenterVertically,
				) {
					RadioButton(selected = selected, onClick = null, enabled = enabled)
					Text(words, Modifier.padding(start = 16.dp))
				}
			}
		}
		"AssistChip" -> AssistChip(press, { Text(model.label()) }, modifier, enabled, leadingIcon = leading)
		"SuggestionChip" -> SuggestionChip(press, { Text(model.label()) }, modifier, enabled, icon = leading)
		"FilterChip" -> FilterChip(props.flag("selected"), press, { Text(model.label()) }, modifier, enabled, leadingIcon = leading)
		"InputChip" -> InputChip(
			selected = props.flag("selected"),
			onClick = press,
			label = { Text(model.label()) },
			modifier = modifier,
			enabled = enabled,
			leadingIcon = leading,
			trailingIcon = if (props.flag("dismissible")) {
				{ Icon(Icons.Filled.Close, "Remove", Modifier.size(18.dp).clickable(onClick = dismiss)) }
			} else {
				null
			},
		)
		"SingleChoiceSegmentedButtonRow" -> SingleChoiceSegmentedButtonRow(modifier) {
			val count = model.children.size
			model.children.forEachIndexed { index, child ->
				key(child) {
					SegmentedButton(
						selected = child.props.flag("selected"),
						onClick = { child.send("press", emptyMap()) },
						shape = SegmentedButtonDefaults.itemShape(index, count),
						modifier = Modifier.tvFocus(SegmentedButtonDefaults.itemShape(index, count), grows = false),
						enabled = child.props.flag("enabled", true),
						label = { Text(child.label()) },
					)
				}
			}
		}
		"MultiChoiceSegmentedButtonRow" -> MultiChoiceSegmentedButtonRow(modifier) {
			val count = model.children.size
			model.children.forEachIndexed { index, child ->
				key(child) {
					SegmentedButton(
						checked = child.props.flag("selected"),
						onCheckedChange = { child.send("press", emptyMap()) },
						shape = SegmentedButtonDefaults.itemShape(index, count),
						modifier = Modifier.tvFocus(SegmentedButtonDefaults.itemShape(index, count), grows = false),
						enabled = child.props.flag("enabled", true),
						label = { Text(child.label()) },
					)
				}
			}
		}
		"ListItem" -> {
			val trailing = model.slot("trailing")
			val before = model.slot("leading")
			ListItem(
				headlineContent = { Text(props.string("headline") ?: model.text) },
				modifier = if (props.flag("clickable")) modifier.clickable(enabled, onClick = press) else modifier,
				overlineContent = props.string("overline")?.let { words -> { Text(words) } },
				supportingContent = props.string("supporting")?.let { words -> { Text(words) } },
				leadingContent = when {
					before.isNotEmpty() -> ({ Nodes(before, null) })
					else -> iconOf(props)?.let { image -> { Icon(image, null) } }
				},
				trailingContent = when {
					trailing.isNotEmpty() -> ({ Nodes(trailing, null) })
					else -> props.string("trailing")?.let { words -> { Text(words) } }
				},
			)
		}
		"Badge" -> Badge(modifier) { model.label().ifEmpty { null }?.let { Text(it) } }
		"BadgedBox" -> BadgedBox(
			badge = {
				if (props.flag("visible", true)) Badge { props.string("badge")?.ifEmpty { null }?.let { Text(it) } }
			},
			modifier = modifier,
		) { Children(model, this) }
		"FlowRow" -> FlowRow(
			modifier,
			acrossOf(props["horizontalArrangement"]),
			downOf(props["verticalArrangement"]),
		) { Children(model, this) }
		"LazyColumn" -> LazyColumn(
			modifier,
			verticalArrangement = downOf(props["verticalArrangement"]),
			horizontalAlignment = horizontalOf(props.string("horizontalAlignment")),
		) { items(model.children.toList()) { Node(it, null) } }
		"LazyRow" -> LazyRow(
			modifier.keepsDrags(),
			horizontalArrangement = acrossOf(props["horizontalArrangement"]),
			verticalAlignment = verticalOf(props.string("verticalAlignment")),
		) { items(model.children.toList()) { Node(it, null) } }
		"HorizontalPager" -> {
			val wanted = props.number("currentPage")?.toInt() ?: 0
			val state = rememberPagerState(wanted) { model.children.size }
			LaunchedEffect(state) {
				snapshotFlow { state.settledPage }.drop(1).collect { model.send("change", mapOf("value" to it)) }
			}
			LaunchedEffect(wanted) { if (wanted != state.currentPage) state.animateScrollToPage(wanted) }
			HorizontalPager(state, modifier.keepsDrags()) { page ->
				model.children.getOrNull(page)?.let { Node(it, null) }
			}
		}
		"Carousel" -> HorizontalMultiBrowseCarousel(
			state = rememberCarouselState { model.children.size },
			preferredItemWidth = props.dp("preferredItemWidth") ?: 186.dp,
			modifier = modifier.keepsDrags(),
			itemSpacing = props.dp("itemSpacing") ?: 8.dp,
		) { index ->
			Box(Modifier.maskClip(MaterialTheme.shapes.extraLarge)) {
				model.children.getOrNull(index)?.let { Node(it, null) }
			}
		}
		"Snackbar" -> Snackbar(
			modifier = modifier,
			action = props.string("actionLabel")?.let { words -> { TextButton(onClick = press) { Text(words) } } },
		) { Text(props.string("message") ?: model.text) }
		"Tooltip" -> TooltipBox(
			positionProvider = TooltipDefaults.rememberTooltipPositionProvider(TooltipAnchorPosition.Above),
			tooltip = { PlainTooltip { Text(props.string("text").orEmpty()) } },
			state = rememberTooltipState(),
			modifier = modifier,
		) { Children(model, null) }
		"ExposedDropdownMenuBox" -> Choice(model, modifier, enabled)
		"DatePicker" -> {
			val state = rememberDatePickerState(
				initialSelectedDateMillis = props.millis("value"),
				initialDisplayMode = if (props.string("variant") == "input") DisplayMode.Input else DisplayMode.Picker,
			)
			LaunchedEffect(state) {
				snapshotFlow { state.selectedDateMillis }.drop(1).collect { day ->
					if (day != null) model.send("change", mapOf("value" to day.toDouble()))
				}
			}
			DatePicker(state, modifier, showModeToggle = props.flag("showModeToggle", true))
		}
		"DatePickerDialog" -> if (props.flag("visible", true)) {
			val state = rememberDatePickerState(initialSelectedDateMillis = props.millis("value"))
			DatePickerDialog(
				onDismissRequest = dismiss,
				confirmButton = {
					TextButton(onClick = {
						state.selectedDateMillis?.let { model.send("change", mapOf("value" to it.toDouble())) }
					}) { Text(props.string("confirmButtonText") ?: "OK") }
				},
				dismissButton = { TextButton(onClick = dismiss) { Text(props.string("dismissButtonText") ?: "Cancel") } },
			) { DatePicker(state) }
		}
		"TimePicker" -> {
			val state = rememberTimePickerState(
				props.number("hour")?.toInt() ?: 0,
				props.number("minute")?.toInt() ?: 0,
				props.flag("is24Hour"),
			)
			LaunchedEffect(state) {
				snapshotFlow { state.hour to state.minute }.drop(1).collect { (hour, minute) ->
					model.send("change", mapOf("hour" to hour, "minute" to minute))
				}
			}
			if (props.string("variant") == "input") TimeInput(state, modifier) else TimePicker(state, modifier)
		}
		"PullToRefreshBox" -> PullToRefreshBox(
			isRefreshing = props.flag("isRefreshing"),
			onRefresh = { model.send("refresh", emptyMap()) },
			modifier = modifier,
		) { Children(model, this) }
		"SmallFloatingActionButton" -> SmallFloatingActionButton(onClick = press, modifier = modifier) {
			Icon(iconOf(props) ?: Icons.Filled.Add, props.string("contentDescription"))
		}
		"LargeFloatingActionButton" -> LargeFloatingActionButton(onClick = press, modifier = modifier) {
			Icon(iconOf(props) ?: Icons.Filled.Add, props.string("contentDescription"), Modifier.size(36.dp))
		}
		"ExtendedFloatingActionButton" -> ExtendedFloatingActionButton(
			text = { Text(model.label()) },
			icon = { Icon(iconOf(props) ?: Icons.Filled.Add, null) },
			onClick = press,
			modifier = modifier,
			expanded = props.flag("expanded", true),
		)
		else -> Unit
	}
}

/** A field that opens a list to choose one of its `options` from. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Choice(model: ComposeModel, modifier: Modifier, enabled: Boolean) {
	val props = model.props
	var expanded by remember { mutableStateOf(false) }
	val options = props.maps("options")
	val value = props.string("value")
	val shown = options.firstOrNull { it.string("value") == value }?.string("label") ?: value.orEmpty()
	ExposedDropdownMenuBox(expanded, { expanded = it && enabled }, modifier) {
		OutlinedTextField(
			value = shown,
			onValueChange = {},
			modifier = Modifier.menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
			enabled = enabled,
			readOnly = true,
			label = props.string("label")?.let { words -> { Text(words) } },
			trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded) },
		)
		ExposedDropdownMenu(expanded, { expanded = false }) {
			for (option in options) {
				DropdownMenuItem(
					modifier = Modifier.tvFocus(RectangleShape, grows = false),
					text = { Text(option.string("label") ?: option.string("value").orEmpty()) },
					onClick = {
						expanded = false
						model.send("change", mapOf("value" to option.string("value")))
					},
				)
			}
		}
	}
}
