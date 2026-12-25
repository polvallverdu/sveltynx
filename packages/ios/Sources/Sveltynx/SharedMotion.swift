import Lynx
import UIKit

/// What the renderer reads from an element's own style.
private let nameKey = "view-transition-name"
private let classKey = "view-transition-class"

func transitionClasses(of ui: LynxUI<UIView>) -> [String] {
	(ui.dataset[classKey] as? String ?? "").split(separator: " ").map(String.init)
}

/// Elements that have a name, from back to front.
struct NamedElements {
	private(set) var names: [String] = []
	private var elements: [String: LynxUI<UIView>] = [:]

	/// A stack of screens moves its own from page to page. `entersStacks` is for a change within a page,
	/// where the top screens count too.
	init(in ui: LynxUI<UIView>, entersStacks: Bool = false) {
		look(in: ui, entersStacks)
		// Within a page the ones over the app are among all others.
		if !entersStacks, ui.isKind(of: Screen.self) { for one in (ui as? Screen)?.pinned?.elements ?? [] { add(one, false) } }
	}

	private mutating func look(in ui: LynxUI<UIView>, _ entersStacks: Bool) {
		for case let child as LynxUI<UIView> in ui.children { add(child, entersStacks) }
	}

	private mutating func add(_ ui: LynxUI<UIView>, _ entersStacks: Bool) {
		if ui.isKind(of: ScreenStack.self) {
			if entersStacks, ui.view().isShown, let top = (ui as? ScreenStack)?.top { look(in: top, true) }
			return
		}
		if let name = ui.dataset[nameKey] as? String, !name.isEmpty, elements[name] == nil {
			names.append(name)
			elements[name] = ui
		}
		look(in: ui, entersStacks)
	}

	subscript(name: String) -> LynxUI<UIView>? { elements[name] }

	/// The classes of those that the other ones do not have.
	func classes(without others: NamedElements) -> [String] {
		names.filter { others[$0] == nil }.flatMap { transitionClasses(of: elements[$0]!) }
	}
}

extension UIView {
	/// Whether it is on the screen, and not in a tab behind the open one.
	var isShown: Bool { window != nil && sequence(first: self, next: \.superview).allSatisfy { !$0.isHidden } }
}

/// What an element looks like, with all that is in it and does not move on its own.
final class Look {
	/// Lynx draws an element's background, shadow and border next to its view, from back to front.
	private let layers: [CALayer]
	private let opacities: [Float]
	private let source: UIView
	let size: CGSize
	let corners: CGFloat
	let isPicture: Bool
	let color: UIColor?
	let classes: [String]
	/// Shows it, as large as it is on its page.
	let view = UIView()
	private let picture = UIImageView()

	init(_ ui: LynxUI<UIView>) {
		let manager = ui.backgroundManager
		source = ui.view()
		layers = [manager?.backgroundLayer, source.layer, manager?.borderLayer].compactMap { $0 }
		opacities = layers.map(\.opacity)
		size = source.bounds.size
		corners = manager?.borderRadius.topLeftX.val ?? 0
		isPicture = ui.tagName == "image"
		color = manager?.backgroundColor
		classes = transitionClasses(of: ui)
		view.layer.anchorPoint = .zero
		view.bounds.size = size
		// The picture has one point more around it.
		picture.frame = view.bounds.insetBy(dx: -1, dy: -1)
		view.addSubview(picture)
	}

	var isOpaque: Bool { color?.cgColor.alpha == 1 }

	/// Whether it goes along with the one that takes its place, or that it takes the place of.
	var slides: Bool { classes.contains { $0.hasPrefix("slide-") } }

	/// Whether it moves when nothing takes its place. Without a class it stays with what it is in.
	func travels(_ side: CGFloat) -> Bool {
		(slides && side != 0) || classes.contains { $0 == "expand" || $0.hasPrefix("from-") }
	}

	/// Its own place stays empty while it moves.
	func hide() { withoutAnimation { for layer in layers { layer.opacity = 0 } } }

	func release() { withoutAnimation { for (layer, own) in zip(layers, opacities) { layer.opacity = own } } }

	/// Takes the picture again. What moves on its own is hidden, so that is not in it.
	func refresh() {
		// All at once, or the element would be on the screen for a frame.
		withoutAnimation {
			release()
			picture.image = draw()
			hide()
		}
	}

