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
import com.lynx.tasm.LynxView
import com.lynx.tasm.behavior.ui.LynxBaseUI
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private const val MODULE = "dev.sveltynx.module."
private const val ELEMENT = "dev.sveltynx.element."

/** The modules behind the globals of `packages/core`, which every app has. */
private val BUILT_IN: Map<String, () -> Module> = mapOf(
	"Intl" to ::IntlModule,
	"Updates" to ::UpdatesModule,
	"WebCrypto" to ::WebCryptoModule,
	"WebSocket" to ::WebSocketModule,
)

/** The modules of one page. Each is made when JavaScript first asks for it. */
class ModuleHost internal constructor(internal val activity: FragmentActivity) {
	internal val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
	private val modules = mutableMapOf<String, Module?>()
	private var launches = 0
	private val events = ArrayDeque<Any>()
	private var listener: Callback? = null
	private var isDelivering = false

	private val data = activity.packageManager
		.getApplicationInfo(activity.packageName, PackageManager.GET_META_DATA).metaData
	private val classes = classes(MODULE)
	private var page: LynxView? = null

	private fun classes(prefix: String): Map<String, String> = data?.run {
		keySet().filter { it.startsWith(prefix) }
			.associate { it.removePrefix(prefix) to getString(it).orEmpty() }
	}.orEmpty()

	/** The elements that the modules bring. */
	internal fun elements() = moduleElements(classes(ELEMENT))

	/** The page has to know its modules before it makes its first element. */
	internal fun attach(page: LynxView) {
		this.page = page
		page.lynxContext.putSharedData(HOST, this)
	}

	internal fun element(id: Int): LynxBaseUI? = page?.lynxContext?.lynxUIOwner?.findLynxUIBySign(id)

	internal fun has(name: String) = name in BUILT_IN || name in classes

	internal fun find(name: String): Module = modules.getOrPut(name) {
		val module = BUILT_IN[name]?.invoke()
			?: classes[name]?.let { Class.forName(it).getDeclaredConstructor().newInstance() as Module }
		module?.also {
			it.host = this
			it.name = name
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
		if (!isDelivering && events.isNotEmpty()) activity.window.decorView.post(::deliver)
	}

	/**
	 * One event in each call, though JavaScript takes a list. After a call the engine runs the promises
	 * that it settled, so whoever awaited an event listens for the next one in time.
	 */
	private fun deliver() {
		if (isDelivering) return
		isDelivering = true
		try {
			while (events.isNotEmpty()) {
				// JavaScript gives a new one before it looks at the event.
				val callback = listener ?: break
				listener = null
				callback.invoke(JavaOnlyArray.of(events.removeFirst()))
			}
		} finally {
			isDelivering = false
		}
	}

	internal fun each(visit: (Module) -> Unit) = modules.values.filterNotNull().forEach(visit)

	internal fun destroy() {
		listener = null
		scope.cancel()
		each(Module::onDestroy)
		modules.clear()
		page = null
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
