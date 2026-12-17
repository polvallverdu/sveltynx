import Lynx
import Sveltynx
import UIKit

/// A box in one color. The app's checks of elements from modules use it.
final class BoxElement: LynxUI<BoxView> {
	override func createView() -> BoxView? { BoxView() }

	@objc(__lynx_prop_config__echo_box_fill)
	class func fillConfig() -> [String] { ["fill", "setFill", "NSString*"] }

	@objc(setFill:requestReset:)
	func setFill(_ color: String?, requestReset: Bool) {
		view().fill.backgroundColor = requestReset ? nil : color.flatMap(Self.parse)
	}

	func paint(_ text: String) throws {
		guard let color = Self.parse(text) else { throw ModuleError("ERR_COLOR", "\(text) is not a color") }
		view().fill.backgroundColor = color
		send("painted", ["color": text])
	}

	/// The color that is drawn in its middle.
	func look() -> String {
		let view = view()
		var pixel = [UInt8](repeating: 0, count: 4)
		let context = CGContext(
			data: &pixel, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(),
			bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
		context?.translateBy(x: -view.bounds.midX, y: -view.bounds.midY)
		if let context { view.layer.render(in: context) }
		return String(format: "#%02x%02x%02x", pixel[0], pixel[1], pixel[2])
	}

	private static func parse(_ text: String) -> UIColor? {
		guard text.hasPrefix("#"), text.count == 7, let value = Int(text.dropFirst(), radix: 16) else { return nil }
		return UIColor(
			red: CGFloat(value >> 16) / 255, green: CGFloat(value >> 8 & 255) / 255, blue: CGFloat(value & 255) / 255,
			alpha: 1)
	}
}

final class BoxView: UIView {
	// Lynx draws CSS backgrounds on the outer view.
	let fill = UIView()

	init() {
		super.init(frame: .zero)
		fill.frame = bounds
		fill.autoresizingMask = [.flexibleWidth, .flexibleHeight]
		fill.isUserInteractionEnabled = false
		addSubview(fill)
	}

	required init?(coder: NSCoder) { nil }
}
