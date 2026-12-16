import Sveltynx
import UIKit

final class HapticsModule: NativeModule {
	override func define() {
		function("vibrate") { args in
			switch try args.string(0) {
			case "light": Self.impact(.light)
			case "soft": Self.impact(.soft)
			case "medium": Self.impact(.medium)
			case "rigid": Self.impact(.rigid)
			case "heavy": Self.impact(.heavy)
			case "selection": UISelectionFeedbackGenerator().selectionChanged()
			case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
			case "warning": UINotificationFeedbackGenerator().notificationOccurred(.warning)
			case "error": UINotificationFeedbackGenerator().notificationOccurred(.error)
			case let other: throw ModuleError("ERR_INVALID_ARGUMENT", "There is no haptic \"\(other)\"")
			}
			return nil
		}
	}

	private static func impact(_ style: UIImpactFeedbackGenerator.FeedbackStyle) {
		UIImpactFeedbackGenerator(style: style).impactOccurred()
	}
}
