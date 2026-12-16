package dev.sveltynx

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.util.Log
import androidx.fragment.app.FragmentActivity
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.JavaOnlyArray
import com.lynx.react.bridge.JavaOnlyMap
import com.lynx.react.bridge.ReadableArray
import com.lynx.react.bridge.WritableMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private const val PREFIX = "dev.sveltynx.module."

/** The modules of one page. Each is made when JavaScript first asks for it. */
class ModuleHost internal constructor(internal val activity: FragmentActivity) {
	internal val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
	private val modules = mutableMapOf<String, Module?>()
	private var launches = 0
	private val events = mutableListOf<Any>()
	private var listener: Callback? = null

	private val classes: Map<String, String> = activity.packageManager
		.getApplicationInfo(activity.packageName, PackageManager.GET_META_DATA)
		.metaData?.run {
			keySet().filter { it.startsWith(PREFIX) }
				.associate { it.removePrefix(PREFIX) to getString(it).orEmpty() }
		}.orEmpty()

	internal fun has(name: String) = name in classes

	internal fun find(name: String): Module = modules.getOrPut(name) {
		classes[name]?.let { className ->
			(Class.forName(className).getDeclaredConstructor().newInstance() as Module).also {
				it.host = this
				it.name = name
			}
		}
	} ?: throw ModuleError(
		"ERR_MODULE_MISSING",
		"The installed app does not have the native module $name. Build it again with \"sveltynx android\"",
	)

	internal fun nextLaunch() = launches++

	internal fun emit(module: Module, event: String, data: Any?) {
		if (!module.isObserved(event)) return
		val fresh = JavaOnlyMap().apply {
			put("name", "${module.name}.$event")
			put("data", answer { data })
		}
		activity.runOnUiThread {
			events.add(fresh)
			deliver()
		}
	}

	internal fun wait(callback: Callback) {
		listener = callback
		// What came while JavaScript was busy with the last batch, once it is done with it.
		if (events.isNotEmpty()) activity.window.decorView.post(::deliver)
	}

	private fun deliver() {
		val callback = listener ?: return
		if (events.isEmpty()) return
		listener = null
		val batch = JavaOnlyArray.from(events.toList())
		events.clear()
		callback.invoke(batch)
	}

	internal fun each(visit: (Module) -> Unit) = modules.values.filterNotNull().forEach(visit)

	internal fun destroy() {
		listener = null
		scope.cancel()
		each(Module::onDestroy)
		modules.clear()
	}
}

/** Lynx swallows what a module throws, so the answer says it: `{ value }` or `{ error }`. */
private inline fun answer(body: () -> Any?): JavaOnlyMap {
	val answer = JavaOnlyMap()
	try {
		val encoder = Encoder()
		answer["value"] = encoder.encode(body())
		if (encoder.hasBytes) answer["bytes"] = true
	} catch (canceled: CancellationException) {
		throw canceled
	} catch (error: Throwable) {
		val code = (error as? ModuleError)?.code ?: "ERR_NATIVE"
		if (error !is ModuleError) Log.w("sveltynx", "A native module failed", error)
		answer["error"] = JavaOnlyMap().apply {
			put("code", code)
			put("message", error.message ?: error.toString())
		}
	}
	return answer
}

/** The one module that Lynx knows. The others are behind it. Its other side is `module.ts`. */
class LynxModules(context: Context, param: Any) : LynxModule(context, param) {
	private val host get() = mParam as ModuleHost

	@LynxMethod
	fun has(module: String): Boolean = host.has(module)

	@LynxMethod
	fun call(module: String, method: String, args: ReadableArray): WritableMap = answer {
		val found = host.find(module)
		val function = found.functions[method] ?: throw noMethod(module, method)
		function(Args(args as List<*>))
	}

	@LynxMethod
	fun start(module: String, method: String, args: ReadableArray, done: Callback) {
		val values = Args(args as List<*>)
		val function = runCatching {
			val found = host.find(module).asyncFunctions[method] ?: throw noMethod(module, method)
			found.on(values) to found.body
		}
		host.scope.launch(function.getOrNull()?.first ?: Dispatchers.Main) {
			val answer = answer { function.getOrThrow().second(values) }
			// Not inside `start`: the engine would report an error before JavaScript can catch it.
			withContext(Dispatchers.Main) { done.invoke(answer) }
		}
	}

	@LynxMethod
	fun observe(module: String, event: String, on: Boolean): WritableMap =
		answer { host.find(module).observe(event, on) }

	@LynxMethod
	fun wait(callback: Callback) = host.wait(callback)

	private fun noMethod(module: String, method: String) =
		ModuleError("ERR_METHOD_MISSING", "The native module $module has no $method")
}

internal fun ModuleHost.newIntent(intent: Intent) = each { it.onNewIntent(intent) }
