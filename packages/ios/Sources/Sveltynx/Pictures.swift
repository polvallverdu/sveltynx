import ImageIO
import UIKit

/// A picture, decoded as large as it is on the screen. Its `size` is still that of the whole one.
final class Picture: UIImage, @unchecked Sendable {
	private var whole: NSValue?
	fileprivate var decodedPart: CGFloat = 1
	/// The frames of one that moves.
	private(set) var film: Film?

	override var size: CGSize { whole?.cgSizeValue ?? super.size }

	static func make(_ image: CGImage, whole: CGSize, part: CGFloat = 1, film: Film? = nil) -> Picture {
		let picture = Picture(cgImage: image, scale: CGFloat(image.width) / whole.width, orientation: .up)
		picture.whole = NSValue(cgSize: whole)
		picture.decodedPart = part
		picture.film = film
		return picture
	}

	fileprivate var cost: Int { film?.cost ?? cgImage.map { $0.bytesPerRow * $0.height } ?? 0 }
}

/// How large someone needs a picture.
struct PictureNeed {
	/// The box in pixels. Without it the whole picture is needed.
	var box: CGSize?
	/// The picture is in the box as a whole, instead of filling it.
	var fits = false
	/// One that moves as UIKit has it, with all its frames, as styles draw it.
	var asFrames = false

	fileprivate func part(of whole: CGSize) -> CGFloat {
		guard let box, box.width > 0 || box.height > 0 else { return 1 }
		let (across, down) = (box.width / whole.width, box.height / whole.height)
		return min(1, fits && min(across, down) > 0 ? min(across, down) : max(across, down))
	}
}

/// Loads pictures with what iOS brings. Two elements with the same picture share one download.
final class PictureLoader: NSObject, URLSessionTaskDelegate {
	static let shared = PictureLoader()

	private struct Waiting {
		let need: PictureNeed
		let done: (Result<UIImage, Error>) -> Void
	}

	/// One address on its way, and who waits for it.
	private final class Load {
		var waiting: [UUID: Waiting] = [:]
		var task: URLSessionTask?
	}

	private final class Cached {
		let image: Picture
		let frames: UIImage?
		let attemptedFrames: Bool
		let expires: Date

		init(_ image: Picture, frames: UIImage?, attemptedFrames: Bool, expires: Date) {
			self.image = image
			self.frames = frames
			self.attemptedFrames = attemptedFrames
			self.expires = expires
		}
	}

	private let lock = NSLock()
	private var loads: [String: Load] = [:]
	private let memory = NSCache<NSString, Cached>()
	private let decoding = OperationQueue()
	private let httpDate: DateFormatter = {
		let format = DateFormatter()
		format.locale = Locale(identifier: "en_US_POSIX")
		format.dateFormat = "EEE, dd MMM yyyy HH:mm:ss zzz"
		return format
	}()
	private let disk: URLCache = {
		let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
		let folder = caches.appendingPathComponent("sveltynx-pictures", isDirectory: true)
		return URLCache(memoryCapacity: 0, diskCapacity: 256 << 20, directory: folder)
	}()
	private var session: URLSession!

