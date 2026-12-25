import Lynx
import UIKit

/// The modules of one page, or of the engine that runs background tasks, which has no controller.
/// Each is made when JavaScript first asks for it.
final class ModuleHost {
	weak var controller: SveltynxViewController?
	/// The engine of background tasks, if these are its modules.
	weak var tasks: TaskRuntime?
	private var modules: [String: NativeModule] = [:]
	private var observed: Set<String> = []
	private var events: [[String: Any]] = []
	private var listener: LynxCallbackBlock?
	private var isDelivering = false
	private(set) lazy var objects = SharedObjects(host: self)
	/// The classes of the modules made so far. Async functions read them too, so they take a lock.
	private var classes: [AnySharedClass] = []
	private let classLock = NSLock()

	/// The modules behind the globals of `packages/core`, which every app has.
	private static let builtIn: [String: NativeModule.Type] = {
		var modules: [String: NativeModule.Type] = [
			"Updates": UpdatesModule.self,
			"Intl": IntlModule.self,
			"Screens": ScreensModule.self,
			"Transitions": TransitionsModule.self,
			"TaskManager": TaskManagerModule.self,
			"WebCrypto": WebCryptoModule.self,
			"WebSocket": WebSocketModule.self,
		]
		#if DEBUG
		modules["DevMenu"] = DevMenuModule.self
		#endif
		return modules
	}()

	/// The class of each module, which `sveltynx ios` wrote from the packages' manifests.
	private static let classes =
		Bundle.main.object(forInfoDictionaryKey: "SveltynxModules") as? [String: String] ?? [:]

	/// The modules of each page, for its elements.
	static let hosts = NSMapTable<UIView, ModuleHost>.weakToWeakObjects()
	private weak var page: LynxView?

	init(controller: SveltynxViewController?) { self.controller = controller }

	func attach(_ page: LynxView) {
		self.page = page
		Self.hosts.setObject(self, forKey: page)
	}

	/// The view of the whole page, and the element around all others.
	var root: (page: UIView, element: LynxUI<UIView>)? {
		guard let page, let element = page.findUI(by: page.lynxSign.int32Value) else { return nil }
		return (page, element)
	}

	/// Lynx keeps a removed element for a while, and finds it by its number.
	func element(_ id: Int) -> AnyObject? {
		guard let sign = Int32(exactly: id), let element = page?.findUI(by: sign), element.view().superview != nil
		else { return nil }
		return element
	}

	@MainActor static func launch() {
		for name in classes.values { (NSClassFromString(name) as? NativeModule.Type)?.onLaunch() }
	}

	func has(_ name: String) -> Bool { Self.builtIn[name] != nil || Self.classes[name] != nil }

	func find(_ name: String) throws -> NativeModule {
		if let module = modules[name] { return module }
		let module = try find(class: name).init()
		module.host = self
		module.name = name
		modules[name] = module
		classLock.locked { classes += module.classes.values }
		return module
	}

	func findClass(_ module: String, _ name: String) throws -> AnySharedClass {
		guard let found = try find(module).classes[name] else {
			throw ModuleError("ERR_CLASS_MISSING", "The native module \(module) has no class \(name)")
		}
		return found
	}

	/// The class that JavaScript knows an object by: the one of its own type, else of a type it extends.
	func classOf(_ target: SharedObject) -> AnySharedClass? {
		let all = classLock.locked { classes }
		return all.first { $0.isExactly(target) } ?? all.first { $0.isInstance(target) }
	}

	private func find(class name: String) throws -> NativeModule.Type {
		if let type = Self.builtIn[name] { return type }
		guard let className = Self.classes[name] else {
			throw ModuleError(
				"ERR_MODULE_MISSING",
				"The installed app does not have the native module \(name). Build it again with \"sveltynx ios\"")
		}
		guard let type = NSClassFromString(className) as? NativeModule.Type else {
			throw ModuleError(
				"ERR_MODULE_MISSING", "\(className), the class of the native module \(name), is not a NativeModule")
		}
		return type
	}

	func observe(_ name: String, _ event: String, _ on: Bool) throws {
		let module = try find(name)
		if on { observed.insert("\(name).\(event)") } else { observed.remove("\(name).\(event)") }
		module.onObserve(event, observed: on)
	}

