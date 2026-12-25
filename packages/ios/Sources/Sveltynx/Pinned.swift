import Lynx
import UIKit

/**
 What is `position: fixed` on a page. Lynx puts it over the whole app, so that a sheet covers the tab
 bar too, and leaves it there when another page opens. Only JavaScript knows which page it is from, so
 it asks for what is loose after each update, and pins it to its screen.
 */
final class ScreensModule: NativeModule {
	/// The numbers of what JavaScript was asked about.
	private var known: Set<Int> = []
	private let all = NSHashTable<PinnedElements>.weakObjects()

	override func define() {
		function("loose") { [weak self] _ in self?.loose() ?? [] }
		function("pin") { [weak self] args in try self?.pin(args.int(0), to: args.int(1)) ?? true }
	}

	/// The page's own content first, and then all that is over it.
	private var children: [LynxUI<UIView>] { host?.root?.element.children.compactMap { $0 as? LynxUI<UIView> } ?? [] }

	private func loose() -> [Int] {
		let signs = children.map(\.sign)
		let now = Set(signs)
		let old = known
		if now != old { for pinned in all.allObjects { pinned.keep { now.contains($0.sign) } } }
		// The update can have shown another tab too.
		for pinned in all.allObjects { pinned.follow() }
		if now == old { return [] }
		known = now
		arrange()
		return signs.filter { !old.contains($0) }
	}

	/// False when it is not on the page yet, so it needs another update.
	private func pin(_ element: Int, to screen: Int) -> Bool {
		guard let page = host?.root?.page as? LynxView else { return true }
		let children = children
		guard let ui = children.first(where: { $0.sign == element }) else {
			known.remove(element)
			return false
		}
		// A new screen's view is not on the page yet.
		guard let screen = page.findUI(by: Int32(screen)) as? Screen else { return true }
		let pinned = screen.pinned ?? PinnedElements(screen, on: page) { [weak self] in self?.arrange() }
		screen.pinned = pinned
		all.add(pinned)
		pinned.add(ui, among: children.map(\.sign))
		return true
	}

	/// Puts back over the app what stands still, in Lynx's order. Lynx itself only looks at the
	/// neighbours of a new element, and those can be in their screen now.
	private func arrange() {
		guard let page = host?.root?.page else { return }
		let away = all.allObjects.filter { !$0.stands }.flatMap(\.elements)
		var last: Placed?
		for child in children where !away.contains(where: { $0 === child }) {
			let placed = Placed(child)
			if let last, !placed.isIn(page, above: last) { placed.move(to: page, above: last) }
			last = placed
		}
	}

	override func onDestroy() {
		for pinned in all.allObjects { pinned.keep { _ in false } }
		known = []
	}
}

/// The elements over the app that belong to one screen. While that stands still they are where Lynx
/// put them. Else they are in the screen itself, so they move with it, and are gone when it is.
final class PinnedElements: NSObject {
	/// From back to front.
	private(set) var elements: [LynxUI<UIView>] = []
	private(set) var stands = true
	private weak var screen: Screen?
	private weak var page: UIView?
	private let arrange: () -> Void
	/// In the same place as the page while the screen stands still.
	private let holder = UIView()

	init(_ screen: Screen, on page: UIView, arrange: @escaping () -> Void) {
		self.screen = screen
		self.page = page
		self.arrange = arrange
		holder.isUserInteractionEnabled = false
	}

	/// `signs` are the numbers of all that is over the app, in their order.
	func add(_ ui: LynxUI<UIView>, among signs: [Int]) {
		guard !elements.contains(where: { $0 === ui }) else { return }
		elements.append(ui)
		elements.sort { (signs.firstIndex(of: $0.sign) ?? 0) < (signs.firstIndex(of: $1.sign) ?? 0) }
		follow()
	}

	/// Forgets what is no longer on the page. A screen that leaves keeps its own until it is gone.
	func keep(where isThere: (LynxUI<UIView>) -> Bool) {
		if screen?.isGoing != true { elements.removeAll { !isThere($0) } }
	}

	/// Puts them where they have to be now.
	func follow() {
		guard let screen, !elements.isEmpty, let view = screen.controller.view else { return }
		let stood = stands
		stands = !screen.isGoing && !screen.controller.isMoving && view.isShown
		if stands, stood { return }
		UIView.performWithoutAnimation {
			withoutAnimation {
				if stands { arrange() } else { hold() }
				// One in a tab behind the open one would still take touches, as Lynx only looks at itself.
				if stands || (view.window != nil && !view.isShown) { return holder.removeFromSuperview() }
				if let page, let origin = screen.origin(on: page) {
					holder.frame = CGRect(origin: CGPoint(x: -origin.x, y: -origin.y), size: page.bounds.size)
				}
				view.addSubview(holder)
			}
		}
	}

	private func hold() {
		for ui in elements {
			let placed = Placed(ui)
			if placed.outer.superview !== holder { placed.move(to: holder, above: nil) }
		}
	}
}

extension Screen {
	/// Whether Svelte took it away, or one around it.
	fileprivate var isGoing: Bool { isLeaving || (outer?.isGoing ?? false) }

	private var outer: Screen? {
		sequence(first: self as LynxUI<UIView>, next: \.parent).dropFirst().lazy.compactMap { $0 as? Screen }.first
	}

	/// Where it is on the page when nothing moves.
	fileprivate func origin(on page: UIView) -> CGPoint? {
		guard let around = parent?.view() else { return nil }
		guard let outer else { return around.convert(.zero, to: page) }
		guard let origin = outer.origin(on: page) else { return nil }
		let inside = around.convert(CGPoint.zero, to: outer.controller.view)
		return CGPoint(x: origin.x + inside.x, y: origin.y + inside.y)
	}
}

/// An element's view, with the background and border that Lynx draws as layers next to it.
private struct Placed {
	/// Lynx puts another view around one that is see-through.
	let outer: UIView
	private var behind: [CALayer] = []
	private var front: CALayer?

	init(_ ui: LynxUI<UIView>) {
		let view: UIView = ui.view()
		let manager = ui.backgroundManager
		if let around = manager?.opacityView, view.superview === around {
			outer = around
			return
		}
		outer = view
		// What clips has its border over what is in it.
		let clips = ui.overflow == 0
		behind = [manager?.backgroundLayer, clips ? nil : manager?.borderLayer].compactMap { $0 }
		front = clips ? manager?.borderLayer : nil
	}

	func isIn(_ view: UIView, above other: Placed) -> Bool {
		guard outer.superview === view, let layers = view.layer.sublayers,
			let own = layers.firstIndex(of: outer.layer), let last = layers.firstIndex(of: other.front ?? other.outer.layer)
		else { return false }
		return own > last
	}

	func move(to view: UIView, above other: Placed?) {
		if let other {
			view.insertSubview(outer, aboveSubview: other.outer)
			view.layer.insertSublayer(outer.layer, above: other.front ?? other.outer.layer)
		} else {
			view.addSubview(outer)
		}
		for layer in behind { view.layer.insertSublayer(layer, below: outer.layer) }
		if let front { view.layer.insertSublayer(front, above: outer.layer) }
	}
}