	override init() {
		super.init()
		let configuration = URLSessionConfiguration.default
		configuration.urlCache = disk
		configuration.httpShouldSetCookies = false
		configuration.httpCookieAcceptPolicy = .never
		configuration.timeoutIntervalForRequest = 30
		configuration.httpAdditionalHeaders = ["accept": "image/*,*/*;q=0.8"]
		session = URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
		// Give larger devices room to retain the pictures in longer lists.
		memory.totalCostLimit = Int(min(384, max(96, ProcessInfo.processInfo.physicalMemory >> 25))) << 20
		decoding.maxConcurrentOperationCount = max(2, min(4, ProcessInfo.processInfo.activeProcessorCount - 1))
		decoding.qualityOfService = .userInitiated
		NotificationCenter.default.addObserver(
			self, selector: #selector(forget), name: UIApplication.didReceiveMemoryWarningNotification, object: nil)
	}

	/// Lets go of the pictures in memory. Those on the screen stay.
	@objc func forget() { memory.removeAllObjects() }

	/// A picture that is in memory, at least as large as it is needed.
	func ready(_ address: String, _ need: PictureNeed) -> UIImage? {
		guard let cached = memory.object(forKey: address as NSString), cached.expires > Date(),
			cached.image.decodedPart >= need.part(of: cached.image.size),
			!need.asFrames || cached.image.film == nil || cached.attemptedFrames
		else { return nil }
		if cached.expires != .distantFuture, let url = URL(string: address),
			Http.shared.cookies(for: url) != nil { return nil }
		return need.asFrames ? cached.frames ?? cached.image : cached.image
	}

	/// Calls `done` on the main thread, unless what it returns was called before.
	func load(
		_ address: String, _ need: PictureNeed, priority: Float = URLSessionTask.defaultPriority,
		done: @escaping (Result<UIImage, Error>) -> Void
	) -> () -> Void {
		let id = UUID()
		lock.lock()
		let old = loads[address]
		let load = old ?? Load()
		load.waiting[id] = Waiting(need: need, done: done)
		loads[address] = load
		lock.unlock()
		if old == nil { start(load, address, priority) }
		return { [weak self, weak load] in
			guard let self, let load, self.leave(load, id) else { return }
			// Lynx often asks for the same picture again right after this.
			DispatchQueue.main.async { self.stop(load, address) }
		}
	}

	/// Whether nobody waits for it any more.
	private func leave(_ load: Load, _ id: UUID) -> Bool {
		lock.lock()
		defer { lock.unlock() }
		return load.waiting.removeValue(forKey: id) != nil && load.waiting.isEmpty
	}

	private func stop(_ load: Load, _ address: String) {
		lock.lock()
		let isUnwanted = load.waiting.isEmpty && loads[address] === load
		if isUnwanted { loads[address] = nil }
		let task = load.task
		lock.unlock()
		if isUnwanted { task?.cancel() }
	}

	private func start(_ load: Load, _ address: String, _ priority: Float) {
		guard address.hasPrefix("http:") || address.hasPrefix("https:") else {
			return decode(load, address, expires: .distantFuture) {
				try address.hasPrefix("data:") ? inline(address) : Data(contentsOf: fileURL(address))
			}
		}
		guard let url = URL(string: address) else {
			finish(load, address, .failure(URLError(.badURL)))
			return
		}
		var request = URLRequest(url: url)
		let cookie = Http.shared.cookies(for: url)
		request.setValue(cookie, forHTTPHeaderField: "cookie")
		let task = session.dataTask(with: request) { [self] data, response, error in
			let response = response as? HTTPURLResponse
			let expires = cookie == nil && response?.url == url ? response.flatMap(expiration) : nil
			decode(load, address, expires: expires) {
				if let error { throw error }
				let status = response?.statusCode ?? 0
				guard (200...299).contains(status), let data else {
					throw NSError(
						domain: "SveltynxPicture", code: status,
						userInfo: [NSLocalizedDescriptionKey: "The server answered \(status)"])
				}
				return data
			}
		}
		task.priority = priority
		lock.lock()
		let wanted = loads[address] === load
		if wanted { load.task = task }
		lock.unlock()
		if wanted { task.resume() } else { task.cancel() }
	}

	/// Keep decoded HTTP pictures only while the response is explicitly fresh.
	private func expiration(_ response: HTTPURLResponse) -> Date? {
		let vary = (response.value(forHTTPHeaderField: "Vary") ?? "").lowercased().split(separator: ",")
		guard vary.allSatisfy({ ["accept", "accept-encoding"].contains($0.trimmingCharacters(in: .whitespaces)) }),
			response.value(forHTTPHeaderField: "Pragma")?.lowercased() != "no-cache"
		else { return nil }
		let directives = (response.value(forHTTPHeaderField: "Cache-Control") ?? "")
			.lowercased().split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }
		guard !directives.contains(where: { $0.hasPrefix("no-cache") || $0 == "no-store" }) else { return nil }
		let now = Date()
		let age = response.value(forHTTPHeaderField: "Age").flatMap(TimeInterval.init) ?? 0
		let serverDate = response.value(forHTTPHeaderField: "Date").flatMap(httpDate.date(from:)) ?? now
		let received = min(serverDate, now.addingTimeInterval(-max(age, 0)))
		if let maxAge = directives.first(where: { $0.hasPrefix("max-age=") }),
			let seconds = TimeInterval(maxAge.dropFirst("max-age=".count).trimmingCharacters(in: CharacterSet(charactersIn: "\""))),
			seconds.isFinite {
			return received.addingTimeInterval(seconds)
		}
		return response.value(forHTTPHeaderField: "Expires").flatMap(httpDate.date(from:))?
			.addingTimeInterval(received.timeIntervalSince(serverDate))
	}

