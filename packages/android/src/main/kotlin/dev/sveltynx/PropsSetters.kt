@file:Suppress("ClassName")

package dev.sveltynx

import com.lynx.tasm.behavior.StylesDiffMap
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.tasm.behavior.ui.scroll.`UIScrollView$$PropsSetter`
import com.lynx.tasm.behavior.ui.text.`UIText$$PropsSetter`
import com.lynx.tasm.behavior.ui.view.`UIView$$PropsSetter`

// Lynx finds these by their names. Without them it would set each attribute of each view through
// reflection, as it does for elements that an app only has a few of.

internal class `SemanticView$$PropsSetter` : `UIView$$PropsSetter`() {
	override fun setProperty(ui: LynxBaseUI, name: String, props: StylesDiffMap) {
		if (!(ui as SemanticView).semantics.set(name, props)) super.setProperty(ui, name, props)
	}
}

internal class `SemanticText$$PropsSetter` : `UIText$$PropsSetter`() {
	override fun setProperty(ui: LynxBaseUI, name: String, props: StylesDiffMap) {
		if (!(ui as SemanticText).semantics.set(name, props)) super.setProperty(ui, name, props)
	}
}

internal class `ScrollArea$$PropsSetter` : `UIScrollView$$PropsSetter`()
