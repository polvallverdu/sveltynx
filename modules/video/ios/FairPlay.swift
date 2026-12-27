import AVFoundation
import Sveltynx

/// What a protected film needs on iOS: FairPlay, through a key session that asks the app's licence
/// server. Not tested: Apple gives FairPlay only to teams that run a streaming service.
final class FairPlay: NSObject, AVContentKeySessionDelegate {
	struct Options {
		let licenseServer: URL
		let certificateUrl: URL
		let contentId: String?
		let headers: [String: String]
	}

	private let options: Options
	private let session = AVContentKeySession(keySystem: .fairPlayStreaming)
	private let queue = DispatchQueue(label: "dev.sveltynx.video.fairplay")
	private var certificate: Data?
	/// Tells the player what went wrong, as its error.
	var failed: (String) -> Void = { _ in }

	init(_ options: Options, for asset: AVURLAsset) {
		self.options = options
		super.init()
		session.setDelegate(self, queue: queue)
		session.addContentKeyRecipient(asset)
	}

	static func options(_ drm: Sveltynx.Options) throws -> Options {
		let type = try drm.string("type")
		guard type == "fairplay" else {
			throw ModuleError("ERR_DRM_UNSUPPORTED", "iOS does not play \(type) films, only FairPlay")
		}
		guard let license = URL(string: try drm.string("licenseServer")),
			let certificate = URL(string: currentAddress(try drm.stringOrNil("certificateUrl") ?? ""))
		else {
			throw ModuleError("ERR_DRM_OPTIONS", "FairPlay needs licenseServer and certificateUrl")
		}
		let headers = try drm.options("headers")
		var all: [String: String] = [:]
		for key in headers.keys { all[key] = try headers.string(key) }
		return Options(licenseServer: license, certificateUrl: certificate, contentId: try drm.stringOrNil("contentId"), headers: all)
	}

	func contentKeySession(_ session: AVContentKeySession, didProvide keyRequest: AVContentKeyRequest) {
		Task { await answer(keyRequest) }
	}

	func contentKeySession(_ session: AVContentKeySession, didProvideRenewingContentKeyRequest keyRequest: AVContentKeyRequest) {
		Task { await answer(keyRequest) }
	}

	private func answer(_ request: AVContentKeyRequest) async {
		do {
			let certificate = try await certificateData()
			// The id is in the stream's skd:// address, unless the app gave one.
			let id = options.contentId ?? (request.identifier as? String)?.replacingOccurrences(of: "skd://", with: "") ?? ""
			let spc = try await request.makeStreamingContentKeyRequestData(
				forApp: certificate, contentIdentifier: Data(id.utf8), options: nil)
			var post = URLRequest(url: options.licenseServer)
			post.httpMethod = "POST"
			post.httpBody = spc
			for (name, value) in options.headers { post.setValue(value, forHTTPHeaderField: name) }
			let (ckc, response) = try await URLSession.shared.data(for: post)
			if let http = response as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
				throw ModuleError("ERR_DRM_LICENSE", "The licence server answered \(http.statusCode)")
			}
			request.processContentKeyResponse(AVContentKeyResponse(fairPlayStreamingKeyResponseData: ckc))
		} catch {
			request.processContentKeyResponseError(error)
			let message = error.localizedDescription
			DispatchQueue.main.async { self.failed(message) }
		}
	}

	private func certificateData() async throws -> Data {
		if let certificate { return certificate }
		var request = URLRequest(url: options.certificateUrl)
		for (name, value) in options.headers { request.setValue(value, forHTTPHeaderField: name) }
		let (data, _) = try await URLSession.shared.data(for: request)
		certificate = data
		return data
	}
}
