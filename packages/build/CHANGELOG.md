# @sveltynx/build

## 0.5.0

### Patch Changes

- 400886e: `import()` works on the phone, also inside packages: what it loads is in the app's own bundle. It was in a separate one before, which the main thread does not get. An app that set `dynamicImportMode` in `lynx.config.js` keeps its own choice, and no longer needs `"eager"`.
- 400886e: `body instanceof ReadableStream`, `Blob` and `File` say `false` on the phone, which has none of them, instead of throwing. Libraries that only ask what a body is, such as oRPC, now work.
- 400886e: `text.normalize("NFD")` works on the phone, and so do the other forms, with the phone's own tables. It threw before. Build the app again with `sveltynx android` or `sveltynx ios`, as the native half does it.
- Updated dependencies [24f502e]
- Updated dependencies [24f502e]
- Updated dependencies [8a802df]
- Updated dependencies [400886e]
- Updated dependencies [698a843]
- Updated dependencies [698a843]
- Updated dependencies [24f502e]
- Updated dependencies [400886e]
- Updated dependencies [8a802df]
- Updated dependencies [24f502e]
- Updated dependencies [400886e]
  - @sveltynx/kit@0.5.0
  - sveltynx@0.5.0

## 0.4.1

### Patch Changes

- Updated dependencies [0853ea9]
- Updated dependencies [7d77455]
  - @sveltynx/kit@0.4.1
  - sveltynx@0.4.1

## 0.4.0

### Patch Changes

- Updated dependencies [f2e0e46]
- Updated dependencies [39d9e56]
  - sveltynx@0.4.0
  - @sveltynx/kit@0.4.0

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
  - @sveltynx/kit@0.3.0
  - sveltynx@0.3.0

## 0.2.1

### Patch Changes

- sveltynx@0.2.1
  - @sveltynx/kit@0.2.1

## 0.2.0

### Patch Changes

- Updated dependencies [be1d773]
  - sveltynx@0.2.0
  - @sveltynx/kit@0.2.0

## 0.1.3

### Patch Changes

- Updated dependencies [7934b56]
  - @sveltynx/kit@0.1.3
  - sveltynx@0.1.3

## 0.1.2

### Patch Changes

- cad0e72: A field with `bind:value` shows what the page made of the text, as in a browser: a line break that `oninput` takes out is gone from the field too.
- 6acad45: Apps with `@sveltejs/adapter-cloudflare` answer the first request in development. It failed with an error 500, as Vite found parts of `@sveltynx/kit` only then
  
  `sveltynx dev` no longer writes over the packages that Vite prepared for the website when it asks SvelteKit what a file of remote functions has
- 30eb9e4: The phone's build runs a `src/env.ts` that imports `building` from `$app/env`, as SvelteKit's docs show it.
- f496bfe: A page with only a `+page.server.ts` or a `+page.ts`, such as one that redirects, is in the app too. It opened the error page.
- 30eb9e4: `redirect()` works on the phone in the `load` of a `+page.ts`. It said that `window` is not defined.
- fc259a1: A text that goes over several lines in a component's file is one text on the phone, as in a browser. The end of each line and the tabs after it showed on the screen.
- Updated dependencies [cad0e72]
- Updated dependencies [6acad45]
- Updated dependencies [044d954]
- Updated dependencies [cad0e72]
- Updated dependencies [044d954]
- Updated dependencies [c144e44]
- Updated dependencies [29c6b09]
- Updated dependencies [f496bfe]
- Updated dependencies [30eb9e4]
- Updated dependencies [044d954]
  - sveltynx@0.1.2
  - @sveltynx/kit@0.1.2

## 0.1.1

### Patch Changes

- 33b7780: An app that uses `crypto` starts on the phone. With the packages from npm it showed an empty screen
- sveltynx@0.1.1
  - @sveltynx/kit@0.1.1

## 0.1.0

### Minor Changes

