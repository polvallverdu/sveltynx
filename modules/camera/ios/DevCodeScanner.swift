#if DEBUG
import AVFoundation
import Sveltynx
import UIKit

@objc(SveltynxCameraDevScanner)
final class DevCodeScanner: UIViewController, SveltynxDevScanner, AVCaptureMetadataOutputObjectsDelegate {
	var onScan: ((String?, String?) -> Void)?
	private let session = AVCaptureSession()
	private let queue = DispatchQueue(label: "dev.sveltynx.camera.dev-scanner")
	private var preview: AVCaptureVideoPreviewLayer?
	private var finished = false

	required init() {
		super.init(nibName: nil, bundle: nil)
		modalPresentationStyle = .fullScreen
	}

	required init?(coder: NSCoder) { nil }

	override func viewDidLoad() {
		super.viewDidLoad()
		view.backgroundColor = .black
		let preview = AVCaptureVideoPreviewLayer(session: session)
		preview.videoGravity = .resizeAspectFill
		view.layer.addSublayer(preview)
		self.preview = preview

		let cancel = UIButton(configuration: .filled(), primaryAction: UIAction { [weak self] _ in self?.finish() })
		cancel.setTitle("Cancel", for: .normal)
		cancel.translatesAutoresizingMaskIntoConstraints = false
		view.addSubview(cancel)
		NSLayoutConstraint.activate([
			cancel.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 12),
			cancel.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -16),
		])
	}

	override func viewDidLayoutSubviews() {
		super.viewDidLayoutSubviews()
		preview?.frame = view.bounds
	}

	override func viewDidAppear(_ animated: Bool) {
		super.viewDidAppear(animated)
		guard let camera = AVCaptureDevice.default(for: .video) else {
			finish(problem: "This device has no camera. Enter the development server address to connect.")
			return
		}
		AVCaptureDevice.requestAccess(for: .video) { [weak self] allowed in
			DispatchQueue.main.async {
				guard let self, !self.finished else { return }
				if allowed { self.start(camera) }
				else { self.finish(problem: "Allow camera access in Settings to scan a QR code.") }
			}
		}
	}

	private func start(_ camera: AVCaptureDevice) {
		let session = session
		queue.async { [weak self] in
			guard let self else { return }
			let output = AVCaptureMetadataOutput()
			guard let input = try? AVCaptureDeviceInput(device: camera), session.canAddInput(input),
				session.canAddOutput(output) else {
				DispatchQueue.main.async { self.finish(problem: "The camera could not start.") }
				return
			}
			session.addInput(input)
			session.addOutput(output)
			guard output.availableMetadataObjectTypes.contains(.qr) else {
				DispatchQueue.main.async { self.finish(problem: "This camera cannot scan QR codes.") }
				return
			}
			output.setMetadataObjectsDelegate(self, queue: .main)
			output.metadataObjectTypes = [.qr]
			session.startRunning()
		}
	}

	func metadataOutput(
		_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection
	) {
		if let text = (objects.first as? AVMetadataMachineReadableCodeObject)?.stringValue { finish(text) }
	}

	private func finish(_ text: String? = nil, problem: String? = nil) {
		guard !finished else { return }
		finished = true
		let session = session
		queue.async { session.stopRunning() }
		let callback = onScan
		dismiss(animated: true) { callback?(text, problem) }
	}
}
#endif
