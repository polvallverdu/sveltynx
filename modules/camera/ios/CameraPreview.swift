import AVFoundation
import Sveltynx
import UIKit

/// Shows the camera while it is in sight, and reads codes with Apple's reader, which runs away from
/// the main thread and drops the pictures it has no time for.
final class CameraPreview: UIView, AVCaptureMetadataOutputObjectsDelegate {
	var isFront = false
	var isActive = true
	var hasTorch = false
	/// What to look for. Nil to look for nothing.
	var types: Set<String>?
	/// From 0, the widest, to 1, the closest the camera goes.
	var zoom = 0.0
	var flash = "off"
	/// "picture" or "video": what the camera is ready to take.
	var mode = "picture"
	var videoQuality: String?
	var isMuted = false
	/// The name of the app's frame processor, or nil.
	var processor: String?
	var send: (String, [String: Any]) -> Void = { _, _ in }

	/// What cannot change while the camera runs.
	private struct Setup: Equatable {
		let isFront: Bool
		let types: Set<String>?
		let mode: String
		let quality: String?
		let isMuted: Bool
		let processor: String?
	}

	override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
	private var preview: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }

	private let session = AVCaptureSession()
	/// AVFoundation starts and stops the camera slowly, so not on the main thread.
	private let queue = DispatchQueue(label: "dev.sveltynx.camera")
	private let scanner = DispatchQueue(label: "dev.sveltynx.camera.scanner")
	private var running: Setup?
	private var device: AVCaptureDevice?
	private var isUpdateQueued = false
	private var isReady = false
	private var saidNo = false
	private var sightings = Sightings()
	private var watchers: [NSObjectProtocol] = []
	private var photos: AVCapturePhotoOutput?
	private var films: AVCaptureMovieFileOutput?
	/// What waits for a photo or a film: AVFoundation keeps only a weak reference.
	private var waiting: [NSObject] = []
	private var frames: Frames?

	init() {
		super.init(frame: .zero)
		backgroundColor = .black
		preview.session = session
		preview.videoGravity = .resizeAspectFill
		let center = NotificationCenter.default
		// The user may have answered in the phone's settings, or the app went away.
		for name in [UIApplication.didBecomeActiveNotification, UIApplication.didEnterBackgroundNotification] {
			watchers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in self?.update() })
		}
		watchers.append(
			center.addObserver(forName: .AVCaptureSessionDidStartRunning, object: session, queue: .main) { [weak self] _ in
				guard let self, self.running != nil, !self.isReady else { return }
				self.isReady = true
				self.send("ready", [:])
			})
		watchers.append(
			center.addObserver(forName: .AVCaptureSessionRuntimeError, object: session, queue: .main) { [weak self] note in
				guard let self, self.running != nil else { return }
				let error = note.userInfo?[AVCaptureSessionErrorKey] as? Error
				self.fail(error?.localizedDescription ?? "The camera failed")
			})
		watchers.append(
			center.addObserver(forName: .AVCaptureSessionWasInterrupted, object: session, queue: .main) { [weak self] note in
				let reason = (note.userInfo?[AVCaptureSessionInterruptionReasonKey] as? NSNumber)
					.flatMap { AVCaptureSession.InterruptionReason(rawValue: $0.intValue) }
				if reason == .videoDeviceInUseByAnotherClient { self?.fail("Another app uses the camera") }
			})
	}

	required init?(coder: NSCoder) { nil }

	deinit {
		for watcher in watchers { NotificationCenter.default.removeObserver(watcher) }
		let session = session
		queue.async { session.stopRunning() }
	}

	override func didMoveToWindow() {
		super.didMoveToWindow()
		if window == nil { update() } else { needsUpdate() }
	}

	override func layoutSubviews() {
		super.layoutSubviews()
		turn()
	}

	/// Once for all the props that Lynx sets together.
	func needsUpdate() {
		guard !isUpdateQueued else { return }
		isUpdateQueued = true
		DispatchQueue.main.async { [weak self] in
			self?.isUpdateQueued = false
			self?.update()
		}
	}

	/// Starts, changes or stops the camera, for what the page and the phone say now.
	private func update() {
		let isInSight = window != nil && UIApplication.shared.applicationState != .background
		let wanted = isInSight && isActive
			? Setup(isFront: isFront, types: types, mode: mode, quality: videoQuality, isMuted: isMuted, processor: processor)
			: nil
		guard wanted != running else { return light() }
		stop()
		guard let wanted else { return }
		let permission = AVCaptureDevice.authorizationStatus(for: .video)
		guard permission == .authorized else {
			// Once, and not each time the app comes back.
			if !saidNo {
				fail(permission == .notDetermined
					? "The app may not use the camera. Ask with requestCameraPermissionsAsync"
					: "The app may not use the camera. Check its camera permission in Settings")
			}
			saidNo = true
			return
		}
		saidNo = false
		if wanted.types != nil, Bundle.main.object(forInfoDictionaryKey: "SveltynxScanner") as? Bool == false {
			return fail(noScanner)
		}
		let processor: FrameProcessor?
		do {
			processor = try wanted.processor.map(FrameProcessor.init)
		} catch {
			return fail(error.localizedDescription)
		}
		guard
			let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: wanted.isFront ? .front : .back)
		else { return fail("This phone has no \(wanted.isFront ? "front" : "back") camera") }
		running = wanted
		self.device = device
		sightings = Sightings()
		let session = session
		let photos = wanted.mode == "picture" ? AVCapturePhotoOutput() : nil
		let films = wanted.mode == "video" ? AVCaptureMovieFileOutput() : nil
		let hasSound = !wanted.isMuted && AVCaptureDevice.authorizationStatus(for: .audio) == .authorized
		self.photos = photos
		self.films = films
		frames = processor.map { Frames($0) { [weak self] result in self?.send("frameresult", result) } }
		let frames = frames
		queue.async { [weak self] in
			do {
				session.beginConfiguration()
				session.sessionPreset = presetOf(wanted.quality, isVideo: films != nil)
				let input = try AVCaptureDeviceInput(device: device)
				guard session.canAddInput(input) else { throw ModuleFailure("The camera cannot be opened") }
				session.addInput(input)
				if let photos, session.canAddOutput(photos) { session.addOutput(photos) }
				if let films, session.canAddOutput(films) {
					session.addOutput(films)
					if hasSound, let microphone = AVCaptureDevice.default(for: .audio),
						let sound = try? AVCaptureDeviceInput(device: microphone), session.canAddInput(sound)
					{
						session.addInput(sound)
					}
				}
				if let frames {
					let output = AVCaptureVideoDataOutput()
					output.alwaysDiscardsLateVideoFrames = true
					output.setSampleBufferDelegate(frames, queue: frames.queue)
					if session.canAddOutput(output) { session.addOutput(output) }
				}
				if let types = wanted.types, let self {
					let output = AVCaptureMetadataOutput()
					guard session.canAddOutput(output) else { throw ModuleFailure("The codes cannot be read") }
					session.addOutput(output)
					output.setMetadataObjectsDelegate(self, queue: self.scanner)
					output.metadataObjectTypes = appleTypes(types).filter(output.availableMetadataObjectTypes.contains)
				}
				session.commitConfiguration()
				session.startRunning()
				DispatchQueue.main.async {
					self?.turn()
					self?.light()
				}
			} catch {
				session.commitConfiguration()
				DispatchQueue.main.async { self?.fail(error.localizedDescription) }
			}
		}
	}

	private func stop() {
		guard running != nil else { return }
		// Its promise gets the film so far.
		films?.stopRecording()
		running = nil
		device = nil
		photos = nil
		films = nil
		frames = nil
		isReady = false
		let session = session
		queue.async {
			session.stopRunning()
			session.beginConfiguration()
			session.inputs.forEach(session.removeInput)
			session.outputs.forEach(session.removeOutput)
			session.commitConfiguration()
		}
	}

	/// The picture turns with the phone, and so do the photos and films.
	private func turn() {
		let orientation: AVCaptureVideoOrientation
		switch window?.windowScene?.interfaceOrientation {
		case .landscapeLeft: orientation = .landscapeLeft
		case .landscapeRight: orientation = .landscapeRight
		case .portraitUpsideDown: orientation = .portraitUpsideDown
		default: orientation = .portrait
		}
		let connections = [preview.connection, photos?.connection(with: .video), films?.connection(with: .video)]
		for case let connection? in connections where connection.isVideoOrientationSupported {
			connection.videoOrientation = orientation
		}
	}

	/// What can change while the camera runs: the light and the zoom.
	private func light() {
		guard let device, running != nil else { return }
		let mode: AVCaptureDevice.TorchMode = hasTorch ? .on : .off
		// Past 10 times, the pictures are not worth it.
		let most = min(device.maxAvailableVideoZoomFactor, 10)
		let factor = 1 + (most - 1) * CGFloat(min(max(zoom, 0), 1))
		queue.async {
			guard (try? device.lockForConfiguration()) != nil else { return }
			if device.hasTorch, device.torchMode != mode { device.torchMode = mode }
			device.videoZoomFactor = max(device.minAvailableVideoZoomFactor, factor)
			device.unlockForConfiguration()
		}
	}

	// MARK: Photos and films

	private static func folder() throws -> URL {
		let url = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("Camera")
		try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
		return url
	}

	func takePicture(quality: Double, maxSize: Double?, base64: Bool, mirror: Bool) async throws -> [String: Any] {
		guard let photos, running != nil else {
			throw ModuleError("ERR_CAMERA_NOT_READY", mode == "picture" ? "The camera is not running" : "The camera is in the mode \"video\"")
		}
		let settings = AVCapturePhotoSettings()
		if photos.supportedFlashModes.contains(.on) {
			settings.flashMode = flash == "on" ? .on : flash == "auto" ? .auto : .off
		}
		if let connection = photos.connection(with: .video), connection.isVideoMirroringSupported {
			connection.automaticallyAdjustsVideoMirroring = false
			connection.isVideoMirrored = running?.isFront == true && mirror
		}
		let data: Data = try await withCheckedThrowingContinuation { done in
			let taker = PhotoTaker(done)
			waiting.append(taker)
			taker.finished = { [weak self, weak taker] in self?.waiting.removeAll { $0 === taker } }
			photos.capturePhoto(with: settings, delegate: taker)
		}
		// Drawn again upright, as a file with an orientation flag stands wrong in some places.
		guard let image = UIImage(data: data) else { throw ModuleError("ERR_PICTURE", "The photo could not be read") }
		let format = UIGraphicsImageRendererFormat()
		format.scale = 1
		let longest = Double(max(image.size.width, image.size.height))
		let scale = maxSize.map { $0 > 0 ? min(1, $0 / longest) : 1 } ?? 1
		let size = CGSize(width: (image.size.width * scale).rounded(), height: (image.size.height * scale).rounded())
		let upright = UIGraphicsImageRenderer(size: size, format: format).image { _ in
			image.draw(in: CGRect(origin: .zero, size: size))
		}
		guard let jpeg = upright.jpegData(compressionQuality: min(max(quality, 0), 1)) else {
			throw ModuleError("ERR_PICTURE", "The photo could not be written")
		}
		let file = try Self.folder().appendingPathComponent("photo-\(UUID().uuidString).jpg")
		try jpeg.write(to: file)
		var result: [String: Any] = [
			"uri": file.absoluteString, "width": Int(upright.size.width), "height": Int(upright.size.height), "format": "jpg",
		]
		if base64 { result["base64"] = jpeg.base64EncodedString() }
		return result
	}

	func record(maxDuration: Double?, maxFileSize: Int64?) async throws -> [String: Any] {
		guard let films, running != nil else {
			throw ModuleError("ERR_CAMERA_NOT_READY", mode == "video" ? "The camera is not running" : "Recording needs mode=\"video\"")
		}
		guard !films.isRecording else { throw ModuleError("ERR_RECORDING", "The camera records already") }
		if !isMuted, AVCaptureDevice.authorizationStatus(for: .audio) != .authorized {
			throw ModuleError(
				"ERR_NO_MICROPHONE",
				"Recording with sound needs the microphone: ask with requestMicrophonePermissionsAsync, or set mute")
		}
		films.maxRecordedDuration = maxDuration.map { CMTime(seconds: $0, preferredTimescale: 600) } ?? .invalid
		films.maxRecordedFileSize = maxFileSize ?? 0
		let file = try Self.folder().appendingPathComponent("video-\(UUID().uuidString).mov")
		let url: URL = try await withCheckedThrowingContinuation { done in
			let recorder = FilmRecorder(done)
			waiting.append(recorder)
			recorder.finished = { [weak self, weak recorder] in self?.waiting.removeAll { $0 === recorder } }
			films.startRecording(to: file, recordingDelegate: recorder)
		}
		return ["uri": url.absoluteString]
	}

	func stopRecording() { films?.stopRecording() }

	/// Focuses on a place of the view, in points. False when the camera cannot focus there.
	func focus(x: Double, y: Double) -> Bool {
		guard let device, device.isFocusPointOfInterestSupported, device.isFocusModeSupported(.autoFocus) else { return false }
		let point = preview.captureDevicePointConverted(fromLayerPoint: CGPoint(x: x, y: y))
		guard (try? device.lockForConfiguration()) != nil else { return false }
		device.focusPointOfInterest = point
		device.focusMode = .autoFocus
		if device.isExposurePointOfInterestSupported {
			device.exposurePointOfInterest = point
			device.exposureMode = .autoExpose
		}
		device.unlockForConfiguration()
		return true
	}

	private func fail(_ message: String) { send("failed", ["message": message]) }

	// MARK: The codes

	func metadataOutput(
		_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection
	) {
		let found = objects.compactMap { $0 as? AVMetadataMachineReadableCodeObject }
		guard !found.isEmpty else { return }
		DispatchQueue.main.async { [weak self] in self?.tell(found) }
	}

	private func tell(_ found: [AVMetadataMachineReadableCodeObject]) {
		guard let wanted = running?.types else { return }
		for object in found {
			// From the camera's own places to those of the view, in points as CSS pixels are.
			guard let text = object.stringValue, let type = typeName(object.type),
				let shown = preview.transformedMetadataObject(for: object) as? AVMetadataMachineReadableCodeObject,
				let code = Code(type: type, data: text, corners: shown.corners).named(wanted),
				bounds.contains(CGPoint(x: shown.bounds.midX, y: shown.bounds.midY)),
				sightings.isNew(code, now: ProcessInfo.processInfo.systemUptime)
			else { continue }
			send("scanned", code.dictionary)
		}
	}
}

