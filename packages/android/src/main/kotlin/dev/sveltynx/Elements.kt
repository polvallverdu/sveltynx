package dev.sveltynx

import android.content.Context
import android.os.Build
import android.util.Log
import com.lynx.tasm.behavior.Behavior
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.shadow.ShadowNode
import com.lynx.tasm.behavior.shadow.text.TextShadowNode
import com.lynx.tasm.behavior.ui.LynxFlattenUI
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.tasm.behavior.ui.list.container.UIListContainer
import com.lynx.tasm.behavior.ui.text.FlattenUIText
import com.lynx.tasm.behavior.ui.view.AndroidView
import com.lynx.xelement.input.LynxUIInput
import com.lynx.xelement.input.LynxUIInputShadowNode
import com.lynx.xelement.input.LynxUITextArea
import com.lynx.xelement.input.LynxUITextAreaShadowNode
import com.lynx.xelement.overlay.LynxUIOverlay
import com.lynx.xelement.overlay.LynxUIOverlayShadowNode
import com.lynx.xelement.svg.LynxUISVG

private fun element(
	name: String,
	node: (() -> ShadowNode)? = null,
	ui: (LynxContext) -> LynxUI<*>,
) = object : Behavior(name) {
	override fun createUI(context: LynxContext) = ui(context)

	override fun createShadowNode() = node?.invoke() ?: super.createShadowNode()
}

/** Lynx's SVG library has no version for x86_64, and the app would crash. Only emulators have it. */
private class NoSvg(context: LynxContext) : LynxUI<AndroidView>(context) {
	override fun createView(context: Context): AndroidView {
		Log.w("sveltynx", "An x86_64 emulator cannot draw <svg>. Phones can, and <Icon> works on both")
		return AndroidView(context)
	}
}

/** Lynx's two most used elements, as Lynx makes them, with what a screen reader says of them. */
private val VIEW = object : Behavior("view", true, true) {
	override fun createUIWithParams(context: LynxContext, params: Any?) = SemanticView(context, params)

	override fun createFlattenUIWithParams(context: LynxContext, params: Any?) =
		if (ScreenReader.isOn) null else LynxFlattenUI(context, params)
}
private val TEXT = object : Behavior("text", true, true) {
	override fun createUIWithParams(context: LynxContext, params: Any?) = SemanticText(context, params)

	override fun createFlattenUIWithParams(context: LynxContext, params: Any?) =
		if (ScreenReader.isOn) null else FlattenUIText(context, params)

	override fun createShadowNode() = TextShadowNode()
}

private val SCROLL_VIEW = object : Behavior("scroll-view", false, true) {
	override fun createUIWithParams(context: LynxContext, params: Any?) = ScrollArea(context, params)
}
private val LIST = object : Behavior("list-container", false, true) {
	override fun createUIWithParams(context: LynxContext, params: Any?) =
		UIListContainer(context, params).describedBy(ListDelegate)
}

/** The elements Lynx's own package does not have, and the ones that differ. */
internal val ELEMENTS: List<Behavior> = listOf(
	VIEW,
	TEXT,
	SCROLL_VIEW,
	LIST,
	element("native-stack") { ScreenStack(it) },
	element("native-screen") { Screen(it) },
	element("native-drawer") { Drawer(it) },
	element("native-back") { BackHandler(it) },
	element("input", ::LynxUIInputShadowNode) { LynxUIInput(it).run { describedBy(FieldDelegate(this)) } },
	element("textarea", ::LynxUITextAreaShadowNode) { LynxUITextArea(it).run { describedBy(FieldDelegate(this)) } },
	element("overlay", ::LynxUIOverlayShadowNode) { LynxUIOverlay(it) },
	element("native-icon") { Icon(it) },
	element("native-search-bar") { NativeSearchBar(it) },
	element("native-navigation-bar") { NativeNavigationBar(it) },
	element("native-button") { NativeButton(it) },
	element("native-switch", ::SwitchSize) { NativeSwitch(it) },
	element("native-checkbox", ::CheckboxSize) { NativeCheckbox(it) },
	element("native-progress", ::BarSize) { NativeProgress(it) },
	element("native-spinner", ::RingSize) { NativeSpinner(it) },
	element("native-slider") { Slider(it).run { describedBy(Delegate()) } },
	element("svg") { if (Build.SUPPORTED_ABIS.first() == "x86_64") NoSvg(it) else LynxUISVG(it) },
)
