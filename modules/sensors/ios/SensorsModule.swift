import CoreMotion
import Sveltynx
import UIKit

final class SensorsModule: NativeModule {
	private let motion = CMMotionManager()
	private let calibrated = CMMotionManager()
	private let altimeter = CMAltimeter()
	private let pedometer = CMPedometer()
	private var watchStart: Date?
	private var observingBarometer = false

	override func define() {
		asyncFunction("isAvailable", on: { _ in .main }) { [weak self] args in
			try self?.available(args.string(0)) ?? false
		}
		function("setUpdateInterval") { [weak self] args in
			try self?.setInterval(args.string(0), milliseconds: args.double(1))
			return nil
		}
		asyncFunction("getPedometerPermissions") { _ in Self.permission() }
		asyncFunction("requestPedometerPermissions") { [weak self] _ in
			guard let self, Self.hasUsageDescription, CMPedometer.isStepCountingAvailable(),
				CMPedometer.authorizationStatus() == .notDetermined else { return Self.permission() }
			let now = Date()
			_ = try? await query(from: now, to: now)
			return Self.permission()
		}
		asyncFunction("getStepCount") { [weak self] args in
			guard let self, Self.hasUsageDescription, CMPedometer.isStepCountingAvailable() else {
				throw ModuleError("ERR_UNAVAILABLE", "Step counting is unavailable")
			}
			let start = Date(timeIntervalSince1970: try args.double(0) / 1000)
			let end = Date(timeIntervalSince1970: try args.double(1) / 1000)
			return ["steps": try await query(from: start, to: end)]
		}
	}

	private static var hasUsageDescription: Bool {
		Bundle.main.object(forInfoDictionaryKey: "NSMotionUsageDescription") != nil
	}

	private static func permission() -> [String: Any] {
		guard hasUsageDescription else { return permissionResponse("denied") }
		switch CMPedometer.authorizationStatus() {
		case .authorized: return permissionResponse("granted")
		case .denied, .restricted: return permissionResponse("denied")
		default: return permissionResponse("undetermined")
		}
	}

	private func query(from start: Date, to end: Date) async throws -> Int {
		try await withCheckedThrowingContinuation { continuation in
			pedometer.queryPedometerData(from: start, to: end) { data, error in
				if let error {
					continuation.resume(throwing: ModuleError("ERR_PEDOMETER_QUERY", error.localizedDescription))
				} else {
					continuation.resume(returning: data?.numberOfSteps.intValue ?? 0)
				}
			}
		}
	}

	private func available(_ event: String) -> Bool {
		switch event {
		case "accelerometer": return motion.isAccelerometerAvailable
		case "gyroscope": return motion.isGyroAvailable
		case "magnetometer": return calibrated.isDeviceMotionAvailable
		case "magnetometerUncalibrated": return motion.isMagnetometerAvailable
		case "deviceMotion": return motion.isDeviceMotionAvailable
		case "barometer": return Self.hasUsageDescription && CMAltimeter.isRelativeAltitudeAvailable()
		case "pedometer": return Self.hasUsageDescription && CMPedometer.isStepCountingAvailable()
		default: return false
		}
	}

	private func setInterval(_ event: String, milliseconds: Double) {
		let seconds = milliseconds / 1000
		switch event {
		case "accelerometer": motion.accelerometerUpdateInterval = seconds
		case "gyroscope": motion.gyroUpdateInterval = seconds
		case "magnetometer": calibrated.deviceMotionUpdateInterval = seconds
		case "magnetometerUncalibrated": motion.magnetometerUpdateInterval = seconds
		case "deviceMotion": motion.deviceMotionUpdateInterval = seconds
		default: break
		}
	}

	override func onObserve(_ event: String, observed: Bool) {
		if observed {
			if available(event) { start(event) }
		} else {
			stop(event)
		}
	}

	private static var frame: CMAttitudeReferenceFrame {
		let frames = CMMotionManager.availableAttitudeReferenceFrames()
		return frames.contains(.xMagneticNorthZVertical) ? .xMagneticNorthZVertical : .xArbitraryCorrectedZVertical
	}