	/// A server may send the request on to another one, which must not get the first one's cookies.
	func urlSession(
		_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
		newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
	) {
		var request = request
		request.setValue(request.url.flatMap(Http.shared.cookies(for:)), forHTTPHeaderField: "cookie")
		completionHandler(request)
	}

	private func decode(_ load: Load, _ address: String, expires: Date?, _ bytes: @escaping () throws -> Data) {
		decoding.addOperation { [self] in
			do {
				let file = try PictureFile(bytes())
				while true {
					lock.lock()
					let needs = load.waiting.values.map(\.need)
					lock.unlock()
					if needs.isEmpty { return stop(load, address) }
					let image = try file.picture(needs.map { $0.part(of: file.whole) }.max() ?? 1)
					let asFrames = needs.contains(where: \.asFrames)
					let frames = asFrames ? image.film?.asFrames(file.whole) : nil
					if finish(load, address, .success(image), frames: frames, attemptedFrames: asFrames, expires: expires) { return }
					// Someone came meanwhile who needs it larger.
				}
			} catch {
				finish(load, address, .failure(error))
			}
		}
	}

	/// Gives it to all who wait, or says that it is too small for one of them.
	@discardableResult
	private func finish(
		_ load: Load, _ address: String, _ result: Result<UIImage, Error>,
		frames: UIImage? = nil, attemptedFrames: Bool = false, expires: Date? = nil
	) -> Bool {
		lock.lock()
		let isFinal = load.waiting.values.allSatisfy { one in
			guard case .success(let image) = result, let picture = image as? Picture else { return true }
			return (!one.need.asFrames || attemptedFrames || picture.film == nil)
				&& picture.decodedPart >= one.need.part(of: picture.size)
		}
		let waiting = isFinal ? load.waiting : [:]
		if isFinal, loads[address] === load {
			loads[address] = nil
			if let expires, expires > Date(), case .success(let picture as Picture) = result {
				let cost = picture.cost + (frames == nil ? 0 : picture.film?.wholeCost ?? 0)
				let cached = Cached(picture, frames: frames, attemptedFrames: attemptedFrames, expires: expires)
				memory.setObject(cached, forKey: address as NSString, cost: cost)
			}
		}
		lock.unlock()
		guard isFinal else { return false }
		DispatchQueue.main.async { [self] in
			for id in waiting.keys {
				// One of them may have left on the way here, or because of the one before.
				lock.lock()
				let one = load.waiting.removeValue(forKey: id)
				lock.unlock()
				guard let one else { continue }
				one.done(one.need.asFrames ? result.map { frames ?? $0 } : result)
			}
		}
		return true
	}
}

