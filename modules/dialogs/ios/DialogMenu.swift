import Sveltynx
import UIKit

/// A popover can be presented after JavaScript handles a tap, on all supported iOS versions.
final class DialogMenu: UITableViewController {
	struct Item {
		let text: String
		let icon: UIImage?
		let checked: Bool?
		let disabled: Bool
		let destructive: Bool

		init(_ options: Options) throws {
			text = try options.string("text")
			icon = try options.stringOrNil("icon").flatMap(Self.image)
			checked = try options.boolOrNil("checked")
			disabled = try options.boolOrNil("disabled") == true
			destructive = try options.stringOrNil("style") == "destructive"
		}

		private static func image(_ data: String) -> UIImage? {
			guard let path = SVGPath.parse(data) else { return nil }
			let size = CGSize(width: 24, height: 24)
			return UIGraphicsImageRenderer(size: size).image { renderer in
				let context = renderer.cgContext
				context.setStrokeColor(UIColor.black.cgColor)
				context.setLineWidth(2)
				context.setLineCap(.round)
				context.setLineJoin(.round)
				context.addPath(path)
				context.strokePath()
			}.withRenderingMode(.alwaysTemplate)
		}
	}

	private let items: [Item]
	private let answer: (Int?) -> Void
	private var orientation: UIInterfaceOrientation?

	init(items: [Item], answer: @escaping (Int?) -> Void) {
		self.items = items
		self.answer = answer
		super.init(style: .plain)
		modalPresentationStyle = .popover
	}

	required init?(coder: NSCoder) { nil }

	override func viewDidLoad() {
		super.viewDidLoad()
		let font = UIFont.preferredFont(forTextStyle: .body)
		let rowHeight = max(44, font.lineHeight + 20)
		let width = items.map { ($0.text as NSString).size(withAttributes: [.font: font]).width }.max() ?? 0
		preferredContentSize = CGSize(width: min(340, max(200, width + 76)), height: min(360, rowHeight * CGFloat(items.count)))
		tableView.rowHeight = rowHeight
		tableView.register(UITableViewCell.self, forCellReuseIdentifier: "item")
	}

	override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { items.count }

	override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
		let item = items[indexPath.row]
		let cell = tableView.dequeueReusableCell(withIdentifier: "item", for: indexPath)
		let color: UIColor = item.disabled ? .tertiaryLabel : item.destructive ? .systemRed : .label
		var content = UIListContentConfiguration.cell()
		content.text = item.text
		// The row has the space already. With more of it the text is cut off below its line.
		content.directionalLayoutMargins.top = 0
		content.directionalLayoutMargins.bottom = 0
		content.textProperties.color = color
		content.image = item.icon
		content.imageProperties.tintColor = color
		cell.contentConfiguration = content
		cell.accessoryType = item.checked == true ? .checkmark : .none
		cell.selectionStyle = item.disabled ? .none : .default
		var traits: UIAccessibilityTraits = .button
		if item.disabled { traits.insert(.notEnabled) }
		if item.checked == true { traits.insert(.selected) }
		cell.accessibilityTraits = traits
		return cell
	}

	override func tableView(_ tableView: UITableView, willSelectRowAt indexPath: IndexPath) -> IndexPath? {
		items[indexPath.row].disabled ? nil : indexPath
	}

	override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) { answer(indexPath.row) }

	override func accessibilityPerformEscape() -> Bool {
		answer(nil)
		return true
	}

	override func viewDidAppear(_ animated: Bool) {
		super.viewDidAppear(animated)
		orientation = view.window?.windowScene?.interfaceOrientation
	}

	override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
		super.viewWillTransition(to: size, with: coordinator)
		coordinator.animate(alongsideTransition: nil) { [weak self] _ in
			guard let self, let orientation,
				let current = view.window?.windowScene?.interfaceOrientation, current != orientation
			else { return }
			answer(nil)
		}
	}
}
