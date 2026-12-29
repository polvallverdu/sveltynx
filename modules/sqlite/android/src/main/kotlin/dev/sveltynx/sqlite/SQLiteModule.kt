package dev.sveltynx.sqlite

import android.net.Uri
import dev.sveltynx.Args
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import kotlin.concurrent.withLock
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

private const val MEMORY = ":memory:"

/**
 * SQLite, for `native.ts`. JavaScript has the number of each database, and of each statement and
 * session in it. Every call is there twice: one that the screen waits for, and one with a promise.
 */
class SQLiteModule : Module() {
	private val databases = ConcurrentHashMap<Int, Database>()
	private val files = Dispatchers.IO.limitedParallelism(1)
	private var nextId = 1
	private var isDestroyed = false

	init {
		function("directory") { File(context.filesDir, "SQLite").path }

		for ((name, body) in mapOf<String, (Args) -> Any?>(
			"open" to { args -> open(args.string(0), OpenOptions(args.options(1)), args.bytesOrNull(2)) },
			"delete" to { args -> delete(args.string(0)) },
			"encrypt" to { args -> encrypt(args.string(0), args.string(1), args.stringOrNull(2)) },
		)) {
			function(name, body)
			asyncFunction(name, files) { args -> body(args) }
		}

		function("interrupt") { args -> find(args.int(0)).interrupt() }
		database("close") { close(this) }
		database("inTransaction") { inTransaction() }
		database("exec") { args -> exec(args.string(1)) }
		database("serialize") { args -> serialize(args.string(1)) }
		database("loadExtension") { args -> loadExtension(args.string(1), args.stringOrNull(2)) }
		database("backup") { args ->
			val from = find(args.int(2))
			locked(from) { backup(args.string(1), from, args.string(3)) }
		}

		database("prepare") { args -> prepare(args.string(1)) }
		database("fetch") { args -> fetch(args.int(1), args[2], args.int(3), args.boolean(4)) }
		database("query") { args -> query(args.string(1), args[2], args.int(3)) }
		database("reset") { args -> reset(args.int(1)) }
		database("finalize") { args -> finalize(args.int(1)) }

		database("createSession") { args -> createSession(args.string(1)) }
		database("closeSession") { args -> closeSession(args.int(1)) }
		database("attach") { args -> attach(args.int(1), args.stringOrNull(2)) }
		database("enable") { args -> enable(args.int(1), args.boolean(2)) }
		database("changeset") { args -> changeset(args.int(1)) }
		database("invertedChangeset") { args -> invert(changeset(args.int(1))) }
		database("invert") { args -> invert(args.bytes(1)) }
		database("apply") { args -> apply(args.bytes(1)) }
	}

	private fun find(id: Int) = databases[id] ?: throw closed()

	/** A call whose first argument is the database. Those with a promise run in order. */
	private fun database(name: String, body: Database.(Args) -> Any?) {
		val call = { args: Args ->
			val database = find(args.int(0))
			database.lock.withLock {
				try {
					database.body(args)
				} finally {
					// The listeners run after this call, and before whoever waits for its promise.
					database.changes()?.let { scope.launch { emit("changes", it) } }
				}
			}
		}
		function(name, call)
		asyncFunction(name, { args -> find(args.int(0)).queue }) { args -> call(args) }
	}

	/** Two backups that cross would wait for each other for ever. */
	private fun Database.locked(other: Database, body: () -> Unit) {
		while (!other.lock.tryLock()) {
			lock.unlock()
			Thread.sleep(1)
			lock.lock()
		}
		try {
			body()
		} finally {
			other.lock.unlock()
		}
	}

	/** Two that open the same file share a connection, unless they say otherwise. */
	@Synchronized
	private fun open(path: String, options: OpenOptions, data: ByteArray?): Int {
		if (isDestroyed) throw closed()
		val file = resolve(path)
		if (data == null && !options.useNewConnection) {
			databases.values.find { it.path == file && it.options == options }?.let {
				it.users++
				return it.id
			}
		}
		if (file != MEMORY) File(file).parentFile?.mkdirs()
		val handle = LongArray(1)
		val code = Native.open(file.zero(), options.encryptionKey?.zero(), data, handle)
		if (code != 0) throw failure(code, handle[0], "ERR_OPEN_DATABASE", "Could not open database $path")
		if (options.enableChangeListener) Native.watch(handle[0])
		// One made from bytes is its own, and no other `:memory:`.
		val database = Database(nextId++, if (data == null) file else "", options, handle[0])
		databases[database.id] = database
		return database.id
	}

	/** What went wrong with a database that did not open, which this closes. */
	private fun failure(code: Int, handle: Long, name: String, what: String): ModuleError {
		val message = String(Native.error(handle))
		Native.close(handle)
		return ModuleError(
			when (code) {
				Native.NO_ENCRYPTION -> "ERR_NO_ENCRYPTION"
				Native.WRONG_KEY -> "ERR_WRONG_ENCRYPTION_KEY"
				else -> name
			},
			"$what. $message",
		)
	}

	/** Gives whether it did anything. */
	@Synchronized
	private fun encrypt(path: String, key: String, oldKey: String?): Boolean {
		val file = resolve(path)
		if (databases.values.any { it.path == file }) {
			throw ModuleError(
				"ERR_ENCRYPT_DATABASE",
				"Unable to encrypt database '$path' that is currently open. Encrypt it before you open it.",
			)
		}
		val answers = LongArray(2)
		val code = Native.encrypt(file.zero(), key.zero(), oldKey?.zero(), answers)
		if (code != 0) throw failure(code, answers[0], "ERR_ENCRYPT_DATABASE", "Could not encrypt database $path")
		Native.close(answers[0])
		return answers[1] != 0L
	}

	@Synchronized
	private fun close(database: Database) {
		if (database.users > 1) {
			database.users--
			return
		}
		database.close()
		databases.remove(database.id)
	}

	@Synchronized
	private fun delete(path: String) {
		val file = resolve(path)
		if (databases.values.any { it.path == file }) {
			throw ModuleError(
				"ERR_DELETE_DATABASE",
				"Unable to delete database '$path' that is currently open. Close it prior to deletion.",
			)
		}
		if (file == MEMORY) return
		if (!File(file).exists()) throw ModuleError("ERR_DATABASE_NOT_FOUND", "Database '$path' not found")
		if (!File(file).delete()) {
			throw ModuleError("ERR_DELETE_DATABASE_FILE", "Unable to delete the database file for '$path' database")
		}
		for (end in listOf("-journal", "-wal", "-shm")) File(file + end).delete()
	}

	private fun resolve(path: String): String {
		if (path == MEMORY) return path
		return File((if (path.startsWith("file:")) Uri.parse(path).path else path).orEmpty()).canonicalPath
	}

	override fun onDestroy() {
		synchronized(this) { isDestroyed = true }
		val left = databases.values.toMutableList()
		databases.clear()
		// The screen waits here, so it does not wait for one database while that one waits for another.
		while (left.isNotEmpty()) {
			left.removeAll { database ->
				// The page is gone, and so is whoever waits for a long query. One that was about to start
				// does not see the first interrupt.
				runCatching { database.interrupt() }
				if (!database.lock.tryLock()) return@removeAll false
				try {
					runCatching { database.close(finalize = true) }
				} finally {
					database.lock.unlock()
				}
				true
			}
			if (left.isNotEmpty()) Thread.sleep(1)
		}
	}
}
