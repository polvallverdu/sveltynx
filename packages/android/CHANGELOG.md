# @sveltynx/android

## 0.5.0

### Minor Changes

- 8a802df: `device.isActive` and `onActiveChange` of `sveltynx/device` tell when the app leaves the screen and comes back, as React Native's `AppState`. On the website they follow the tab. Build the app again with `sveltynx android` or `sveltynx ios`: in one built before, it is always active.

### Patch Changes

- 400886e: `text.normalize("NFD")` works on the phone, and so do the other forms, with the phone's own tables. It threw before. Build the app again with `sveltynx android` or `sveltynx ios`, as the native half does it.

## 0.4.1

### Patch Changes

- 0853ea9: On Android, a page follows every drag back. One that began while the page was still opening moved nothing, however long it went on, and one from the first page of another tab never did. That one now shows the first tab behind the page.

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

## 0.2.1

### Patch Changes

- dc65554: Going back with the button, without a swipe, no longer slides the page below in from the left while a shared element moves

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

- dcf6eb3: On Android, `<Image>` asks for pictures with the cookies of `fetch`, as on iOS and the website, so a server can show a picture only to the one who is signed in. Signing in or out takes such pictures from what the phone keeps.

## 0.1.1

No changes in this release.

## 0.1.0

### Minor Changes

- dda460f: Open and close screens with the phone's own animation, and move both screens in the back gesture as Android does
- ce20521: On Android the page follows the keyboard on every frame, as Compose's `imePadding` does, where it jumped to its new height before. What is at its end moves on top of the keyboard, the focused field stays in sight, a `<scroll-view>` that shows its end keeps showing it, and the tabs stay in place until the keyboard has covered them.
- a9920b2: `sveltynx android --store` makes signed files for Google Play, with the key of `sveltynx key`. Release apps leave out code they do not use, and no longer have a library that Google Play refuses
- 1ac5d5d: Background tasks, as in Expo. Define them in `src/tasks.ts`; the phone runs them without a screen, in an engine of their own. `@sveltynx/task-manager` and `@sveltynx/background-task` are new. `@sveltynx/location` follows the place and geofences while the app is closed, and `@sveltynx/notifications` runs a task when a push arrives
- 812a8b2: Google Play offers the apps to Chromebooks without a touchscreen, a microphone or a camera too.
- 5ec474b: The debug build is a development app, as Expo's development builds. `sveltynx dev` listens on the Wi-Fi and prints a QR code; scanning it, or a `sveltynx-dev://` link, opens the project. The app has a launcher, a developer menu (shake, three fingers, the menu key), a performance bar, an error screen with the lines of source, and says when the project needs native code that the app was built without. `android.inspector` adds Lynx DevTool. `@sveltynx/dev-client` has the functions of `expo-dev-client`. Release builds have none of it.
- d4fb3f6: The phone's own controls, on Android and the website: `@sveltynx/dialogs` for alerts, action sheets, menus and pickers for a day or a time, `Slider` in `@sveltynx/kit/components`, and `DatePicker` and `Menu` for `sveltynx add`
- 15b0a04: Add `Drawer`, a menu that comes from the left and follows the finger, and `start` in `Header` for the button that opens it
- 1ae0825: The first release: one Svelte app for Android, iOS (in the simulator) and the web. SvelteKit's routes are native screens on the phone, and `load`, form actions and cookies use the app's own server. `bun create sveltynx my-app` starts one.
- 2be50b3: Add Jetpack Compose views on Android through `@sveltynx/kit/jetpack-compose`, after Expo UI. A `Host` holds one Compose tree (`Row`, `Column`, `Button`, `Card`, `Switch`, `Slider`, `TextField`, `SearchBar`, `DropdownMenu`, `NavigationBar`, `TopAppBar` and more), which Compose lays out, sizes and draws with Material 3. Views take `modifiers` from `@sveltynx/kit/jetpack-compose/modifiers`. A view outside a `Host` makes its own.
  
  `@sveltynx/kit/ui` is Jetpack Compose on Android, and its `NavigationBar` is Material's top app bar. The copy-in `Switch`, `Checkbox`, `Progress` and `Spinner` use Compose with colors from the app theme. The `native-search-bar` and `native-navigation-bar` elements are gone: use `SearchBar` and `NavigationBar`.