	private func draw() -> UIImage {
		let own = source.layer.frame
		return UIGraphicsImageRenderer(bounds: source.bounds.insetBy(dx: -1, dy: -1)).image { renderer in
			let context = renderer.cgContext
			for layer in layers {
				context.saveGState()
				// What has scrolled has another origin, which its background does not know.
				if layer !== source.layer {
					context.translateBy(
						x: layer.frame.minX - own.minX + source.bounds.minX, y: layer.frame.minY - own.minY + source.bounds.minY)
				}
				layer.render(in: context)
				context.restoreGState()
			}
		}
	}

	func place(at origin: CGPoint, scale: CGFloat = 1) {
		view.center = origin
		view.transform = CGAffineTransform(scaleX: scale, y: scale)
	}
}

func withoutAnimation(_ change: () -> Void) {
	CATransaction.begin()
	CATransaction.setDisableActions(true)
	change()
	CATransaction.commit()
}

/// Something that is over the page while it changes.
class Mover {
	/// Shows it, in the view that everything moves in.
	let box = UIView()
	/// Whether it is as large as the page in the end, or was in the beginning.
	var fills: Bool { false }
	func hide() {}
	func release() {}
	/// Takes the first pictures of what is on the page.
	func prepare() {}
	/// Takes those of what is new again, as a picture from the network or the disk can come after it.
	func refresh() {}
	/// Whether its goal is another one than before.
	func hasNewGoal() -> Bool { false }
	/// Puts it where it is in the end. The caller animates that.
	func move() {}
	/// What comes and goes on the way.
	func fade(over duration: TimeInterval) {}

	/// Changes the opacity between two parts of the time.
	fileprivate func fade(_ view: UIView, to alpha: CGFloat, from start: Double, to end: Double, of duration: TimeInterval) {
		UIView.animate(withDuration: duration * (end - start), delay: duration * start, options: .curveLinear) { view.alpha = alpha }
	}
}

/// An element that is there before and after.
final class Traveller: Mover {
	private let old: Look
	private let new: Look
	/// Whether the page still has the old one, or only the picture of it.
	private let isOldLive: Bool
	private var goal: CGRect
	private let end: () -> CGRect?
	/// With one name, two pictures are the same one. The larger look of it is sharp in every size, so
	/// only that one shows, in corners that change with it. Fading would show both corners at once.
	private let isPicture: Bool
	/// Such a box changes its shape around what is in it.
	private let isBox: Bool
	/// A bar or a line of text gets longer or shorter, and its letters stay as they are.
	private let isLine: Bool
	private let isBar: Bool
	private let isGrowing: Bool
	/// The smaller look of a box. Its color goes on where the box is larger than it.
	private let cover = UIView()
	private let isLarge: Bool

	init(from old: Look, to new: Look, isOldLive: Bool, start: CGRect, in host: UIView, end: @escaping () -> CGRect?) {
		self.old = old
		self.new = new
		self.isOldLive = isOldLive
		self.end = end
		goal = end() ?? start
		isPicture = old.isPicture && new.isPicture
		isBox = !isPicture && old.isOpaque && new.isOpaque
		isLine = !isPicture && abs(old.size.height - new.size.height) < 0.25 * max(old.size.height, new.size.height)
		isBar = isBox && isLine
		isGrowing = new.size.area > old.size.area
		isLarge = max(old.size.area, new.size.area) > 0.9 * host.bounds.size.area
		super.init()
		let (large, small) = isGrowing ? (new, old) : (old, new)
		if isBox {
			// The larger look fills the box all the time, and the smaller one comes or goes over it.
			cover.backgroundColor = small.color
			cover.addSubview(small.view)
			cover.alpha = isGrowing ? 1 : 0
			box.addSubview(large.view)
			box.addSubview(cover)
		} else if isPicture {
			// The small one is there from the start, where the large one may still have to load.
			box.addSubview(small.view)
			box.addSubview(large.view)
		} else {
			box.addSubview(old.view)
			box.addSubview(new.view)
			new.view.alpha = 0
		}
		box.clipsToBounds = isPicture || isBox
		if box.clipsToBounds { box.layer.cornerRadius = old.corners }
		place(in: start)
	}

	override var fills: Bool { isBox && !isBar && isLarge }

	override func hide() {
		old.hide()
		new.hide()
	}

	/// The new one is last, as an element that stays is both.
	override func release() {
		old.release()
		new.release()
	}

	override func prepare() {
		if isOldLive { old.refresh() }
		new.refresh()
	}

	override func refresh() { new.refresh() }

	override func hasNewGoal() -> Bool {
		guard let now = end(), !now.isEmpty, !now.isNear(goal) else { return false }
		goal = now
		return true
	}

