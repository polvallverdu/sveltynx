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

	private static func permission() -> [String: Any] {
		switch AVCaptureDevice.authorizationStatus(for: .video) {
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
