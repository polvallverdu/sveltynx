# @sveltynx/cli

## 0.5.0

### Minor Changes

- 793375a: `@sveltynx/sqlite` can encrypt databases on the phone, with files like those of SQLCipher 4. Set `sqlite: { useSQLCipher: true }` in `sveltynx.config.js`, build the app again, and give `openDatabaseAsync` an `encryptionKey`. `encryptDatabaseAsync` encrypts a database that is there already, and changes a key. An app without it throws for a key, also for `PRAGMA key`, which did nothing before.
- 24f502e: `sveltynx update --out <folder>` makes an update for installed apps without building the app's own website, for an app whose `server` is another project. It builds the phone's bundle, puts what goes under `/_app/sveltynx/` into the folder, and prints the runtime versions.

### Patch Changes

- 698a843: On iOS, the question before a sign-in with `openAuthSessionAsync` says the app's `name` from `sveltynx.config.js`. It said "App" before. `CFBundleName` in `ios.infoPlist` gives another one. The next `sveltynx ios` changes the Xcode project of an app that exists, unless its `PRODUCT_NAME` is no longer `App`. Commit that change: the project is a part of the iOS runtime version, so updates made after it are for apps built with it.
- Updated dependencies [8a802df]
- Updated dependencies [400886e]
- Updated dependencies [400886e]
- Updated dependencies [49ea745]
- Updated dependencies [400886e]
- Updated dependencies [793375a]
  - @sveltynx/android@0.5.0
  - @sveltynx/ios@0.5.0
  - @sveltynx/desktop@0.5.0
  - @sveltynx/build@0.5.0

## 0.4.1

### Patch Changes

- Updated dependencies [0853ea9]
  - @sveltynx/android@0.4.1
  - @sveltynx/build@0.4.1
  - @sveltynx/desktop@0.4.1
  - @sveltynx/ios@0.4.1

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
  - @sveltynx/android@0.4.0
  - @sveltynx/build@0.4.0
  - @sveltynx/desktop@0.4.0
  - @sveltynx/ios@0.4.0

## 0.3.0

### Minor Changes

- 8081bc9: An app chooses how its controls look in `sveltynx.config.js`: `design: { android: 'liquid-glass' }`. Android has `material` (the default), `glass`, `liquid-glass` and `drawn`, and iOS has `system` (the default) and `drawn`.
  
  - `glass` and `liquid-glass` now cover all controls: also `Tabs`, `Switch`, `Checkbox`, `Segments`, `Select`, `Slider` and the bottom sheet. Before it was the bars, buttons and menus.
  - With `liquid-glass`, on Android 13 and later, glass bends what is behind its edge, has a line of light around it and lights up under the finger, and the page blurs away under the bars. `<Blur lens={16}>` makes glass of your own.
  - `ScrollView` and `List` end above a tab bar that floats.
  - What is `position: fixed` on a page stays with it until it is gone, when the user goes back.
  - A `Slider` on Android with more than 100 steps starts at its value.
  
  **`controls` is gone from `@sveltynx/kit/components`.** In its place:
  
  | Before | Now |
  | --- | --- |
  | `controls.style = 'glass'` | `design: { android: 'glass' }` in `sveltynx.config.js`, or `design.set({ android: 'glass' })` while the app runs |
  | `controls.native = false` | `design: { android: 'drawn', ios: 'drawn' }` |
  | `controls.background`, `controls.accent` | `background` and `primary` in `src/theme.json` |

### Patch Changes

- Updated dependencies [8081bc9]
  - @sveltynx/android@0.3.0
  - @sveltynx/build@0.3.0
  - @sveltynx/desktop@0.3.0
  - @sveltynx/ios@0.3.0

## 0.2.1

### Patch Changes

- Updated dependencies [dc65554]
  - @sveltynx/android@0.2.1
  - @sveltynx/build@0.2.1
  - @sveltynx/desktop@0.2.1
  - @sveltynx/ios@0.2.1

## 0.2.0

### Patch Changes

- Updated dependencies [be1d773]
  - @sveltynx/android@0.2.0
  - @sveltynx/ios@0.2.0
  - @sveltynx/build@0.2.0
  - @sveltynx/desktop@0.2.0

