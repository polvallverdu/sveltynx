# Plan

## Decisions

- **One component for every platform.** Pages are ordinary `+page.svelte` files written with Lynx
  elements. There are no per-platform files.
- **Svelte runs on Lynx's main thread.** Taps update the screen directly and the first screen needs
  no hydration. Slow code blocks Lynx's animations, so heavy work will go through `background()`.
- **Rspack builds native, Vite builds the website.** Lynx's bundle, CSS and bytecode plugins exist
  only for Rspack. SvelteKit exists only for Vite. `package.json` imports (`#lib`) work in both.
- **Only public Svelte APIs.** SvelteKit's private data format stays in one module, with tests.

## Milestones

1. **Repo.** Done. Packages install and build from their tarballs.
2. **Core and build.** Elements, events, CSS and text work. Left: inputs with `bind:value`, error
   overlay, hot reload, TypeScript in components, element types.
3. **Phone check.** First Android emulator numbers are below. Left: a cheap Android phone, an
   iPhone, and animation during a slow handler.
4. **SvelteKit routing.** Read `src/routes`; layouts, params, `load`, `$app/state`,
   `$app/navigation`, `<a href>`, the back button.
5. **Server data.** `fetch` through the background thread, `+page.server.js`, streaming, login.
6. **0.1.** Recycled lists, scaffolder, docs.
7. **Motion.** Transitions, springs, gestures.
8. **App stores.** Native shells, native stack and tabs, safe area, dark mode.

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
