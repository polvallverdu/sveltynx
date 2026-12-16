import Foundation
import LocalAuthentication
import Sveltynx

final class LocalAuthenticationModule: NativeModule {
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
		asyncFunction("authenticate") { args in try await Self.authenticate(args.options(0)) }
	}

	private static func biometrics() -> (allowed: Bool, error: LAError.Code?, type: LABiometryType) {
		let context = LAContext()
		var error: NSError?
		let allowed = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)
		// The kind is known only after the question.
		return (allowed, error.flatMap { LAError.Code(rawValue: $0.code) }, context.biometryType)
	}

	private static func authenticate(_ options: Options) async throws -> [String: Any] {
		let onlyBiometrics = try options.boolOrNil("disableDeviceFallback") ?? false
		var warning: String?
		if biometrics().type == .faceID,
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

		var result: [String: Any] = ["success": true]
		do {
			_ = try await context.evaluatePolicy(
				onlyBiometrics ? .deviceOwnerAuthenticationWithBiometrics : .deviceOwnerAuthentication,
				localizedReason: reason)
		} catch {
			result = ["success": false, "error": name(error as NSError)]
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