/// What a module throws without a code of its own.
struct ModuleFailure: LocalizedError {
	let message: String
	init(_ message: String) { self.message = message }
	var errorDescription: String? { message }
}

private func presetOf(_ quality: String?, isVideo: Bool) -> AVCaptureSession.Preset {
	guard isVideo else { return .photo }
	switch quality {
	case "2160p": return .hd4K3840x2160
	case "1080p": return .hd1920x1080
	case "720p": return .hd1280x720
	case "480p": return .vga640x480
	default: return .high
	}
}

private final class PhotoTaker: NSObject, AVCapturePhotoCaptureDelegate {
	private let done: CheckedContinuation<Data, Error>
	var finished: () -> Void = {}
	init(_ done: CheckedContinuation<Data, Error>) { self.done = done }

	func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
		if let data = photo.fileDataRepresentation(), error == nil {
			done.resume(returning: data)
		} else {
			done.resume(throwing: ModuleError("ERR_PICTURE", error?.localizedDescription ?? "The photo failed"))
		}
		DispatchQueue.main.async(execute: finished)
	}
}

private final class FilmRecorder: NSObject, AVCaptureFileOutputRecordingDelegate {
	private let done: CheckedContinuation<URL, Error>
	var finished: () -> Void = {}
	init(_ done: CheckedContinuation<URL, Error>) { self.done = done }

	func fileOutput(
		_ output: AVCaptureFileOutput, didFinishRecordingTo url: URL, from connections: [AVCaptureConnection], error: Error?
	) {
		// A limit ends it with an error, and the film is still good.
		let isKept = error == nil || ((error as NSError?)?.userInfo[AVErrorRecordingSuccessfullyFinishedKey] as? Bool ?? false)
		if isKept {
			done.resume(returning: url)
		} else {
			done.resume(throwing: ModuleError("ERR_RECORDING", error?.localizedDescription ?? "The recording failed"))
		}
		DispatchQueue.main.async(execute: finished)
	}
}
