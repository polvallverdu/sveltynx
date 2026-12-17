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
