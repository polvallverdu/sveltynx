# Plan

## Goal

What React Native and Expo are together, for Svelte: native elements, one codebase for iOS, Android
and the web, and everything around it that an app needs.

## Decisions

- **Native elements first.** Apps are written with `<View>`, `<Text>` and Sveltynx's own components.
  The website draws those same elements. Sveltynx does not imitate a browser on the phone, so
  libraries that need `document` (bits-ui, and the shadcn-svelte components on it) do not run there.
- **One component for every platform.** Pages are ordinary `+page.svelte` files. There are no
  per-platform files.
- **Svelte runs on Lynx's main thread.** Taps update the screen directly and the first screen needs
  no hydration. Network calls leave it through a small bridge on the background thread. Moving an app's
  own heavy work there, with a `background()`, is not built yet.
- **Standard JavaScript APIs, as Expo has.** `URL`, `URLSearchParams`, `fetch`, `TextDecoder` and the
  like are filled in where Lynx lacks them. The DOM is not.
- **Tailwind is the styling story.** Lynx reads CSS, so it needs no NativeWind: the classes come from
  Lynx's own Tailwind 3 preset. See `examples/tailwind`.
- **Rspack builds native, Vite builds the website.** Lynx's bundle, CSS and bytecode plugins exist
  only for Rspack. SvelteKit exists only for Vite. `package.json` imports (`#lib`) work in both.
- **SvelteKit names the screens, the phone moves between them.** `src/routes`, `load` and `goto` say
  which screen to show. On the website SvelteKit's own router does the rest. On the phone it never
  runs: each screen is a real one, in a `UINavigationController` on iOS and a `Fragment` on Android,
  as Expo Router does with React Native Screens. Swipe back, predictive back and the transitions are
  then the system's.
- **The whole app is one Lynx view.** The native screens are elements inside it, so layouts and
  `$state` live on between them. TikTok's Sparkling opens each page as a Lynx view of its own, which
  would lose both. Its shells and command line are still the best example to learn from.
- **A working app before native modules.** Only what an app cannot start without is native until then:
  the shell, the screens and tabs, safe area, dark mode and links that open the app.
- **Only public Svelte APIs.** SvelteKit's private data format stays in one module, with tests.

## How it should feel

```sh
bun create sveltynx my-app
bun run dev        # website and phone, both reload on save
bun run android    # builds, installs and opens the app
bun run ios        # the same, in the iOS Simulator (a Mac with Xcode)
```

```
src/routes/+layout.svelte         tabs or a stack
src/routes/+page.svelte           the home screen
src/routes/posts/[id]/+page.svelte
src/lib/components/Button.svelte  yours to edit
sveltynx.config.js                name, icon, splash screen, app id
```

## Part one: a working app

**Done on Android, iOS (in the simulator) and the website.**

1. **Foundations.** Done: elements, events, CSS, Tailwind, packages, SvelteKit with server rendering.
2. **Writing an app is pleasant.** Done: fields with `bind:value`, the keyboard, scrolling, images,
   types, hot reload of components and styles, and errors on the phone's screen with the line they came from.
3. **It is an app.** Done: `bun create sveltynx`, the commands, the Android project, icon, splash
   screen, safe area, dark mode.
4. **It has screens.** Done: `src/routes` on native screens, with layouts, params, error pages, tabs,
   links from outside, predictive back, and screens that come back after Android closed the app.
5. **It has data.** Done: `load`, `fetch`, `+page.server.js`, form actions, login, the missing standard
   globals, and what the server said last when there is no connection.
6. **It looks good.** Done: the phone's controls in the package, components copied into the app, and a recycled list.
7. **The test: a real app.** Done: the first notes app, with the measurements below. `examples/notes` is a new one since, and the components of the first are in `examples/gallery`. 0.1 is ready to go
   out, and not published.

Left from this part:

- iOS on a real iPhone, signing, and universal links. Apps build for real iPhones, but only the
  simulator has run one.
- A cheap Android phone. All measurements are from an emulator.
- Dates and numbers: the phone's engine has no `Intl`.
- `pushState`, remote functions and promises that a server `load` streams.
- Keeping `$state` when a plain module changes. Components and styles keep it.

## Part two: native modules

8. **How to write one.** A template in Swift and Kotlin, with types, a website version, and Autolink.
   Proved with haptics and storage.
9. **The common ones.** Secure storage, camera and photos, notifications, location, files, share,
   biometrics.
10. **Native look.** Liquid Glass as an element, native menus and sheets, springs and gestures.
11. **Shipping.** Signed store builds, updates without the store, a development app for phones.

## Later

