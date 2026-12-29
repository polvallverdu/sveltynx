# create-sveltynx

## 0.5.0

### Patch Changes

- 24f502e: The `AGENTS.md` of a new app says that `gap` needs `flex` on the phone.
- 698a843: On iOS, the question before a sign-in with `openAuthSessionAsync` says the app's `name` from `sveltynx.config.js`. It said "App" before. `CFBundleName` in `ios.infoPlist` gives another one. The next `sveltynx ios` changes the Xcode project of an app that exists, unless its `PRODUCT_NAME` is no longer `App`. Commit that change: the project is a part of the iOS runtime version, so updates made after it are for apps built with it.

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

## 0.3.0

No changes in this release.

## 0.2.1

No changes in this release.

## 0.2.0

No changes in this release.

## 0.1.3

No changes in this release.

## 0.1.2

No changes in this release.

## 0.1.1

No changes in this release.

## 0.1.0

### Minor Changes

- a9920b2: `sveltynx android --store` makes signed files for Google Play, with the key of `sveltynx key`. Release apps leave out code they do not use, and no longer have a library that Google Play refuses
- afe3a0b: `Button`, `Checkbox`, `Header`, `Progress`, `Segments`, `Select`, `Spinner`, `Switch` and `Tabs` come from `@sveltynx/kit/components`. They are the phone's own controls and take the colors of the app's `src/theme.json` by themselves, so an app writes `<Switch bind:checked label="Wi-Fi" />` and nothing else. `sveltynx add` no longer copies these nine, and a new app starts without them. Files that were copied before keep working. To move, delete them and import the same names from the package: the props are the same.
  
  `@sveltynx/kit/ui` has its views under one name, `ui`: `<ui.Host><ui.Text>`. They are for a tree that SwiftUI and Compose lay out, and their names no longer stand next to the page's `Switch` and `Text` in an editor. `controls.style = 'glass'` and its colors moved to `controls` of `@sveltynx/kit/components`.
- 69adae9: `bun create sveltynx` asks, as `sv create` does: where the app goes, its name and id, whether to start with tabs or with one screen, and what to add. The pieces are Tailwind, sign-in, SQLite, a map, notifications, a website that works offline and GitHub Actions, in any combination. Each is an option too, and with `--yes` or without a terminal it asks nothing and makes the same app as before
  
  `sveltynx android --build` builds the app without a phone. `sveltynx theme` and `sveltynx add` know apps without Tailwind
- 1ae0825: The first release: one Svelte app for Android, iOS (in the simulator) and the web. SvelteKit's routes are native screens on the phone, and `load`, form actions and cookies use the app's own server. `bun create sveltynx my-app` starts one.
- f05ef14: The home screen. `@sveltynx/quick-actions` puts actions in the menu of the app's icon, from `quickActions` in `sveltynx.config.js` or from the app, as `expo-quick-actions` does, and asks Android to pin a shortcut to the home screen. `@sveltynx/alternate-app-icons` lets the user choose the icon, as `expo-alternate-app-icons` does. The CLI makes every size of the icon from one PNG, on any computer: Android's adaptive icon with a themed shape and an icon for Android 7, iOS 18's dark and tinted looks, and the website's favicon and manifest, whose `shortcuts` are the quick actions. `android.adaptiveIcon` and `ios.icon` take a picture for each part
- 92d8753: `sveltynx ios --store` makes a signed file for the App Store, with a key of App Store Connect, and checks what Apple would refuse. `--unsigned` does all but the signature, without an Apple account. Apps have a privacy manifest, and their icon is no longer transparent on iOS
- 6bd4703: Languages and regions. `@sveltynx/localization` has the functions of `expo-localization`, as Svelte state. `Intl`, `toLocaleString` and `localeCompare` work on the phone, with its own formatters, and only apps that use them get the code. `languages` in `sveltynx.config.js` lets the user choose the app's language in the phone's settings. Requests send `Accept-Language`. `sveltynx android` adds `android:localeConfig` and the `locale|layoutDirection` config changes to the app's `AndroidManifest.xml` if they are not there.
- 58abb3d: The docs have a page about large screens: tablets, windows that change size, a mouse and a keyboard. What an agent is told no longer says to stay away from `sm:`, `md:` and `hidden`.
- 7e1ef3c: An app keeps what it shows when its window changes: a `List` fills the space that lower rows leave, and a dock with a mouse, a keyboard or another display does not start an Android app again. A display with another density does start the page again, at the screens that were open, as the sizes on it would be wrong. `sveltynx android` adds what the manifest needs.
- ae83a15: `Tabs` and `Drawer` are copied into your app with `sveltynx add`, like the other components, so their look is yours to change. In `@sveltynx/kit/components` they are now `TabHost` and `DrawerHost`: they keep the screens, the drag and the back button, and the look is drawn by what you pass. A new app starts with `Tabs`
- 8b4cb27: A theme in one file. `src/theme.json` has the colors and the radius, `sveltynx theme` writes them to `src/app.css` and Tailwind follows, with the presets `zinc`, `orange` and `blue`. The components have a new look: black and white by default, larger radii, a lighter card in dark mode, and a `Glass` component and a `glass` button. A new app starts with the `zinc` theme
- b7514cd: `<View>`, `<Text>`, `<Image>` and `<ScrollView>` from `@sveltynx/kit/components` are how a page is written now, in the docs, the template and the components that `sveltynx add` copies. Their props, values and events are typed, so `<View onclick>` or `<Text maxlines>` is an error in the editor and in `bun run check`. The build writes Lynx's element in their place, so they cost the phone nothing, `bind:this` gives the element, and a `<style>` and `class:` reach them. The lowercase elements keep working.
  
  `Image` also takes `blurRadius`, `tintColor`, `autoplay`, `loopCount` and `onstartplay`. On the website, `alt` on an `<image>` now reaches a screen reader.

### Patch Changes

- 2d5a244: Docs for AI agents. `@sveltynx/cli` has the docs of its version as markdown, in `docs`. A new app has an `AGENTS.md` with the usual mistakes, how to check the work and where those docs are, and a `CLAUDE.md` that brings it in. `npx skills add polvallverdu/sveltynx` adds the same rules to an app you have. The title of a new app's `README.md` is the app's name again
- 3316eec: The docs have a page about heavy work, which stops scrolling as Svelte runs on the phone's UI thread, and one about the example app Trails. `AGENTS.md` in a new app says it too
- 46b4c7b: A new app's README starts with the app's name, and not with `**NAME**`
- b581cb2: On the website a page fills the window without `Tabs` too, so `h-full` and `flex-1` work as on the phone. The starter's `app.html` no longer makes SvelteKit warn about `%sveltekit.body%`
