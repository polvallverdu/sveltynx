package dev.sveltynx.sqlite

import dev.sveltynx.Args
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import kotlinx.coroutines.Dispatchers

/** Text for C. */
internal fun String.zero() = (this + '\u0000').toByteArray()

internal fun closed() = ModuleError("ERR_ACCESS_CLOSED_RESOURCE", "Access to closed resource")

internal data class OpenOptions(
	val enableChangeListener: Boolean,
	val useNewConnection: Boolean,
	val finalizeUnusedStatementsBeforeClosing: Boolean,
	val encryptionKey: String?,
) {
	constructor(options: Options) : this(
		options.booleanOrNull("enableChangeListener") ?: false,
		options.booleanOrNull("useNewConnection") ?: false,
		options.booleanOrNull("finalizeUnusedStatementsBeforeClosing") ?: true,
		options.stringOrNull("encryptionKey"),
	)
}

/** A connection. Everything here but [interrupt] needs [lock], as JavaScript calls from two threads. */
internal class Database(val id: Int, val path: String, val options: OpenOptions, private var handle: Long) {
	val lock = ReentrantLock()

	/** The async calls wait for each other here, and not on threads. */
	val queue = Dispatchers.IO.limitedParallelism(1)

	/** How many times it was opened. Each has to close it. */
	var users = 1

	/** Away from [lock], as a query that has it is what [interrupt] ends. */
	private val closing = ReentrantLock()
	private val statements = mutableMapOf<Int, Long>()
	private val sessions = mutableMapOf<Int, Long>()
	private var nextId = 1

	private val open get() = if (handle == 0L) throw closed() else handle

	private fun failure() = ModuleError("ERR_INTERNAL_SQLITE_ERROR", String(Native.error(handle)))

	private fun check(code: Int) {
		if (code != 0) throw failure()
	}

	fun close(finalize: Boolean = options.finalizeUnusedStatementsBeforeClosing) = closing.withLock {
		sessions.values.forEach(Native::deleteSession)
		sessions.clear()
		if (finalize) {
			statements.values.forEach { Native.finalize(open, it) }
			statements.clear()
		}
		check(Native.close(open))
		handle = 0
		statements.clear()
	}

	fun interrupt() {
		if (!closing.tryLock()) {
			throw ModuleError(
				"ERR_DATABASE_CLOSING",
				"Cannot interrupt while the database is closing. Interrupt pending operations before closing.",
			)
		}
		try {
			Native.interrupt(open)
		} finally {
			closing.unlock()
		}
	}

	fun inTransaction() = Native.inTransaction(open)

	fun exec(sql: String) = check(Native.exec(open, sql.zero()))

	fun loadExtension(path: String, entry: String?) =
		check(Native.loadExtension(open, path.zero(), entry?.zero()))

	fun serialize(name: String) = Native.serialize(open, name.zero()) ?: throw failure()

	fun backup(name: String, from: Database, fromName: String) =
		check(Native.backup(open, name.zero(), from.open, fromName.zero()))

	/** JSON, or null if nothing changed or nobody asked. */
	fun changes() = if (handle == 0L || !options.enableChangeListener) null else Native.changes(handle)?.let { String(it) }

	private fun compile(sql: String): Long {
		val statement = LongArray(1)
		check(Native.prepare(open, sql.zero(), statement))
		return statement[0]
	}

	fun prepare(sql: String): Int {
		val statement = compile(sql)
		return nextId++.also { statements[it] = statement }
	}

	private fun statement(id: Int): Long {
		open
		return statements[id] ?: throw closed()
	}

	/** Starts again with these parameters, or goes on without any. */
	fun fetch(id: Int, params: Any?, limit: Int, objects: Boolean): String {
		val statement = statement(id)
		if (params != null) {
			Native.clear(statement)
			bind(statement, params)
		}
		return fetch(statement, limit, objects)
	}

	private fun fetch(statement: Long, limit: Int, objects: Boolean) =
		String(Native.fetch(handle, statement, limit, objects) ?: throw failure())

	/** A statement from its start to its end. */
	fun query(sql: String, params: Any?, limit: Int): String {
		val statement = compile(sql)
		try {
			bind(statement, params)
			return fetch(statement, limit, true)
		} finally {
			Native.finalize(handle, statement)
		}
	}

	fun reset(id: Int) = check(Native.reset(open, statement(id)))

	fun finalize(id: Int) {
		val statement = statement(id)
		// SQLite ends it even when it answers with an error, which is the last one of the statement.
		statements.remove(id)
		check(Native.finalize(handle, statement))
	}

	private fun bind(statement: Long, params: Any?) {
		when (params) {
			is Args -> for (at in 0 until params.size) bind(statement, at + 1, params[at])
			is Options -> for (name in params.keys) {
				val at = Native.parameter(statement, name.zero())
				if (at > 0) bind(statement, at, params[name])
			}
		}
	}

	private fun bind(statement: Long, at: Int, value: Any?) = when (value) {
		null -> Native.bindNull(statement, at)
		is String -> Native.bindText(statement, at, value.toByteArray())
		is Boolean -> Native.bindInteger(statement, at, if (value) 1 else 0)
		is ByteArray -> Native.bindBlob(statement, at, value)
		is Number -> {
			val number = value.toDouble()
			// JavaScript does not tell 1 from 1.0, and SQLite does.
			if (number % 1.0 == 0.0 && number > -9e18 && number < 9e18) {
				Native.bindInteger(statement, at, number.toLong())
			} else {
				Native.bindReal(statement, at, number)
			}
		}
		else -> throw ModuleError("ERR_INVALID_BIND_PARAMETER", "SQLite cannot take an object as a parameter")
	}

	fun createSession(name: String): Int {
		val session = LongArray(1)
		check(Native.createSession(open, name.zero(), session))
		return nextId++.also { sessions[it] = session[0] }
	}

	private fun session(id: Int): Long {
		open
		return sessions[id] ?: throw closed()
	}

	fun closeSession(id: Int) {
		Native.deleteSession(session(id))
		sessions.remove(id)
	}

	fun attach(id: Int, table: String?) = check(Native.attach(open, session(id), table?.zero()))

	fun enable(id: Int, enabled: Boolean) = Native.enable(session(id), enabled)

	fun changeset(id: Int) = Native.changeset(open, session(id)) ?: throw failure()

	fun invert(changeset: ByteArray) = Native.invert(open, changeset) ?: throw failure()

	fun apply(changeset: ByteArray) = check(Native.apply(open, changeset))
}
