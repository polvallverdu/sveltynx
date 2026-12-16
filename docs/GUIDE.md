# Guide

How to write an app with Sveltynx. If you know SvelteKit, most of it is what you know already. This
page covers what is different on a phone.

## Start

You need Node 24 and, for the phone, [Android Studio](https://developer.android.com/studio) with an
emulator or a phone that has USB debugging on.

```sh
bun create sveltynx my-app
cd my-app
bun install
bun run dev        # the website, and the phone's bundle. Both reload when you save
bun run android    # builds the app, installs it and opens it
bun run check      # looks for mistakes in the types
```

The Android project in `android/` is yours to change. The name, icon and colors it uses come from
`sveltynx.config.js`.

## Elements

```svelte
<script lang="ts">
	let name = $state('');
</script>

<view class="gap-4 p-4">
	<text class="text-xl font-bold">Hello {name || 'you'}</text>
	<input bind:value={name} placeholder="Your name" />
	<button ontap={() => (name = '')}><text>Clear</text></button>
</view>
```

| Write                   | For                                                                      |
| ----------------------- | ------------------------------------------------------------------------ |
| `<view>`                | A box. Its children go from top to bottom unless it says `flex flex-row` |
| `<text>`                | All text. Text outside of one does not show                              |
| `<image src mode>`      | A picture: imported, an address, or `/logo.png` from `static`            |
| `<scroll-view>`         | A part that scrolls. Needs a height and `scroll-orientation`             |
| `<a href>`              | Opens a screen. Other sites open in the browser                          |
| `<button>`, `<form>`    | As on the web                                                            |
| `<input>`, `<textarea>` | Text fields, with `bind:value`. `type` picks the keyboard                |

- `ontap` is a tap on the phone and a click on the website. `oncatchtap` also keeps it from the
  elements around. `onlongpress` is a long press.
- On the phone a page does not scroll by itself. Put what may not fit in a `<scroll-view>`, also when
  it fits your own phone: others are smaller, or turned on their side.

  ```svelte
  <view class="flex h-full flex-col">
  	<Header title="Settings" />
  	<scroll-view scroll-orientation="vertical" class="flex-1">...</scroll-view>
  </view>
  ```

- For a checkbox or a switch use the components below. The phone has only text fields of its own.

### From `@sveltynx/kit/components`

| Component     | For                                                                                 |
| ------------- | ----------------------------------------------------------------------------------- |
| `Tabs`        | The tabs at the bottom. Goes in the outermost layout, around its children           |
| `List`        | A long list. The phone only has elements for the rows in sight. Needs a height      |
| `Icon`        | A line icon. `path` takes what `d` has in sets such as [Lucide](https://lucide.dev) |
| `BackHandler` | While it is on the page, back calls `onback` instead of leaving the screen          |

### Components that become yours

`bunx sveltynx add` lists them, and `bunx sveltynx add Dialog Select` copies two into
`src/lib/components/ui`. From then on they are part of your app, to change as you like. There are
`Button`, `Card`, `Checkbox`, `Dialog`, `Header`, `Input`, `Segments`, `Select`, `Sheet`, `Switch`,
`Textarea` and `Toaster`. For messages, put `<Toaster />` in the outermost layout and call
`toast('Saved')`.

## Styles

Tailwind 3, plain classes and `<style>` all work, with the CSS that
[Lynx has](https://lynxjs.org/api/css/properties.html). Rules in `@media` do nothing on the phone.

Colors are variables in `src/app.css`, under `.light` and `.dark`. A few have a meaning of their own:

| Variable                                                                        | Colors or sizes                              |
| ------------------------------------------------------------------------------- | -------------------------------------------- |
| `--screen-background`, `--screen-color`                                         | Every screen, and its text                   |
| `--tab-bar-background`, `--tab-bar-border`, `--tab-color`, `--tab-active-color` | The tabs                                     |
| `--safe-top`, `--safe-right`, `--safe-bottom`, `--safe-left`                    | The status bar, the notch and the home line  |
| `--screen-bottom`                                                               | The bottom edge, for what covers the tab bar |

## Screens

`src/routes` is SvelteKit's, with its layouts, params, groups and `+error.svelte`. On the phone each
page is a native screen on top of the one before. Those below stay alive, so going back keeps the
scroll and the `$state`. The outermost layout is there once, around all screens.

- `<a href>` and `goto()` open a screen. `goto(url, { replaceState: true })` takes the place of the
  one that is open. `history.back()` goes back.
- Each tab has its own screens. A tap on the tab that is open goes back to its first page.
- `page` from `$app/state` is the screen a component is on. In a module or the outermost layout it is
  the screen on top.
- Links that start with the app's `scheme`, such as `my-app://notes/4`, open that screen, on the tab
  it belongs to. So do links to `server`, once its website [says the app may](https://developer.android.com/training/app-links).

## Data

Sveltynx sends the phone to your own SvelteKit server. `load` in `+page.js` runs on the phone.
`+page.server.js`, `+layout.server.js`, form actions, `+server.js` and `hooks.server.js` run on the
server, for the website and for the phone, with no extra code.

```js
// sveltynx.config.js: where the released app finds the server
export default defineConfig({
	name: "My app",
	id: "com.example.myapp",
	server: "https://example.com",
});
```

- Cookies work, so a login as in the [SvelteKit docs](https://svelte.dev/docs/kit/auth) does too.
  They stay when the app closes.
- `fetch('/api/notes')` goes to that server. Any other address works as well.
- Without a connection, pages that need no server open as usual, and pages the user has seen show what
  the server said last. The others show `+error.svelte` inside their screen, and the rest of the app
  stays.

Keep in mind that the app in the store is older than your server. Do not remove what an installed
app still asks for.

## The phone

```js
import { device, openUrl, theme } from "sveltynx/device";

device.platform; // "android", "ios" or "web"
device.safeArea.top; // pixels under the status bar
device.keyboard; // whether the keyboard is open
theme.current; // "light" or "dark"
theme.choice = "dark"; // or "light", or "system". It is remembered
openUrl("mailto:hi@example.com");
```

`localStorage`, `URL`, `FormData`, `AbortController`, `TextDecoder`, `structuredClone` and the like
work. `document` and `window` are not there, so npm packages that draw on a web page do not run on
the phone.

## Release

```sh
bun run build                      # the website and its server, in build/
bunx sveltynx android --release    # the app, on your phone
```

The release app is signed with a debug key, which is fine for trying it. For the Play Store, set a key of
your own in `android/app/build.gradle.kts` and run `./gradlew bundleRelease` in `android/`.
`version` and `build` are in `sveltynx.config.js`.

## What is missing

- **iOS.** It is not built yet. The components and routes are the same, so an app should need no changes.
- **Camera, notifications and other native modules.** They are part two of the [plan](PLAN.md).
- **`Intl`.** The phone's engine does not have it, so dates and numbers need formatting by hand, or with
  a library that does not use it.
- **`pushState`, remote functions and promises that a server `load` streams.**
- **Keeping `$state` when you save.** The app loads again from the start.
- `display: none` leaves an element's text on the screen on Android. Use `{#if}`.
- `<svg>` draws nothing on x86 emulators. `Icon` works everywhere.
