import Foundation
import Sveltynx
import sveltynx_sqlite_c

func closed() -> ModuleError { ModuleError("ERR_ACCESS_CLOSED_RESOURCE", "Access to closed resource") }

struct OpenOptions: Equatable {
	let enableChangeListener: Bool
	let useNewConnection: Bool
	let finalizeUnusedStatementsBeforeClosing: Bool
	let encryptionKey: String?

	init(_ options: Options) throws {
		enableChangeListener = try options.boolOrNil("enableChangeListener") ?? false
		useNewConnection = try options.boolOrNil("useNewConnection") ?? false
		finalizeUnusedStatementsBeforeClosing =
			try options.boolOrNil("finalizeUnusedStatementsBeforeClosing") ?? true
		encryptionKey = try options.stringOrNil("encryptionKey")
	}
}

/// A connection. Everything here but `interrupt` needs `lock`, as JavaScript calls from two threads.
final class Database {
	let id: Int
	let path: String
	let options: OpenOptions
	let lock = NSRecursiveLock()
	/// The async calls wait for each other here.
	let queue = DispatchQueue(label: "dev.sveltynx.sqlite", qos: .userInitiated)
	/// How many times it was opened. Each has to close it.
	var users = 1

	private var handle: OpaquePointer?
	/// Away from `lock`, as a query that has it is what `interrupt` ends.
	private let closing = NSLock()
	/// SQLite has no statement for an empty text, and gives nil.
	private var statements: [Int: OpaquePointer?] = [:]
	private var sessions: [Int: OpaquePointer] = [:]
	private var nextId = 1

	init(id: Int, path: String, options: OpenOptions, handle: OpaquePointer) {
		self.id = id
		self.path = path
		self.options = options
		self.handle = handle
	}

	private func open() throws -> OpaquePointer {
		guard let handle else { throw closed() }
		return handle
	}

	private func failure() -> ModuleError {
		ModuleError("ERR_INTERNAL_SQLITE_ERROR", String(cString: sq_error(handle)))
	}

	private func check(_ code: Int32) throws {
		if code != 0 { throw failure() }
	}

	/// The bytes that `body` fills in.
	private func bytes(_ body: (UnsafeMutablePointer<sq_buffer>) -> Int32) throws -> Data {
		var buffer = sq_buffer()
		try check(body(&buffer))
		defer { sq_free(buffer.bytes) }
		guard let start = buffer.bytes else { return Data() }
		return Data(bytes: start, count: Int(buffer.length))
	}

	func close(finalize: Bool? = nil) throws {
		closing.lock()
		defer { closing.unlock() }
		let handle = try open()
		sessions.values.forEach(sq_session_delete)
		sessions = [:]
		if finalize ?? options.finalizeUnusedStatementsBeforeClosing {
			for statement in statements.values { _ = sq_finalize(handle, statement) }
			statements = [:]
		}
		try check(sq_close(handle))
		self.handle = nil
		statements = [:]
	}

	func interrupt() throws {
		guard closing.try() else {
			throw ModuleError(
				"ERR_DATABASE_CLOSING",
				"Cannot interrupt while the database is closing. Interrupt pending operations before closing.")
		}
		defer { closing.unlock() }
		sq_interrupt(try open())
	}

	func inTransaction() throws -> Bool { sq_in_transaction(try open()) != 0 }

	func exec(_ sql: String) throws { try check(sq_exec(open(), sql)) }

	func loadExtension(_ path: String, _ entry: String?) throws {
		try check(sq_load_extension(open(), path, entry))
	}

	func serialize(_ name: String) throws -> Data {
		let handle = try open()
		return try bytes { sq_serialize(handle, name, $0) }
	}

	func backup(_ name: String, from: Database, _ fromName: String) throws {
		try check(sq_backup(open(), name, from.open(), fromName))
	}

	/// JSON, or nil if nothing changed or nobody asked.
	func changes() -> String? {
		guard options.enableChangeListener, let handle else { return nil }
		var buffer = sq_buffer()
		sq_changes(handle, &buffer)
		guard let start = buffer.bytes else { return nil }
		defer { sq_free(start) }
		return text(buffer)
	}

	private func text(_ buffer: sq_buffer) -> String {
		String(decoding: UnsafeRawBufferPointer(start: buffer.bytes, count: Int(buffer.length)), as: UTF8.self)
	}

	private func compile(_ sql: String) throws -> OpaquePointer? {
		var statement: OpaquePointer?
		let handle = try open()
		var source = sql
		try check(source.withUTF8 { bytes in
			// An empty text may have no address, and SQLite wants one.
			bytes.isEmpty
				? sq_prepare(handle, "", 0, &statement)
				: bytes.withMemoryRebound(to: CChar.self) { sq_prepare(handle, $0.baseAddress, Int32($0.count), &statement) }
		})
		return statement
	}

