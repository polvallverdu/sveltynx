# @sveltynx/widgets

## 0.5.0

### Minor Changes

- 8a802df: `dismissAt` in the `android` part of a Live Activity takes the notification away at a date, also with the app closed. An update with another date moves it.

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

- Updated dependencies [cad0e72]
- Updated dependencies [cad0e72]
- Updated dependencies [044d954]
  - sveltynx@0.1.2

## 0.1.1

### Patch Changes

- sveltynx@0.1.1

## 0.1.0

### Minor Changes

- 686894c: `android: { replaces: "location" }` in a Live Activity puts it in the place of the notification that Android asks for while an app follows the phone, so there are not two
- 7887a76: Add `@sveltynx/widgets`: home screen widgets on Android and iOS, and Live Activities, with the names of `expo-widgets`. A layout of a few elements is written once in TypeScript, and drawn with Jetpack Glance and SwiftUI. On Android a Live Activity is an ongoing notification, which Android 16 shows as a Live Update. `widgets` in `sveltynx.config.js` lists the widgets, and `sveltynx ios` adds the widget extension and its App Group. `sveltynx ios --store` now builds apps with extensions, each signed with its own entitlements. `@sveltynx/notifications` hands Firebase messages for a Live Activity to `@sveltynx/widgets`.

### Patch Changes

- b8a51e6: On Android, a Live Activity with `replaces: 'location'` takes the place of the location notification from the start. Both were there until its first update
- 8702667: The packages ship their source maps, with the TypeScript inside, so `bun run dev` no longer prints a "Failed to load source map" error for each Sveltynx file, and stack traces point at the source.
- cd9315d: A spacer in an iOS widget no longer cuts off the text beside it, and a timer follows `lines` and `align`.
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