## 0.1.3

### Patch Changes

- @sveltynx/android@0.1.3
  - @sveltynx/build@0.1.3
  - @sveltynx/desktop@0.1.3
  - @sveltynx/ios@0.1.3

## 0.1.2

### Patch Changes

- 044d954: A field with `autofocus={false}` does not take the focus on the phone. `Input` takes the fields of a remote form also for email addresses and passwords. A quick action's icon with a word of Java for a name, such as `new`, says what is wrong before Android's build fails on it.
- Updated dependencies [dcf6eb3]
- Updated dependencies [cad0e72]
- Updated dependencies [6acad45]
- Updated dependencies [30eb9e4]
- Updated dependencies [577809c]
- Updated dependencies [f496bfe]
- Updated dependencies [30eb9e4]
- Updated dependencies [fc259a1]
  - @sveltynx/android@0.1.2
  - @sveltynx/build@0.1.2
  - @sveltynx/ios@0.1.2
  - @sveltynx/desktop@0.1.2

## 0.1.1

### Patch Changes

- Updated dependencies [33b7780]
  - @sveltynx/build@0.1.1
  - @sveltynx/android@0.1.1
  - @sveltynx/desktop@0.1.1
  - @sveltynx/ios@0.1.1

## 0.1.0

### Minor Changes

- 8bcd254: Notifications from a server on Android, with Firebase. Name your `google-services.json` in `android.googleServicesFile`
- a9920b2: `sveltynx android --store` makes signed files for Google Play, with the key of `sveltynx key`. Release apps leave out code they do not use, and no longer have a library that Google Play refuses
- 370b1ae: Audio lists with `createAudioPlaylist`, and sound in the background with its controls on the lock screen. Turn it on with `media: { backgroundPlayback: true }` in `sveltynx.config.js`
- 3df6c3e: Recording with `useAudioRecorder`, with the loudness while it records. Turn it on with `media: { recording: true }` in `sveltynx.config.js`
- 1ac5d5d: Background tasks, as in Expo. Define them in `src/tasks.ts`; the phone runs them without a screen, in an engine of their own. `@sveltynx/task-manager` and `@sveltynx/background-task` are new. `@sveltynx/location` follows the place and geofences while the app is closed, and `@sveltynx/notifications` runs a task when a push arrives
- f522d38: Add SwiftUI views on iOS through `@sveltynx/kit/swift-ui`, after Expo UI. A `Host` holds one SwiftUI tree (`HStack`, `VStack`, `Button`, `Menu`, `Toggle`, `TextField`, `GlassEffectContainer` and more), which SwiftUI lays out, sizes and draws together. Views take `modifiers` from `@sveltynx/kit/swift-ui/modifiers`. The copy-in controls and tabs use the iOS system controls with colors from the app theme.
  
  Add `@sveltynx/kit/ui`: `Host`, `Row`, `Column`, `Spacer`, `Text`, `Button`, `Switch`, `Checkbox`, `TextInput` and `NavigationBar`, which are SwiftUI on iOS, Material on Android and HTML on the website. `NavigationBar` is the system's navigation bar on iOS. A SwiftUI view outside a `Host` makes its own.
- 401c4a8: Add `@sveltynx/camera`: the camera in a page, which reads QR codes and barcodes, with the names of `expo-camera`. `media.scanner` in `sveltynx.config.js` chooses what reads the codes on each phone
- afe3a0b: `Button`, `Checkbox`, `Header`, `Progress`, `Segments`, `Select`, `Spinner`, `Switch` and `Tabs` come from `@sveltynx/kit/components`. They are the phone's own controls and take the colors of the app's `src/theme.json` by themselves, so an app writes `<Switch bind:checked label="Wi-Fi" />` and nothing else. `sveltynx add` no longer copies these nine, and a new app starts without them. Files that were copied before keep working. To move, delete them and import the same names from the package: the props are the same.
  
  `@sveltynx/kit/ui` has its views under one name, `ui`: `<ui.Host><ui.Text>`. They are for a tree that SwiftUI and Compose lay out, and their names no longer stand next to the page's `Switch` and `Text` in an editor. `controls.style = 'glass'` and its colors moved to `controls` of `@sveltynx/kit/components`.