	func prepare(_ sql: String) throws -> Int {
		let statement = try compile(sql)
		defer { nextId += 1 }
		statements.updateValue(statement, forKey: nextId)
		return nextId
	}

	private func statement(_ id: Int) throws -> OpaquePointer? {
		_ = try open()
		guard let statement = statements[id] else { throw closed() }
		return statement
	}

	/// Starts again with these parameters, or goes on without any.
	func fetch(_ id: Int, _ params: Any?, limit: Int, objects: Bool) throws -> String {
		let statement = try self.statement(id)
		if let params {
			sq_clear(statement)
			try bind(statement, params)
		}
		return try fetch(statement, limit: limit, objects: objects)
	}

	private func fetch(_ statement: OpaquePointer?, limit: Int, objects: Bool) throws -> String {
		var buffer = sq_buffer()
		try check(sq_fetch(open(), statement, Int32(limit), objects ? 1 : 0, &buffer))
		defer { sq_free(buffer.bytes) }
		return text(buffer)
	}

	/// A statement from its start to its end.
	func query(_ sql: String, _ params: Any?, limit: Int) throws -> String {
		let statement = try compile(sql)
		defer { _ = sq_finalize(handle, statement) }
		try bind(statement, params)
		return try fetch(statement, limit: limit, objects: true)
	}

	func reset(_ id: Int) throws { try check(sq_reset(open(), statement(id))) }

	func finalize(_ id: Int) throws {
		let statement = try self.statement(id)
		// SQLite ends it even when it answers with an error, which is the last one of the statement.
		statements.removeValue(forKey: id)
		try check(sq_finalize(open(), statement))
	}

	private func bind(_ statement: OpaquePointer?, _ params: Any?) throws {
		if let list = params as? Args {
			for at in 0..<list.count { try bind(statement, Int32(at + 1), list[at]) }
		} else if let named = params as? Options {
			for name in named.keys {
				let at = sq_parameter(statement, name)
				if at > 0 { try bind(statement, at, named[name]) }
			}
		}
	}

	private func bind(_ statement: OpaquePointer?, _ at: Int32, _ value: Any?) throws {
		switch value {
		case nil: sq_bind_null(statement, at)
		case var text as String:
			text.withUTF8 { bytes in
				if bytes.isEmpty { return sq_bind_text(statement, at, "", 0) }
				bytes.withMemoryRebound(to: CChar.self) { sq_bind_text(statement, at, $0.baseAddress, Int32($0.count)) }
			}
		case let data as Data:
			data.withUnsafeBytes { sq_bind_blob(statement, at, $0.baseAddress, Int32($0.count)) }
		case let number as NSNumber:
			// A boolean is one too, and gives 1 or 0.
			let value = number.doubleValue
			// JavaScript does not tell 1 from 1.0, and SQLite does.
			if value.rounded() == value, abs(value) < 9e18 {
				sq_bind_integer(statement, at, Int64(value))
			} else {
				sq_bind_real(statement, at, value)
			}
		default:
			throw ModuleError("ERR_INVALID_BIND_PARAMETER", "SQLite cannot take an object as a parameter")
		}
	}

	func createSession(_ name: String) throws -> Int {
		var session: OpaquePointer?
		try check(sq_session_create(open(), name, &session))
		defer { nextId += 1 }
		sessions[nextId] = session
		return nextId
	}

	private func session(_ id: Int) throws -> OpaquePointer {
		_ = try open()
		guard let session = sessions[id] else { throw closed() }
		return session
	}

	func closeSession(_ id: Int) throws {
		sq_session_delete(try session(id))
		sessions.removeValue(forKey: id)
	}

	func attach(_ id: Int, _ table: String?) throws { try check(sq_session_attach(open(), session(id), table)) }

	func enable(_ id: Int, _ enabled: Bool) throws { sq_session_enable(try session(id), enabled ? 1 : 0) }

	func changeset(_ id: Int) throws -> Data {
		let (handle, session) = (try open(), try self.session(id))
		return try bytes { sq_session_changeset(handle, session, $0) }
	}

	func invert(_ changeset: Data) throws -> Data {
		let handle = try open()
		return try changeset.withUnsafeBytes { source in
			try bytes { sq_changeset_invert(handle, source.baseAddress, Int32(source.count), $0) }
		}
	}

	func apply(_ changeset: Data) throws {
		let handle = try open()
		try check(changeset.withUnsafeBytes { sq_changeset_apply(handle, $0.baseAddress, Int32($0.count)) })
	}
}
