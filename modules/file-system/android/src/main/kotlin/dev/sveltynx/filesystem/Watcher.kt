package dev.sveltynx.filesystem

import android.net.Uri
import android.os.Build
import android.os.FileObserver
import android.os.Handler
import android.os.Looper
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import dev.sveltynx.SharedObject
import dev.sveltynx.fileOf
import java.io.File

private const val MASK = FileObserver.CREATE or FileObserver.MODIFY or FileObserver.CLOSE_WRITE or
	FileObserver.DELETE or FileObserver.MOVED_FROM or FileObserver.MOVED_TO or
	FileObserver.DELETE_SELF or FileObserver.MOVE_SELF

/** FileObserver leaves this bit of inotify out of its constants. */
private const val IS_DIRECTORY = 0x40000000

/**
 * Tells the changes to a file, or to what is in a folder, as `change` events. It watches only while
 * JavaScript listens, and tells a path's changes once they stop for `debounce` milliseconds.
 */
internal class Watcher(uri: String, options: Options) : SharedObject() {
	private val file: File = if (uri.startsWith("file:")) fileOf(uri) else {
		throw ModuleError("ERR_UNAVAILABLE", "Only a file:// address can be watched")
	}
	private val isFolder = file.isDirectory
	private val debounce = options.longOrNull("debounce") ?: 100
	private val main = Handler(Looper.getMainLooper())
	private var observer: FileObserver? = null

	/** What happened to each path since the last events, in order. */
	private val pending = linkedMapOf<String, Change>()
	private var movedFrom: String? = null
	private val flushing = Runnable(::flush)

	private class Change(var type: String, val isFolder: Boolean, val flags: Int, var newPath: String? = null)

	init {
		if (!file.exists()) throw ModuleError("ERR_FILE_NOT_FOUND", "There is nothing at $uri")
	}

	override fun onObserve(event: String, observed: Boolean) {
		if (event != "change") return
		if (observed) start() else stop()
	}

	override fun onRelease() = stop()

	private fun start() {
		if (observer != null) return
		observer = (
			if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
				object : FileObserver(file, MASK) {
					override fun onEvent(event: Int, path: String?) {
						main.post { heard(event, path) }
					}
				}
			} else {
				@Suppress("DEPRECATION")
				object : FileObserver(file.path, MASK) {
					override fun onEvent(event: Int, path: String?) {
						main.post { heard(event, path) }
					}
				}
			}
			).also { it.startWatching() }
	}

	private fun stop() {
		observer?.stopWatching()
		observer = null
		main.removeCallbacksAndMessages(null)
		synchronized(pending) { pending.clear() }
	}

	/** On the main thread, as `pending` is only touched there and in [stop]. */
	private fun heard(event: Int, path: String?) {
		if (observer == null) return
		val flags = event and FileObserver.ALL_EVENTS
		if ((flags and (FileObserver.DELETE_SELF or FileObserver.MOVE_SELF)) != 0) {
			tell(Change(if ((flags and FileObserver.DELETE_SELF) != 0) "deleted" else "renamed", isFolder, event), uriOf(null))
			return stop()
		}
		val target = uriOf(path)
		val folder = (event and IS_DIRECTORY) != 0
		synchronized(pending) {
			val known = pending[target]
			when {
				(flags and FileObserver.MOVED_FROM) != 0 -> {
					movedFrom = target
					pending[target] = Change("renamed", folder, event)
				}
				(flags and FileObserver.MOVED_TO) != 0 -> {
					val from = movedFrom?.let(pending::get)
					if (from != null) from.newPath = target else pending[target] = Change("created", folder, event)
					movedFrom = null
				}
				(flags and FileObserver.DELETE) != 0 -> pending[target] = Change("deleted", folder, event)
				(flags and FileObserver.CREATE) != 0 -> pending[target] = Change("created", folder, event)
				// A file made and written in one go is still a new one.
				known == null -> pending[target] = Change("modified", folder, event)
			}
		}
		main.removeCallbacks(flushing)
		main.postDelayed(flushing, debounce)
	}

	private fun flush() {
		val changes = synchronized(pending) { pending.toMap().also { pending.clear() } }
		for ((path, change) in changes) tell(change, path)
	}

	private fun tell(change: Change, path: String) = emit(
		"change",
		mapOf(
			"type" to change.type,
			"path" to path,
			"isDirectory" to change.isFolder,
			"nativeEventFlags" to change.flags,
			"newPath" to change.newPath,
		),
	)

	private fun uriOf(path: String?): String {
		val target = if (path == null) file else File(file, path)
		return Uri.fromFile(target).toString()
	}
}