- 5a45a8a: `await` in components works on the phone. The phone's build reads `compilerOptions` of `sveltekit()` in `vite.config.js`, so `experimental: { async: true }` there is for the website and the phone. It also takes `runes`, `preserveWhitespace`, `accessors`, `immutable`, `compatibility` and `warningFilter`, and names the options it does not use. A row of a `List` that awaits something waits by itself. An error while a page draws now shows `+error.svelte`, as on the website, and errors reach a `<svelte:boundary>` through `handleError`
- 1ac5d5d: Background tasks, as in Expo. Define them in `src/tasks.ts`; the phone runs them without a screen, in an engine of their own. `@sveltynx/task-manager` and `@sveltynx/background-task` are new. `@sveltynx/location` follows the place and geofences while the app is closed, and `@sveltynx/notifications` runs a task when a push arrives
- afe3a0b: `Button`, `Checkbox`, `Header`, `Progress`, `Segments`, `Select`, `Spinner`, `Switch` and `Tabs` come from `@sveltynx/kit/components`. They are the phone's own controls and take the colors of the app's `src/theme.json` by themselves, so an app writes `<Switch bind:checked label="Wi-Fi" />` and nothing else. `sveltynx add` no longer copies these nine, and a new app starts without them. Files that were copied before keep working. To move, delete them and import the same names from the package: the props are the same.
  
  `@sveltynx/kit/ui` has its views under one name, `ui`: `<ui.Host><ui.Text>`. They are for a tree that SwiftUI and Compose lay out, and their names no longer stand next to the page's `Switch` and `Text` in an editor. `controls.style = 'glass'` and its colors moved to `controls` of `@sveltynx/kit/components`.
- 5ec474b: The debug build is a development app, as Expo's development builds. `sveltynx dev` listens on the Wi-Fi and prints a QR code; scanning it, or a `sveltynx-dev://` link, opens the project. The app has a launcher, a developer menu (shake, three fingers, the menu key), a performance bar, an error screen with the lines of source, and says when the project needs native code that the app was built without. `android.inspector` adds Lynx DevTool. `@sveltynx/dev-client` has the functions of `expo-dev-client`. Release builds have none of it.
- 1ae0825: The first release: one Svelte app for Android, iOS (in the simulator) and the web. SvelteKit's routes are native screens on the phone, and `load`, form actions and cookies use the app's own server. `bun create sveltynx my-app` starts one.
- 609027d: Hot reload on the phone: in `sveltynx dev` a changed component or style goes into the running app, and the open screens, what was typed and the state of other components stay. Other changes, and changes the app cannot take, load the app again as before
- 6bd4703: Languages and regions. `@sveltynx/localization` has the functions of `expo-localization`, as Svelte state. `Intl`, `toLocaleString` and `localeCompare` work on the phone, with its own formatters, and only apps that use them get the code. `languages` in `sveltynx.config.js` lets the user choose the app's language in the phone's settings. Requests send `Accept-Language`. `sveltynx android` adds `android:localeConfig` and the `locale|layoutDirection` config changes to the app's `AndroidManifest.xml` if they are not there.
- 07b863f: Rules in `@media` work in the native apps: `min-width`, `max-width`, `orientation` and `prefers-color-scheme`, in a `<style>`, in a CSS file and as `sm:`, `md:`, `lg:` and `max-md:` of Tailwind. They count the width of the app's window as the website does, and follow it while it changes. An app without such rules has the same bundle as before. An element that gets `display: none`, such as `hidden md:flex`, no longer leaves its text on the screen on Android.
- 2c9a086: Native modules, with the functions of Expo's: clipboard, crypto, files, haptics, image picker, local authentication, location, network, notifications, secure storage, sharing and SQLite. `sveltynx/module` is for writing your own in Kotlin and Swift. A package made for `expo-sqlite` gets `@sveltynx/sqlite`, so Drizzle, TanStack DB and Zero work. `WebSocket` and `crypto` are there as globals, and `fetch` sends and gets bytes.
- 5a45a8a: SvelteKit's remote functions work on the phone: `query`, `query.batch`, `command`, `form` and `prerender` in a `*.remote.ts` call your server, and nothing else of the file gets into the app. `query.live` does not work there yet, and says so. On the website, `{...form}` and other spreads on an element keep their attachments
- 589160f: Background tasks have the newer methods of JavaScript too, such as `Array.prototype.at` and `Object.hasOwn`. Without them a task failed as soon as a package used one
- b7514cd: `<View>`, `<Text>`, `<Image>` and `<ScrollView>` from `@sveltynx/kit/components` are how a page is written now, in the docs, the template and the components that `sveltynx add` copies. Their props, values and events are typed, so `<View onclick>` or `<Text maxlines>` is an error in the editor and in `bun run check`. The build writes Lynx's element in their place, so they cost the phone nothing, `bind:this` gives the element, and a `<style>` and `class:` reach them. The lowercase elements keep working.
  
  `Image` also takes `blurRadius`, `tintColor`, `autoplay`, `loopCount` and `onstartplay`. On the website, `alt` on an `<image>` now reaches a screen reader.