/// The bytes of a `data:` address.
private func inline(_ address: String) throws -> Data {
	guard let comma = address.firstIndex(of: ",") else { throw URLError(.badURL) }
	let body = String(address[address.index(after: comma)...])
	let text = body.removingPercentEncoding ?? body
	let data = address[..<comma].hasSuffix(";base64") ? Data(base64Encoded: text, options: .ignoreUnknownCharacters) : Data(text.utf8)
	guard let data else { throw CocoaError(.fileReadCorruptFile) }
	return data
}

/// PNG, JPEG, HEIC, WebP, GIF and whatever else iOS can read.
private struct PictureFile {
	let whole: CGSize
	private let source: CGImageSource
	private let first: Int
	private let isTurned: Bool
	private let delays: [Double]

	init(_ data: Data) throws {
		guard let source = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary)
		else { throw CocoaError(.fileReadCorruptFile) }
		self.source = source
		first = CGImageSourceGetPrimaryImageIndex(source)
		guard let about = CGImageSourceCopyPropertiesAtIndex(source, first, nil) as? [CFString: Any],
			let width = about[kCGImagePropertyPixelWidth] as? CGFloat, width > 0,
			let height = about[kCGImagePropertyPixelHeight] as? CGFloat, height > 0
		else { throw CocoaError(.fileReadCorruptFile) }
		// A phone's camera writes the picture as its sensor lies, and how to turn it.
		let turn = about[kCGImagePropertyOrientation] as? Int ?? 1
		isTurned = turn != 1
		whole = turn > 4 ? CGSize(width: height, height: width) : CGSize(width: width, height: height)
		let count = CGImageSourceGetCount(source)
		let times = count > 1 ? (0..<count).map { Self.delay(source, $0) } : []
		delays = times.contains(nil) ? [] : times.compactMap { $0 }
	}

	/// Not one that moves if a frame has no time, as a HEIC file may have several pictures.
	private static func delay(_ source: CGImageSource, _ index: Int) -> Double? {
		guard let about = CGImageSourceCopyPropertiesAtIndex(source, index, nil) as? [CFString: Any] else { return nil }
		let kinds = [
			(kCGImagePropertyGIFDictionary, kCGImagePropertyGIFUnclampedDelayTime, kCGImagePropertyGIFDelayTime),
			(kCGImagePropertyPNGDictionary, kCGImagePropertyAPNGUnclampedDelayTime, kCGImagePropertyAPNGDelayTime),
			(kCGImagePropertyWebPDictionary, kCGImagePropertyWebPUnclampedDelayTime, kCGImagePropertyWebPDelayTime),
			(kCGImagePropertyHEICSDictionary, kCGImagePropertyHEICSUnclampedDelayTime, kCGImagePropertyHEICSDelayTime),
		]
		for (kind, exact, rounded) in kinds {
			guard let times = about[kind] as? [CFString: Any],
				let time = times[exact] as? Double ?? times[rounded] as? Double, time.isFinite
			else { continue }
			// Many files say that they have no delay, and browsers take that for a tenth of a second.
			return time < 0.011 ? 0.1 : min(time, 3600)
		}
		return nil
	}

	func picture(_ part: CGFloat) throws -> Picture {
		let longest = part < 1 ? Int((max(whole.width, whole.height) * part).rounded(.up)) : nil
		guard let image = Self.image(source, first, longest, turn: isTurned) else { throw CocoaError(.fileReadCorruptFile) }
		return Picture.make(image, whole: whole, part: part, film: delays.isEmpty ? nil : Film(source, delays, longest, like: image))
	}

	/// Decoded here, and not when it is drawn, which would be on the main thread.
	static func image(_ source: CGImageSource, _ index: Int, _ longest: Int?, turn: Bool = false) -> CGImage? {
		var options: [CFString: Any] = [kCGImageSourceShouldCacheImmediately: true]
		if longest == nil, !turn { return CGImageSourceCreateImageAtIndex(source, index, options as CFDictionary) }
		options[kCGImageSourceCreateThumbnailFromImageAlways] = true
		options[kCGImageSourceCreateThumbnailWithTransform] = true
		options[kCGImageSourceThumbnailMaxPixelSize] = longest
		return CGImageSourceCreateThumbnailAtIndex(source, index, options as CFDictionary)
	}
}

