import AVFoundation
import ImageIO
import SceneKit
import Sveltynx
import UIKit

/// iOS has no immersive space, so a picture or a film is shown over the screen, on the inside of a
/// sphere that the user looks around in by dragging and zooms by pinching. Not yet run on a device.
final class XRModule: NativeModule {
	private var shown: (token: Int, screen: LookAroundController)?
	/// The token of the last open, while its picture is still being read.
	private var latest = 0

	override func define() {
		function("isSupported") { _ in false }
		function("isImmersive") { [unowned self] _ in shown != nil }
		asyncFunction("openVideo") { [unowned self] args in
			let token = try args.int(0)
			let object = try args.sharedObject(1, SharedObject.self)
			// The player of `@sveltynx/video`, which this package does not link: its AVPlayer is found by
			// looking into it. An AVPlayer can draw in several places at once, so the page keeps its picture.
			guard let player = Mirror(reflecting: object).children.lazy.compactMap({ $0.value as? AVPlayer }).first else {
				throw ModuleError("ERR_XR_PLAYER", "That is not a player of @sveltynx/video")
			}
			let projection = try args.stringOrNil(2) ?? "flat"
			let stereo = try args.stringOrNil(3) ?? "mono"
			await MainActor.run { latest = token }
			try await show(token, .film(player), projection, stereo)
			return nil
		}
		asyncFunction("openImage") { [unowned self] args in
			let token = try args.int(0)
			await MainActor.run { latest = token }
			let image = try await Self.load(try args.string(1))
			guard await MainActor.run(body: { latest == token }) else { return nil }
			try await show(token, .picture(image), try args.stringOrNil(2) ?? "flat", try args.stringOrNil(3) ?? "mono")
			return nil
		}
		function("update") { [unowned self] args in
			let token = try args.int(0)
			let projection = try args.stringOrNil(1) ?? "flat"
			let stereo = try args.stringOrNil(2) ?? "mono"
			DispatchQueue.main.async { [weak self] in
				guard let shown = self?.shown, shown.token == token else { return }
				shown.screen.show(projection: projection, stereo: stereo)
			}
			return nil
		}
		function("close") { [unowned self] args in
			let token = try args.int(0)
			DispatchQueue.main.async { [weak self] in
				guard let self else { return }
				if latest == token { latest = 0 }
				guard let shown, shown.token == token else { return }
				self.shown = nil
				shown.screen.dismiss(animated: true)
			}
			return nil
		}
	}

	@MainActor private func show(_ token: Int, _ content: LookAroundController.Content, _ projection: String, _ stereo: String) throws {
		guard let controller else { throw ModuleError("ERR_XR_OPEN", "There is no screen to show it on") }
		if let before = shown {
			shown = nil
			before.screen.dismiss(animated: false)
		}
		let screen = LookAroundController(content: content)
		screen.show(projection: projection, stereo: stereo)
		screen.onClose = { [weak self] in
			guard let self, shown?.token == token else { return }
			shown = nil
			emit("closed", ["token": token, "error": NSNull()])
		}
		shown = (token, screen)
		controller.present(screen, animated: true)
	}

	/// Read at most 4096 pixels on a side, so an 8K picture takes 32 MB and not 128.
	static func load(_ address: String) async throws -> CGImage {
		let data: Data
		if address.hasPrefix("http://") || address.hasPrefix("https://"), let url = URL(string: address) {
			data = try await URLSession.shared.data(from: url).0
		} else if let url = URL(string: address), url.isFileURL {
			data = try Data(contentsOf: url)
		} else {
			data = try Data(contentsOf: URL(fileURLWithPath: address))
		}
		guard let source = CGImageSourceCreateWithData(data as CFData, nil),
			let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
				kCGImageSourceCreateThumbnailFromImageAlways: true,
				kCGImageSourceCreateThumbnailWithTransform: true,
				kCGImageSourceThumbnailMaxPixelSize: 4096,
			] as CFDictionary)
		else { throw ModuleError("ERR_XR_PICTURE", "\(address) is not a picture iOS can read") }
		return image
	}

	override func onDestroy() {
		DispatchQueue.main.async { [shown] in shown?.screen.dismiss(animated: false) }
		shown = nil
	}
}

/// The picture on the inside of a sphere, a hemisphere's worth for 180°, or on a plane for flat.
final class LookAroundController: UIViewController {
	enum Content {
		case film(AVPlayer)
		case picture(CGImage)
	}

	private let content: Content
	private let scene = SCNScene()
	private let camera = SCNNode()
	private let holder = SCNNode()
	private var yaw: Float = 0
	private var pitch: Float = 0
	private var projection = "flat"
	var onClose: (() -> Void)?

	init(content: Content) {
		self.content = content
		super.init(nibName: nil, bundle: nil)
		modalPresentationStyle = .fullScreen
	}

	@available(*, unavailable)
	required init?(coder: NSCoder) { fatalError() }

