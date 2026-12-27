package dev.sveltynx

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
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
import java.util.concurrent.CountDownLatch
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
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
	"Screens" to ::ScreensModule,
	"Transitions" to ::TransitionsModule,
	"TaskManager" to ::TaskManagerModule,
	"Material" to ::MaterialModule,
	"Updates" to ::UpdatesModule,
	"WebCrypto" to ::WebCryptoModule,
	"WebSocket" to ::WebSocketModule,
)

/**
 * The modules of one page, or of the engine that runs background tasks, which has no [owner]. Each
 * is made when JavaScript first asks for it.
 */
class ModuleHost internal constructor(context: Context, internal val owner: FragmentActivity?) {
	internal constructor(activity: FragmentActivity) : this(activity, activity)

	internal val context: Context = context.applicationContext
	internal val activity: FragmentActivity
		get() = owner ?: throw ModuleError(
			"ERR_NO_ACTIVITY",
			"This needs the app on the screen, and a background task has none",
		)

	/** The engine of background tasks, if these are its modules. */
	internal var tasks: TaskRuntime? = null
	internal val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
	private val main = Handler(Looper.getMainLooper())
	private val modules = mutableMapOf<String, Module?>()
	private var launches = 0
	private val events = ArrayDeque<Any>()
	private var listener: Callback? = null
	private var isDelivering = false
	internal val objects = SharedObjects(this)

	private val data = this.context.packageManager
		.getApplicationInfo(this.context.packageName, PackageManager.GET_META_DATA).metaData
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

	internal val root: Pair<LynxView, LynxBaseUI>?
		get() = page?.let { view -> view.getLynxUIRoot()?.let { view to it } }

	internal fun element(id: Int): LynxBaseUI? = page?.lynxContext?.lynxUIOwner?.findLynxUIBySign(id)

	internal fun has(name: String) = name in BUILT_IN || name in classes

	internal fun find(name: String): Module = synchronized(modules) { modules.getOrPut(name) {
		val module = BUILT_IN[name]?.invoke()
			?: classes[name]?.let { Class.forName(it).getDeclaredConstructor().newInstance() as Module }
		module?.also {
			it.host = this
			it.name = name
		}
	} } ?: throw ModuleError(
		"ERR_MODULE_MISSING",
		"The installed app does not have the native module $name. Build it again with \"sveltynx android\"",
	)

	internal fun nextLaunch() = launches++

	internal fun findClass(module: String, name: String): SharedClass<*> =
		find(module).classes[name] ?: throw ModuleError("ERR_CLASS_MISSING", "The native module $module has no class $name")

	/** The class that JavaScript knows an object by: the one of its own type, else of a type it extends. */
	internal fun classOf(target: SharedObject): SharedClass<*> {
		// An async function can give an object, so this runs on other threads too.
		val all = synchronized(modules) { modules.values.filterNotNull().flatMap { it.classes.values } }
		return all.firstOrNull { it.type == target.javaClass }
			?: all.firstOrNull { it.type.isInstance(target) }
			?: throw ModuleError("ERR_INVALID_VALUE", "No module declares the class of ${target.javaClass.name}")
	}

	internal fun emit(module: Module, event: String, data: Any?) {
		if (module.isObserved(event)) send("${module.name}.$event", data)
	}

	internal fun emit(target: SharedObject, event: String, data: Any?) = send("@${target.id}.$event", data)

	private fun send(name: String, data: Any?) {
		val fresh = JavaOnlyMap().apply {
			put("name", name)
			put("data", answer(objects) { data })
		}
		onMain {
			events.add(fresh)
			deliver()
		}
	}

