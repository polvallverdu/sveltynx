# @sveltynx/notifications

## 0.5.0

### Patch Changes

- 8a802df: A push, or a notification whose time came, no longer ends the app on Android while the engine of a background task runs. A task can show a notification at once there, and an open page still hears of notifications and taps after a task has run, on iOS too. A task that asked `@sveltynx/keep-awake` to keep the screen on no longer ends the app. The log no longer says that the tasks of `src/tasks.ts` were defined after the app started.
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

- Updated dependencies [cad0e72]
- Updated dependencies [cad0e72]
- Updated dependencies [044d954]
  - sveltynx@0.1.2

## 0.1.1

### Patch Changes

- sveltynx@0.1.1

## 0.1.0

### Minor Changes

- 8bcd254: Notifications from a server on Android, with Firebase. Name your `google-services.json` in `android.googleServicesFile`
- 1ac5d5d: Background tasks, as in Expo. Define them in `src/tasks.ts`; the phone runs them without a screen, in an engine of their own. `@sveltynx/task-manager` and `@sveltynx/background-task` are new. `@sveltynx/location` follows the place and geofences while the app is closed, and `@sveltynx/notifications` runs a task when a push arrives
- 2c9a086: Native modules, with the functions of Expo's: clipboard, crypto, files, haptics, image picker, local authentication, location, network, notifications, secure storage, sharing and SQLite. `sveltynx/module` is for writing your own in Kotlin and Swift. A package made for `expo-sqlite` gets `@sveltynx/sqlite`, so Drizzle, TanStack DB and Zero work. `WebSocket` and `crypto` are there as globals, and `fetch` sends and gets bytes.
- e1ed9a3: Twelve more native modules for Android and the website, with the functions of Expo's: application, battery, brightness, calendar, contacts, device, keep awake, mail composer, screen orientation, sensors, speech and store review. `@sveltynx/device` is Expo's `expo-device`, and not `sveltynx/device` of the core.
  
  `sveltynx.config.js` takes `android.playStoreUrl` and `ios.appStoreUrl`, the app's page in the store, which `@sveltynx/store-review` opens.
  
  Instead of Expo's React hooks, classes that a component reads and that listen only while it does: `Battery` (`level`, `state`, `lowPowerMode`), and a permission class in each module that has permissions, such as `CalendarPermission`, `CameraPermission` or `NotificationsPermission`. `Network`, `LastNotificationResponse` and `Updates` do the same for Expo's `useNetworkState`, `useLastNotificationResponse` and `useUpdates`. `useKeepAwake` keeps the screen on while a component is there. `sveltynx/module` has `Permission`, which those classes extend.
  
  The twelve modules also support iOS. Calendar adds reminders and sources, and Contacts adds groups, containers and the iOS contact access picker. Location supports Always authorization and motion activity permission on iOS.
  
  `@sveltynx/sharing` gets what other apps share with this one, on Android and iOS: Expo's `getSharedPayloads`, `getResolvedSharedPayloadsAsync` and `clearSharedPayloads`, and the class `IncomingShare`. `sharing.android` in `sveltynx.config.js` names the kinds of files the app takes. `sharing.ios` generates a Share Extension and configures its activation rule and app group.
  
  `@sveltynx/location` has Expo's background and motion activity permission functions, `watchMotionActivityAsync` and `getMotionActivityAsync` (on Android with `location.motionActivityPlayServicesEnabled` in `sveltynx.config.js`), and `BackgroundLocationPermission` and `MotionActivityPermission`. On Android, `Pedometer.getStepCountAsync` of `@sveltynx/sensors` gives the steps that Google Play services recorded, with `subscribeRecordingAsync`, `unsubscribeRecordingAsync` and `isRecordingAvailableAsync`, when `sensors.pedometerPlayServicesEnabled` is in `sveltynx.config.js`.

### Patch Changes

- 8702667: The packages ship their source maps, with the TypeScript inside, so `bun run dev` no longer prints a "Failed to load source map" error for each Sveltynx file, and stack traces point at the source.
- 7887a76: Add `@sveltynx/widgets`: home screen widgets on Android and iOS, and Live Activities, with the names of `expo-widgets`. A layout of a few elements is written once in TypeScript, and drawn with Jetpack Glance and SwiftUI. On Android a Live Activity is an ongoing notification, which Android 16 shows as a Live Update. `widgets` in `sveltynx.config.js` lists the widgets, and `sveltynx ios` adds the widget extension and its App Group. `sveltynx ios --store` now builds apps with extensions, each signed with its own entitlements. `@sveltynx/notifications` hands Firebase messages for a Live Activity to `@sveltynx/widgets`.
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
