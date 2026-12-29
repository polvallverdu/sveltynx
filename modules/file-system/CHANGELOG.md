# @sveltynx/file-system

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

- 92d8753: `sveltynx ios --store` makes a signed file for the App Store, with a key of App Store Connect, and checks what Apple would refuse. `--unsigned` does all but the signature, without an Apple account. Apps have a privacy manifest, and their icon is no longer transparent on iOS
- 2c9a086: Native modules, with the functions of Expo's: clipboard, crypto, files, haptics, image picker, local authentication, location, network, notifications, secure storage, sharing and SQLite. `sveltynx/module` is for writing your own in Kotlin and Swift. A package made for `expo-sqlite` gets `@sveltynx/sqlite`, so Drizzle, TanStack DB and Zero work. `WebSocket` and `crypto` are there as globals, and `fetch` sends and gets bytes.
- f42f6a5: Native modules can give JavaScript objects: a class declared with `sharedClass` in Kotlin and Swift becomes `nativeModule(name).class(...)` in JavaScript, with methods, properties, events of each object and `release()`. `@sveltynx/file-system` uses it for `FileHandle` and for each download and upload, whose `release()` now stops them, and adds `watch()` to `File` and `Directory`
- 35a9129: Updates without the store. With `updates: true` in the config, installed apps take new pages from the website. `@sveltynx/updates` has the functions of expo-updates. Fonts from a file load on Android and iOS. Released iOS apps show pictures over 20 KB, which they did not before, and `@sveltynx/file-system` can read what came with them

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
