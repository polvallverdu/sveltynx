import AVFoundation
import Sveltynx

/// What to play: an address, the headers for it, and what kind of stream it is.
struct Source {
	let uri: String
	let headers: [String: String]
	let contentType: String
	let subtitles: [(uri: String, language: String, label: String?)]
	let drm: FairPlay.Options?

	init?(_ options: Options?) throws {
		guard let options, let uri = try options.stringOrNil("uri") else { return nil }
		self.uri = uri
		let headers = try options.options("headers")
		var all: [String: String] = [:]
		for key in headers.keys { all[key] = try headers.string(key) }
		self.headers = all
		contentType = try options.stringOrNil("contentType") ?? "auto"
		var subtitles: [(uri: String, language: String, label: String?)] = []
		if let list = try options.listOrNil("subtitles") {
			for index in 0..<list.count {
				let item = try list.options(index)
				subtitles.append((try item.string("uri"), try item.string("language"), try item.stringOrNil("label")))
			}
		}
		self.subtitles = subtitles
		drm = options["drm"] == nil ? nil : try FairPlay.options(try options.options("drm"))
	}

	var described: [String: Any] { ["uri": uri, "contentType": contentType] }
}

/// At once when it can, so that events come in the order of what happened.
private func onMain(_ body: @escaping () -> Void) {
	if Thread.isMainThread { body() } else { DispatchQueue.main.async(execute: body) }
}

/// An AVPlayer that JavaScript holds. A `<VideoView>` shows it by its `key`; it ends with its page,
/// or before with `release()`. Everything here runs on the main thread.
final class VideoPlayer: SharedObject {
	let player = AVPlayer()
	/// What `<VideoView>` finds it by.
	let key: Int
	var onGone: (() -> Void)?
	private(set) var source: Source?
	private var status = "idle"
	private var isLoadTold = false
	private var isWatched = false
	private var observations: [NSKeyValueObservation] = []
	private var itemObservations: [NSKeyValueObservation] = []
	private var ended: NSObjectProtocol?
	/// Where the film ended. A stream's last picture can be a little before its duration.
	private var endedAt: CMTime?
	private var ticker: Any?
	private var lastTimeUpdate = Date.distantPast
	private var wasPlaying = false
	private var fairPlay: FairPlay?
	/// Why the film failed, when AVFoundation does not say: a licence that did not come.
	private var failure: String?
	/// Files of subtitles that are not in the film, and the one shown.
	private var outside: [OutsideSubtitles] = []
	private var shownOutside: Int?
	private var cueTicker: Any?
	private var toldSubtitles: [String: Any]?
	/// The qualities of the film, the one that plays, and the one that JavaScript chose.
	private(set) var videoTracks: [VideoTrack] = []
	private(set) var videoTrack: VideoTrack?
	private(set) var preferredVideoTrack: VideoTrack?
	/// The largest picture that AVFoundation picks by itself. Nil is no limit.
	var maxResolution: CGSize? {
		didSet {
			if let size = maxResolution, size.width <= 0 || size.height <= 0 { maxResolution = nil }
			limitQuality()
		}
	}
	private var qualityLog: NSObjectProtocol?
	private var selection: NSObjectProtocol?
	/// Tells the view the line to draw, or nil.
	var onCue: ((String?) -> Void)? {
		didSet { showCue() }
	}

	var volume: Float = 1 {
		didSet {
			volume = min(1, max(0, volume))
			player.volume = volume
			if oldValue != volume { emit("volumeChange", ["volume": volume, "oldVolume": oldValue]) }
			changed()
		}
	}
	var muted = false {
		didSet {
			player.isMuted = muted
			if oldValue != muted { emit("mutedChange", ["muted": muted, "oldMuted": oldValue]) }
			changed()
		}
	}
	var playbackRate: Float = 1 {
		didSet {
			playbackRate = min(16, max(0.1, playbackRate))
			if #available(iOS 16, *) { player.defaultRate = playbackRate }
			if player.rate != 0 { player.rate = playbackRate }
			if oldValue != playbackRate {
				emit("playbackRateChange", ["playbackRate": playbackRate, "oldPlaybackRate": oldValue])
			}
			changed()
		}
	}
	var preservesPitch = true {
		didSet { player.currentItem?.audioTimePitchAlgorithm = preservesPitch ? .spectral : .varispeed }
	}
	var loop = false {
		didSet { changed() }
	}
	/// Plays on in the background. Otherwise it pauses when the app leaves the screen.
	var staysActiveInBackground = false
	/// How often `timeUpdate` comes, in seconds. 0 for never.
	var timeUpdateInterval = 0.0 {
		didSet { tick() }
	}

