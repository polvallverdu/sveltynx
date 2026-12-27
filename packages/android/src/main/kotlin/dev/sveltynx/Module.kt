package dev.sveltynx

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Rect
import android.util.Base64
import android.view.KeyEvent
import androidx.activity.result.contract.ActivityResultContract
import androidx.activity.result.contract.ActivityResultContracts.RequestMultiplePermissions
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.fragment.app.FragmentActivity
import com.lynx.react.bridge.JavaOnlyArray
import com.lynx.react.bridge.JavaOnlyMap
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** What a module throws to fail with a code. JavaScript gets a `NativeError` with the same one. */
open class ModuleError(val code: String, message: String, cause: Throwable? = null) :
	Exception(message, cause)

/**
 * A native module. It says in `init` what JavaScript can call, and its package's manifest has its
 * class, under `dev.sveltynx.module.` and the name that `nativeModule` takes:
 *
 * ```kotlin
 * class Battery : Module() {
 * 	init {
 * 		function("level") { manager.getIntProperty(BATTERY_PROPERTY_CAPACITY) }
 * 	}
 * }
 * ```
 *
 * A value can be null, a string, a number, a boolean, a `ByteArray`, a [SharedObject], or a list or
 * map of them.
 */
abstract class Module {
	internal class AsyncFunction(val on: (Args) -> CoroutineDispatcher, val body: suspend (Args) -> Any?)

	internal val functions = mutableMapOf<String, (Args) -> Any?>()
	internal val asyncFunctions = mutableMapOf<String, AsyncFunction>()
	internal val classes = mutableMapOf<String, SharedClass<*>>()
	internal lateinit var host: ModuleHost
	internal lateinit var name: String
	private val observed = mutableSetOf<String>()

	/**
	 * The app's activity. A module is made anew with each one, and each time the page reloads. A
	 * background task has none: then it throws `ERR_NO_ACTIVITY`.
	 */
	val activity: FragmentActivity get() = host.activity

	/** Whether the module serves a background task, without a page. */
	val isInBackgroundTask: Boolean get() = host.owner == null

	/** The app itself. It outlives the activity. */
	val context: Context get() = host.context

	/** Whether the app is dark now. The user can choose that in the app, whatever the phone is. */
	val isDark: Boolean get() = (activity as SveltynxActivity).isDark

	/**
	 * Where an element is in the window, in pixels. JavaScript gives its number with `elementId`. Null
	 * if the element is gone.
	 */
	fun frameOf(element: Int): Rect? = (activity as SveltynxActivity).frameOf(element)

	/** Runs until the page is gone. */
	val scope: CoroutineScope get() = host.scope

	/** JavaScript waits for it, and so does the screen. It runs on Android's main thread. */
	protected fun function(name: String, body: (Args) -> Any?) {
		functions[name] = body
	}

	/** JavaScript gets a promise. Several run at once, unless [on] lets one run at a time. */
	protected fun asyncFunction(
		name: String,
		on: CoroutineDispatcher = Dispatchers.IO,
		body: suspend (Args) -> Any?,
	) = asyncFunction(name, { on }, body)

	/** [on] chooses for each call. Those that get the same dispatcher start in JavaScript's order. */
	protected fun asyncFunction(
		name: String,
		on: (Args) -> CoroutineDispatcher,
		body: suspend (Args) -> Any?,
	) {
		asyncFunctions[name] = AsyncFunction(on, body)
	}

	/** Declares a class of objects that JavaScript can make and hold. See [SharedClass]. */
	protected inline fun <reified Type : SharedObject> sharedClass(
		name: String,
		define: SharedClass<Type>.() -> Unit,
	) = addClass(SharedClass(name, Type::class.java).apply(define))

	@PublishedApi
	internal fun addClass(definition: SharedClass<*>) {
		definition.module = this
		classes[definition.name] = definition
	}

	/**
	 * What a call of a function that the module does not have throws, when this build of the module
	 * leaves out what the device lacks, such as Google Play services on Meta Quest. Null says that
	 * the function does not exist.
	 */
	open val unavailable: ModuleError? get() = null

	/** Tells whoever listens with `on`. Without a listener it does nothing. */
	fun emit(event: String, data: Any? = null) = host.emit(this, event, data)

	/** The first listener of an event came, or the last one left. */
	protected open fun onObserve(event: String, observed: Boolean) {}

