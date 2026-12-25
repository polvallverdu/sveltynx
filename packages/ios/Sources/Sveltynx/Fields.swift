import Lynx
import XElement

// Lynx draws an element's background and border again once its props changed. Its fields leave that
// step out, so theirs stayed as they were until the field got another size: white after a switch to
// the dark theme, and without the color of an error.

/// Lynx's `<input>`.
final class InputElement: LynxUIInput {
	override func onNodeReady() {
		super.onNodeReady()
		backgroundManager?.applyEffect()
	}
}

/// Lynx's `<textarea>`.
final class TextareaElement: LynxUITextArea {
	override func onNodeReady() {
		super.onNodeReady()
		backgroundManager?.applyEffect()
	}

	/// The height of the text, which the layout adds the padding to. Lynx gives it with the padding, so
	/// that came twice. It also asks how high the text was, so a field stayed high after a line left it.
	override func adjustViewSize(_ size: CGSize) -> CGSize {
		let field = view()
		var size = size
		if field.hasText, field.bounds.width > 0 {
			size.height = field.sizeThatFits(CGSize(width: field.bounds.width, height: .greatestFiniteMagnitude)).height
		}
		size = super.adjustViewSize(size)
		size.height = max(0, size.height - field.textContainerInset.top - field.textContainerInset.bottom)
		return size
	}
}
