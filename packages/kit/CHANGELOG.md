# @sveltynx/kit

## 0.5.0

### Patch Changes

- 24f502e: On the website, the back arrow of a `Header` stays on the site. When another site's link opened the page in the same tab, it goes to the address in `back`. It went back to that other site before.
- 24f502e: The controls show while you develop, also on a page that a link opened and with `ssr = false`. Vite prepared the package without the `sveltynx()` plugin, so there `Header` had no height and a `Button` no words. An app that has `optimizeDeps: { exclude: ['@sveltynx/kit'] }` for this can take it out.
- 698a843: On iOS, the secondary `Button` has the theme's `secondary` color, with its words in `secondary-foreground`. SwiftUI drew it as a pale shade of `secondary-foreground` before, which could not be seen on a card of that color.
- 24f502e: `onlongpress` works on the website: a finger or a mouse that stays for half a second, with no tap after it, as on the phone. Nothing called it there before.
- 24f502e: On the phone, a link or `goto()` to a tab with a search in the address, such as `goto('/scan?find=ABC')`, opens that tab, and its first page gets the new `page.url`. It opened over the current tab before. From the tab itself, the page that is open now changes its address too, where a second one opened over it.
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

- 0853ea9: On Android, a page follows every drag back. One that began while the page was still opening moved nothing, however long it went on, and one from the first page of another tab never did. That one now shows the first tab behind the page.
- 7d77455: On Android, a parent places the native `Spinner`, as with `items-center`. It stayed at the start of a column before.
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

### Patch Changes

- Updated dependencies [f2e0e46]
- Updated dependencies [39d9e56]
  - sveltynx@0.4.0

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

- sveltynx@0.3.0

## 0.2.1

### Patch Changes

- sveltynx@0.2.1

## 0.2.0

### Minor Changes

- be1d773: Elements move from one place to the next, as in the transition patterns of Material Design, with the web's own names for it.
  
  - Give an element the same `style="view-transition-name: cover-1"` on two pages, and the phone moves it from its place on one to its place on the other, also when going back. A card can become a whole page.
  - `startViewTransition(() => (open = true))` from `@sveltynx/kit/transitions` does the same within a page: a button becomes a sheet.
  - `view-transition-class` says how something comes and goes: `expand`, `from-top`, `from-right`, `from-bottom`, `from-left`, and `slide-left` or `slide-right` for one tab in place of another.
  - On Android the tabs of `Tabs` fade into each other.
  - A website does all of it after `pageTransitions()` in its layout, and its other pages come from the right, as on Android.
  - What is `position: fixed` on a page goes with that page. It stayed over the pages opened after it, and over other tabs.

### Patch Changes

- Updated dependencies [be1d773]
  - sveltynx@0.2.0

## 0.1.3

### Patch Changes

- 7934b56: Websites: the menu of `Header` and the options of `Select` are made with bits-ui. They close with a click outside and with escape, take the arrows and first letters, and `Select` opens under its field and not in a sheet. Buttons, boxes, switches, segments, menus and dialogs move, and show the mouse and the keyboard's focus. The last button of an alert is filled. Menus and dialogs take the font of `:root`, and the color `--popover` if the theme has it.
  
  On the phone, the menu of a `Header` that is drawn has its real height, its items take taps, and a tap outside and the back button close it.
- sveltynx@0.1.3

## 0.1.2

### Patch Changes

- 6acad45: Apps with `@sveltejs/adapter-cloudflare` answer the first request in development. It failed with an error 500, as Vite found parts of `@sveltynx/kit` only then
  
  `sveltynx dev` no longer writes over the packages that Vite prepared for the website when it asks SvelteKit what a file of remote functions has
