import Foundation
import UIKit

/// What a module throws to fail with a code. JavaScript gets a `NativeError` with the same one.
public struct ModuleError: LocalizedError {
	public let code: String
	public let message: String

	public init(_ code: String, _ message: String) {
		self.code = code
		self.message = message
	}

	public var errorDescription: String? { message }
}

/// A native module. It says in `define` what JavaScript can call, and its package's manifest has
/// its class, under the name that `nativeModule` takes:
///
/// ```swift
/// final class Battery: NativeModule {
/// 	override func define() {
/// 		function("level") { _ in UIDevice.current.batteryLevel }
/// 	}
/// }
/// ```
///
/// A value can be nil, a string, a number, a boolean, `Data`, a `SharedObject`, or an array or
/// dictionary of them.
open class NativeModule: NSObject {
	var functions: [String: (Args) throws -> Any?] = [:]
	var asyncFunctions: [String: (Args) async throws -> Any?] = [:]
	var queuedFunctions: [String: (on: (Args) throws -> DispatchQueue, body: (Args) throws -> Any?)] = [:]
	var classes: [String: AnySharedClass] = [:]
	weak var host: ModuleHost?
	var name = ""

	public required override init() {
		super.init()
		define()
	}

	public var rootController: SveltynxViewController? { host?.controller }

	/// Whether the module serves a background task, without a page. Then there is no controller.
	public var isInBackgroundTask: Bool { host?.tasks != nil }

	/// The app's view controller, or what it shows on top, such as a sheet. New screens open from it.
	public var controller: UIViewController? {
		var top: UIViewController? = host?.controller
		while let next = top?.presentedViewController, !next.isBeingDismissed { top = next }
		return top
	}

	/// An element's frame in the given view, or nil once the element leaves the page.
	@MainActor public func frameOf(_ element: Int, in view: UIView) -> CGRect? {
		host?.controller?.frameOf(element, in: view)
	}

	/// The app's explicit choice, or the window's system appearance when it follows the phone.
	@MainActor public var interfaceStyle: UIUserInterfaceStyle {
		SveltynxViewController.interfaceStyle
	}

	/// The app starts, and there is no page yet. It is for what iOS wants to know that early, such as
	/// the delegate of the notifications. It must be quick.
	@MainActor open class func onLaunch() {}

	/// Says what the module has, with `function` and `asyncFunction`.
	open func define() {}

	/// JavaScript waits for it, and so does the screen. It runs on the main thread.
	public func function(_ name: String, _ body: @escaping (Args) throws -> Any?) {
		functions[name] = body
	}

	/// JavaScript gets a promise. Several run at once, away from the main thread. What has to be on
	/// it goes in `await MainActor.run { }`, or in a function marked `@MainActor`.
	public func asyncFunction(_ name: String, _ body: @escaping (Args) async throws -> Any?) {
		asyncFunctions[name] = body
	}

	/// `queue` chooses for each call. Those that get the same serial queue run in JavaScript's order.
	public func asyncFunction(
		_ name: String, on queue: @escaping (Args) throws -> DispatchQueue, _ body: @escaping (Args) throws -> Any?
	) {
		queuedFunctions[name] = (queue, body)
	}

	/// Declares a class of objects that JavaScript can make and hold. See `SharedClass`.
	public func sharedClass<Type: SharedObject>(
		_ name: String, _ type: Type.Type, _ define: (SharedClass<Type>) -> Void
	) {
		let definition = SharedClass<Type>(name)
		definition.module = self
		define(definition)
		classes[name] = definition
	}

	/// Tells whoever listens with `on`. Without a listener it does nothing.
	public func emit(_ event: String, _ data: Any? = nil) {
		DispatchQueue.main.async { [weak self] in
			guard let self else { return }
			self.host?.emit(self, event, data)
		}
	}

	/// The first listener of an event came, or the last one left.
	open func onObserve(_ event: String, observed: Bool) {}

	open func onForeground() {}

	open func onBackground() {}

	/// The page is gone. What the module opened has to be closed here.
	open func onDestroy() {}

	/// An element on the page, by the number that `elementId` gives JavaScript. Only on the main thread,
	/// so its function needs `@MainActor`.
	public func element<Element: AnyObject>(_ id: Int) throws -> Element {
		guard let element = host?.element(id) as? Element else {
			throw ModuleError("ERR_ELEMENT_MISSING", "The element is not on the page")
		}
		return element
	}

	/// What the user said to a question such as "may the app use the camera?", as JavaScript's
	/// `PermissionResponse`. `status` is `granted`, `denied` or `undetermined`. iOS asks only once.
	public static func permissionResponse(_ status: String) -> [String: Any] {
		[
			"status": status,
			"granted": status == "granted",
			"canAskAgain": status != "denied",
			"expires": "never",
		]
	}
}

private let bytesKey = "$bytes"
private let objectKey = "$object"
/// The engine ends a text at its first zero character, so one that has some goes as what is between them.
private let textKey = "$text"

/// Values from JavaScript. A wrong one throws, and JavaScript gets the error.
public protocol Values {
	associatedtype Key
	/// The value as it came: nil, String, NSNumber, Data, `Args` or `Options`.
	subscript(key: Key) -> Any? { get }
}

extension Values {
	private func read<Type>(_ key: Key, _ what: String) throws -> Type? {
		guard let value = self[key] else { return nil }
		guard let typed = value as? Type else {
			throw ModuleError("ERR_INVALID_ARGUMENT", "\"\(key)\" has to be \(what), and is \(value)")
		}
		return typed
	}

