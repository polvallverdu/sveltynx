# @sveltynx/ios

## 0.5.0

### Minor Changes

- 8a802df: `device.isActive` and `onActiveChange` of `sveltynx/device` tell when the app leaves the screen and comes back, as React Native's `AppState`. On the website they follow the tab. Build the app again with `sveltynx android` or `sveltynx ios`: in one built before, it is always active.

### Patch Changes

- 49ea745: On iOS, a screen reader finds the native components where they are drawn after a view around them moved, as with a `Button` in a `Sheet`, in a view that is dragged, or in one with a `transform`. They kept the place they had before.
- 400886e: `text.normalize("NFD")` works on the phone, and so do the other forms, with the phone's own tables. It threw before. Build the app again with `sveltynx android` or `sveltynx ios`, as the native half does it.

## 0.4.1

No changes in this release.

## 0.4.0

No changes in this release.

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

- 577809c: On iOS a `textarea` without a height of its own is as high as its text. It counted its padding twice, and stayed a line too high after a line was taken out.

## 0.1.1

No changes in this release.

## 0.1.0

### Minor Changes

- 1ac5d5d: Background tasks, as in Expo. Define them in `src/tasks.ts`; the phone runs them without a screen, in an engine of their own. `@sveltynx/task-manager` and `@sveltynx/background-task` are new. `@sveltynx/location` follows the place and geofences while the app is closed, and `@sveltynx/notifications` runs a task when a push arrives
- f522d38: Add SwiftUI views on iOS through `@sveltynx/kit/swift-ui`, after Expo UI. A `Host` holds one SwiftUI tree (`HStack`, `VStack`, `Button`, `Menu`, `Toggle`, `TextField`, `GlassEffectContainer` and more), which SwiftUI lays out, sizes and draws together. Views take `modifiers` from `@sveltynx/kit/swift-ui/modifiers`. The copy-in controls and tabs use the iOS system controls with colors from the app theme.
  
  Add `@sveltynx/kit/ui`: `Host`, `Row`, `Column`, `Spacer`, `Text`, `Button`, `Switch`, `Checkbox`, `TextInput` and `NavigationBar`, which are SwiftUI on iOS, Material on Android and HTML on the website. `NavigationBar` is the system's navigation bar on iOS. A SwiftUI view outside a `Host` makes its own.
