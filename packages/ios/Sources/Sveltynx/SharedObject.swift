import Foundation

/// A native object that JavaScript holds, such as an open file or a player. Its module declares its
/// class with `sharedClass`. JavaScript knows it by a number until it calls `release()`, or the page
/// is gone; then `onRelease` runs.
open class SharedObject {
	weak var host: ModuleHost?
	var definition: AnySharedClass?
	var id = 0
	private var observed: Set<String> = []
	private let lock = NSLock()

	public init() {}

	/// Whether JavaScript holds it now.
	public var isShared: Bool { lock.locked { id != 0 } }

	/// Tells whoever listens with `addListener` on this object. Without a listener it does nothing.
	public func emit(_ event: String, _ data: Any? = nil) {
		DispatchQueue.main.async { [weak self] in
			guard let self, self.isObserved(event) else { return }
			self.host?.emit(self, event, data)
		}
	}

	/// The first listener of an event came, or the last one left.
	open func onObserve(_ event: String, observed: Bool) {}

	/// JavaScript let it go, or the page is gone. What it opened has to be closed here.
	open func onRelease() {}

	func observe(_ event: String, _ on: Bool) {
		lock.locked {
			if on {
				observed.insert(event)
			} else {
				observed.remove(event)
			}
		}
		onObserve(event, observed: on)
	}

	func isObserved(_ event: String) -> Bool { lock.locked { observed.contains(event) } }

	func released() {
		lock.locked {
			observed = []
			id = 0
		}
		host = nil
		onRelease()
	}
}

/// What `SharedClass` keeps, without its type.
public class AnySharedClass {
	public let name: String
	weak var module: NativeModule?
	var make: ((Args) throws -> SharedObject)?
	var functions: [String: (SharedObject, Args) throws -> Any?] = [:]
	var asyncFunctions: [String: (SharedObject, Args) async throws -> Any?] = [:]
	var getters: [String: (SharedObject) throws -> Any?] = [:]
	var setters: [String: (SharedObject, Args) throws -> Void] = [:]

	init(_ name: String) { self.name = name }

	func isExactly(_ object: SharedObject) -> Bool { false }
	func isInstance(_ object: SharedObject) -> Bool { false }

	/// What JavaScript builds its class from.
	func describe() -> [String: Any] {
		[
			"functions": Array(functions.keys),
			"asyncFunctions": Array(asyncFunctions.keys),
			"getters": Array(getters.keys),
			"setters": Array(setters.keys),
			"constructor": make != nil,
		]
	}
}

/// What JavaScript can do with the objects of one class. A module declares it in `define`:
///
/// ```swift
/// sharedClass("Counter", Counter.self) { counter in
/// 	counter.constructor { args in Counter(try args.intOrNil(0) ?? 0) }
/// 	counter.function("add") { counter, args in counter.add(try args.int(0)) }
/// 	counter.property("count", get: { $0.count }) { counter, args in counter.count = try args.int(0) }
/// }
/// ```
public final class SharedClass<Type: SharedObject>: AnySharedClass {
	override func isExactly(_ object: SharedObject) -> Bool { Swift.type(of: object) == Type.self }
	override func isInstance(_ object: SharedObject) -> Bool { object is Type }

	/// What `new` does in JavaScript. Without it, only the module's functions make objects.
	public func constructor(_ body: @escaping (Args) throws -> Type) {
		make = body
	}

	/// JavaScript waits for it, and so does the screen. It runs on the main thread.
	public func function(_ name: String, _ body: @escaping (Type, Args) throws -> Any?) {
		functions[name] = { target, args in try body(Self.cast(target), args) }
	}

	/// JavaScript gets a promise. Several run at once, away from the main thread.
	public func asyncFunction(_ name: String, _ body: @escaping (Type, Args) async throws -> Any?) {
		asyncFunctions[name] = { target, args in try await body(Self.cast(target), args) }
	}

	/// A value JavaScript reads, and sets too if there is `set`. Both run on the main thread.
	public func property(
		_ name: String, get: @escaping (Type) throws -> Any?, set: ((Type, Args) throws -> Void)? = nil
	) {
		getters[name] = { target in try get(Self.cast(target)) }
		if let set { setters[name] = { target, args in try set(Self.cast(target), args) } }
	}

	private static func cast(_ target: SharedObject) throws -> Type {
		guard let typed = target as? Type else {
			throw ModuleError("ERR_INVALID_ARGUMENT", "This object is not a \(Type.self)")
		}
		return typed
	}
}

/// The objects JavaScript holds in one page, by number. Async functions give objects too, so it
/// takes a lock.
final class SharedObjects {
	private weak var host: ModuleHost?
	private var objects: [Int: SharedObject] = [:]
	private var last = 0
	private let lock = NSLock()

	/// Of every page, so a check can see that a page that is gone left none behind.
	private static let liveLock = NSLock()
	private static var liveCount = 0
	static var live: Int { liveLock.locked { liveCount } }
	private static func count(_ change: Int) { liveLock.locked { liveCount += change } }

	init(host: ModuleHost) { self.host = host }

	/// The number of the object, which it gets the first time JavaScript does.
	func share(_ target: SharedObject) throws -> Int {
		let found = target.definition == nil ? host?.classOf(target) : nil
		return try lock.locked {
			if target.id != 0 {
				guard target.host === host else {
					throw ModuleError("ERR_INVALID_VALUE", "This object belongs to another page")
				}
				return target.id
			}
			guard let definition = target.definition ?? found else {
				throw ModuleError("ERR_INVALID_VALUE", "No module declares the class of \(type(of: target))")
			}
			target.definition = definition
			last += 1
			target.id = last
			target.host = host
			objects[last] = target
			Self.count(1)
			return last
		}
	}

	func find(_ id: Int) -> SharedObject? { lock.locked { objects[id] } }

	func release(_ id: Int) {
		guard let target = lock.locked({ objects.removeValue(forKey: id) }) else { return }
		Self.count(-1)
		target.released()
	}

	func releaseAll() {
		let all = lock.locked {
			defer { objects = [:] }
			return Array(objects.values)
		}
		Self.count(-all.count)
		all.forEach { $0.released() }
	}
}

extension NSLock {
	/// As `withLock` of iOS 16.
	@discardableResult
	func locked<Result>(_ body: () throws -> Result) rethrows -> Result {
		lock()
		defer { unlock() }
		return try body()
	}
}
