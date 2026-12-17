import Sveltynx
import UIKit
import UniformTypeIdentifiers

final class ClipboardModule: NativeModule {
	private var observer: NSObjectProtocol?
	private var lastChange = -1

	override func define() {
		asyncFunction("getString") { args in
			let wantsHtml = try args.string(0) == "html"
			return await MainActor.run { (wantsHtml ? Self.html : UIPasteboard.general.string) ?? "" }
		}
		asyncFunction("setString") { args in
			let (text, isHtml, options) = (try args.string(0), try args.string(1) == "html", try args.options(2))
			var settings: [UIPasteboard.OptionsKey: Any] = [:]
			if try options.boolOrNil("localOnly") == true { settings[.localOnly] = true }
			if let time = try options.doubleOrNil("expiresAt") {
				settings[.expirationDate] = Date(timeIntervalSince1970: time / 1000)
			}
			await MainActor.run { [settings] in
				var item: [String: Any] = [UTType.utf8PlainText.identifier: isHtml ? Self.plain(text) : text]
				if isHtml { item[UTType.html.identifier] = Data(text.utf8) }
				UIPasteboard.general.setItems([item], options: settings)
			}
			return nil
		}
		asyncFunction("hasString") { _ in
			await MainActor.run { UIPasteboard.general.hasStrings || Self.hasHtml }
		}

		asyncFunction("getUrl") { _ in await MainActor.run { UIPasteboard.general.url?.absoluteString } }
		asyncFunction("setUrl") { args in
			let text = try args.string(0)
			guard let url = URL(string: text) else {
				throw ModuleError("ERR_INVALID_URL", "\(text) is not an address")
			}
			await MainActor.run { UIPasteboard.general.url = url }
			return nil
		}
		asyncFunction("hasUrl") { _ in await MainActor.run { UIPasteboard.general.hasURLs } }

		asyncFunction("getImage") { args in
			let (format, quality) = (try args.string(0), try args.double(1))
			guard let image = await MainActor.run(body: { UIPasteboard.general.image }) else { return nil }
			guard let data = format == "png" ? image.pngData() : image.jpegData(compressionQuality: quality) else {
				throw ModuleError("ERR_PASTE_FAILURE", "The picture could not be read")
			}
			return [
				"data": "data:image/\(format);base64,\(data.base64EncodedString())",
				"size": ["width": image.size.width * image.scale, "height": image.size.height * image.scale],
			] as [String: Any]
		}
		asyncFunction("setImage") { args in
			guard let data = try Data(base64Encoded: args.string(0), options: .ignoreUnknownCharacters),
				let image = UIImage(data: data)
			else { throw ModuleError("ERR_INVALID_IMAGE", "iOS does not know this kind of picture") }
			await MainActor.run { UIPasteboard.general.image = image }
			return nil
		}
		asyncFunction("hasImage") { _ in await MainActor.run { UIPasteboard.general.hasImages } }
	}

	override func onObserve(_ event: String, observed: Bool) {
		stop()
		guard observed else { return }
		observer = NotificationCenter.default.addObserver(
			forName: UIPasteboard.changedNotification, object: nil, queue: .main
		) { [weak self] _ in
			let pasteboard = UIPasteboard.general
			// iOS tells twice about each copy.
			guard let self, pasteboard.changeCount != self.lastChange else { return }
			self.lastChange = pasteboard.changeCount
			var types: [String] = []
			if pasteboard.hasStrings || Self.hasHtml { types.append("plain-text") }
			if Self.hasHtml { types.append("html") }
			if pasteboard.hasImages { types.append("image") }
			if pasteboard.hasURLs { types.append("url") }
			self.emit("change", ["contentTypes": types])
		}
	}

	override func onDestroy() { stop() }

	private func stop() {
		if let observer { NotificationCenter.default.removeObserver(observer) }
		observer = nil
	}

	private static var hasHtml: Bool { UIPasteboard.general.contains(pasteboardTypes: [UTType.html.identifier]) }

	private static var html: String? {
		let value = UIPasteboard.general.value(forPasteboardType: UTType.html.identifier)
		return value as? String ?? (value as? Data).flatMap { String(data: $0, encoding: .utf8) }
	}

	/// The text that a page shows. iOS wants this on the main thread.
	private static func plain(_ html: String) -> String {
		let text = try? NSAttributedString(
			data: Data(html.utf8),
			options: [.documentType: NSAttributedString.DocumentType.html, .characterEncoding: String.Encoding.utf8.rawValue],
			documentAttributes: nil)
		return text?.string ?? html
	}
}