	override func viewDidLoad() {
		super.viewDidLoad()
		view.backgroundColor = .black
		let scenery = SCNView(frame: view.bounds)
		scenery.autoresizingMask = [.flexibleWidth, .flexibleHeight]
		scenery.scene = scene
		scenery.backgroundColor = .black
		scenery.isPlaying = true
		scenery.accessibilityLabel = "Drag to look around"
		camera.camera = SCNCamera()
		camera.camera?.fieldOfView = 75
		camera.camera?.zFar = 100
		scene.rootNode.addChildNode(camera)
		scene.rootNode.addChildNode(holder)
		scenery.pointOfView = camera
		view.addSubview(scenery)
		scenery.addGestureRecognizer(UIPanGestureRecognizer(target: self, action: #selector(pan)))
		scenery.addGestureRecognizer(UIPinchGestureRecognizer(target: self, action: #selector(pinch)))

		let close = UIButton(type: .close)
		close.accessibilityLabel = "Close"
		close.translatesAutoresizingMaskIntoConstraints = false
		close.addTarget(self, action: #selector(closeTapped), for: .touchUpInside)
		view.addSubview(close)
		NSLayoutConstraint.activate([
			close.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 12),
			close.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -12),
			close.widthAnchor.constraint(equalToConstant: 44),
			close.heightAnchor.constraint(equalToConstant: 44),
		])
	}

	/// The escape gesture of VoiceOver closes it too.
	override func accessibilityPerformEscape() -> Bool {
		closeTapped()
		return true
	}

	@objc private func closeTapped() {
		dismiss(animated: true) { [onClose] in onClose?() }
	}

	func show(projection: String, stereo: String) {
		loadViewIfNeeded()
		self.projection = projection
		holder.childNodes.forEach { $0.removeFromParentNode() }
		let material = SCNMaterial()
		material.lightingModel = .constant
		switch content {
		case let .film(player): material.diffuse.contents = player
		case let .picture(image): material.diffuse.contents = image
		}
		// One eye's part of the frame: the left one.
		var eye = SCNMatrix4Identity
		if stereo == "side-by-side" { eye = SCNMatrix4MakeScale(0.5, 1, 1) }
		if stereo == "top-bottom" { eye = SCNMatrix4MakeScale(1, 0.5, 1) }
		let node: SCNNode
		if projection == "flat" {
			let (width, height) = size()
			let eyeWidth = stereo == "side-by-side" ? width / 2 : width
			let eyeHeight = stereo == "top-bottom" ? height / 2 : height
			let aspect = eyeWidth > 0 && eyeHeight > 0 ? eyeWidth / eyeHeight : 16 / 9
			material.diffuse.contentsTransform = eye
			node = SCNNode(geometry: SCNPlane(width: 3, height: 3 / aspect))
			node.position = SCNVector3(0, 0, -3)
		} else {
			// Seen from inside, so the picture is mirrored back, and the sphere's seam is behind.
			var transform = SCNMatrix4Mult(SCNMatrix4MakeScale(-1, 1, 1), SCNMatrix4MakeTranslation(1, 0, 0))
			if projection == "180" {
				// The picture covers the front half: u from 0.25 to 0.75 of the sphere.
				transform = SCNMatrix4Mult(transform, SCNMatrix4Mult(SCNMatrix4MakeTranslation(-0.25, 0, 0), SCNMatrix4MakeScale(2, 1, 1)))
				material.diffuse.wrapS = .clampToBorder
				material.diffuse.borderColor = UIColor.black
			}
			material.diffuse.contentsTransform = SCNMatrix4Mult(transform, eye)
			material.cullMode = .front
			let sphere = SCNSphere(radius: 10)
			sphere.segmentCount = 96
			node = SCNNode(geometry: sphere)
			node.eulerAngles.y = -.pi / 2
		}
		node.geometry?.materials = [material]
		holder.addChildNode(node)
		yaw = 0
		pitch = 0
		turn()
	}

	private func size() -> (Float, Float) {
		switch content {
		case let .film(player):
			let size = player.currentItem?.presentationSize ?? .zero
			return (Float(size.width), Float(size.height))
		case let .picture(image): return (Float(image.width), Float(image.height))
		}
	}

	private func turn() {
		camera.eulerAngles = SCNVector3(pitch, yaw, 0)
	}

	@objc private func pan(_ gesture: UIPanGestureRecognizer) {
		guard projection != "flat", let field = camera.camera?.fieldOfView else { return }
		let moved = gesture.translation(in: view)
		gesture.setTranslation(.zero, in: view)
		let perPoint = Float(field) * .pi / 180 / Float(view.bounds.height)
		// The picture follows the finger.
		yaw += Float(moved.x) * perPoint
		pitch = max(-.pi / 2 + 0.01, min(.pi / 2 - 0.01, pitch + Float(moved.y) * perPoint))
		if projection == "180" { yaw = max(-.pi / 2, min(.pi / 2, yaw)) }
		turn()
	}

	@objc private func pinch(_ gesture: UIPinchGestureRecognizer) {
		guard let camera = camera.camera else { return }
		camera.fieldOfView = max(30, min(110, camera.fieldOfView / gesture.scale))
		gesture.scale = 1
	}
}
