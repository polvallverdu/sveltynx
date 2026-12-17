// The Web Audio API on iOS: the page's operations go to the engine (cpp/sveltynx/ios/Engine.mm), as on
// Android. Not compiled yet: the iOS half waits for a Mac to build and test it.
import AVFoundation
import Sveltynx
import SveltynxAudioApi

final class AudioApiModule: NativeModule {
	private var engine: OpaquePointer?

	override func define() {
		AudioProcessors.install()
		function("run") { [unowned self] args in
			let json = Array(try args.string(0).utf8)
			let bytes = try args.dataOrNil(1) ?? Data()
			let engine = self.started()
			var answer: UnsafePointer<CChar>?
			var answerSize = 0
			var answerBytes: UnsafePointer<UInt8>?
			var answerBytesSize = 0
			json.withUnsafeBufferPointer { text in
				bytes.withUnsafeBytes { raw in
					text.withMemoryRebound(to: CChar.self) { chars in
						sveltynx_audio_engine_run(
							engine, chars.baseAddress, chars.count,
							raw.bindMemory(to: UInt8.self).baseAddress, raw.count,
							&answer, &answerSize, &answerBytes, &answerBytesSize)
					}
				}
			}
			return Self.message(answer, answerSize, answerBytes, answerBytesSize)
		}
		function("sampleRate") { _ in AVAudioSession.sharedInstance().sampleRate }
	}

	private func started() -> OpaquePointer {
		if let engine { return engine }
		let made = sveltynx_audio_engine_create({ context, json, jsonSize, bytes, size in
			let module = Unmanaged<AudioApiModule>.fromOpaque(context!).takeUnretainedValue()
			module.emit("events", AudioApiModule.message(json, jsonSize, bytes, size))
		}, Unmanaged.passUnretained(self).toOpaque())!
		engine = made
		return made
	}

	/// What the page reads: the JSON, and the bytes only when there are some.
	private static func message(
		_ json: UnsafePointer<CChar>?, _ jsonSize: Int, _ bytes: UnsafePointer<UInt8>?, _ size: Int
	) -> [String: Any] {
		let text = json.map { String(decoding: UnsafeRawBufferPointer(start: $0, count: jsonSize), as: UTF8.self) } ?? "null"
		guard let bytes, size > 0 else { return ["json": text] }
		return ["json": text, "bytes": Data(bytes: bytes, count: size)]
	}

	override func onDestroy() {
		if let engine { sveltynx_audio_engine_destroy(engine) }
		engine = nil
	}
}
