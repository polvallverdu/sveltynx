# Plan

## Goal

What React Native and Expo are together, for Svelte: native elements, one codebase for iOS, Android
and the web, and everything around it that an app needs.

## Decisions

- **Native elements first.** Apps are written with `<view>`, `<text>` and Sveltynx's own components.
  The website draws those same elements. Sveltynx does not imitate a browser on the phone, so
  libraries that need `document` (bits-ui, and the shadcn-svelte components on it) do not run there.
- **One component for every platform.** Pages are ordinary `+page.svelte` files. There are no
  per-platform files.
- **Svelte runs on Lynx's main thread.** Taps update the screen directly and the first screen needs
  no hydration. Network calls and heavy work go to the background thread, through `background()`.
- **Standard JavaScript APIs, as Expo has.** `URL`, `URLSearchParams`, `fetch`, `TextDecoder` and the
  like are filled in where Lynx lacks them. The DOM is not.
- **Tailwind is the styling story.** Lynx reads CSS, so it needs no NativeWind: the classes come from
  Lynx's own Tailwind 3 preset. See `examples/tailwind`.
- **Rspack builds native, Vite builds the website.** Lynx's bundle, CSS and bytecode plugins exist
  only for Rspack. SvelteKit exists only for Vite. `package.json` imports (`#lib`) work in both.
- **The whole app is one Lynx view.** The router is ours and runs inside it, so layouts and `$state`
  live on between screens, as in SvelteKit. TikTok's Sparkling opens each page as a view of its own,
  which would lose both. Its shells and command line are still the best example to learn from.
- **A working app before native modules.** Only what an app cannot start without is native until then:
  the shell, the back button, safe area, dark mode and links that open the app.
- **Only public Svelte APIs.** SvelteKit's private data format stays in one module, with tests.

## How it should feel

```sh
bun create sveltynx my-app
bun run dev        # website and phone, both reload on save
bun run android    # builds, installs and opens the app
bun run ios
```

```
src/routes/+layout.svelte         tabs or a stack
src/routes/+page.svelte           the home screen
src/routes/posts/[id]/+page.svelte
src/lib/components/Button.svelte  yours to edit
sveltynx.config.js                name, icon, splash screen, app id
```

## Part one: a working app

Each step ends with something to try on the emulator and on the website.

1. **Foundations.** Done: elements, events, CSS, Tailwind, packages, SvelteKit with server rendering.
2. **Writing an app is pleasant.** `input` and `textarea` with `bind:value`, the keyboard, scrolling,
   images, types for elements and events, reload on save, and errors shown on the screen.
   _Done when_ a form can be built without leaving the editor or restarting anything.
3. **It is an app.** `bun create sveltynx`, the commands above, iOS and Android projects, icon, splash
   screen, safe area, dark mode.
   _Done when_ a new project becomes an installed Android app with those commands alone.
4. **It has screens.** `src/routes` on the phone: layouts, params, `<a href>`, `goto`, `$app/state`,
   error pages, stack and tabs with transitions, swipe back, Android's back button, deep links.
   _Done when_ the same routes work on the website and the phone, and going back keeps the scroll.
5. **It has data.** `load`, `fetch` on the background thread, `+page.server.js`, form actions, login,
   the missing standard globals, and what happens offline.
   _Done when_ the phone app signs in to the project's own SvelteKit server.
6. **It looks good.** Button, input, switch, checkbox, tabs, dialog, sheet, toast, select and a
   recycled list, copied into the app as shadcn does, with dark mode and screen reader labels.
7. **The test: a real app.** `examples/notes`: sign in, a long list, a detail screen, a form with
   validation, settings with dark mode. Run on a cheap Android phone and an iPhone, and measured.
   _Done when_ it needs no workaround. Then 0.1 goes out, with docs.

## Part two: native modules

8. **How to write one.** A template in Swift and Kotlin, with types, a website version, and Autolink.
   Proved with haptics and storage.
9. **The common ones.** Secure storage, camera and photos, notifications, location, files, share,
   biometrics.
10. **Native look.** Native stack and tab bar as elements inside the one view, which brings Liquid
    Glass to iOS. Springs and gestures.
11. **Shipping.** Signed store builds, updates without the store, a development app for phones.

## What Expo has, and ours

| Expo                             | Sveltynx                                                | Step |
| -------------------------------- | ------------------------------------------------------- | ---- |
| React Native's `View`, `Text`    | Lynx's elements                                         | 1    |
| NativeWind                       | Tailwind with Lynx's preset                             | 1    |
| Fast Refresh                     | Reload on save, then keeping state                      | 2    |
| `create-expo-app`, prebuild      | `create-sveltynx`, with the native projects in the repo | 3    |
| Expo Router                      | SvelteKit's `src/routes`                                | 4    |
| Standard globals                 | A small set of fills, loaded only when used             | 5    |
| React Native Reusables           | Our components, copied into the app                     | 6    |
| Expo Modules                     | A module template on Lynx's Autolink                    | 8    |
| Expo SDK (camera, notifications) | `@sveltynx/*` packages                                  | 9    |
| Expo Go                          | Lynx Explorer for now, then a development app           | 11   |
| EAS Build and Submit             | Local and CI builds. No hosted service planned          | 11   |

## Risks, and when we will know

- **Transitions and swipe back without native screens (step 4).** If they are not smooth on a cheap
  phone, the native stack moves up from step 10.
- **iOS.** It needs a Mac with Xcode, which this project has not been run on. Step 3 needs one.
- **Keeping state on reload (step 2).** Svelte's hot reload expects a browser. A full reload is the
  fallback.
- **Svelte's renderer API is experimental.** Its version stays pinned, and the tests run before each
  update.

## Parked

- **HTML on native**, on the `html-elements` branch. `<div>`, `<p>`, `<button onclick>` and loose text
  draw as Lynx elements, on Android too. Left there: inputs, links, and tag selectors in CSS files.

## Known problems

- On Android, an element that gets `display: none` after it was drawn leaves its text on the screen
  (Lynx Explorer 4.3.0). That includes Tailwind's `hidden`. `{#if}` works.
- Lynx's Tailwind preset is for Tailwind 3. Tailwind 4 is untested.

## Measurements

`examples/stress`, release build, Lynx Explorer 4.3.0, Pixel 8 emulator (Android 16, x86_64) on a
server CPU, 16 December 2026. A cheap phone will be slower.

| Test                                               | Result                                          |
| -------------------------------------------------- | ----------------------------------------------- |
| Draw 1,000 rows (3,000 elements and their text)    | 140–152 ms                                      |
| Change the selected row, which all 1,000 rows read | 39 ms                                           |
| Reverse 1,000 keyed rows                           | 342 ms                                          |
| Memory while 160,000 rows are made and removed     | 94 MB after the first 20,000, 101 MB at the end |

Times are the main thread's script time, without layout.
