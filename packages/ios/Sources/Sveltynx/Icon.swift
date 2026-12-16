import Lynx
import UIKit

/// A line icon on a 24 by 24 grid. It is drawn here, as Android does, so that it needs no `<svg>`.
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
		view().stroke = requestReset ? .black : (color ?? .black)
	}
}

final class IconView: UIView {
	private static let grid: CGFloat = 24
	private let shape = CAShapeLayer()

	var path: CGPath? { didSet { update() } }
	var stroke: UIColor = .black { didSet { shape.strokeColor = stroke.cgColor } }

	override init(frame: CGRect) {
		super.init(frame: frame)
		shape.fillColor = nil
		shape.strokeColor = stroke.cgColor
		shape.lineWidth = 2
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
		let scale = CGAffineTransform(scaleX: bounds.width / Self.grid, y: bounds.height / Self.grid)
		shape.setAffineTransform(.identity)
		shape.path = path.flatMap { $0.copy(using: [scale]) }
		// The line is 2 on the grid, whatever the size.
		shape.lineWidth = 2 * bounds.width / Self.grid
		CATransaction.commit()
	}
}
