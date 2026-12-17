import AVFoundation
import Sveltynx

/// Players of AVFoundation. JavaScript and they live on the main thread.
final class AudioModule: NativeModule {
	private var players: [String: Player] = [:]
	private var active = true

	override func define() {
		function("create") { [unowned self] args in
			let id = try args.string(0)
			if players[id] != nil { throw ModuleError("ERR_PLAYER_EXISTS", "There is a player \(id) already") }
			let interval = try args.options(3).doubleOrNil("updateInterval") ?? 500
			let player = Player(id: id, interval: max(interval, 50) / 1000) { [weak self] event, status in
				self?.emit(event, status)
			}
			players[id] = player
			try player.replace(try args.stringOrNil(1), headers: try Self.headers(args, 2))
			Self.startSession()
			return nil
		}
		function("status") { [unowned self] args in try player(args).status() }
		function("play") { [unowned self] args in
			if active { try player(args).play() }
			return nil
		}
		function("pause") { [unowned self] args in
			try player(args).av.pause()
			return nil
		}
		asyncFunction("seekTo") { [unowned self] args in
			let (id, seconds) = (try args.string(0), try args.double(1))
			let player = try await MainActor.run { try self.player(id) }
			await player.seek(to: seconds)
			return nil
		}
		function("set") { [unowned self] args in
			let player = try player(args)
			let values = try args.options(1)
			if let volume = try values.doubleOrNil("volume") { player.av.volume = Float(volume) }
			if let muted = try values.boolOrNil("muted") { player.av.isMuted = muted }
			if let loop = try values.boolOrNil("loop") { player.loop = loop }
			if let rate = try values.doubleOrNil("rate") { player.rate = Float(rate) }
			player.update()
			return nil
		}
		function("replace") { [unowned self] args in
			try player(args).replace(try args.stringOrNil(1), headers: try Self.headers(args, 2))
			return nil
		}
		function("remove") { [unowned self] args in
			players.removeValue(forKey: try args.string(0))?.stop()
			return nil
		}
		asyncFunction("setAudioMode") { args in
			try await MainActor.run { try Self.setMode(try args.options(0)) }
			return nil
		}
		asyncFunction("setActive") { [unowned self] args in
			let on = try args.bool(0)
			await MainActor.run {
				active = on
				if !on { players.values.forEach { $0.av.pause() } }
			}
			try AVAudioSession.sharedInstance().setActive(on, options: on ? [] : .notifyOthersOnDeactivation)
			return nil
		}
	}

	private func player(_ args: Args) throws -> Player { try player(try args.string(0)) }

	private func player(_ id: String) throws -> Player {
		guard let player = players[id] else {
			throw ModuleError("ERR_PLAYER_REMOVED", "This audio player was removed")
		}
		return player
	}

	private static func headers(_ args: Args, _ index: Int) throws -> [String: String] {
		let options = try args.options(index)
		var headers: [String: String] = [:]
		for key in options.keys { headers[key] = try options.string(key) }
		return headers
	}

	override func onObserve(_ event: String, observed: Bool) {
		guard event.hasPrefix("status:") else { return }
		players[String(event.dropFirst("status:".count))]?.observed = observed
	}

	// Playing in the background comes with the lock screen.
	override func onBackground() {
		players.values.forEach { $0.av.pause() }
	}

	override func onDestroy() {
		players.values.forEach { $0.stop() }
		players = [:]
	}

	/// The session belongs to the whole app. Until JavaScript says otherwise, sound plays also when
	/// the phone is on silent, as with Expo.
	private static var mode = (silent: true, interruption: "doNotMix", recording: false)

	private static func startSession() {
		try? apply()
	}

	private static func setMode(_ values: Options) throws {
		let interruption = try values.stringOrNil("interruptionMode") ?? mode.interruption
		guard ["mixWithOthers", "doNotMix", "doNotMixPersistent", "duckOthers"].contains(interruption) else {
			throw ModuleError("ERR_INVALID_ARGUMENT", "There is no interruption mode \"\(interruption)\"")
		}
		if try values.boolOrNil("shouldPlayInBackground") == true {
			throw ModuleError(
				"ERR_UNSUPPORTED",
				"Playing in the background comes with the lock screen, in a later version of @sveltynx/audio"
			)
		}
		mode = (
			silent: try values.boolOrNil("playsInSilentMode") ?? mode.silent,
			interruption: interruption,
			recording: try values.boolOrNil("allowsRecording") ?? mode.recording
		)
		try apply()
	}

	private static func apply() throws {
		var options: AVAudioSession.CategoryOptions = []
		switch mode.interruption {
		case "mixWithOthers": options.insert(.mixWithOthers)
		case "duckOthers": options.insert(.duckOthers)
		default: break
		}
		let category: AVAudioSession.Category =
			mode.recording ? .playAndRecord : mode.silent ? .playback : .soloAmbient
		if category == .playAndRecord { options.insert(.defaultToSpeaker) }
		// Ambient sound always mixes, so a mode that does not mix plays on silent.
		try AVAudioSession.sharedInstance().setCategory(category, mode: .default, options: options)
		try AVAudioSession.sharedInstance().setActive(true)
	}
}

