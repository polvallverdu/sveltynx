package dev.sveltynx

import android.content.Context
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.FrameLayout
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.constrainWidth
import com.lynx.react.bridge.ReadableArray
import com.lynx.react.bridge.ReadableMap
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import com.lynx.tasm.behavior.shadow.LayoutNode
import com.lynx.tasm.behavior.shadow.MeasureFunc
import com.lynx.tasm.behavior.shadow.MeasureMode
import com.lynx.tasm.behavior.shadow.MeasureOutput
import com.lynx.tasm.behavior.shadow.ShadowNode
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.tasm.behavior.ui.UIGroup
import com.lynx.tasm.event.LynxDetailEvent

/*
 * Jetpack Compose in a page, as Expo UI has it. A `native-compose-host` is one Compose tree, and
 * each `native-compose-node` inside it describes one composable: its kind, its props and its
 * modifiers. Compose lays them out, draws them and tells Lynx how much room the host needs. So a row
 * of buttons is a real `Row`, with Material's own spacing, shapes, ripples and shadows.
 */

/** What Compose reads of one node. Compose draws again when any of it changes. */
internal class ComposeModel(val send: (event: String, detail: Map<String, Any?>) -> Unit) {
	var kind by mutableStateOf("")
	var props by mutableStateOf<Map<String, Any?>>(emptyMap())
	var modifiers by mutableStateOf<List<Map<*, *>>>(emptyList())
	var text by mutableStateOf("")
	val children = mutableStateListOf<ComposeModel>()
}

/** One composable of a host. Its own view is never shown. */
internal open class ComposeNode(context: LynxContext) : UIGroup<FrameLayout>(context) {
	val model = ComposeModel { event, detail ->
		lynxContext.eventEmitter?.sendCustomEvent(LynxDetailEvent(sign, event, HashMap(detail)))
	}

	override fun createView(context: Context) = FrameLayout(context)

	@LynxProp(name = "kind")
	fun setKind(value: String?) {
		model.kind = value.orEmpty()
	}

	@LynxProp(name = "props")
	fun setProps(value: ReadableMap?) {
		model.props = value?.asHashMap() ?: emptyMap()
	}

	@LynxProp(name = "modifiers")
	fun setModifiers(value: ReadableArray?) {
		model.modifiers = value?.asArrayList()?.filterIsInstance<Map<*, *>>() ?: emptyList()
	}

	/** The words inside it, which the renderer gathers. */
	@LynxProp(name = "text")
	fun setText(value: String?) {
		model.text = value.orEmpty()
	}

	// Lynx keeps the list of children. Their views stay out of this one, as Compose draws them.
	override fun insertChild(child: LynxBaseUI, index: Int) {
		onInsertChild(child, index)
		sync()
	}

	override fun removeChild(child: LynxBaseUI) {
		onRemoveChild(child)
		sync()
	}

	private fun sync() {
		val next = children.filterIsInstance<ComposeNode>().map { it.model }
		if (next == model.children.toList()) return
		model.children.clear()
		model.children.addAll(next)
	}
}

/** The Compose tree. Its props are `colorScheme`, `seedColor`, `colorOverrides` and `hugWidth`. */
internal class ComposeHost(context: LynxContext) : ComposeNode(context) {
	private var wide = -1
	private var high = -1

	init {
		compose()
	}

	override fun createView(context: Context): FrameLayout = Frame(context).apply {
		clipChildren = false
		clipToPadding = false
	}

	/** Puts Compose in the view, where it is not there. */
	private fun compose() {
		for (index in 0 until mView.childCount) if (mView.getChildAt(index) is ComposeView) return
		val view = ComposeView(mView.context)
		view.setContent { HostRoot(model, ::report) }
		mView.addView(view, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
	}

	/** Lynx would paint over what Compose draws. */
	override fun setBackgroundColor(color: Int) = Unit

	private fun report(width: Int, height: Int) {
		if (width == wide && height == high) return
		wide = width
		high = height
		lynxContext.findShadowNodeAndRunTask(sign) { (it as? ComposeSize)?.set(width.toFloat(), height.toFloat()) }
		// The page sets the size as a style too: Lynx does not always lay a view out again for a
		// measurement that changed after its first layout.
		val density = mView.resources.displayMetrics.density
		val detail = hashMapOf<String, Any>("width" to width / density, "height" to height / density)
		lynxContext.eventEmitter?.sendCustomEvent(LynxDetailEvent(sign, "resize", detail))
	}
}

/** Lynx measures a view before it is in a window, where Compose cannot measure yet. */
private class Frame(context: Context) : FrameLayout(context) {
	/** Not the frame itself, which Lynx makes focusable for its label: only Compose's controls in it. */
	override fun addFocusables(views: ArrayList<View>, direction: Int, focusableMode: Int) {
		if (descendantFocusability == FOCUS_BLOCK_DESCENDANTS) return
		for (index in 0 until childCount) getChildAt(index).addFocusables(views, direction, focusableMode)
	}

