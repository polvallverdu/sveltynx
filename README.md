# Sveltynx

Svelte on [Lynx](https://lynxjs.org). Write a component once. It becomes native views on iOS and
Android, and a server-rendered page on your SvelteKit website.

```svelte
<script>
	import { Text, View } from '@sveltynx/kit/components';

	let count = $state(0);
</script>

<View class="card" ontap={() => count++}>
	<Text>Tapped {count} times</Text>
</View>
```

**Alpha.** Nothing is published yet. Expect bugs, and changes that break your app between versions. Android, iOS and the website work. iOS runs in the simulator only: no real iPhone has been tried.

**Desktop is pre-alpha and unusable.** It is an experiment that mostly does not work. Do not build anything with it.

## Start an app

```sh
bun create sveltynx my-app
cd my-app
bun install
bun run dev        # the website, and the phone's bundle. Both reload when you save
bun run android    # builds the app, installs it and opens it
```

You get SvelteKit's `src/routes` with each page as a native screen, tabs, dark mode, and `load`, form
actions and cookies that talk to your own SvelteKit server. The [guide](https://sveltynx.polv.dev) has the rest,
and what is missing. [`examples/notes`](examples/notes) is a whole app.

## Packages

| Package             | What it does                                                              |
| ------------------- | ------------------------------------------------------------------------- |
| `sveltynx`          | Runs Svelte on Lynx's main thread                                         |
| `@sveltynx/kit`     | SvelteKit's router and data on the phone, and the elements on the website |
| `@sveltynx/build`   | Rspeedy plugin: builds the phone's bundle                                 |
| `@sveltynx/cli`     | The `sveltynx` command, and the components it copies into an app          |
| `@sveltynx/android` | The Android app around it: screens, tabs, network, icons                  |
| `create-sveltynx`   | Starts a new app                                                          |

## How it works

- **Native.** Svelte's custom renderer calls Lynx's element functions directly, on the main thread.
- **Website.** `<View>` compiles to `<x-view>` and `ontap` to `onclick`, using Lynx's own browser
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

The docs site is in `website/`: `bun run dev` in there opens it.

To try the notes app, run `bun run android` in `examples/notes`. The [plan](docs/PLAN.md) says what
comes next.

Run `bun run changeset` in a pull request that changes a package.

## Release

Every package releases at one version. Merging changesets into `main` keeps a "Version Packages"
pull request open; merging that pull request publishes to npm from GitHub Actions with
[trusted publishing](https://docs.npmjs.com/trusted-publishers), so no npm token is stored
anywhere, and tags the release.

Once, and again when a new package is added, a maintainer logged in to npm runs
`bun run release:setup-npm`. It publishes a 0.0.0 placeholder for each package npm does not have
yet, since npm only lets an existing package trust a workflow, and makes each package trust
`release.yml` in the `npm` environment of this repository. `--dry-run` shows what it would do.
