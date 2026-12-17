package dev.sveltynx

import android.view.View
import androidx.fragment.app.FragmentActivity
import com.lynx.tasm.behavior.Behavior
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.tasm.event.LynxDetailEvent

/**
 * An element of a module's own. Its package's manifest has its class, under `dev.sveltynx.element.`
 * and the tag, which needs a hyphen:
 *
 * ```kotlin
 * class Chart(context: LynxContext) : Element<ChartView>(context) {
 * 	override fun createView(context: Context) = ChartView(context)
 *
 * 	@LynxProp(name = "values")
 * 	fun setValues(values: ReadableArray?) { view.values = values }
 * }
 * ```
 *
 * Lynx calls `createView` before the fields of your class are there, so keep them in the view.
 */
abstract class Element<V : View>(context: LynxContext) : LynxUI<V>(context) {
	internal val host: ModuleHost get() = lynxContext.getSharedData(HOST) as ModuleHost

	val activity: FragmentActivity get() = host.activity

	/** The module with this name, which is the same one that JavaScript talks to. */
	@Suppress("UNCHECKED_CAST")
	fun <M : Module> module(name: String): M = host.find(name) as M

	/** Lynx keeps a removed element for a while, and finds it by its number. */
	internal var isGone = false
		private set

	override fun destroy() {
		isGone = true
		super.destroy()
	}

	/** Calls `on<event>` of the element. The handler finds [detail] in `event.detail`. */
	fun send(event: String, detail: Map<String, Any?> = emptyMap()) {
		lynxContext.eventEmitter?.sendCustomEvent(LynxDetailEvent(sign, event, HashMap(detail)))
	}
}

internal const val HOST = "sveltynx"

/** Their classes are only looked up when a page has one. */
internal fun moduleElements(classes: Map<String, String>): List<Behavior> = classes.map { (tag, className) ->
	object : Behavior(tag) {
		private val create by lazy { Class.forName(className).getConstructor(LynxContext::class.java) }

		override fun createUI(context: LynxContext) = create.newInstance(context) as Element<*>
	}
}
