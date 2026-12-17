import Foundation
import Network
import Sveltynx

final class NetworkModule: NativeModule {
	private var monitor: NWPathMonitor?

	override func define() {
		asyncFunction("state") { _ in
			// A fresh monitor tells the state at once, and then each change.
			let monitor = NWPathMonitor()
			let paths = AsyncStream<NWPath> { next in
				monitor.pathUpdateHandler = { next.yield($0) }
				monitor.start(queue: .global())
			}
			defer { monitor.cancel() }
			for await path in paths { return Self.state(path) }
			return Self.state(nil)
		}
		asyncFunction("ip") { _ in try Self.ip() }
	}

	private static func state(_ path: NWPath?) -> [String: Any] {
		let isConnected = path?.status == .satisfied
		let kinds: [(NWInterface.InterfaceType, String)] = [
			(.wifi, "WIFI"), (.cellular, "CELLULAR"), (.wiredEthernet, "ETHERNET"),
		]
		let kind = kinds.first { path?.usesInterfaceType($0.0) == true }?.1 ?? "UNKNOWN"
		return [
			"type": isConnected ? kind : "NONE",
			"isConnected": isConnected,
			"isInternetReachable": isConnected,
		]
	}

	/// The address of Wi-Fi or a cable, whose names start with "en".
	private static func ip() throws -> String {
		var list: UnsafeMutablePointer<ifaddrs>?
		guard getifaddrs(&list) == 0, let first = list else {
			throw ModuleError("ERR_NETWORK_IP_ADDRESS", "iOS gave no addresses (\(errno))")
		}
		defer { freeifaddrs(list) }
		for pointer in sequence(first: first, next: { $0.pointee.ifa_next }) {
			let item = pointer.pointee
			guard let address = item.ifa_addr,
				address.pointee.sa_family == UInt8(AF_INET), String(cString: item.ifa_name).hasPrefix("en")
			else { continue }
			var text = [CChar](repeating: 0, count: Int(NI_MAXHOST))
			let status = getnameinfo(
				address, socklen_t(address.pointee.sa_len), &text, socklen_t(text.count), nil, 0, NI_NUMERICHOST)
			if status == 0 { return String(cString: text) }
		}
		return "0.0.0.0"
	}

	override func onObserve(_ event: String, observed: Bool) {
		monitor?.cancel()
		monitor = nil
		guard observed else { return }
		let monitor = NWPathMonitor()
		monitor.pathUpdateHandler = { [weak self] path in self?.emit("change", Self.state(path)) }
		monitor.start(queue: .global())
		self.monitor = monitor
	}

	override func onDestroy() { monitor?.cancel() }
}
