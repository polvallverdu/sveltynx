import Sveltynx
import UIKit
import UniformTypeIdentifiers

final class SharingModule: NativeModule {
	private var incomingObserver: NSObjectProtocol?
	private var lastPacket: UUID?

	override func define() {
		function("sharedPayloads") { _ in IncomingPacket.read()?.payloads.map(\.raw) ?? [] }
		asyncFunction("resolvedSharedPayloads") { _ in
			var resolved: [[String: Any?]] = []
			for payload in IncomingPacket.read()?.payloads ?? [] {
				resolved.append(try await payload.resolved())
			}
			return resolved
		}
		function("clearSharedPayloads") { [weak self] _ in
			IncomingPacket.clear()
			self?.incomingChanged()
			return nil
		}
		asyncFunction("share") { [weak self] args in
			let options = try args.options(0)
			let type = try options.stringOrNil("UTI").flatMap { UTType($0) }
				?? options.stringOrNil("mimeType").flatMap { UTType(mimeType: $0) }
			let file = try Self.named(Self.file(options.string("file")), type)
			_ = try await self?.open([SharedItem(file)], options)
			return nil
		}
		asyncFunction("shareText") { [weak self] args in
			let options = try args.options(0)
			let subject = try options.stringOrNil("subject") ?? options.stringOrNil("title")
			var items: [Any] = []
			if let message = try options.stringOrNil("message") { items.append(SharedItem(message, subject: subject)) }
			if let text = try options.stringOrNil("url") {
				guard let url = URL(string: text) else { throw ModuleError("ERR_INVALID_URL", "\(text) is not an address") }
				items.append(SharedItem(url, subject: subject))
			}
			if let uri = try options.stringOrNil("file") { items.append(SharedItem(try Self.file(uri), subject: subject)) }
			let result = try await self?.open(items, options)
			return ["done": result?.done ?? false, "activityType": result?.type] as [String: Any?]
		}
	}

	override func onObserve(_ event: String, observed: Bool) {
		guard event == "share" else { return }
		if let incomingObserver { NotificationCenter.default.removeObserver(incomingObserver) }
		incomingObserver = nil
		if observed {
			lastPacket = IncomingPacket.read()?.id
			incomingObserver = NotificationCenter.default.addObserver(
				forName: Notification.Name("SveltynxIncomingShare"), object: nil, queue: .main
			) { [weak self] _ in self?.incomingChanged() }
		}
	}

	override func onForeground() { if incomingObserver != nil { incomingChanged() } }
	override func onDestroy() { onObserve("share", observed: false) }

	private func incomingChanged() {
		let packet = IncomingPacket.read()?.id
		guard packet != lastPacket else { return }
		lastPacket = packet
		emit("share")
	}

	private static func file(_ uri: String) throws -> URL {
		let url = try fileURL(uri)
		guard FileManager.default.isReadableFile(atPath: url.path) else {
			throw ModuleError("ERR_FILE_NOT_FOUND", "There is no file at \(uri)")
		}
		return url
	}

	/// The same file with the ending of its type, as that is what iOS goes by.
	private static func named(_ file: URL, _ type: UTType?) throws -> URL {
		guard let type, let ending = type.preferredFilenameExtension else { return file }
		if UTType(filenameExtension: file.pathExtension)?.conforms(to: type) == true { return file }
		let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
		try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
		let copy = folder.appendingPathComponent("\(file.lastPathComponent).\(ending)")
		try FileManager.default.copyItem(at: file, to: copy)
		return copy
	}

	@MainActor
	private func open(_ items: [Any], _ options: Options) async throws -> (done: Bool, type: String?) {
		guard let controller else { throw ModuleError("ERR_SHARING", "The app has no screen to open the sheet from") }
		if controller is UIActivityViewController {
			throw ModuleError("ERR_SHARING_IN_PROGRESS", "The share sheet is open already")
		}
		let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
		if let excluded = try options.listOrNil("excludedActivityTypes") {
			sheet.excludedActivityTypes = try (0..<excluded.count).map { UIActivity.ActivityType(rawValue: try excluded.string($0)) }
		}
		// An iPad shows it as a bubble, and crashes if it does not know where.
		if let popover = sheet.popoverPresentationController {
			let anchor = try options.options("anchor")
			let bounds = controller.view.bounds
			let (x, y) = (try anchor.doubleOrNil("x"), try anchor.doubleOrNil("y"))
			popover.sourceView = controller.view
			popover.sourceRect = CGRect(
				x: x ?? bounds.midX, y: y ?? bounds.midY,
				width: try anchor.doubleOrNil("width") ?? 0, height: try anchor.doubleOrNil("height") ?? 0)
			if x == nil && y == nil { popover.permittedArrowDirections = [] }
		}
		return try await withCheckedThrowingContinuation { continuation in
			sheet.completionWithItemsHandler = { type, done, _, error in
				if let error { return continuation.resume(throwing: error) }
				continuation.resume(returning: (done, type?.rawValue))
			}
			controller.present(sheet, animated: true)
		}
	}
}

private final class SharedItem: NSObject, UIActivityItemSource {
	private let item: Any
	private let subject: String?

	init(_ item: Any, subject: String? = nil) {
		self.item = item
		self.subject = subject
	}

	func activityViewControllerPlaceholderItem(_ controller: UIActivityViewController) -> Any { item }

	func activityViewController(
		_ controller: UIActivityViewController, itemForActivityType activityType: UIActivity.ActivityType?
	) -> Any? { item }

	func activityViewController(
		_ controller: UIActivityViewController, subjectForActivityType activityType: UIActivity.ActivityType?
	) -> String { subject ?? "" }
}
