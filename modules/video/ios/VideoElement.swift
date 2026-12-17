import AVKit
import Lynx
import Sveltynx
import UIKit

/// The phone's half of `<VideoView>`. iOS has one kind of surface, so `native-video-surface` is the
/// same element.
final class VideoElement: LynxUI<VideoBox> {
	private var key = 0

	override func createView() -> VideoBox? { VideoBox() }

	@objc(__lynx_prop_config__video_player)
	class func playerConfig() -> [String] { ["player", "setPlayer", "int"] }

	@objc(__lynx_prop_config__video_native_controls)
	class func controlsConfig() -> [String] { ["native-controls", "setNativeControls", "BOOL"] }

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
final class VideoBox: UIView {
	let controller = AVPlayerViewController()
	private var ready: NSKeyValueObservation?

	init() {
		super.init(frame: .zero)
		clipsToBounds = true
		controller.view.frame = bounds
		controller.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
		controller.view.backgroundColor = .black
		addSubview(controller.view)
	}

	required init?(coder: NSCoder) { nil }

	func show(_ player: VideoPlayer?, firstFrame: @escaping () -> Void) {
		controller.player = player?.player
		ready = controller.observe(\.isReadyForDisplay, options: [.initial, .new]) { controller, _ in
			if controller.isReadyForDisplay { DispatchQueue.main.async(execute: firstFrame) }
		}
	}
}
