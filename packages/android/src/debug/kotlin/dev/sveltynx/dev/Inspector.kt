package dev.sveltynx.dev

import android.app.Application
import android.content.Context
import com.lynx.tasm.LynxEnv
import com.lynx.tasm.service.IServiceProvider
import com.lynx.tasm.service.LynxServiceCenter

/**
 * Lynx DevTool, for its desktop app over USB. Its libraries come only when the app's config asks
 * for them, as they are large, so it is looked up by name.
 */
internal object Inspector {
	private val service: IServiceProvider? = runCatching {
		val companion = Class.forName("com.lynx.service.devtool.LynxDevToolService").getField("Companion").get(null)
		companion.javaClass.getMethod("getINSTANCE").invoke(companion) as IServiceProvider
	}.getOrNull()

	val isAvailable get() = service != null

	/** Before Lynx starts. `DevClient.kt` calls it by name. */
	@JvmStatic
	fun prepare(app: Application) {
		LynxServiceCenter.inst().registerService(service ?: return)
		LynxEnv.inst().prepareDevToolForDevelopmentBeforeInit()
	}

	private fun prefs(context: Context) = context.getSharedPreferences("sveltynx-dev", Context.MODE_PRIVATE)

	fun isOn(context: Context) = prefs(context).getBoolean("inspector", false)

	/** Takes effect for the next page. */
	fun apply(context: Context) {
		if (!isAvailable) return
		val on = isOn(context)
		LynxEnv.inst().enableLynxDebug(on)
		LynxEnv.inst().enableDevtool(on)
	}

	fun toggle(context: Context) {
		prefs(context).edit().putBoolean("inspector", !isOn(context)).apply()
		apply(context)
	}
}
