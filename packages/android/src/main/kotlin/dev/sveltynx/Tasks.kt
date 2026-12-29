package dev.sveltynx

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import androidx.core.content.edit
import com.lynx.tasm.LynxBackgroundRuntime
import com.lynx.tasm.LynxBackgroundRuntimeClient
import com.lynx.tasm.LynxBackgroundRuntimeOptions
import com.lynx.tasm.LynxError
import com.lynx.tasm.TemplateBundle
import com.lynx.tasm.TemplateBundleOption
import com.lynx.tasm.TemplateData
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.json.JSONObject

/** A task that a module registered: what runs it, and how. `options` are those of JavaScript. */
class Task(val name: String, val type: String, val options: Map<String, Any?>) {
	internal fun describe() = mapOf("taskName" to name, "taskType" to type, "options" to options)
}

/**
 * What a module does when its task is unregistered, such as stopping location updates. Its package's
 * manifest names the class, under `dev.sveltynx.task.` and the task's type.
 */
interface TaskConsumer {
	fun stop(context: Context, task: Task)
}

/**
 * The registered tasks, which outlive the app, and the way to run one. A module registers a task when
 * JavaScript asks it to, and runs it when the phone tells it: `Tasks.run(context, name, data)`.
 */
object Tasks {
	private const val CONSUMER = "dev.sveltynx.task."

	private fun Context.saved() = getSharedPreferences("sveltynx-tasks", Context.MODE_PRIVATE)

	fun register(context: Context, name: String, type: String, options: Map<String, Any?>) =
		context.saved().edit { putString(name, JSONObject().put("type", type).put("options", toJson(options)).toString()) }

	fun find(context: Context, name: String): Task? = context.saved().getString(name, null)?.let { read(name, it) }

	fun all(context: Context): List<Task> =
		context.saved().all.mapNotNull { (name, value) -> (value as? String)?.let { read(name, it) } }

	fun ofType(context: Context, type: String) = all(context).filter { it.type == type }

	/** Forgets the task, and tells its module to stop what runs it. */
	fun unregister(context: Context, name: String) {
		val task = find(context, name) ?: return
		context.saved().edit { remove(name) }
		consumer(context, task.type)?.runCatching { stop(context, task) }
			?.onFailure { Log.w("sveltynx", "Could not stop the task $name", it) }
	}

	private fun consumer(context: Context, type: String): TaskConsumer? {
		val data = context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA).metaData
		val name = data?.getString(CONSUMER + type) ?: return null
		return Class.forName(name).getDeclaredConstructor().newInstance() as TaskConsumer
	}

	/**
	 * Runs the task in the app's JavaScript, which starts without a page if it has to, and gives what
	 * the task returned. A task that the app no longer defines is unregistered.
	 */
	suspend fun run(
		context: Context,
		name: String,
		data: Any?,
		error: Map<String, Any?>? = null,
		timeoutMillis: Long = 60_000,
	): TaskResult = withContext(Dispatchers.Main) {
		TaskRuntime.of(context).run(name, data, error, timeoutMillis)
	}

	private fun read(name: String, json: String): Task? = runCatching {
		val value = JSONObject(json)
		@Suppress("UNCHECKED_CAST")
		Task(name, value.getString("type"), fromJson(value.optJSONObject("options")) as Map<String, Any?>? ?: emptyMap())
	}.getOrNull()

	internal fun toJson(value: Any?): Any? = when (value) {
		null -> JSONObject.NULL
		is Map<*, *> -> JSONObject().apply { for ((key, item) in value) put(key as String, toJson(item)) }
		is Iterable<*> -> JSONArray().apply { for (item in value) put(toJson(item)) }
		is Values<*> -> toJson(plain(value))
		else -> value
	}

	internal fun fromJson(value: Any?): Any? = when (value) {
		null, JSONObject.NULL -> null
		is JSONObject -> value.keys().asSequence().associateWith { fromJson(value.opt(it)) }
		is JSONArray -> (0 until value.length()).map { fromJson(value.opt(it)) }
		else -> value
	}

	/** The plain value of what JavaScript gave, to keep. */
	fun plain(value: Any?): Any? = when (value) {
		is Options -> value.keys.associateWith { plain(value[it]) }
		is Args -> (0 until value.size).map { plain(value[it]) }
		else -> value
	}
}

/** What a task gave back. [error] is set if it threw, or if the app does not define it. */
class TaskResult(val value: Any?, val error: String?)

/**
 * Lynx's engine without a page, running the background half of the app's own bundle. That loads the
 * app's `src/tasks.ts`, says which tasks it defined, and runs them one by one when asked. It stops
 * a while after the last one. One per process, on the main thread.
 */
internal class TaskRuntime private constructor(private val context: Context) {
	private val host = ModuleHost(context, null).also { it.tasks = this }
	private val ready = CompletableDeferred<Set<String>>()
	private val running = mutableMapOf<Int, CompletableDeferred<TaskResult>>()
	private var lastId = 0
	private val main = Handler(Looper.getMainLooper())
	private val stop = Runnable(::destroy)
	private var engine: LynxBackgroundRuntime? = null
	private val started = SystemClock.elapsedRealtime()

