# @sveltynx/maps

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

- 55a4ba3: Add `@sveltynx/maps`, a map in a page with the names of `expo-maps`, on Apple Maps, Google Maps or MapLibre as `maps` in `sveltynx.config.js` chooses for each platform, and `@sveltynx/web-view`, a web page in a page with the names of `react-native-webview`, which only the loaded page can talk to
- e4938a3: A camera can `fit` a list of coordinates, such as a route: `cameraPosition={{ fit: route }}`. On the website a `mapStyle` written as JSON works, as it did on the phone. Lines and shapes always show there, and the names of the map's makers fold away after five seconds. On Android a camera sent before the map is ready is no longer lost, a marker that moves does not blink, and the button that names the map's makers is in the corner
- 090b092: A line that grows sends the phone only its new end, and the map reads a list again only when that list changed. A step of a route of 6,400 places takes the phone 4 ms and not 49

### Patch Changes

- b88fb04: On Android, skip reapplying unchanged MapLibre gesture settings, zoom limits, and camera padding when a marker or route changes.
- 72c0fe4: On Android, MapLibre no longer shows a pin while a marker's own icon loads
- cdfa3cf: A marker's `icon` can be a picture that the app imports, also in a released app. `bytesOf` in Kotlin reads every address a page can name
- d5a5ed1: On iOS, a marker with MapLibre no longer fades in again each time it moves. A marker whose own `icon` is still loading is not drawn until then, where it was the default pin for a moment, also with Apple's map. One whose `icon` cannot be loaded gets the pin.
- d7af349: On Android, a map with MapLibre does not flash beige before its style is there. What is behind it shows
- a71434b: A map works out only the props that changed. A marker that moved made it fit the camera to the whole route again.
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