- 69adae9: `bun create sveltynx` asks, as `sv create` does: where the app goes, its name and id, whether to start with tabs or with one screen, and what to add. The pieces are Tailwind, sign-in, SQLite, a map, notifications, a website that works offline and GitHub Actions, in any combination. Each is an option too, and with `--yes` or without a terminal it asks nothing and makes the same app as before
  
  `sveltynx android --build` builds the app without a phone. `sveltynx theme` and `sveltynx add` know apps without Tailwind
- f701d05: Add `sveltynx desktop`, a pre-alpha experiment that opens the app in a Mac or Windows window through Lynxtron, with AppKit and WinUI 3 controls. It is broken in many places and not for real apps.
- 5ec474b: The debug build is a development app, as Expo's development builds. `sveltynx dev` listens on the Wi-Fi and prints a QR code; scanning it, or a `sveltynx-dev://` link, opens the project. The app has a launcher, a developer menu (shake, three fingers, the menu key), a performance bar, an error screen with the lines of source, and says when the project needs native code that the app was built without. `android.inspector` adds Lynx DevTool. `@sveltynx/dev-client` has the functions of `expo-dev-client`. Release builds have none of it.
- d4fb3f6: The phone's own controls, on Android and the website: `@sveltynx/dialogs` for alerts, action sheets, menus and pickers for a day or a time, `Slider` in `@sveltynx/kit/components`, and `DatePicker` and `Menu` for `sveltynx add`
- 15b0a04: Add `Drawer`, a menu that comes from the left and follows the finger, and `start` in `Header` for the button that opens it
- 1ae0825: The first release: one Svelte app for Android, iOS (in the simulator) and the web. SvelteKit's routes are native screens on the phone, and `load`, form actions and cookies use the app's own server. `bun create sveltynx my-app` starts one.
- 2be50b3: Add Jetpack Compose views on Android through `@sveltynx/kit/jetpack-compose`, after Expo UI. A `Host` holds one Compose tree (`Row`, `Column`, `Button`, `Card`, `Switch`, `Slider`, `TextField`, `SearchBar`, `DropdownMenu`, `NavigationBar`, `TopAppBar` and more), which Compose lays out, sizes and draws with Material 3. Views take `modifiers` from `@sveltynx/kit/jetpack-compose/modifiers`. A view outside a `Host` makes its own.
  
  `@sveltynx/kit/ui` is Jetpack Compose on Android, and its `NavigationBar` is Material's top app bar. The copy-in `Switch`, `Checkbox`, `Progress` and `Spinner` use Compose with colors from the app theme. The `native-search-bar` and `native-navigation-bar` elements are gone: use `SearchBar` and `NavigationBar`.
