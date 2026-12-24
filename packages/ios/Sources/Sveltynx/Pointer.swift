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
	}

	func pointerInteraction(_ interaction: UIPointerInteraction, styleFor region: UIPointerRegion) -> UIPointerStyle? {
		guard let view = interaction.view as? SemanticView, view.window != nil, view.semantics.respondsToUser else { return nil }
		return UIPointerStyle(effect: .automatic(UITargetedPreview(view: view)))
	}

	func pointerInteraction(
		_ interaction: UIPointerInteraction, willEnter region: UIPointerRegion, animator: UIPointerInteractionAnimating
	) { hover(interaction, true) }

	func pointerInteraction(
		_ interaction: UIPointerInteraction, willExit region: UIPointerRegion, animator: UIPointerInteractionAnimating
	) { hover(interaction, false) }

	private func hover(_ interaction: UIPointerInteraction, _ isOver: Bool) {
		guard let ui = (interaction.view as? SemanticView)?.semantics.ui else { return }
		let before = ui.pseudoStatus()
		let now = isOver ? before | LynxTouchPseudoStateHover : before & ~LynxTouchPseudoStateHover
		guard now != before else { return }
		ui.context?.eventEmitter?.onPseudoStatusChanged(Int32(ui.sign), fromPreStatus: before, toCurrentStatus: now)
		ui.onPseudoStatus(from: before, changedTo: now)
	}
}
