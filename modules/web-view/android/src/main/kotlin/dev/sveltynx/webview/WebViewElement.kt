package dev.sveltynx.webview

import android.content.Context
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import dev.sveltynx.Element
import org.json.JSONObject

/** The phone's half of `<WebView>`. Its state is in the view, as Lynx makes that one first. */
class WebViewElement(context: LynxContext) : Element<WebFrame>(context) {
	override fun createView(context: Context) = WebFrame(activity, ::send)

	/** `{ uri, headers, method, body }` or `{ html, baseUrl }`, as JSON. */
	@LynxProp(name = "source")
	fun setSource(source: String?) { view.source = source }

	/** All the other props, as JSON. See `settingsOf` in `rules.ts`. */
	@LynxProp(name = "settings")
	fun setSettings(settings: String?) { view.settings = settings?.let(::JSONObject) ?: JSONObject() }

	/** The events that somebody listens to, with commas. */
	@LynxProp(name = "listens")
	fun setListens(listens: String?) { view.listens = listens.orEmpty().split(',').filter(String::isNotEmpty).toSet() }

	override fun onPropsUpdated() {
		super.onPropsUpdated()
		view.update()
	}

	override fun destroy() {
		view.close()
		super.destroy()
	}
}