	private fun start() {
		val isDebug = context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
		val options = LynxBackgroundRuntimeOptions().apply {
			registerModule("Sveltynx", SveltynxModule::class.java, null)
			registerModule("SveltynxModules", LynxModules::class.java, host)
			setPresetData(TemplateData.fromMap(mapOf("sveltynxTasks" to true)))
			setGlobalProps(TemplateData.fromMap(mapOf(
				"platform" to "android",
				"isTV" to DeviceKind.isTV(context),
				"isHeadset" to DeviceKind.isHeadset(context),
				"isActive" to false,
				"locale" to context.resources.configuration.locales[0].toLanguageTag(),
				"storage" to context.storage().all,
				"server" to metaData(if (isDebug) "dev.sveltynx.devServer" else "dev.sveltynx.server"),
			)))
		}
		val fresh = LynxBackgroundRuntime(context, options)
		fresh.addLynxBackgroundRuntimeClient(object : LynxBackgroundRuntimeClient() {
			override fun onReceivedError(error: LynxError) {
				Log.e("sveltynx", "A background task's JavaScript failed: ${error.msg}")
			}
		})
		engine = fresh
		Thread({
			val loaded = runCatching { bundle(isDebug) }
			main.post {
				if (engine !== fresh) return@post
				val bytes = loaded.getOrElse {
					ready.completeExceptionally(it)
					return@post
				}
				val template = TemplateBundle.fromTemplate(
					bytes,
					// It draws nothing, and Lynx crashes on a style sheet with "@media" here (lynx#11443).
					TemplateBundleOption.Builder().setSkipCSS(true).build(),
				)
				fresh.evaluateTemplateBundle("/app-service.js", template, "/app-service.js")
			}
		}, "sveltynx-tasks").start()
	}

	/** In development the computer's, if it answers. Else the update the app runs, or its own. */
	private fun bundle(isDebug: Boolean): ByteArray {
		val dev = metaData("dev.sveltynx.devBundle")
		if (isDebug && dev.isNotEmpty()) {
			runCatching {
				val connection = URL("$dev/$BUNDLE").openConnection() as HttpURLConnection
				connection.connectTimeout = 1000
				return connection.inputStream.use { it.readBytes() }
			}
		}
		val updates = Updates.of(context, metaData("dev.sveltynx.server"))
		return (updates?.openForTasks(BUNDLE) ?: context.assets.open(BUNDLE)).use { it.readBytes() }
	}

	private fun metaData(name: String): String =
		context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
			.metaData?.getString(name).orEmpty()

	/** JavaScript loaded the app's tasks. */
	fun onReady(names: List<String>) {
		Log.i("sveltynx", "Background tasks ready in ${SystemClock.elapsedRealtime() - started} ms: $names")
		ready.complete(names.toSet())
	}

	fun onFinish(id: Int, value: Any?, error: String?) {
		running.remove(id)?.complete(TaskResult(value, error))
	}

	suspend fun run(name: String, data: Any?, error: Map<String, Any?>?, timeoutMillis: Long): TaskResult {
		main.removeCallbacks(stop)
		try {
			val names = try {
				withTimeout(LOAD_TIMEOUT) { ready.await() }
			} catch (failed: Throwable) {
				destroy()
				val reason = if (failed is TimeoutCancellationException) "did not load in time" else failed.message
				return TaskResult(null, "The app's tasks did not start: $reason")
			}
			if (name !in names) {
				Log.w("sveltynx", "The task $name ran, and the app does not define it in src/tasks.ts. It is unregistered.")
				Tasks.unregister(context, name)
				return TaskResult(null, "ERR_TASK_NOT_DEFINED")
			}
			val id = ++lastId
			val result = CompletableDeferred<TaskResult>()
			running[id] = result
			host.find("TaskManager").emit(
				"run",
				mapOf(
					"id" to id,
					"data" to data,
					"error" to error,
					"executionInfo" to mapOf("eventId" to UUID.randomUUID().toString(), "taskName" to name),
				),
			)
			return try {
				withTimeout(timeoutMillis) { result.await() }
			} catch (_: TimeoutCancellationException) {
				running.remove(id)
				TaskResult(null, "The task $name took longer than $timeoutMillis ms")
			}
		} finally {
			if (running.isEmpty()) main.postDelayed(stop, IDLE)
		}
	}

	private fun destroy() {
		if (current === this) current = null
		engine?.destroy()
		engine = null
		host.destroy()
		for (waiting in running.values) waiting.complete(TaskResult(null, "The task's engine stopped"))
		running.clear()
	}

	companion object {
		private const val BUNDLE = "main.lynx.bundle"
		private const val LOAD_TIMEOUT = 20_000L

		/** For how long the engine waits for another task, as location updates come in bursts. */
		private const val IDLE = 30_000L
		private var current: TaskRuntime? = null

		fun of(context: Context): TaskRuntime = current ?: TaskRuntime(context.applicationContext).also {
			current = it
			it.start()
		}
	}
}

/** `TaskManager` of JavaScript: the registered tasks, and the engine's half of running them. */
internal class TaskManagerModule : Module() {
	init {
		function("isAvailable") { true }
		asyncFunction("isRegistered") { args -> Tasks.find(context, args.string(0)) != null }
		asyncFunction("options") { args -> Tasks.find(context, args.string(0))?.options }
		asyncFunction("registered") { Tasks.all(context).map(Task::describe) }
		asyncFunction("unregister", Dispatchers.Main) { args -> Tasks.unregister(context, args.string(0)) }
		asyncFunction("unregisterAll", Dispatchers.Main) {
			for (task in Tasks.all(context)) Tasks.unregister(context, task.name)
		}
		function("ready") { args ->
			val names = args.list(0)
			runtime().onReady((0 until names.size).map(names::string))
		}
		function("finish") { args -> runtime().onFinish(args.int(0), Tasks.plain(args[1]), args.stringOrNull(2)) }
	}

	private fun runtime() = host.tasks ?: throw ModuleError("ERR_NOT_TASK_RUNTIME", "Only the engine of background tasks runs them")
}
