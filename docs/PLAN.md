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
- **Only public Svelte APIs.** SvelteKit's private data format stays in one module, with tests.

## What Expo has, and ours

| Expo                             | Sveltynx                                                        |
| -------------------------------- | --------------------------------------------------------------- |
| React Native's `View`, `Text`    | Lynx's elements. Done                                           |
| NativeWind                       | Tailwind with Lynx's preset. Works                              |
| Expo Router                      | SvelteKit's `src/routes`, with native stacks and tabs           |
| Standard globals                 | A small set of fills, loaded only when used                     |
| React Native Reusables           | Our own components with shadcn's look, copied into the app      |
| Expo SDK (camera, notifications) | `@sveltynx/*` packages, found by Lynx's Autolink                |
| `create-expo-app`, prebuild      | `create-sveltynx` and native shells. Look at TikTok's Sparkling |
| Expo Go                          | Lynx Explorer for now, then a development app                   |
| EAS                              | Not planned. Builds run locally or in the app's own CI          |

## Milestones

1. **Repo.** Done. Packages install and build from their tarballs.
2. **Core and build.** Elements, events, CSS, text, Tailwind and rune modules work. Left: inputs with
   `bind:value`, error overlay, hot reload, TypeScript checks, element types.
3. **Background thread and standard globals.** `background()`, `fetch`, `URL` and the rest.
4. **Phone check.** First Android emulator numbers are below. Left: a cheap Android phone, an
   iPhone, and animation during a slow handler.
5. **Routing.** Read `src/routes`; layouts, params, `load`, `$app/state`, `$app/navigation`, native
   stack and tabs, the back button. Then server data, streaming and login.
6. **App shell.** Scaffolder, iOS and Android projects, safe area, dark mode.
7. **0.1.** Components (button, input, switch, tabs, dialog, sheet), recycled lists, docs.
8. **Device packages.** Storage, haptics, camera, notifications.
9. **Motion.** Transitions, springs, gestures.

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