	/// On the main thread, as everything here but the bodies of the async functions.
	func emit(_ module: NativeModule, _ event: String, _ data: Any?) {
		let name = "\(module.name).\(event)"
		guard observed.contains(name) else { return }
		send(name, data)
	}

	func emit(_ target: SharedObject, _ event: String, _ data: Any?) {
		guard target.id != 0 else { return }
		send("@\(target.id).\(event)", data)
	}

	private func send(_ name: String, _ data: Any?) {
		events.append(["name": name, "data": answer(objects) { data }])
		deliver()
	}

	func wait(_ callback: @escaping LynxCallbackBlock) {
		listener = callback
		if !isDelivering, !events.isEmpty { DispatchQueue.main.async { self.deliver() } }
	}

	/// One event in each call, though JavaScript takes a list. After a call the engine runs the
	/// promises that it settled, so whoever awaited an event listens for the next one in time.
	private func deliver() {
		guard !isDelivering else { return }
		isDelivering = true
		defer { isDelivering = false }
		// JavaScript gives a new listener before it looks at the event.
		while !events.isEmpty, let callback = listener {
			listener = nil
			callback([events.removeFirst()])
		}
	}

	func each(_ visit: (NativeModule) -> Void) { modules.values.forEach(visit) }

	func destroy() {
		listener = nil
		objects.releaseAll()
		each { $0.onDestroy() }
		modules = [:]
	}
}

/// Lynx swallows what a module throws, so the answer says it: `{ value }` or `{ error }`.
private func answer(_ objects: SharedObjects? = nil, _ body: () throws -> Any?) -> [String: Any] {
	do {
		return try pack(body(), objects)
	} catch {
		return pack(error: error)
	}
}

private func pack(_ value: Any?, _ objects: SharedObjects? = nil) throws -> [String: Any] {
	var encoder = Encoder(objects: objects)
	let encoded = try encoder.encode(value)
	return encoder.hasBytes ? ["value": encoded, "bytes": true] : ["value": encoded]
}

private func pack(error: Error) -> [String: Any] {
	let code = (error as? ModuleError)?.code ?? "ERR_NATIVE"
	return ["error": ["code": code, "message": error.localizedDescription]]
}

/// The one module that Lynx knows. The others are behind it. Its other side is `module.ts`.
@objc(SveltynxModules)
final class LynxModules: NSObject, LynxModule {
	private var host: ModuleHost?

	@objc static var name: String { "SveltynxModules" }

	@objc static var methodLookup: [String: String] {
		[
			"has": "has:",
			"call": "call:method:args:",
			"start": "start:method:args:callback:",
			"observe": "observe:event:on:",
			"wait": "wait:",
			"describe": "describe:name:",
			"create": "create:name:args:",
			"callObject": "callObject:method:args:",
			"startObject": "startObject:method:args:callback:",
			"get": "get:name:",
			"set": "set:name:args:",
			"observeObject": "observeObject:event:on:",
			// Not `release:`, which is too near to the `release` of Objective-C.
			"release": "releaseObject:",
			"objectCount": "objectCount",
		]
	}

	@objc init(param: Any) {
		host = param as? ModuleHost
		super.init()
	}

	@objc override init() { super.init() }

	@objc func has(_ module: String) -> NSNumber { NSNumber(value: host?.has(module) ?? false) }

	/// Everything here runs on the main thread. Background tasks call from their engine's own thread,
	/// so that waits for it. Nothing on the main thread waits for that engine.
	private func onMain<Value>(_ body: () -> Value) -> Value {
		Thread.isMainThread ? body() : DispatchQueue.main.sync(execute: body)
	}

	private var objects: SharedObjects? { host?.objects }

	@objc func call(_ module: String, method: String, args: [Any]) -> [String: Any] {
		onMain {
			answer(objects) {
				guard let body = try host?.find(module).functions[method] else { throw noMethod(module, method) }
				return try body(Args(args, objects))
			}
		}
	}

	@objc func start(_ module: String, method: String, args: [Any], callback: @escaping LynxCallbackBlock) {
		onMain {
			let body: (Args) async throws -> Any?
			do {
				let target = try host?.find(module)
				if let queued = target?.queuedFunctions[method] {
					let values = Args(args, objects)
					let objects = objects
					return try queued.on(values).async {
						let result = answer(objects) { try queued.body(values) }
						DispatchQueue.main.async { callback(result) }
					}
				}
				guard let found = target?.asyncFunctions[method] else { throw noMethod(module, method) }
				body = found
			} catch {
				// Not inside `start`: the engine would report it before JavaScript can catch it.
				return DispatchQueue.main.async { callback(pack(error: error)) }
			}
			let values = Args(args, objects)
			run(callback, objects) { try await body(values) }
		}
	}

