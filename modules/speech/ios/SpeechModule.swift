import AVFoundation
import Sveltynx

final class SpeechModule: NativeModule, AVSpeechSynthesizerDelegate {
	private lazy var synthesizer: AVSpeechSynthesizer = {
		let synthesizer = AVSpeechSynthesizer()
		synthesizer.delegate = self
		return synthesizer
	}()
	private var utterances: [ObjectIdentifier: String] = [:]

	override func define() {
		asyncFunction("speak", on: { _ in .main }) { [weak self] args in
			try self?.speak(id: args.string(0), text: args.string(1), options: args.options(2))
			return nil
		}
		asyncFunction("getVoices") { _ in
			AVSpeechSynthesisVoice.speechVoices().map {
				["identifier": $0.identifier, "name": $0.name,
				 "quality": $0.quality == .enhanced ? "Enhanced" : "Default", "language": $0.language]
			}
		}
		asyncFunction("isSpeaking", on: { _ in .main }) { [weak self] _ in self?.synthesizer.isSpeaking ?? false }
		asyncFunction("stop", on: { _ in .main }) { [weak self] _ in
			self?.stop()
			return nil
		}
		asyncFunction("pause", on: { _ in .main }) { [weak self] _ in
			self?.synthesizer.pauseSpeaking(at: .immediate)
			return nil
		}
		asyncFunction("resume", on: { _ in .main }) { [weak self] _ in
			self?.synthesizer.continueSpeaking()
			return nil
		}
	}

	private func speak(id: String, text: String, options: Options) throws {
		let utterance = AVSpeechUtterance(string: text)
		if let language = try options.stringOrNil("language") {
			utterance.voice = AVSpeechSynthesisVoice(language: language)
		}
		if let identifier = try options.stringOrNil("voice") {
			guard let voice = AVSpeechSynthesisVoice(identifier: identifier) else {
				throw ModuleError("ERR_INVALID_VOICE", "The voice \(identifier) is unavailable")
			}
			utterance.voice = voice
		}
		if let pitch = try options.doubleOrNil("pitch") { utterance.pitchMultiplier = Float(pitch) }
		if let rate = try options.doubleOrNil("rate") {
			utterance.rate = Float(rate) * AVSpeechUtteranceDefaultSpeechRate
		}
		if let volume = try options.doubleOrNil("volume") { utterance.volume = Float(min(max(volume, 0), 1)) }
		if let useSession = try options.boolOrNil("useApplicationAudioSession") {
			synthesizer.usesApplicationAudioSession = useSession
		}
		utterances[ObjectIdentifier(utterance)] = id
		synthesizer.speak(utterance)
	}

	private func stop() {
		guard !utterances.isEmpty else { return }
		let ids = Array(utterances.values)
		utterances.removeAll()
		synthesizer.stopSpeaking(at: .immediate)
		for id in ids { emit("event", ["id": id, "type": "stopped"]) }
	}

	private func result(_ type: String, _ utterance: AVSpeechUtterance, range: NSRange? = nil) {
		let key = ObjectIdentifier(utterance)
		DispatchQueue.main.async { [weak self] in
			guard let self, let id = utterances[key] else { return }
			var event: [String: Any] = ["id": id, "type": type]
			if let range {
				event["charIndex"] = range.location
				event["charLength"] = range.length
			}
			if type == "done" || type == "stopped" { utterances.removeValue(forKey: key) }
			emit("event", event)
		}
	}

	func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) {
		result("started", utterance)
	}

	func speechSynthesizer(
		_ synthesizer: AVSpeechSynthesizer, willSpeakRangeOfSpeechString range: NSRange, utterance: AVSpeechUtterance
	) {
		result("boundary", utterance, range: range)
	}

	func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
		result("done", utterance)
	}

	func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
		result("stopped", utterance)
	}

	override func onDestroy() { stop() }
}
