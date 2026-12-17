import MessageUI
import Sveltynx
import UIKit
import UniformTypeIdentifiers

final class MailComposerModule: NativeModule, MFMailComposeViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
	private static var composing = false
	private var composer: MFMailComposeViewController?
	private var completion: CheckedContinuation<[String: String], Error>?

	override func define() {
		function("getClients") { _ in
			let schemes = Bundle.main.object(forInfoDictionaryKey: "LSApplicationQueriesSchemes") as? [String] ?? []
			return zip(Self.clientLabels, Self.clientSchemes).compactMap { label, scheme -> [String: String]? in
				guard schemes.contains(scheme), let url = URL(string: "\(scheme)://"),
					UIApplication.shared.canOpenURL(url) else { return nil }
				return ["label": label, "url": url.absoluteString]
			}
		}
		asyncFunction("isAvailable", on: { _ in .main }) { _ in MFMailComposeViewController.canSendMail() }
		asyncFunction("composeAsync") { [weak self] args in
			guard let self else { throw ModuleError("ERR_MAIL_UNAVAILABLE", "The mail composer is unavailable") }
			return try await compose(args.options(0))
		}
	}

	private static let clientLabels = [
		"Airmail", "Apple Mail", "BlueMail", "Canary", "Edison Mail", "Email.cz", "Fastmail", "GMX Mail", "Gmail",
		"Mail.ru", "Outlook", "Proton Mail", "Secure Mail", "Spark", "Superhuman", "Telekom Mail", "Tuta Mail",
		"WEB.DE Mail", "Yahoo Mail", "Yandex Mail", "freenet Mail", "myMail",
	]
	private static let clientSchemes = [
		"airmail", "message", "bluemail", "canary", "edisonmail", "szn-email", "fastmail", "x-gmxmail-netid-v1",
		"googlegmail", "mailrumail", "ms-outlook", "protonmail", "ctxmail", "readdle-spark", "superhuman",
		"telekommail", "tutanota", "x-webdemail-netid-v1", "ymail", "yandexmail",
		"appcenter-f45b4c0b-75c9-2d01-7ab6-41f6a6015be2", "mymail-mailto",
	]

	private static func strings(_ options: Options, _ name: String) throws -> [String]? {
		guard let values = try options.listOrNil(name) else { return nil }
		return try (0..<values.count).map { try values.string($0) }
	}

	@MainActor private func compose(_ options: Options) async throws -> [String: String] {
		guard MFMailComposeViewController.canSendMail() else {
			throw ModuleError("ERR_MAIL_UNAVAILABLE", "Mail services are unavailable. Sign in to the Mail app to send mail.")
		}
		guard !Self.composing else {
			throw ModuleError("ERR_MAIL_IN_PROGRESS", "A mail composer is already open")
		}
		guard let controller, controller.viewIfLoaded?.window != nil, !controller.isBeingDismissed else {
			throw ModuleError("ERR_MAIL_UNAVAILABLE", "No view controller can present the mail composer")
		}

		let composer = MFMailComposeViewController()
		composer.setToRecipients(try Self.strings(options, "recipients"))
		composer.setCcRecipients(try Self.strings(options, "ccRecipients"))
		composer.setBccRecipients(try Self.strings(options, "bccRecipients"))
		composer.setSubject(try options.stringOrNil("subject") ?? "")
		composer.setMessageBody(try options.stringOrNil("body") ?? "", isHTML: try options.boolOrNil("isHtml") ?? false)
		for address in try Self.strings(options, "attachments") ?? [] {
			try Self.attach(address, to: composer)
		}
		composer.mailComposeDelegate = self
		composer.presentationController?.delegate = self

		Self.composing = true
		self.composer = composer
		return try await withCheckedThrowingContinuation { continuation in
			self.completion = continuation
			controller.present(composer, animated: true)
		}
	}

	private static func attach(_ address: String, to composer: MFMailComposeViewController) throws {
		let home = URL(fileURLWithPath: NSHomeDirectory()).resolvingSymlinksInPath().standardizedFileURL
		guard let url = URL(string: address), url.isFileURL else {
			throw ModuleError("ERR_INVALID_ARGUMENT", "Mail attachments must use file URLs")
		}
		let file = url.resolvingSymlinksInPath().standardizedFileURL
		guard file.path.hasPrefix(home.path + "/") || file.path.hasPrefix(Bundle.main.bundleURL.path + "/") else {
			throw ModuleError("ERR_FILE_PERMISSION", "The attachment is outside the app's folders")
		}
		guard (try? file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true else {
			throw ModuleError("ERR_FILE_NOT_FOUND", "No attachment exists at \(address)")
		}
		let mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
		composer.addAttachmentData(try Data(contentsOf: file), mimeType: mime, fileName: file.lastPathComponent)
	}

	func mailComposeController(
		_ controller: MFMailComposeViewController, didFinishWith result: MFMailComposeResult, error: Error?
	) {
		controller.dismiss(animated: true) { [weak self] in
			switch result {
			case .cancelled: self?.finish(.success(["status": "cancelled"]))
			case .saved: self?.finish(.success(["status": "saved"]))
			case .sent: self?.finish(.success(["status": "sent"]))
			default:
				self?.finish(.failure(ModuleError("ERR_MAIL_SEND", error?.localizedDescription ?? "Mail could not be sent")))
			}
		}
	}

	func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
		finish(.success(["status": "cancelled"]))
	}

	private func finish(_ result: Result<[String: String], Error>) {
		guard let completion else { return }
		self.completion = nil
		composer = nil
		Self.composing = false
		completion.resume(with: result)
	}

	override func onDestroy() {
		composer?.dismiss(animated: false)
		finish(.success(["status": "cancelled"]))
	}
}