- f05ef14: The home screen. `@sveltynx/quick-actions` puts actions in the menu of the app's icon, from `quickActions` in `sveltynx.config.js` or from the app, as `expo-quick-actions` does, and asks Android to pin a shortcut to the home screen. `@sveltynx/alternate-app-icons` lets the user choose the icon, as `expo-alternate-app-icons` does. The CLI makes every size of the icon from one PNG, on any computer: Android's adaptive icon with a themed shape and an icon for Android 7, iOS 18's dark and tinted looks, and the website's favicon and manifest, whose `shortcuts` are the quick actions. `android.adaptiveIcon` and `ios.icon` take a picture for each part
- 92d8753: `sveltynx ios --store` makes a signed file for the App Store, with a key of App Store Connect, and checks what Apple would refuse. `--unsigned` does all but the signature, without an Apple account. Apps have a privacy manifest, and their icon is no longer transparent on iOS
- 6bd4703: Languages and regions. `@sveltynx/localization` has the functions of `expo-localization`, as Svelte state. `Intl`, `toLocaleString` and `localeCompare` work on the phone, with its own formatters, and only apps that use them get the code. `languages` in `sveltynx.config.js` lets the user choose the app's language in the phone's settings. Requests send `Accept-Language`. `sveltynx android` adds `android:localeConfig` and the `locale|layoutDirection` config changes to the app's `AndroidManifest.xml` if they are not there.
- 58abb3d: The docs have a page about large screens: tablets, windows that change size, a mouse and a keyboard. What an agent is told no longer says to stay away from `sm:`, `md:` and `hidden`.
- 55a4ba3: Add `@sveltynx/maps`, a map in a page with the names of `expo-maps`, on Apple Maps, Google Maps or MapLibre as `maps` in `sveltynx.config.js` chooses for each platform, and `@sveltynx/web-view`, a web page in a page with the names of `react-native-webview`, which only the loaded page can talk to
- 32f265f: Native modules can bring elements of their own, with props, events and methods. `elementId` from `sveltynx/module` gives native code the element
- 7a1bad7: On iOS, the Swift of a native module can import that of the modules in its `dependencies`
- a93dbf1: Add thirteen components to `sveltynx add`: `Accordion`, `Alert`, `Avatar`, `Badge`, `Empty`, `Progress`, `RadioGroup`, `Search`, `Separator`, `Skeleton`, `Spinner`, `Stepper` and `Toggle`
- f81a0c0: `Header` is the system's own bar on the phone: UIKit's on iOS and Material's on Android. It takes buttons as `items` and `leadingItems`, a `large` title, and `transparent` to float over a map or a photo, which `NavigationBar` of `@sveltynx/kit/ui` has too. `native={false}` draws the bar of before, and so do the snippets `start` and `actions`, as the system's bar takes only buttons. Copy it again with `sveltynx add Header --force`.
- 2c9a086: Native modules, with the functions of Expo's: clipboard, crypto, files, haptics, image picker, local authentication, location, network, notifications, secure storage, sharing and SQLite. `sveltynx/module` is for writing your own in Kotlin and Swift. A package made for `expo-sqlite` gets `@sveltynx/sqlite`, so Drizzle, TanStack DB and Zero work. `WebSocket` and `crypto` are there as globals, and `fetch` sends and gets bytes.
- fb479b4: `Segments` and `Select` are the system's own on the phone: a segmented control and a pop-up menu on iOS, and Material's segmented buttons and drop-down menu on Android, in the colors of `theme.json`. `native={false}` draws them as before. Copy them again with `sveltynx add Segments Select --force`.
- 46179f4: `Tabs` is Material's navigation bar on Android, as it is UIKit's tab bar on iOS, in the colors of `theme.json`. Its icons are the lines in each item, `icon` or `iconPath`. `native={false}` draws the bar as before. Copy it again with `sveltynx add Tabs --force`.
- 7e1ef3c: An app keeps what it shows when its window changes: a `List` fills the space that lower rows leave, and a dock with a mouse, a keyboard or another display does not start an Android app again. A display with another density does start the page again, at the screens that were open, as the sizes on it would be wrong. `sveltynx android` adds what the manifest needs.
- e1ed9a3: Twelve more native modules for Android and the website, with the functions of Expo's: application, battery, brightness, calendar, contacts, device, keep awake, mail composer, screen orientation, sensors, speech and store review. `@sveltynx/device` is Expo's `expo-device`, and not `sveltynx/device` of the core.
  
  `sveltynx.config.js` takes `android.playStoreUrl` and `ios.appStoreUrl`, the app's page in the store, which `@sveltynx/store-review` opens.
  
  Instead of Expo's React hooks, classes that a component reads and that listen only while it does: `Battery` (`level`, `state`, `lowPowerMode`), and a permission class in each module that has permissions, such as `CalendarPermission`, `CameraPermission` or `NotificationsPermission`. `Network`, `LastNotificationResponse` and `Updates` do the same for Expo's `useNetworkState`, `useLastNotificationResponse` and `useUpdates`. `useKeepAwake` keeps the screen on while a component is there. `sveltynx/module` has `Permission`, which those classes extend.
  
  The twelve modules also support iOS. Calendar adds reminders and sources, and Contacts adds groups, containers and the iOS contact access picker. Location supports Always authorization and motion activity permission on iOS.
  
  `@sveltynx/sharing` gets what other apps share with this one, on Android and iOS: Expo's `getSharedPayloads`, `getResolvedSharedPayloadsAsync` and `clearSharedPayloads`, and the class `IncomingShare`. `sharing.android` in `sveltynx.config.js` names the kinds of files the app takes. `sharing.ios` generates a Share Extension and configures its activation rule and app group.
  
  `@sveltynx/location` has Expo's background and motion activity permission functions, `watchMotionActivityAsync` and `getMotionActivityAsync` (on Android with `location.motionActivityPlayServicesEnabled` in `sveltynx.config.js`), and `BackgroundLocationPermission` and `MotionActivityPermission`. On Android, `Pedometer.getStepCountAsync` of `@sveltynx/sensors` gives the steps that Google Play services recorded, with `subscribeRecordingAsync`, `unsubscribeRecordingAsync` and `isRecordingAvailableAsync`, when `sensors.pedometerPlayServicesEnabled` is in `sveltynx.config.js`.
