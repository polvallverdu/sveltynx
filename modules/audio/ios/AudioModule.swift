import AVFoundation
import MediaPlayer
import Sveltynx
import UIKit

/// What JavaScript can do with the players. They live outside a page, because the one on the lock
/// screen plays on after its page is gone. All of it runs on the main thread.
final class AudioModule: NativeModule {
	override func define() {
		Audio.page = self

		function("create") { [unowned self] args in
			let options = try args.options(1)
			let interval = try options.doubleOrNil("updateInterval") ?? 500
			let player = Player(id: Audio.nextId(), interval: max(interval, 50) / 1000, owner: self)
			Audio.players[player.id] = player
			if let loop = try options.stringOrNil("loop") { try player.setLoop(loop) }
			player.replace(try Self.sources(try args.list(0)))
			Audio.startSession()
			return player.id
		}
		function("status") { args in try Self.player(args).status() }
		function("play") { args in
			if Audio.active { try Self.player(args).play() }
			return nil
		}
		function("pause") { args in
			try Self.player(args).pause()
			return nil
		}
		asyncFunction("seekTo") { args in
			let (id, seconds) = (try args.string(0), try args.double(1))
			let player = try await MainActor.run { try Self.player(id) }
			await player.seek(to: seconds)
			return nil
		}
		function("set") { args in
			let player = try Self.player(args)
			let values = try args.options(1)
			if let volume = try values.doubleOrNil("volume") { player.av.volume = Float(volume) }
			if let muted = try values.boolOrNil("muted") { player.av.isMuted = muted }
			if let loop = values["loop"] {
				try player.setLoop((loop as? Bool).map { $0 ? "single" : "none" } ?? (loop as? String) ?? "")
			}
			if let rate = try values.doubleOrNil("rate") { player.rate = Float(rate) }
			player.update()
			return nil
		}
		function("replace") { args in
			try Self.player(args).replace(try Self.sources(try args.list(1)))
			return nil
		}
		function("add") { args in
			try Self.player(args).add(try Self.source(try args.options(1)), at: try args.intOrNil(2))
			return nil
		}
		function("removeAt") { args in
			try Self.player(args).remove(at: try args.int(1))
			return nil
		}
		function("skipTo") { args in
			try Self.player(args).skip(to: try args.int(1))
			return nil
		}
		function("next") { args in
			try Self.player(args).next()
			return nil
		}
		function("previous") { args in
			try Self.player(args).previous()
			return nil
		}
		function("remove") { args in
			Audio.remove(try args.string(0))
			return nil
		}
		function("lockScreen") { args in
			let player = try Self.player(args)
			guard try args.bool(1) else {
				if LockScreen.player === player { LockScreen.hide() }
				return nil
			}
			guard Audio.backgroundEnabled else {
				throw ModuleError(
					"ERR_BACKGROUND_PLAYBACK",
					"The lock screen needs media: { backgroundPlayback: true } in sveltynx.config.js, and the app built again"
				)
			}
			let options = try args.options(3)
			LockScreen.show(
				player, metadata: try Metadata(try args.options(2)),
				seekForward: try options.boolOrNil("showSeekForward") ?? false,
				seekBackward: try options.boolOrNil("showSeekBackward") ?? false
			)
			return nil
		}
		function("lockScreenMetadata") { args in
			let player = try Self.player(args)
			if LockScreen.player === player { LockScreen.metadata = try Metadata(try args.options(1)) }
			return nil
		}
		// The player on the lock screen, which may have outlived its page.
		function("active") { [unowned self] _ in
			guard let player = LockScreen.player else { return nil }
			player.owner = self
			return player.id
		}
		asyncFunction("setAudioMode") { args in
			try await MainActor.run { try Audio.setMode(try args.options(0)) }
			return nil
		}
		asyncFunction("setActive") { args in
			let on = try args.bool(0)
			await MainActor.run {
				Audio.active = on
				if !on { Audio.players.values.forEach { $0.pause() } }
			}
			try AVAudioSession.sharedInstance().setActive(on, options: on ? [] : .notifyOthersOnDeactivation)
			return nil
		}

		asyncFunction("getRecordingPermissions") { _ in
			try Self.canRecord()
			return Self.recordingPermission()
		}
		asyncFunction("requestRecordingPermissions") { _ in
			try Self.canRecord()
			if #available(iOS 17, *) {
				_ = await AVAudioApplication.requestRecordPermission()
			} else {
				_ = await withCheckedContinuation { done in
					AVAudioSession.sharedInstance().requestRecordPermission { done.resume(returning: $0) }
				}
			}
			return Self.recordingPermission()
		}
		function("recorderCreate") { [unowned self] args in
			try Self.canRecord()
			let id = "r\(Audio.nextId())"
			recorders[id] = Recorder(id: id, options: try args.options(0), owner: self)
			return id
		}
		asyncFunction("recorderPrepare") { [unowned self] args in
			try Self.needPermission()
			let options = args.count > 1 && args[1] != nil ? try args.options(1) : nil
			try await MainActor.run { try self.recorder(args).prepare(options) }
			return nil
		}
		function("recorderRecord") { [unowned self] args in
			try Self.needPermission()
			try recorder(args).record(for: try args.doubleOrNil(1))
			return nil
		}
		function("recorderPause") { [unowned self] args in
			try recorder(args).pause()
			return nil
		}
		asyncFunction("recorderStop") { [unowned self] args in
			let recorder = try await MainActor.run { try self.recorder(args) }
			return await recorder.stop()
		}
		function("recorderStatus") { [unowned self] args in try recorder(args).status() }
		function("recorderRelease") { [unowned self] args in
			recorders.removeValue(forKey: try args.string(0))?.release()
			return nil
		}
	}

	/// Recorders belong to their page, and stop with it.
	private var recorders: [String: Recorder] = [:]

	private func recorder(_ args: Args) throws -> Recorder {
		guard let recorder = recorders[try args.string(0)] else {
			throw ModuleError("ERR_RECORDER_RELEASED", "This audio recorder was released")
		}
		return recorder
	}

	/// The app asks for the microphone only with `media: { recording: true }`.
	private static func canRecord() throws {
		if Bundle.main.object(forInfoDictionaryKey: "NSMicrophoneUsageDescription") == nil {
			throw ModuleError(
				"ERR_RECORDING",
				"To record, set media: { recording: true } in sveltynx.config.js, and build the app again"
			)
		}
	}

	private static func needPermission() throws {
		try canRecord()
		if recordingPermission()["granted"] as? Bool != true {
			throw ModuleError("ERR_RECORDING_PERMISSION", "The app has no permission to record the microphone")
		}
	}

	private static func recordingPermission() -> [String: Any] {
		if #available(iOS 17, *) {
			switch AVAudioApplication.shared.recordPermission {
			case .granted: return permissionResponse("granted")
			case .denied: return permissionResponse("denied")
			default: return permissionResponse("undetermined")
			}
		}
		switch AVAudioSession.sharedInstance().recordPermission {
		case .granted: return permissionResponse("granted")
		case .denied: return permissionResponse("denied")
		default: return permissionResponse("undetermined")
		}
	}

	private static func player(_ args: Args) throws -> Player { try player(try args.string(0)) }

	private static func player(_ id: String) throws -> Player {
		guard let player = Audio.players[id] else {
			throw ModuleError("ERR_PLAYER_REMOVED", "This audio player was removed")
		}
		return player
	}

	private static func source(_ options: Options) throws -> Source {
		let headers = try options.options("headers")
		var values: [String: String] = [:]
		for key in headers.keys { values[key] = try headers.string(key) }
		let uri = try options.string("uri")
		guard let url = URL(string: currentAddress(uri)) else { throw ModuleError("ERR_INVALID_ARGUMENT", "\"\(uri)\" is not an address") }
		return Source(url: url, headers: values)
	}

	private static func sources(_ list: Args) throws -> [Source] {
		try (0..<list.count).map { try source(try list.options($0)) }
	}

	override func onObserve(_ event: String, observed: Bool) {
		if event.hasPrefix("recorder:") { recorders[String(event.dropFirst("recorder:".count))]?.observed = observed }
		guard event.hasPrefix("status:") else { return }
		Audio.players[String(event.dropFirst("status:".count))]?.observed = observed
	}

	override func onBackground() {
		// Recording in the background is not built yet.
		recorders.values.forEach { $0.pause() }
		if Audio.mode.background { return }
		Audio.players.values.forEach { $0.pause() }
	}

	override func onDestroy() {
		recorders.values.forEach { $0.release() }
		recorders.removeAll()
		Audio.pageGone(self)
	}
}