	init(key: Int) {
		self.key = key
		super.init()
		observations.append(
			player.observe(\.timeControlStatus) { [weak self] player, _ in
				onMain { self?.playingChanged() }
			})
		observations.append(
			player.observe(\.rate) { [weak self] _, _ in
				DispatchQueue.main.async { self?.takeChosenRate() }
			})
	}

	/// The controls of the system keep the speed somebody chooses there in the player's defaultRate.
	private func takeChosenRate() {
		if #available(iOS 16, *), player.defaultRate != playbackRate { playbackRate = player.defaultRate }
	}

	var isPlaying: Bool { player.timeControlStatus == .playing }

	var currentTime: Double {
		get {
			let seconds = player.currentTime().seconds
			return seconds.isFinite ? max(0, seconds) : 0
		}
		set {
			let time = CMTime(seconds: max(0, newValue), preferredTimescale: 600)
			player.seek(to: time, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] _ in self?.changed() }
		}
	}

	var duration: Double {
		let seconds = player.currentItem?.duration.seconds ?? 0
		return seconds.isFinite ? seconds : 0
	}

	var bufferedPosition: Double {
		guard let range = player.currentItem?.loadedTimeRanges.last?.timeRangeValue else { return 0 }
		let end = CMTimeRangeGetEnd(range).seconds
		return end.isFinite ? end : 0
	}

	func replace(_ next: Source?) {
		let old = source
		source = next
		isLoadTold = false
		unwatch()
		videoTracks = []
		preferredVideoTrack = nil
		play(quality: nil)
		guard let next, let url = URL(string: currentAddress(next.uri)) else {
			player.replaceCurrentItem(with: nil)
			emit("sourceChange", ["source": NSNull(), "oldSource": old?.described as Any? ?? NSNull()])
			updateStatus()
			return
		}
		let asset = AVURLAsset(url: url, options: ["AVURLAssetHTTPHeaderFieldsKey": next.headers])
		failure = nil
		fairPlay = next.drm.map { FairPlay($0, for: asset) }
		fairPlay?.failed = { [weak self] message in
			self?.failure = message
			self?.updateStatus()
		}
		let item = watched(asset)
		player.replaceCurrentItem(with: item)
		Task { @MainActor [weak self] in
			let tracks = await VideoTrack.all(of: asset)
			guard let self, self.player.currentItem?.asset === asset else { return }
			self.videoTracks = tracks
			self.findQuality()
			self.changed()
		}
		outside = next.subtitles.map { OutsideSubtitles(uri: $0.uri, language: $0.language, label: $0.label) }
		shownOutside = nil
		showCue()
		tracksChanged()
		for subtitles in outside {
			Task { [weak self] in
				await subtitles.load(headers: next.headers)
				self?.changed()
			}
		}
		emit("sourceChange", ["source": next.described, "oldSource": old?.described as Any? ?? NSNull()])
		updateStatus()
	}

	private func watched(_ asset: AVURLAsset) -> AVPlayerItem {
		unwatch()
		let item = AVPlayerItem(
			asset: asset, automaticallyLoadedAssetKeys: ["duration", "availableMediaCharacteristicsWithMediaSelectionOptions"])
		item.audioTimePitchAlgorithm = preservesPitch ? .spectral : .varispeed
		limitQuality(of: item)
		itemObservations.append(
			item.observe(\.status) { [weak self] _, _ in DispatchQueue.main.async { self?.updateStatus() } })
		ended = NotificationCenter.default.addObserver(
			forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main
		) { [weak self] _ in self?.reachedEnd() }
		qualityLog = NotificationCenter.default.addObserver(
			forName: AVPlayerItem.newAccessLogEntryNotification, object: item, queue: .main
		) { [weak self] _ in self?.findQuality() }
		selection = NotificationCenter.default.addObserver(
			forName: AVPlayerItem.mediaSelectionDidChangeNotification, object: item, queue: .main
		) { [weak self] _ in self?.chosenInControls() }
		return item
	}

	private func unwatch() {
		itemObservations = []
		endedAt = nil
		for observer in [ended, qualityLog, selection].compactMap({ $0 }) { NotificationCenter.default.removeObserver(observer) }
		ended = nil
		qualityLog = nil
		selection = nil
	}

	func play() {
		// The sound plays with the silent switch on, as films do.
		let session = AVAudioSession.sharedInstance()
		if session.category == .soloAmbient || session.category == .ambient {
			try? session.setCategory(.playback, mode: .moviePlayback)
		}
		try? session.setActive(true)
		if let item = player.currentItem, item.duration.isNumeric,
			item.currentTime() >= item.duration || item.currentTime() == endedAt
		{
			player.seek(to: .zero)
		}
		takeChosenRate()
		player.playImmediately(atRate: playbackRate)
	}

	func pause() { player.pause() }

	private func reachedEnd() {
		endedAt = player.currentTime()
		emit("playToEnd")
		if loop {
			player.seek(to: .zero)
			player.playImmediately(atRate: playbackRate)
		}
		changed()
	}

	// MARK: Quality

	/// AVPlayer takes limits and no exact quality, so the chosen one is the most that it plays.
	private func limitQuality(of item: AVPlayerItem? = nil) {
		guard let item = item ?? player.currentItem else { return }
		item.preferredMaximumResolution = preferredVideoTrack?.size ?? maxResolution ?? .zero
		item.preferredPeakBitRate = preferredVideoTrack?.peakBitrate ?? 0
	}

	func prefer(quality id: String?) {
		preferredVideoTrack = videoTracks.first { $0.id == id }
		limitQuality()
		if let preferredVideoTrack, preferredVideoTrack.id != videoTrack?.id { loadAgain() }
		changed()
	}

	/// AVPlayer first plays all that it has loaded, which can be minutes of the other quality. A new
	/// item of the same film has only the chosen one.
	private func loadAgain() {
		guard let old = player.currentItem, let asset = old.asset as? AVURLAsset,
			old.duration.isNumeric, !old.loadedTimeRanges.isEmpty
		else { return }
		let wasPaused = player.timeControlStatus == .paused
		let item = watched(asset)
		for characteristic in [AVMediaCharacteristic.audible, .legible] {
			guard let group = group(characteristic) else { continue }
			item.select(old.currentMediaSelection.selectedMediaOption(in: group), in: group)
		}
		item.seek(to: old.currentTime(), toleranceBefore: .zero, toleranceAfter: .zero, completionHandler: nil)
		player.replaceCurrentItem(with: item)
		if !wasPaused { player.playImmediately(atRate: playbackRate) }
	}

	/// The log of what was fetched has the bitrate of the quality, as the stream's list names it.
	private func findQuality() {
		if videoTracks.count < 2 {
			play(quality: videoTracks.first)
		} else if let bitrate = player.currentItem?.accessLog()?.events.last?.indicatedBitrate, bitrate > 0 {
			play(quality: videoTracks.first { $0.peakBitrate == bitrate })
		}
	}

	private func play(quality next: VideoTrack?) {
		guard next?.id != videoTrack?.id else { return }
		let old = videoTrack
		videoTrack = next
		emit(
			"videoTrackChange",
			["videoTrack": next?.described as Any? ?? NSNull(), "oldVideoTrack": old?.described as Any? ?? NSNull()])
		changed()
	}

	// MARK: Tracks

	private func group(_ characteristic: AVMediaCharacteristic) -> AVMediaSelectionGroup? {
		// Asked before they are there, the film would stop the screen until it has loaded them.
		guard let asset = player.currentItem?.asset,
			case .loaded = asset.status(of: .availableMediaCharacteristicsWithMediaSelectionOptions)
		else { return nil }
		return asset.mediaSelectionGroup(forMediaCharacteristic: characteristic)
	}

	private func describe(_ subtitles: OutsideSubtitles, _ index: Int) -> [String: Any] {
		["id": "outside:\(index)", "language": subtitles.language, "label": subtitles.label as Any? ?? NSNull()]
	}

	private func describe(_ option: AVMediaSelectionOption, _ index: Int) -> [String: Any] {
		[
			"id": "\(index)",
			"language": (option.extendedLanguageTag ?? option.locale?.identifier) as Any? ?? NSNull(),
			"label": option.displayName,
		]
	}

	func available(_ characteristic: AVMediaCharacteristic) -> [[String: Any]] {
		let inside = group(characteristic).map { $0.options.enumerated().map { describe($1, $0) } } ?? []
		guard characteristic == .legible else { return inside }
		return inside + outside.enumerated().map { describe($1, $0) }
	}

	func selected(_ characteristic: AVMediaCharacteristic) -> Any {
		if characteristic == .legible, let index = shownOutside { return describe(outside[index], index) }
		guard let group = group(characteristic), let item = player.currentItem,
			let option = item.currentMediaSelection.selectedMediaOption(in: group),
			let index = group.options.firstIndex(of: option)
		else { return NSNull() }
		return describe(option, index)
	}

	/// Shows the track with this id. Nil is no subtitles, or the sound AVFoundation picks.
	func select(_ characteristic: AVMediaCharacteristic, _ id: String?) {
		if characteristic == .legible {
			shownOutside = id.flatMap { $0.hasPrefix("outside:") ? Int($0.dropFirst(8)) : nil }
				.flatMap { outside.indices.contains($0) ? $0 : nil }
			showCue()
			if shownOutside != nil, let group = group(.legible) { player.currentItem?.select(nil, in: group) }
			if shownOutside != nil { return tracksChanged() }
		}
		guard let group = group(characteristic), let item = player.currentItem else { return }
		if let id, let index = Int(id), group.options.indices.contains(index) {
			item.select(group.options[index], in: group)
		} else if characteristic == .legible {
			item.select(nil, in: group)
		} else {
			item.selectMediaOptionAutomatically(in: group)
		}
		tracksChanged()
	}

	/// JavaScript chose a track, or somebody did in the controls of the system.
	private func tracksChanged() {
		let subtitles = selected(.legible) as? [String: Any]
		if subtitles?["id"] as? String != toldSubtitles?["id"] as? String {
			let old = toldSubtitles
			toldSubtitles = subtitles
			emit(
				"subtitleTrackChange",
				["subtitleTrack": subtitles as Any? ?? NSNull(), "oldSubtitleTrack": old as Any? ?? NSNull()])
		}
		changed()
	}

	/// The controls know only the tracks in the film, so one chosen there takes the place of a file's.
	private func chosenInControls() {
		if shownOutside != nil, let group = group(.legible),
			player.currentItem?.currentMediaSelection.selectedMediaOption(in: group) != nil
		{
			shownOutside = nil
			showCue()
		}
		tracksChanged()
	}

	/// Draws the line of the file shown, ten times a second while there is one.
	private func showCue() {
		if let cueTicker { player.removeTimeObserver(cueTicker) }
		cueTicker = nil
		guard let index = shownOutside, outside.indices.contains(index) else {
			onCue?(nil)
			return
		}
		let subtitles = outside[index]
		onCue?(subtitles.text(at: currentTime))
		cueTicker = player.addPeriodicTimeObserver(
			forInterval: CMTime(seconds: 0.1, preferredTimescale: 600), queue: .main
		) { [weak self] time in
			self?.onCue?(subtitles.text(at: time.seconds))
		}
	}

	// MARK: State

	func state() -> [String: Any] {
		[
			"playing": isPlaying,
			"status": status,
			"error": (failure ?? player.currentItem?.error?.localizedDescription) as Any? ?? NSNull(),
			"currentTime": currentTime,
			"duration": duration,
			"bufferedPosition": bufferedPosition,
			"isLive": player.currentItem?.duration.isIndefinite ?? false,
			"loop": loop,
			"muted": muted,
			"volume": volume,
			"playbackRate": playbackRate,
			"availableSubtitleTracks": available(.legible),
			"subtitleTrack": selected(.legible),
			"availableAudioTracks": available(.audible),
			"audioTrack": selected(.audible),
			"availableVideoTracks": videoTracks.map(\.described),
			"videoTrack": videoTrack?.described ?? NSNull(),
			"preferredVideoTrack": preferredVideoTrack?.described ?? NSNull(),
		]
	}

	private func changed() {
		if isWatched { emit("state", state()) }
	}

	override func onObserve(_ event: String, observed: Bool) {
		guard event == "state" else { return }
		DispatchQueue.main.async {
			self.isWatched = observed
			self.tick()
		}
	}

	/// While it plays, the time moves: `state` comes 4 times a second and `timeUpdate` as asked.
	private func tick() {
		if let ticker { player.removeTimeObserver(ticker) }
		ticker = nil
		guard isPlaying, isWatched || timeUpdateInterval > 0 else { return }
		let every = isWatched ? min(0.25, timeUpdateInterval > 0 ? timeUpdateInterval : 0.25) : timeUpdateInterval
		ticker = player.addPeriodicTimeObserver(
			forInterval: CMTime(seconds: every, preferredTimescale: 600), queue: .main
		) { [weak self] _ in
			guard let self else { return }
			self.changed()
			if self.timeUpdateInterval > 0, Date().timeIntervalSince(self.lastTimeUpdate) >= self.timeUpdateInterval - 0.02 {
				self.lastTimeUpdate = Date()
				self.emit(
					"timeUpdate",
					[
						"currentTime": self.currentTime, "bufferedPosition": self.bufferedPosition,
						"currentLiveTimestamp": NSNull(), "currentOffsetFromLive": NSNull(),
					])
			}
		}
	}

	private func playingChanged() {
		let playing = isPlaying
		if playing != wasPlaying {
			wasPlaying = playing
			emit("playingChange", ["isPlaying": playing, "oldIsPlaying": !playing])
			tick()
		}
		updateStatus()
	}

	private func updateStatus() {
		let next: String
		if failure != nil {
			next = "error"
		} else if let item = player.currentItem {
			switch item.status {
			case .failed: next = "error"
			case .readyToPlay:
				// For a moment before it plays, AVPlayer only looks at what it has loaded.
				let isShort = player.timeControlStatus == .waitingToPlayAtSpecifiedRate
					&& player.reasonForWaitingToPlay != .evaluatingBufferingRate
				next = isShort ? "loading" : "readyToPlay"
			default: next = "loading"
			}
		} else {
			next = "idle"
		}
		if next != status {
			let old = status
			status = next
			var detail: [String: Any] = ["status": next, "oldStatus": old]
			if let message = failure ?? player.currentItem?.error?.localizedDescription { detail["error"] = ["message": message] }
			emit("statusChange", detail)
		}
		if next == "readyToPlay" { tracksChanged() }
		if next == "readyToPlay", !isLoadTold {
			isLoadTold = true
			emit(
				"sourceLoad",
				[
					"videoSource": source?.described ?? NSNull(), "duration": duration,
					"availableVideoTracks": videoTracks.map(\.described),
					"availableSubtitleTracks": available(.legible), "availableAudioTracks": available(.audible),
				])
			emit("availableSubtitleTracksChange", ["availableSubtitleTracks": available(.legible)])
		}
		changed()
	}

	override func onRelease() {
		DispatchQueue.main.async { [self] in
			onGone?()
			if let ticker { player.removeTimeObserver(ticker) }
			if let cueTicker { player.removeTimeObserver(cueTicker) }
			unwatch()
			observations = []
			player.pause()
			player.replaceCurrentItem(with: nil)
		}
	}
}
