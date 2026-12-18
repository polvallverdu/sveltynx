import Lynx
import LynxServiceAPI
import UIKit

/// Loads pictures for Lynx image elements and styles.
@objc(SveltynxPictureService)
final class PictureService: NSObject, LynxServiceImageProtocol {
	private static let shared = PictureService()

	@objc static func sharedInstance() -> PictureService { shared }

	static func install() {
		guard let proto = NSProtocolFromString("LynxServiceImageProtocol") else { return }
		LynxServices.registerService(withProtocol: PictureService.self, protocol: proto)
	}

	// MARK: Loading

	/// Lynx passes nil for the element when it loads a background.
	func loadNewImage(
		from url: LynxURL, size: CGSize, enableGenericFetcher: Bool, contextInfo: [AnyHashable: Any],
		processors: [Any], completed: @escaping LynxImageLoadCompletionBlock, lynxUIImage: LynxUIImage?
	) -> () -> Void {
		guard let asked = url.url else { return {} }
		let pictureView = lynxUIImage?.view() as? PictureView
		let placeholder = url.type == .placeholder
		pictureView?.track(nil, placeholder: placeholder)
		let address = asked.absoluteString
		let skips = contextInfo[LynxImageSkipRedirection] as? Bool ?? false
		var target = skips && !address.hasPrefix("asset:///") ? address : Assets.redirect(address)
		if target.hasPrefix("Resource/"), let resource = Bundle.main.url(forResource: target, withExtension: nil) {
			target = resource.absoluteString
		}
		url.redirectedURL = URL(string: target) ?? asked
		let filters = processors.compactMap { $0 as? LynxImageProcessor }

		var need = PictureNeed()
		if let view = lynxUIImage?.view() as? UIView {
			// A filter counts in the picture's own pixels, and `center` does not resize it.
			if filters.isEmpty, view.contentMode != .center {
			let scale = view.window?.screen.scale ?? UIScreen.main.scale
				need.box = CGSize(width: size.width * scale, height: size.height * scale)
				need.fits = view.contentMode == .scaleAspectFit
			}
		} else {
			need.asFrames = true
		}

		if let image = PictureLoader.shared.ready(target, need) {
			url.fromMemoryCache = true
			// At once, or a list would show an empty box for a moment when it uses a row again.
			onMain { self.filter(image, filters) { completed($0, nil, asked) } }
			return {}
		}
		url.fromMemoryCache = false
		let priorities = ["high": URLSessionTask.highPriority, "low": URLSessionTask.lowPriority]
		let priority = priorities[contextInfo[LynxImageRequestPriority] as? String ?? ""]
		let start: PictureRequest.Start = { done in
			PictureLoader.shared.load(target, need, priority: priority ?? URLSessionTask.defaultPriority) { result in
				switch result {
				case .success(let image): self.filter(image, filters) { done(.success($0)) }
				case .failure: done(result)
				}
			}
		}
		let deliver: (Result<UIImage, Error>) -> Void = { result in
			switch result {
			case .success(let image): completed(image, nil, asked)
			case .failure(let error): completed(nil, error, asked)
			}
		}
		guard let pictureView else { return start(deliver) }
		let request = PictureRequest(start: start, done: deliver)
		pictureView.track(request, placeholder: placeholder)
		return { request.cancel() }
	}

	private func onMain(_ work: @escaping () -> Void) {
		if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
	}

	/// `blur-radius` takes its time. `cap-insets` only marks the picture.
	private func filter(_ image: UIImage, _ filters: [LynxImageProcessor], done: @escaping (UIImage) -> Void) {
		let quick = filters.filter { $0 is LynxNinePatchImageProcessor }
		let slow = filters.filter { !($0 is LynxNinePatchImageProcessor) }
		let image = quick.reduce(image) { $1.processImage($0) }
		if slow.isEmpty { return done(image) }
		DispatchQueue.global(qos: .userInitiated).async {
			let image = slow.reduce(image) { $1.processImage($0) }
			DispatchQueue.main.async { done(image) }
		}
	}

