import Lynx
import UIKit

/// Where VoiceOver is, and what it says without being asked.
enum ScreenReader {
	private struct Shown {
		weak var view: UIView?
		/// Where VoiceOver was before, which it goes back to.
		weak var before: AnyObject?
	}

	/// What covers the page, such as a dialog or the open menu. The last one is on top.
	private static var shown: [Shown] = []
	private static let modal = NSHashTable<UIView>.weakObjects()
	private static var move: DispatchWorkItem?
	/// Things are at their place then, as most come in with an animation.
	private static let delay = 0.3

	/// Keeps VoiceOver inside of a view until it leaves, and takes it there.
	static func enter(_ view: UIView) {
		guard !shown.contains(where: { $0.view === view }) else { return }
		shown.append(Shown(view: view, before: UIAccessibility.focusedElement(using: .notificationVoiceOver) as AnyObject?))
		update()
		moveFocus { [weak view] in view?.firstStop(below: true) }
	}

	static func leave(_ view: UIView) {
		guard let index = shown.lastIndex(where: { $0.view === view }) else { return }
		let left = shown.remove(at: index)
		let wasLast = index == shown.count
		update()
		guard wasLast else {
			// What was opened from it goes back to where it was opened from itself.
			if index < shown.count { shown[index].before = left.before }
			return
		}
		moveFocus { [weak before = left.before] in
			let view = before as? UIView ?? (before as? UIAccessibilityElement)?.accessibilityContainer as? UIView
			return view?.window == nil ? shown.last?.view?.firstStop(below: true) : before
		}
	}

	/// iOS only leaves out what is next to a modal view, so each view around it has to be one too.
	private static func update() {
		shown.removeAll { $0.view == nil }
		for view in modal.allObjects { view.accessibilityViewIsModal = false }
		modal.removeAllObjects()
		var view = shown.last?.view
		while let now = view, !(now is LynxView) {
			now.accessibilityViewIsModal = true
			modal.add(now)
			view = now.superview
		}
	}

	private static func moveFocus(to element: @escaping () -> Any?) {
		move?.cancel()
		let work = DispatchWorkItem { UIAccessibility.post(notification: .screenChanged, argument: element()) }
		move = work
		DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work)
	}

	/// Reads a message that shows by itself.
	static func announce(_ view: SemanticView, interrupts: Bool) {
		// Its text is not there yet, and what else changed on the page would cut it off.
		DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak view] in
			guard let view, view.window != nil, let text = view.ownLabel ?? view.textInside else { return }
			let message = NSMutableAttributedString(string: text)
			let all = NSRange(location: 0, length: message.length)
			message.addAttribute(.accessibilitySpeechQueueAnnouncement, value: !interrupts, range: all)
			if #available(iOS 17.0, *), interrupts {
				message.addAttribute(.accessibilitySpeechAnnouncementPriority, value: UIAccessibilityPriority.high, range: all)
			}
			UIAccessibility.post(notification: .announcement, argument: message)
		}
	}

	/// Lynx only has the rows in sight, so at the last one VoiceOver would find no more. This keeps
	/// the row it is at away from the edges, so there is always a next one.
	static let followRows: Void = {
		NotificationCenter.default.addObserver(
			forName: UIAccessibility.elementFocusedNotification, object: nil, queue: .main
		) { note in
			let element = note.userInfo?[UIAccessibility.focusedElementUserInfoKey]
			guard let stop = element as? UIView ?? (element as? UIAccessibilityElement)?.accessibilityContainer as? UIView else { return }
			var view: UIView? = stop
			while let now = view, !(now is LynxListContainerComponentWrapper) { view = now.superview }
			guard let list = view?.superview as? UIScrollView else { return }
			let place = list.convert(stop.bounds, from: stop)
			let seen = list.bounds
			let end = list.contentSize.height - seen.height
			guard end > 0, place.minY - place.height < seen.minY || place.maxY + place.height > seen.maxY else { return }
			let y = min(max(place.midY - seen.height / 2, 0), end)
			if abs(y - seen.minY) > 1 { list.setContentOffset(CGPoint(x: list.contentOffset.x, y: y), animated: false) }
		}
	}()
}
