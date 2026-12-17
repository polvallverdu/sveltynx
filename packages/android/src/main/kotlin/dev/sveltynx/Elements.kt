package dev.sveltynx

import android.content.Context
import android.os.Build
import android.util.Log
import com.lynx.tasm.behavior.Behavior
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.shadow.ShadowNode
import com.lynx.tasm.behavior.ui.LynxUI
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

/** The elements Lynx's own package does not have. */
internal val ELEMENTS: List<Behavior> = listOf(
	element("native-stack") { ScreenStack(it) },
	element("native-screen") { Screen(it) },
	element("native-drawer") { Drawer(it) },
	element("native-back") { BackHandler(it) },
	element("input", ::LynxUIInputShadowNode) { LynxUIInput(it) },
	element("textarea", ::LynxUITextAreaShadowNode) { LynxUITextArea(it) },
	element("overlay", ::LynxUIOverlayShadowNode) { LynxUIOverlay(it) },
	element("native-icon") { Icon(it) },
	element("svg") { if (Build.SUPPORTED_ABIS.first() == "x86_64") NoSvg(it) else LynxUISVG(it) },
)
