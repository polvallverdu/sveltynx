import Foundation
import Sveltynx
import sveltynx_sqlite_c

private let memory = ":memory:"

/// SQLite, for `native.ts`. JavaScript has the number of each database, and of each statement and
/// session in it. Every call is there twice: one that the screen waits for, and one with a promise.
final class SQLiteModule: NativeModule {
	/// For `databases`, which the main thread and the queues read.
	private let lock = NSLock()
	private var databases: [Int: Database] = [:]
	/// One at a time opens, closes or deletes. It is taken after a database's own lock.
	private let opening = NSLock()
	private let files = DispatchQueue(label: "dev.sveltynx.sqlite.files", qos: .userInitiated)
	private var nextId = 1
	private var isDestroyed = false

	override func define() {
		function("directory") { _ in
			try FileManager.default
				.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
				.appendingPathComponent("SQLite").path
		}

		// The module may be gone when its turn in a queue comes.
		let open = { [weak self] (args: Args) throws -> Any? in
			guard let self else { throw closed() }
			return try self.open(args.string(0), OpenOptions(args.options(1)), args.dataOrNil(2))
		}
		let delete = { [weak self] (args: Args) throws -> Any? in
			guard let self else { throw closed() }
			return try self.delete(args.string(0))
		}
		let encrypt = { [weak self] (args: Args) throws -> Any? in
			guard let self else { throw closed() }
			return try self.encrypt(args.string(0), args.string(1), args.stringOrNil(2))
		}
		for (name, body) in [("open", open), ("delete", delete), ("encrypt", encrypt)] {
			function(name, body)
			asyncFunction(name, on: { [unowned self] _ in self.files }, body)
		}

		function("interrupt") { [unowned self] args in try self.find(args.int(0)).interrupt() }
		database("close") { [unowned self] database, _ in try self.close(database) }
		database("inTransaction") { database, _ in try database.inTransaction() }
		database("exec") { database, args in try database.exec(args.string(1)) }
		database("serialize") { database, args in try database.serialize(args.string(1)) }
		database("loadExtension") { database, args in
			try database.loadExtension(args.string(1), args.stringOrNil(2))
		}
		database("backup") { [unowned self] database, args in
			let from = try self.find(args.int(2))
			// Two backups that cross would wait for each other for ever.
			while !from.lock.try() {
				database.lock.unlock()
				Thread.sleep(forTimeInterval: 0.001)
				database.lock.lock()
			}
			defer { from.lock.unlock() }
			try database.backup(args.string(1), from: from, args.string(3))
			return nil
		}

		database("prepare") { database, args in try database.prepare(args.string(1)) }
		database("fetch") { database, args in
			try database.fetch(args.int(1), args[2], limit: args.int(3), objects: args.bool(4))
		}
		database("query") { database, args in
			try database.query(args.string(1), args[2], limit: args.int(3))
		}
		database("reset") { database, args in try database.reset(args.int(1)) }
		database("finalize") { database, args in try database.finalize(args.int(1)) }

		database("createSession") { database, args in try database.createSession(args.string(1)) }
		database("closeSession") { database, args in try database.closeSession(args.int(1)) }
		database("attach") { database, args in try database.attach(args.int(1), args.stringOrNil(2)) }
		database("enable") { database, args in try database.enable(args.int(1), args.bool(2)) }
		database("changeset") { database, args in try database.changeset(args.int(1)) }
		database("invertedChangeset") { database, args in
			try database.invert(database.changeset(args.int(1)))
		}
		database("invert") { database, args in try database.invert(args.data(1)) }
		database("apply") { database, args in try database.apply(args.data(1)) }
	}

	private func find(_ id: Int) throws -> Database {
		lock.lock()
		defer { lock.unlock() }
		guard let database = databases[id] else { throw closed() }
		return database
	}

	/// A call whose first argument is the database. Those with a promise run in order.
	private func database(_ name: String, _ body: @escaping (Database, Args) throws -> Any?) {
		let call = { [weak self] (args: Args) throws -> Any? in
			guard let self else { throw closed() }
			let database = try self.find(args.int(0))
			database.lock.lock()
			defer {
				// The listeners run after this call, and before whoever waits for its promise.
				if let changes = database.changes() { self.emit("changes", changes) }
				database.lock.unlock()
			}
			return try body(database, args)
		}
		function(name, call)
		asyncFunction(name, on: { [unowned self] args in try self.find(args.int(0)).queue }, call)
	}

