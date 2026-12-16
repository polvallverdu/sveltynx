# Sveltynx

Svelte on [Lynx](https://lynxjs.org). Write a component once. It becomes native views on iOS and
Android, and a server-rendered page on your SvelteKit website.

```svelte
<script>
	let count = $state(0);
</script>

<view class="card" ontap={() => count++}>
	<text>Tapped {count} times</text>
</view>
```

**Early development.** Nothing is published yet. Routes, `fetch` and recycled lists don't exist on
native yet. iOS has not been tested.

## Packages

| Package           | What it does                                                  |
| ----------------- | ------------------------------------------------------------- |
| `sveltynx`        | Runs Svelte on Lynx's main thread                             |
| `@sveltynx/build` | Rspeedy plugin: builds the native bundle                      |
| `@sveltynx/kit`   | Vite plugin: draws the same components on a SvelteKit website |

## How it works

- **Native.** Svelte's custom renderer calls Lynx's element functions directly, on the main thread.
- **Website.** `<view>` compiles to `<x-view>` and `ontap` to `onclick`, using Lynx's own browser
  elements. After that it is an ordinary SvelteKit page. HTML components are left alone.

## Work on it

Needs Bun 1.4 and Node 24.

```sh
bun install
bun run build
bun run check        # format, lint, types
bun run test         # unit tests
bun run test:e2e     # builds the examples and drives both in Chrome
```

To see `examples/hello`: `bun run dev:web` for the website, `bun run dev:lynx` for
[Lynx Explorer](https://lynxjs.org/guide/start/quick-start.html).

Run `bun run changeset` in a pull request that changes a package.
