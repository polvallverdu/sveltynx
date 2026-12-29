# sveltynx

## 0.5.0

### Minor Changes

- 8a802df: `device.isActive` and `onActiveChange` of `sveltynx/device` tell when the app leaves the screen and comes back, as React Native's `AppState`. On the website they follow the tab. Build the app again with `sveltynx android` or `sveltynx ios`: in one built before, it is always active.

### Patch Changes

- 400886e: Setting an input's value from code no longer ends in a stack overflow when that value makes the page change something else on the phone.
- 698a843: With `onlayoutchange` on a view, the views after it no longer keep an older place when something else changes in the same moment. On iOS this left a white band over the keyboard, as high as the tab bar, in the tabs after the one with the handler.
- 24f502e: `onlongpress` works on the website: a finger or a mouse that stays for half a second, with no tap after it, as on the phone. Nothing called it there before.
- 400886e: `text.normalize("NFD")` works on the phone, and so do the other forms, with the phone's own tables. It threw before. Build the app again with `sveltynx android` or `sveltynx ios`, as the native half does it.
- 8a802df: A push, or a notification whose time came, no longer ends the app on Android while the engine of a background task runs. A task can show a notification at once there, and an open page still hears of notifications and taps after a task has run, on iOS too. A task that asked `@sveltynx/keep-awake` to keep the screen on no longer ends the app. The log no longer says that the tasks of `src/tasks.ts` were defined after the app started.
- 400886e: `setTimeout` and `setInterval` wait for a delay with a fraction on the phone, as `1000 * Math.random()` gives. They ran at once before. They also take no delay, or one that is not a number, and give their function what comes after the delay.

## 0.4.1

No changes in this release.

## 0.4.0

### Minor Changes

- f2e0e46: One project builds for phones, Android TV, Android XR and Meta Quest.
  
  - `android: { tv: true }` in `sveltynx.config.js` puts the app in the launcher of Android TV and Google TV, with a banner made of the icon and the name, or `tv: { banner: "banner.png" }`.
  - `android: { headset: { width, height } }` is the window's first size on Android XR and Meta Quest, in dp.
  - `device.isTV` and `device.isHeadset` from `sveltynx/device`, the classes `tv` and `headset` on the page, and Tailwind's variants `tv:` and `headset:` from `sveltynx/tailwind`.
  - `sveltynx android --quest`, with `--build`, `--release` or `--store`, makes the build for Meta Quest: Meta's manifest, and no Google Play services or Firebase. Maps use MapLibre and the camera reads codes with ZXing there. Push tokens, Google sign-in, RevenueCat, the install referrer and the Play Store's review fail with a clear error or `false`, and Meta's refused permissions are left out.
  
  An Android project made before needs two lines in `android/app/build.gradle.kts` for `--quest`, which the command prints.
- 39d9e56: An app works with a TV's remote on Android TV and Google TV, without focus code of its own. See the new [TV guide](https://sveltynx.polv.dev/guides/tv/).
  
  - The arrows move the focus to the nearest button, link, field, row of a `List`, or on a TV a `<View ontap>`. A `List` shows its next rows first. Select presses, and back closes what is open, then goes back.
  - A new screen gives the focus to its first thing, going back gives it to what had it, and dialogs, sheets, menus and the drawer keep it inside. `autofocus` wins.
  - On a TV what has the focus gets a ring, and the Compose controls grow a little. A `focus:` class or `focus-ring="false"` turns the ring off.
  - On a TV, `Tabs` is a menu at the side that opens while the remote is in it, and the page keeps clear of the edges that a TV may cut off.
  - `@sveltynx/video` hears the remote's play, pause, forward and back keys. A map takes no focus.
  - A keyboard's arrows and Tab use the same code on phones, tablets and Chromebooks. Tab no longer stops on the app's root view.

## 0.3.0

No changes in this release.

## 0.2.1

No changes in this release.

## 0.2.0

### Minor Changes