- 044d954: A field can have both `onconfirm` and `onkeydown`. The website's build failed on them.
- 044d954: The menu of a button in `Header` shows on the website. It was cut off at the bar's edge.
- c144e44: On iOS a `ghost` button has space at its sides, as on Android, and one with `size="icon"` shows only its symbol when it has words too.
- 29c6b09: A `Button` with `href` or `type="submit"` is the phone's own button too. Both were drawn with CSS. One with an `icon` snippet or a `name` still is.
- f496bfe: A page with only a `+page.server.ts` or a `+page.ts`, such as one that redirects, is in the app too. It opened the error page.
- 30eb9e4: `redirect()` works on the phone in the `load` of a `+page.ts`. It said that `window` is not defined.
- Updated dependencies [cad0e72]
- Updated dependencies [cad0e72]
- Updated dependencies [044d954]
  - sveltynx@0.1.2

## 0.1.1

### Patch Changes

- sveltynx@0.1.1

## 0.1.0

### Minor Changes

- 5a45a8a: `await` in components works on the phone. The phone's build reads `compilerOptions` of `sveltekit()` in `vite.config.js`, so `experimental: { async: true }` there is for the website and the phone. It also takes `runes`, `preserveWhitespace`, `accessors`, `immutable`, `compatibility` and `warningFilter`, and names the options it does not use. A row of a `List` that awaits something waits by itself. An error while a page draws now shows `+error.svelte`, as on the website, and errors reach a `<svelte:boundary>` through `handleError`
- f522d38: Add SwiftUI views on iOS through `@sveltynx/kit/swift-ui`, after Expo UI. A `Host` holds one SwiftUI tree (`HStack`, `VStack`, `Button`, `Menu`, `Toggle`, `TextField`, `GlassEffectContainer` and more), which SwiftUI lays out, sizes and draws together. Views take `modifiers` from `@sveltynx/kit/swift-ui/modifiers`. The copy-in controls and tabs use the iOS system controls with colors from the app theme.
  
  Add `@sveltynx/kit/ui`: `Host`, `Row`, `Column`, `Spacer`, `Text`, `Button`, `Switch`, `Checkbox`, `TextInput` and `NavigationBar`, which are SwiftUI on iOS, Material on Android and HTML on the website. `NavigationBar` is the system's navigation bar on iOS. A SwiftUI view outside a `Host` makes its own.
- 401c4a8: Add `@sveltynx/camera`: the camera in a page, which reads QR codes and barcodes, with the names of `expo-camera`. `media.scanner` in `sveltynx.config.js` chooses what reads the codes on each phone
- afe3a0b: `Button`, `Checkbox`, `Header`, `Progress`, `Segments`, `Select`, `Spinner`, `Switch` and `Tabs` come from `@sveltynx/kit/components`. They are the phone's own controls and take the colors of the app's `src/theme.json` by themselves, so an app writes `<Switch bind:checked label="Wi-Fi" />` and nothing else. `sveltynx add` no longer copies these nine, and a new app starts without them. Files that were copied before keep working. To move, delete them and import the same names from the package: the props are the same.
  
  `@sveltynx/kit/ui` has its views under one name, `ui`: `<ui.Host><ui.Text>`. They are for a tree that SwiftUI and Compose lay out, and their names no longer stand next to the page's `Switch` and `Text` in an editor. `controls.style = 'glass'` and its colors moved to `controls` of `@sveltynx/kit/components`.
- f701d05: Add `sveltynx desktop`, a pre-alpha experiment that opens the app in a Mac or Windows window through Lynxtron, with AppKit and WinUI 3 controls. It is broken in many places and not for real apps.
- d4fb3f6: The phone's own controls, on Android and the website: `@sveltynx/dialogs` for alerts, action sheets, menus and pickers for a day or a time, `Slider` in `@sveltynx/kit/components`, and `DatePicker` and `Menu` for `sveltynx add`
- 15b0a04: Add `Drawer`, a menu that comes from the left and follows the finger, and `start` in `Header` for the button that opens it
- 1ae0825: The first release: one Svelte app for Android, iOS (in the simulator) and the web. SvelteKit's routes are native screens on the phone, and `load`, form actions and cookies use the app's own server. `bun create sveltynx my-app` starts one.
- 2be50b3: Add Jetpack Compose views on Android through `@sveltynx/kit/jetpack-compose`, after Expo UI. A `Host` holds one Compose tree (`Row`, `Column`, `Button`, `Card`, `Switch`, `Slider`, `TextField`, `SearchBar`, `DropdownMenu`, `NavigationBar`, `TopAppBar` and more), which Compose lays out, sizes and draws with Material 3. Views take `modifiers` from `@sveltynx/kit/jetpack-compose/modifiers`. A view outside a `Host` makes its own.
  
  `@sveltynx/kit/ui` is Jetpack Compose on Android, and its `NavigationBar` is Material's top app bar. The copy-in `Switch`, `Checkbox`, `Progress` and `Spinner` use Compose with colors from the app theme. The `native-search-bar` and `native-navigation-bar` elements are gone: use `SearchBar` and `NavigationBar`.