	override func move() {
		if isPicture || isBar { box.layer.cornerRadius = new.corners }
		place(in: goal)
	}

	/// Its height follows its width, so that no letter is ever stretched. A picture fills the box.
	private func place(in frame: CGRect) {
		box.frame = frame
		cover.frame = box.bounds
		for look in [old, new] where look.size.area > 0 {
			var scale = frame.width / look.size.width
			if isLine {
				scale = frame.height / look.size.height
				// A pixel is from rounding. It would move the letters of one look away from the other's.
				if abs(frame.height - look.size.height) < 0.5 { scale = 1 }
			}
			if isPicture { scale = max(scale, frame.height / look.size.height) }
			let origin = isPicture
				? CGPoint(x: (frame.width - look.size.width * scale) / 2, y: (frame.height - look.size.height * scale) / 2) : .zero
			look.place(at: origin, scale: scale)
		}
	}

	override func fade(over duration: TimeInterval) {
		if isPicture { return }
		if isBox {
			if !isBar {
				// While the smaller look shows, the corners are the ones of that, or its color would show around them.
				let (start, end) = isGrowing ? (0.25, 1) : (0, 0.05)
				UIView.animate(withDuration: duration * (end - start), delay: duration * start, options: .curveLinear) { [box, new] in
					box.layer.cornerRadius = new.corners
				}
			}
			if isBar {
				fade(cover, to: isGrowing ? 0 : 1, from: 0, to: 0.5, of: duration)
			} else if isGrowing {
				fade(cover, to: 0, from: 0, to: 0.25, of: duration)
			} else {
				fade(cover, to: 1, from: 0.05, to: 0.3, of: duration)
			}
			return
		}
		// The old one stays until the new one covers it, so what is behind never shows through.
		fade(new.view, to: 1, from: 0, to: 0.5, of: duration)
		fade(old.view, to: 0, from: 0.25, to: 0.75, of: duration)
	}
}

/// An element that is there only before, or only after.
final class Visitor: Mover {
	private let look: Look
	private let isLive: Bool
	private let enters: Bool
	/// 1 when what is new comes from the right, -1 from the left.
	private let side: CGFloat
	private let place: CGRect
	private let host: CGRect
	private var expands: Bool { !(look.slides && side != 0) && !look.classes.contains { $0.hasPrefix("from-") } }

	init(_ look: Look, isLive: Bool, enters: Bool, side: CGFloat, place: CGRect, in host: UIView) {
		self.look = look
		self.isLive = isLive
		self.enters = enters
		self.side = side
		self.place = place
		self.host = host.bounds
		super.init()
		box.addSubview(look.view)
		if expands {
			box.layer.cornerRadius = look.corners
			look.view.alpha = enters ? 0 : 1
		}
		show(enters ? 0 : 1)
	}

	override func hide() { look.hide() }
	override func release() { look.release() }
	override func prepare() { if isLive { look.refresh() } }
	override func refresh() { if enters { look.refresh() } }
	override func move() { show(enters ? 1 : 0) }

	override func fade(over duration: TimeInterval) {
		if expands { fade(look.view, to: enters ? 1 : 0, from: 0, to: 0.4, of: duration) }
	}

	/// How much of it is there, from 0 to 1.
	private func show(_ part: CGFloat) {
		let away = 1 - part
		box.frame = place
		if look.slides && side != 0 {
			box.clipsToBounds = true
			look.place(at: CGPoint(x: place.width * away * (enters ? side : -side), y: 0))
		} else if look.classes.contains("from-left") {
			box.frame.origin.x -= place.maxX * away
		} else if look.classes.contains("from-right") {
			box.frame.origin.x += (host.width - place.minX) * away
		} else if look.classes.contains("from-top") {
			box.frame.origin.y -= place.maxY * away
		} else if look.classes.contains("from-bottom") {
			box.frame.origin.y += (host.height - place.minY) * away
		} else {
			// Away from the edge of the screen that it is next to.
			let hidden = place.height * away
			let isLow = place.midY > host.midY
			box.clipsToBounds = true
			box.frame.size.height -= hidden
			if isLow { box.frame.origin.y += hidden }
			look.place(at: CGPoint(x: 0, y: isLow ? -hidden : 0))
		}
	}
}

/// Runs what moves, over a view that stands still.
final class Motion {
	private let movers: [Mover]
	let duration: TimeInterval
	/// With such a container the page around it stays as it is, and gets darker.
	let hasContainer: Bool
	private var animator: UIViewPropertyAnimator?
	private let clock = UIView()

