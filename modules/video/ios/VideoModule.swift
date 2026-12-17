import AVKit
import Sveltynx

/// The players of one page. They end with it.
final class VideoModule: NativeModule {
	private var players: [Int: VideoPlayer] = [:]
	private var count = 0

	/// The player that `<VideoView>` names, if JavaScript still holds it.
	func player(_ key: Int) -> VideoPlayer? { players[key] }

	override func define() {
		functions()
		sharedClass("VideoPlayer", VideoPlayer.self) { video in
			video.constructor { [unowned self] args in
				count += 1
				let player = VideoPlayer(key: count)
				players[player.key] = player
				player.onGone = { [weak self] in self?.players[player.key] = nil }
				if args.count > 0, let source = try Source(Self.optionsOrNil(args, 0)) { player.replace(source) }
				return player
			}
			video.function("play") { player, _ in player.play() }
			video.function("pause") { player, _ in player.pause() }
			video.function("replace") { player, args in player.replace(try Source(Self.optionsOrNil(args, 0))) }
			video.function("seekBy") { player, args in player.currentTime += try args.double(0) }
			video.function("replay") { player, _ in
				player.currentTime = 0
				player.play()
				return nil
			}
			video.property("key", get: { $0.key })
			video.property("state", get: { $0.state() })
			video.property("currentTime", get: { $0.currentTime }) { player, args in player.currentTime = try args.double(0) }
			video.property("duration", get: { $0.duration })
			video.property("playing", get: { $0.isPlaying })
			video.property("volume", get: { $0.volume }) { player, args in player.volume = Float(try args.double(0)) }
			video.property("muted", get: { $0.muted }) { player, args in player.muted = try args.bool(0) }
			video.property("loop", get: { $0.loop }) { player, args in player.loop = try args.bool(0) }
			video.property("playbackRate", get: { $0.playbackRate }) { player, args in
				player.playbackRate = Float(try args.double(0))
			}
			video.property("preservesPitch", get: { $0.preservesPitch }) { player, args in
				player.preservesPitch = try args.bool(0)
			}
			video.property("staysActiveInBackground", get: { $0.staysActiveInBackground }) { player, args in
				player.staysActiveInBackground = try args.bool(0)
			}
			video.property("timeUpdateEventInterval", get: { $0.timeUpdateInterval }) { player, args in
				player.timeUpdateInterval = max(0, try args.double(0))
			}
			video.property("subtitleTrack", get: { $0.selected(.legible) }) { player, args in
				player.select(.legible, try Self.optionsOrNil(args, 0)?.stringOrNil("id"))
			}
			video.property("audioTrack", get: { $0.selected(.audible) }) { player, args in
				player.select(.audible, try Self.optionsOrNil(args, 0)?.stringOrNil("id"))
			}
			video.property("preferredVideoTrack", get: { $0.preferredVideoTrack?.described ?? NSNull() }) { player, args in
				player.prefer(quality: try Self.optionsOrNil(args, 0)?.stringOrNil("id"))
			}
			video.property(
				"maxResolution",
				get: { player -> Any in
					player.maxResolution.map { ["width": Double($0.width), "height": Double($0.height)] } ?? NSNull()
				}
			) { player, args in
				let size = try Self.optionsOrNil(args, 0)
				player.maxResolution = try size.map { CGSize(width: try $0.double("width"), height: try $0.double("height")) }
			}
		}
	}

	private func functions() {
		function("isPictureInPictureSupported") { _ in AVPictureInPictureController.isPictureInPictureSupported() }
		// useCaching does nothing on iOS yet, so there is no cache to tell about.
		function("cacheSize") { _ in 0 }
		asyncFunction("clearCache") { _ in nil }
		asyncFunction("setCacheSize") { _ in nil }
		for name in ["enterFullscreen", "exitFullscreen", "startPictureInPicture", "stopPictureInPicture"] {
			asyncFunction(name) { [weak self] args in try await self?.run(name, args.int(0)) }
		}
	}

	@MainActor private func run(_ name: String, _ id: Int) throws {
		let view: VideoElement = try element(id)
		switch name {
		case "enterFullscreen": view.fullscreen(true)
		case "exitFullscreen": view.fullscreen(false)
		case "startPictureInPicture": try view.pictureInPicture(true)
		default: try view.pictureInPicture(false)
		}
	}

	private static func optionsOrNil(_ args: Args, _ key: Int) throws -> Options? {
		args[key] == nil || args[key] is NSNull ? nil : try args.options(key)
	}

	override func onBackground() {
		DispatchQueue.main.async { [self] in
			for player in players.values where !player.staysActiveInBackground { player.pause() }
		}
	}
}
