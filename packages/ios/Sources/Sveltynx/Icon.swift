import Lynx
import UIKit

/// `<Icon>`, a line icon on a 24 by 24 grid, and `<Shape>`, a path on a grid of its own that stretches
/// to its box. They are drawn here, as Android does, so that they need no `<svg>`.
final class Icon: LynxUI<IconView> {
	override func createView() -> IconView? { IconView() }

	@objc(__lynx_prop_config__icon_path)
	class func pathConfig() -> [String] { ["path", "setPath", "NSString*"] }

	@objc(__lynx_prop_config__icon_color)
	class func colorConfig() -> [String] { ["color", "setColor", "UIColor*"] }

	@objc(setPath:requestReset:)
	func setPath(_ data: String?, requestReset: Bool) {
		view().path = requestReset ? nil : data.flatMap(SVGPath.parse)
	}

	@objc(setColor:requestReset:)
	func setColor(_ color: UIColor?, requestReset: Bool) {
		view().color = requestReset ? .black : (color ?? .black)
	}

	@objc(__lynx_prop_config__icon_grid_width)
	class func gridWidthConfig() -> [String] { ["grid-width", "setGridWidth", "CGFloat"] }

	@objc(__lynx_prop_config__icon_grid_height)
	class func gridHeightConfig() -> [String] { ["grid-height", "setGridHeight", "CGFloat"] }

	@objc(__lynx_prop_config__icon_line)
	class func lineConfig() -> [String] { ["line", "setLine", "CGFloat"] }

	@objc(__lynx_prop_config__icon_filled)
	class func filledConfig() -> [String] { ["filled", "setFilled", "BOOL"] }

	@objc(setGridWidth:requestReset:)
	func setGridWidth(_ width: CGFloat, requestReset: Bool) {
		view().grid.width = requestReset || width <= 0 ? IconView.icon : width
	}

	@objc(setGridHeight:requestReset:)
	func setGridHeight(_ height: CGFloat, requestReset: Bool) {
		view().grid.height = requestReset || height <= 0 ? IconView.icon : height
	}

	/// The line's width in points. 0 is an icon's.
	@objc(setLine:requestReset:)
	func setLine(_ width: CGFloat, requestReset: Bool) {
		view().line = requestReset || width <= 0 ? nil : width
	}

	@objc(setFilled:requestReset:)
	func setFilled(_ filled: Bool, requestReset: Bool) {
		view().isFilled = !requestReset && filled
	}
}

final class IconView: UIView {
	static let icon: CGFloat = 24
	private let shape = CAShapeLayer()

	var path: CGPath? { didSet { update() } }
	var color: UIColor = .black { didSet { update() } }
	var grid = CGSize(width: IconView.icon, height: IconView.icon) { didSet { update() } }
	var line: CGFloat? { didSet { update() } }
	var isFilled = false { didSet { update() } }

	/// An icon for UIKit's own controls, which give it their color.
	static func image(of path: CGPath) -> UIImage {
		UIGraphicsImageRenderer(size: CGSize(width: icon, height: icon)).image { drawing in
			let context = drawing.cgContext
			context.addPath(path)
			context.setLineWidth(2)
			context.setLineCap(.round)
			context.setLineJoin(.round)
			context.strokePath()
		}.withRenderingMode(.alwaysTemplate)
	}

	override init(frame: CGRect) {
		super.init(frame: frame)
		shape.lineCap = .round
		shape.lineJoin = .round
		layer.addSublayer(shape)
	}

	required init?(coder: NSCoder) { nil }

	override func layoutSubviews() {
		super.layoutSubviews()
		update()
	}

	private func update() {
		CATransaction.begin()
		CATransaction.setDisableActions(true)
		shape.frame = bounds
		let scale = CGAffineTransform(scaleX: bounds.width / grid.width, y: bounds.height / grid.height)
		shape.setAffineTransform(.identity)
		shape.path = path.flatMap { $0.copy(using: [scale]) }
		shape.fillColor = isFilled ? color.cgColor : nil
		shape.strokeColor = isFilled ? nil : color.cgColor
		// An icon's line is 2 on the grid, whatever the size.
		shape.lineWidth = line ?? 2 * bounds.width / grid.width
		CATransaction.commit()
	}
}
