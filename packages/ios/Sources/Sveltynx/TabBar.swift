import Lynx
import UIKit

final class TabBar: LynxUI<TabBarView> {
	override func createView() -> TabBarView? {
		let view = TabBarView()
		view.select = { [weak self] href in
			guard let self else { return }
			context?.eventEmitter?.send(LynxDetailEvent(name: "select", targetSign: sign, detail: ["href": href]))
		}
		return view
	}

	@objc(__lynx_prop_config__tab_bar_options)
	class func optionsConfig() -> [String] { ["options", "setOptions", "NSDictionary*"] }

	@objc(setOptions:requestReset:)
	func setOptions(_ options: NSDictionary?, requestReset: Bool) {
		view().apply(requestReset ? [:] : options as? [String: Any] ?? [:])
	}
}

final class TabBarView: UIView, UITabBarDelegate {
	private let bar = UITabBar()
	private var floating = false
	private var scrollEdgeInteraction: UIInteraction?
	private var items: [[String: String]] = []
	var select: ((String) -> Void)?

	override init(frame: CGRect) {
		super.init(frame: frame)
		bar.delegate = self
		addSubview(bar)
	}

	required init?(coder: NSCoder) { nil }

	override func layoutSubviews() {
		super.layoutSubviews()
		bar.frame = bounds
		if #available(iOS 26.0, *) { connectScrollEdge() }
	}

	func apply(_ options: [String: Any]) {
		floating = options["floating"] as? Bool == true
		setNeedsLayout()
		let next = options["items"] as? [[String: String]] ?? []
		if next != items {
			items = next
			bar.items = items.enumerated().map { index, item in
				let symbol = item["systemImage"].flatMap { UIImage(systemName: $0) }
				let image = symbol ?? item["iconPath"].flatMap(Self.pathImage)
				return UITabBarItem(title: item["label"], image: image, tag: index)
			}
		}
		bar.selectedItem = bar.items?.first { items[$0.tag]["href"] == options["active"] as? String }
		backgroundColor = controlColor(options["backgroundColor"])
		Self.dress(bar, options)
	}

	/// Gives a bar the colors of the page.
	static func dress(_ bar: UITabBar, _ options: [String: Any]) {
		let appearance = UITabBarAppearance()
		if let background = controlColor(options["backgroundColor"]) {
			appearance.configureWithOpaqueBackground()
			appearance.backgroundColor = background
		} else {
			appearance.configureWithDefaultBackground()
		}
		appearance.shadowColor = controlColor(options["borderColor"])
		bar.tintColor = controlColor(options["selectedColor"])
		bar.unselectedItemTintColor = controlColor(options["unselectedColor"])
		bar.standardAppearance = appearance
		bar.scrollEdgeAppearance = appearance
	}

	@available(iOS 26.0, *)
	private func connectScrollEdge() {
		guard floating else {
			if let scrollEdgeInteraction { bar.removeInteraction(scrollEdgeInteraction) }
			scrollEdgeInteraction = nil
			return
		}
		// Lynx puts the floating bar in a wrapper alongside the page's scroll view.
		// Search sibling branches up to the nearest ancestor containing that scroll view.
		var branch: UIView = self
		var scroll: UIScrollView?
		while let parent = branch.superview, scroll == nil {
			scroll = parent.subviews.lazy.filter { $0 !== branch }.compactMap(Self.scrollView).first
			branch = parent
		}
		guard let scroll else { return }
		let interaction: UIScrollEdgeElementContainerInteraction
		if let existing = scrollEdgeInteraction as? UIScrollEdgeElementContainerInteraction {
			interaction = existing
		} else {
			interaction = UIScrollEdgeElementContainerInteraction()
			interaction.edge = .bottom
			scrollEdgeInteraction = interaction
			bar.addInteraction(interaction)
		}
		guard interaction.scrollView !== scroll else { return }
		scroll.bottomEdgeEffect.style = .soft
		interaction.scrollView = scroll
	}

	private static func scrollView(in view: UIView) -> UIScrollView? {
		if let scroll = view as? UIScrollView { return scroll }
		return view.subviews.lazy.compactMap(Self.scrollView).first
	}

	func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
		guard items.indices.contains(item.tag), let href = items[item.tag]["href"] else { return }
		select?(href)
	}

	static func pathImage(_ path: String) -> UIImage? {
		guard let path = SVGPath.parse(path) else { return nil }
		let image = UIGraphicsImageRenderer(size: CGSize(width: 24, height: 24)).image { context in
			let draw = context.cgContext
			draw.addPath(path)
			draw.setStrokeColor(UIColor.black.cgColor)
			draw.setLineWidth(2)
			draw.setLineCap(.round)
			draw.setLineJoin(.round)
			draw.strokePath()
		}
		return image.withRenderingMode(.alwaysTemplate)
	}
}