- f05ef14: The home screen. `@sveltynx/quick-actions` puts actions in the menu of the app's icon, from `quickActions` in `sveltynx.config.js` or from the app, as `expo-quick-actions` does, and asks Android to pin a shortcut to the home screen. `@sveltynx/alternate-app-icons` lets the user choose the icon, as `expo-alternate-app-icons` does. The CLI makes every size of the icon from one PNG, on any computer: Android's adaptive icon with a themed shape and an icon for Android 7, iOS 18's dark and tinted looks, and the website's favicon and manifest, whose `shortcuts` are the quick actions. `android.adaptiveIcon` and `ios.icon` take a picture for each part
- 913da30: `invalidate` loads every open screen again that depends on what changed. Before, only the screen on top did, so going back to a list did not show what was just added to it
- 4ce4609: `NavigationBar` on iOS: `transparent` lets the buttons float over the page, as over a map or a photo. A `large` title gets smaller as the page scrolls, `tint` belongs to its own screen, and the page keeps free what UIKit says the bar takes. The bar comes and goes along with its screen, also in a swipe back that is not finished.
- 6349db6: The iPad code was tried on iPadOS 26, and `Tabs` is iPadOS's own floating bar at the top of a wide window there, from iPadOS 18 on. It moves to the bottom while the window gets narrow, and the screens stay as they are. `--safe-top` counts the three buttons of a free window, so no header is under them. `:hover` follows the pointer and an Apple Pencil over the screen.
- 55a4ba3: Add `@sveltynx/maps`, a map in a page with the names of `expo-maps`, on Apple Maps, Google Maps or MapLibre as `maps` in `sveltynx.config.js` chooses for each platform, and `@sveltynx/web-view`, a web page in a page with the names of `react-native-webview`, which only the loaded page can talk to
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
- 5a45a8a: SvelteKit's remote functions work on the phone: `query`, `query.batch`, `command`, `form` and `prerender` in a `*.remote.ts` call your server, and nothing else of the file gets into the app. `query.live` does not work there yet, and says so. On the website, `{...form}` and other spreads on an element keep their attachments
- 7e1ef3c: An app keeps what it shows when its window changes: a `List` fills the space that lower rows leave, and a dock with a mouse, a keyboard or another display does not start an Android app again. A display with another density does start the page again, at the screens that were open, as the sizes on it would be wrong. `sveltynx android` adds what the manifest needs.
- c673da9: Tell TalkBack and VoiceOver what things are and how they are, from `role`, `aria-*` and `alt`. They stay inside open dialogs and menus, and scroll lists
- 7b11104: Add `Shape` to `@sveltynx/kit/components`: an SVG path that stretches to its box, filled or as a line, for charts. Lynx's own `<svg>` draws nothing on x86_64 emulators, and `Icon` has only lines on a square grid
- ae83a15: `Tabs` and `Drawer` are copied into your app with `sveltynx add`, like the other components, so their look is yours to change. In `@sveltynx/kit/components` they are now `TabHost` and `DrawerHost`: they keep the screens, the drag and the back button, and the look is drawn by what you pass. A new app starts with `Tabs`
- b7514cd: `<View>`, `<Text>`, `<Image>` and `<ScrollView>` from `@sveltynx/kit/components` are how a page is written now, in the docs, the template and the components that `sveltynx add` copies. Their props, values and events are typed, so `<View onclick>` or `<Text maxlines>` is an error in the editor and in `bun run check`. The build writes Lynx's element in their place, so they cost the phone nothing, `bind:this` gives the element, and a `<style>` and `class:` reach them. The lowercase elements keep working.
  
  `Image` also takes `blurRadius`, `tintColor`, `autoplay`, `loopCount` and `onstartplay`. On the website, `alt` on an `<image>` now reaches a screen reader.
