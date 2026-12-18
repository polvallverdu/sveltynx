package dev.sveltynx

import android.content.Context
import android.util.Log
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest
import org.json.JSONArray
import org.json.JSONObject

/** A bundle, as `packages/cli/src/updates.ts` describes it. [files] has the SHA-256 of each. */
internal class Update(private val json: JSONObject) {
	val id: String = json.getString("id")
	val createdAt: Long = json.getLong("createdAt")
	val files: Map<String, String> = json.getJSONObject("files").let { files ->
		files.keys().asSequence().associateWith(files::getString)
	}

	init {
		// They become names of files.
		val areFine = (files.values + id).all { HASH.matches(it) } &&
			files.keys.none { name -> name.split('/').any { it.isEmpty() || it == "." || it == ".." } }
		if (!areFine) throw IOException("The website's description of the update is broken")
	}

	override fun toString() = json.toString()

	private companion object {
		val HASH = Regex("[0-9a-f]{64}")
	}
}

/**
 * Newer bundles from the app's website. The app starts with the newest one that it has, and looks
 * for another after its first screen. One that does not get to its first screen is not used again.
 */
internal class Updates private constructor(
	private val context: Context,
	private val embedded: Update,
	val runtimeVersion: String,
	private val address: String,
) {
	/** What the last launches left: which bundle is next, and how it went. [app] is who they were of. */
	private class State(val app: String) {
		/** Null is the one in the app itself, here and in [previous]. */
		var next: String? = null
		var previous: String? = null
		/** The launches of [next] that did not get to a first screen. Null after one that did. */
		var tries: Int? = null
		var broken = listOf<String>()
	}

	private val root = File(context.filesDir, "sveltynx-updates")
	private val stateFile = File(root, "state.json")
	private val downloading = Any()
	/** Another installed app starts anew, also if only its native code changed. */
	private val app = "$runtimeVersion ${embedded.createdAt} ${embedded.id}"
	private var state = readState()

	/** The one on the screen. Null is the app's own. */
	@Volatile
	var running: Update? = null
		private set

	/** An update failed in this launch, so the app went back to the one before. */
	@Volatile
	var wentBack = false
		private set

	val shown get() = running ?: embedded

	/** Chooses what to show. Each call is a launch. */
	@Synchronized
	fun launch() {
		val tries = state.tries
		if (tries != null && tries >= 2) giveUp()
		running = state.next?.let(::read)
		if (running == null && state.next != null) state = State(app)
		else state.tries = state.tries?.plus(1)
		if (stateFile.exists() || state.next != null) save()
	}

	/** The launch got to its first screen. */
	@Synchronized
	fun succeeded() {
		if (state.tries == null || running?.id != state.next) return
		state.tries = null
		state.previous = null
		save()
	}

	/** The launch did not. Returns whether there is another bundle to show instead. */
	@Synchronized
	fun failed(reason: String): Boolean {
		val broken = running ?: return false
		// It worked before, so the one before it may not understand what it saved since.
		if (broken.id != state.next || state.tries == null) return false
		Log.e("sveltynx", "The update ${broken.id} did not start, so the app uses the one before. $reason")
		giveUp()
		save()
		return true
	}

	private fun giveUp() {
		state.broken += listOfNotNull(state.next)
		state.next = state.previous
		state.previous = null
		state.tries = null
		wentBack = true
	}

	/** A file of the bundle on the screen, if the app itself does not have it. */
	fun file(name: String): File? {
		val update = running ?: return null
		return if (update.files[name] == null || isEmbedded(update, name)) null else File(folder(update.id), name)
	}

	fun open(name: String): InputStream = file(name)?.inputStream() ?: context.assets.open(name)

	/**
	 * A file of the bundle that background tasks run: the one on the screen, else the last one that
	 * got to a first screen. A task's launch is no try of an update.
	 */
	@Synchronized
	fun openForTasks(name: String): InputStream {
		val update = running ?: (if (state.tries == null) state.next else state.previous)?.let(::read)
		val file = update?.takeIf { it.files[name] != null && !isEmbedded(it, name) }?.let { File(folder(it.id), name) }
		return file?.inputStream() ?: context.assets.open(name)
	}

	/** What the website has for this app, or null if that is on the screen already. */
	fun check(): Found? = look()?.takeIf { it.update?.id != running?.id }

	private fun look(): Found? {
		val url = "$address/_app/sveltynx/android-$runtimeVersion.json"
		val json = context.request(url, headers = mapOf("cache-control" to "no-cache")) {
			when (it.responseCode) {
				200 -> it.inputStream.use { stream -> JSONObject(String(stream.readBytes())) }
				// The website has no bundle for this native code.
				404 -> null
				else -> throw IOException("$url answered ${it.responseCode}")
			}
		} ?: return null
		val update = Update(json)
		// After the website went back to an old version, the app's own is the nearest to it.
		val found = Found(update.takeIf { it.createdAt > embedded.createdAt && it.id != embedded.id })
		return synchronized(this) { found.takeIf { it.update?.id !in state.broken } }
	}

	/** [update] is null for the bundle in the app itself. */
	class Found(val update: Update?)

	/** Gets what the website has ready for the next launch. Null if that is on the screen already. */
	fun fetch(): Found? = synchronized(downloading) {
		clean()
		val found = look() ?: return null
		val id = found.update?.id
		if (found.update != null && read(found.update.id) == null) download(found.update)
		synchronized(this) {
			if (id != state.next) {
				if (state.tries == null) state.previous = state.next
				state.next = id
				// The app's own, and the one on the screen, have shown that they start.
				state.tries = if (id == null || id == running?.id) null else 0
				save()
			}
		}
		found.takeIf { id != running?.id }
	}

	private fun download(update: Update) {
		val target = folder(update.id)
		val part = File(root, "${update.id}.part")
		part.mkdirs()
		for ((name, hash) in update.files) {
			if (isEmbedded(update, name)) continue
			val file = File(part, name)
			file.parentFile?.mkdirs()
			val old = running?.takeIf { it.files[name] == hash }?.let { file(name) }
			if (old != null) {
				old.copyTo(file, overwrite = true)
				continue
			}
			val url = "$address/_app/sveltynx/files/$hash"
			val digest = MessageDigest.getInstance("SHA-256")
			context.request(url) { answer ->
				if (answer.responseCode != 200) throw IOException("$url answered ${answer.responseCode}")
				answer.inputStream.use { input ->
					file.outputStream().use { output ->
						val buffer = ByteArray(1 shl 16)
						while (true) {
							val count = input.read(buffer)
							if (count < 0) break
							digest.update(buffer, 0, count)
							output.write(buffer, 0, count)
						}
						output.fd.sync()
					}
				}
			}
			if (digest.digest().joinToString("") { "%02x".format(it) } != hash) {
				throw IOException("$url is not the file that it should be")
			}
		}
		File(part, ABOUT).writeText(update.toString())
		target.deleteRecursively()
		if (!part.renameTo(target)) throw IOException("The update could not be saved")
	}

	/** Deletes the updates that no launch needs any more. */
	private fun clean() {
		val needed = synchronized(this) { setOf(state.next, state.previous, running?.id) }
		root.listFiles()?.filter { it.isDirectory && it.name !in needed }?.forEach(File::deleteRecursively)
	}

	private fun isEmbedded(update: Update, name: String) = embedded.files[name] == update.files[name]

	private fun folder(id: String) = File(root, id)

	private fun read(id: String): Update? = runCatching {
		Update(JSONObject(File(folder(id), ABOUT).readText()))
	}.getOrNull()

	private fun readState(): State = runCatching {
		val json = JSONObject(stateFile.readText())
		State(json.getString("app")).apply {
			next = json.optString("next").ifEmpty { null }
			previous = json.optString("previous").ifEmpty { null }
			tries = json.optInt("tries", -1).takeIf { it >= 0 }
			broken = json.getJSONArray("broken").let { list -> List(list.length(), list::getString) }
		}
	}.getOrNull()?.takeIf { it.app == app } ?: State(app)

	private fun save() {
		root.mkdirs()
		val json = JSONObject().apply {
			put("app", state.app)
			put("next", state.next)
			put("previous", state.previous)
			put("tries", state.tries)
			put("broken", JSONArray(state.broken))
		}
		// A phone that turns off in the middle leaves the old one.
		val fresh = File(root, "state.json.part")
		fresh.writeText(json.toString())
		fresh.renameTo(stateFile)
	}

	companion object {
		private const val ABOUT = "update.json"
		@Volatile
		private var shared: Updates? = null
		private var isRead = false

		/** The `file://` address of an `asset:///` one, if an update brought the file. */
		fun redirect(url: String?): String? = url?.takeIf { it.startsWith(ASSETS) }
			?.let { shared?.file(it.removePrefix(ASSETS)) }
			?.let { "file://$it" }

		/** Null if `sveltynx.config.js` has no `updates` or no `server`. */
		@Synchronized
		fun of(context: Context, server: String): Updates? {
			if (isRead) return shared
			isRead = true
			if (server.isEmpty()) return null
			val json = try {
				JSONObject(String(context.assets.open(ABOUT).use { it.readBytes() }))
			} catch (_: IOException) {
				return null
			}
			val runtime = json.getJSONObject("runtime").getString("android")
			shared = Updates(context.applicationContext, Update(json), runtime, server)
			return shared
		}
	}
}

/** Where a file that came with the app is now, as an update may have brought another. */
fun currentAddress(uri: String): String = Updates.redirect(uri) ?: uri

/** What `@sveltynx/updates` calls. */
internal class UpdatesModule : Module() {
	private val app get() = activity as SveltynxActivity
	private val updates get() = app.updates

	init {
		function("about") {
			val shown = updates?.shown
			mapOf(
				"isEnabled" to (updates != null),
				"updateId" to shown?.id,
				"createdAt" to shown?.createdAt,
				"runtimeVersion" to updates?.runtimeVersion,
				"isEmbeddedLaunch" to (updates?.running == null),
				"isEmergencyLaunch" to (updates?.wentBack == true),
			)
		}
		asyncFunction("check") { describe(need().check()) }
		asyncFunction("fetch") { describe(need().fetch()) }
		function("reload") { app.reload() }
	}

	private fun need() = updates ?: throw ModuleError(
		"ERR_UPDATES_DISABLED",
		"Only the released app has updates, and only with \"updates\" and \"server\" in sveltynx.config.js",
	)

	private fun describe(found: Updates.Found?) = found?.let {
		mapOf("id" to it.update?.id, "createdAt" to it.update?.createdAt)
	}
}
