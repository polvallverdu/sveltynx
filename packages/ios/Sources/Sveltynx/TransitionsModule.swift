import Lynx
import UIKit

/// The kit's `startViewTransition`, for a change within a page. JavaScript asks it to keep what is on
/// the screen, changes the page, and then lets everything with a name move to where it is now.
final class TransitionsModule: NativeModule {
	private var change: PageChange?

	override func define() {
		function("keep") { [weak self] _ in
			self?.change?.stop()
			self?.change = self?.host?.root.map { page, element in PageChange(page, element) { self?.change = nil } }
			return nil
		}
		function("move") { [weak self] _ in
			self?.change?.move()
			return nil
		}
	}

	override func onDestroy() { change?.stop() }
}

/// One change of a page, from the pictures of what was there to the end of the motion.
private final class PageChange {
	/// An element with a name, as it was. `parent` is the name of the one it was in.
	private struct Before {
		let ui: LynxUI<UIView>
		let look: Look
		let parent: String?
		let place: CGRect
	}

	private let page: UIView
	private let root: LynxUI<UIView>
	private let olds: NamedElements
	private var old: [String: Before] = [:]
	/// Over the page, with everything in it.
	private let cover = UIView()
	/// What has no name, as it was.
	private let before = UIImageView()
	private var motion: Motion?
	private var isStopped = false
	private let onEnd: () -> Void

	init(_ page: UIView, _ root: LynxUI<UIView>, onEnd: @escaping () -> Void) {
		self.onEnd = onEnd
		self.page = page
		self.root = root
		olds = NamedElements(in: root, entersStacks: true)
		for name in olds.names {
			guard let ui = olds[name], ui.view().isShown else { continue }
			let place = ui.view().convert(ui.view().bounds, to: page)
			guard !place.isEmpty, place.intersects(page.bounds) else { continue }
			let around = sequence(first: ui.parent as? LynxUI<UIView>, next: { $0?.parent as? LynxUI<UIView> })
			let parent = around.prefix { $0 != nil }.lazy.compactMap { [old] ui in old.first { $0.value.ui === ui }?.key }.first
			old[name] = Before(ui: ui, look: Look(ui), parent: parent, place: place)
		}
		CATransaction.begin()
		// Each has a picture of its own, so it is not in that of what is around it.
		for element in old.values { element.look.hide() }
		for element in old.values { element.look.refresh() }
		before.image = UIGraphicsImageRenderer(bounds: page.bounds).image { page.layer.render(in: $0.cgContext) }
		for element in old.values { element.look.release() }
		CATransaction.commit()
	}

	/// The page has changed, and Lynx has laid it out. Everything is one step for Core Animation, or the
	/// page would be on the screen for a frame as it is in the end.
	func move() {
		guard !isStopped else { return }
		CATransaction.begin()
		defer { CATransaction.commit() }
		let news = NamedElements(in: root, entersStacks: true)
		let movers = UIAccessibility.isReduceMotionEnabled ? [:] : movers(to: news)
		// What moves is not in what it was in. The rest is, and fades with it.
		cover.frame = page.bounds
		cover.clipsToBounds = true
		cover.isUserInteractionEnabled = false
		before.frame = cover.bounds
		cover.addSubview(before)
		for name in olds.names where movers[name] == nil {
			guard let element = old[name] else { continue }
			let around = element.parent.flatMap { old[$0] }
			let origin = around?.place.origin ?? .zero
			element.look.place(at: CGPoint(x: element.place.minX - origin.x, y: element.place.minY - origin.y))
			(around?.look.view ?? before).addSubview(element.look.view)
		}
		page.addSubview(cover)
		let motion = Motion(order(olds.names, news.names).compactMap { movers[$0] })
		self.motion = motion
		UIView.animate(withDuration: motion.duration / 2, delay: 0, options: .curveLinear) { [before] in before.alpha = 0 }
		motion.start(in: cover) { [self] in stop() }
	}

	private func movers(to news: NamedElements) -> [String: Mover] {
		func isThere(_ name: String) -> Bool { news[name]?.view().isShown == true }
		let coming = news.names.filter { old[$0] == nil && isThere($0) }.flatMap { transitionClasses(of: news[$0]!) }
		let going = olds.names.filter { !isThere($0) }.flatMap { old[$0]?.look.classes ?? [] }
		let side = slide(coming: coming, going: going)
		var movers: [String: Mover] = [:]
		for name in order(olds.names, news.names) {
			let kept = old[name]
			guard let after = news[name], isThere(name) else {
				if let kept, kept.look.travels(side) {
					movers[name] = Visitor(kept.look, isLive: false, enters: false, side: side, place: kept.place, in: page)
				}
				continue
			}
			let place = { [page] in after.view().convert(after.view().bounds, to: page) }
			guard let kept else {
				let look = Look(after)
				if look.travels(side) {
					movers[name] = Visitor(look, isLive: true, enters: true, side: side, place: place(), in: page)
				}
				continue
			}
			// It stays where it is, and only has to be over what moves behind it.
			if movers.isEmpty, kept.ui === after, kept.place.isNear(place()) { continue }
			movers[name] = Traveller(
				from: kept.look, to: Look(after), isOldLive: false, start: kept.place, in: page, end: place)
		}
		return movers
	}

	/// Also when the next change starts in the middle of this one.
	func stop() {
		guard !isStopped else { return }
		isStopped = true
		motion?.stop()
		cover.removeFromSuperview()
		onEnd()
	}
}