- 609027d: Hot reload on the phone: in `sveltynx dev` a changed component or style goes into the running app, and the open screens, what was typed and the state of other components stay. Other changes, and changes the app cannot take, load the app again as before
- 6bd4703: Languages and regions. `@sveltynx/localization` has the functions of `expo-localization`, as Svelte state. `Intl`, `toLocaleString` and `localeCompare` work on the phone, with its own formatters, and only apps that use them get the code. `languages` in `sveltynx.config.js` lets the user choose the app's language in the phone's settings. Requests send `Accept-Language`. `sveltynx android` adds `android:localeConfig` and the `locale|layoutDirection` config changes to the app's `AndroidManifest.xml` if they are not there.
- 55a4ba3: Add `@sveltynx/maps`, a map in a page with the names of `expo-maps`, on Apple Maps, Google Maps or MapLibre as `maps` in `sveltynx.config.js` chooses for each platform, and `@sveltynx/web-view`, a web page in a page with the names of `react-native-webview`, which only the loaded page can talk to
- cdfa3cf: A marker's `icon` can be a picture that the app imports, also in a released app. `bytesOf` in Kotlin reads every address a page can name
- 07b863f: Rules in `@media` work in the native apps: `min-width`, `max-width`, `orientation` and `prefers-color-scheme`, in a `<style>`, in a CSS file and as `sm:`, `md:`, `lg:` and `max-md:` of Tailwind. They count the width of the app's window as the website does, and follow it while it changes. An app without such rules has the same bundle as before. An element that gets `display: none`, such as `hidden md:flex`, no longer leaves its text on the screen on Android.
- 32f265f: Native modules can bring elements of their own, with props, events and methods. `elementId` from `sveltynx/module` gives native code the element
- 8acc79a: Add more of each platform's own views, after Expo UI.
  
  `@sveltynx/kit/jetpack-compose` gains `AlertDialog`, `BasicAlertDialog`, `ModalBottomSheet`, `DatePicker`, `DatePickerDialog`, `TimePicker`, the four chips, `SingleChoiceSegmentedButtonRow`, `MultiChoiceSegmentedButtonRow` and `SegmentedButton`, `RadioButton`, `ExposedDropdownMenuBox`, `ListItem`, `Badge`, `BadgedBox`, `FlowRow`, `LazyColumn`, `LazyRow`, `HorizontalPager`, `Carousel`, `PullToRefreshBox`, `Snackbar`, `Tooltip` and the small, large and extended floating action buttons.
  
  `@sveltynx/kit/swift-ui` gains `Alert`, `ConfirmationDialog`, `BottomSheet`, `Popover`, `ContextMenu`, `Picker`, `DatePicker`, `ColorPicker`, `SecureField`, `Stepper`, `Gauge`, `Form`, `List`, `Section`, `SwipeActions`, `DisclosureGroup`, `ScrollView`, `LazyVStack`, `LazyHStack`, `ControlGroup` and `Link`.
  
  `@sveltynx/kit/ui` gains `Slider`, `Picker`, `DateTimePicker`, `BottomSheet`, `Collapsible` and `Menu`, which are SwiftUI on iOS, Material 3 on Android and HTML on the website.
  
  `@sveltynx/kit/ui` also gains `TabBar`, and `controls`: set `controls.style = 'glass'` and Android draws `Button`, `NavigationBar`, `Menu` and `TabBar` after iOS, with translucent surfaces that blur the page, a centered title, buttons that grow under the finger and a tab bar that floats.
  
  `@sveltynx/kit/components` gains `View`, `Text`, `Image` and `ScrollView`: Lynx's elements as components with typed props.
  
  Fix the scrim behind a Compose bottom sheet, which was magenta where the colors came from the phone.
  
  On iOS the drawer now reveals: the page slides to the right as a card and the menu is under it. `reveal={false}` on `Drawer` brings the menu over the page again. Copy `Drawer.svelte` again to get the prop.
  
  On Android a drag opens the drawer on every page, not only the first: going back is the system's gesture from the edge there.
