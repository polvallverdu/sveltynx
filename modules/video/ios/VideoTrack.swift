import AVFoundation

/// One of the qualities of a film.
struct VideoTrack {
	let id: String
	var url: String?
	let size: CGSize
	let codec: FourCharCode?
	let averageBitrate: Double?
	let peakBitrate: Double?
	let frameRate: Double?
	var range = "sdr"

	/// Those of an HLS stream, or the one of a file.
	static func all(of asset: AVURLAsset) async -> [VideoTrack] {
		let variants = ((try? await asset.load(.variants)) ?? []).filter { $0.videoAttributes != nil }
		if !variants.isEmpty { return variants.enumerated().map { VideoTrack($1, id: "\($0)") } }
		guard let track = try? await asset.loadTracks(withMediaType: .video).first,
			let (size, rate, data, formats) = try? await track.load(
				.naturalSize, .nominalFrameRate, .estimatedDataRate, .formatDescriptions)
		else { return [] }
		return [
			VideoTrack(
				id: "\(track.trackID)", size: size, codec: formats.first.map { CMFormatDescriptionGetMediaSubType($0) },
				averageBitrate: Double(data), peakBitrate: nil, frameRate: Double(rate))
		]
	}

	private init(
		id: String, size: CGSize, codec: FourCharCode?, averageBitrate: Double?, peakBitrate: Double?, frameRate: Double?
	) {
		self.id = id
		self.size = size
		self.codec = codec
		self.averageBitrate = averageBitrate
		self.peakBitrate = peakBitrate
		self.frameRate = frameRate
	}

	private init(_ variant: AVAssetVariant, id: String) {
		let video = variant.videoAttributes
		self.init(
			id: id, size: video?.presentationSize ?? .zero, codec: video?.codecTypes.first,
			averageBitrate: variant.averageBitRate, peakBitrate: variant.peakBitRate, frameRate: video?.nominalFrameRate)
		if #available(iOS 26, *) { url = variant.url.absoluteString }
		switch video?.videoRange {
		case .some(.hlg): range = "hlg"
		case .some(.pq): range = "pq"
		default: break
		}
	}

	/// As Android names them.
	private var mimeType: String? {
		switch codec {
		case kCMVideoCodecType_H264: return "video/avc"
		case kCMVideoCodecType_HEVC: return "video/hevc"
		case kCMVideoCodecType_DolbyVisionHEVC: return "video/dolby-vision"
		case kCMVideoCodecType_AV1: return "video/av01"
		case kCMVideoCodecType_VP9: return "video/x-vnd.on2.vp9"
		default: return nil
		}
	}

	private static func known(_ value: Double?) -> Any {
		value.flatMap { $0.isFinite && $0 > 0 ? $0 : nil } ?? NSNull()
	}

	var described: [String: Any] {
		[
			"id": id,
			"url": url ?? NSNull(),
			"size": ["width": Double(size.width), "height": Double(size.height)],
			"mimeType": mimeType ?? NSNull(),
			"isSupported": true,
			"averageBitrate": Self.known(averageBitrate),
			"peakBitrate": Self.known(peakBitrate),
			"bitrate": Self.known(peakBitrate ?? averageBitrate),
			"frameRate": Self.known(frameRate),
			"videoRange": range,
		]
	}
}