struct Source: Equatable {
	let url: URL
	let headers: [String: String]
}

/// The players of the app, and the session, which belongs to the whole app.
enum Audio {
	static var players: [String: Player] = [:]
	static var active = true
	static var mode = (silent: true, interruption: "doNotMix", recording: false, background: false)
	/// The page that is open now. Events go to it.
	static weak var page: AudioModule? {
		didSet { players.values.forEach { $0.observed = false } }
	}
	private static var count = 0

	static func nextId() -> String {
		count += 1
		return "\(count)"
	}

	static let backgroundEnabled =
		(Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String])?.contains("audio") == true

	static func emit(_ event: String, _ data: [String: Any?]) {
		page?.emit(event, data)
	}

	/// The page is gone. Only the player on the lock screen stays, and only to play in the background.
	static func pageGone(_ gone: AudioModule) {
		let stays = mode.background ? LockScreen.player : nil
		for player in Array(players.values) where player.owner === gone && player !== stays {
			remove(player.id)
		}
	}

	static func remove(_ id: String) {
		guard let player = players.removeValue(forKey: id) else { return }
		if LockScreen.player === player { LockScreen.hide() }
		player.stop()
	}

	/// Recorders that are ready, which need the microphone in the session.
	private static var recording = 0

	static func startRecording() throws {
		recording += 1
		try apply()
	}

	static func stopRecording() {
		guard recording > 0 else { return }
		recording -= 1
		try? apply()
	}

	static func startSession() {
		try? apply()
	}

	static func setMode(_ values: Options) throws {
		let interruption = try values.stringOrNil("interruptionMode") ?? mode.interruption
		guard ["mixWithOthers", "doNotMix", "doNotMixPersistent", "duckOthers"].contains(interruption) else {
			throw ModuleError("ERR_INVALID_ARGUMENT", "There is no interruption mode \"\(interruption)\"")
		}
		let background = try values.boolOrNil("shouldPlayInBackground") ?? mode.background
		if background && !backgroundEnabled {
			throw ModuleError(
				"ERR_BACKGROUND_PLAYBACK",
				"To play in the background, set media: { backgroundPlayback: true } in sveltynx.config.js, and build the app again"
			)
		}
		mode = (
			silent: try values.boolOrNil("playsInSilentMode") ?? mode.silent,
			interruption: interruption,
			recording: try values.boolOrNil("allowsRecording") ?? mode.recording,
			background: background
		)
		try apply()
	}

	/// Until JavaScript says otherwise, sound plays also when the phone is on silent, as with Expo.
	private static func apply() throws {
		var options: AVAudioSession.CategoryOptions = []
		switch mode.interruption {
		case "mixWithOthers": options.insert(.mixWithOthers)
		case "duckOthers": options.insert(.duckOthers)
		default: break
		}
		// Only these two play in the background, and ambient sound always mixes.
		let category: AVAudioSession.Category =
			mode.recording || recording > 0 ? .playAndRecord : (mode.silent || mode.background) ? .playback : .soloAmbient
		if category == .playAndRecord { options.insert(.defaultToSpeaker) }
		try AVAudioSession.sharedInstance().setCategory(category, mode: .default, options: options)
		try AVAudioSession.sharedInstance().setActive(true)
	}
}

