# Immersive pictures and films on Meta Quest

A design, written on 27 December 2026, with the code it describes in `modules/xr/android/src/quest`.

**None of it has run on a Quest.** There is no Quest emulator for Linux and there was no headset.
The code compiles and packages, follows Meta's documented API and samples, and its logic that needs
no headset has unit tests. [The checklist](quest-test-checklist.md) is for the first person with a
headset.

How sure each statement is:

- **[source]**: read in Meta's docs, samples, Maven POMs or the SDK's own files. The links are at the end.
- **[measured]**: built for this document, on Linux.
- **[assumed]**: worked out, and not checked. A run on a headset has to.

## The decisions

1. Meta Spatial SDK 0.15.0, from Maven Central, not plain OpenXR.
2. Only in the Quest build (`-Psveltynx.quest=true`) of an app that has `@sveltynx/xr`.
3. The immersive space is an activity of its own, as in Meta's hybrid sample. The app's activity, and
   its page, stay as they were behind it.
4. The film keeps its player: the ExoPlayer of `@sveltynx/video` is lent to the immersive panel's
   surface, and given back to the page's view at the end.
5. One media panel for flat, 180 and 360, mono and stereo: Meta's `VideoSurfacePanelRegistration`.
   A picture is drawn on the same kind of surface.
6. Back, the controller's B, Y and menu buttons, the left hand's menu pinch, and the module's close
   button all leave.

## Meta Spatial SDK

|                    |                                                                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Version            | 0.15.0, 3 November 2026, the latest on Maven Central **[source]**                                                                                       |
| Artifacts          | `com.meta.spatial:meta-spatial-sdk`, `-toolkit`, `-vr`; `-vr` brings `-isdk` **[source]**                                                               |
| Their dependencies | OkHttp 4.9.1, kotlinx-serialization-json 1.6.3, kotlinx-coroutines 1.10.1. Gradle resolves the first to the 5.5.1 that Sveltynx has **[measured]**      |
| minSdk             | 21 in the AARs' manifests **[source]**. Meta's samples use 34, Horizon OS is Android 14 **[source]**                                                    |
| ABIs               | arm64-v8a only **[source]**                                                                                                                             |
| Kotlin, AGP        | The samples use Kotlin's Android plugin and JDK 17. It compiles with Sveltynx's AGP 9.5.3 and its Kotlin 2.4 **[measured]**                             |
| Gradle plugin      | `com.meta.spatial.plugin` is for scenes made in Meta Spatial Editor. Not needed: "Spatial SDK itself does not require Meta Spatial Editor" **[source]** |
| Licence            | Meta Platform Technologies SDK License Agreement **[source]**                                                                                           |

### May an MIT package depend on it?

Yes, as a Maven dependency it only names. **[source]**, not legal advice:

- The package has none of Meta's code. Gradle downloads the SDK from Maven Central into the app's
  build, and the app's developer is the one who uses it and accepts Meta's licence, which grants its
  use "solely to develop, test, and/or distribute your Application" (1.1).
- 1.2.8 forbids redistributing the SDK in a way that puts it under an open source licence. Naming a
  dependency redistributes nothing; the npm package has no AAR and no `.so`.
- 1.1 limits use to apps for Meta's products. The SDK is only in the Quest build.
- No sample code was copied. The samples repository is MIT anyway **[source]**; the code here was
  written from the API that `javap` shows in the AARs and from what the docs and samples do.
- The docs say this, so that a developer knows a Quest build accepts Meta's terms.

### Size

| Gallery, release, R8               | APK      | Of which native code                                   |
| ---------------------------------- | -------- | ------------------------------------------------------ |
| Normal build, with Jetpack XR      | 81.2 MB  | arm64 19.8, armeabi-v7a 13.0, x86 21.1, x86_64 20.0 MB |
| Quest build, with Meta Spatial SDK | 104.5 MB | arm64 66.7, armeabi-v7a 7.1, x86 11.8, x86_64 11.7 MB  |

**[measured]** Meta's six arm64 libraries are 54.6 MB, stored uncompressed as AGP does for minSdk 23
and later; `libMetaSpatialSDK.so` alone is 46.0 MB. Compressed they would be 21.5 MB. Its Kotlin adds
little after R8 (dex 4.1 to 4.2 MB).

