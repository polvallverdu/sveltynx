<p align="center">
  <img src="website/src/assets/brand/mark.svg" width="72" alt="" />
</p>

<h1 align="center">Sveltynx</h1>

<p align="center"><b>One Svelte app for iOS, Android and the web.</b><br />Write <code>+page.svelte</code> once. Phones draw it with native views, through <a href="https://lynxjs.org">Lynx</a>.<br />On the web it is your SvelteKit site.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/sveltynx"><img alt="npm" src="https://img.shields.io/npm/v/sveltynx?style=flat-square&color=cb3837&logo=npm" /></a>
  <img alt="Alpha" src="https://img.shields.io/badge/status-alpha-f97316?style=flat-square" />
  <img alt="Svelte 5" src="https://img.shields.io/badge/Svelte-5-ff3e00?style=flat-square&logo=svelte&logoColor=white" />
  <img alt="Android" src="https://img.shields.io/badge/Android-3ddc84?style=flat-square&logo=android&logoColor=white" />
  <img alt="iOS" src="https://img.shields.io/badge/iOS-000000?style=flat-square&logo=apple&logoColor=white" />
  <img alt="Web" src="https://img.shields.io/badge/Web-SvelteKit-ff3e00?style=flat-square&logo=svelte&logoColor=white" />
  <img alt="Written in TypeScript" src="https://img.shields.io/badge/TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-555?style=flat-square" />
</p>

<p align="center">
  <a href="https://sveltynx.polv.dev/start/introduction/">Guide</a> ·
  <a href="https://sveltynx.polv.dev/playground/">Playground</a> ·
  <a href="https://github.com/polvallverdu/sveltynx/tree/main/examples/trails">Example app</a> ·
  <a href="https://sveltynx-trails.polv.dev">Try it in your browser</a> ·
  <a href="https://sveltynx.polv.dev/reference/what-is-missing/">What is missing</a>
</p>

<img src=".github/readme/hero.webp" alt="The hiking app Trails on an Android phone, in a browser and on an iPhone, doing the same: scrolling through hikes, opening one, and following its route on a map with a slider." />

<p align="center"><sub>One codebase: <a href="https://github.com/polvallverdu/sveltynx/tree/main/examples/trails">Trails</a> on an Android emulator, in Chrome and in the iOS Simulator.</sub></p>

> [!WARNING]
> **Sveltynx is an alpha.** Expect bugs, and changes that break your app between versions. One Android phone has run it, and no real iPhone.
> **Desktop is pre-alpha and unusable.** Do not build anything with it.

## This is a screen

```svelte
<!-- src/routes/+page.svelte -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { Button, Header, Switch, Text, View } from '@sveltynx/kit/components';

	let { data } = $props(); // from your own +page.server.ts
	let miles = $state(false);
	const distance = $derived(miles ? `${(data.km / 1.609).toFixed(1)} mi` : `${data.km} km`);
</script>

<View class="flex h-full flex-col bg-background">
	<Header title="Today" />
	<View class="flex flex-col gap-4 p-4">
		<Text class="text-5xl text-foreground">{distance}</Text>
		<Switch bind:checked={miles} label="Use miles" />
		<Button ontap={() => goto('/record')}>Start a hike</Button>
	</View>
</View>
```

On iOS the switch is SwiftUI's and the bar is UIKit's. On Android both are Material 3. In the browser it is a page your server renders. The colors are your `theme.json`.

<img src=".github/readme/native.webp" alt="Four phones. The same page of controls on iOS with Liquid Glass and on Android with Material 3, and Trails recording a hike on both." />

<p align="center"><sub>The same files on iOS and Android. Left: the phone's own controls. Right: a native map, while Trails records a simulated hike.</sub></p>

## What you get

|                              |                                                                                                                                                                   |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Native views**             | Svelte's renderer calls Lynx's element functions on the main thread. There is no browser and no `document` on the phone.                                          |
| **Your SvelteKit app**       | `src/routes` become native screens with the system's back gesture. `load`, form actions and cookies talk to your own SvelteKit server.                            |
| **The phone's own controls** | Buttons, switches, bars, tabs, menus and pickers, in your colors, with one import and typed props.                                                                |
| **45 native modules**        | Camera, maps, video, sound, notifications, location, SQLite, widgets, Live Activities, purchases and more, with Expo's names. An app gets only those it installs. |
| **Fast feedback**            | Hot reload on the phone and the website at once, and updates to released apps without a store.                                                                    |
| **Made for AI agents too**   | The docs come inside the packages, as markdown, with rules for agents in each new app.                                                                            |

## Start an app

```sh
bun create sveltynx my-app
cd my-app
bun install
bun run dev        # the website, and the phone's bundle. Both reload when you save
bun run android    # builds the app, installs it and opens it
bun run ios        # the same, in the iOS Simulator, on a Mac
```

Then read [your first screen](https://sveltynx.polv.dev/start/your-first-screen/), or try it in the [playground](https://sveltynx.polv.dev/playground/) without installing anything.

## Packages

| Package                                                                  | What it does                                                                            |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| [`sveltynx`](packages/core)                                              | Runs Svelte on Lynx's main thread                                                       |
| [`@sveltynx/kit`](packages/kit)                                          | SvelteKit's router and data on the phone, the controls, and the elements on the website |
| [`@sveltynx/build`](packages/build)                                      | Rspeedy plugin: builds the phone's bundle                                               |
| [`@sveltynx/cli`](packages/cli)                                          | The `sveltynx` command, and the components it copies into an app                        |
| [`@sveltynx/android`](packages/android), [`@sveltynx/ios`](packages/ios) | The native apps around it: screens, tabs, network, icons                                |
| [`create-sveltynx`](packages/create)                                     | Starts a new app                                                                        |
| [`modules/*`](modules)                                                   | The native modules, each a package of its own                                           |

## Help out

[CONTRIBUTING.md](CONTRIBUTING.md) says how to build and test it, and the [plan](docs/PLAN.md) what comes next.

[MIT](LICENSE)
