import Sveltynx
import UIKit

final class BatteryModule: NativeModule {
	private static var monitoringListeners = 0
	private var observers: [String: NSObjectProtocol] = [:]

	override func define() {
		asyncFunction("getBatteryLevel", on: { _ in .main }) { _ in
			Self.readBattery { $0.batteryLevel }
		}
		asyncFunction("getBatteryState", on: { _ in .main }) { _ in
			Self.readBattery { $0.batteryState.rawValue }
		}
		asyncFunction("isLowPowerModeEnabled") { _ in ProcessInfo.processInfo.isLowPowerModeEnabled }
		asyncFunction("isBatteryOptimizationEnabled") { _ in false }
	}

	private static func readBattery<T>(_ read: (UIDevice) -> T) -> T {
		let device = UIDevice.current
		let wasMonitoring = device.isBatteryMonitoringEnabled
		if !wasMonitoring { device.isBatteryMonitoringEnabled = true }
		defer { if !wasMonitoring { device.isBatteryMonitoringEnabled = false } }
		return read(device)
	}

	override func onObserve(_ event: String, observed: Bool) {
		let notification: Notification.Name
		switch event {
		case "levelChange": notification = UIDevice.batteryLevelDidChangeNotification
		case "stateChange": notification = UIDevice.batteryStateDidChangeNotification
		case "powerModeChange": notification = .NSProcessInfoPowerStateDidChange
		default: return
		}
		guard observed else {
			removeObserver(event)
			return
		}
		guard observers[event] == nil else { return }
		if event != "powerModeChange" {
			Self.monitoringListeners += 1
			UIDevice.current.isBatteryMonitoringEnabled = true
		}
		observers[event] = NotificationCenter.default.addObserver(
			forName: notification, object: nil, queue: .main
		) { [weak self] _ in
			switch event {
			case "levelChange": self?.emit(event, ["batteryLevel": UIDevice.current.batteryLevel])
			case "stateChange": self?.emit(event, ["batteryState": UIDevice.current.batteryState.rawValue])
			default: self?.emit(event, ["lowPowerMode": ProcessInfo.processInfo.isLowPowerModeEnabled])
			}
		}
	}

	private func removeObserver(_ event: String) {
		guard let observer = observers.removeValue(forKey: event) else { return }
		NotificationCenter.default.removeObserver(observer)
		if event != "powerModeChange" {
			Self.monitoringListeners -= 1
			if Self.monitoringListeners == 0 { UIDevice.current.isBatteryMonitoringEnabled = false }
		}
	}

	override func onDestroy() {
		for event in Array(observers.keys) { removeObserver(event) }
	}
}
