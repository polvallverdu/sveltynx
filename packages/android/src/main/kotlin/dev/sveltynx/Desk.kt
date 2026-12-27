package dev.sveltynx

import android.content.Context
import android.graphics.Rect
import android.os.Build
import android.view.InputDevice
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import androidx.core.view.children
import com.lynx.tasm.LynxView
import com.lynx.tasm.LynxViewBuilder
import com.lynx.tasm.behavior.ui.list.container.ListContainerView
import kotlin.math.roundToInt

// What a mouse, a trackpad and a keyboard need of Lynx's views, on a tablet with those, a Chromebook or
// a phone in a dock. `Semantics.kt` has what they do to a button.

/** Lynx answers all hovering itself, for its own way to help a screen reader, and tells nobody else. */
internal class PageView(context: Context, builder: LynxViewBuilder) : LynxView(context, builder) {
	private var isMouse = false

	init {
		hideFocus()
	}

	override fun isAccessibilityDisabled() = isMouse || super.isAccessibilityDisabled()

	override fun dispatchHoverEvent(event: MotionEvent): Boolean {
		isMouse = event.getToolType(0) != MotionEvent.TOOL_TYPE_FINGER
		try {
			return super.dispatchHoverEvent(event)
		} finally {
			isMouse = false
		}
	}
}

/** For what takes the focus from a keyboard only to scroll. Android would turn all of it gray. */
internal fun View.hideFocus() {
	if (Build.VERSION.SDK_INT >= 26) defaultFocusHighlightEnabled = false
}

/** For a box of Lynx's around what scrolls, which takes the focus itself, before what is in it. */
internal fun View.leaveFocus() {
	hideFocus()
	isFocusable = false
	isFocusableInTouchMode = false
}

private val ListContainerView.isVertical get() = computeVerticalScrollRange() > 0

/** Scrolls as far as there is something to show. Gives false if there is nothing more. */
internal fun ListContainerView.scroll(by: Int): Boolean {
	val from = if (isVertical) scrollY else scrollX
	val to = (from + by).coerceIn(0, scrollRange)
	if (to == from) return false
	if (isVertical) scrollTo(scrollX, to) else scrollTo(to, scrollY)
	return true
}

/** A `<scroll-view>` is Android's, which knows a wheel. Lynx's list is its own, and does not. */
internal fun ListContainerView.takeWheel() {
	hideFocus()
	// The rows are in a box of Lynx's that would take the focus before what is in them. The list takes
	// it only when nothing in it can, so that the arrows scroll a list of text.
	isFocusable = true
	descendantFocusability = ViewGroup.FOCUS_AFTER_DESCENDANTS
	for (rows in children) rows.leaveFocus()
	setOnHierarchyChangeListener(object : ViewGroup.OnHierarchyChangeListener {
		override fun onChildViewAdded(parent: View, child: View) = child.leaveFocus()

		override fun onChildViewRemoved(parent: View, child: View) {}
	})
	val speed = ViewConfiguration.get(context)
	setOnGenericMotionListener { _, event ->
		if (event.actionMasked != MotionEvent.ACTION_SCROLL || !event.isFromSource(InputDevice.SOURCE_CLASS_POINTER)) {
			return@setOnGenericMotionListener false
		}
		val down = -event.getAxisValue(MotionEvent.AXIS_VSCROLL) * verticalFactor(speed)
		val across = event.getAxisValue(MotionEvent.AXIS_HSCROLL) * verticalFactor(speed)
		// At its end it leaves the wheel to what is around it.
		scroll((if (isVertical) down else across).roundToInt())
	}
}

private fun View.verticalFactor(speed: ViewConfiguration) =
	if (Build.VERSION.SDK_INT >= 26) speed.scaledVerticalScrollFactor else 64 * resources.displayMetrics.density

/**
 * Brings a row that got the focus into sight, and one more after it: a row that is not there yet cannot
 * be the next one.
 */
internal fun View.showInList() {
	var around = parent
	while (around != null && around !is ListContainerView) around = around.parent
	val list = around as? ListContainerView ?: return
	val at = Rect(0, 0, width, height)
	list.offsetDescendantRectToMyCoords(this, at)
	val (start, end, size, from) =
		if (list.isVertical) listOf(at.top, at.bottom, list.height, list.scrollY)
		else listOf(at.left, at.right, list.width, list.scrollX)
	val more = end - start
	val before = start - from - more
	val after = end - from + more - size
	if (before < 0) list.scroll(before) else if (after > 0) list.scroll(after)
}
