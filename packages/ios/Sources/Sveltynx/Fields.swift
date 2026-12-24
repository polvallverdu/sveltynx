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
}