/// One sound, or a list of them, one after another.
final class Player: NSObject {
	let id: String
	let av = AVQueuePlayer()
	weak var owner: AudioModule?
	var observed = false {
		didSet { observeTime() }
	}
	private(set) var loop = "none"
	var rate: Float = 1 {
		didSet { if av.timeControlStatus != .paused { av.rate = rate } }
	}
	private(set) var sources: [Source] = []
	private(set) var index = -1
	private let interval: Double
	private var error: String?
	private var item: AVPlayerItem?
	/// The sound after this one. It loads while this one plays, so there is no gap between them.
	private var upcoming: (index: Int, source: Source, item: AVPlayerItem)?
	/// The sound that has just ended, while that is told.
	private var finished: AVPlayerItem?
	private var watching: [NSKeyValueObservation] = []
	private var itemWatching: [NSKeyValueObservation] = []
	private var timeObserver: Any?
	private var ended: NSObjectProtocol?
	/// Where the sound ended, which can be a little before its duration.
	private var endedAt: CMTime?
	private var interruption: NSObjectProtocol?
	private var pausedByInterruption = false

	init(id: String, interval: Double, owner: AudioModule) {
		self.id = id
		self.interval = interval
		self.owner = owner
		super.init()
		watching.append(av.observe(\.timeControlStatus) { [weak self] _, _ in
			DispatchQueue.main.async { self?.changed() }
		})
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

	func setLoop(_ value: String) throws {
		guard ["none", "single", "all"].contains(value) else {
			throw ModuleError("ERR_INVALID_ARGUMENT", "There is no loop \"\(value)\"")
		}
		loop = value
		prepareNext()
	}

	func replace(_ list: [Source]) {
		sources = list
		load(list.isEmpty ? -1 : 0, play: false)
	}

	func add(_ source: Source, at: Int?) {
		let place = min(max(at ?? sources.count, 0), sources.count)
		sources.insert(source, at: place)
		if index < 0 { load(0, play: false) } else {
			if place <= index { index += 1 }
			prepareNext()
			update()
		}
	}

	func remove(at: Int) {
		guard sources.indices.contains(at) else { return }
		sources.remove(at: at)
		if at == index {
			load(min(index, sources.count - 1), play: isPlaying)
		} else {
			if at < index { index -= 1 }
			prepareNext()
			update()
		}
	}

	func skip(to at: Int) {
		if sources.indices.contains(at) { load(at, play: isPlaying) }
	}

	func next() {
		let next = loop == "all" && !sources.isEmpty ? (index + 1) % sources.count : index + 1
		if sources.indices.contains(next) { load(next, play: isPlaying) }
	}

	/// As on Android: back to the start first, unless it has only just started.
	func previous() {
		if av.currentTime().seconds > 3 || index <= 0 {
			av.seek(to: .zero)
			update()
		} else {
			load(index - 1, play: isPlaying)
		}
	}

	private var isPlaying: Bool { av.timeControlStatus != .paused }

	private static func item(_ source: Source) -> AVPlayerItem {
		AVPlayerItem(asset: AVURLAsset(
			url: source.url, options: source.headers.isEmpty ? nil : ["AVURLAssetHTTPHeaderFieldsKey": source.headers]
		))
	}

	private func load(_ at: Int, play: Bool) {
		upcoming = nil
		av.removeAllItems()
		index = sources.isEmpty ? -1 : at
		guard sources.indices.contains(index) else {
			watch(nil)
			update()
			return
		}
		let item = Self.item(sources[index])
		watch(item)
		av.insert(item, after: nil)
		prepareNext()
		if play { av.playImmediately(atRate: rate) }
		update()
		if LockScreen.player === self { LockScreen.refresh() }
	}

	private func watch(_ next: AVPlayerItem?) {
		error = nil
		endedAt = nil
		if let ended { NotificationCenter.default.removeObserver(ended) }
		ended = nil
		itemWatching = []
		item = next
		guard let next else { return }
		itemWatching.append(next.observe(\.status) { [weak self] item, _ in
			DispatchQueue.main.async {
				if item.status == .failed { self?.error = item.error?.localizedDescription ?? "The sound cannot be played" }
				self?.changed()
			}
		})
		itemWatching.append(next.observe(\.duration) { [weak self] _, _ in DispatchQueue.main.async { self?.changed() } })
		ended = NotificationCenter.default.addObserver(
			forName: .AVPlayerItemDidPlayToEndTime, object: next, queue: .main
		) { [weak self] _ in self?.didEnd() }
	}

	/// Puts what comes after this sound into the queue. Without one, the player stops at the end.
	private func prepareNext() {
		let next = loop == "single" ? -1 : loop == "all" && !sources.isEmpty ? (index + 1) % sources.count : index + 1
		if let upcoming, sources.indices.contains(next), sources[next] == upcoming.source {
			self.upcoming?.index = next
			return
		}
		if let upcoming { av.remove(upcoming.item) }
		upcoming = nil
		av.actionAtItemEnd = .pause
		guard let item, sources.indices.contains(next) else { return }
		let made = Self.item(sources[next])
		upcoming = (next, sources[next], made)
		av.insert(made, after: item)
		av.actionAtItemEnd = .advance
	}

	func play() throws {
		guard let item else { return }
		// At the end, play starts again, as on Android.
		if item.duration.isNumeric, item.currentTime() >= item.duration || item.currentTime() == endedAt { item.seek(to: .zero, completionHandler: nil) }
		av.playImmediately(atRate: rate)
	}

	func pause() {
		av.pause()
	}

	func seek(to seconds: Double) async {
		guard let item = await MainActor.run(body: { self.item }) else { return }
		let time = CMTime(seconds: seconds, preferredTimescale: 1000)
		_ = await item.seek(to: time, toleranceBefore: .zero, toleranceAfter: .zero)
		await MainActor.run {
			update()
			if LockScreen.player === self { LockScreen.refresh() }
		}
	}

	private func didEnd() {
		finished = item
		endedAt = item?.currentTime()
		update()
		finished = nil
		if loop == "single" {
			av.seek(to: .zero)
			av.playImmediately(atRate: rate)
		} else if let next = upcoming {
			// One that failed is not in the queue any more. Loading it again tells why.
			if next.item.status == .failed { return load(next.index, play: true) }
			upcoming = nil
			index = next.index
			watch(next.item)
			prepareNext()
			changed()
		}
	}

	func status() -> [String: Any?] {
		let item = finished ?? item
		let duration = item?.duration ?? .invalid
		let time = item?.currentTime().seconds ?? 0
		return [
			"id": id,
			"currentTime": time.isFinite ? max(0, time) : 0,
			"duration": duration.isNumeric ? duration.seconds : 0,
			"playing": av.timeControlStatus == .playing,
			"isLoaded": item?.status == .readyToPlay,
			"isBuffering": av.timeControlStatus == .waitingToPlayAtSpecifiedRate,
			"didJustFinish": finished != nil,
			"loop": loop,
			"muted": av.isMuted,
			"volume": Double(av.volume),
			"playbackRate": Double(rate),
			"currentIndex": index,
			"trackCount": sources.count,
			"error": error,
		]
	}

	/// Tells JavaScript, if somebody listens.
	func update() {
		if observed { Audio.emit("status:\(id)", status()) }
	}

	private func changed() {
		update()
		observeTime()
		if LockScreen.player === self { LockScreen.refresh() }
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
		itemWatching.forEach { $0.invalidate() }
		watching = []
		itemWatching = []
		for observer in [ended, interruption].compactMap({ $0 }) { NotificationCenter.default.removeObserver(observer) }
		av.removeAllItems()
	}
}

struct Metadata {
	var title: String?
	var artist: String?
	var album: String?
	var artwork: URL?