- ae83a15: `Tabs` and `Drawer` are copied into your app with `sveltynx add`, like the other components, so their look is yours to change. In `@sveltynx/kit/components` they are now `TabHost` and `DrawerHost`: they keep the screens, the drag and the back button, and the look is drawn by what you pass. A new app starts with `Tabs`
- 8b4cb27: A theme in one file. `src/theme.json` has the colors and the radius, `sveltynx theme` writes them to `src/app.css` and Tailwind follows, with the presets `zinc`, `orange` and `blue`. The components have a new look: black and white by default, larger radii, a lighter card in dark mode, and a `Glass` component and a `glass` button. A new app starts with the `zinc` theme
- b7514cd: `<View>`, `<Text>`, `<Image>` and `<ScrollView>` from `@sveltynx/kit/components` are how a page is written now, in the docs, the template and the components that `sveltynx add` copies. Their props, values and events are typed, so `<View onclick>` or `<Text maxlines>` is an error in the editor and in `bun run check`. The build writes Lynx's element in their place, so they cost the phone nothing, `bind:this` gives the element, and a `<style>` and `class:` reach them. The lowercase elements keep working.
  
  `Image` also takes `blurRadius`, `tintColor`, `autoplay`, `loopCount` and `onstartplay`. On the website, `alt` on an `<image>` now reaches a screen reader.
- 35a9129: Updates without the store. With `updates: true` in the config, installed apps take new pages from the website. `@sveltynx/updates` has the functions of expo-updates. Fonts from a file load on Android and iOS. Released iOS apps show pictures over 20 KB, which they did not before, and `@sveltynx/file-system` can read what came with them
- 9984696: `@sveltynx/audio-api`: the Web Audio API on phones, on react-native-audio-api's sound engine, with `DynamicsCompressorNode` and `AudioWorkletNode` for the app's own Kotlin or C processors. A package's `ios.xcframeworks` ships built frameworks
- 7887a76: Add `@sveltynx/widgets`: home screen widgets on Android and iOS, and Live Activities, with the names of `expo-widgets`. A layout of a few elements is written once in TypeScript, and drawn with Jetpack Glance and SwiftUI. On Android a Live Activity is an ongoing notification, which Android 16 shows as a Live Update. `widgets` in `sveltynx.config.js` lists the widgets, and `sveltynx ios` adds the widget extension and its App Group. `sveltynx ios --store` now builds apps with extensions, each signed with its own entitlements. `@sveltynx/notifications` hands Firebase messages for a Live Activity to `@sveltynx/widgets`.

### Patch Changes

