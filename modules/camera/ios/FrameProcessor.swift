import AVFoundation
import Sveltynx

/// An app's own look at each picture of the camera, in Swift. `<CameraView frameProcessor="name">`
/// makes one when the camera starts. It gets the frames on a queue of its own; frames that come
/// while it is busy are dropped. What it returns, unless nil, goes to `onframeresult`: return nil
/// for most frames, as each result wakes JavaScript.
///
/// A module of the app cannot import this one, so the class is found by its Objective-C name and
/// has the method `processFrame:`:
///
/// ```swift
/// @objc(Brightness) final class Brightness: NSObject {
/// 	@objc func processFrame(_ frame: CMSampleBuffer) -> NSDictionary? { ... }
/// }
/// ```
///
/// and the package.json of its module names it:
///
/// ```json
/// "infoPlist": { "SveltynxFrameProcessors": { "brightness": "Brightness" } }
/// ```
final class FrameProcessor {
	private static let method = Selector(("processFrame:"))
	private let object: NSObject

	init(_ name: String) throws {
		let names = Bundle.main.object(forInfoDictionaryKey: "SveltynxFrameProcessors") as? [String: String] ?? [:]
		guard let found = names[name] else {
			throw ModuleError(
				"ERR_NO_FRAME_PROCESSOR",
				"The app has no frame processor \"\(name)\". A module names it in SveltynxFrameProcessors of its infoPlist")
		}
		guard let type = NSClassFromString(found) as? NSObject.Type, type.instancesRespond(to: Self.method) else {
			throw ModuleError("ERR_NO_FRAME_PROCESSOR", "\(found) is not an NSObject with processFrame:")
		}
		object = type.init()
	}

	func process(_ frame: CMSampleBuffer) -> [String: Any]? {
		object.perform(Self.method, with: frame)?.takeUnretainedValue() as? [String: Any]
	}
}

/// Gives the frames to the processor, and its results to the main thread.
final class Frames: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
	let queue = DispatchQueue(label: "dev.sveltynx.camera.frames")
	private let processor: FrameProcessor
	private let tell: ([String: Any]) -> Void

	init(_ processor: FrameProcessor, tell: @escaping ([String: Any]) -> Void) {
		self.processor = processor
		self.tell = tell
	}

	func captureOutput(_ output: AVCaptureOutput, didOutput frame: CMSampleBuffer, from connection: AVCaptureConnection) {
		guard let result = processor.process(frame) else { return }
		DispatchQueue.main.async { [tell] in tell(result) }
	}
}