	init(_ movers: [Mover]) {
		self.movers = movers
		hasContainer = movers.contains(where: \.fills)
		// Moving things over a large part of the screen takes longer, as Material says.
		duration = hasContainer ? 0.5 : 0.35
	}

	func start(in host: UIView, along: @escaping () -> Void = {}, onEnd: @escaping () -> Void) {
		UIView.performWithoutAnimation {
			for mover in movers { mover.hide() }
			for mover in movers {
				mover.prepare()
				host.addSubview(mover.box)
			}
			host.addSubview(clock)
		}
		for mover in movers { mover.fade(over: duration) }
		// The kit's `web.css` has the same for a website, and Android's `Moment` too.
		let curve = UICubicTimingParameters(controlPoint1: CGPoint(x: 0.2, y: 0), controlPoint2: CGPoint(x: 0, y: 1))
		let animator = UIViewPropertyAnimator(duration: duration, timingParameters: curve)
		animator.addAnimations { [movers, clock] in
			// With nothing to move it would end at once, though something may still have to fade.
			clock.center.x += 1
			for mover in movers { mover.move() }
			along()
		}
		animator.addCompletion { [weak self] _ in
			self?.stop()
			onEnd()
		}
		self.animator = animator
		animator.startAnimation()
		for part in [0.1, 0.25, 0.4] {
			DispatchQueue.main.asyncAfter(deadline: .now() + duration * part) { [weak self] in self?.refresh() }
		}
	}

	private func refresh() {
		guard let animator else { return }
		for mover in movers {
			mover.refresh()
			if mover.hasNewGoal() { animator.addAnimations { mover.move() } }
		}
	}

	/// Also in the middle of it.
	func stop() {
		guard let animator else { return }
		self.animator = nil
		if animator.state == .active { animator.stopAnimation(true) }
		for mover in movers {
			mover.release()
			mover.box.removeFromSuperview()
		}
		clock.removeFromSuperview()
	}
}

/// Which way things slide: 1 when what comes is from the right, -1 from the left, 0 when nothing takes
/// another's place. What comes says it, as what goes is from before.
func slide(coming: [String], going: [String]) -> CGFloat {
	guard going.contains(where: { $0.hasPrefix("slide-") }) else { return 0 }
	return coming.contains("slide-left") ? 1 : coming.contains("slide-right") ? -1 : 0
}

/// The names from back to front. That is how the new ones are, and one that goes stays behind what it
/// was behind.
func order(_ old: [String], _ new: [String]) -> [String] {
	var order = new
	for (index, name) in old.enumerated().reversed() where !new.contains(name) {
		let next = old[(index + 1)...].lazy.compactMap { order.firstIndex(of: $0) }.first
		order.insert(name, at: next ?? order.endIndex)
	}
	return order
}

extension UINavigationBar {
	/// The label in the middle. A large title is another one, which UIKit moves.
	fileprivate func title(of item: UINavigationItem) -> UILabel? {
		guard let text = item.title, !text.isEmpty, item.titleView == nil, item.largeTitleDisplayMode == .never else { return nil }
		func find(_ view: UIView) -> UILabel? {
			if let label = view as? UILabel, label.text == text,
				abs(label.convert(label.bounds, to: self).midX - bounds.midX) < bounds.width / 4 { return label }
			return view.subviews.lazy.compactMap(find).first
		}
		return find(self)
	}
}

extension CGSize {
	fileprivate var area: CGFloat { width * height }
}

extension CGRect {
	func isNear(_ other: CGRect) -> Bool {
		abs(minX - other.minX) < 0.5 && abs(minY - other.minY) < 0.5 && abs(maxX - other.maxX) < 0.5 && abs(maxY - other.maxY) < 0.5
	}
}

/**
 Moves the elements that both screens have, by their `view-transition-name`, from one place to the
 other, while the rest of the screens fade. It is what a browser does with a view transition: pictures
 of both looks of an element are over the screens, one fading into the other.
 */
final class SharedMotion: NSObject, UIViewControllerAnimatedTransitioning {
	/// The one that UIKit has now.
	private(set) static weak var current: SharedMotion?

	private let olds: NamedElements
	private let news: NamedElements
	private let opens: Bool
	private let side: CGFloat
	private var motion: Motion?
	private let bar: UINavigationBar
	private let newTitle: UINavigationItem
	/// UIKit moves the bar's buttons along, and takes the title away at once.
	private let oldTitle: (copy: UIView, place: CGRect)?

