# @sveltynx/camera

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

- f2e0e46: One project builds for phones, Android TV, Android XR and Meta Quest.
  
  - `android: { tv: true }` in `sveltynx.config.js` puts the app in the launcher of Android TV and Google TV, with a banner made of the icon and the name, or `tv: { banner: "banner.png" }`.
  - `android: { headset: { width, height } }` is the window's first size on Android XR and Meta Quest, in dp.
  - `device.isTV` and `device.isHeadset` from `sveltynx/device`, the classes `tv` and `headset` on the page, and Tailwind's variants `tv:` and `headset:` from `sveltynx/tailwind`.
  - `sveltynx android --quest`, with `--build`, `--release` or `--store`, makes the build for Meta Quest: Meta's manifest, and no Google Play services or Firebase. Maps use MapLibre and the camera reads codes with ZXing there. Push tokens, Google sign-in, RevenueCat, the install referrer and the Play Store's review fail with a clear error or `false`, and Meta's refused permissions are left out.
  
  An Android project made before needs two lines in `android/app/build.gradle.kts` for `--quest`, which the command prints.

### Patch Changes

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

- 115a622: `takePictureAsync({ maxSize: 1600 })` makes a photo smaller, for one that goes to a server
- Updated dependencies [cad0e72]
- Updated dependencies [cad0e72]
- Updated dependencies [044d954]
  - sveltynx@0.1.2

## 0.1.1

### Patch Changes

- sveltynx@0.1.1

## 0.1.0

### Minor Changes

- dfd684e: `@sveltynx/camera` takes photos and records videos: `takePictureAsync`, `recordAsync`, `stopRecording` and `focusAsync`, with the props `zoom`, `flash`, `mode`, `videoQuality` and `mute`, and the microphone's permission functions. An app's own Kotlin or Swift class can look at each picture, with `frameProcessor` and `onframeresult`
- 401c4a8: Add `@sveltynx/camera`: the camera in a page, which reads QR codes and barcodes, with the names of `expo-camera`. `media.scanner` in `sveltynx.config.js` chooses what reads the codes on each phone
- 5ec474b: The debug build is a development app, as Expo's development builds. `sveltynx dev` listens on the Wi-Fi and prints a QR code; scanning it, or a `sveltynx-dev://` link, opens the project. The app has a launcher, a developer menu (shake, three fingers, the menu key), a performance bar, an error screen with the lines of source, and says when the project needs native code that the app was built without. `android.inspector` adds Lynx DevTool. `@sveltynx/dev-client` has the functions of `expo-dev-client`. Release builds have none of it.

### Patch Changes

- cdfa3cf: A marker's `icon` can be a picture that the app imports, also in a released app. `bytesOf` in Kotlin reads every address a page can name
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
