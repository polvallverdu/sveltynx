import UIKit

/// Reports UIKit dismissals as well as taps outside an alert that allows cancellation.
@MainActor final class DialogPresentation: NSObject, UIPopoverPresentationControllerDelegate, UIGestureRecognizerDelegate {
	private let modal: UIViewController
	private let didClose: () -> Void
	private let attachment = DialogAttachment()
	private lazy var outsideTap = UITapGestureRecognizer(target: self, action: #selector(outside))

	init(_ modal: UIViewController, didClose: @escaping () -> Void) {
		self.modal = modal
		self.didClose = didClose
		super.init()
	}

	func present(from controller: UIViewController) {
		// UIAlertController owns its presentation delegate.
		if !(modal is UIAlertController) { modal.presentationController?.delegate = self }
		attachment.isUserInteractionEnabled = false
		attachment.didLeaveWindow = { [weak self] in
			// UIKit is still removing the presentation when this runs.
			DispatchQueue.main.async { self?.didClose() }
		}
		modal.view.addSubview(attachment)
		controller.present(modal, animated: true) { [weak self] in self?.watchOutsideTap() }
	}

	func close(animated: Bool, completion: @escaping () -> Void) {
		outsideTap.view?.removeGestureRecognizer(outsideTap)
		attachment.didLeaveWindow = nil
		guard modal.presentingViewController != nil, !modal.isBeingDismissed else {
			if let transition = modal.transitionCoordinator, transition.animate(alongsideTransition: nil, completion: { _ in completion() }) {
				return
			}
			completion()
			return
		}
		modal.dismiss(animated: animated, completion: completion)
	}

	func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { didClose() }

	func adaptivePresentationStyle(for controller: UIPresentationController) -> UIModalPresentationStyle {
		modal is DialogMenu ? .none : controller.presentationStyle
	}

	private func watchOutsideTap() {
		guard attachment.didLeaveWindow != nil, let alert = modal as? UIAlertController,
			alert.preferredStyle == .alert, alert.actions.count == 1 || alert.actions.contains(where: { $0.style == .cancel })
		else { return }
		outsideTap.delegate = self
		outsideTap.cancelsTouchesInView = false
		alert.view.window?.addGestureRecognizer(outsideTap)
	}

	func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
		!modal.view.bounds.contains(touch.location(in: modal.view))
	}

	@objc private func outside() { didClose() }
}

private final class DialogAttachment: UIView {
	var didLeaveWindow: (() -> Void)?
	private var wasOnWindow = false

	override func didMoveToWindow() {
		super.didMoveToWindow()
		if window == nil {
			if wasOnWindow { didLeaveWindow?() }
		} else {
			wasOnWindow = true
		}
	}
}