- be1d773: Elements move from one place to the next, as in the transition patterns of Material Design, with the web's own names for it.
  
  - Give an element the same `style="view-transition-name: cover-1"` on two pages, and the phone moves it from its place on one to its place on the other, also when going back. A card can become a whole page.
  - `startViewTransition(() => (open = true))` from `@sveltynx/kit/transitions` does the same within a page: a button becomes a sheet.
  - `view-transition-class` says how something comes and goes: `expand`, `from-top`, `from-right`, `from-bottom`, `from-left`, and `slide-left` or `slide-right` for one tab in place of another.
  - On Android the tabs of `Tabs` fade into each other.
  - A website does all of it after `pageTransitions()` in its layout, and its other pages come from the right, as on Android.
  - What is `position: fixed` on a page goes with that page. It stayed over the pages opened after it, and over other tabs.

## 0.1.3

No changes in this release.

## 0.1.2

### Patch Changes

- cad0e72: A field with `bind:value` shows what the page made of the text, as in a browser: a line break that `oninput` takes out is gone from the field too.
- cad0e72: On iOS `bun run ios` no longer covers a page that starts with a focused field with "fail to focus". The field had the focus.
- 044d954: A field with `autofocus={false}` does not take the focus on the phone. `Input` takes the fields of a remote form also for email addresses and passwords. A quick action's icon with a word of Java for a name, such as `new`, says what is wrong before Android's build fails on it.

## 0.1.1

No changes in this release.

## 0.1.0

### Minor Changes

- 5a45a8a: `await` in components works on the phone. The phone's build reads `compilerOptions` of `sveltekit()` in `vite.config.js`, so `experimental: { async: true }` there is for the website and the phone. It also takes `runes`, `preserveWhitespace`, `accessors`, `immutable`, `compatibility` and `warningFilter`, and names the options it does not use. A row of a `List` that awaits something waits by itself. An error while a page draws now shows `+error.svelte`, as on the website, and errors reach a `<svelte:boundary>` through `handleError`
- 1ac5d5d: Background tasks, as in Expo. Define them in `src/tasks.ts`; the phone runs them without a screen, in an engine of their own. `@sveltynx/task-manager` and `@sveltynx/background-task` are new. `@sveltynx/location` follows the place and geofences while the app is closed, and `@sveltynx/notifications` runs a task when a push arrives
- f522d38: Add SwiftUI views on iOS through `@sveltynx/kit/swift-ui`, after Expo UI. A `Host` holds one SwiftUI tree (`HStack`, `VStack`, `Button`, `Menu`, `Toggle`, `TextField`, `GlassEffectContainer` and more), which SwiftUI lays out, sizes and draws together. Views take `modifiers` from `@sveltynx/kit/swift-ui/modifiers`. The copy-in controls and tabs use the iOS system controls with colors from the app theme.
  
  Add `@sveltynx/kit/ui`: `Host`, `Row`, `Column`, `Spacer`, `Text`, `Button`, `Switch`, `Checkbox`, `TextInput` and `NavigationBar`, which are SwiftUI on iOS, Material on Android and HTML on the website. `NavigationBar` is the system's navigation bar on iOS. A SwiftUI view outside a `Host` makes its own.
- f701d05: Add `sveltynx desktop`, a pre-alpha experiment that opens the app in a Mac or Windows window through Lynxtron, with AppKit and WinUI 3 controls. It is broken in many places and not for real apps.
- d4fb3f6: The phone's own controls, on Android and the website: `@sveltynx/dialogs` for alerts, action sheets, menus and pickers for a day or a time, `Slider` in `@sveltynx/kit/components`, and `DatePicker` and `Menu` for `sveltynx add`
- 1ae0825: The first release: one Svelte app for Android, iOS (in the simulator) and the web. SvelteKit's routes are native screens on the phone, and `load`, form actions and cookies use the app's own server. `bun create sveltynx my-app` starts one.
- 2be50b3: Add Jetpack Compose views on Android through `@sveltynx/kit/jetpack-compose`, after Expo UI. A `Host` holds one Compose tree (`Row`, `Column`, `Button`, `Card`, `Switch`, `Slider`, `TextField`, `SearchBar`, `DropdownMenu`, `NavigationBar`, `TopAppBar` and more), which Compose lays out, sizes and draws with Material 3. Views take `modifiers` from `@sveltynx/kit/jetpack-compose/modifiers`. A view outside a `Host` makes its own.
  
  `@sveltynx/kit/ui` is Jetpack Compose on Android, and its `NavigationBar` is Material's top app bar. The copy-in `Switch`, `Checkbox`, `Progress` and `Spinner` use Compose with colors from the app theme. The `native-search-bar` and `native-navigation-bar` elements are gone: use `SearchBar` and `NavigationBar`.
