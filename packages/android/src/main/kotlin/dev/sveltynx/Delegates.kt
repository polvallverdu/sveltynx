package dev.sveltynx

import android.os.Bundle
import android.view.View
import android.widget.EditText
import androidx.core.view.AccessibilityDelegateCompat
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat.AccessibilityActionCompat
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.tasm.behavior.ui.list.container.ListContainerView
import com.lynx.tasm.behavior.ui.scroll.UIScrollView

/** What a screen reader needs to know of Lynx's own elements, where Lynx does not say it. */
internal fun <T : LynxUI<*>> T.describedBy(delegate: AccessibilityDelegateCompat): T = also {
	ViewCompat.setAccessibilityDelegate(view, delegate)
}

/** Lets a screen reader go past the rows on the screen. */
internal object ListDelegate : AccessibilityDelegateCompat() {
	override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfoCompat) {
		super.onInitializeAccessibilityNodeInfo(host, info)
		info.className = "android.widget.ListView"
		if (host.canScroll(1)) info.addAction(AccessibilityActionCompat.ACTION_SCROLL_FORWARD)
		if (host.canScroll(-1)) info.addAction(AccessibilityActionCompat.ACTION_SCROLL_BACKWARD)
		info.isScrollable = host.canScroll(1) || host.canScroll(-1)
	}

	override fun performAccessibilityAction(host: View, action: Int, args: Bundle?): Boolean {
		val direction = when (action) {
			AccessibilityNodeInfoCompat.ACTION_SCROLL_FORWARD -> 1
			AccessibilityNodeInfoCompat.ACTION_SCROLL_BACKWARD -> -1
			else -> return super.performAccessibilityAction(host, action, args)
		}
		if (!host.canScroll(direction)) return false
		val list = host as ListContainerView
		val isVertical = list.computeVerticalScrollRange() > 0
		val page = if (isVertical) list.height else list.width
		val from = if (isVertical) list.scrollY else list.scrollX
		val to = (from + direction * page).coerceIn(0, list.scrollRange)
		if (isVertical) list.smoothScrollTo(0, to) else list.smoothScrollTo(to, 0)
		return true
	}

	private fun View.canScroll(direction: Int) = canScrollVertically(direction) || canScrollHorizontally(direction)
}

/** The label of a field, which Android calls its hint. Without it only the text inside is read. */
internal class FieldDelegate(private val ui: LynxUI<*>) : AccessibilityDelegateCompat() {
	override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfoCompat) {
		super.onInitializeAccessibilityNodeInfo(host, info)
		val label = ui.accessibilityLabel?.ifEmpty { null } ?: return
		info.contentDescription = null
		info.hintText = label
		if ((host as EditText).text.isEmpty()) info.text = label
	}
}

/**
 * Lynx's `<scroll-view>` is Android's, which knows what to tell a screen reader. What Lynx puts over
 * that only offers to go on at the very top, so the rest of a page would be out of reach.
 */
internal class ScrollArea(context: LynxContext, params: Any?) : UIScrollView(context, params) {
	override fun onPropsUpdated() {
		super.onPropsUpdated()
		for (view in listOf(mView, mView.hScrollView, mView.linearLayout)) {
			if (view == null) continue
			ViewCompat.setAccessibilityDelegate(view, null)
			view.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
			view.hideFocus()
		}
		// Lynx's box inside would take the focus before what is in it. The scroll view itself takes it
		// only when nothing in it can, so that the arrows scroll a page of text.
		mView.linearLayout?.leaveFocus()
	}
}
