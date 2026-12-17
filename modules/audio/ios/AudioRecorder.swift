import AVFoundation
import Sveltynx

/// Records the microphone into a file in the caches, with AVAudioRecorder. Used on the main thread.
final class Recorder: NSObject, AVAudioRecorderDelegate {
	let id: String
	weak var owner: AudioModule?
	private var options: Options
	private var recorder: AVAudioRecorder?
	private var url: String?
	private var stopper: Timer?
	private var ticker: Timer?
	private var stopped: CheckedContinuation<Void, Never>?
	/// The page reads the status, so it gets it 10 times a second while recording.
	var observed = false {
		didSet { tick() }
	}

	init(id: String, options: Options, owner: AudioModule) {
		self.id = id
		self.options = options
		self.owner = owner
	}

	func prepare(_ newOptions: Options?) throws {
		if recorder?.isRecording == true { throw ModuleError("ERR_RECORDER_BUSY", "The recorder is recording") }
		if let newOptions { options = newOptions }
		discard()
		try Audio.startRecording()
		let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
			.appendingPathComponent("Audio", isDirectory: true)
		try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
		let file = folder.appendingPathComponent("recording-\(UUID().uuidString)\(try options.stringOrNil("extension") ?? ".m4a")")
		let made: AVAudioRecorder
		do {
			made = try AVAudioRecorder(url: file, settings: try settings())
		} catch {
			throw ModuleError("ERR_RECORDER_PREPARE", "The recorder could not start: \(error.localizedDescription)")
		}
		made.delegate = self
		made.isMeteringEnabled = try options.boolOrNil("isMeteringEnabled") ?? false
		guard made.prepareToRecord() else {
			throw ModuleError("ERR_RECORDER_PREPARE", "The recorder could not start")
		}
		recorder = made
		url = nil
		update()
	}

	/// Starts, or goes on after a pause. Stops by itself after `seconds` when given.
	func record(for seconds: Double?) throws {
		if recorder == nil { try prepare(nil) }
		guard let recorder else { return }
		if !recorder.isRecording { recorder.record() }
		stopper?.invalidate()
		if let seconds {
			stopper = Timer.scheduledTimer(withTimeInterval: max(0, seconds), repeats: false) { [weak self] _ in
				Task { @MainActor in await self?.stop() }
			}
		}
		tick()
	}

	func pause() {
		stopper?.invalidate()
		recorder?.pause()
		update()
	}

	/// Ends the file, and tells its address.
	@MainActor
	func stop() async -> [String: Any?] {
		stopper?.invalidate()
		ticker?.invalidate()
		guard let recorder else { return status() }
		let started = recorder.currentTime > 0 || recorder.isRecording
		let duration = recorder.currentTime
		await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
			stopped = done
			recorder.stop()
		}
		self.recorder = nil
		self.duration = duration
		url = started ? recorder.url.absoluteString : nil
		if !started { try? FileManager.default.removeItem(at: recorder.url) }
		Audio.stopRecording()
		emit("recording:\(id)", ["id": id, "isFinished": true, "hasError": false, "error": nil, "url": url])
		update()
		return status()
	}

	private var duration: TimeInterval = 0

	func audioRecorderDidFinishRecording(_ recorder: AVAudioRecorder, successfully flag: Bool) {
		stopped?.resume()
		stopped = nil
	}

	func audioRecorderEncodeErrorDidOccur(_ recorder: AVAudioRecorder, error: Error?) {
		discard()
		emit("recording:\(id)", [
			"id": id, "isFinished": true, "hasError": true,
			"error": error?.localizedDescription ?? "The recorder stopped", "url": nil,
		])
		update()
	}

	func status() -> [String: Any?] {
		var state: [String: Any?] = [
			"id": id,
			"canRecord": recorder != nil,
			"isRecording": recorder?.isRecording ?? false,
			"durationMillis": Int(((recorder?.currentTime ?? duration) * 1000).rounded()),
			"url": url,
		]
		if let recorder, recorder.isMeteringEnabled {
			recorder.updateMeters()
			state["metering"] = recorder.isRecording ? Double(max(-160, min(0, recorder.averagePower(forChannel: 0)))) : -160.0
		} else if (try? options.boolOrNil("isMeteringEnabled")) == true {
			state["metering"] = -160.0
		}
		return state
	}

	func release() {
		stopper?.invalidate()
		ticker?.invalidate()
		discard()
	}

	private func discard() {
		guard let recorder else { return }
		recorder.delegate = nil
		recorder.stop()
		recorder.deleteRecording()
		self.recorder = nil
		duration = 0
		stopped?.resume()
		stopped = nil
		Audio.stopRecording()
	}

	private func emit(_ event: String, _ data: [String: Any?]) {
		owner?.emit(event, data)
	}

	private func update() {
		if observed { emit("recorder:\(id)", status()) }
	}

	private func tick() {
		ticker?.invalidate()
		update()
		guard observed, recorder?.isRecording == true else { return }
		ticker = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in
			guard let self else { return }
			if self.recorder?.isRecording == true { self.update() } else { self.ticker?.invalidate() }
		}
	}

	/// AVAudioRecorder's settings, from the options for iOS.
	private func settings() throws -> [String: Any] {
		var settings: [String: Any] = [
			AVSampleRateKey: try options.doubleOrNil("sampleRate") ?? 44100,
			AVNumberOfChannelsKey: try options.intOrNil("numberOfChannels") ?? 2,
			AVEncoderBitRateKey: try options.intOrNil("bitRate") ?? 128_000,
			AVEncoderAudioQualityKey: try options.intOrNil("audioQuality") ?? AVAudioQuality.max.rawValue,
		]
		settings[AVFormatIDKey] = try format()
		if let depth = try options.intOrNil("linearPCMBitDepth") { settings[AVLinearPCMBitDepthKey] = depth }
		if let big = try options.boolOrNil("linearPCMIsBigEndian") { settings[AVLinearPCMIsBigEndianKey] = big }
		if let float = try options.boolOrNil("linearPCMIsFloat") { settings[AVLinearPCMIsFloatKey] = float }
		return settings
	}

	/// The format as Core Audio's four letters, such as "aac ", or as its number.
	private func format() throws -> UInt32 {
		if let number = try? options.intOrNil("outputFormat") { return UInt32(number) }
		let code = try options.stringOrNil("outputFormat") ?? "aac "
		let bytes = Array(code.utf8)
		guard bytes.count == 4 else {
			throw ModuleError("ERR_INVALID_ARGUMENT", "There is no output format \"\(code)\"")
		}
		return bytes.reduce(0) { $0 << 8 | UInt32($1) }
	}
}
