package dev.sveltynx

import android.content.Context
import android.os.Bundle
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityEvent
import android.widget.EditText
import androidx.core.view.AccessibilityDelegateCompat
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat.AccessibilityActionCompat
import androidx.core.view.children
import com.lynx.react.bridge.ReadableType
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.StylesDiffMap
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.tasm.behavior.ui.UIShadowProxy
import com.lynx.tasm.behavior.ui.accessibility.LynxAccessibilityWrapper
import com.lynx.tasm.behavior.ui.text.AndroidText
import com.lynx.tasm.behavior.ui.text.UIText
import com.lynx.tasm.behavior.ui.view.AndroidView
import com.lynx.tasm.behavior.ui.view.UIView
import com.lynx.tasm.event.LynxTouchEvent

/**
 * What `role` and `aria-*` say of an element, in Android's words. A screen reader then says what a
 * thing is, and how it is, in the user's language. The texts are only put together when one asks.
 */
internal class Semantics(private val ui: LynxUI<*>) {
	private var role: String? = null
	private var roleDescription: String? = null
	private var value: String? = null
	private var checked = false
	private var selected = false
	private var disabled = false
	private var isHidden = false
	private var changed = true

	private val isControl get() = role in CONTROLS
	/** Such a thing is one stop for a screen reader, with all the text inside. */
	val isWhole get() = isControl || role in WHOLE
	private val canTap get() = !disabled && ui.events?.containsKey("tap") == true

	/** Gives false for what is none of its business. */
	fun set(name: String, props: StylesDiffMap): Boolean {
		val text = if (name in NAMES) textOf(props, name) else return false
		val isTrue = text == "true"
		when (name) {
			"role" -> role = text
			"aria-roledescription" -> roleDescription = text
			"aria-valuetext" -> value = text
			"aria-checked" -> checked = isTrue
			"aria-selected" -> selected = isTrue
			"disabled", "aria-disabled" -> disabled = text != null && text != "false"
			"aria-hidden" -> isHidden = isTrue
		}
		changed = true
		return true
	}

	private fun textOf(props: StylesDiffMap, name: String): String? {
		val value = props.getDynamic(name)
		if (value == null || value.isNull) return null
		return if (value.type == ReadableType.Boolean) value.asBoolean().toString() else value.asString()
	}

	/** After the attributes changed. Gives the importance in Lynx's numbers, which it sets too. */
	fun update(): Int {
		val view = ui.view
		val importance = when {
			isHidden -> View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
			ui is UIText || isWhole -> View.IMPORTANT_FOR_ACCESSIBILITY_YES
			// The name of a dialog or a list is not a stop: what is inside is.
			role == null && !ui.accessibilityLabel.isNullOrEmpty() -> View.IMPORTANT_FOR_ACCESSIBILITY_YES
			else -> View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
		}
		// Behind a dialog it stays out of reach until that closes.
		if (view in covered) covered[view] = importance
		else if (view.importantForAccessibility != importance) view.importantForAccessibility = importance
		if (changed) {
			changed = false
			// The screen reader goes into a dialog when it opens, and says its name.
			if (role in DIALOGS) ViewCompat.setAccessibilityPaneTitle(view, ui.accessibilityLabel)
			if (isControl && view.isAttachedToWindow) {
				val event = AccessibilityEvent.obtain(AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED)
				// A switch says "on" by itself when it is tapped, and would say "enabled" before that.
				if (value != null) event.contentChangeTypes = AccessibilityEvent.CONTENT_CHANGE_TYPE_STATE_DESCRIPTION
				view.sendAccessibilityEventUnchecked(event)
			}
		}
		return when (importance) {
			View.IMPORTANT_FOR_ACCESSIBILITY_YES -> LynxAccessibilityWrapper.ACCESSIBILITY_ELEMENT_TRUE
			else -> LynxAccessibilityWrapper.ACCESSIBILITY_ELEMENT_DEFAULT
		}
	}

