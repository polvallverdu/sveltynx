# @sveltynx/video

## 0.5.0

### Patch Changes

- Updated dependencies [8a802df]
- Updated dependencies [400886e]
- Updated dependencies [698a843]
- Updated dependencies [24f502e]
- Updated dependencies [400886e]
- Updated dependencies [8a802df]
- Updated dependencies [400886e]
  - sveltynx@0.5.0

## 0.4.1

### Patch Changes

- sveltynx@0.4.1

## 0.4.0

### Minor Changes

- 39d9e56: An app works with a TV's remote on Android TV and Google TV, without focus code of its own. See the new [TV guide](https://sveltynx.polv.dev/guides/tv/).
  
  - The arrows move the focus to the nearest button, link, field, row of a `List`, or on a TV a `<View ontap>`. A `List` shows its next rows first. Select presses, and back closes what is open, then goes back.
  - A new screen gives the focus to its first thing, going back gives it to what had it, and dialogs, sheets, menus and the drawer keep it inside. `autofocus` wins.
  - On a TV what has the focus gets a ring, and the Compose controls grow a little. A `focus:` class or `focus-ring="false"` turns the ring off.
  - On a TV, `Tabs` is a menu at the side that opens while the remote is in it, and the page keeps clear of the edges that a TV may cut off.
  - `@sveltynx/video` hears the remote's play, pause, forward and back keys. A map takes no focus.
  - A keyboard's arrows and Tab use the same code on phones, tablets and Chromebooks. Tab no longer stops on the app's root view.
- 9ce0a81: New module `@sveltynx/xr`: `<ImmersiveVideo>` and `<ImmersiveImage>` show a picture or a film around the user, flat, 180° or 360°, mono or stereo. On Android XR it is the immersive space of Jetpack XR, on Meta Quest the headset's, in a browser with WebXR a WebXR session, and elsewhere a view to look around in by dragging. `<Panel>` puts a part of the page in space on Android XR, and leaves it on the page elsewhere.
  
  `@sveltynx/video`: a player that `<ImmersiveVideo>` shows keeps playing while the app is in the background.

### Patch Changes

- 4d7151a: On iOS, films, subtitles and sounds that are imported into the app play in a release build. They only played while developing. The picture of the lock screen can be an imported one too.
- Updated dependencies [f2e0e46]
- Updated dependencies [39d9e56]
  - sveltynx@0.4.0

## 0.3.0

### Patch Changes

- sveltynx@0.3.0

## 0.2.1

### Patch Changes

- sveltynx@0.2.1

## 0.2.0

### Patch Changes

- Updated dependencies [be1d773]
  - sveltynx@0.2.0

## 0.1.3

### Patch Changes

- sveltynx@0.1.3

## 0.1.2

### Patch Changes

- Updated dependencies [cad0e72]
- Updated dependencies [cad0e72]
- Updated dependencies [044d954]
  - sveltynx@0.1.2

## 0.1.1

### Patch Changes

- sveltynx@0.1.1

## 0.1.0

### Minor Changes

- 925b82b: `@sveltynx/video`: players and `<VideoView>` with the API of expo-video, on Media3, AVFoundation and the browser. MP4, HLS and DASH, subtitles in the stream or in files of their own, DRM (Widevine, PlayReady, ClearKey and FairPlay), `contentFit`, and on Android a choice of `textureView` or `surfaceView`. On the website the controls and the HLS are those of Video.js. The quality of a stream is in `availableVideoTracks` and `videoTrack`, and `preferredVideoTrack` and `maxResolution` choose it

### Patch Changes

- 8702667: The packages ship their source maps, with the TypeScript inside, so `bun run dev` no longer prints a "Failed to load source map" error for each Sveltynx file, and stack traces point at the source.
- Updated dependencies [5a45a8a]
- Updated dependencies [1ac5d5d]
- Updated dependencies [f522d38]
- Updated dependencies [589160f]
- Updated dependencies [f701d05]
- Updated dependencies [d4fb3f6]
- Updated dependencies [1ae0825]
- Updated dependencies [4da8eda]
- Updated dependencies [2be50b3]
- Updated dependencies [b26ce14]
- Updated dependencies [609027d]
- Updated dependencies [e7654ee]
- Updated dependencies [5f6b541]
- Updated dependencies [6349db6]
- Updated dependencies [6bd4703]
- Updated dependencies [32f265f]
- Updated dependencies [2c9a086]
- Updated dependencies [5bf2fcd]
- Updated dependencies [5a45a8a]
- Updated dependencies [c673da9]
- Updated dependencies [f939e8a]
- Updated dependencies [f42f6a5]
- Updated dependencies [8702667]
- Updated dependencies [e1ed9a3]
- Updated dependencies [589160f]
- Updated dependencies [8a71bbd]
- Updated dependencies [b7514cd]
- Updated dependencies [f2a4cba]
- Updated dependencies [7d37940]
  - sveltynx@0.1.0