- 609027d: Hot reload on the phone: in `sveltynx dev` a changed component or style goes into the running app, and the open screens, what was typed and the state of other components stay. Other changes, and changes the app cannot take, load the app again as before
- 6349db6: The iPad code was tried on iPadOS 26, and `Tabs` is iPadOS's own floating bar at the top of a wide window there, from iPadOS 18 on. It moves to the bottom while the window gets narrow, and the screens stay as they are. `--safe-top` counts the three buttons of a free window, so no header is under them. `:hover` follows the pointer and an Apple Pencil over the screen.
- 6bd4703: Languages and regions. `@sveltynx/localization` has the functions of `expo-localization`, as Svelte state. `Intl`, `toLocaleString` and `localeCompare` work on the phone, with its own formatters, and only apps that use them get the code. `languages` in `sveltynx.config.js` lets the user choose the app's language in the phone's settings. Requests send `Accept-Language`. `sveltynx android` adds `android:localeConfig` and the `locale|layoutDirection` config changes to the app's `AndroidManifest.xml` if they are not there.
- 32f265f: Native modules can bring elements of their own, with props, events and methods. `elementId` from `sveltynx/module` gives native code the element
- 2c9a086: Native modules, with the functions of Expo's: clipboard, crypto, files, haptics, image picker, local authentication, location, network, notifications, secure storage, sharing and SQLite. `sveltynx/module` is for writing your own in Kotlin and Swift. A package made for `expo-sqlite` gets `@sveltynx/sqlite`, so Drizzle, TanStack DB and Zero work. `WebSocket` and `crypto` are there as globals, and `fetch` sends and gets bytes.
- 5bf2fcd: `openSettings()` in `sveltynx/device` opens the app's page in the phone's settings, for a permission that the user refused for good. It answers when the user is back, so the page can look again. It is `false` if they did not open, and each call gets its answer. Build the app again to get it.
- 5a45a8a: SvelteKit's remote functions work on the phone: `query`, `query.batch`, `command`, `form` and `prerender` in a `*.remote.ts` call your server, and nothing else of the file gets into the app. `query.live` does not work there yet, and says so. On the website, `{...form}` and other spreads on an element keep their attachments
- c673da9: Tell TalkBack and VoiceOver what things are and how they are, from `role`, `aria-*` and `alt`. They stay inside open dialogs and menus, and scroll lists
- f42f6a5: Native modules can give JavaScript objects: a class declared with `sharedClass` in Kotlin and Swift becomes `nativeModule(name).class(...)` in JavaScript, with methods, properties, events of each object and `release()`. `@sveltynx/file-system` uses it for `FileHandle` and for each download and upload, whose `release()` now stops them, and adds `watch()` to `File` and `Directory`
- e1ed9a3: Twelve more native modules for Android and the website, with the functions of Expo's: application, battery, brightness, calendar, contacts, device, keep awake, mail composer, screen orientation, sensors, speech and store review. `@sveltynx/device` is Expo's `expo-device`, and not `sveltynx/device` of the core.
  
  `sveltynx.config.js` takes `android.playStoreUrl` and `ios.appStoreUrl`, the app's page in the store, which `@sveltynx/store-review` opens.
  
  Instead of Expo's React hooks, classes that a component reads and that listen only while it does: `Battery` (`level`, `state`, `lowPowerMode`), and a permission class in each module that has permissions, such as `CalendarPermission`, `CameraPermission` or `NotificationsPermission`. `Network`, `LastNotificationResponse` and `Updates` do the same for Expo's `useNetworkState`, `useLastNotificationResponse` and `useUpdates`. `useKeepAwake` keeps the screen on while a component is there. `sveltynx/module` has `Permission`, which those classes extend.
  
  The twelve modules also support iOS. Calendar adds reminders and sources, and Contacts adds groups, containers and the iOS contact access picker. Location supports Always authorization and motion activity permission on iOS.
  
  `@sveltynx/sharing` gets what other apps share with this one, on Android and iOS: Expo's `getSharedPayloads`, `getResolvedSharedPayloadsAsync` and `clearSharedPayloads`, and the class `IncomingShare`. `sharing.android` in `sveltynx.config.js` names the kinds of files the app takes. `sharing.ios` generates a Share Extension and configures its activation rule and app group.
  
  `@sveltynx/location` has Expo's background and motion activity permission functions, `watchMotionActivityAsync` and `getMotionActivityAsync` (on Android with `location.motionActivityPlayServicesEnabled` in `sveltynx.config.js`), and `BackgroundLocationPermission` and `MotionActivityPermission`. On Android, `Pedometer.getStepCountAsync` of `@sveltynx/sensors` gives the steps that Google Play services recorded, with `subscribeRecordingAsync`, `unsubscribeRecordingAsync` and `isRecordingAvailableAsync`, when `sensors.pedometerPlayServicesEnabled` is in `sveltynx.config.js`.