- 35a9129: Updates without the store. With `updates: true` in the config, installed apps take new pages from the website. `@sveltynx/updates` has the functions of expo-updates. Fonts from a file load on Android and iOS. Released iOS apps show pictures over 20 KB, which they did not before, and `@sveltynx/file-system` can read what came with them
- b581cb2: On the website a page fills the window without `Tabs` too, so `h-full` and `flex-1` work as on the phone. The starter's `app.html` no longer makes SvelteKit warn about `%sveltekit.body%`

### Patch Changes

- ce20521: On Android the page follows the keyboard on every frame, as Compose's `imePadding` does, where it jumped to its new height before. What is at its end moves on top of the keyboard, the focused field stays in sight, a `<scroll-view>` that shows its end keeps showing it, and the tabs stay in place until the keyboard has covered them.
- 2cebd3f: The `ontap` of a `Button` that the system draws gets an event, as its type says. Without it, a `Menu` or an action sheet that opens next to its button did nothing.
- 95cb8ff: `@sveltynx/kit/to-web` exports the transform the website build uses, so a page can compile an example in the browser. The CSS that `sveltynx theme` makes comes from a file without Node's APIs, which the website's theme editor uses too
- 4da8eda: The first `List` that an app shows draws its first row. That row stayed empty when the list had its items from the start. A `Button` with an `icon` shows it on iOS. `<input type="number">` takes a decimal point on the phone, as in a browser, and `inputmode` picks the keyboard there too
- 7935317: In development, the first page of the website that has some element of Lynx no longer loads twice
- 29de31a: A button or menu entry of `NavigationBar` with an `icon` and no `systemImage` shows that icon on iOS too, not its label.
- 8b671fe: The keyboard on iOS behaves as in UIKit's own apps. The page is drawn on under the see-through keyboard, and what is pinned to its end moves in step with it. A finger that drags a list down drags the keyboard down too, and only a tap beside the field closes it, so a page can be scrolled with the keyboard open. The field with the cursor is scrolled into sight.
- 7272c99: On iOS, the label of a filled `ui.Button` has the theme's `primary-foreground`. SwiftUI wrote it white on any `primary`, so it could not be read in a dark theme whose `primary` is nearly white.
- 805c53f: On iOS, a `ghost` button is as high as the other buttons, and all of it takes a tap. It was only as big as its words, 20 points high. SwiftUI's views have the modifier `contentShape`.
- b17d639: On iOS, a `Switch` that is on shows its knob when the theme's `primary` is nearly white, as in the dark colors a new app has. iOS always draws the knob white, so the switch then takes `muted-foreground`.
- 733415a: A row of a `List` with a `<svelte:boundary>` of its own shows its `pending` while it waits. When the list used a row again for another item, it showed the item before until the answer came.
- e2e89d5: GIF and animated WebP pictures play on Android, without native code. Copied-in components use the platform's own controls again by default, and a `Button` no longer gets narrower than its label, which broke the label inside a word on iOS
- a63787a: What has a `z-index` slides in and out with its screen. It stood over both screens as soon as a page opened, and was gone as soon as it closed
- f939e8a: On the website `onscroll` and `onscrollend` of a `<scroll-view>` get `event.detail` with `scrollTop` and the rest, as on the phone. It had none
- 8702667: The packages ship their source maps, with the TypeScript inside, so `bun run dev` no longer prints a "Failed to load source map" error for each Sveltynx file, and stack traces point at the source.
- d917760: `Text` with `maxLines`, and the title of the glass navigation bar, are cut at their last line on Android, with three dots. Lynx sized them for those lines but drew every line.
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
