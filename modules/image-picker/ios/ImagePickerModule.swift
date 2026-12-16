import AVFoundation
import Photos
import PhotosUI
import Sveltynx
import UIKit
import UniformTypeIdentifiers

final class ImagePickerModule: NativeModule {
	/// What is open now. UIKit does not keep it alive.
	private var session: Session?

	override func define() {
		asyncFunction("openLibrary") { [weak self] args in
			let settings = try PickerSettings(args.options(0))
			if settings.allowsEditing {
				return try await self?.take(from: .photoLibrary, settings)
			}
			guard let results = try await self?.pick(settings), !results.isEmpty else { return nil }
			var assets: [[String: Any?]] = []
			for result in results { assets.append(try await readPicked(result, settings)) }
			return assets
		}
		asyncFunction("openCamera") { [weak self] args in
			let settings = try PickerSettings(args.options(0))
			guard await AVCaptureDevice.requestAccess(for: .video) else {
				throw ModuleError("ERR_MISSING_CAMERA_PERMISSION", "The user did not let the app use the camera")
			}
			return try await self?.take(from: .camera, settings)
		}

		asyncFunction("getCameraPermissions") { _ in Self.cameraPermission() }
		asyncFunction("requestCameraPermissions") { _ in
			_ = await AVCaptureDevice.requestAccess(for: .video)
			return Self.cameraPermission()
		}
		asyncFunction("getLibraryPermissions") { args in
			let level: PHAccessLevel = try args.bool(0) ? .addOnly : .readWrite
			return Self.libraryPermission(PHPhotoLibrary.authorizationStatus(for: level))
		}
		asyncFunction("requestLibraryPermissions") { args in
			let level: PHAccessLevel = try args.bool(0) ? .addOnly : .readWrite
			return Self.libraryPermission(await PHPhotoLibrary.requestAuthorization(for: level))
		}
	}

	private static func cameraPermission() -> [String: Any] {
		switch AVCaptureDevice.authorizationStatus(for: .video) {
		case .authorized: return permissionResponse("granted")
		case .notDetermined: return permissionResponse("undetermined")
		default: return permissionResponse("denied")
		}
	}

	private static func libraryPermission(_ status: PHAuthorizationStatus) -> [String: Any] {
		var response: [String: Any]
		switch status {
		case .authorized, .limited: response = permissionResponse("granted")
		case .notDetermined: response = permissionResponse("undetermined")
		default: response = permissionResponse("denied")
		}
		response["accessPrivileges"] = status == .authorized ? "all" : status == .limited ? "limited" : "none"
		return response
	}

	// MARK: The screens

	/// The new picker, which runs outside the app and so needs no permission.
	@MainActor
	private func pick(_ settings: PickerSettings) async throws -> [PHPickerResult] {
		var configuration = PHPickerConfiguration(photoLibrary: .shared())
		var filters: [PHPickerFilter] = []
		if settings.hasImages { filters.append(.images) }
		if settings.hasVideos { filters.append(.videos) }
		configuration.filter = .any(of: filters)
		configuration.selectionLimit = settings.allowsMultipleSelection ? settings.selectionLimit : 1
		if settings.orderedSelection { configuration.selection = .ordered }
		configuration.preferredAssetRepresentationMode = settings.representation
		let picker = PHPickerViewController(configuration: configuration)
		let answer = try await show(picker, settings) { picker.delegate = $0 }
		if case .picked(let results) = answer { return results }
		return []
	}

	/// The camera, or the old picker, which is the one that can crop.
	@MainActor
	private func take(from source: UIImagePickerController.SourceType, _ settings: PickerSettings) async throws -> Any? {
		guard UIImagePickerController.isSourceTypeAvailable(source) else {
			throw ModuleError("ERR_NO_CAMERA", "This device has no camera. The Simulator has none either")
		}
		let picker = UIImagePickerController()
		picker.sourceType = source
		var types: [String] = []
		if settings.hasImages { types.append(UTType.image.identifier) }
		if settings.hasVideos { types.append(UTType.movie.identifier) }
		picker.mediaTypes = types
		picker.allowsEditing = settings.allowsEditing
		if settings.hasVideos {
			picker.videoQuality = settings.videoQuality
			if settings.videoMaxDuration > 0 { picker.videoMaximumDuration = settings.videoMaxDuration }
		}
		if source == .camera {
			let device: UIImagePickerController.CameraDevice = settings.usesFrontCamera ? .front : .rear
			if UIImagePickerController.isCameraDeviceAvailable(device) { picker.cameraDevice = device }
		}
		let answer = try await show(picker, settings) { picker.delegate = $0 }
		guard case .taken(let info) = answer else { return nil }
		return [try await readTaken(info, settings)]
	}

	@MainActor
	private func show(
		_ picker: UIViewController, _ settings: PickerSettings, connect: (Session) -> Void
	) async throws -> Session.Answer {
		// A second tap, while the first picker is still coming.
		guard session == nil else { return .canceled }
		guard let controller else { throw ModuleError("ERR_NO_SCREEN", "The app has no screen to open the picker from") }
		let session = Session()
		self.session = session
		defer { self.session = nil }
		connect(session)
		picker.modalPresentationStyle = settings.style
		// An iPad crashes if it does not know where the bubble goes.
		if let popover = picker.popoverPresentationController {
			popover.sourceView = controller.view
			popover.sourceRect = CGRect(x: controller.view.bounds.midX, y: controller.view.bounds.midY, width: 0, height: 0)
			popover.permittedArrowDirections = []
		}
		picker.presentationController?.delegate = session
		return await withCheckedContinuation { continuation in
			session.continuation = continuation
			controller.present(picker, animated: true)
		}
	}
}

/// Waits for the user, in either picker. A swipe down closes one without telling its own delegate.
private final class Session: NSObject, PHPickerViewControllerDelegate, UIImagePickerControllerDelegate,
	UINavigationControllerDelegate, UIAdaptivePresentationControllerDelegate
{
	enum Answer {
		case canceled
		case picked([PHPickerResult])
		case taken([UIImagePickerController.InfoKey: Any])
	}

	var continuation: CheckedContinuation<Answer, Never>?

	private func finish(_ answer: Answer) {
		continuation?.resume(returning: answer)
		continuation = nil
	}

	private func close(_ picker: UIViewController, _ answer: Answer) {
		// What comes next may open another screen, so this one has to be gone.
		picker.dismiss(animated: true) { self.finish(answer) }
	}

	func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
		close(picker, results.isEmpty ? .canceled : .picked(results))
	}

	func imagePickerController(
		_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]
	) { close(picker, .taken(info)) }

	func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { close(picker, .canceled) }

	func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { finish(.canceled) }
}