	func prefetchImage(_ url: LynxURL, params: [AnyHashable: Any]?) { prefetchImage(url, params: params, completed: nil) }

	func prefetchImage(_ url: LynxURL, params: [AnyHashable: Any]?, completed: LynxImageLoadCompletionBlock?) {
		guard let asked = url.url else { return }
		let screen = UIScreen.main.nativeBounds.size
		_ = PictureLoader.shared.load(Assets.redirect(asked.absoluteString), PictureNeed(box: screen, fits: true)) { result in
			guard case .failure(let error) = result else { completed?(nil, nil, asked); return }
			completed?(nil, error, asked)
		}
	}

	func decodeImage(_ data: Data) -> UIImage { UIImage(data: data) ?? UIImage() }

	func getMappedCategorizedPicErrorCode(_ code: NSNumber) -> NSNumber {
		switch code.intValue {
		case CocoaError.fileReadCorruptFile.rawValue: return ECLynxResourceImagePicSource as NSNumber
		case URLError.badURL.rawValue, URLError.unsupportedURL.rawValue: return ECLynxResourceImageFromUserOrDesign as NSNumber
		case 100..<600, ..<0: return ECLynxResourceImageFromNetworkOrOthers as NSNumber
		default: return ECLynxResourceException as NSNumber
		}
	}

	// MARK: Pictures that move

	func imageView() -> UIImageView { PictureView() }

	func checkImageType(_ view: Any) -> Bool { view is PictureView }

	func isAnimatedImage(_ image: UIImage) -> Bool { (image as? Picture)?.film != nil }

	/// Lynx calls it before it shows a picture that moves, so it starts again with no limit.
	func setAutoPlay(_ view: Any, value: Bool) {
		guard let view = view as? PictureView else { return }
		view.playsAlone = value
		view.loops = 0
		view.cachesFrames = true
	}

	func setFrameCacheAutomatically(_ view: Any, value: Bool) {
		(view as? PictureView)?.cachesFrames = value
	}

	func handleAnimatedImage(_ image: UIImage, view: UIImageView, loopCount: Int) {
		(view as? PictureView)?.loops = loopCount
		view.image = image
	}

	func registerAnimatedImageCallback(_ view: Any, ui: LynxUIImage) {
		(view as? PictureView)?.onEvent = { [weak ui] name in
			guard let ui else { return }
			ui.context?.eventEmitter?.send(LynxDetailEvent(name: name, targetSign: ui.sign, detail: [:]))
		}
	}

	func restartImageIfPossible(_ view: Any, callback: LynxUIMethodCallbackBlock?) -> Bool {
		guard let view = view as? PictureView else { return false }
		view.restart()
		callback?(Int32(kUIMethodSuccess.rawValue), "Animation restarted.")
		return true
	}

	func pauseImage(_ view: Any, callback: LynxUIMethodCallbackBlock?) {
		(view as? PictureView)?.pause()
		callback?(Int32(kUIMethodSuccess.rawValue), "Animation paused.")
	}

	func resumeImage(_ view: Any, callback: LynxUIMethodCallbackBlock?) {
		(view as? PictureView)?.play()
		callback?(Int32(kUIMethodSuccess.rawValue), "Animation resumed.")
	}

	func stopImage(_ view: Any, callback: LynxUIMethodCallbackBlock?) {
		(view as? PictureView)?.stop()
		callback?(Int32(kUIMethodSuccess.rawValue), "Animation stopped.")
	}

	// MARK: Reporting hooks

	func addAnimatedImageCallBack(_ view: Any, ui: LynxUIImage) {}
	func appendExtraImageLoadDetail(forEvent image: UIImage, originalDetail: NSMutableDictionary) {}
	func reportResourceStatus(_ view: LynxView, data: NSMutableDictionary, extra: [AnyHashable: Any]?) {}
}
