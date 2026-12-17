// The app's own processing for `new AudioWorkletNode(context, "name")` on iOS. Not compiled yet.
import Foundation
import SveltynxAudioApi

/// Subclass it, and name the class in your package.json under `sveltynx.ios.infoPlist`:
///
/// ```json
/// "infoPlist": { "SveltynxAudioProcessors": { "bitcrusher": "my_sounds.Bitcrusher" } }
/// ```
///
/// where `my_sounds` is the package's Swift module (its name, with `_` for `-`, `@` and `/`).
/// A C function works too: `"bitcrusher": "native:create_bitcrusher"` (sveltynx_audio_processor.h).
open class AudioProcessor: NSObject {
	/// `options` is what the page gave as `processorOptions`.
	public required init(options: [String: Any], sampleRate: Double) {
		super.init()
	}

	/// On the sound thread, for each 128 frames: about every 3 ms. Do not allocate, lock or wait.
	open func process(
		input: UnsafePointer<UnsafePointer<Float>?>, output: UnsafePointer<UnsafeMutablePointer<Float>?>,
		channels: Int, frames: Int
	) {}
}

enum AudioProcessors {
	static func install() {
		sveltynx_audio_set_processor_finder { name, options, sampleRate, into in
			guard let name, let into,
				let names = Bundle.main.object(forInfoDictionaryKey: "SveltynxAudioProcessors") as? [String: String],
				let found = names[String(cString: name)]
			else { return 1 }
			if found.hasPrefix("native:") {
				let symbol = String(found.dropFirst("native:".count))
				guard let address = dlsym(UnsafeMutableRawPointer(bitPattern: -2), symbol) else { return 1 }  // RTLD_DEFAULT
				let create = unsafeBitCast(address, to: SveltynxCreateAudioProcessor.self)
				return create(into, options, sampleRate)
			}
			let given = options.flatMap { String(cString: $0).data(using: .utf8) }
				.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:]
			guard let type = NSClassFromString(found) as? AudioProcessor.Type else { return 1 }
			let processor = type.init(options: given, sampleRate: sampleRate)
			into.pointee.state = Unmanaged.passRetained(processor).toOpaque()
			into.pointee.process = { state, input, output, channels, frames in
				guard let state, let input, let output else { return }
				Unmanaged<AudioProcessor>.fromOpaque(state).takeUnretainedValue()
					.process(input: input, output: output, channels: Int(channels), frames: Int(frames))
			}
			into.pointee.destroy = { state in
				if let state { Unmanaged<AudioProcessor>.fromOpaque(state).release() }
			}
			return 0
		}
	}
}
