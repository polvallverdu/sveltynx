import AVFoundation
import ImageIO
import Sveltynx
import UIKit

final class CameraModule: NativeModule {
	override func define() {
		asyncFunction("getPermissions") { _ in Self.permission() }
		asyncFunction("requestPermissions") { _ in
			_ = await AVCaptureDevice.requestAccess(for: .video)
			return Self.permission()
		}

		asyncFunction("getMicrophonePermissions") { _ in Self.permission(for: .audio) }
		asyncFunction("requestMicrophonePermissions") { _ in
			// iOS ends an app that asks without saying why.
			guard Bundle.main.object(forInfoDictionaryKey: "NSMicrophoneUsageDescription") != nil else {
				throw ModuleError(
					"ERR_NO_MICROPHONE", "The app may not ask for the microphone: set media.recording in sveltynx.config.js")
			}
			_ = await AVCaptureDevice.requestAccess(for: .audio)
			return Self.permission(for: .audio)
		}

		asyncFunction("takePicture") { [weak self] args in
			let options = try args.options(1)
			return try await self?.preview(args.int(0)).takePicture(
				quality: try options.doubleOrNil("quality") ?? 1,
				maxSize: try options.doubleOrNil("maxSize"),
				base64: try options.boolOrNil("base64") ?? false,
				mirror: try options.boolOrNil("mirror") ?? false)
		}
		asyncFunction("record") { [weak self] args in
			let options = try args.options(1)
			return try await self?.preview(args.int(0)).record(
				maxDuration: try options.doubleOrNil("maxDuration"),
				maxFileSize: try options.doubleOrNil("maxFileSize").map { Int64($0) })
		}
		asyncFunction("stopRecording") { [weak self] args in
			try await self?.preview(args.int(0)).stopRecording()
			return nil
		}
		asyncFunction("focus") { [weak self] args in
			try await self?.preview(args.int(0)).focus(x: try args.double(1), y: try args.double(2))
		}

		asyncFunction("scanFromURL") { args in
			let address = try args.string(0)
			let list = try args.list(1)
			let names = Set(try (0..<list.count).map { try list.string($0) })
			if Bundle.main.object(forInfoDictionaryKey: "SveltynxScanner") as? Bool == false {
				throw ModuleError("ERR_NO_SCANNER", noScanner)
			}
			let image: CGImage
			do {
				image = try await Self.picture(at: currentAddress(address))
			} catch {
				throw ModuleError("ERR_PICTURE", "\(address) could not be read: \(error.localizedDescription)")
			}
			return try readCodes(in: image, names).map(\.dictionary)
		}
	}

	@MainActor private func preview(_ id: Int) throws -> CameraPreview {
		let element: CameraElement = try element(id)
		return element.view()
	}

	private static func permission(for media: AVMediaType = .video) -> [String: Any] {
		switch AVCaptureDevice.authorizationStatus(for: media) {
		case .authorized: return permissionResponse("granted")
		case .notDetermined: return permissionResponse("undetermined")
		default: return permissionResponse("denied")
		}
	}

	/// Upright, as the corners are in the picture as people see it.
	private static func picture(at address: String) async throws -> CGImage {
		let data: Data
		if address.hasPrefix("http") {
			let (body, response) = try await URLSession.shared.data(from: URL(string: address)!)
			let status = (response as? HTTPURLResponse)?.statusCode ?? 0
			guard status == 200 else { throw ModuleFailure("The server answered \(status)") }
			data = body
		} else if address.hasPrefix("data:"), let url = URL(string: address) {
			// A small imported picture, while developing.
			data = try Data(contentsOf: url)
		} else {
			data = try Data(contentsOf: fileURL(address))
		}
		guard let image = UIImage(data: data) else { throw ModuleFailure("It is not a picture") }
		if image.imageOrientation == .up, let cgImage = image.cgImage { return cgImage }
		let format = UIGraphicsImageRendererFormat()
		format.scale = 1
		let upright = UIGraphicsImageRenderer(size: image.size, format: format).image { _ in image.draw(at: .zero) }
		guard let cgImage = upright.cgImage else { throw ModuleFailure("It is not a picture") }
		return cgImage
	}
}
