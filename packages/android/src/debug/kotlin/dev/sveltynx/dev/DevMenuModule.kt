package dev.sveltynx.dev

import dev.sveltynx.Module
import dev.sveltynx.SveltynxActivity
import kotlinx.coroutines.Dispatchers

/** `@sveltynx/dev-client`'s other half. A release build does not have it, so there it is missing. */
class DevMenuModule : Module() {
	private val menu get() = ((activity as SveltynxActivity).dev as? Client)?.menu

	init {
		asyncFunction("openMenu", Dispatchers.Main) { menu?.show() }
		asyncFunction("closeMenu", Dispatchers.Main) { menu?.close() }
		asyncFunction("addDevMenuCallbacks", Dispatchers.Main) { args ->
			val list = args.list(0)
			menu?.own = (0 until list.size).map {
				val item = list.options(it)
				val name = item.string("name")
				Menu.Item(name, item.booleanOrNull("shouldCollapse") ?: false) { emit("registeredCallbackFired", name) }
			}
		}
	}

	override fun onDestroy() {
		// The items were the page's.
		menu?.own = emptyList()
	}
}
