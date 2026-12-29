package dev.sveltynx.sqlite

/**
 * The functions of `sveltynx_sqlite_c.h`, through `jni.c`. Those that can fail give SQLite's code, or
 * null instead of bytes, and then [error] has the message. Text is UTF-8, and ends with a zero.
 */
internal object Native {
	init {
		System.loadLibrary("sveltynx_sqlite")
	}

	/** What [open] and [encrypt] can give that is not SQLite's. */
	const val NO_ENCRYPTION = -1
	const val WRONG_KEY = -2

	external fun open(path: ByteArray, key: ByteArray?, data: ByteArray?, database: LongArray): Int

	/** Gives a database that has only its [error], and then 1 if the file changed. */
	external fun encrypt(path: ByteArray, key: ByteArray, oldKey: ByteArray?, answers: LongArray): Int
	external fun close(database: Long): Int
	external fun error(database: Long): ByteArray
	external fun interrupt(database: Long)
	external fun inTransaction(database: Long): Boolean
	external fun exec(database: Long, sql: ByteArray): Int
	external fun loadExtension(database: Long, path: ByteArray, entry: ByteArray?): Int
	external fun serialize(database: Long, name: ByteArray): ByteArray?
	external fun backup(database: Long, name: ByteArray, from: Long, fromName: ByteArray): Int
	external fun watch(database: Long)
	external fun changes(database: Long): ByteArray?

	external fun prepare(database: Long, sql: ByteArray, statement: LongArray): Int
	external fun finalize(database: Long, statement: Long): Int
	external fun reset(database: Long, statement: Long): Int
	external fun clear(statement: Long)
	external fun parameter(statement: Long, name: ByteArray): Int
	external fun bindNull(statement: Long, at: Int)
	external fun bindInteger(statement: Long, at: Int, value: Long)
	external fun bindReal(statement: Long, at: Int, value: Double)

	/** Without a zero at its end. */
	external fun bindText(statement: Long, at: Int, value: ByteArray)
	external fun bindBlob(statement: Long, at: Int, value: ByteArray)
	external fun fetch(database: Long, statement: Long, limit: Int, objects: Boolean): ByteArray?

	external fun createSession(database: Long, name: ByteArray, session: LongArray): Int
	external fun deleteSession(session: Long)
	external fun attach(database: Long, session: Long, table: ByteArray?): Int
	external fun enable(session: Long, enabled: Boolean)
	external fun changeset(database: Long, session: Long): ByteArray?
	external fun invert(database: Long, changeset: ByteArray): ByteArray?
	external fun apply(database: Long, changeset: ByteArray): Int
}
