import Foundation
import Sveltynx

/// Gives back what it gets. The app's checks of the bridge use it.
final class EchoModule: NativeModule {
	override func define() {
		function("echo") { args in Self.copy(args[0]) }
		asyncFunction("echo") { args in Self.copy(args[0]) }
		function("string") { args in try args.string(0) }
		function("fail") { _ in throw ModuleError("ERR_ECHO", "It failed") }
		function("crash") { _ in throw CocoaError(.fileNoSuchFile) }
		asyncFunction("fail") { _ in throw ModuleError("ERR_ECHO", "It failed later") }
		asyncFunction("wait") { args in
			let time = try args.int(0)
			try await Task.sleep(nanoseconds: UInt64(time) * 1_000_000)
			return time
		}
		function("tick") { [weak self] args in
			for at in 0..<(try args.int(0)) { self?.emit("tick", ["at": at, "bytes": Data([UInt8(at)])]) }
			return nil
		}
		asyncFunction("paint") { [weak self] args in try await self?.paint(args.int(0), args.string(1)) }
		asyncFunction("look") { [weak self] args in try await self?.look(args.int(0)) }
	}

	@MainActor private func paint(_ id: Int, _ color: String) throws {
		let box: BoxElement = try element(id)
		try box.paint(color)
	}

	@MainActor private func look(_ id: Int) throws -> String {
		let box: BoxElement = try element(id)
		return box.look()
	}

	private static func copy(_ value: Any?) -> Any? {
		switch value {
		case let list as Args: return (0..<list.count).map { copy(list[$0]) }
		case let options as Options: return Dictionary(uniqueKeysWithValues: options.keys.map { ($0, copy(options[$0])) })
		default: return value
		}
	}
}
