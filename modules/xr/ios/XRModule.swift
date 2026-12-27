import AVFoundation
import ImageIO
import SceneKit
import Sveltynx
import UIKit

/// iOS has no immersive space, so a picture or a film is shown over the screen, on the inside of a
/// sphere that the user looks around in by dragging and zooms by pinching. Run in the iOS Simulator,
/// not yet on an iPhone.
final class XRModule: NativeModule {
	private var shown: (token: Int, screen: LookAroundController)?
	/// The token of the last open, while its picture is still being read.
	private var latest = 0
	/// The highest token that was closed. An async function starts later than a `close` that came after it.
	private var closed = 0

	override func define() {
		function("isSupported") { _ in false }
		function("isImmersive") { [unowned self] _ in shown != nil }
		// `<Panel>` asks before it is drawn. Its children stay on the page.
		function("hasPanels") { _ in false }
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
			guard await start(token) else { return nil }
			try await show(token, .film(player, object), projection, stereo)
			return nil
		}
		asyncFunction("openImage") { [unowned self] args in
			let token = try args.int(0)
			guard await start(token) else { return nil }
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
				closed = max(closed, token)
				if latest == token { latest = 0 }
				guard let shown, shown.token == token else { return }
				self.shown = nil
				shown.screen.leave(animated: true)
			}
			return nil
		}
	}

	/// Whether it may open: not if it was closed, or a newer one opened, before it got here.
	@MainActor private func start(_ token: Int) -> Bool {
		guard token > closed, token > latest else { return false }
		latest = token
		return true
	}

	@MainActor private func show(_ token: Int, _ content: LookAroundController.Content, _ projection: String, _ stereo: String) throws {
		guard latest == token else { return }
		guard controller != nil else { throw ModuleError("ERR_XR_OPEN", "There is no screen to show it on") }
		let before = shown
		let screen = LookAroundController(content: content)
		screen.show(projection: projection, stereo: stereo)
		screen.onClose = { [weak self] in
			guard let self, shown?.token == token else { return }
			shown = nil
			emit("closed", ["token": token, "error": NSNull()])
		}
		shown = (token, screen)
		if let before {
			before.screen.leave(animated: false) { [weak self] in self?.present(screen) }
		} else {
			present(screen)
		}
	}

	/// UIKit presents nothing from a controller while what it presented still leaves, so it waits for that.
	@MainActor private func present(_ screen: LookAroundController) {
		// Closed, or another opened, in the meantime.
		guard shown?.screen === screen, let controller else { return }
		if let coordinator = controller.presentedViewController?.transitionCoordinator {
			coordinator.animate(alongsideTransition: nil) { [weak self] _ in
				DispatchQueue.main.async { self?.present(screen) }
			}
		} else {
			controller.present(screen, animated: true)
		}
	}

	/// Read at most 4096 pixels on a side, so an 8K picture takes 32 MB and not 128.
	static func load(_ name: String) async throws -> CGImage {
		let address = currentAddress(name)
		let data: Data
		if address.hasPrefix("http://") || address.hasPrefix("https://"), let url = URL(string: address) {
			let (body, response) = try await URLSession.shared.data(from: url)
			if let status = (response as? HTTPURLResponse)?.statusCode, !(200...299).contains(status) {
				throw ModuleError("ERR_XR_PICTURE", "The server answered \(status) for \(address)")
			}
			data = body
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
		DispatchQueue.main.async { [shown] in shown?.screen.leave(animated: false) }
		shown = nil
	}
}

/// The picture on the inside of a sphere, of half a sphere for 180°, or on a plane for flat.
final class LookAroundController: UIViewController {
	enum Content {
		/// The AVPlayer, and the object of `@sveltynx/video` that it belongs to.
		case film(AVPlayer, SharedObject)
		case picture(CGImage)
	}

	private let content: Content
	private let scene = SCNScene()
	private let camera = SCNNode()
	private let lens = SCNCamera()
	private let picture = SCNNode()
	private var yaw: Float = 0
	private var pitch: Float = 0
	/// In degrees, across the shorter side, so that a phone held upright is not zoomed in.
	private var field: CGFloat = 75
	private var projection = "flat"
	private var stereo = "mono"
	/// Width by height of a flat picture, of one eye.
	private var aspect: CGFloat = 16 / 9
	private var observations: [NSKeyValueObservation] = []
	/// The user closed it, or its film is gone.
	var onClose: (() -> Void)?

	init(content: Content) {
		self.content = content
		super.init(nibName: nil, bundle: nil)
		modalPresentationStyle = .fullScreen
	}

