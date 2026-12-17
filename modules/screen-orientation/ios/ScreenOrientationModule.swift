import Sveltynx
import UIKit

final class ScreenOrientationModule: NativeModule {
	private static let masks: [UIInterfaceOrientationMask] = [
		.allButUpsideDown, .all, .portrait.union(.portraitUpsideDown), .portrait,
		.portraitUpsideDown, .landscape, .landscapeLeft, .landscapeRight,
	]
	private static let single: [UIInterfaceOrientationMask] = [.portrait, .portraitUpsideDown, .landscapeLeft, .landscapeRight]
	private var lastGeometry: [Int]?
	private var mask: UIInterfaceOrientationMask?

	override func define() {
		asyncFunction("lock", on: { _ in .main }) { [weak self] args in
			let index = try args.int(0)
			try self?.apply(Self.masks.indices.contains(index) ? Self.masks[index] : [])
			return nil
		}
		asyncFunction("lockPlatform", on: { _ in .main }) { [weak self] args in
			let values = try args.list(0)
			var allowed: UIInterfaceOrientationMask = []
			for i in 0..<values.count {
				let index = try values.int(i) - 1
				guard Self.single.indices.contains(index) else {
					throw ModuleError("ERR_INVALID_ORIENTATION_LOCK", "Invalid screen orientation")
				}
				allowed.insert(Self.single[index])
			}
			try self?.apply(allowed)
			return nil
		}
		asyncFunction("supportsOrientationLock", on: { _ in .main }) { [weak self] args in
			let index = try args.int(0)
			return Self.masks.indices.contains(index) && self?.supports(Self.masks[index]) == true
		}
		asyncFunction("getOrientation", on: { _ in .main }) { [weak self] _ in self?.orientation() ?? 0 }
		asyncFunction("getOrientationLock", on: { _ in .main }) { [weak self] _ in self?.lock() ?? 9 }
		asyncFunction("getPlatformOrientationLock", on: { _ in .main }) { [weak self] _ in
			let mask = self?.currentMask ?? .allButUpsideDown
			return Self.single.indices.compactMap { mask.contains(Self.single[$0]) ? $0 + 1 : nil }
		}
	}

	private var scene: UIWindowScene? { rootController?.viewIfLoaded?.window?.windowScene }
	private var currentMask: UIInterfaceOrientationMask {
		mask ?? (UIDevice.current.userInterfaceIdiom == .pad ? .all : .allButUpsideDown)
	}

	private func supports(_ mask: UIInterfaceOrientationMask) -> Bool {
		!mask.isEmpty && (!mask.contains(.portraitUpsideDown) || (rootController?.view.safeAreaInsets.bottom ?? 0) == 0)
	}

	private func apply(_ mask: UIInterfaceOrientationMask) throws {
		guard supports(mask) else {
			throw ModuleError("ERR_UNSUPPORTED_ORIENTATION_LOCK", "The screen does not support these orientations")
		}
		self.mask = mask
		rootController?.interfaceOrientationMask = mask
		refresh(mask)
	}

	private func refresh(_ mask: UIInterfaceOrientationMask) {
		if #available(iOS 16.0, *) {
			rootController?.setNeedsUpdateOfSupportedInterfaceOrientations()
			scene?.requestGeometryUpdate(.iOS(interfaceOrientations: mask))
		} else {
			UIViewController.attemptRotationToDeviceOrientation()
		}
	}

	private func orientation() -> Int {
		switch scene?.interfaceOrientation {
		case .portrait: return 1
		case .portraitUpsideDown: return 2
		case .landscapeLeft: return 3
		case .landscapeRight: return 4
		default: return 0
		}
	}

	private func lock() -> Int { Self.masks.firstIndex(of: currentMask) ?? 8 }

	override func onObserve(_ event: String, observed: Bool) {
		guard event == "change" else { return }
		let notification = SveltynxViewController.interfaceGeometryDidChange
		if observed {
			lastGeometry = geometry()
			NotificationCenter.default.addObserver(self, selector: #selector(changed), name: notification, object: rootController)
		} else {
			NotificationCenter.default.removeObserver(self, name: notification, object: rootController)
			lastGeometry = nil
		}
	}

	private func geometry() -> [Int] {
		let traits = rootController?.traitCollection
		return [orientation(), traits?.verticalSizeClass.rawValue ?? 0, traits?.horizontalSizeClass.rawValue ?? 0]
	}

	@objc private func changed() {
		let geometry = geometry()
		guard geometry != lastGeometry else { return }
		lastGeometry = geometry
		emit("change", [
			"orientationLock": lock(),
			"orientationInfo": [
				"orientation": geometry[0], "verticalSizeClass": geometry[1], "horizontalSizeClass": geometry[2],
			],
		])
	}

	override func onDestroy() {
		NotificationCenter.default.removeObserver(self)
		if mask != nil {
			mask = nil
			rootController?.interfaceOrientationMask = nil
			refresh(currentMask)
		}
	}
}