	fun describe(info: AccessibilityNodeInfoCompat, context: Context) {
		val label = ui.accessibilityLabel?.ifEmpty { null }
		if (ui is UIText) info.text = label
		else if (isWhole) info.contentDescription = label ?: textInside(ui)
		// The name of a dialog or a list is said on the way in. As a text it would be a stop of its own.
		else info.contentDescription = if (role == null) label else null
		info.isClickable = canTap
		if (canTap) info.addAction(AccessibilityActionCompat.ACTION_CLICK)
		info.isEnabled = !disabled
		info.isSelected = selected
		info.isHeading = role == "heading"
		info.stateDescription = value
		CLASSES[role]?.let { info.className = "android.widget.$it" }
		info.roleDescription = roleDescription ?: DESCRIPTIONS[role]?.let(context::getString)
		if (role in CHECKED) {
			info.isCheckable = true
			info.setChecked(
				if (checked) AccessibilityNodeInfoCompat.CHECKED_STATE_TRUE
				else AccessibilityNodeInfoCompat.CHECKED_STATE_FALSE,
			)
		}
	}

	/** What a double tap does while a screen reader is on. */
	fun tap(): Boolean {
		if (!canTap) return false
		val view = ui.view
		val at = IntArray(2).also(view::getLocationInWindow)
		val inside = LynxTouchEvent.Point(view.width / 2f, view.height / 2f)
		val inWindow = LynxTouchEvent.Point(at[0] + inside.x, at[1] + inside.y)
		ui.lynxContext.eventEmitter.sendTouchEvent(LynxTouchEvent(ui.sign, "tap", inWindow, inWindow, inside))
		view.sendAccessibilityEvent(AccessibilityEvent.TYPE_VIEW_CLICKED)
		return true
	}

	/** Controls inside a control, such as a delete button in a row that is a link. */
	fun controlsInside(): List<View> = buildList { findControls(ui, this) }

	private fun findControls(ui: LynxBaseUI, into: MutableList<View>) {
		for (child in ui.children) {
			val real = child.real
			val view = (real as? LynxUI<*>)?.view
			if (view != null && view.isShown && (view is EditText || real.semantics?.isControl == true)) into += view
			else if (real.semantics?.isHidden != true) findControls(real, into)
		}
	}

	private fun textInside(ui: LynxBaseUI): String = buildList { collect(ui, this) }.joinToString(", ")

	private fun collect(ui: LynxBaseUI, into: MutableList<CharSequence>) {
		for (child in ui.children) {
			val real = child.real
			val semantics = real.semantics
			if (!real.visibility || semantics?.isHidden == true || semantics?.isControl == true) continue
			val label = real.accessibilityLabel
			if (label.isNullOrBlank()) collect(real, into) else into += label
		}
	}

	// A dialog, and a message that shows by itself.

	private var isAnnounced = false

	fun attached() {
		if (role in DIALOGS) {
			dialogs += ui.view
			cover()
		}
		if (role in ANNOUNCED && !isAnnounced) {
			// Lynx can put a new view in twice.
			isAnnounced = true
			ui.view.post { announce() }
		}
	}

	fun detached() {
		if (dialogs.remove(ui.view)) cover()
	}

	/** Keeps a screen reader in the last dialog: everything around it is out of reach. */
	private fun cover() {
		for ((view, importance) in covered) view.importantForAccessibility = importance
		covered.clear()
		var view: View = dialogs.lastOrNull() ?: return
		while (view.id != android.R.id.content) {
			val parent = view.parent as? ViewGroup ?: return
			for (other in parent.children) {
				if (other === view) continue
				covered[other] = other.importantForAccessibility
				other.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
			}
			view = parent
		}
	}

	/** Android's newer way only speaks of text that changes, and this one was not there before. */
	@Suppress("DEPRECATION")
	private fun announce() {
		val text = ui.accessibilityLabel?.ifEmpty { null } ?: textInside(ui)
		if (text.isNotBlank()) ui.view.announceForAccessibility(text)
	}