	override fun onMeasure(widthSpec: Int, heightSpec: Int) {
		if (isAttachedToWindow) {
			super.onMeasure(widthSpec, heightSpec)
		} else {
			setMeasuredDimension(MeasureSpec.getSize(widthSpec), MeasureSpec.getSize(heightSpec))
		}
	}

	override fun onAttachedToWindow() {
		super.onAttachedToWindow()
		requestLayout()
		post(fill)
	}

	override fun onSizeChanged(width: Int, height: Int, oldWidth: Int, oldHeight: Int) {
		super.onSizeChanged(width, height, oldWidth, oldHeight)
		post(fill)
	}

	/**
	 * Lynx's views do not lay out what is inside when it asks for it. Compose then draws all it has, but
	 * hears only the touches on the part that it was told of first.
	 */
	private val fill = Runnable {
		val inside = getChildAt(0) ?: return@Runnable
		if (!isAttachedToWindow || inside.width == width && inside.height == height) return@Runnable
		forceLayout()
		measure(
			MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
			MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY),
		)
		layout(left, top, right, bottom)
	}
}

/** Gives the host the size that Compose wants, wherever the page's style leaves one open. */
internal class ComposeSize : ShadowNode(), MeasureFunc {
	// Nothing wide at first, so Compose is asked for the width it likes.
	@Volatile private var wide = 0f

	@Volatile private var high = 1f

	init {
		setMeasureFunc(this)
	}

	fun set(width: Float, height: Float) {
		if (width == wide && height == high) return
		wide = width
		high = height
		// As Lynx's own text field does when it grows: a mark alone waits for a layout that may not come.
		resetIsDirty()
		markDirty()
		setNeedsLayoutForce()
	}

	override fun measure(
		node: LayoutNode,
		width: Float,
		widthMode: MeasureMode,
		height: Float,
		heightMode: MeasureMode,
	): Long = MeasureOutput.make(fit(wide, width, widthMode), fit(high, height, heightMode))

	private fun fit(wanted: Float, given: Float, mode: MeasureMode) = when (mode) {
		MeasureMode.EXACTLY -> given
		MeasureMode.AT_MOST -> minOf(wanted, given)
		else -> wanted
	}
}

/** Material's colors, as the rest of the app has them: from the seed, or else from the phone. */
private fun Palette.colorScheme(dark: Boolean): ColorScheme {
	fun of(name: String) = Color(role(name))
	return (if (dark) darkColorScheme() else lightColorScheme()).copy(
		primary = of("primary"),
		onPrimary = of("onPrimary"),
		primaryContainer = of("primaryContainer"),
		onPrimaryContainer = of("onPrimaryContainer"),
		inversePrimary = of("inversePrimary"),
		secondary = of("secondary"),
		onSecondary = of("onSecondary"),
		secondaryContainer = of("secondaryContainer"),
		onSecondaryContainer = of("onSecondaryContainer"),
		tertiary = of("tertiary"),
		onTertiary = of("onTertiary"),
		tertiaryContainer = of("tertiaryContainer"),
		onTertiaryContainer = of("onTertiaryContainer"),
		error = of("error"),
		onError = of("onError"),
		errorContainer = of("errorContainer"),
		onErrorContainer = of("onErrorContainer"),
		background = of("background"),
		onBackground = of("onBackground"),
		surface = of("surface"),
		onSurface = of("onSurface"),
		surfaceVariant = of("surfaceVariant"),
		onSurfaceVariant = of("onSurfaceVariant"),
		surfaceTint = of("primary"),
		surfaceDim = of("surfaceDim"),
		surfaceBright = of("surfaceBright"),
		surfaceContainerLowest = of("surfaceContainerLowest"),
		surfaceContainerLow = of("surfaceContainerLow"),
		surfaceContainer = of("surfaceContainer"),
		surfaceContainerHigh = of("surfaceContainerHigh"),
		surfaceContainerHighest = of("surfaceContainerHighest"),
		inverseSurface = of("inverseSurface"),
		inverseOnSurface = of("inverseOnSurface"),
		outline = of("outline"),
		outlineVariant = of("outlineVariant"),
		scrim = of("scrim"),
	)
}