- 589160f: Background tasks have the newer methods of JavaScript too, such as `Array.prototype.at` and `Object.hasOwn`. Without them a task failed as soon as a package used one
- b7514cd: `<View>`, `<Text>`, `<Image>` and `<ScrollView>` from `@sveltynx/kit/components` are how a page is written now, in the docs, the template and the components that `sveltynx add` copies. Their props, values and events are typed, so `<View onclick>` or `<Text maxlines>` is an error in the editor and in `bun run check`. The build writes Lynx's element in their place, so they cost the phone nothing, `bind:this` gives the element, and a `<style>` and `class:` reach them. The lowercase elements keep working.
  
  `Image` also takes `blurRadius`, `tintColor`, `autoplay`, `loopCount` and `onstartplay`. On the website, `alt` on an `<image>` now reaches a screen reader.
- 7d37940: `device.window` of `sveltynx/device` has the `width` and `height` of the app's window, and follows it. On the server both are 0.

### Patch Changes

- 589160f: `clearTimeout` and `clearInterval` without a timer do nothing on the phone, as in a browser. They threw an error
- 4da8eda: The first `List` that an app shows draws its first row. That row stayed empty when the list had its items from the start. A `Button` with an `icon` shows it on iOS. `<input type="number">` takes a decimal point on the phone, as in a browser, and `inputmode` picks the keyboard there too
- b26ce14: Hidden form fields stay out of the iOS accessibility tree. Input placeholders are readable in dark mode.
- e7654ee: The types know `alt` on `<image>`, which screen readers already read
- 5f6b541: `user-interaction-enabled` has a type on `<view>`, `<text>` and `<image>`: `false` lets touches through to what is under the element.
- f939e8a: On the website `onscroll` and `onscrollend` of a `<scroll-view>` get `event.detail` with `scrollTop` and the rest, as on the phone. It had none
- 8702667: The packages ship their source maps, with the TypeScript inside, so `bun run dev` no longer prints a "Failed to load source map" error for each Sveltynx file, and stack traces point at the source.
- 8a71bbd: `text-maxline` alone cuts a `<text>`. On Android the lines after the last one were still drawn, over what is below, unless the text also had `text-overflow: ellipsis`. It now ends in three dots, as on the website.
- f2a4cba: Every package that can be imported names its types in `types` too, so npm shows its TS mark