	private func need<Type>(_ key: Key, _ value: Type?) throws -> Type {
		guard let value else { throw ModuleError("ERR_INVALID_ARGUMENT", "\"\(key)\" is missing") }
		return value
	}

	public func stringOrNil(_ key: Key) throws -> String? { try read(key, "a string") }
	public func string(_ key: Key) throws -> String { try need(key, stringOrNil(key)) }
	public func numberOrNil(_ key: Key) throws -> NSNumber? { try read(key, "a number") }
	public func doubleOrNil(_ key: Key) throws -> Double? { try numberOrNil(key)?.doubleValue }
	public func double(_ key: Key) throws -> Double { try need(key, doubleOrNil(key)) }
	public func intOrNil(_ key: Key) throws -> Int? { try numberOrNil(key)?.intValue }
	public func int(_ key: Key) throws -> Int { try need(key, intOrNil(key)) }
	public func boolOrNil(_ key: Key) throws -> Bool? { try numberOrNil(key)?.boolValue }
	public func bool(_ key: Key) throws -> Bool { try need(key, boolOrNil(key)) }
	public func dataOrNil(_ key: Key) throws -> Data? { try read(key, "a Uint8Array") }
	public func data(_ key: Key) throws -> Data { try need(key, dataOrNil(key)) }
	public func listOrNil(_ key: Key) throws -> Args? { try read(key, "a list") }
	public func list(_ key: Key) throws -> Args { try need(key, listOrNil(key)) }
	public func sharedObjectOrNil<Type: SharedObject>(_ key: Key, _ type: Type.Type = Type.self) throws -> Type? {
		try read(key, "a \(Type.self)")
	}
	public func sharedObject<Type: SharedObject>(_ key: Key, _ type: Type.Type = Type.self) throws -> Type {
		try need(key, sharedObjectOrNil(key, type))
	}

	/// The options of a call. Without them it is an empty one.
	public func options(_ key: Key) throws -> Options { try read(key, "an object") ?? Options([:]) }
}

/// What an argument is when JavaScript gave an object that was released since.
private struct ReleasedObject: CustomStringConvertible {
	var description: String { "a released object" }
}

private func wrap(_ value: Any?, _ objects: SharedObjects?) -> Any? {
	switch value {
	case nil, is NSNull: return nil
	case let items as [String: Any]:
		if let text = items[bytesKey] as? String { return Data(base64Encoded: text) ?? Data() }
		if let parts = items[textKey] as? [String] { return parts.joined(separator: "\0") }
		if let id = items[objectKey] as? NSNumber, let objects {
			return objects.find(id.intValue) ?? ReleasedObject()
		}
		return Options(items, objects)
	case let items as [Any]: return Args(items, objects)
	default: return value
	}
}

public struct Args: Values {
	private let values: [Any]
	private let objects: SharedObjects?
	public var count: Int { values.count }

	init(_ values: [Any], _ objects: SharedObjects? = nil) {
		self.values = values
		self.objects = objects
	}

	public subscript(key: Int) -> Any? { values.indices.contains(key) ? wrap(values[key], objects) : nil }
}

public struct Options: Values {
	private let values: [String: Any]
	private let objects: SharedObjects?
	public var keys: [String] { Array(values.keys) }

	init(_ values: [String: Any], _ objects: SharedObjects? = nil) {
		self.values = values
		self.objects = objects
	}

	public subscript(key: String) -> Any? { wrap(values[key], objects) }
}

extension Args {
	/// The values as they came, to keep: without `Args` and `Options`.
	public var plain: [Any] { (0..<count).map { Tasks.plain(self[$0]) ?? NSNull() } }
}

extension Options {
	/// The values as they came, to keep: without `Args` and `Options`.
	public var plain: [String: Any] {
		var values: [String: Any] = [:]
		for key in keys { values[key] = Tasks.plain(self[key]) ?? NSNull() }
		return values
	}

	/// Options that were kept, such as those of a registered task.
	public static func from(_ values: [String: Any]) -> Options { Options(values) }
}

/// Makes a value what Lynx can carry. `hasBytes` tells JavaScript whether to look for some, or for
/// objects, which `objects` gives numbers.
struct Encoder {
	private(set) var hasBytes = false
	let objects: SharedObjects?

	init(objects: SharedObjects? = nil) { self.objects = objects }

	mutating func encode(_ value: Any?) throws -> Any {
		guard let value else { return NSNull() }
		switch value {
		case let object as SharedObject:
			guard let objects else { throw ModuleError("ERR_INVALID_VALUE", "Only a module can give an object") }
			let id = try objects.share(object)
			hasBytes = true
			let definition = object.definition
			return [objectKey: id, "$class": "\(definition?.module?.name ?? "").\(definition?.name ?? "")"]
		case let text as String where text.utf8.contains(0):
			hasBytes = true
			let parts = text.unicodeScalars.split(separator: "\0", omittingEmptySubsequences: false)
			return [textKey: parts.map { String($0) }]
		case is NSNull, is String, is NSNumber: return value
		case is Void: return NSNull()
		case let data as Data:
			hasBytes = true
			return [bytesKey: data.base64EncodedString()]
		case let items as [String: Any?]:
			var encoded: [String: Any] = [:]
			encoded.reserveCapacity(items.count)
			for (key, item) in items { encoded[key] = try encode(item) }
			return encoded
		case let items as [Any?]: return try items.map { try encode($0) }
		default:
			// An optional inside an `Any` is still one.
			let mirror = Mirror(reflecting: value)
			if mirror.displayStyle == .optional { return try encode(mirror.children.first?.value) }
			throw ModuleError("ERR_INVALID_VALUE", "JavaScript cannot get a \(type(of: value))")
		}
	}
}
