import MachO
import Sveltynx
import UIKit

final class DeviceModule: NativeModule {
	override func define() {
		function("info") { _ in
			let device = UIDevice.current
			let build = Self.buildID()
			let architecture = NXGetLocalArchInfo()?.pointee.name.map { String(cString: $0) }
			return [
				"isDevice": Self.isDevice,
				"brand": "Apple",
				"manufacturer": "Apple",
				"modelId": UIDevice.modelIdentifier,
				"modelName": UIDevice.DeviceMap.modelName,
				"deviceYearClass": UIDevice.DeviceMap.deviceYearClass,
				"deviceType": Self.deviceType(),
				"totalMemory": ProcessInfo.processInfo.physicalMemory,
				"supportedCpuArchitectures": architecture.map { [$0] },
				"osName": device.systemName,
				"osVersion": device.systemVersion,
				"osBuildId": build,
				"osInternalBuildId": build,
				"deviceName": device.name,
			] as [String: Any?]
		}
		asyncFunction("getDeviceType", on: { _ in .main }) { _ in Self.deviceType() }
		asyncFunction("getUptime") { _ in ProcessInfo.processInfo.systemUptime * 1000 }
		asyncFunction("getMaxMemory") { _ in -1 }
		asyncFunction("isRooted") { _ in
			guard Self.isDevice else { return false }
			let paths = [
				"/Applications/Cydia.app", "/Applications/Sileo.app", "/private/var/lib/apt",
				"/Library/MobileSubstrate/MobileSubstrate.dylib", "/usr/sbin/sshd",
			]
			return paths.contains { FileManager.default.fileExists(atPath: $0) }
		}
	}

	private static var isDevice: Bool {
		#if targetEnvironment(simulator)
		return false
		#else
		return true
		#endif
	}

	private static func deviceType() -> Int {
		if ProcessInfo.processInfo.isMacCatalystApp || ProcessInfo.processInfo.isiOSAppOnMac { return 3 }
		switch UIDevice.current.userInterfaceIdiom {
		case .phone: return 1
		case .pad: return 2
		case .tv: return 4
		default: return 0
		}
	}

	private static func buildID() -> String? {
		var length = 0
		guard sysctlbyname("kern.osversion", nil, &length, nil, 0) == 0, length > 0 else { return nil }
		var bytes = [CChar](repeating: 0, count: length)
		guard sysctlbyname("kern.osversion", &bytes, &length, nil, 0) == 0 else { return nil }
		return String(cString: bytes)
	}
}
