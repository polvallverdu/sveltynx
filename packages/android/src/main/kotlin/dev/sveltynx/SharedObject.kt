package dev.sveltynx

import android.util.Log
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers

/**
 * A native object that JavaScript holds, such as an open file or a player. Its module declares its
 * class with `sharedClass`. JavaScript knows it by a number until it calls `release()`, or the page
 * is gone; then [onRelease] runs.
 */
abstract class SharedObject {
	internal var host: ModuleHost? = null
	internal var definition: SharedClass<*>? = null
	internal var id = 0
	private val observed = mutableSetOf<String>()

	/** Whether JavaScript holds it now. */
	val isShared: Boolean get() = id != 0

	/** Tells whoever listens with `addListener` on this object. Without a listener it does nothing. */
	fun emit(event: String, data: Any? = null) {
		if (isObserved(event)) host?.emit(this, event, data)
	}

	/** The first listener of an event came, or the last one left. */
	protected open fun onObserve(event: String, observed: Boolean) {}

	/** JavaScript let it go, or the page is gone. What it opened has to be closed here. */
	open fun onRelease() {}

	internal fun observe(event: String, on: Boolean) {
		synchronized(observed) { if (on) observed.add(event) else observed.remove(event) }
		onObserve(event, on)
	}

	internal fun isObserved(event: String) = synchronized(observed) { event in observed }

	internal fun released() {
		synchronized(observed) { observed.clear() }
		host = null
		id = 0
		try {
			onRelease()
		} catch (error: Exception) {
			Log.w("sveltynx", "An object failed to release", error)
		}
	}
}

/**
 * What JavaScript can do with the objects of one class. A module declares it in `init`:
 *
 * ```kotlin
 * sharedClass<Counter>("Counter") {
 * 	constructor { args -> Counter(args.intOrNull(0) ?: 0) }
 * 	function("add") { counter, args -> counter.add(args.int(0)) }
 * 	property("count", { it.count }) { counter, args -> counter.count = args.int(0) }
 * }
 * ```
 */
class SharedClass<Type : SharedObject> @PublishedApi internal constructor(
	val name: String,
	@PublishedApi internal val type: Class<Type>,
) {
	internal class AsyncFunction(val on: (Args) -> CoroutineDispatcher, val body: suspend (SharedObject, Args) -> Any?)

	internal lateinit var module: Module
	internal var make: ((Args) -> Type)? = null
	internal val functions = mutableMapOf<String, (SharedObject, Args) -> Any?>()
	internal val asyncFunctions = mutableMapOf<String, AsyncFunction>()
	internal val getters = mutableMapOf<String, (SharedObject) -> Any?>()
	internal val setters = mutableMapOf<String, (SharedObject, Args) -> Unit>()

	/** What `new` does in JavaScript. Without it, only the module's functions make objects. */
	fun constructor(body: (Args) -> Type) {
		make = body
	}

	/** JavaScript waits for it, and so does the screen. It runs on Android's main thread. */
	@Suppress("UNCHECKED_CAST")
	fun function(name: String, body: (Type, Args) -> Any?) {
		functions[name] = { target, args -> body(target as Type, args) }
	}

	/** JavaScript gets a promise. Several run at once, unless [on] lets one run at a time. */
	@Suppress("UNCHECKED_CAST")
	fun asyncFunction(name: String, on: CoroutineDispatcher = Dispatchers.IO, body: suspend (Type, Args) -> Any?) {
		asyncFunctions[name] = AsyncFunction({ on }) { target, args -> body(target as Type, args) }
	}

	/** A value JavaScript reads, and sets too if there is [set]. Both run on the main thread. */
	@Suppress("UNCHECKED_CAST")
	fun property(name: String, get: (Type) -> Any?, set: ((Type, Args) -> Unit)? = null) {
		getters[name] = { target -> get(target as Type) }
		if (set != null) setters[name] = { target, args -> set(target as Type, args) }
	}

	/** What JavaScript builds its class from. */
	internal fun describe() = mapOf(
		"functions" to functions.keys.toList(),
		"asyncFunctions" to asyncFunctions.keys.toList(),
		"getters" to getters.keys.toList(),
		"setters" to setters.keys.toList(),
	)
}

/** The objects JavaScript holds in one page, by number. */
internal class SharedObjects(private val host: ModuleHost) {
	private val objects = mutableMapOf<Int, SharedObject>()
	private var last = 0

	/** The number of the object, which it gets the first time JavaScript does. */
	fun share(target: SharedObject): Int = synchronized(this) {
		if (target.isShared) {
			if (target.host !== host) throw ModuleError("ERR_INVALID_VALUE", "This object belongs to another page")
			return target.id
		}
		if (target.definition == null) target.definition = host.classOf(target)
		target.id = ++last
		target.host = host
		objects[target.id] = target
		live.incrementAndGet()
		target.id
	}

	fun find(id: Int): SharedObject = synchronized(this) { objects[id] }
		?: throw ModuleError("ERR_OBJECT_RELEASED", "This object was released")

	fun release(id: Int) {
		val target = synchronized(this) { objects.remove(id) } ?: return
		live.decrementAndGet()
		target.released()
	}

	fun releaseAll() {
		val all = synchronized(this) { objects.values.toList().also { objects.clear() } }
		live.addAndGet(-all.size)
		all.forEach(SharedObject::released)
	}

	companion object {
		/** Of every page, so a check can see that a page that is gone left none behind. */
		val live = AtomicInteger()
	}
}
