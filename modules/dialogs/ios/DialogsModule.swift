import Sveltynx
import UIKit

final class DialogsModule: NativeModule {
	private struct Request {
		let id = UUID()
		let make: (UIViewController, @escaping (Any?) -> Void) throws -> UIViewController?
		let reply: CheckedContinuation<Any?, Error>
	}

	@MainActor private var waiting: [Request] = []
	@MainActor private var active: Request?
	@MainActor private var presentation: DialogPresentation?
	@MainActor private var isClosing = false
	@MainActor private var isDestroyed = false

	override func define() {
		asyncFunction("alert") { [weak self] args in try await self?.alert(args) }
		asyncFunction("actionSheet") { [weak self] args in try await self?.actionSheet(args) }
		asyncFunction("menu") { [weak self] args in try await self?.menu(args) }
		asyncFunction("pick") { [weak self] args in try await self?.pick(args.options(0)) }
		function("dismiss") { [weak self] _ in
			MainActor.assumeIsolated { self?.dismiss() }
			return nil
		}
	}

	override func onDestroy() {
		MainActor.assumeIsolated {
			isDestroyed = true
			dismiss()
		}
	}

	@MainActor private func dismiss() {
		let requests = waiting
		waiting.removeAll()
		for request in requests { request.reply.resume(returning: nil) }
		if let active { finish(active.id, with: nil, animated: false) }
	}

	@MainActor private func ask(
		_ make: @escaping (UIViewController, @escaping (Any?) -> Void) throws -> UIViewController?
	) async throws -> Any? {
		guard !isDestroyed else { return nil }
		return try await withCheckedThrowingContinuation { reply in
			waiting.append(Request(make: make, reply: reply))
			showNext()
		}
	}

	@MainActor private func showNext() {
		guard !isClosing, active == nil, !waiting.isEmpty else { return }
		let request = waiting.removeFirst()
		do {
			guard let controller, controller.viewIfLoaded?.window != nil,
				let modal = try request.make(controller, { [weak self] in self?.finish(request.id, with: $0) })
			else {
				request.reply.resume(returning: nil)
				return showNext()
			}
			modal.overrideUserInterfaceStyle = interfaceStyle
			modal.view.tintColor = UIColor(named: "AccentColor") ?? controller.view.tintColor
			let presentation = DialogPresentation(modal) { [weak self] in
				self?.finish(request.id, with: nil)
			}
			active = request
			self.presentation = presentation
			presentation.present(from: controller)
		} catch {
			request.reply.resume(throwing: error)
			showNext()
		}
	}

	@MainActor private func finish(_ id: UUID, with answer: Any?, animated: Bool = true) {
		guard let request = active, request.id == id, let presentation else { return }
		active = nil
		self.presentation = nil
		isClosing = true
		presentation.close(animated: animated) { [weak self] in
			self?.isClosing = false
			self?.showNext()
		}
		request.reply.resume(returning: answer)
	}

	@MainActor private func alert(_ args: Args) async throws -> Any? {
		let title = try args.string(0)
		let message = try args.stringOrNil(1)
		let buttons = try readButtons(args.list(2))
		return try await ask { _, answer in
			Self.alertController(.alert, title: title, message: message, buttons: buttons, answer: answer)
		}
	}

	@MainActor private func actionSheet(_ args: Args) async throws -> Any? {
		let buttons = try readButtons(args.list(0))
		let options = try args.options(1)
		let title = try options.stringOrNil("title")
		let message = try options.stringOrNil("message")
		let element = try options.intOrNil("at")
		return try await ask { [weak self] controller, answer in
			guard !buttons.isEmpty else { return nil }
			let alert = Self.alertController(.actionSheet, title: title, message: message, buttons: buttons, answer: answer)
			if let popover = alert.popoverPresentationController {
				let source = controller.view!
				popover.sourceView = source
				popover.sourceRect = element.flatMap { self?.frameOf($0, in: source) } ?? Self.center(of: source)
				if element == nil { popover.permittedArrowDirections = [] }
			}
			return alert
		}
	}

	@MainActor private func menu(_ args: Args) async throws -> Any? {
		let element = try args.int(0)
		let list = try args.list(1)
		let items = try (0..<list.count).map { try DialogMenu.Item(list.options($0)) }
		return try await ask { [weak self] controller, answer in
			guard !items.isEmpty else { return nil }
			let source = controller.view!
			guard let frame = self?.frameOf(element, in: source), !frame.isEmpty else {
				throw ModuleError("ERR_ELEMENT_GONE", "The menu's element is not on the page")
			}
			let menu = DialogMenu(items: items, answer: answer)
			menu.popoverPresentationController?.sourceView = source
			menu.popoverPresentationController?.sourceRect = frame
			return menu
		}
	}

	@MainActor private func pick(_ options: Options) async throws -> Any? {
		let question = try PickerQuestion(options)
		return try await ask { _, answer in DialogPicker(question: question, answer: answer) }
	}

	private struct Button {
		let text: String
		let style: UIAlertAction.Style

		init(_ options: Options) throws {
			switch try options.stringOrNil("style") {
			case "cancel": style = .cancel
			case "destructive": style = .destructive
			default: style = .default
			}
			text = try options.stringOrNil("text") ?? dialogText(style == .cancel ? "Cancel" : "OK")
		}
	}

	private func readButtons(_ list: Args) throws -> [Button] {
		try (0..<list.count).map { try Button(list.options($0)) }
	}

	@MainActor private static func alertController(
		_ style: UIAlertController.Style, title: String?, message: String?,
		buttons: [Button], answer: @escaping (Any?) -> Void
	) -> UIAlertController {
		let alert = UIAlertController(title: title, message: message, preferredStyle: style)
		var hasCancel = false
		for (index, button) in buttons.enumerated() {
			let cancels = button.style == .cancel
			// UIKit only supports one cancel action, and hides it in an iPad action sheet.
			let useCancel = !hasCancel && !(style == .actionSheet && buttons.count == 1 && alert.popoverPresentationController != nil)
			alert.addAction(UIAlertAction(title: button.text, style: cancels && !useCancel ? .default : button.style) { _ in
				answer(cancels ? nil : index)
			})
			hasCancel = hasCancel || cancels
		}
		return alert
	}

	private static func center(of view: UIView) -> CGRect {
		CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
	}
}

/// UIKit has translations for the standard dialog buttons.
func dialogText(_ key: String) -> String {
	Bundle(for: UIAlertController.self).localizedString(forKey: key, value: key, table: nil)
}