/** The roles that the page gives a color of its own. */
private fun ColorScheme.with(overrides: Map<*, *>?): ColorScheme {
	if (overrides.isNullOrEmpty()) return this
	fun of(name: String, otherwise: Color) = cssColor(overrides[name] as? String)?.let(::Color) ?: otherwise
	return copy(
		primary = of("primary", primary),
		onPrimary = of("onPrimary", onPrimary),
		primaryContainer = of("primaryContainer", primaryContainer),
		onPrimaryContainer = of("onPrimaryContainer", onPrimaryContainer),
		inversePrimary = of("inversePrimary", inversePrimary),
		secondary = of("secondary", secondary),
		onSecondary = of("onSecondary", onSecondary),
		secondaryContainer = of("secondaryContainer", secondaryContainer),
		onSecondaryContainer = of("onSecondaryContainer", onSecondaryContainer),
		tertiary = of("tertiary", tertiary),
		onTertiary = of("onTertiary", onTertiary),
		tertiaryContainer = of("tertiaryContainer", tertiaryContainer),
		onTertiaryContainer = of("onTertiaryContainer", onTertiaryContainer),
		error = of("error", error),
		onError = of("onError", onError),
		errorContainer = of("errorContainer", errorContainer),
		onErrorContainer = of("onErrorContainer", onErrorContainer),
		background = of("background", background),
		onBackground = of("onBackground", onBackground),
		surface = of("surface", surface),
		onSurface = of("onSurface", onSurface),
		surfaceVariant = of("surfaceVariant", surfaceVariant),
		onSurfaceVariant = of("onSurfaceVariant", onSurfaceVariant),
		surfaceDim = of("surfaceDim", surfaceDim),
		surfaceBright = of("surfaceBright", surfaceBright),
		surfaceContainerLowest = of("surfaceContainerLowest", surfaceContainerLowest),
		surfaceContainerLow = of("surfaceContainerLow", surfaceContainerLow),
		surfaceContainer = of("surfaceContainer", surfaceContainer),
		surfaceContainerHigh = of("surfaceContainerHigh", surfaceContainerHigh),
		surfaceContainerHighest = of("surfaceContainerHighest", surfaceContainerHighest),
		inverseSurface = of("inverseSurface", inverseSurface),
		inverseOnSurface = of("inverseOnSurface", inverseOnSurface),
		outline = of("outline", outline),
		outlineVariant = of("outlineVariant", outlineVariant),
		scrim = of("scrim", scrim),
	)
}

@Composable
private fun HostRoot(model: ComposeModel, report: (Int, Int) -> Unit) {
	val props = model.props
	val dark = when (props["colorScheme"]) {
		"dark" -> true
		"light" -> false
		else -> isSystemInDarkTheme()
	}
	val seed = cssColor(props["seedColor"] as? String)
	val context = LocalContext.current
	val overrides = props["colorOverrides"] as? Map<*, *>
	val scheme = remember(context, dark, seed, overrides) {
		Palette(context, dark, seed).colorScheme(dark).with(overrides)
	}
	val hug = props["hugWidth"] == true
	MaterialTheme(colorScheme = scheme) {
		CompositionLocalProvider(LocalContentColor provides scheme.onSurface) {
			ProvideTextStyle(MaterialTheme.typography.bodyLarge) {
				Layout(content = {
					Column(modifier = applied(model, null)) { Children(model, this) }
				}) { measurables, constraints ->
					// As wide as Lynx made the host, unless it takes its own width, and as tall as it likes.
					val open = hug || !constraints.hasBoundedWidth || constraints.maxWidth == 0
					val view = measurables.first()
					// A host that takes its own width is still as wide as the page makes it, when that is more.
					val wanted = if (open) view.maxIntrinsicWidth(Constraints.Infinity) else constraints.maxWidth
					val given = if (constraints.hasBoundedWidth) constraints.maxWidth else 0
					val content = view.measure(
						when {
							!open -> Constraints(maxWidth = constraints.maxWidth)
							given > wanted -> Constraints(minWidth = given, maxWidth = given)
							else -> Constraints()
						},
					)
					// A host that fills its width keeps it, or words that wrap would make it narrower each time.
					report(if (!open) constraints.maxWidth else if (given > wanted) wanted else content.width, content.height)
					layout(constraints.constrainWidth(content.width), constraints.constrainHeight(content.height)) {
						content.place(0, 0)
					}
				}
			}
		}
	}
}
