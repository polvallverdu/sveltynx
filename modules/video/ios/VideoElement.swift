import AVKit
import Lynx
import Sveltynx
import UIKit

/// The phone's half of `<VideoView>`. iOS has one kind of surface, so `native-video-surface` is the
/// same element.
final class VideoElement: LynxUI<VideoBox> {
	private var key = 0

	override func createView() -> VideoBox? {
		let box = VideoBox()
		box.send = { [weak self] event in self?.send(event, [:]) }
		return box
	}

	@objc(__lynx_prop_config__video_player)
	class func playerConfig() -> [String] { ["player", "setPlayer", "int"] }

	@objc(__lynx_prop_config__video_native_controls)
	class func controlsConfig() -> [String] { ["native-controls", "setNativeControls", "BOOL"] }

	@objc(__lynx_prop_config__video_allows_picture_in_picture)
	class func allowsConfig() -> [String] { ["allows-picture-in-picture", "setAllows", "BOOL"] }

	@objc(__lynx_prop_config__video_starts_picture_in_picture_automatically)
	class func startsConfig() -> [String] { ["starts-picture-in-picture-automatically", "setStarts", "BOOL"] }

	@objc(setAllows:requestReset:)
	func setAllows(_ allows: Bool, requestReset: Bool) {
		view().controller.allowsPictureInPicturePlayback = requestReset || allows
	}

	@objc(setStarts:requestReset:)
	func setStarts(_ starts: Bool, requestReset: Bool) {
		view().controller.canStartPictureInPictureAutomaticallyFromInline = !requestReset && starts
	}

	/// AVPlayerViewController has no public way in and out of full screen, so this is the one Expo
	/// uses too. If Apple takes it away, it does nothing.
	func fullscreen(_ enter: Bool) {
		let name = enter ? "enterFullScreenAnimated:completionHandler:" : "exitFullScreenAnimated:completionHandler:"
		let selector = NSSelectorFromString(name)
		let controller = view().controller
		guard controller.responds(to: selector), let method = controller.method(for: selector) else { return }
		// `perform` gives only objects, and this wants a plain BOOL.
		typealias Call = @convention(c) (AVPlayerViewController, Selector, ObjCBool, (() -> Void)?) -> Void
		unsafeBitCast(method, to: Call.self)(controller, selector, true, nil)
	}

	/// The controls have the button. Only that button starts it on iOS for now.
	func pictureInPicture(_ start: Bool) throws {
		if start {
			throw ModuleError("ERR_PIP_UNSUPPORTED", "On iOS, picture in picture starts from the button of the controls")
		}
	}

	@objc(__lynx_prop_config__video_content_fit)
	class func fitConfig() -> [String] { ["content-fit", "setContentFit", "NSString*"] }

	@objc(setPlayer:requestReset:)
	func setPlayer(_ key: Int, requestReset: Bool) {
		self.key = requestReset ? 0 : key
		let found = (module("Video") as? VideoModule)?.player(self.key)
		view().show(found) { [weak self] in self?.send("firstframerender", [:]) }
	}

	@objc(setNativeControls:requestReset:)
	func setNativeControls(_ shown: Bool, requestReset: Bool) {
		view().controller.showsPlaybackControls = requestReset || shown
		// Its button, for text in a paused picture, would stay there without the others.
		if #available(iOS 16, *) { view().controller.allowsVideoFrameAnalysis = requestReset || shown }
	}

	@objc(setContentFit:requestReset:)
	func setContentFit(_ fit: String?, requestReset: Bool) {
		view().controller.videoGravity =
			switch requestReset ? nil : fit {
			case "cover": .resizeAspectFill
			case "fill": .resize
			default: .resizeAspect
			}
	}
}

