# Sound, video and camera

A design, written on 17 December 2026, before any of it is built.

How sure each statement is:

- **[source]**: read in source code or official docs. The links are at the end.
- **[measured]**: built or run for this document, on Linux. The experiment is not in the repository.
- **[assumed]**: known from experience or worked out, and not checked. The step that builds it has
  to.

No iOS code here had been compiled when this was written, as there was no Mac, and nothing had run on
an emulator or a phone. [What building it changed](#what-building-it-changed) says what has since.

## The decisions

1. Four packages: `@sveltynx/audio`, `@sveltynx/video`, `@sveltynx/camera` and, for the few who need
   it, `@sveltynx/audio-api`.
2. The first three keep Expo's names. They differ where Svelte is better at it: a player's
   properties are reactive, so there are no status hooks.
3. The platforms' own players and cameras do the work: Media3 and CameraX on Android, AVFoundation
   on iOS.
4. We do not use Lynx's own `<video>`. It is experimental and lacks most of what we need.
5. A module can bring its own element. Sveltynx cannot do this yet, so it is step 1.
6. JavaScript gives orders and hears results. Sound, pictures and frames never pass through it.
7. Low level means your own Kotlin and Swift for frames, and the Web Audio API for sound.
8. The developer chooses the scanner for each platform. The default is zxing-cpp on Android, not
   Google's ML Kit: smaller, and it sends nothing to Google. ML Kit is a choice, and iOS uses Apple's.
9. Playing in the background is off until the app turns it on, because Google Play asks questions
   about it.
10. The camera with the scanner is built first. Our development app needs it.

## What may go through JavaScript

Svelte runs on the thread that draws. At 60 Hz a frame has 16.7 ms, and PLAN.md measured frames in a
fast scroll that already use 12 to 24. A module's bytes also cross as base64 text, which is a third
bigger and has to be made and read again.

| Goes through JavaScript             | Never does                                             |
| ----------------------------------- | ------------------------------------------------------ |
| Orders: play, seek, take a picture  | Sound samples, from a file or from the microphone      |
| Changes of state: playing, ended    | Camera or video frames, also small ones                |
| The time, 2 times a second          | Whole photos, videos or recordings: pass the file path |
| Sound levels, at most 20 times      | A position or a level for every frame drawn            |
| Small results: a barcode, a face    | Work that has to happen at an exact time               |
| Web Audio orders with a future time |                                                        |

Three rules follow:

- **Nobody listens, nothing crosses.** `onObserve` already tells a module when somebody listens.
  Each player gets event names of its own, such as `time:12`, so ten players do not wake each other.
- **Moving things move natively.** A progress bar gets the time twice a second and a CSS transition
  fills the gap. A level meter that must be smooth is a native element.
- **Exact times are planned.** JavaScript says "play this at 4.250 s" early enough, and the sound
  thread does it.

The cost of one call across the bridge is not measured. Step 3 should do it on a cheap phone.

## 1. Packages and API

| Package               | Brings                                      | Android       | iOS          |
| --------------------- | ------------------------------------------- | ------------- | ------------ |
| `@sveltynx/audio`     | Player, playlist, recorder, lock screen     | Media3        | AVPlayer     |
| `@sveltynx/video`     | Player, `<VideoView>`                       | Media3        | AVPlayer     |
| `@sveltynx/camera`    | `<CameraView>`, scanner, photo, video       | CameraX       | AVCapture    |
| `@sveltynx/audio-api` | Web Audio, the same classes as in a browser | Our C++ build | The same C++ |

Audio and video share Media3, so the second one costs little.

### Sound

```svelte
<script lang="ts">
	import { useAudioPlayer } from "@sveltynx/audio";

	const player = useAudioPlayer("https://example.com/song.mp3");
</script>

<button onclick={() => (player.playing ? player.pause() : player.play())}>
	{player.playing ? "Pause" : "Play"}
</button>
<p>{Math.round(player.currentTime)} of {Math.round(player.duration)} s</p>
```

```ts
type AudioSource = string | { uri: string; headers?: Record<string, string> };

/** Ends with the component. `createAudioPlayer` lives until `remove()`. */
function useAudioPlayer(source?: AudioSource, options?: AudioPlayerOptions): AudioPlayer;
function createAudioPlayer(source?: AudioSource, options?: AudioPlayerOptions): AudioPlayer;

interface AudioPlayer {
	// Reactive. Reading them in a component keeps the component up to date.
	readonly playing: boolean;
	readonly currentTime: number; // seconds
	readonly duration: number;
	readonly isLoaded: boolean;
	readonly isBuffering: boolean;
	readonly error: Error | null;
	volume: number;
	muted: boolean;
	loop: boolean;

	play(): void;
	pause(): void;
	seekTo(seconds: number): Promise<void>;
	replace(source: AudioSource): void;
	setPlaybackRate(rate: number): void;
	setActiveForLockScreen(
		active: boolean,
		metadata?: AudioMetadata,
		options?: LockScreenOptions,
	): void;
	on(event: "ended" | "error", listener: (event: unknown) => void): () => void;
	remove(): void;
}

function createAudioPlaylist(options: AudioPlaylistOptions): AudioPlaylist; // next, previous, skipTo, add
/** The player that still plays after its page is gone. Expo has no such function. */
function getActivePlayer(): AudioPlayer | null;
function setAudioModeAsync(mode: Partial<AudioMode>): Promise<void>;
function preload(source: AudioSource): Promise<void>;

function useAudioRecorder(options: RecordingOptions): AudioRecorder; // record, pause, stop, uri, metering
function requestRecordingPermissionsAsync(): Promise<PermissionResponse>;
function getRecordingPermissionsAsync(): Promise<PermissionResponse>;
```

### Video

```svelte
<script lang="ts">
	import { useVideoPlayer, VideoView } from "@sveltynx/video";

	const player = useVideoPlayer("https://example.com/film.m3u8", (player) => player.play());
</script>

<VideoView {player} class="aspect-video w-full rounded-xl" nativeControls contentFit="cover" />
```

```ts
interface VideoPlayer extends Omit<AudioPlayer, "setPlaybackRate"> {
	readonly status: "idle" | "loading" | "readyToPlay" | "error";
	playbackRate: number;
	availableSubtitleTracks: SubtitleTrack[];
	subtitleTrack: SubtitleTrack | null;
	replaceAsync(source: VideoSource): Promise<void>;
	generateThumbnailsAsync(times: number[]): Promise<{ uri: string; time: number }[]>;
}

interface VideoViewProps {
	player: VideoPlayer;
	nativeControls?: boolean;
	contentFit?: "contain" | "cover" | "fill";
	surfaceType?: "textureView" | "surfaceView"; // Android
	allowsPictureInPicture?: boolean;
	startsPictureInPictureAutomatically?: boolean;
	onfullscreenenter?(): void;
	onfullscreenexit?(): void;
	onpictureinpicturestart?(): void;
	onpictureinpicturestop?(): void;
	// With bind:this: enterFullscreen, exitFullscreen, startPictureInPicture, stopPictureInPicture
}
```

### Camera

```ts
interface CameraViewProps {
	// First version
	facing?: "back" | "front";
	active?: boolean;
	enableTorch?: boolean;
	barcodeScannerSettings?: { barcodeTypes: BarcodeType[] };
	onbarcodescanned?(code: {
		type: BarcodeType;
		data: string;
		cornerPoints: Point[];
		bounds: Bounds;
	}): void;
	oncameraready?(): void;
	onmounterror?(error: { message: string }): void;
	// Later
	zoom?: number; // 0 to 1
	flash?: "off" | "on" | "auto";
	mode?: "picture" | "video";
	videoQuality?: "2160p" | "1080p" | "720p" | "480p";
	frameProcessor?: string; // section 3
	onframeresult?(result: unknown): void;
	// With bind:this: takePictureAsync, recordAsync, stopRecording, focusAsync({ x, y })
}

function requestCameraPermissionsAsync(): Promise<PermissionResponse>;
function getCameraPermissionsAsync(): Promise<PermissionResponse>;
function scanFromURLAsync(
	url: string,
	barcodeTypes?: BarcodeType[],
): Promise<BarcodeScanningResult[]>;
```

### How it differs from Expo, and why

| Expo                                             | Sveltynx                              | Why                                                                      |
| ------------------------------------------------ | ------------------------------------- | ------------------------------------------------------------------------ |
| `useEvent`, `useAudioPlayerStatus`               | Read `player.playing`                 | Svelte has `createSubscriber` for this. Step 3 proves it on a phone      |
| `onBarcodeScanned`                               | `onbarcodescanned`                    | Svelte's events are lower case                                           |
| `useCameraPermissions`                           | The two async functions               | Our other modules do it so                                               |
| The video surface is `surfaceView`               | `textureView`, and the app can choose | It stays inside its box. See below                                       |
| Microphone samples to JavaScript (`AudioStream`) | None                                  | See the rule above                                                       |
| No focus on a point                              | `focusAsync`                          | People expect to tap what should be sharp                                |
| No way back to a player whose page is gone       | `getActivePlayer()`                   | Background sound outlives its page, and the next page needs its controls |
| Options in a config plugin                       | `media` in `sveltynx.config.js`       | We have no plugins                                                       |

### Which surface a video is drawn on, on Android

The app chooses with `surfaceType`. This is what each is good at:

|               | `textureView`, our default                             | `surfaceView`, Expo's default                              |
| ------------- | ------------------------------------------------------ | ---------------------------------------------------------- |
| How           | Drawn as a part of the page                            | A layer of its own, which the system draws                 |
| Good at       | Clipping to any shape, moving, lying over other videos | Battery, HDR, protected film **[source]**                  |
| Known trouble | Turns dark while it fades, in Expo                     | With `contentFit="cover"` it can spill over its neighbours |

The spilling is a [fault in Media3](https://github.com/androidx/media/issues/1107) that is still
open. In Expo it showed as [lost rounded corners](https://github.com/expo/expo/issues/33789) when
one video lies on another, and as
[a part of the next tab's video](https://github.com/expo/expo/issues/37382). Expo's answer to both
was [to add `textureView` as a choice](https://github.com/expo/expo/pull/36212). Rounded corners on
one video alone are not known to fail today.

The fading is [open in Expo](https://github.com/expo/expo/issues/51672), where the `surfaceView`
fades well. The report proposes `isOpaque = false` on the `TextureView`. Step 5 does this and checks
it.

Full screen and protected film always use a `surfaceView`. The kind is fixed when the view is made,
before Lynx gives it its properties, so there are two elements, `native-video` and
`native-video-surface`, and `<VideoView>` picks one.

### How a module brings an element

Today only Sveltynx itself can register elements. A module's package should name its own:

```xml
<!-- modules/video/android/src/main/AndroidManifest.xml -->
<meta-data android:name="dev.sveltynx.element.native-video" android:value="dev.sveltynx.video.VideoElement" />
```

```jsonc
// modules/video/package.json
"sveltynx": {
	"android": "android",
	"ios": { "path": "ios", "modules": { "Video": "VideoModule" }, "elements": { "native-video": "VideoElement" } }
}
```

The tag must not be `video`. On iOS the Lynx package that we already link takes that name
**[source]**.

**Android.** This was compiled into a release app with R8 against Lynx 4.3.0, and the elements were
still in it **[measured]**. It was not run.

```kotlin
// packages/android/.../Element.kt, new
abstract class Element<V : View>(context: LynxContext) : LynxUI<V>(context) {
	internal lateinit var host: ModuleHost
	val activity: FragmentActivity get() = host.activity

	@Suppress("UNCHECKED_CAST")
	fun <M : Module> module(name: String): M = host.find(name) as M

	fun send(event: String, detail: Map<String, Any?> = emptyMap()) =
		lynxContext.eventEmitter.sendCustomEvent(LynxDetailEvent(sign, event, HashMap(detail)))
}

internal fun moduleElements(host: ModuleHost): List<Behavior> =
	elementsInManifest(host.activity).map { (tag, className) ->
		val create = Class.forName(className).getConstructor(LynxContext::class.java)
		object : Behavior(tag) {
			override fun createUI(context: LynxContext) =
				(create.newInstance(context) as Element<*>).also { it.host = host }
		}
	}
```

```kotlin
// modules/video/android/.../VideoElement.kt
class VideoElement(context: LynxContext) : Element<PlayerView>(context) {
	override fun createView(context: Context) =
		LayoutInflater.from(context).inflate(R.layout.sveltynx_video, null) as PlayerView

	@LynxProp(name = "player")
	fun setPlayer(id: Int) { view.player = module<VideoModule>("Video").player(id) }

	override fun destroy() { view.player = null; super.destroy() }
}
```

Lynx seems to call `createView` while `LynxUI` is still being made, so a field of your class is not
there yet. Keep such fields in the view.

**iOS.** Not compiled when this was written. The app does it this way now.

```swift
// packages/ios/Sources/Sveltynx/Elements.swift, at the end of register(in:)
for (tag, name) in Bundle.main.object(forInfoDictionaryKey: "SveltynxElements") as? [String: String] ?? [:] {
	if let type = NSClassFromString(name) { config.registerUI(type, withName: tag) }
}

// modules/video/ios/VideoElement.swift
@objc(VideoElement)
public final class VideoElement: LynxUI<PlayerLayerView> {
	public override func createView() -> PlayerLayerView? { PlayerLayerView() }

	@objc(__lynx_prop_config__player)
	class func playerConfig() -> [String] { ["player", "setPlayer", "NSInteger"] }

	@objc(setPlayer:requestReset:)
	func setPlayer(_ id: Int, requestReset: Bool) {
		view().playerLayer.player = requestReset ? nil : VideoModule.player(id)
	}
}
```

There must be no Swift base class of our own that is generic: `NSClassFromString` may not find what
extends it **[assumed]**. An extension of `LynxUI` with `send` and `module` does the same job.

**Methods**, such as `takePictureAsync`, go through the module and not through Lynx's `invoke`,
which loses our error codes. JavaScript sends the element's number. The module finds the element
with `findLynxUIBySign` on Android and `LynxView.findUIByIndex` on iOS **[source]**:

```ts
camera.callAsync("takePicture", node.id, options);
```

**Files to change**

| Where                                                                         | What                                                              |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `packages/android`: `Element.kt`                                              | New, as above                                                     |
| `packages/android`: `Modules.kt`, `Module.kt`                                 | Keep the page's `LynxView`. Add `element(id)`                     |
| `packages/android`: `SveltynxActivity.kt`                                     | `.addBehaviors(ELEMENTS + moduleElements(modules))`               |
| `packages/android`: `consumer-rules.pro`                                      | Keep the constructors of `Element`'s subclasses                   |
| `packages/ios`: `Elements.swift`                                              | The loop above, and the extension                                 |
| `packages/ios`: `NativeModule.swift`, `Modules.swift`, `ViewController.swift` | `element(id)`                                                     |
| `packages/cli/src/modules.ts`                                                 | `ios.elements`. Give each module's target the `Lynx` product too  |
| `packages/cli/src/ios.ts`, `ios-store.ts`                                     | Write `SveltynxElements`. Check that those classes are in the app |
| `packages/core/src/node.ts`                                                   | `get id()`, from `__GetElementUniqueID`                           |
| `packages/kit/src/index.ts`                                                   | Add packages with `.svelte` files to `ssr.noExternal`             |
| `native-modules.mdx`, `examples/native`                                       | A section and a small example                                     |

A package picks its component as the kit does: the export condition `svelte-custom-renderer` gives
the phone's `.svelte`, and `default` gives the web's.

## 2. The normal level

**Playing.** ExoPlayer and AVPlayer for both packages. Both are used on the main thread, as our
JavaScript is, so `player.currentTime` can be read at once. They load and decode on threads of their
own.

**Streaming.** HLS works on both phones. DASH works on Android only, as AVPlayer does not play it
**[assumed]**. Advice for the docs: use HLS.

**Captions.** First those inside the stream, which both players draw with the user's own caption
settings. Separate WebVTT files come later: Media3 takes them, but on iOS we would draw them.

**Full screen and picture in picture** are one mechanism on Android. The player's view moves out of
the page into the activity's root view and back again. Expo does the same for picture in picture
**[source]**. The app's manifest needs `supportsPictureInPicture`, and Android 8. On iOS
`AVPlayerViewController` does both. Without controls, `AVPictureInPictureController` does it on our
own layer.

**Lock screen and background.** On Android a `MediaSessionService` holds the player, and Media3
makes the notification. On iOS it is `MPNowPlayingInfoCenter`, `MPRemoteCommandCenter` and the
background mode `audio`. One player at a time has the lock screen. It outlives its page. All other
players end with their page.

**Other apps' sound.** `setAudioModeAsync` with Expo's `interruptionMode`. A phone call pauses us
and we go on afterwards if the system says so. Pulling out headphones pauses. ExoPlayer has both
built in **[source]**. On iOS we listen for `AVAudioSession` notifications. The session belongs to
the whole app, so `@sveltynx/audio` owns it and video and the recorder ask it.

**Recording** writes to a file with `MediaRecorder` and `AVAudioRecorder`, and JavaScript gets the
path. Recording in the background is another setting.

**Preloading and caching.** Media3 has a disk cache for everything it plays. On iOS we can cache
plain files such as MP4, but not HLS with our cache; Expo has the same limit **[source]**. The docs
say so.

**Many videos in a list.** A phone can decode only a few at once. A `createVideoPool(3)` keeps three
players: the one before, this one and the next. A row shows a picture until it has a player. Plain
JavaScript moves the players as rows appear. It moves players, not frames, so that is cheap.

**DRM: yes, as a step of its own.** The field `drm` is Expo's: `type`, `licenseServer`, `headers`,
and for iOS `certificateUrl` and `contentId`. Android has Widevine, which Media3 takes as settings
of the source. iOS has FairPlay, through `AVContentKeySession`. It is written for both, but iOS
stays marked "not tested" in the docs until somebody has a FairPlay account: Apple approves only
teams that [provide a streaming service](https://developer.apple.com/streaming/fps/) **[source]**.
Protected films are not cached. On the web it is Encrypted Media Extensions, with Widevine in Chrome
and Firefox and FairPlay in Safari **[assumed]**; hls.js handles the first.

**Lynx's own `<video>`** **[source]**: in 4.3.0 it is Apache-2.0 and marked experimental. It plays
an address and has play, pause and seek. It has no captions, lock screen, full screen, picture in
picture, cache or headers, the player dies with its element, and on Android it wants Media3 1.0.2,
from 2023. There is no `<audio>` and no camera in the open source.

## 3. The low level

### Sound: the Web Audio API

It has one more use than instruments and games: AI agents like to make an app's sound effects with a
few lines of synthesizer code, and that code is Web Audio. It should work here unchanged, so the
first set below includes what such code uses, and `AudioContext` is also a global, as in a browser.

`@sveltynx/audio-api` has the classes of a browser, so one file works everywhere:

```ts
import { AudioContext } from "@sveltynx/audio-api";

const context = new AudioContext();
const click = await context.decodeAudioData(await (await fetch("/click.wav")).arrayBuffer());
for (let beat = 0; beat < 16; beat++) {
	const source = context.createBufferSource();
	source.buffer = click;
	source.connect(context.destination);
	source.start(context.currentTime + 0.1 + beat * 0.5); // exact, whatever JavaScript does meanwhile
}
```

**First set:** context, decoding, buffer source, oscillator with custom waves, gain, biquad filter,
stereo panner, wave shaper, analyser, delay, convolver, compressor, and `AudioParam` with its ramps.
The engine has all but the compressor **[source]**, which effects for browsers often use, so we have
to add that one.

A decoded file stays native, and JavaScript holds a number. `getChannelData` is the one exception to
the rule about samples: effects make noise by filling a short buffer, so it gives an array that is
copied to the engine once, when the sound starts. The docs say to keep such buffers short and to
make them once.

**The engine is not ours.** react-native-audio-api is MIT and its C++ engine is nearly free of React
Native. We take that part and write our own thin bridge. What was tried **[measured]**:

- All 92 files of the engine compiled for arm64 and x86_64 without React Native. They still need the
  header and one file of JSI, React Native's JavaScript interface, in about 13 places.
- Of its own 1,936 tests, 1,883 passed as an Android program on this Linux machine. Among them are
  those that start an oscillator in the middle of a block of samples. Four groups of tests about
  decoding files crashed and one about recording failed. The cause is not known. Such a program has
  no Android media system, which is the likely reason.
- It has not made a sound on a phone.

Someone who builds an app has no C++ tools for Android, so we ship it already built: an AAR and an
xcframework. That is a release job to own, and a fork to keep up to date.

**Your own processing** has the same name on both sides,
`new AudioWorkletNode(context, "bitcrusher")`. On the web it is an `AudioWorklet` in JavaScript. On
a phone it is a Kotlin, Swift or C++ class:

```kotlin
interface AudioProcessor {
	/** On the sound thread, about every 3 ms. Do not allocate, lock or wait. */
	fun process(input: Array<FloatBuffer>, output: Array<FloatBuffer>, frames: Int)
}
```

Kotlin there can stutter when memory is cleaned up, so the docs recommend C++ for real instruments.

### Pictures: your own Kotlin and Swift

A frame processor is a class in the app or in a package. The camera gives it frames on a thread of
its own and drops frames while it is busy. What it returns, if anything, becomes `onframeresult`.

```kotlin
interface FrameProcessor : AutoCloseable {
	fun process(frame: ImageProxy): Map<String, Any?>?
}
```

```swift
public protocol FrameProcessor: AnyObject {
	init()
	func process(_ frame: CMSampleBuffer) -> [String: Any]?
}
```

```svelte
<CameraView frameProcessor="faces" onframeresult={(faces) => (count = faces.count)} />
```

The scanner on Android is itself such a class, so the interface is proven by step 2. It compiled
with CameraX and zxing-cpp **[measured]**. To change what is drawn, as a filter does: Media3's
`Effect` for video on Android, `AVVideoComposition` on iOS, and the GPU. On the web, a canvas with
`requestVideoFrameCallback`. The app gets the real player with `VideoModule.player(id)`.

### What is realistic

| Wish                                     | Answer                                                           |
| ---------------------------------------- | ---------------------------------------------------------------- |
| A metronome, a drum machine, game sounds | Yes, with planned times                                          |
| A synthesizer you play by touching       | Yes. The touch adds a frame or so; cheap Android phones add more |
| A waveform or spectrum that moves        | Yes, as a native element                                         |
| Finding faces or text in the camera      | Yes, in Kotlin and Swift                                         |
| Filters on a live video                  | Yes, in native GPU code. Nothing ready-made from us              |
| A studio with many tracks and effects    | The engine may do it. Not promised                               |

### What we should not build

- **Frames or samples in JavaScript, or a second JavaScript engine for them.** It is the biggest
  part of VisionCamera's work, and a Kotlin or Swift class does more with less.
- **Skia.** A large library, for effects that the platforms can do.
- **Our own sound engine, codecs or FFmpeg.** Years of work, and patent and licence questions.
- **A video editor, live broadcasting or calls, for now.** Each is a product. Expo's users get them
  from React Native packages, which do not work here. Calls, with WebRTC, are the likeliest to be
  missed, and can become a package of their own later.

## 4. Size, permissions, stores, licences

**Size on Android [measured].** Release builds with R8. The download is for one arm64 phone, with
its code compressed, compared with the same app without it.

| Added                                       | Download               |
| ------------------------------------------- | ---------------------- |
| Audio (player and lock screen)              | +0.81 MB               |
| The same with HLS and DASH                  | +0.91 MB               |
| Audio and video, HLS and DASH               | +1.28 MB               |
| Camera: preview, photo, frames              | +0.50 MB               |
| The same with recording video               | +0.61 MB               |
| Camera with the scanner ZXing (Java)        | +0.59 MB               |
| **Camera with the scanner zxing-cpp**       | **+1.24 MB**           |
| Camera with Google's scanner, on demand     | +0.82 MB               |
| Camera with Google's scanner, in the app    | +3.90 MB               |
| Audio, video, camera and zxing-cpp together | +2.59 MB               |
| Web Audio engine, without Oboe              | about +0.7 MB, at most |

Native libraries before compression, in kB **[measured]**:

| Library                | arm64-v8a | armeabi-v7a | x86            | x86_64       |
| ---------------------- | --------- | ----------- | -------------- | ------------ |
| Media3                 | 0         | 0           | 0              | 0            |
| Camera with zxing-cpp  | 1,784     | 1,258       | 1,900          | 1,870        |
| zxing-cpp 3.2.2, alone | 839       | 644         | 950            | 915          |
| ML Kit's scanner       | 4,947     | 3,244       | 6,122          | 5,909        |
| Web Audio engine       | 2,020     | not built   | not built      | not measured |
| Oboe 1.11.2            | 345       | 227         | not comparable | 344          |

All the 64-bit libraries from others are ready for 16 KB pages, which Google Play requires. The
engine must be built so too. On iOS all but the Web Audio engine is part of the system, so it should
add well under 1 MB **[assumed]**.

**The scanner is the app's choice, for each platform**

| On Android                        | `"zxing"`, default      | `"google"`                                       | `"google-bundled"`      |
| --------------------------------- | ----------------------- | ------------------------------------------------ | ----------------------- |
| Adds to the camera **[measured]** | 0.74 MB                 | 0.32 MB                                          | 3.40 MB                 |
| Works                             | At once, on every phone | After Google Play services has downloaded it     | At once, on every phone |
| Sends data                        | No                      | Usage numbers to Google, and the app must say so | The same                |
| Licence                           | Apache-2.0              | Google's terms                                   | Google's terms          |

zxing-cpp is the choice **[measured]**. Both read the same 804 pictures of 1280×720: a QR code of a
dev server's address and an EAN-13, drawn small, turned, tilted, blurred, moved, with low contrast,
dark, noisy, shaded and inverted, 12 of each level. With the options the camera uses (`tryHarder`,
`tryRotate`, `tryInvert`, `tryDownscale`) zxing-cpp read 536 and the Java ZXing at its hardest 381.
The rows the Android emulator finished gave the same counts as the computer.

| Picture                   | zxing-cpp | ZXing, Java |
| ------------------------- | --------- | ----------- |
| Modules of 2 px           | 12 of 12  | 0           |
| Tilted 55° / 65°          | 11 / 9    | 2 / 0       |
| Blurred 1.5 px            | 12        | 4           |
| Moved 5 px while taken    | 12        | 7           |
| Contrast 15% / 10%        | 12 / 12   | 0 / 0       |
| Noise 30 / 45             | 11 / 5    | 5 / 0       |
| Inverted, modules of 2 px | 11        | 0           |
| EAN-13 with 1.5 px bars   | 8         | 0           |
| EAN-13 turned 30°         | 0         | 12          |

The median time for a frame was 5 ms for zxing-cpp (in WebAssembly on the computer) and 7.5 ms for
Java. Neither read a code with everything at once, nor one blurred by 2 px or more. zxing-cpp misses
a barcode turned by 30° that Java reads. Use version 3.1.1: 3.2.2 needs a newer Kotlin than our
build has **[measured]**. The web reads with zxing-wasm 3.1.9, the same C++.

**The developer chooses the scanner**, for each platform, in `media.scanner`. Each choice is a source
folder and a dependency of the package, so an app has the code of only one:

| `media.scanner.android` | What                                                   | Adds    |
| ----------------------- | ------------------------------------------------------ | ------- |
| `"zxing"` (default)     | zxing-cpp                                              | 0.74 MB |
| `"google"`              | ML Kit, loaded by Google Play services at install time | 0.32 MB |
| `"google-bundled"`      | ML Kit inside the app                                  | 3.40 MB |
| `false`                 | None                                                   | 0       |

On iOS it is `"apple"` (default) or `false`. Google documents ML Kit for iOS only with CocoaPods.
Until Play services has loaded `"google"`, frames give `onmounterror` once and `scanFromURLAsync`
fails with `ERR_SCANNER_NOT_READY`.

**Permissions and settings**

```js
// sveltynx.config.js
media: {
	backgroundPlayback: true, // default false
	backgroundRecording: false,
	scanner: { android: "zxing", ios: "apple" }, // or false
}
```

| For                     | Android                                                                  | iOS                            |
| ----------------------- | ------------------------------------------------------------------------ | ------------------------------ |
| Playing                 | `INTERNET`                                                               | None                           |
| Playing in background   | `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, a service     | Background mode `audio`        |
| Recording               | `RECORD_AUDIO`                                                           | `NSMicrophoneUsageDescription` |
| Recording in background | And `FOREGROUND_SERVICE_MICROPHONE`. It must start while the app is open | Background mode `audio`        |
| Camera                  | `CAMERA`                                                                 | `NSCameraUsageDescription`     |

The settings swap source folders and manifests, as `firebase` does for notifications today.

**Store rules [source]**

- Google Play: every kind of foreground service is declared in the Play Console, with a description
  and a video of it. This is why background playing is off by default.
- Apple 2.5.4: background modes only for what they are for. An app with the mode `audio` that plays
  nothing in the background is rejected.
- Apple 2.5.14: recording needs consent and a clear sign that it happens.

**Licences.** Media3, CameraX, Oboe, zxing-cpp, Video.js and hls.js are Apache-2.0.
Expo, VisionCamera, react-native-video, react-native-audio-api and `barcode-detector` are MIT. All are fine to use, with
their notices. **Do not copy from react-native-track-player 5**: it is commercial and forbids
competing use **[source]**. Version 4 is Apache-2.0. Take react-native-audio-api without its
optional FFmpeg.

## 5. On the web

| Part                            | How                                                                                       | Missing                                    |
| ------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------ |
| Sound, video                    | `<audio>` and `<video>`                                                                   | Playing before the first tap, unless muted |
| HLS                             | Built in: Safari, and Chrome from 142. Elsewhere hls.js, loaded only then                 | DASH                                       |
| Lock screen                     | `navigator.mediaSession`                                                                  |                                            |
| Full screen, picture in picture | The browser's own                                                                         | Differs between browsers                   |
| Recording                       | `MediaRecorder`, levels from an `AnalyserNode`                                            | The file format differs between browsers   |
| Cache                           | The browser's own                                                                         | Control over it                            |
| Camera                          | `getUserMedia`, on https or localhost                                                     | Torch and zoom on many devices             |
| Scanner                         | `BarcodeDetector` where it works, else `barcode-detector` (WebAssembly), loaded only then |                                            |
| Web Audio                       | The browser's own: the package only passes it on                                          |                                            |

`BarcodeDetector` is off in Safari and absent in Firefox, so the fallback matters. On the server the
components render an empty box of the right size.

## 6. The camera

**The smallest first version** has the scanner and nothing else: preview, `facing`, `active`,
`enableTorch`, the two permission functions, `barcodeScannerSettings`, `onbarcodescanned`,
`oncameraready`, `onmounterror`, and the web version. No photo, video, zoom or focus.

- **Android:** CameraX `PreviewView` in compatible mode, so that it moves and clips with the page,
  and `ImageAnalysis` that keeps only the latest frame. zxing-cpp reads it on that thread.
- **iOS:** `AVCaptureSession` with `AVCaptureMetadataOutput`. The system reads the codes, so nothing
  is added. UPC-A arrives as EAN-13 with a leading zero **[assumed]**; we turn it back, as Android
  has it.
- The same code is sent once, and again after it was out of sight for a second. Without this a code
  in view would wake JavaScript 30 times a second.
- `active={false}`, leaving the page, or the app going to the background turns the camera off.

**Then:** photos to a file (`takePictureAsync`), `recordAsync`, flash, zoom and `focusAsync`.
Pinching to zoom happens natively, with a prop to allow it. Picking one of several lenses comes when
somebody asks.

## 7. The order to build it

One agent can do each step. "Phone" means that the step is not finished until somebody tries it on a
real one.

| #   | Step                                         | Needs | Proof                                                                                                                                                                              | Phone                            |
| --- | -------------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| 1   | Elements from modules                        |       | `examples/native` shows a coloured box from a module: a prop, an event and a method that fails with its code. Release build, both systems                                          | No                               |
| 2   | Camera with the scanner, and the web         | 1     | Android: the emulator's virtual scene shows a QR code and the page prints it. Both: a test feeds picture files to the reader. iOS: the page shows the right error in the simulator | **iOS**, and speed on Android    |
| 3   | Audio player, audio mode, the web            |       | A test server's file plays, seeks and ends. Properties update a component. The player ends with its page. Measure a bridge call                                                    | No                               |
| 4   | Lock screen, background, playlist            | 3     | Android: the media notification pauses and skips, and the sound outlives the page. `dumpsys media_session` shows it                                                                | **Yes**                          |
| 5   | `<VideoView>` with MP4, HLS, stream captions | 1, 3  | A screenshot at second 5 shows the test film's frame 5. Both surfaces: rounded corners, a fade, the drawer, and two videos side by side with `cover`                               | No                               |
| 6   | Full screen and picture in picture           | 5     | In, out, turn, go back: the film goes on without a jump                                                                                                                            | **iOS**                          |
| 7   | Recording with levels                        | 3     | The file plays, and its length is right. Levels come at most 20 times a second                                                                                                     | Quality                          |
| 8   | Photo, video, zoom, focus, flash             | 2     | The files open, stand upright and have the right size                                                                                                                              | **Yes**                          |
| 9   | Cache, preloading, `createVideoPool`         | 5     | Plays again without network. 50 videos in a list: never more than 3 players                                                                                                        | **Cheap Android**                |
| 10  | Separate caption files                       | 5     | The right line shows at the right time on all three                                                                                                                                | No                               |
| 11  | Frame processors for apps                    | 2     | An example app's own class reports the picture's brightness                                                                                                                        | Speed                            |
| 12  | Web Audio: the engine built and shipped      |       | Its whole test suite passes on an emulator. The app builds without C++ tools                                                                                                       | No                               |
| 13  | Web Audio: the API and own processors        | 12    | Five sound effects written by an AI agent for a browser play unchanged. Record the output: 16 clicks are exactly 0.5 s apart while JavaScript is blocked for 300 ms, planned ahead | **Delay**                        |
| 14  | DRM                                          | 5     | Android: a public Widevine test film plays, and fails with a clear error without its licence. iOS: it compiles and asks the licence server                                         | **iOS, with a FairPlay account** |

Steps 2 and 3 can go at the same time after step 1. Steps 12 and 13 need nothing from the others, so
they can start whenever somebody is free.

**Only a real phone shows:** scanning on an iPhone, as the simulator has no camera **[assumed]**;
how fast and how well the camera works; sound with the screen locked for an hour on Samsung and
Xiaomi phones; calls, Bluetooth and headphones; the delay of sound; how many videos play at once;
HDR.

## What building it changed

Steps 3 to 14 are built, Android and the web checked on an emulator and in Chrome, iOS in
the Simulator (iOS 26.5, Debug and Release). Not tried on iOS: a real iPhone, the camera itself,
recording, FairPlay, and the lock screen's buttons, which the Simulator does not show. Where the plan above and the code differ, the code is right:

- **Sound.** A player's id comes from Kotlin and Swift, not from JavaScript. A bridge call took 0.34
  to 0.53 ms on the emulator **[measured]**, so `currentTime` is kept for 2 ms instead of asking
  each time. The microphone is an opt-in, `media.recording` in `sveltynx.config.js`: without it the
  app has no `RECORD_AUDIO` and no `NSMicrophoneUsageDescription`, as the stores ask about both. The
  lock screen's service starts each time a player starts, as Media3 stops it while nothing plays; it
  exists only in apps with `backgroundPlayback`.
- **Web Audio.** Upstream's C++ glue runs unchanged on a JSI runtime of our own that has no
  JavaScript (`modules/audio-api/cpp/ENGINE.md`); the page sends it batches of operations. The engine
  is 2.2 MB on arm64 (0.9 MB compressed), with Oboe 1.11.2 and the C++ library linked in statically.
  It has its own example app, `examples/web-audio`. Processors have no parameters or port yet.
- **Video.** `VideoPlayer` is a shared object, and `<VideoView>` takes its key: a number that the
  module looks up, so no change to Lynx or to the core was needed. Full screen and picture in picture
  move the picture to a second `PlayerView` over the activity, without stopping it. The pool of a
  list takes the player of the row claimed longest ago. On the web the controls are Video.js 10's, around the
  player's own `<video>`, and its engine, which is hls.js, plays every HLS stream, as Chrome's own HLS
  shows no subtitles. The element lends the engine's qualities and sound tracks to the controls.
  The controls offer speed, subtitles and sound track on Android and the web, and the quality only on the
  web: Media3's menu has none. Expo only lists the qualities and limits them (`maxResolution`), so
  `preferredVideoTrack`, which chooses one, is ours. At the end of a film Media3 has no picture left for
  another view, so the player goes back a millisecond to draw the last one.
  Subtitles in files of their own are drawn by the app on
  iOS. DRM is Widevine, PlayReady and ClearKey on Android, checked with Google's test film; FairPlay
  on iOS uses `AVContentKeySession` and has never run.
- **Camera.** Photos are drawn again upright, as an orientation flag is not read everywhere. A frame
  processor is named in the manifest (`dev.sveltynx.camera.processor.<name>`) or in the Info.plist
  (`SveltynxFrameProcessors`). On iOS the camera calls the class's
  `processFrame:` by its Objective-C name instead of through a protocol, so the module needs no import.
- **iOS.** A module's Swift can import that of the packages it depends on, which processors for Web
  Audio need. AVPlayer keeps what it has loaded when the quality changes, so the player loads the film
  again at the same time. A playlist gives AVQueuePlayer the next sound early, so there is no gap.
  AVFoundation takes a file for a live stream, without a duration, when the server ignores `Range`.

## The biggest risks

1. **iOS is tried only in the Simulator.** Classes found by name survive a Release build there. A real
   iPhone, its camera and FairPlay are still to come.
2. **Web Audio is a fork of C++ code.** It needs an owner, builds for two systems, and its crashes
   in decoding explained. The rest does not depend on it.
3. **Phones differ.** Background sound and the number of decoders depend on the maker. Emulators do
   not show it.
4. **`createSubscriber` on the phone is not tried.** If it fails, a `$state` object that the events
   fill gives the same API, at the cost of listening all the time.
5. **Google and Apple look closely** at background modes. Off by default, and a page in the docs.

## Links

Source, at the versions that were read:

- Lynx 4.3.0:
  [video on Android](https://github.com/lynx-family/lynx/tree/4.3.0/platform/android/lynx_xelement/lynx_xelement_video),
  [video on iOS](https://github.com/lynx-family/lynx/tree/4.3.0/platform/darwin/ios/lynx_xelement/video),
  [`LynxView.h`](https://github.com/lynx-family/lynx/blob/4.3.0/platform/darwin/ios/lynx/public/LynxView.h)
- Expo: [audio](https://github.com/expo/expo/tree/4ef7818/packages/expo-audio),
  [video](https://github.com/expo/expo/tree/4ef7818/packages/expo-video), with
  [`PictureInPictureManager.kt`](https://github.com/expo/expo/blob/4ef7818/packages/expo-video/android/src/main/java/expo/modules/video/managers/PictureInPictureManager.kt),
  [camera](https://github.com/expo/expo/tree/4ef7818/packages/expo-camera)
- [react-native-audio-api 1.1.0](https://github.com/software-mansion/react-native-audio-api/tree/2bc8ace),
  [VisionCamera 5.2.5](https://github.com/margelo/react-native-vision-camera/tree/d54fc48),
  [react-native-video 7](https://github.com/TheWidlarzGroup/react-native-video/tree/7d5789e),
  [react-native-track-player](https://github.com/doublesymmetry/react-native-track-player/tree/d4294f2)
- [zxing-cpp](https://github.com/zxing-cpp/zxing-cpp), [ZXing](https://github.com/zxing/zxing),
  [Oboe](https://github.com/google/oboe)

Android and Google Play:

- [Kinds of foreground service](https://developer.android.com/develop/background-work/services/fgs/service-types)
  and [declaring them](https://support.google.com/googleplay/android-developer/answer/13392821)
- [Background playback with Media3](https://developer.android.com/media/media3/session/background-playback),
  [audio focus](https://developer.android.com/media/optimize/audio-focus),
  [picture in picture](https://developer.android.com/develop/ui/views/picture-in-picture),
  [16 KB pages](https://developer.android.com/guide/practices/page-sizes)
- ML Kit: [barcodes](https://developers.google.com/ml-kit/vision/barcode-scanning/android),
  [terms](https://developers.google.com/ml-kit/terms)

Apple and the web:

- [Review guidelines](https://developer.apple.com/app-store/review/guidelines/),
  [playing in the background](https://developer.apple.com/documentation/avfoundation/configuring-your-app-for-media-playback),
  [`AVPictureInPictureController`](https://developer.apple.com/documentation/avkit/avpictureinpicturecontroller),
  [types of code](https://developer.apple.com/documentation/avfoundation/avmetadataobject/objecttype)
- [HLS in browsers](https://caniuse.com/http-live-streaming),
  [`BarcodeDetector`](https://caniuse.com/mdn-api_barcodedetector),
  [`getUserMedia`](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
