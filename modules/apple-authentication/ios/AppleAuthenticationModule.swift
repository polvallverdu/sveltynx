import AuthenticationServices
import Sveltynx
import UIKit

public final class AppleAuthenticationModule: NativeModule, ASAuthorizationControllerDelegate,
	ASAuthorizationControllerPresentationContextProviding
{
	private typealias Credential = [String: Any?]
	private var authorization: ASAuthorizationController?
	private var result: CheckedContinuation<Credential, Error>?
	private weak var anchor: UIWindow?

	override public func define() {
		asyncFunction("isAvailable") { _ in true }
		asyncFunction("request") { try await self.request($0.options(0)) }
		asyncFunction("credentialState") { args in
			let user = try args.string(0)
			return await withCheckedContinuation { continuation in
				ASAuthorizationAppleIDProvider().getCredentialState(forUserID: user) { state, _ in
					let value: Int
					switch state {
					case .revoked: value = 0
					case .authorized: value = 1
					case .notFound: value = 2
					case .transferred: value = 3
					@unknown default: value = 2
					}
					continuation.resume(returning: value)
				}
			} as Int
		}
		function("formatFullName") { try self.formatFullName($0.options(0), style: $0.stringOrNil(1)) }
	}

	@MainActor private func request(_ options: Options) async throws -> Credential {
		guard authorization == nil else {
			throw ModuleError("ERR_REQUEST_FAILED", "An Apple authorization request is already open")
		}
		guard let window = controller?.viewIfLoaded?.window else {
			throw ModuleError("ERR_REQUEST_FAILED", "The app has no window for Apple authorization")
		}
		let request = ASAuthorizationAppleIDProvider().createRequest()
		let operations: [ASAuthorization.OpenIDOperation] = [.operationImplicit, .operationLogin, .operationRefresh, .operationLogout]
		let operation = try options.intOrNil("requestedOperation") ?? 0
		guard operations.indices.contains(operation) else {
			throw ModuleError("ERR_INVALID_ARGUMENT", "Unknown Apple authorization operation")
		}
		request.requestedOperation = operations[operation]
		if let scopes = try options.listOrNil("requestedScopes") {
			request.requestedScopes = try (0..<scopes.count).map { index in
				switch try scopes.int(index) {
				case 0: return .fullName
				case 1: return .email
				default: throw ModuleError("ERR_INVALID_ARGUMENT", "Unknown Apple authorization scope")
				}
			}
		}
		request.user = try options.stringOrNil("user")
		request.state = try options.stringOrNil("state")
		request.nonce = try options.stringOrNil("nonce")

		let flow = ASAuthorizationController(authorizationRequests: [request])
		flow.delegate = self
		flow.presentationContextProvider = self
		return try await withCheckedThrowingContinuation { continuation in
			authorization = flow
			anchor = window.windowScene?.keyWindow ?? window
			result = continuation
			flow.performRequests()
		}
	}

	public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
		anchor ?? ASPresentationAnchor()
	}

	public func authorizationController(
		controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization
	) {
		guard let result = takeResult(for: controller) else { return }
		guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential else {
			result.resume(throwing: ModuleError("ERR_REQUEST_INVALID_RESPONSE", "Apple gave no Apple ID credential"))
			return
		}
		let name: Credential? = credential.fullName.map {
			[
				"namePrefix": $0.namePrefix, "givenName": $0.givenName, "middleName": $0.middleName,
				"familyName": $0.familyName, "nameSuffix": $0.nameSuffix, "nickname": $0.nickname,
			]
		}
		result.resume(returning: [
			"user": credential.user,
			"state": credential.state,
			"fullName": name,
			"email": credential.email,
			"realUserStatus": credential.realUserStatus.rawValue,
			"identityToken": credential.identityToken.flatMap { String(data: $0, encoding: .utf8) },
			"authorizationCode": credential.authorizationCode.flatMap { String(data: $0, encoding: .utf8) },
		])
	}

	public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
		guard let result = takeResult(for: controller) else { return }
		let code: String
		switch (error as? ASAuthorizationError)?.code {
		case .canceled: code = "ERR_REQUEST_CANCELED"
		case .failed: code = "ERR_REQUEST_FAILED"
		case .invalidResponse: code = "ERR_REQUEST_INVALID_RESPONSE"
		case .notHandled: code = "ERR_REQUEST_NOT_HANDLED"
		default: code = "ERR_REQUEST_UNKNOWN"
		}
		result.resume(throwing: ModuleError(code, error.localizedDescription))
	}

	private func takeResult(for flow: ASAuthorizationController) -> CheckedContinuation<Credential, Error>? {
		guard authorization === flow else { return nil }
		defer {
			authorization = nil
			anchor = nil
			result = nil
		}
		return result
	}

	private func formatFullName(_ options: Options, style: String?) throws -> String {
		var name = PersonNameComponents()
		name.namePrefix = try options.stringOrNil("namePrefix")
		name.givenName = try options.stringOrNil("givenName")
		name.middleName = try options.stringOrNil("middleName")
		name.familyName = try options.stringOrNil("familyName")
		name.nameSuffix = try options.stringOrNil("nameSuffix")
		name.nickname = try options.stringOrNil("nickname")
		let styles: [String: PersonNameComponentsFormatter.Style] = [
			"short": .short, "medium": .medium, "long": .long, "abbreviated": .abbreviated,
		]
		let formatter = PersonNameComponentsFormatter()
		formatter.style = styles[style ?? ""] ?? .default
		return formatter.string(from: name)
	}

	override public func onObserve(_ event: String, observed: Bool) {
		guard event == "revoked" else { return }
		let notification = ASAuthorizationAppleIDProvider.credentialRevokedNotification
		NotificationCenter.default.removeObserver(self, name: notification, object: nil)
		if observed {
			NotificationCenter.default.addObserver(self, selector: #selector(didRevoke(_:)), name: notification, object: nil)
		}
	}

	@objc private func didRevoke(_ notification: Notification) { emit("revoked") }

	override public func onDestroy() {
		onObserve("revoked", observed: false)
		guard let flow = authorization else { return }
		let pending = takeResult(for: flow)
		if #available(iOS 16, *) { flow.cancel() }
		pending?.resume(throwing: ModuleError("ERR_REQUEST_CANCELED", "The page was closed"))
	}
}
