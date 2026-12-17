import Lynx
import UIKit

/// The modules of one page. Each is made when JavaScript first asks for it.
final class ModuleHost {
	weak var controller: SveltynxViewController?
	private var modules: [String: NativeModule] = [:]
	private var observed: Set<String> = []
	private var events: [[String: Any]] = []
	private var listener: LynxCallbackBlock?
	private var isDelivering = false

	/// The modules behind the globals of `packages/core`, which every app has.
	private static let builtIn: [String: NativeModule.Type] = [
		"Updates": UpdatesModule.self,
		"Intl": IntlModule.self,
		"WebCrypto": WebCryptoModule.self,
		"WebSocket": WebSocketModule.self,
	]

	/// The class of each module, which `sveltynx ios` wrote from the packages' manifests.
	private static let classes =
		Bundle.main.object(forInfoDictionaryKey: "SveltynxModules") as? [String: String] ?? [:]

	/// The modules of each page, for its elements.
	static let hosts = NSMapTable<UIView, ModuleHost>.weakToWeakObjects()
	private weak var page: LynxView?

	init(controller: SveltynxViewController) { self.controller = controller }

	func attach(_ page: LynxView) {
		self.page = page
		Self.hosts.setObject(self, forKey: page)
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
		return module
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
		events.append(["name": name, "data": answer { data }])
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
		each { $0.onDestroy() }
		modules = [:]
	}
}

/// Lynx swallows what a module throws, so the answer says it: `{ value }` or `{ error }`.
private func answer(_ body: () throws -> Any?) -> [String: Any] {
	do {
		return try pack(body())
	} catch {
		return pack(error: error)
	}
}

private func pack(_ value: Any?) throws -> [String: Any] {
	var encoder = Encoder()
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
		]
	}

	@objc init(param: Any) {
		host = param as? ModuleHost
		super.init()
	}

	@objc override init() { super.init() }

	@objc func has(_ module: String) -> NSNumber { NSNumber(value: host?.has(module) ?? false) }

	@objc func call(_ module: String, method: String, args: [Any]) -> [String: Any] {
		answer {
			guard let body = try host?.find(module).functions[method] else { throw noMethod(module, method) }
			return try body(Args(args))
		}
	}

	@objc func start(_ module: String, method: String, args: [Any], callback: @escaping LynxCallbackBlock) {
		let body: (Args) async throws -> Any?
		do {
			let target = try host?.find(module)
			if let queued = target?.queuedFunctions[method] {
				let values = Args(args)
				return try queued.on(values).async {
					let result = answer { try queued.body(values) }
					DispatchQueue.main.async { callback(result) }
				}
			}
			guard let found = target?.asyncFunctions[method] else { throw noMethod(module, method) }
			body = found
		} catch {
			// Not inside `start`: the engine would report it before JavaScript can catch it.
			return DispatchQueue.main.async { callback(pack(error: error)) }
		}
		Task.detached(priority: .userInitiated) {
			let result: [String: Any]
			do {
				result = try pack(await body(Args(args)))
			} catch {
				result = pack(error: error)
			}
			await MainActor.run { callback(result) }
		}
	}

	@objc func observe(_ module: String, event: String, on: Bool) -> [String: Any] {
		answer {
			try host?.observe(module, event, on)
			return nil
		}
	}

	@objc func wait(_ callback: @escaping LynxCallbackBlock) { host?.wait(callback) }

	private func noMethod(_ module: String, _ method: String) -> ModuleError {
		ModuleError("ERR_METHOD_MISSING", "The native module \(module) has no \(method)")
	}
}