	private func start(_ event: String) {
		switch event {
		case "accelerometer":
			motion.startAccelerometerUpdates(to: .main) { [weak self] data, _ in
				guard let data else { return }
				let value = data.acceleration
				self?.emit(event, Self.vector(value.x, value.y, value.z, data.timestamp))
			}
		case "gyroscope":
			motion.startGyroUpdates(to: .main) { [weak self] data, _ in
				guard let data else { return }
				let value = data.rotationRate
				self?.emit(event, Self.vector(value.x, value.y, value.z, data.timestamp))
			}
		case "magnetometer":
			calibrated.startDeviceMotionUpdates(using: Self.frame, to: .main) { [weak self] data, _ in
				guard let data else { return }
				let value = data.magneticField.field
				self?.emit(event, Self.vector(value.x, value.y, value.z, data.timestamp))
			}
		case "magnetometerUncalibrated":
			motion.startMagnetometerUpdates(to: .main) { [weak self] data, _ in
				guard let data else { return }
				let value = data.magneticField
				self?.emit(event, Self.vector(value.x, value.y, value.z, data.timestamp))
			}
		case "deviceMotion":
			motion.startDeviceMotionUpdates(using: Self.frame, to: .main) { [weak self] data, _ in
				if let data { self?.emitMotion(data) }
			}
		case "barometer":
			if #available(iOS 17.4, *), CMAltimeter.authorizationStatus() == .notDetermined {
				CMSensorRecorder().recordAccelerometer(forDuration: 0.1)
			}
			observingBarometer = true
			altimeter.startRelativeAltitudeUpdates(to: .main) { [weak self] data, _ in
				guard let data else { return }
				self?.emit(event, [
					"pressure": data.pressure.doubleValue * 10,
					"relativeAltitude": data.relativeAltitude.doubleValue,
					"timestamp": data.timestamp,
				])
			}
		case "pedometer":
			watchStart = Date()
			startPedometer()
		default: break
		}
	}

	private static func vector(_ x: Double, _ y: Double, _ z: Double, _ timestamp: Double) -> [String: Double] {
		["x": x, "y": y, "z": z, "timestamp": timestamp]
	}

	private func emitMotion(_ data: CMDeviceMotion) {
		let a = data.userAcceleration
		let gravity = data.gravity
		let attitude = data.attitude
		let rate = data.rotationRate
		let g = 9.80665
		let degrees = 180 / Double.pi
		let timestamp = data.timestamp
		let orientation: Int
		switch UIDevice.current.orientation {
		case .landscapeLeft: orientation = -90
		case .landscapeRight: orientation = 90
		case .portraitUpsideDown: orientation = 180
		default: orientation = 0
		}
		emit("deviceMotion", [
			"acceleration": Self.vector(a.x * g, a.y * g, a.z * g, timestamp),
			"accelerationIncludingGravity": Self.vector(
				(a.x + gravity.x) * g, (a.y + gravity.y) * g, (a.z + gravity.z) * g, timestamp
			),
			"rotation": ["alpha": attitude.yaw, "beta": attitude.pitch, "gamma": attitude.roll, "timestamp": timestamp],
			"rotationRate": ["alpha": rate.z * degrees, "beta": rate.y * degrees, "gamma": rate.x * degrees, "timestamp": timestamp],
			"orientation": orientation,
			"interval": motion.deviceMotionUpdateInterval,
		])
	}

	private func startPedometer() {
		guard let watchStart else { return }
		pedometer.startUpdates(from: watchStart) { [weak self] data, _ in
			if let data { self?.emit("pedometer", ["steps": data.numberOfSteps.intValue]) }
		}
	}

	private func stop(_ event: String) {
		switch event {
		case "accelerometer": motion.stopAccelerometerUpdates()
		case "gyroscope": motion.stopGyroUpdates()
		case "magnetometer": calibrated.stopDeviceMotionUpdates()
		case "magnetometerUncalibrated": motion.stopMagnetometerUpdates()
		case "deviceMotion": motion.stopDeviceMotionUpdates()
		case "barometer":
			if observingBarometer {
				altimeter.stopRelativeAltitudeUpdates()
				observingBarometer = false
			}
		case "pedometer":
			if watchStart != nil { pedometer.stopUpdates() }
			watchStart = nil
		default: break
		}
	}

	override func onBackground() {
		if watchStart != nil { pedometer.stopUpdates() }
	}
	override func onForeground() { startPedometer() }

	override func onDestroy() {
		for event in ["accelerometer", "gyroscope", "magnetometer", "magnetometerUncalibrated", "deviceMotion", "barometer", "pedometer"] {
			stop(event)
		}
	}
}
