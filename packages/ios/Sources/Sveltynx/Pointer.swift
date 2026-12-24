import Lynx
import UIKit

/// What the pointer of an iPad's trackpad or mouse does on a button or a link: UIKit's own effect, and
/// Lynx's `:hover`, which Lynx on iOS does not set itself.
final class Pointer: NSObject, UIPointerInteractionDelegate {
	private static let shared = Pointer()

	static func follow(_ view: SemanticView) {
		guard UIDevice.current.userInterfaceIdiom == .pad,
			!view.interactions.contains(where: { $0 is UIPointerInteraction })
		else { return }
		view.addInteraction(UIPointerInteraction(delegate: shared))
		view.addGestureRecognizer(UIHoverGestureRecognizer(target: shared, action: #selector(hover)))
	}

	func pointerInteraction(_ interaction: UIPointerInteraction, styleFor region: UIPointerRegion) -> UIPointerStyle? {
		guard let view = interaction.view as? SemanticView, view.window != nil, view.semantics.respondsToUser else { return nil }
		return UIPointerStyle(effect: .automatic(UITargetedPreview(view: view)))
	}

	/// Also for an Apple Pencil held over the screen, which moves no pointer.
	@objc private func hover(_ gesture: UIHoverGestureRecognizer) {
		guard let ui = (gesture.view as? SemanticView)?.semantics.ui else { return }
		let isOver = gesture.state == .began || gesture.state == .changed
		let before = ui.pseudoStatus()
		let now = isOver ? before | LynxTouchPseudoStateHover : before & ~LynxTouchPseudoStateHover
		guard now != before else { return }
		ui.context?.eventEmitter?.onPseudoStatusChanged(Int32(ui.sign), fromPreStatus: before, toCurrentStatus: now)
		ui.onPseudoStatus(from: before, changedTo: now)
	}
}
