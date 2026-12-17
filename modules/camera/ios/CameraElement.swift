import Lynx
import Sveltynx
import UIKit

/// The phone's half of `<CameraView>`. Its state is in the view.
final class CameraElement: LynxUI<CameraPreview> {
	override func createView() -> CameraPreview? {
		let view = CameraPreview()
		view.send = { [weak self] event, detail in self?.send(event, detail) }
		return view
	}

	@objc(__lynx_prop_config__camera_facing)
	class func facingConfig() -> [String] { ["facing", "setFacing", "NSString*"] }

	@objc(__lynx_prop_config__camera_active)
	class func activeConfig() -> [String] { ["active", "setActive", "BOOL"] }

	@objc(__lynx_prop_config__camera_torch)
	class func torchConfig() -> [String] { ["torch", "setTorch", "BOOL"] }

	@objc(__lynx_prop_config__camera_barcode_types)
	class func typesConfig() -> [String] { ["barcode-types", "setTypes", "NSString*"] }

	@objc(__lynx_prop_config__camera_zoom)
	class func zoomConfig() -> [String] { ["zoom", "setZoom", "double"] }

	@objc(__lynx_prop_config__camera_flash)
	class func flashConfig() -> [String] { ["flash", "setFlash", "NSString*"] }

	@objc(__lynx_prop_config__camera_mode)
	class func modeConfig() -> [String] { ["mode", "setMode", "NSString*"] }

	@objc(__lynx_prop_config__camera_video_quality)
	class func qualityConfig() -> [String] { ["video-quality", "setVideoQuality", "NSString*"] }

	@objc(__lynx_prop_config__camera_mute)
	class func muteConfig() -> [String] { ["mute", "setMute", "BOOL"] }

	@objc(__lynx_prop_config__camera_frame_processor)
	class func processorConfig() -> [String] { ["frame-processor", "setProcessor", "NSString*"] }

	@objc(setZoom:requestReset:)
	func setZoom(_ zoom: Double, requestReset: Bool) {
		view().zoom = requestReset ? 0 : zoom
		view().needsUpdate()
	}

	@objc(setFlash:requestReset:)
	func setFlash(_ flash: String?, requestReset: Bool) {
		view().flash = requestReset ? "off" : flash ?? "off"
	}

	@objc(setMode:requestReset:)
	func setMode(_ mode: String?, requestReset: Bool) {
		view().mode = requestReset ? "picture" : mode ?? "picture"
		view().needsUpdate()
	}

	@objc(setVideoQuality:requestReset:)
	func setVideoQuality(_ quality: String?, requestReset: Bool) {
		view().videoQuality = requestReset ? nil : quality
		view().needsUpdate()
	}

	@objc(setMute:requestReset:)
	func setMute(_ mute: Bool, requestReset: Bool) {
		view().isMuted = mute && !requestReset
		view().needsUpdate()
	}

	@objc(setProcessor:requestReset:)
	func setProcessor(_ name: String?, requestReset: Bool) {
		view().processor = requestReset || name?.isEmpty != false ? nil : name
		view().needsUpdate()
	}

	@objc(setFacing:requestReset:)
	func setFacing(_ facing: String?, requestReset: Bool) {
		view().isFront = !requestReset && facing == "front"
		view().needsUpdate()
	}

	@objc(setActive:requestReset:)
	func setActive(_ active: Bool, requestReset: Bool) {
		view().isActive = active || requestReset
		view().needsUpdate()
	}

	@objc(setTorch:requestReset:)
	func setTorch(_ torch: Bool, requestReset: Bool) {
		view().hasTorch = torch && !requestReset
		view().needsUpdate()
	}

	/// Their names, with commas. Nil if nobody listens.
	@objc(setTypes:requestReset:)
	func setTypes(_ types: String?, requestReset: Bool) {
		view().types = requestReset ? nil : types.map { Set($0.split(separator: ",").map(String.init)) }
		view().needsUpdate()
	}
}