Two things would make the Quest APK much smaller, both in the app's Gradle project (agent B's part):
`abiFilters += "arm64-v8a"` in the Quest build, since a Quest only runs arm64 and Meta's store wants
64-bit, which removes 30.6 MB; and `packaging.jniLibs.useLegacyPackaging = true` there, which
compresses the libraries in the APK at the cost of their unpacking at install.

## Spatial SDK or plain OpenXR

|                                              | Meta Spatial SDK                  | Plain OpenXR                                                                                                                                                                                                                          |
| -------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Size                                         | 54.6 MB of native code            | The Khronos loader, 0.6 MB, and our own C++                                                                                                                                                                                           |
| Licence                                      | Meta's SDK licence, by Maven      | Apache 2.0 loader                                                                                                                                                                                                                     |
| Code to write                                | Kotlin, about 450 lines           | NDK and CMake in the module, a session's life, swapchains, `XR_KHR_android_surface_swapchain` for ExoPlayer, `XR_KHR_composition_layer_equirect2` for spheres, our own laser pointer and hit tests to use an Android view as controls |
| Panels with Android views                    | Built in: `ViewPanelRegistration` | Draw the view into a swapchain, send it `MotionEvent`s ourselves                                                                                                                                                                      |
| Hands, controllers, recentering, passthrough | Built in                          | Each by hand                                                                                                                                                                                                                          |
| Unchecked code without a headset             | Little, in documented patterns    | Much, in low-level code that fails silently                                                                                                                                                                                           |

**The choice is the Spatial SDK**: it is Meta's documented way for a Kotlin Android app, its media
panels do exactly the six cases, and the code that cannot be tried here stays small. Its size is the
cost. OpenXR with an equirect layer and an Android surface swapchain could later replace it to save
50 MB, once a headset can check it.

## How it works

### A hybrid app

Horizon OS runs an activity with the category `com.oculus.intent.category.VR` as immersive, and any
other as a panel **[source]**. Sveltynx's activity stays a panel. The Quest build adds `QuestActivity`,
an `AppSystemActivity` with that category, in the manifest of `src/quest`.

- **To open**, `QuestBackend.open` starts it with `FLAG_ACTIVITY_NEW_TASK`, as `PancakeActivity`
  does in Meta's `HybridSample` **[source]**. Horizon OS hides the app's panel.
- **To leave**, it asks Home to open with a `PendingIntent` for the app's launch activity in
  `extra_launch_in_home_pending_intent`, and finishes, as `HybridSampleActivity.launchPanelModeInHome`
  does **[source]**. Sveltynx's activity is `singleTask`, so the intent reaches the one that is there,
  with its page, and makes no new one **[assumed]**.
- `QuestVisit` holds what is shown, shared by the two activities of the one process. Opened from
  anywhere else, with nothing to show, `QuestActivity` goes straight back.

### The film keeps its player

The module of agent C lends the `VideoPlayer` of `@sveltynx/video` to the surface the backend gives
it (`VideoPlayer.lend` and `takeBack`). The page's activity is stopped while the immersive one is in
front, and `VideoModule.onBackground` would pause every player; a lent player is skipped
(`VideoPlayer.isLent`). So the film plays on, at the same place, with the same tracks, and comes back
to the page's `<VideoView>` at the end. This is in C's part.

### The panels

`VideoSurfacePanelRegistration` gives a `Surface` to whoever fills it **[source]**:

| `projection` | Meta's shape                                               | Where                    |
| ------------ | ---------------------------------------------------------- | ------------------------ |
| `flat`       | `QuadShapeOptions`, 3 m wide, as high as one eye's picture | 3.5 m in front, 1.5 m up |
| `180`        | `Equirect180ShapeOptions(radius = 50)`                     | Around the user          |
| `360`        | `Equirect360ShapeOptions(radius = 300)`                    | Around the user          |

| `stereo`       | `StereoMode` |
| -------------- | ------------ |
| `mono`         | `None`       |
| `side-by-side` | `LeftRight`  |
| `top-bottom`   | `UpDown`     |

The radii are those of Meta's media samples **[source]**. A sphere has `zIndex = -1`, so that the
controls inside it are drawn over it, as in `MediaPlayerSample` **[source]**. The reference space is
`LOCAL_FLOOR`, so the Meta button recenters.