	/// Runs `body` away from the main thread, and calls back with its answer on it.
	private func run(
		_ callback: @escaping LynxCallbackBlock, _ objects: SharedObjects?, _ body: @escaping () async throws -> Any?
	) {
		Task.detached(priority: .userInitiated) {
			let result: [String: Any]
			do {
				result = try pack(await body(), objects)
			} catch {
				result = pack(error: error)
			}
			await MainActor.run { callback(result) }
		}
	}

	private func object(_ id: NSNumber) throws -> SharedObject {
		guard let found = objects?.find(id.intValue) else {
			throw ModuleError("ERR_OBJECT_RELEASED", "This object was released")
		}
		return found
	}

	@objc func describe(_ module: String, name: String) -> [String: Any] {
		onMain {
			answer { try host?.findClass(module, name).describe() }
		}
	}

	@objc func create(_ module: String, name: String, args: [Any]) -> [String: Any] {
		onMain {
			answer(objects) {
				guard let found = try host?.findClass(module, name) else { return nil }
				guard let make = found.make else {
					throw ModuleError("ERR_NO_CONSTRUCTOR", "The class \(name) of \(module) has no constructor")
				}
				let made = try make(Args(args, objects))
				made.definition = found
				return made
			}
		}
	}

	@objc func callObject(_ id: NSNumber, method: String, args: [Any]) -> [String: Any] {
		onMain {
			answer(objects) {
				let target = try object(id)
				guard let body = target.definition?.functions[method] else { throw noMethod(target, method) }
				return try body(target, Args(args, objects))
			}
		}
	}

	@objc func startObject(_ id: NSNumber, method: String, args: [Any], callback: @escaping LynxCallbackBlock) {
		onMain {
			let target: SharedObject
			let body: (SharedObject, Args) async throws -> Any?
			do {
				target = try object(id)
				guard let found = target.definition?.asyncFunctions[method] else { throw noMethod(target, method) }
				body = found
			} catch {
				return DispatchQueue.main.async { callback(pack(error: error)) }
			}
			let values = Args(args, objects)
			run(callback, objects) { try await body(target, values) }
		}
	}

	@objc func get(_ id: NSNumber, name: String) -> [String: Any] {
		onMain {
			answer(objects) {
				let target = try object(id)
				guard let getter = target.definition?.getters[name] else { throw noMethod(target, name) }
				return try getter(target)
			}
		}
	}

	@objc func set(_ id: NSNumber, name: String, args: [Any]) -> [String: Any] {
		onMain {
			answer(objects) {
				let target = try object(id)
				guard let setter = target.definition?.setters[name] else {
					throw ModuleError("ERR_READ_ONLY", "\(name) of \(target.definition?.name ?? "") cannot be set")
				}
				try setter(target, Args(args, objects))
				return nil
			}
		}
	}

	@objc func observeObject(_ id: NSNumber, event: String, on: Bool) -> [String: Any] {
		onMain {
			answer {
				try object(id).observe(event, on)
				return nil
			}
		}
	}

	@objc func releaseObject(_ id: NSNumber) { onMain { objects?.release(id.intValue) } }

	/// How many objects JavaScript holds, in every page. For checks.
	@objc func objectCount() -> NSNumber { NSNumber(value: SharedObjects.live) }

	@objc func observe(_ module: String, event: String, on: Bool) -> [String: Any] {
		onMain {
			answer {
				try host?.observe(module, event, on)
				return nil
			}
		}
	}

	@objc func wait(_ callback: @escaping LynxCallbackBlock) { onMain { host?.wait(callback) } }

	private func noMethod(_ module: String, _ method: String) -> ModuleError {
		ModuleError("ERR_METHOD_MISSING", "The native module \(module) has no \(method)")
	}

	private func noMethod(_ target: SharedObject, _ method: String) -> ModuleError {
		ModuleError("ERR_METHOD_MISSING", "The class \(target.definition?.name ?? "") has no \(method)")
	}
}
