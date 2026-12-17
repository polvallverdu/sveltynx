import Foundation
import Sveltynx

/// Gives back what it gets. The app's checks of the bridge use it.
final class EchoModule: NativeModule {
	override func define() {
		function("logCheck") { args in
			NSLog("%@", try args.string(0))
			return nil
		}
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

		function("counters") { args in (0..<(try args.int(0))).map { Counter($0) } }
		function("countOf") { args in try args.sharedObject(0, Counter.self).count }
		function("released") { _ in Counter.released }
		sharedClass("Counter", Counter.self) { counter in
			counter.constructor { args in Counter(try args.intOrNil(0) ?? 0) }
			counter.function("add") { counter, args in counter.add(try args.int(0)) }
			counter.asyncFunction("addLater") { counter, args in
				let (by, time) = (try args.int(0), try args.int(1))
				try await Task.sleep(nanoseconds: UInt64(time) * 1_000_000)
				return await MainActor.run { counter.count + by }
			}
			counter.function("addFrom") { counter, args in counter.add(try args.sharedObject(0, Counter.self).count) }
			counter.function("self") { counter, _ in counter }
			counter.function("copy") { counter, _ in Counter(counter.count) }
			counter.function("tick") { counter, args in
				for at in 0..<(try args.int(0)) { counter.emit("tick", at) }
				return nil
			}
			counter.function("watched") { counter, _ in Array(counter.watched) }
			counter.property("count", get: { $0.count }) { counter, args in counter.count = try args.int(0) }
			counter.property("name", get: { _ in "counter" })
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

/// An object for the checks of shared objects.
final class Counter: SharedObject {
	static var released = 0
	var count: Int
	var watched: Set<String> = []

	init(_ count: Int) {
		self.count = count
		super.init()
	}

	func add(_ by: Int) -> Int {
		count += by
		emit("change", count)
		return count
	}

	override func onObserve(_ event: String, observed: Bool) {
		if observed { watched.insert(event) } else { watched.remove(event) }
	}

	override func onRelease() { Self.released += 1 }
}