- 2d5a244: Docs for AI agents. `@sveltynx/cli` has the docs of its version as markdown, in `docs`. A new app has an `AGENTS.md` with the usual mistakes, how to check the work and where those docs are, and a `CLAUDE.md` that brings it in. `npx skills add polvallverdu/sveltynx` adds the same rules to an app you have. The title of a new app's `README.md` is the app's name again
- 0c0a541: New apps no longer install the pre-alpha desktop host. `sveltynx desktop` asks for `@sveltynx/desktop` when the app does not have it.
- e38c99b: `sveltynx desktop` says it is pre-alpha, in the help and each time it runs.
- fb16930: `sveltynx dev` of several projects started at the same moment no longer take the same ports, and with `ANDROID_SERIAL` set it forwards its ports only to that device.
- 3316eec: The docs have a page about heavy work, which stops scrolling as Svelte runs on the phone's UI thread, and one about the example app Trails. `AGENTS.md` in a new app says it too
- 95cb8ff: `@sveltynx/kit/to-web` exports the transform the website build uses, so a page can compile an example in the browser. The CSS that `sveltynx theme` makes comes from a file without Node's APIs, which the website's theme editor uses too
- 4da8eda: The first `List` that an app shows draws its first row. That row stayed empty when the list had its items from the start. A `Button` with an `icon` shows it on iOS. `<input type="number">` takes a decimal point on the phone, as in a browser, and `inputmode` picks the keyboard there too
- f90f45a: The label of the copied-in `Button` can be read on iOS in each variant: `secondary` was pale on pale, and `default` white on white in the dark theme. Copy it again with `sveltynx add button`.
- 899ccab: Add iOS alerts, action sheets, anchored menus, and date and time pickers in `@sveltynx/dialogs`. The iOS `Slider` uses a native control with whole-step VoiceOver adjustment.
- b26ce14: iOS loads pictures with ImageIO and URLSession. iOS apps no longer include SDWebImage or need its App Store workaround.
- e2e89d5: GIF and animated WebP pictures play on Android, without native code. Copied-in components use the platform's own controls again by default, and a `Button` no longer gets narrower than its label, which broke the label inside a word on iOS
- b036f0f: Projects started at the same moment no longer get the same port when an earlier `sveltynx dev` left its claim behind.
- 8702667: The packages ship their source maps, with the TypeScript inside, so `bun run dev` no longer prints a "Failed to load source map" error for each Sveltynx file, and stack traces point at the source.
- Updated dependencies [286e335]
- Updated dependencies [dda460f]
- Updated dependencies [ce20521]
- Updated dependencies [3447e9a]
- Updated dependencies [a9920b2]
- Updated dependencies [5a45a8a]
- Updated dependencies [1ac5d5d]
- Updated dependencies [f522d38]
- Updated dependencies [812a8b2]
- Updated dependencies [afe3a0b]
- Updated dependencies [f701d05]
- Updated dependencies [5ec474b]
- Updated dependencies [d4fb3f6]
- Updated dependencies [15b0a04]
- Updated dependencies [1ae0825]
- Updated dependencies [2be50b3]
- Updated dependencies [f05ef14]
- Updated dependencies [609027d]
- Updated dependencies [29de31a]
- Updated dependencies [8b671fe]
- Updated dependencies [2e9ddbb]
- Updated dependencies [899ccab]
- Updated dependencies [724277b]
- Updated dependencies [805c53f]
- Updated dependencies [2197d52]
- Updated dependencies [6112a9a]
- Updated dependencies [b26ce14]
- Updated dependencies [78c1ce9]
- Updated dependencies [4ce4609]
- Updated dependencies [6349db6]
- Updated dependencies [6bd4703]
- Updated dependencies [55a4ba3]
- Updated dependencies [cdfa3cf]
- Updated dependencies [07b863f]
- Updated dependencies [32f265f]
- Updated dependencies [8acc79a]
- Updated dependencies [bb3d1d6]
- Updated dependencies [e2e89d5]
- Updated dependencies [f81a0c0]
- Updated dependencies [2c9a086]
- Updated dependencies [0824053]
- Updated dependencies [61d4897]
- Updated dependencies [5bf2fcd]
- Updated dependencies [5a45a8a]
- Updated dependencies [7e1ef3c]
- Updated dependencies [c673da9]
- Updated dependencies [a63787a]
- Updated dependencies [7b11104]
- Updated dependencies [f42f6a5]
- Updated dependencies [8702667]
- Updated dependencies [718e9a3]
- Updated dependencies [589160f]
- Updated dependencies [b7514cd]
- Updated dependencies [35a9129]
- Updated dependencies [7d37940]
  - @sveltynx/android@0.1.0
  - @sveltynx/build@0.1.0
  - @sveltynx/ios@0.1.0
  - @sveltynx/desktop@0.1.0