	/** A link or a notification opened the app while it ran. */
	open fun onNewIntent(intent: Intent) {}

	/**
	 * A key that no view of the page took, such as play and pause on a TV's remote. Gives true for one
	 * it used.
	 */
	open fun onKey(event: KeyEvent): Boolean = false

	open fun onForeground() {}

	open fun onBackground() {}

	/** The page is gone. What the module opened has to be closed here. */
	open fun onDestroy() {}

	/**
	 * An element on the page, by the number that `elementId` gives JavaScript. Only on the main thread,
	 * so its function needs `on = Dispatchers.Main`.
	 */
	@Suppress("UNCHECKED_CAST")
	fun <E : Element<*>> element(id: Int): E = (host.element(id) as? E)?.takeIf { !it.isGone && it.parent != null }
		?: throw ModuleError("ERR_ELEMENT_MISSING", "The element is not on the page")

	/** The view of the whole page, and the element around all others. */
	internal val page get() = host.root

	internal fun observe(event: String, on: Boolean) {
		synchronized(observed) { if (on) observed.add(event) else observed.remove(event) }
		onObserve(event, on)
	}

	internal fun isObserved(event: String) = synchronized(observed) { event in observed }

	/** Opens another app's screen, such as the photo picker, and waits for what it gives. */
	suspend fun <Input, Output> launch(contract: ActivityResultContract<Input, Output>, input: Input): Output =
		withContext(Dispatchers.Main) {
			val result = CompletableDeferred<Output>()
			val launcher = activity.activityResultRegistry.register(
				"sveltynx-${host.nextLaunch()}", contract, result::complete,
			)
			try {
				launcher.launch(input)
				result.await()
			} finally {
				launcher.unregister()
			}
		}

	/** What the user said about these permissions, as the `PermissionResponse` of JavaScript. */
	fun permissions(vararg names: String): Map<String, Any?> {
		val granted = names.all {
			ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED
		}
		val asked = names.any { context.askedPermissions().getBoolean(it, false) }
		val owner = host.owner
		val canAskAgain = granted || !asked ||
			owner != null && names.any { ActivityCompat.shouldShowRequestPermissionRationale(owner, it) }
		return permissionResponse(
			if (granted) "granted" else if (asked) "denied" else "undetermined",
			canAskAgain,
		)
	}

	/** Asks for the permissions, unless the user gave them already. */
	suspend fun requestPermissions(vararg names: String): Map<String, Any?> {
		if (permissions(*names)["granted"] == true) return permissions(*names)
		launch(RequestMultiplePermissions(), arrayOf(*names))
		context.askedPermissions().edit { for (name in names) putBoolean(name, true) }
		return permissions(*names)
	}

	companion object {
		fun permissionResponse(status: String, canAskAgain: Boolean): Map<String, Any?> = mapOf(
			"status" to status,
			"granted" to (status == "granted"),
			"canAskAgain" to canAskAgain,
			"expires" to "never",
		)
	}
}

/** Android does not tell a question that was never asked from one that was answered for good. */
private fun Context.askedPermissions() =
	getSharedPreferences("sveltynx-permissions", Context.MODE_PRIVATE)

private const val BYTES = "\$bytes"
private const val OBJECT = "\$object"

/** The engine ends a text at its first zero character, so one that has some goes as what is between them. */
private const val TEXT = "\$text"

/** Values from JavaScript, by place or by name. A wrong one throws, and JavaScript gets the error. */
sealed class Values<Key> {
	/** The value as it came: null, String, Number, Boolean, ByteArray, [Args] or [Options]. */
	abstract operator fun get(key: Key): Any?

	private inline fun <reified Type> read(key: Key, what: String): Type? {
		val value = get(key) ?: return null
		return value as? Type
			?: throw ModuleError("ERR_INVALID_ARGUMENT", "\"$key\" has to be $what, and is $value")
	}

	private fun missing(key: Key): Nothing =
		throw ModuleError("ERR_INVALID_ARGUMENT", "\"$key\" is missing")