private final class Player: NSObject {
	let id: String
	let av = AVPlayer()
	var observed = false {
		didSet { observeTime() }
	}
	var loop = false
	var rate: Float = 1 {
		didSet { if av.timeControlStatus != .paused { av.rate = rate } }
	}
	private let interval: Double
	private let send: (String, [String: Any?]) -> Void
	private var error: String?
	private var finished = false
	private var watching: [NSKeyValueObservation] = []
	private var timeObserver: Any?
	private var ended: NSObjectProtocol?
	private var interruption: NSObjectProtocol?
	private var pausedByInterruption = false

	init(id: String, interval: Double, send: @escaping (String, [String: Any?]) -> Void) {
		self.id = id
		self.interval = interval
		self.send = send
		super.init()
		av.automaticallyWaitsToMinimizeStalling = true
		watching.append(av.observe(\.timeControlStatus) { [weak self] _, _ in self?.changed() })
		// A call, or an alarm, pauses the session. Afterwards it plays on if iOS says so.
		interruption = NotificationCenter.default.addObserver(
			forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
		) { [weak self] note in
			guard let self, let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
				let type = AVAudioSession.InterruptionType(rawValue: raw)
			else { return }
			if type == .began {
				pausedByInterruption = av.timeControlStatus != .paused
			} else {
				let raw = note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
				if pausedByInterruption, AVAudioSession.InterruptionOptions(rawValue: raw).contains(.shouldResume) {
					av.playImmediately(atRate: rate)
				}
				pausedByInterruption = false
			}
			changed()
		}
	}

	func replace(_ uri: String?, headers: [String: String]) throws {
		error = nil
		if let ended { NotificationCenter.default.removeObserver(ended) }
		watching.removeSubrange(1...)
		guard let uri else {
			av.replaceCurrentItem(with: nil)
			update()
			return
		}
		guard let url = URL(string: uri) else {
			throw ModuleError("ERR_INVALID_ARGUMENT", "\"\(uri)\" is not an address")
		}
		let asset = AVURLAsset(url: url, options: headers.isEmpty ? nil : ["AVURLAssetHTTPHeaderFieldsKey": headers])
		let item = AVPlayerItem(asset: asset)
		watching.append(item.observe(\.status) { [weak self] item, _ in
			if item.status == .failed { self?.error = item.error?.localizedDescription ?? "The sound cannot be played" }
			self?.changed()
		})
		watching.append(item.observe(\.duration) { [weak self] _, _ in self?.changed() })
		ended = NotificationCenter.default.addObserver(
			forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main
		) { [weak self] _ in self?.didEnd() }
		av.replaceCurrentItem(with: item)
		update()
	}

	func play() throws {
		guard let item = av.currentItem else { return }
		// At the end, play starts again, as on Android.
		if item.duration.isNumeric, item.currentTime() >= item.duration { item.seek(to: .zero, completionHandler: nil) }
		av.playImmediately(atRate: rate)
	}

	func seek(to seconds: Double) async {
		guard let item = await MainActor.run(body: { av.currentItem }) else { return }
		let time = CMTime(seconds: seconds, preferredTimescale: 1000)
		_ = await item.seek(to: time, toleranceBefore: .zero, toleranceAfter: .zero)
		await MainActor.run { update() }
	}

	private func didEnd() {
		finished = true
		update()
		finished = false
		if loop {
			av.seek(to: .zero)
			av.playImmediately(atRate: rate)
		}
	}

	func status() -> [String: Any?] {
		let item = av.currentItem
		let duration = item?.duration ?? .invalid
		return [
			"id": id,
			"currentTime": max(0, av.currentTime().seconds.isFinite ? av.currentTime().seconds : 0),
			"duration": duration.isNumeric ? duration.seconds : 0,
			"playing": av.timeControlStatus == .playing,
			"isLoaded": item?.status == .readyToPlay,
			"isBuffering": av.timeControlStatus == .waitingToPlayAtSpecifiedRate,
			"didJustFinish": finished,
			"loop": loop,
			"mute": av.isMuted,
			"volume": Double(av.volume),
			"playbackRate": Double(rate),
			"error": error,
		]
	}

	func update() {
		if observed { send("status:\(id)", status()) }
	}

	private func changed() {
		update()
		observeTime()
	}

	/// The time moves while it plays, so it is told every interval, and only to who listens.
	private func observeTime() {
		let wanted = observed && av.timeControlStatus == .playing
		if wanted == (timeObserver != nil) { return }
		if let timeObserver {
			av.removeTimeObserver(timeObserver)
			self.timeObserver = nil
		} else {
			timeObserver = av.addPeriodicTimeObserver(
				forInterval: CMTime(seconds: interval, preferredTimescale: 1000), queue: .main
			) { [weak self] _ in self?.update() }
		}
	}

	func stop() {
		av.pause()
		if let timeObserver { av.removeTimeObserver(timeObserver) }
		timeObserver = nil
		watching.forEach { $0.invalidate() }
		watching = []
		for observer in [ended, interruption].compactMap({ $0 }) { NotificationCenter.default.removeObserver(observer) }
		av.replaceCurrentItem(with: nil)
	}
}