	/// Nil when the screens have nothing in common, and the phone moves them its own way.
	init?(from: Screen, to: Screen, opens: Bool, under bar: UINavigationBar) {
		self.bar = bar
		newTitle = to.controller.navigationItem
		oldTitle = bar.title(of: from.controller.navigationItem).map { label in
			let copy = UILabel()
			copy.attributedText = label.attributedText
			return (copy, label.convert(label.bounds, to: nil))
		}
		olds = NamedElements(in: from)
		news = NamedElements(in: to)
		self.opens = opens
		// The page that opens says it, also when it closes again.
		let (going, coming) = (olds.classes(without: news), news.classes(without: olds))
		side = opens ? slide(coming: coming, going: going) : -slide(coming: going, going: coming)
		guard side != 0 || olds.names.contains(where: { [news] in news[$0] != nil }) else { return nil }
		super.init()
		Self.current = self
	}

	/// UIKit asks before anything moves, for what goes along, such as its bar.
	func transitionDuration(using context: UIViewControllerContextTransitioning?) -> TimeInterval {
		if let motion { return motion.duration }
		guard let context else { return 0.35 }
		return Motion(movers(in: context.containerView)).duration
	}

	func animateTransition(using context: UIViewControllerContextTransitioning) {
		guard let old = context.view(forKey: .from), let new = context.view(forKey: .to),
			let controller = context.viewController(forKey: .to)
		else { return context.completeTransition(false) }
		// With a keyboard on its way, UIKit gets here inside its animation, or where none is allowed.
		let allowed = UIView.areAnimationsEnabled
		UIView.setAnimationsEnabled(false)
		defer { UIView.setAnimationsEnabled(allowed) }
		let host = context.containerView
		new.frame = context.finalFrame(for: controller)
		if opens { host.addSubview(new) } else { host.insertSubview(new, belowSubview: old) }
		host.layoutIfNeeded()

		let motion = Motion(UIAccessibility.isReduceMotionEnabled ? [] : movers(in: host))
		self.motion = motion
		let scrim = UIView(frame: host.bounds)
		scrim.backgroundColor = .black
		scrim.alpha = opens ? 0 : 0.32
		// A container brings its page along, and the one below shows until it is covered.
		if motion.hasContainer { host.addSubview(scrim) }
		let top = opens ? new : old
		top.alpha = opens || motion.hasContainer ? 0 : 1
		UIView.setAnimationsEnabled(true)
		if !motion.hasContainer {
			UIView.animate(withDuration: motion.duration * 0.45, delay: 0, options: .curveLinear) { [opens] in top.alpha = opens ? 1 : 0 }
		}
		fadeTitles(on: old, over: motion.duration)
		motion.start(in: host, along: { [opens] in scrim.alpha = opens ? 0.32 : 0 }) { [self] in
			scrim.removeFromSuperview()
			top.alpha = 1
			self.motion = nil
			context.completeTransition(!context.transitionWasCancelled)
		}
	}

	/// The old title goes with its page, and the new one comes when that is out of its way.
	private func fadeTitles(on page: UIView, over duration: TimeInterval) {
		if let (copy, place) = oldTitle {
			copy.frame = page.convert(place, from: nil)
			page.addSubview(copy)
			UIView.animate(withDuration: duration * 0.3, animations: { copy.alpha = 0 }) { _ in copy.removeFromSuperview() }
		}
		// The bar changes right after the page.
		DispatchQueue.main.async { [bar, newTitle] in
			guard let title = bar.title(of: newTitle) else { return }
			title.alpha = 0
			UIView.animate(withDuration: duration * 0.3, delay: duration * 0.3, options: .curveLinear) { title.alpha = 1 }
		}
	}

	private func movers(in host: UIView) -> [Mover] {
		order(olds.names, news.names).compactMap { name in
			let place = { (ui: LynxUI<UIView>) in ui.view().convert(ui.view().bounds, to: host) }
			guard let before = olds[name], let after = news[name] else {
				let enters = olds[name] == nil
				guard let ui = olds[name] ?? news[name] else { return nil }
				let look = Look(ui)
				return look.travels(side) ? Visitor(look, isLive: true, enters: enters, side: side, place: place(ui), in: host) : nil
			}
			let start = place(before)
			// Scrolled out of sight, so there is nothing to come from.
			guard !start.isEmpty, !place(after).isEmpty, start.intersects(host.bounds) else { return nil }
			return Traveller(from: Look(before), to: Look(after), isOldLive: true, start: start, in: host) { place(after) }
		}
	}
}