	internal fun wait(callback: Callback) {
		listener = callback
		if (!isDelivering && events.isNotEmpty()) main.post(::deliver)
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

	private fun onMain(action: () -> Unit) {
		if (Looper.myLooper() == Looper.getMainLooper()) action() else main.post(action)
	}

	internal fun each(visit: (Module) -> Unit) = modules.values.filterNotNull().forEach(visit)

	internal fun any(test: (Module) -> Boolean) = modules.values.filterNotNull().any(test)

	internal fun destroy() {
		listener = null
		scope.cancel()
		objects.releaseAll()
		each(Module::onDestroy)
		modules.clear()
		page = null
	}
}

/** Lynx swallows what a module throws, so the answer says it: `{ value }` or `{ error }`. */
private inline fun answer(objects: SharedObjects? = null, body: () -> Any?): JavaOnlyMap {
	val answer = JavaOnlyMap()
	try {
		val encoder = Encoder(objects)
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

	private val objects get() = host.objects

	private fun valuesOf(args: ReadableArray) = Args(args as List<*>, objects)

	@LynxMethod
	fun call(module: String, method: String, args: ReadableArray): WritableMap = onMain {
		answer(objects) {
			val found = host.find(module)
			val function = found.functions[method] ?: throw found.unavailable ?: noMethod(module, method)
			function(valuesOf(args))
		}
	}

	/**
	 * A `function` runs on Android's main thread. Background tasks call from the engine's own thread,
	 * so that waits for it. Nothing on the main thread waits for that engine.
	 */
	private fun <Value> onMain(body: () -> Value): Value {
		if (Looper.myLooper() == Looper.getMainLooper()) return body()
		val done = CountDownLatch(1)
		var value: Result<Value>? = null
		Handler(Looper.getMainLooper()).post {
			value = runCatching(body)
			done.countDown()
		}
		done.await()
		return value!!.getOrThrow()
	}

	@LynxMethod
	fun start(module: String, method: String, args: ReadableArray, done: Callback) = onMain {
		val values = valuesOf(args)
		launch(done) {
			val owner = host.find(module)
			val found = owner.asyncFunctions[method] ?: throw owner.unavailable ?: noMethod(module, method)
			found.on(values) to { found.body(values) }
		}
	}

	/** Runs what [find] gives on its dispatcher, and calls [done] with the answer on the main thread. */
	private fun launch(done: Callback, find: () -> Pair<CoroutineDispatcher, suspend () -> Any?>) {
		val function = runCatching(find)
		host.scope.launch(function.getOrNull()?.first ?: Dispatchers.Main) {
			val answer = answer(objects) { function.getOrThrow().second() }
			// Not inside `start`: the engine would report an error before JavaScript can catch it.
			withContext(Dispatchers.Main) { done.invoke(answer) }
		}
	}

	@LynxMethod
	fun describe(module: String, name: String): WritableMap = onMain { describeNow(module, name) }

	private fun describeNow(module: String, name: String): WritableMap = answer {
		val found = host.findClass(module, name)
		found.describe() + ("constructor" to (found.make != null))
	}

	@LynxMethod
	fun create(module: String, name: String, args: ReadableArray): WritableMap = onMain { createNow(module, name, args) }

	private fun createNow(module: String, name: String, args: ReadableArray): WritableMap = answer(objects) {
		val found = host.findClass(module, name)
		val make = found.make ?: throw ModuleError("ERR_NO_CONSTRUCTOR", "The class $name of $module has no constructor")
		make(valuesOf(args)).also { it.definition = found }
	}

	@LynxMethod
	fun callObject(id: Int, method: String, args: ReadableArray): WritableMap = onMain { callObjectNow(id, method, args) }

	private fun callObjectNow(id: Int, method: String, args: ReadableArray): WritableMap = answer(objects) {
		val target = objects.find(id)
		val function = target.definition!!.functions[method] ?: throw noMethod(target, method)
		function(target, valuesOf(args))
	}

	@LynxMethod
	fun startObject(id: Int, method: String, args: ReadableArray, done: Callback) = onMain {
		val values = valuesOf(args)
		launch(done) {
			val target = objects.find(id)
			val found = target.definition!!.asyncFunctions[method] ?: throw noMethod(target, method)
			found.on(values) to { found.body(target, values) }
		}
	}

	@LynxMethod
	fun get(id: Int, name: String): WritableMap = onMain { getNow(id, name) }

	private fun getNow(id: Int, name: String): WritableMap = answer(objects) {
		val target = objects.find(id)
		val getter = target.definition!!.getters[name] ?: throw noMethod(target, name)
		getter(target)
	}

	@LynxMethod
	fun set(id: Int, name: String, args: ReadableArray): WritableMap = onMain { setNow(id, name, args) }

	private fun setNow(id: Int, name: String, args: ReadableArray): WritableMap = answer(objects) {
		val target = objects.find(id)
		val setter = target.definition!!.setters[name]
			?: throw ModuleError("ERR_READ_ONLY", "$name of ${target.definition!!.name} cannot be set")
		setter(target, valuesOf(args))
	}

	@LynxMethod
	fun observeObject(id: Int, event: String, on: Boolean): WritableMap =
		onMain { answer { objects.find(id).observe(event, on) } }

	@LynxMethod
	fun release(id: Int) = onMain { objects.release(id) }

	/** How many objects JavaScript holds, in every page. For checks. */
	@LynxMethod
	fun objectCount(): Int = SharedObjects.live.get()

	@LynxMethod
	fun observe(module: String, event: String, on: Boolean): WritableMap =
		onMain { answer { host.find(module).observe(event, on) } }

	@LynxMethod
	fun wait(callback: Callback) = onMain { host.wait(callback) }

	private fun noMethod(module: String, method: String) =
		ModuleError("ERR_METHOD_MISSING", "The native module $module has no $method")

	private fun noMethod(target: SharedObject, method: String) =
		ModuleError("ERR_METHOD_MISSING", "The class ${target.definition!!.name} has no $method")
}

internal fun ModuleHost.newIntent(intent: Intent) = each { it.onNewIntent(intent) }
