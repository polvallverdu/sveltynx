import Foundation
import LocalAuthentication
import Sveltynx

final class LocalAuthenticationModule: NativeModule {
	private let lock = NSLock()
	/// The question that is open now.
	private var running: LAContext?

	override func define() {
		asyncFunction("hasHardware") { _ in
			let (allowed, error, _) = Self.biometrics()
			return allowed || error != .biometryNotAvailable
		}
		asyncFunction("types") { _ in
			switch Self.biometrics().type {
			case .touchID: return [1]
			case .faceID: return [2]
			default: return [Int]()
			}
		}
		asyncFunction("isEnrolled") { _ in
			let (allowed, error, _) = Self.biometrics()
			return allowed || error == .biometryLockout
		}
		asyncFunction("level") { _ in
			if Self.biometrics().allowed { return 3 }
			return LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) ? 1 : 0
		}
		asyncFunction("authenticate") { [weak self] args in try await self?.authenticate(args.options(0)) }
	}

	override func onDestroy() {
		lock.lock()
		defer { lock.unlock() }
		running?.invalidate()
	}

	/// Returns false if there is a question already.
	private func start(_ context: LAContext) -> Bool {
		lock.lock()
		defer { lock.unlock() }
		guard running == nil else { return false }
		running = context
		return true
	}

	private func end() {
		lock.lock()
		defer { lock.unlock() }
		running = nil
	}

	private static func biometrics() -> (allowed: Bool, error: LAError.Code?, type: LABiometryType) {
		let context = LAContext()
		var error: NSError?
		let allowed = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)
		// The kind is known only after the question.
		return (allowed, error.flatMap { LAError.Code(rawValue: $0.code) }, context.biometryType)
	}

	private func authenticate(_ options: Options) async throws -> [String: Any] {
		let onlyBiometrics = try options.boolOrNil("disableDeviceFallback") ?? false
		var warning: String?
		if Self.biometrics().type == .faceID,
			Bundle.main.object(forInfoDictionaryKey: "NSFaceIDUsageDescription") == nil
		{
			let message =
				"FaceID is available but has not been configured. To enable FaceID, provide `NSFaceIDUsageDescription`."
			// iOS would end the app.
			if onlyBiometrics { return ["success": false, "error": "missing_usage_description", "warning": message] }
			warning = message
		}
		let context = LAContext()
		if let label = try options.stringOrNil("fallbackLabel") { context.localizedFallbackTitle = label }
		if let label = try options.stringOrNil("cancelLabel") { context.localizedCancelTitle = label }
		let reason = try options.string("promptMessage")

		guard start(context) else {
			return ["success": false, "error": "app_cancel", "warning": "The phone is asking already"]
		}
		defer { end() }
		var result: [String: Any] = ["success": true]
		do {
			_ = try await context.evaluatePolicy(
				onlyBiometrics ? .deviceOwnerAuthenticationWithBiometrics : .deviceOwnerAuthentication,
				localizedReason: reason)
		} catch {
			result = ["success": false, "error": Self.name(error as NSError)]
		}
		if let warning { result["warning"] = warning }
		return result
	}

	private static func name(_ error: NSError) -> String {
		switch LAError.Code(rawValue: error.code) {
		case .systemCancel: return "system_cancel"
		case .appCancel: return "app_cancel"
		case .biometryLockout: return "lockout"
		case .userFallback: return "user_fallback"
		case .userCancel: return "user_cancel"
		case .biometryNotAvailable: return "not_available"
		case .invalidContext: return "invalid_context"
		case .biometryNotEnrolled: return "not_enrolled"
		case .passcodeNotSet: return "passcode_not_set"
		case .authenticationFailed: return "authentication_failed"
		default: return "unknown: \(error.code), \(error.localizedDescription)"
		}
	}
}