- **Apple Vision Pro.** Try the examples in its simulator, as iPad apps in a flat window, and fix what
  breaks. Let `<ImmersiveVideo>` on the website use the immersive playback of Safari on visionOS. An
  immersive space inside the app waits for Lynx to build for visionOS.

## What Expo has, and ours

| Expo                             | Sveltynx                                                | Step |
| -------------------------------- | ------------------------------------------------------- | ---- |
| React Native's `View`, `Text`    | Lynx's elements                                         | 1    |
| NativeWind                       | Tailwind with Lynx's preset                             | 1    |
| Fast Refresh                     | Hot reload of components and styles                     | 2    |
| `create-expo-app`, prebuild      | `create-sveltynx`, with the native projects in the repo | 3    |
| Expo Router                      | `src/routes`, on native screens                         | 4    |
| Standard globals                 | A small set of fills, loaded only when used             | 5    |
| React Native Reusables           | Our components, copied into the app                     | 6    |
| Expo Modules                     | A module template on Lynx's Autolink                    | 8    |
| Expo SDK (camera, notifications) | `@sveltynx/*` packages                                  | 9    |
| Expo Go                          | Lynx Explorer for now, then a development app           | 11   |
| EAS Build and Submit             | Local and CI builds. No hosted service planned          | 11   |

## Risks, and when we will know

- **Native screens inside one Lynx view (step 4).** Answered for Android and iOS: it works, tabs too.
- **Smoothness on a real phone.** The emulator draws without a graphics card, so it cannot tell.
- **iOS on a device.** Everything was run in the iOS Simulator (iOS 17.0 and 26.5). Release builds
  for real iPhones compile and pass our checks. Signing, universal links and a real iPhone are
  untried. Apple may want a signature on SDWebImage, which Lynx brings without one. Lynx 4.3.0 comes from Swift Package Manager, as
  CocoaPods has only 4.0.3.
- **Keeping state on reload.** Answered: Rspack's hot update runs on the main thread, and components
  and styles go into the running app. Other modules load it again.
- **Svelte's renderer API is experimental.** Its version stays pinned, and the tests run before each
  update.

## Parked

- **HTML on native**, on the `html-elements` branch. `<div>`, `<p>`, `<button onclick>` and loose text
  draw as Lynx elements, on Android too. Left there: inputs, links, and tag selectors in CSS files.

## Known problems

- Lynx's own `<svg>` library has no build for x86_64 emulators, so it draws nothing there. `Icon` is
  an element of ours and works everywhere.
- Moving APNG pictures have not been tried on Android.
- Lynx's Tailwind preset is for Tailwind 3. Tailwind 4 is untested.

## Measurements

The first notes app, now `examples/gallery` without its login, release build, Pixel 8 emulator (Android 16, x86_64, no graphics card) on a server
CPU, 16 December 2026. The list has 1,000 notes.

| Test                                            | Result                                            |
| ----------------------------------------------- | ------------------------------------------------- |
| Cold start, as Android reports it, 6 times      | 723–871 ms                                        |
| Memory at the start, after 20 flings, after 80  | 49, 66 and 69 MB                                  |
| Main thread's work per frame during a fling     | half under 5.2 ms, 90% under 11.7, 99% under 24.1 |
| One new row                                     | about 0.7 ms in Svelte and 1.4 ms in Lynx         |
| The phone's bundle, for notes and for a new app | 273 and 239 kB                                    |
| The release APK, for four kinds of processor    | 47.8 MB                                           |

A 60 Hz screen gives each frame 16.7 ms, so a few frames in a fast fling come late. Android's own
Settings app takes 0.3, 0.6 and 10.3 ms in the same test. A store sends a phone only its own kind of
processor, which is smaller than the whole APK.

`examples/stress`, release build, Lynx Explorer 4.3.0, Pixel 8 emulator (Android 16, x86_64) on a
server CPU, 16 December 2026. A cheap phone will be slower.

| Test                                               | Result                                          |
| -------------------------------------------------- | ----------------------------------------------- |
| Draw 1,000 rows (3,000 elements and their text)    | 140–152 ms                                      |
| Change the selected row, which all 1,000 rows read | 39 ms                                           |
| Reverse 1,000 keyed rows                           | 342 ms                                          |
| Memory while 160,000 rows are made and removed     | 94 MB after the first 20,000, 101 MB at the end |

Times are the main thread's script time, without layout.

`examples/screens`, debug build, same emulator. A screen has about 50 elements.

| Test                                                  | Result                                 |
| ----------------------------------------------------- | -------------------------------------- |
| Memory while a screen is opened and closed 180 times  | 76 MB after 37 times, 82 MB at the end |
| Main thread's work per frame while a screen slides in | 0.6 ms                                 |
