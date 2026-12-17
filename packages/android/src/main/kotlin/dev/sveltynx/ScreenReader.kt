package dev.sveltynx

import android.content.Context
import android.content.pm.ApplicationInfo
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityManager.AccessibilityStateChangeListener
import android.view.accessibility.AccessibilityManager.TouchExplorationStateChangeListener
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.tasm.behavior.ui.UIShadowProxy

/**
 * Whether something reads the screen. Lynx draws simple elements into the view around them, which is
 * faster, but a screen reader cannot find them there. So while one is on, each gets its own view.
 */
internal class ScreenReader(context: Context, private val root: () -> LynxBaseUI?) {
	private val manager = context.getSystemService(AccessibilityManager::class.java)
	// Tools that test an app read the screen too, without being a screen reader. On users' phones that
	// also goes for password managers, which need none of this.
	private val isDebug = context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
	private val onState = AccessibilityStateChangeListener { update() }
	private val onTouch = TouchExplorationStateChangeListener { update() }

	init {
		update()
		manager.addAccessibilityStateChangeListener(onState)
		manager.addTouchExplorationStateChangeListener(onTouch)
	}

	fun stop() {
		manager.removeAccessibilityStateChangeListener(onState)
		manager.removeTouchExplorationStateChangeListener(onTouch)
	}

	private fun update() {
		val wasOn = isOn
		isOn = manager.isEnabled && (isDebug || manager.isTouchExplorationEnabled)
		// What is on the screen already was drawn without views.
		if (isOn && !wasOn) root()?.let(::giveViews)
	}

	private fun giveViews(ui: LynxBaseUI) {
		for (child in ui.children.toList()) {
			val real = (child as? UIShadowProxy)?.child ?: child
			giveViews(real)
			if (real.isFlatten) real.lynxContext.lynxUIOwner.updateFlatten(real.sign, false)
		}
	}

	companion object {
		var isOn = false
			private set
	}
}