/// The frames of a picture that moves. A short one keeps them. Otherwise each is decoded when its
/// time comes.
final class Film {
	let delays: [Double]
	/// What it may hold in memory.
	let cost: Int
	let wholeCost: Int
	private let source: CGImageSource
	private let longest: Int?
	private let keeps: Bool
	private var kept: [Int: CGImage] = [:]
	private let queue = DispatchQueue(label: "dev.sveltynx.film", qos: .userInitiated)

	init(_ source: CGImageSource, _ delays: [Double], _ longest: Int?, like frame: CGImage) {
		self.source = source
		self.delays = delays
		self.longest = longest
		let one = frame.bytesPerRow * frame.height
		wholeCost = one * delays.count
		keeps = wholeCost < 16 << 20
		cost = keeps ? wholeCost : one
	}

	func frame(_ index: Int, cache: Bool, done: @escaping (CGImage?) -> Void) {
		queue.async { [self] in
			let image = kept[index] ?? PictureFile.image(source, index, longest)
			if cache, keeps { kept[index] = image }
			DispatchQueue.main.async { done(image) }
		}
	}

	/// As UIKit has it, where all frames last the same. A longer one is there several times.
	func asFrames(_ whole: CGSize) -> UIImage? {
		guard wholeCost <= 32 << 20 else { return nil }
		let times = delays.map { max(1, Int(($0 * 100).rounded())) }
		let step = times.reduce(0) { a, b in
			var (a, b) = (a, b)
			while b != 0 { (a, b) = (b, a % b) }
			return a
		}
		var frames: [UIImage] = []
		let duration = times.reduce(0, +)
		let interval = max(step, duration / max(600, times.count))
		for (index, time) in times.enumerated() {
			guard let image = PictureFile.image(source, index, longest) else { return nil }
			let count = max(1, Int((Double(time) / Double(interval)).rounded()))
			frames += Array(repeating: Picture.make(image, whole: whole), count: count)
		}
		return UIImage.animatedImage(with: frames, duration: Double(duration) / 100)
	}
}

/// Shows a picture, and plays one that moves.
final class PictureView: UIImageView {
	/// Whether one that moves starts by itself.
	var playsAlone = true
	var cachesFrames = true
	/// How often it plays, where 0 is without end.
	var loops = 0
	/// Hears `startplay`, `currentloopcomplete` and `finalloopcomplete`.
	var onEvent: ((String) -> Void)? { didSet { if isPlaying, !hasSaidStart { say("startplay") } } }

	/// What was given, where `image` is one of its frames.
	private var shown: UIImage?
	private var film: Film?
	private var clock: CADisplayLink?
	private var isPlaying = false
	private var hasSaidStart = false
	private var index = 0
	private var loop = 0
	private var since = 0.0
	private var upcoming: CGImage?
	private var request = 0
	private var requests: [Bool: PictureRequest] = [:]

	override var image: UIImage? {
		// UIKit reads it to draw, so it is the frame of now.
		get { super.image }
		set {
			guard newValue !== shown || newValue == nil else { return }
			super.image = newValue
			// Lynx reapplies the template mode after assigning an animated image.
			if film != nil, let frame = newValue?.cgImage, frame === shown?.cgImage,
				newValue?.renderingMode == .alwaysTemplate {
				shown = newValue
				return
			}
			shown = newValue
			film = (newValue as? Picture)?.film
			isPlaying = false
			rewind()
			if film != nil, playsAlone { play() } else { tick() }
		}
	}

	/// Goes on from where it is.
	func play() {
		guard film != nil, !isPlaying else { return }
		if loops > 0, loop >= loops { rewind() }
		isPlaying = true
		hasSaidStart = false
		if onEvent != nil { say("startplay") }
		prepare()
		tick()
	}