Meta fixes a panel's shape and stereo when it is made. When `update` brings another one (a flat film
whose size arrives, or another projection), the activity takes the surface from the module, destroys
the panel and registers a new one. A film's size alone leaves a sphere as it is (`QuestPlacement.fits`).

A picture is drawn by the module with a `Canvas` at the size the panel's `PixelDisplayOptions` asks.
Meta's sample says that display options are "ignored for surface panels" **[source]**, which is true
for a decoder that sets its own size; whether the `Canvas` then gets the asked size is
**[assumed]**, and in the checklist.

### The controls and leaving

The module's controls view (close button, Media3's controls, subtitles) goes in a
`ViewPanelRegistration`, 0.56 m wide, 1.1 m in front and 0.95 m up, tilted 25° to the user. It keeps
the page's context; that it draws and takes the laser's input there is **[assumed]**.

The page's back callback cannot fire while another activity is in front, so `QuestActivity` handles
back itself: `OnBackInvokedCallback` on Android 13 and later (Sveltynx targets 36, where
`onBackPressed` no longer comes), `onBackPressed` before, and the `KEYCODE_BACK` and
`KEYCODE_BUTTON_B` keys. A system reads every `Controller` component each frame and leaves when B, Y
or the menu button is released; with hands, the left hand's menu pinch is the menu button
**[assumed]**. All of them call `SceneHost.closed()`, so JavaScript's `open` becomes false. The
system's own Quit ends the activity, which does the same in `onDestroy`.

## The manifest

What `src/quest/AndroidManifest.xml` adds, beside the activity **[source: Meta's samples]**:

- `android.hardware.vr.headtracking` with `required="false"`: the app starts as a panel, and Meta
  asks `false` or nothing for panel apps. Meta's hybrid sample has `true`, which a store listing of
  an immersive app needs; agent B's Quest manifest decides for the app.
- `oculus.software.handtracking` (not required), `com.oculus.permission.HAND_TRACKING`,
  `com.oculus.handtracking.version` V2.0, `com.oculus.vr.focusaware`.
- `libossdk.oculus.so` as a native library that is not required.

Left to the app's Quest manifest (agent B): `com.oculus.supportedDevices`, `installLocation`, the
launcher's `excludeFromRecents`, and Horizon OS's SDK versions.

## For the Meta Horizon Store

Not needed to install from a computer, and not done here **[source: Meta's manifest rules]**: Meta
accepts minSdk 29 to 34 (Sveltynx has 24), and an app that is not only 2D must target API 34
(Sveltynx targets 36). Both are for the CLI's `--quest --store` build.

## What was tried

- **[measured]** The gallery (which has `@sveltynx/xr` and `@sveltynx/video`) builds in both kinds,
  debug and release with R8. The notes app, without the module, built with `-Psveltynx.quest=true`.
- **[measured]** Dependencies: the normal build has no `com.meta.spatial` and the Quest build no
  `androidx.xr`; neither has Google Play services. The notes app's Quest build has no Meta artifact,
  no Meta library in its APK and no Meta class in its dex.
- **[measured]** The merged manifest of the Quest build has `QuestActivity` with the VR category and
  the entries above; the normal one has none of them.
- **[measured]** 15 unit tests of the layout and of a visit's life pass on the JVM:
  `./gradlew -Psveltynx.quest=true :sveltynx_xr:testDebugUnitTest` in an app's `android` folder.
- **Never run**: anything on a Quest. Every **[assumed]** above, and the checklist, are open.

## Sources

- Meta Spatial SDK on Maven Central: https://repo1.maven.org/maven2/com/meta/spatial/
- The licence: https://developer.oculus.com/licenses/oculussdk/ (also `LICENSE` in each AAR)
- Media playback: https://developers.meta.com/horizon/documentation/android-apps/spatial-sdk/spatial-sdk-media-playback/
- Media player sample: https://developers.meta.com/horizon/documentation/spatial-sdk/spatial-sdk-sample-mediaplayer/
- Samples, MIT: https://github.com/meta-quest/Meta-Spatial-SDK-Samples (`HybridSample`, `MediaPlayerSample`)
- Manifest rules: https://developers.meta.com/horizon/resources/publish-mobile-manifest/
- Native manifest: https://developers.meta.com/horizon/documentation/native/android/mobile-native-manifest/