### Patch Changes

- 61d4897: `@sveltynx/android` ships the NOTICE for the Android code it adapts, and both NOTICEs give the Apache and MIT licence texts in full.
- 8702667: The packages ship their source maps, with the TypeScript inside, so `bun run dev` no longer prints a "Failed to load source map" error for each Sveltynx file, and stack traces point at the source.
- Updated dependencies [ce20521]
- Updated dependencies [5a45a8a]
- Updated dependencies [1ac5d5d]
- Updated dependencies [f522d38]
- Updated dependencies [2cebd3f]
- Updated dependencies [401c4a8]
- Updated dependencies [589160f]
- Updated dependencies [afe3a0b]
- Updated dependencies [f701d05]
- Updated dependencies [d4fb3f6]
- Updated dependencies [95cb8ff]
- Updated dependencies [15b0a04]
- Updated dependencies [1ae0825]
- Updated dependencies [4da8eda]
- Updated dependencies [7935317]
- Updated dependencies [2be50b3]
- Updated dependencies [b26ce14]
- Updated dependencies [f05ef14]
- Updated dependencies [609027d]
- Updated dependencies [e7654ee]
- Updated dependencies [5f6b541]
- Updated dependencies [913da30]
- Updated dependencies [29de31a]
- Updated dependencies [8b671fe]
- Updated dependencies [7272c99]
- Updated dependencies [805c53f]
- Updated dependencies [b17d639]
- Updated dependencies [4ce4609]
- Updated dependencies [6349db6]
- Updated dependencies [6bd4703]
- Updated dependencies [733415a]
- Updated dependencies [55a4ba3]
- Updated dependencies [32f265f]
- Updated dependencies [8acc79a]
- Updated dependencies [bb3d1d6]
- Updated dependencies [e2e89d5]
- Updated dependencies [f81a0c0]
- Updated dependencies [2c9a086]
- Updated dependencies [0824053]
- Updated dependencies [5bf2fcd]
- Updated dependencies [5a45a8a]
- Updated dependencies [7e1ef3c]
- Updated dependencies [c673da9]
- Updated dependencies [a63787a]
- Updated dependencies [f939e8a]
- Updated dependencies [7b11104]
- Updated dependencies [f42f6a5]
- Updated dependencies [8702667]
- Updated dependencies [e1ed9a3]
- Updated dependencies [ae83a15]
- Updated dependencies [589160f]
- Updated dependencies [8a71bbd]
- Updated dependencies [d917760]
- Updated dependencies [b7514cd]
- Updated dependencies [f2a4cba]
- Updated dependencies [35a9129]
- Updated dependencies [b581cb2]
- Updated dependencies [7d37940]
  - @sveltynx/kit@0.1.0
  - sveltynx@0.1.0