	fun stringOrNull(key: Key): String? = read(key, "a string")
	fun string(key: Key): String = stringOrNull(key) ?: missing(key)
	fun doubleOrNull(key: Key): Double? = read<Number>(key, "a number")?.toDouble()
	fun double(key: Key): Double = doubleOrNull(key) ?: missing(key)
	fun longOrNull(key: Key): Long? = read<Number>(key, "a number")?.toLong()
	fun long(key: Key): Long = longOrNull(key) ?: missing(key)
	fun intOrNull(key: Key): Int? = read<Number>(key, "a number")?.toInt()
	fun int(key: Key): Int = intOrNull(key) ?: missing(key)
	fun booleanOrNull(key: Key): Boolean? = read(key, "true or false")
	fun boolean(key: Key): Boolean = booleanOrNull(key) ?: missing(key)
	fun bytesOrNull(key: Key): ByteArray? = read(key, "a Uint8Array")
	fun bytes(key: Key): ByteArray = bytesOrNull(key) ?: missing(key)
	fun listOrNull(key: Key): Args? = read(key, "a list")
	fun list(key: Key): Args = listOrNull(key) ?: missing(key)
	fun <Type : SharedObject> sharedObjectOrNull(key: Key, type: Class<Type>): Type? {
		val value = get(key) ?: return null
		if (!type.isInstance(value)) {
			throw ModuleError("ERR_INVALID_ARGUMENT", "\"$key\" has to be a ${type.simpleName}, and is $value")
		}
		return type.cast(value)
	}
	inline fun <reified Type : SharedObject> sharedObjectOrNull(key: Key): Type? =
		sharedObjectOrNull(key, Type::class.java)
	inline fun <reified Type : SharedObject> sharedObject(key: Key): Type =
		sharedObjectOrNull(key, Type::class.java) ?: throw ModuleError("ERR_INVALID_ARGUMENT", "\"$key\" is missing")

	/** The options of a call. Without them it is an empty one. */
	fun options(key: Key): Options = read(key, "an object") ?: Options(emptyMap<String, Any?>())

	internal abstract val objects: SharedObjects?

	protected fun wrap(value: Any?): Any? = when (value) {
		is Map<*, *> -> {
			val bytes = value[BYTES]
			val text = value[TEXT]
			val id = value[OBJECT]
			@Suppress("UNCHECKED_CAST")
			if (bytes is String) Base64.decode(bytes, Base64.NO_WRAP)
			else if (text is List<*>) text.joinToString("\u0000")
			else if (id is Number && objects != null) objects!!.find(id.toInt())
			else Options(value as Map<String, Any?>, objects)
		}
		is List<*> -> Args(value, objects)
		else -> value
	}
}

class Args internal constructor(private val values: List<*>, override val objects: SharedObjects?) : Values<Int>() {
	constructor(values: List<*>) : this(values, null)

	val size get() = values.size

	override fun get(key: Int) = wrap(values.getOrNull(key))
}

class Options internal constructor(
	private val values: Map<String, *>,
	override val objects: SharedObjects?,
) : Values<String>() {
	constructor(values: Map<String, *>) : this(values, null)

	val keys get() = values.keys

	override fun get(key: String) = wrap(values[key])
}

/**
 * Makes a value what Lynx can carry. `hasBytes` tells JavaScript whether to look for some, or for
 * objects, which [objects] gives numbers.
 */
internal class Encoder(private val objects: SharedObjects? = null) {
	var hasBytes = false
		private set

	fun encode(value: Any?): Any? = when (value) {
		null, is Boolean, is Int, is Long, is Double -> value
		is String -> if ('\u0000' !in value) value else {
			hasBytes = true
			JavaOnlyMap().apply { put(TEXT, JavaOnlyArray.from(value.split('\u0000'))) }
		}
		is Number -> value.toDouble()
		is ByteArray -> {
			hasBytes = true
			JavaOnlyMap().apply { put(BYTES, Base64.encodeToString(value, Base64.NO_WRAP)) }
		}
		is Map<*, *> -> JavaOnlyMap().apply { for ((key, item) in value) put(key as String, encode(item)) }
		is Iterable<*> -> JavaOnlyArray().apply { for (item in value) add(encode(item)) }
		is Array<*> -> JavaOnlyArray().apply { for (item in value) add(encode(item)) }
		is Unit -> null
		is SharedObject -> {
			val shared = objects ?: throw ModuleError("ERR_INVALID_VALUE", "Only a module can give an object")
			hasBytes = true
			JavaOnlyMap().apply {
				put(OBJECT, shared.share(value))
				put("\$class", value.definition!!.let { "${it.module.name}.${it.name}" })
			}
		}
		else -> throw ModuleError("ERR_INVALID_VALUE", "JavaScript cannot get a ${value::class.java.name}")
	}
}