- 5ec474b: The debug build is a development app, as Expo's development builds. `sveltynx dev` listens on the Wi-Fi and prints a QR code; scanning it, or a `sveltynx-dev://` link, opens the project. The app has a launcher, a developer menu (shake, three fingers, the menu key), a performance bar, an error screen with the lines of source, and says when the project needs native code that the app was built without. `android.inspector` adds Lynx DevTool. `@sveltynx/dev-client` has the functions of `expo-dev-client`. Release builds have none of it.
- 15b0a04: Add `Drawer`, a menu that comes from the left and follows the finger, and `start` in `Header` for the button that opens it
- 1ae0825: The first release: one Svelte app for Android, iOS (in the simulator) and the web. SvelteKit's routes are native screens on the phone, and `load`, form actions and cookies use the app's own server. `bun create sveltynx my-app` starts one.
- f05ef14: The home screen. `@sveltynx/quick-actions` puts actions in the menu of the app's icon, from `quickActions` in `sveltynx.config.js` or from the app, as `expo-quick-actions` does, and asks Android to pin a shortcut to the home screen. `@sveltynx/alternate-app-icons` lets the user choose the icon, as `expo-alternate-app-icons` does. The CLI makes every size of the icon from one PNG, on any computer: Android's adaptive icon with a themed shape and an icon for Android 7, iOS 18's dark and tinted looks, and the website's favicon and manifest, whose `shortcuts` are the quick actions. `android.adaptiveIcon` and `ios.icon` take a picture for each part
- 609027d: Hot reload on the phone: in `sveltynx dev` a changed component or style goes into the running app, and the open screens, what was typed and the state of other components stay. Other changes, and changes the app cannot take, load the app again as before
- 29de31a: A button or menu entry of `NavigationBar` with an `icon` and no `systemImage` shows that icon on iOS too, not its label.
- 8b671fe: The keyboard on iOS behaves as in UIKit's own apps. The page is drawn on under the see-through keyboard, and what is pinned to its end moves in step with it. A finger that drags a list down drags the keyboard down too, and only a tap beside the field closes it, so a page can be scrolled with the keyboard open. The field with the cursor is scrolled into sight.
- 899ccab: Add iOS alerts, action sheets, anchored menus, and date and time pickers in `@sveltynx/dialogs`. The iOS `Slider` uses a native control with whole-step VoiceOver adjustment.
- 4ce4609: `NavigationBar` on iOS: `transparent` lets the buttons float over the page, as over a map or a photo. A `large` title gets smaller as the page scrolls, `tint` belongs to its own screen, and the page keeps free what UIKit says the bar takes. The bar comes and goes along with its screen, also in a swipe back that is not finished.
- 6349db6: The iPad code was tried on iPadOS 26, and `Tabs` is iPadOS's own floating bar at the top of a wide window there, from iPadOS 18 on. It moves to the bottom while the window gets narrow, and the screens stay as they are. `--safe-top` counts the three buttons of a free window, so no header is under them. `:hover` follows the pointer and an Apple Pencil over the screen.
- 6bd4703: Languages and regions. `@sveltynx/localization` has the functions of `expo-localization`, as Svelte state. `Intl`, `toLocaleString` and `localeCompare` work on the phone, with its own formatters, and only apps that use them get the code. `languages` in `sveltynx.config.js` lets the user choose the app's language in the phone's settings. Requests send `Accept-Language`. `sveltynx android` adds `android:localeConfig` and the `locale|layoutDirection` config changes to the app's `AndroidManifest.xml` if they are not there.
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
- 2c9a086: Native modules, with the functions of Expo's: clipboard, crypto, files, haptics, image picker, local authentication, location, network, notifications, secure storage, sharing and SQLite. `sveltynx/module` is for writing your own in Kotlin and Swift. A package made for `expo-sqlite` gets `@sveltynx/sqlite`, so Drizzle, TanStack DB and Zero work. `WebSocket` and `crypto` are there as globals, and `fetch` sends and gets bytes.
- 5bf2fcd: `openSettings()` in `sveltynx/device` opens the app's page in the phone's settings, for a permission that the user refused for good. It answers when the user is back, so the page can look again. It is `false` if they did not open, and each call gets its answer. Build the app again to get it.
- c673da9: Tell TalkBack and VoiceOver what things are and how they are, from `role`, `aria-*` and `alt`. They stay inside open dialogs and menus, and scroll lists
- 7b11104: Add `Shape` to `@sveltynx/kit/components`: an SVG path that stretches to its box, filled or as a line, for charts. Lynx's own `<svg>` draws nothing on x86_64 emulators, and `Icon` has only lines on a square grid
- f42f6a5: Native modules can give JavaScript objects: a class declared with `sharedClass` in Kotlin and Swift becomes `nativeModule(name).class(...)` in JavaScript, with methods, properties, events of each object and `release()`. `@sveltynx/file-system` uses it for `FileHandle` and for each download and upload, whose `release()` now stops them, and adds `watch()` to `File` and `Directory`
- 35a9129: Updates without the store. With `updates: true` in the config, installed apps take new pages from the website. `@sveltynx/updates` has the functions of expo-updates. Fonts from a file load on Android and iOS. Released iOS apps show pictures over 20 KB, which they did not before, and `@sveltynx/file-system` can read what came with them
- 7d37940: `device.window` of `sveltynx/device` has the `width` and `height` of the app's window, and follows it. On the server both are 0.

### Patch Changes

- 2e9ddbb: On iOS, a text that changes while a slider is dragged is no longer blank in most frames. iOS 26 tells of a slider's move while it commits a frame, after it has drawn the layers, and Lynx removes the old picture of a text at once. A text now keeps its old picture until the new one is drawn, and a `Slider` tells the app of a move right after the frame.
- 724277b: On iOS, the background and border of an `<input>` and a `<textarea>` follow a change of color, such as a switch to the dark theme while the page is open. Lynx kept the old ones until the field got another size, so a field could show white text on white.
- 805c53f: On iOS, a `ghost` button is as high as the other buttons, and all of it takes a tap. It was only as big as its words, 20 points high. SwiftUI's views have the modifier `contentShape`.
- 2197d52: The navigation bar stays when another header takes the place of the one in a screen: after a hot reload, or when a page becomes `+error.svelte`. It went away with the first one.
- 6112a9a: Keep views with a z-index attached to their iOS screen until the back animation finishes.
- b26ce14: iOS loads pictures with ImageIO and URLSession. iOS apps no longer include SDWebImage or need its App Store workaround.
- 78c1ce9: On iOS, touches reach what is under an element with `user-interaction-enabled={false}`, such as a map under a shade, and what is under a transparent `NavigationBar`, between its buttons.
