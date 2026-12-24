<p align="center">
  <img src="https://raw.githubusercontent.com/polvallverdu/sveltynx/main/website/public/favicon.png" width="72" alt="" />
</p>

<h1 align="center">sveltynx</h1>

<p align="center"><b>One Svelte app for iOS, Android and the web.</b><br />Write <code>+page.svelte</code> once. Phones draw it with native views, through <a href="https://lynxjs.org">Lynx</a>.<br />On the web it is your SvelteKit site.</p>

<p align="center">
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
  <a href="https://sveltynx.polv.dev/reference/what-is-missing/">What is missing</a>
</p>

<img src="https://raw.githubusercontent.com/polvallverdu/sveltynx/main/.github/readme/hero.webp" alt="The hiking app Trails on an Android phone, in a browser and on an iPhone, doing the same: scrolling through hikes, opening one, and following its route on a map with a slider." />

<p align="center"><sub>One codebase: <a href="https://github.com/polvallverdu/sveltynx/tree/main/examples/trails">Trails</a> on an Android emulator, in Chrome and in the iOS Simulator.</sub></p>

**Alpha:** expect bugs, and changes that break your app between versions.

The package that runs Svelte on Lynx's main thread. An app also needs [`@sveltynx/kit`](https://www.npmjs.com/package/@sveltynx/kit), and `create-sveltynx` sets up both.

```sh
bun create sveltynx my-app
cd my-app
bun install
bun run dev        # the website, and the phone's bundle. Both reload when you save
bun run android    # builds the app, installs it and opens it
bun run ios        # the same, in the iOS Simulator, on a Mac
```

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

Read the [guide](https://sveltynx.polv.dev), or try it in the [playground](https://sveltynx.polv.dev/playground/).
