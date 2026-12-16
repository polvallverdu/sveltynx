package dev.sveltynx

import android.content.Context
import androidx.activity.OnBackPressedCallback
import androidx.fragment.app.FragmentActivity
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.tasm.behavior.ui.view.AndroidView
import com.lynx.tasm.event.LynxDetailEvent
import com.lynx.tasm.utils.ContextUtils

/** While it is on the page, going back sends `back` instead. A dialog closes with it. */
class BackHandler(context: LynxContext) : LynxUI<AndroidView>(context) {
	private val onBack = object : OnBackPressedCallback(true) {
		override fun handleOnBackPressed() {
			lynxContext.eventEmitter.sendCustomEvent(LynxDetailEvent(sign, "back"))
		}
	}

	override fun createView(context: Context): AndroidView = object : AndroidView(context) {
		override fun onAttachedToWindow() {
			super.onAttachedToWindow()
			(ContextUtils.getActivity(context) as FragmentActivity).onBackPressedDispatcher.addCallback(onBack)
		}

		override fun onDetachedFromWindow() {
			onBack.remove()
			super.onDetachedFromWindow()
		}
	}
}