	/// Two that open the same file share a connection, unless they say otherwise.
	private func open(_ path: String, _ options: OpenOptions, _ data: Data?) throws -> Int {
		opening.lock()
		defer { opening.unlock() }
		if isDestroyed { throw closed() }
		let file = resolve(path)
		if data == nil, !options.useNewConnection {
			lock.lock()
			let shared = databases.values.first { $0.path == file && $0.options == options }
			lock.unlock()
			if let shared {
				shared.users += 1
				return shared.id
			}
		}
		if file != memory {
			// SQLite says what is wrong if there is no folder.
			try? FileManager.default.createDirectory(
				atPath: (file as NSString).deletingLastPathComponent, withIntermediateDirectories: true)
		}
		var opened: OpaquePointer?
		let code: Int32
		if let data {
			code = data.withUnsafeBytes { bytes in
				// Without an address there would be no data at all.
				bytes.isEmpty
					? sq_open(file, options.encryptionKey, "", 0, &opened)
					: sq_open(file, options.encryptionKey, bytes.baseAddress, Int64(bytes.count), &opened)
			}
		} else {
			code = sq_open(file, options.encryptionKey, nil, 0, &opened)
		}
		guard code == 0, let handle = opened else {
			throw failure(code, opened, "ERR_OPEN_DATABASE", "Could not open database \(path)")
		}
		if options.enableChangeListener { sq_watch(handle) }
		// One made from bytes is its own, and no other `:memory:`.
		let database = Database(id: nextId, path: data == nil ? file : "", options: options, handle: handle)
		nextId += 1
		lock.lock()
		databases[database.id] = database
		lock.unlock()
		return database.id
	}

	/// What went wrong with a database that did not open, which this closes.
	private func failure(_ code: Int32, _ handle: OpaquePointer?, _ name: String, _ what: String) -> ModuleError {
		let message = String(cString: sq_error(handle))
		_ = sq_close(handle)
		switch code {
		case SQ_NO_ENCRYPTION: return ModuleError("ERR_NO_ENCRYPTION", "\(what). \(message)")
		case SQ_WRONG_KEY: return ModuleError("ERR_WRONG_ENCRYPTION_KEY", "\(what). \(message)")
		default: return ModuleError(name, "\(what). \(message)")
		}
	}

	/// Gives whether it did anything.
	private func encrypt(_ path: String, _ key: String, _ oldKey: String?) throws -> Any? {
		opening.lock()
		defer { opening.unlock() }
		let file = resolve(path)
		lock.lock()
		let isOpen = databases.values.contains { $0.path == file }
		lock.unlock()
		if isOpen {
			throw ModuleError(
				"ERR_ENCRYPT_DATABASE",
				"Unable to encrypt database '\(path)' that is currently open. Encrypt it before you open it.")
		}
		var opened: OpaquePointer?
		var changed: Int32 = 0
		let code = sq_encrypt(file, key, oldKey, &changed, &opened)
		guard code == 0 else {
			throw failure(code, opened, "ERR_ENCRYPT_DATABASE", "Could not encrypt database \(path)")
		}
		_ = sq_close(opened)
		return changed != 0
	}

	private func close(_ database: Database) throws -> Any? {
		opening.lock()
		defer { opening.unlock() }
		if database.users > 1 {
			database.users -= 1
			return nil
		}
		try database.close()
		lock.lock()
		databases.removeValue(forKey: database.id)
		lock.unlock()
		return nil
	}

	private func delete(_ path: String) throws -> Any? {
		opening.lock()
		defer { opening.unlock() }
		let file = resolve(path)
		lock.lock()
		let isOpen = databases.values.contains { $0.path == file }
		lock.unlock()
		if isOpen {
			throw ModuleError(
				"ERR_DELETE_DATABASE",
				"Unable to delete database '\(path)' that is currently open. Close it prior to deletion.")
		}
		if file == memory { return nil }
		let manager = FileManager.default
		guard manager.fileExists(atPath: file) else {
			throw ModuleError("ERR_DATABASE_NOT_FOUND", "Database '\(path)' not found")
		}
		do {
			try manager.removeItem(atPath: file)
		} catch {
			throw ModuleError(
				"ERR_DELETE_DATABASE_FILE", "Unable to delete the database file for '\(path)' database")
		}
		for end in ["-journal", "-wal", "-shm"] { try? manager.removeItem(atPath: file + end) }
		return nil
	}

	private func resolve(_ path: String) -> String {
		if path == memory { return path }
		let file = path.hasPrefix("file:") ? URL(string: path)?.path ?? path : path
		return URL(fileURLWithPath: file).standardizedFileURL.path
	}

	override func onDestroy() {
		opening.lock()
		isDestroyed = true
		opening.unlock()
		lock.lock()
		var left = Array(databases.values)
		databases = [:]
		lock.unlock()
		// The screen waits here, so it does not wait for one database while that one waits for another.
		while !left.isEmpty {
			left.removeAll { database in
				// The page is gone, and so is whoever waits for a long query. One that was about to start
				// does not see the first interrupt.
				try? database.interrupt()
				guard database.lock.try() else { return false }
				defer { database.lock.unlock() }
				try? database.close(finalize: true)
				return true
			}
			if !left.isEmpty { Thread.sleep(forTimeInterval: 0.001) }
		}
	}
}
