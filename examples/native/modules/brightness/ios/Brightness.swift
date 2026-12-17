import AVFoundation

/// How bright the camera's picture is, from 0 to 255, twice a second: the example of a frame processor.
@objc(Brightness)
final class Brightness: NSObject {
	private var told = 0.0

	@objc func processFrame(_ frame: CMSampleBuffer) -> NSDictionary? {
		let now = ProcessInfo.processInfo.systemUptime
		guard now - told >= 0.5, let pixels = CMSampleBufferGetImageBuffer(frame) else { return nil }
		told = now
		CVPixelBufferLockBaseAddress(pixels, .readOnly)
		defer { CVPixelBufferUnlockBaseAddress(pixels, .readOnly) }
		// The camera gives YUV: the first plane is the light of each pixel. Every 16th pixel is enough.
		guard let base = CVPixelBufferGetBaseAddressOfPlane(pixels, 0) else { return nil }
		let width = CVPixelBufferGetWidthOfPlane(pixels, 0)
		let height = CVPixelBufferGetHeightOfPlane(pixels, 0)
		let row = CVPixelBufferGetBytesPerRowOfPlane(pixels, 0)
		let bytes = base.assumingMemoryBound(to: UInt8.self)
		var sum = 0
		var count = 0
		for y in stride(from: 0, to: height, by: 16) {
			for x in stride(from: 0, to: width, by: 16) {
				sum += Int(bytes[y * row + x])
				count += 1
			}
		}
		return ["brightness": Double(sum) / Double(max(count, 1)), "width": width, "height": height] as NSDictionary
	}
}
