import AVFoundation
import UIKit

/// Shows the camera while it is in sight, and reads codes with Apple's reader, which runs away from
/// the main thread and drops the pictures it has no time for.
final class CameraPreview: UIView, AVCaptureMetadataOutputObjectsDelegate {
	var isFront = false
	var isActive = true
	var hasTorch = false
	/// What to look for. Nil to look for nothing.
	var types: Set<String>?
	var send: (String, [String: Any]) -> Void = { _, _ in }

	/// What cannot change while the camera runs.
	private struct Setup: Equatable {
		let isFront: Bool
		let types: Set<String>?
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
		let wanted = isInSight && isActive ? Setup(isFront: isFront, types: types) : nil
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
		guard
			let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: wanted.isFront ? .front : .back)
		else { return fail("This phone has no \(wanted.isFront ? "front" : "back") camera") }
		running = wanted
		self.device = device
		sightings = Sightings()
		let session = session
		queue.async { [weak self] in
			do {
				session.beginConfiguration()
				session.sessionPreset = .high
				let input = try AVCaptureDeviceInput(device: device)
				guard session.canAddInput(input) else { throw ModuleFailure("The camera cannot be opened") }
				session.addInput(input)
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
		running = nil
		device = nil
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

	/// The picture turns with the phone.
	private func turn() {
		guard let connection = preview.connection, connection.isVideoOrientationSupported else { return }
		switch window?.windowScene?.interfaceOrientation {
		case .landscapeLeft: connection.videoOrientation = .landscapeLeft
		case .landscapeRight: connection.videoOrientation = .landscapeRight
		case .portraitUpsideDown: connection.videoOrientation = .portraitUpsideDown
		default: connection.videoOrientation = .portrait
		}
	}

	private func light() {
		guard let device, device.hasTorch, running != nil else { return }
		let mode: AVCaptureDevice.TorchMode = hasTorch ? .on : .off
		queue.async {
			guard device.torchMode != mode, (try? device.lockForConfiguration()) != nil else { return }
			device.torchMode = mode
			device.unlockForConfiguration()
		}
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