- bb3d1d6: A mouse and a keyboard work in the native apps. On Android a wheel scrolls a `List`, `<a>` and `<button>` have a hand and `:hover`, Tab goes through them with Android's own highlight and `:focus`, Enter and Space press them, and Escape goes back. On an iPad they have UIKit's pointer effect and `:hover`, and Escape closes a dialog of the page.
- f81a0c0: `Header` is the system's own bar on the phone: UIKit's on iOS and Material's on Android. It takes buttons as `items` and `leadingItems`, a `large` title, and `transparent` to float over a map or a photo, which `NavigationBar` of `@sveltynx/kit/ui` has too. `native={false}` draws the bar of before, and so do the snippets `start` and `actions`, as the system's bar takes only buttons. Copy it again with `sveltynx add Header --force`.
- 2c9a086: Native modules, with the functions of Expo's: clipboard, crypto, files, haptics, image picker, local authentication, location, network, notifications, secure storage, sharing and SQLite. `sveltynx/module` is for writing your own in Kotlin and Swift. A package made for `expo-sqlite` gets `@sveltynx/sqlite`, so Drizzle, TanStack DB and Zero work. `WebSocket` and `crypto` are there as globals, and `fetch` sends and gets bytes.
- 0824053: `Tabs` on Android is Material's navigation rail, at the side, in a window from 600 wide and 480 high. It changes while the window does, and the screens stay as they are. `@sveltynx/kit/jetpack-compose` has a `NavigationRail`.
- 5bf2fcd: `openSettings()` in `sveltynx/device` opens the app's page in the phone's settings, for a permission that the user refused for good. It answers when the user is back, so the page can look again. It is `false` if they did not open, and each call gets its answer. Build the app again to get it.
- 7e1ef3c: An app keeps what it shows when its window changes: a `List` fills the space that lower rows leave, and a dock with a mouse, a keyboard or another display does not start an Android app again. A display with another density does start the page again, at the screens that were open, as the sizes on it would be wrong. `sveltynx android` adds what the manifest needs.
- c673da9: Tell TalkBack and VoiceOver what things are and how they are, from `role`, `aria-*` and `alt`. They stay inside open dialogs and menus, and scroll lists
- 7b11104: Add `Shape` to `@sveltynx/kit/components`: an SVG path that stretches to its box, filled or as a line, for charts. Lynx's own `<svg>` draws nothing on x86_64 emulators, and `Icon` has only lines on a square grid
- f42f6a5: Native modules can give JavaScript objects: a class declared with `sharedClass` in Kotlin and Swift becomes `nativeModule(name).class(...)` in JavaScript, with methods, properties, events of each object and `release()`. `@sveltynx/file-system` uses it for `FileHandle` and for each download and upload, whose `release()` now stops them, and adds `watch()` to `File` and `Directory`
- 718e9a3: Sign in with OAuth and OpenID Connect in the phone's browser, and with the Google accounts of an Android phone. A module can take the links that open the app before they become a screen
  
  On iOS, open pages in Safari, sign in with the system authentication session, and use native Sign in with Apple. Apps that install Apple Authentication get its iOS entitlement when built.
- 35a9129: Updates without the store. With `updates: true` in the config, installed apps take new pages from the website. `@sveltynx/updates` has the functions of expo-updates. Fonts from a file load on Android and iOS. Released iOS apps show pictures over 20 KB, which they did not before, and `@sveltynx/file-system` can read what came with them
- 7d37940: `device.window` of `sveltynx/device` has the `width` and `height` of the app's window, and follows it. On the server both are 0.

### Patch Changes

- 286e335: A button of the page that changes, such as one that goes off while a form is sent, no longer throws "Accessibility off" on an Android phone where no accessibility service runs. A Jetpack Compose view that gets its size late takes touches on all of it.
- 3447e9a: A screen that `goto` opens while the app is in the background shows when the app is back. Before, a tap on a notification brought the app back on the screen it had
- e2e89d5: GIF and animated WebP pictures play on Android, without native code. Copied-in components use the platform's own controls again by default, and a `Button` no longer gets narrower than its label, which broke the label inside a word on iOS
- 61d4897: `@sveltynx/android` ships the NOTICE for the Android code it adapts, and both NOTICEs give the Apache and MIT licence texts in full.
- a63787a: What has a `z-index` slides in and out with its screen. It stood over both screens as soon as a page opened, and was gone as soon as it closed