	private companion object {
		/** The open ones, with the last on top, and how what is around them was before. */
		val dialogs = mutableListOf<View>()
		val covered = mutableMapOf<View, Int>()

		/** Lynx puts another element around one with a shadow. */
		val LynxBaseUI.real get() = (this as? UIShadowProxy)?.child ?: this
		val LynxBaseUI.semantics get() = (this as? HasSemantics)?.semantics

		val NAMES = setOf(
			"role", "aria-roledescription", "aria-valuetext", "aria-checked", "aria-selected",
			"disabled", "aria-disabled", "aria-hidden",
		)
		val CHECKED = setOf("switch", "checkbox", "radio", "menuitemcheckbox", "menuitemradio")
		val CONTROLS = CHECKED + setOf("button", "link", "tab", "option", "menuitem", "combobox", "slider")
		val WHOLE = setOf("heading", "img", "image", "progressbar")
		val DIALOGS = setOf("dialog", "alertdialog")
		val ANNOUNCED = setOf("alert", "status")
		val CLASSES = mapOf(
			"button" to "Button",
			"menuitem" to "Button",
			"combobox" to "Spinner",
			"switch" to "Switch",
			"checkbox" to "CheckBox",
			"menuitemcheckbox" to "CheckBox",
			"radio" to "RadioButton",
			"menuitemradio" to "RadioButton",
			"img" to "ImageView",
			"image" to "ImageView",
			"slider" to "SeekBar",
			"progressbar" to "ProgressBar",
		)
		/** Android has no class for these. */
		val DESCRIPTIONS = mapOf("link" to R.string.sveltynx_link, "tab" to R.string.sveltynx_tab)
	}
}

internal interface HasSemantics {
	val semantics: Semantics
}

/**
 * One for all views, always there. Lynx's own only comes to views made while a screen reader is on,
 * so one that is turned on later would find nothing to read.
 */
private object SemanticsDelegate : AccessibilityDelegateCompat() {
	private val View.semantics get() = (this as HasSemantics).semantics

	override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfoCompat) {
		super.onInitializeAccessibilityNodeInfo(host, info)
		host.semantics.describe(info, host.context)
	}

	override fun performAccessibilityAction(host: View, action: Int, args: Bundle?): Boolean =
		if (action == AccessibilityNodeInfoCompat.ACTION_CLICK) host.semantics.tap()
		else super.performAccessibilityAction(host, action, args)
}

/** Lynx's `<view>`, which `<a>` and `<button>` are too. */
internal open class SemanticView(context: LynxContext, params: Any?) : UIView(context, params), HasSemantics {
	override val semantics = Semantics(this)

	init {
		initAccessibilityDelegate()
	}

	override fun onCreateView(context: Context): AndroidView = Box(context, this)

	override fun initAccessibilityDelegate() = ViewCompat.setAccessibilityDelegate(mView, SemanticsDelegate)

	override fun onPropsUpdated() {
		mAccessibilityElementStatus = semantics.update()
		super.onPropsUpdated()
	}

	private class Box(context: Context, private val ui: SemanticView) : AndroidView(context), HasSemantics {
		override val semantics get() = ui.semantics

		override fun addChildrenForAccessibility(children: ArrayList<View>) {
			if (semantics.isWhole) children += semantics.controlsInside()
			else super.addChildrenForAccessibility(children)
		}

		/** A finger that explores the screen finds the button, and not the text in it. */
		override fun onInterceptHoverEvent(event: MotionEvent): Boolean {
			if (!semantics.isWhole) return super.onInterceptHoverEvent(event)
			val at = IntArray(2)
			return semantics.controlsInside().none {
				it.getLocationOnScreen(at)
				event.rawX >= at[0] && event.rawX < at[0] + it.width &&
					event.rawY >= at[1] && event.rawY < at[1] + it.height
			}
		}

		override fun onAttachedToWindow() {
			super.onAttachedToWindow()
			semantics.attached()
		}

		override fun onDetachedFromWindow() {
			semantics.detached()
			super.onDetachedFromWindow()
		}
	}
}

/** Lynx's `<text>`, which can be a heading, or an error that is read when it shows. */
internal class SemanticText(context: LynxContext, params: Any?) : UIText(context, params), HasSemantics {
	override val semantics = Semantics(this)

	init {
		initAccessibilityDelegate()
	}

	override fun createView(context: Context): AndroidText = Letters(context, this)

	override fun initAccessibilityDelegate() = ViewCompat.setAccessibilityDelegate(mView, SemanticsDelegate)

	override fun onPropsUpdated() {
		mAccessibilityElementStatus = semantics.update()
		super.onPropsUpdated()
	}

	private class Letters(context: Context, private val ui: SemanticText) : AndroidText(context), HasSemantics {
		override val semantics get() = ui.semantics

		override fun onAttachedToWindow() {
			super.onAttachedToWindow()
			semantics.attached()
		}
	}
}
