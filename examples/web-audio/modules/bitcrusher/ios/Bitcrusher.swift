import Foundation
import sveltynx_audio_api

/// Rounds each sample to a few levels: the sound of old game consoles.
final class Bitcrusher: AudioProcessor {
	private let steps: Float

	required init(options: [String: Any], sampleRate: Double) {
		steps = Float(pow(2, (options["bits"] as? NSNumber)?.doubleValue ?? 4) / 2)
		super.init(options: options, sampleRate: sampleRate)
	}

	override func process(
		input: UnsafePointer<UnsafePointer<Float>?>, output: UnsafePointer<UnsafeMutablePointer<Float>?>,
		channels: Int, frames: Int
	) {
		for channel in 0..<channels {
			guard let from = input[channel], let to = output[channel] else { continue }
			for i in 0..<frames { to[i] = (from[i] * steps).rounded() / steps }
		}
	}
}