	func pause() {
		isPlaying = false
		tick()
	}

	private func rewind() {
		index = 0
		loop = 0
		upcoming = nil
		request += 1
	}

	func restart() {
		stop()
		play()
	}

	func stop() {
		pause()
		rewind()
		if film != nil { super.image = shown }
	}

	// Lynx calls these two as well.
	override func startAnimating() { film == nil ? super.startAnimating() : play() }
	override func stopAnimating() { film == nil ? super.stopAnimating() : pause() }

	override func didMoveToWindow() {
		super.didMoveToWindow()
		tick()
		if window != nil {
			for request in requests.values { request.resume() }
		} else {
			// Moving to another parent can briefly detach the view in the same update.
			DispatchQueue.main.async { [weak self] in
				guard let self, self.window == nil else { return }
				for request in self.requests.values { request.suspend() }
			}
		}
	}

	func track(_ request: PictureRequest?, placeholder: Bool) {
		requests[placeholder]?.cancel()
		requests[placeholder] = request
		request?.resume()
	}

	deinit {
		for request in requests.values { request.cancel() }
	}

	private func say(_ event: String) {
		if event == "startplay" { hasSaidStart = true }
		onEvent?(event)
	}

	/// The clock goes only while there is something to see. It holds on to the view, too.
	private func tick() {
		guard isPlaying, window != nil, let film else {
			clock?.invalidate()
			clock = nil
			return
		}
		guard clock == nil else { return }
		since = CACurrentMediaTime()
		let clock = CADisplayLink(target: self, selector: #selector(look))
		clock.preferredFramesPerSecond = min(60, max(10, Int(2 / (film.delays.min() ?? 0.1))))
		clock.add(to: .main, forMode: .common)
		self.clock = clock
	}

	private func prepare() {
		guard let film else { return }
		request += 1
		let mine = request
		film.frame((index + 1) % film.delays.count, cache: cachesFrames) { [weak self] image in
			guard let self, self.request == mine else { return }
			self.upcoming = image
		}
	}

	@objc private func look() {
		guard let film, let shown else { return }
		let now = CACurrentMediaTime()
		let delay = film.delays[index]
		guard now - since >= delay else { return }
		if index == film.delays.count - 1 {
			if loops > 0, loop + 1 >= loops {
				loop += 1
				pause()
				say("currentloopcomplete")
				return say("finalloopcomplete")
			}
		}
		// Waits if the phone is slower than the picture.
		guard let upcoming else { return }
		if index == film.delays.count - 1 {
			loop += 1
			say("currentloopcomplete")
		}
		index = (index + 1) % film.delays.count
		let frame = UIImage(cgImage: upcoming, scale: shown.scale, orientation: .up)
		super.image = shown.renderingMode == .alwaysTemplate ? frame.withRenderingMode(.alwaysTemplate) : frame
		self.upcoming = nil
		since = now - since > delay * 2 ? now : since + delay
		prepare()
	}
}

/// A detached view leaves the shared download and can request it again if reattached.
final class PictureRequest {
	typealias Start = (@escaping (Result<UIImage, Error>) -> Void) -> () -> Void
	private var done: ((Result<UIImage, Error>) -> Void)?
	private var start: Start?
	private var stop: (() -> Void)?
	private var attempt = 0

	init(start: @escaping Start, done: @escaping (Result<UIImage, Error>) -> Void) {
		self.start = start
		self.done = done
	}

	func resume() {
		guard let start, stop == nil else { return }
		let attempt = attempt
		stop = start { [weak self] result in
			guard let self, self.attempt == attempt else { return }
			let done = self.done
			self.done = nil
			self.start = nil
			self.stop = nil
			done?(result)
		}
	}

	func suspend() {
		attempt += 1
		stop?()
		stop = nil
	}

	func cancel() {
		suspend()
		start = nil
		done = nil
	}
}
