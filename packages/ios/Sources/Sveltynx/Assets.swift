import CryptoKit
import Lynx
import UIKit

/// The files next to the bundle, which it names with `asset:///`. An update may have brought newer
/// ones. In development they come from the computer.
enum Assets {
	private static let prefix = "asset:///"
	static let folder = Bundle.main.bundleURL.appendingPathComponent("bundle", isDirectory: true)

	/// A file of the bundle on the screen.
	static func file(_ name: String) -> URL { Updates.shared?.file(name) ?? folder.appendingPathComponent(name) }

	#if DEBUG
	private static let devLock = NSLock()
	private static var devAddress: String?

	static func setDevAddress(_ address: String?) {
		devLock.locked { devAddress = address }
	}
	#endif

	/// Where the file of an address is now. Other addresses stay as they are.
	static func redirect(_ address: String) -> String {
		if address.hasPrefix(prefix) {
			let name = String(address.dropFirst(prefix.count))
			return file(name.removingPercentEncoding ?? name).absoluteString
		}
		#if DEBUG
		let usual = Settings.usualDevBundle
		if !usual.isEmpty, address.hasPrefix(usual + "/"), let server = devLock.locked({ devAddress }) {
			return server + address.dropFirst(usual.count)
		}
		#endif
		return address
	}
}

/// Where a file that came with the app is now, as an update may have brought another.
public func currentAddress(_ uri: String) -> String { Assets.redirect(uri) }

/// Tells Lynx where the pictures are, those of `<image>` and those in styles.
final class Pictures: NSObject, LynxMediaResourceFetcher {
	func shouldRedirectUrl(_ request: LynxResourceRequest) -> String { Assets.redirect(request.url) }

	/// For the pictures inside an SVG. Lynx calls it without asking whether it is there.
	func fetchUIImage(_ request: LynxResourceRequest, onComplete done: @escaping LynxMediaResourceCompletionBlock) -> () -> Void {
		PictureLoader.shared.load(Assets.redirect(request.url), PictureNeed()) { result in
			switch result {
			case .success(let image): done(image, nil)
			case .failure(let error): done(nil, error)
			}
		}
	}
}

/// Gives Lynx the fonts of `@font-face`, which it does not load by itself.
final class Fonts: NSObject, LynxResourceProvider {
	func request(_ request: LynxResourceRequest, onComplete done: @escaping LynxResourceLoadBlock) {
		let address = Assets.redirect(request.url)
		DispatchQueue.global(qos: .userInitiated).async {
			do {
				done(LynxResourceResponse(data: try address.hasPrefix("http") ? self.download(address) : bytes(at: address)))
			} catch {
				done(LynxResourceResponse(error: error, code: LynxResourceResponseCodeFailed))
			}
		}
	}

	func cancel(_ request: LynxResourceRequest) {}

	/// Once for each address, so the text has its font without a connection too.
	private func download(_ address: String) throws -> Data {
		let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
		let folder = caches.appendingPathComponent("sveltynx-fonts", isDirectory: true)
		let name = SHA256.hash(data: Data(address.utf8)).map { String(format: "%02x", $0) }.joined()
		let file = folder.appendingPathComponent(name)
		if let data = try? Data(contentsOf: file) { return data }
		let data = try bytes(at: address)
		try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
		try? data.write(to: file, options: .atomic)
		return data
	}
}

private func bytes(at address: String) throws -> Data {
	guard address.hasPrefix("http") else { return try Data(contentsOf: fileURL(address)) }
	let (status, body) = try Http.shared.get(address)
	guard status == 200 else { throw URLError(.badServerResponse) }
	return body
}