	@available(*, unavailable)
	required init?(coder: NSCoder) { fatalError() }

	override var prefersStatusBarHidden: Bool { true }
	override var prefersHomeIndicatorAutoHidden: Bool { true }

	override func viewDidLoad() {
		super.viewDidLoad()
		view.backgroundColor = .black
		let scenery = SCNView(frame: view.bounds)
		scenery.autoresizingMask = [.flexibleWidth, .flexibleHeight]
		scenery.scene = scene
		scenery.backgroundColor = .black
		// A film has a new picture all the time. A still one is drawn again when the camera moves.
		if case .film = content { scenery.rendersContinuously = true }
		scenery.isAccessibilityElement = true
		scenery.accessibilityLabel = "Drag to look around"
		lens.zNear = 0.1
		lens.zFar = 100
		camera.camera = lens
		scene.rootNode.addChildNode(camera)
		scene.rootNode.addChildNode(picture)
		scenery.pointOfView = camera
		view.addSubview(scenery)
		let pan = UIPanGestureRecognizer(target: self, action: #selector(pan))
		pan.maximumNumberOfTouches = 1
		scenery.addGestureRecognizer(pan)
		scenery.addGestureRecognizer(UIPinchGestureRecognizer(target: self, action: #selector(pinch)))

		// White on dark, to be seen on any picture.
		var look = UIButton.Configuration.filled()
		look.image = UIImage(systemName: "xmark", withConfiguration: UIImage.SymbolConfiguration(pointSize: 16, weight: .semibold))
		look.baseForegroundColor = .white
		look.baseBackgroundColor = UIColor.black.withAlphaComponent(0.6)
		look.cornerStyle = .capsule
		let close = UIButton(configuration: look)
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
		if case let .film(player, object) = content { watch(player, object) }
	}

	private func watch(_ player: AVPlayer, _ object: SharedObject) {
		// A film that has not loaded has no size yet, and another film may have another one.
		observations.append(
			player.observe(\.currentItem?.presentationSize) { [weak self] _, _ in
				DispatchQueue.main.async { self?.sized() }
			})
		// SceneKit keeps to the film that the player had when it got it.
		observations.append(
			player.observe(\.currentItem?.status) { [weak self] _, _ in
				DispatchQueue.main.async { self?.fill() }
			})
		// JavaScript let the player go, so there is no film to show.
		observations.append(
			player.observe(\.currentItem) { [weak self] player, _ in
				DispatchQueue.main.async {
					if player.currentItem == nil, !object.isShared { self?.closeTapped() }
				}
			})
	}

	override func viewDidLayoutSubviews() {
		super.viewDidLayoutSubviews()
		aim()
	}

	/// The escape gesture of VoiceOver closes it too.
	override func accessibilityPerformEscape() -> Bool {
		closeTapped()
		return true
	}

	@objc private func closeTapped() {
		guard !isBeingDismissed else { return }
		leave(animated: true) { [onClose] in onClose?() }
	}

	/// UIKit does not dismiss a screen that is still coming, so it waits until that is there.
	func leave(animated: Bool, then done: @escaping () -> Void = {}) {
		if isBeingPresented, let coordinator = transitionCoordinator {
			coordinator.animate(alongsideTransition: nil) { _ in
				DispatchQueue.main.async { self.leave(animated: animated, then: done) }
			}
		} else if presentingViewController != nil, !isBeingDismissed {
			dismiss(animated: animated, completion: done)
		} else {
			done()
		}
	}

	func show(projection: String, stereo: String) {
		loadViewIfNeeded()
		self.projection = projection
		self.stereo = stereo
		let material = SCNMaterial()
		material.lightingModel = .constant
		material.isDoubleSided = true
		material.diffuse.wrapS = .clamp
		material.diffuse.wrapT = .clamp
		material.diffuse.mipFilter = .none
		// The left eye's part of the frame. The other one is on no point of the mesh.
		let eye = CGSize(width: stereo == "side-by-side" ? 0.5 : 1, height: stereo == "top-bottom" ? 0.5 : 1)
		let geometry =
			switch projection {
			case "180": Self.mesh(columns: 64, rows: 64, eye: eye) { Self.direction(across: .pi, $0, $1) }
			case "360": Self.mesh(columns: 128, rows: 64, eye: eye) { Self.direction(across: 2 * .pi, $0, $1) }
			// 1 high and 1 wide, which `sized` makes as wide as the picture is.
			default: Self.mesh(columns: 1, rows: 1, eye: eye) { SCNVector3($0 - 0.5, 0.5 - $1, -1) }
			}
		geometry.materials = [material]
		picture.geometry = geometry
		fill()
		sized()
		turn(yaw, pitch)
	}

	/// Puts the picture on the mesh. A film that has not loaded is black, where SceneKit would draw white.
	private func fill() {
		guard let paint = picture.geometry?.firstMaterial?.diffuse else { return }
		switch content {
		case let .film(player, _):
			paint.contents = UIColor.black
			if player.currentItem?.status == .readyToPlay { paint.contents = player }
		case let .picture(image): paint.contents = image
		}
	}

	/// Where a point of an equirectangular picture is, seen from its middle. The picture's middle is in front.
	private static func direction(across: Float, _ u: Float, _ v: Float) -> SCNVector3 {
		let longitude = (u - 0.5) * across
		let latitude = (0.5 - v) * .pi
		return SCNVector3(10 * sin(longitude) * cos(latitude), 10 * sin(latitude), -10 * cos(longitude) * cos(latitude))
	}

	/// A grid over one eye's part of the frame. `place` says where each point is, with u to the right and v down.
	private static func mesh(
		columns: Int, rows: Int, eye: CGSize, _ place: (_ u: Float, _ v: Float) -> SCNVector3
	) -> SCNGeometry {
		var points: [SCNVector3] = []
		var frame: [CGPoint] = []
		var corners: [Int32] = []
		for row in 0...rows {
			for column in 0...columns {
				let u = Float(column) / Float(columns)
				let v = Float(row) / Float(rows)
				points.append(place(u, v))
				frame.append(CGPoint(x: CGFloat(u) * eye.width, y: CGFloat(v) * eye.height))
				guard row < rows, column < columns else { continue }
				let here = Int32(row * (columns + 1) + column)
				let below = here + Int32(columns + 1)
				corners += [here, below, here + 1, here + 1, below, below + 1]
			}
		}
		return SCNGeometry(
			sources: [SCNGeometrySource(vertices: points), SCNGeometrySource(textureCoordinates: frame)],
			elements: [SCNGeometryElement(indices: corners, primitiveType: .triangles)])
	}

	/// The size of the picture became known, or the way it is shown changed.
	private func sized() {
		var size: CGSize
		switch content {
		case let .film(player, _): size = player.currentItem?.presentationSize ?? .zero
		case let .picture(image): size = CGSize(width: image.width, height: image.height)
		}
		if stereo == "side-by-side" { size.width /= 2 }
		if stereo == "top-bottom" { size.height /= 2 }
		aspect = size.width > 0 && size.height > 0 ? size.width / size.height : 16 / 9
		picture.scale = projection == "flat" ? SCNVector3(Float(aspect), 1, 1) : SCNVector3(1, 1, 1)
		aim()
	}

	/// Fits the camera to the screen. A flat picture is shown whole: its longer side fills the screen.
	private func aim() {
		let bounds = view.bounds
		guard bounds.width > 0, bounds.height > 0 else { return }
		lens.usesOrthographicProjection = projection == "flat"
		if projection == "flat" {
			lens.projectionDirection = .vertical
			lens.orthographicScale = Double(max(1, aspect / (bounds.width / bounds.height)) / 2)
		} else {
			lens.projectionDirection = bounds.width < bounds.height ? .horizontal : .vertical
			lens.fieldOfView = field
		}
	}

	/// Up to straight up and down, and within the half of a 180° picture.
	private func turn(_ yaw: Float, _ pitch: Float) {
		let isFlat = projection == "flat"
		let half = Float.pi / 2
		self.yaw = isFlat ? 0 : projection == "180" ? max(-half, min(half, yaw)) : yaw.remainder(dividingBy: 2 * .pi)
		self.pitch = isFlat ? 0 : max(-half + 0.01, min(half - 0.01, pitch))
		camera.eulerAngles = SCNVector3(self.pitch, self.yaw, 0)
	}

	@objc private func pan(_ gesture: UIPanGestureRecognizer) {
		let moved = gesture.translation(in: view)
		gesture.setTranslation(.zero, in: view)
		let perPoint = Float(field) * .pi / 180 / Float(min(view.bounds.width, view.bounds.height))
		// The picture follows the finger.
		turn(yaw + Float(moved.x) * perPoint, pitch + Float(moved.y) * perPoint)
	}

	@objc private func pinch(_ gesture: UIPinchGestureRecognizer) {
		field = max(30, min(110, field / gesture.scale))
		gesture.scale = 1
		aim()
	}
}