	init(_ options: Options) throws {
		title = try options.stringOrNil("title")
		artist = try options.stringOrNil("artist")
		album = try options.stringOrNil("albumTitle")
		artwork = try options.stringOrNil("artworkUrl").flatMap { URL(string: currentAddress($0)) }
	}
}

/// The player that the lock screen, the Control Center and the headphones' buttons drive.
enum LockScreen {
	private(set) static weak var player: Player?
	static var metadata: Metadata? {
		didSet {
			artwork = nil
			loadArtwork()
			refresh()
		}
	}
	private static var artwork: MPMediaItemArtwork?
	private static var targets: [(MPRemoteCommand, Any)] = []

	static func show(_ shown: Player, metadata: Metadata, seekForward: Bool, seekBackward: Bool) {
		if player !== shown { hide() }
		player = shown
		self.metadata = metadata
		let center = MPRemoteCommandCenter.shared()
		func on(_ command: MPRemoteCommand, _ body: @escaping (Player, MPRemoteCommandEvent) -> Void) {
			command.isEnabled = true
			targets.append((command, command.addTarget { event in
				guard let player = LockScreen.player else { return .noSuchContent }
				body(player, event)
				return .success
			}))
		}
		// The buttons may differ from the last time.
		for (command, target) in targets {
			command.removeTarget(target)
			command.isEnabled = false
		}
		targets = []
		on(center.playCommand) { player, _ in try? player.play() }
		on(center.pauseCommand) { player, _ in player.pause() }
		on(center.togglePlayPauseCommand) { player, _ in
			if player.av.timeControlStatus == .paused { try? player.play() } else { player.pause() }
		}
		on(center.nextTrackCommand) { player, _ in player.next() }
		on(center.previousTrackCommand) { player, _ in player.previous() }
		on(center.changePlaybackPositionCommand) { player, event in
			guard let event = event as? MPChangePlaybackPositionCommandEvent else { return }
			Task { await player.seek(to: event.positionTime) }
		}
		center.skipForwardCommand.preferredIntervals = [10]
		center.skipBackwardCommand.preferredIntervals = [10]
		if seekForward {
			on(center.skipForwardCommand) { player, _ in
				Task { await player.seek(to: player.av.currentTime().seconds + 10) }
			}
		}
		if seekBackward {
			on(center.skipBackwardCommand) { player, _ in
				Task { await player.seek(to: max(0, player.av.currentTime().seconds - 10)) }
			}
		}
		refresh()
	}