/// Lynx draws CSS backgrounds on the outer view, so the picture is in a child: the view of an
/// AVPlayerViewController, which also draws the controls and the subtitles.
final class VideoBox: UIView, AVPlayerViewControllerDelegate {
	let controller = AVPlayerViewController()
	var send: (String) -> Void = { _ in }
	private weak var shown: VideoPlayer?
	/// The line of a file of subtitles, drawn as AVKit draws those in the film.
	private let cue = UILabel()
	private var ready: NSKeyValueObservation?

	init() {
		super.init(frame: .zero)
		clipsToBounds = true
		controller.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
		controller.view.backgroundColor = .black
		controller.delegate = self
		cue.isHidden = true
		cue.numberOfLines = 0
		cue.textAlignment = .center
		cue.textColor = .white
		cue.font = .preferredFont(forTextStyle: .body)
		cue.adjustsFontForContentSizeCategory = true
		cue.backgroundColor = UIColor.black.withAlphaComponent(0.6)
		cue.translatesAutoresizingMaskIntoConstraints = false
		controller.contentOverlayView?.addSubview(cue)
		if let overlay = controller.contentOverlayView {
			NSLayoutConstraint.activate([
				cue.centerXAnchor.constraint(equalTo: overlay.centerXAnchor),
				cue.bottomAnchor.constraint(equalTo: overlay.bottomAnchor, constant: -16),
				cue.widthAnchor.constraint(lessThanOrEqualTo: overlay.widthAnchor, constant: -32),
			])
		}
	}

	deinit { leave() }

	/// UIKit ends an app that shows a controller's view outside its parent's, and AVKit then has no
	/// full screen. So it joins the page's controller, once there is one, before its view shows.
	override func didMoveToWindow() {
		super.didMoveToWindow()
		// In full screen the page may leave the window, and comes back.
		guard window != nil else { return }
		var next: UIResponder? = self.next
		while let responder = next, !(responder is UIViewController) { next = responder.next }
		guard let page = next as? UIViewController, controller.parent !== page else { return }
		leave()
		page.addChild(controller)
		controller.view.frame = bounds
		addSubview(controller.view)
		controller.didMove(toParent: page)
	}

	/// The page's controller would keep it for as long as the page is there.
	private func leave() {
		guard controller.parent != nil else { return }
		controller.willMove(toParent: nil)
		controller.view.removeFromSuperview()
		controller.removeFromParent()
	}

	func playerViewController(
		_ controller: AVPlayerViewController,
		willBeginFullScreenPresentationWithAnimationCoordinator coordinator: UIViewControllerTransitionCoordinator
	) {
		send("fullscreenenter")
		coordinator.animate(alongsideTransition: nil) { [weak self] _ in self?.sayShown() }
	}

	func playerViewController(
		_ controller: AVPlayerViewController,
		willEndFullScreenPresentationWithAnimationCoordinator coordinator: UIViewControllerTransitionCoordinator
	) {
		// The film plays on, as the user expects of a film that left full screen.
		coordinator.animate(alongsideTransition: nil) { [weak self] _ in
			self?.send("fullscreenexit")
			self?.sayShown()
		}
	}

	/// The same layer moves in and out of full screen with its picture, so AVKit tells of no new one.
	private func sayShown() {
		if controller.isReadyForDisplay { send("firstframerender") }
	}

	func playerViewControllerDidStartPictureInPicture(_ controller: AVPlayerViewController) {
		send("pictureinpicturestart")
	}

	func playerViewControllerDidStopPictureInPicture(_ controller: AVPlayerViewController) {
		send("pictureinpicturestop")
	}

	required init?(coder: NSCoder) { nil }

	func show(_ player: VideoPlayer?, firstFrame: @escaping () -> Void) {
		shown?.onCue = nil
		shown = player
		controller.player = player?.player
		player?.onCue = { [weak self] text in
			self?.cue.text = text
			self?.cue.isHidden = text == nil
		}
		ready = controller.observe(\.isReadyForDisplay, options: [.initial, .new]) { controller, _ in
			if controller.isReadyForDisplay { DispatchQueue.main.async(execute: firstFrame) }
		}
	}
}
