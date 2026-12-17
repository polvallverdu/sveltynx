// The responder-chain handoff follows Expo's MIT-licensed Share Extension.
export const shareController = String.raw`import UIKit
import UniformTypeIdentifiers

final class ShareViewController: UIViewController {
	private var started = false

	override func viewDidAppear(_ animated: Bool) {
		super.viewDidAppear(animated)
		guard !started else { return }
		started = true
		Task { await receive() }
	}

	private func receive() async {
		guard let group = Bundle.main.object(forInfoDictionaryKey: "SveltynxShareAppGroup") as? String,
			let groupURL = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group),
			let inputs = extensionContext?.inputItems as? [NSExtensionItem] else {
			extensionContext?.completeRequest(returningItems: nil)
			return
		}

		let files = groupURL.appendingPathComponent("IncomingShareFiles", isDirectory: true)
		let folder = files.appendingPathComponent(UUID().uuidString, isDirectory: true)
		do {
			try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
			var payloads: [[String: Any]] = []
			for input in inputs {
				for provider in input.attachments ?? [] {
					if let payload = await read(provider, into: folder) { payloads.append(payload) }
				}
			}
			guard !payloads.isEmpty else {
				try? FileManager.default.removeItem(at: folder)
				extensionContext?.completeRequest(returningItems: nil)
				return
			}
			let manifest = groupURL.appendingPathComponent("IncomingShare.json")
			let previous = try? Data(contentsOf: manifest)
			let packet: [String: Any] = ["id": folder.lastPathComponent, "payloads": payloads]
			try JSONSerialization.data(withJSONObject: packet).write(to: manifest, options: .atomic)
			if let previous, let old = try JSONSerialization.jsonObject(with: previous) as? [String: Any],
				let id = old["id"] as? String, UUID(uuidString: id) != nil {
				try? FileManager.default.removeItem(at: files.appendingPathComponent(id))
			}
			openHost()
		} catch {
			NSLog("Sveltynx share extension: %@", error.localizedDescription)
		}
		extensionContext?.completeRequest(returningItems: nil)
	}

	private func read(_ provider: NSItemProvider, into folder: URL) async -> [String: Any]? {
		let types = provider.registeredTypeIdentifiers.compactMap(UTType.init)
		if types.contains(where: { $0.conforms(to: .url) }) && !types.contains(where: { $0.conforms(to: .fileURL) }),
			let link = await item(provider, .url) as? URL, !link.isFileURL {
			return ["shareType": "url", "value": link.absoluteString, "mimeType": "text/html"]
		}
		for (type, kind) in [(UTType.audio, "audio"), (.movie, "video"), (.image, "image"), (.fileURL, "file"), (.pdf, "file")] {
			guard let found = types.first(where: { $0.conforms(to: type) }) else { continue }
			if let result = await file(provider, found, kind, into: folder) { return result }
		}
		if let text = await item(provider, .text) as? String {
			return ["shareType": "text", "value": text, "mimeType": "text/plain"]
		}
		return nil
	}

	private func item(_ provider: NSItemProvider, _ type: UTType) async -> NSSecureCoding? {
		guard provider.hasItemConformingToTypeIdentifier(type.identifier) else { return nil }
		return await withCheckedContinuation { continuation in
			provider.loadItem(forTypeIdentifier: type.identifier, options: nil) { value, _ in
				continuation.resume(returning: value)
			}
		}
	}

	private func file(_ provider: NSItemProvider, _ type: UTType, _ kind: String, into folder: URL) async -> [String: Any]? {
		let suggestedName = provider.suggestedName
		return await withCheckedContinuation { continuation in
			provider.loadItem(forTypeIdentifier: type.identifier, options: nil) { value, _ in
				let source = value as? URL
				let data = value as? Data ?? (value as? UIImage)?.pngData()
				let ext = source?.pathExtension ?? (value is UIImage ? "png" : type.preferredFilenameExtension ?? "")
				let name = suggestedName ?? source?.lastPathComponent
				let unique = UUID().uuidString
				let destination = folder.appendingPathComponent(ext.isEmpty ? unique : unique + "." + ext)
				do {
					if let source, source.isFileURL {
						let access = source.startAccessingSecurityScopedResource()
						defer { if access { source.stopAccessingSecurityScopedResource() } }
						try FileManager.default.copyItem(at: source, to: destination)
					} else if let data {
						try data.write(to: destination, options: .atomic)
					} else {
						continuation.resume(returning: nil)
						return
					}
					let mime = UTType(filenameExtension: ext)?.preferredMIMEType ?? type.preferredMIMEType ?? "application/octet-stream"
					let bytes = try destination.resourceValues(forKeys: [.fileSizeKey]).fileSize
					var payload: [String: Any] = [
						"value": destination.absoluteString, "shareType": kind, "mimeType": mime,
						"originalName": name ?? destination.lastPathComponent,
					]
					if let bytes { payload["contentSize"] = bytes }
					continuation.resume(returning: payload)
				} catch {
					continuation.resume(returning: nil)
				}
			}
		}
	}

	private func openHost() {
		guard let scheme = Bundle.main.object(forInfoDictionaryKey: "SveltynxShareAppScheme") as? String,
			let url = URL(string: scheme + "://sveltynx-incoming-share") else { return }
		var responder: UIResponder? = self
		while let current = responder {
			if let application = current as? UIApplication {
				application.open(url, options: [:], completionHandler: nil)
				return
			}
			responder = current.next
		}
	}
}
`;