	static func hide() {
		for (command, target) in targets {
			command.removeTarget(target)
			command.isEnabled = false
		}
		targets = []
		player = nil
		metadata = nil
		MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
	}

	/// What the lock screen shows, again: it does not follow the player by itself.
	static func refresh() {
		guard let player, let metadata else { return }
		let status = player.status()
		var info: [String: Any] = [
			MPMediaItemPropertyPlaybackDuration: status["duration"] as? Double ?? 0,
			MPNowPlayingInfoPropertyElapsedPlaybackTime: status["currentTime"] as? Double ?? 0,
			MPNowPlayingInfoPropertyPlaybackRate: player.av.timeControlStatus == .playing ? Double(player.rate) : 0,
		]
		if let title = metadata.title { info[MPMediaItemPropertyTitle] = title }
		if let artist = metadata.artist { info[MPMediaItemPropertyArtist] = artist }
		if let album = metadata.album { info[MPMediaItemPropertyAlbumTitle] = album }
		if let artwork { info[MPMediaItemPropertyArtwork] = artwork }
		MPNowPlayingInfoCenter.default().nowPlayingInfo = info
	}

	private static func loadArtwork() {
		guard let url = metadata?.artwork else { return }
		Task {
			guard let (data, _) = try? await URLSession.shared.data(from: url), let image = UIImage(data: data) else { return }
			await MainActor.run {
				guard metadata?.artwork == url else { return }
				artwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
				refresh()
			}
		}
	}
}
