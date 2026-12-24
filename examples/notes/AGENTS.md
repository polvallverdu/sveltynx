# Notes

One app for Android, iOS and the web, made with Sveltynx: a SvelteKit app in `src/routes`, where each
page is a native screen on the phone. Svelte draws native views there through Lynx: there is no
browser and no DOM. Your training data does not have Sveltynx, so read its docs before you guess.

## Docs

`node_modules/@sveltynx/cli/docs/README.md` lists every page, as markdown, for the installed version.
Read the page of what you are about to use: elements, a component, a native module, a command. Without
that folder, use https://sveltynx.polv.dev/llms.txt.

## Mistakes to avoid

| Not this                                                                                                                       | Write this                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<div>`, `<p>`, `<span>`, `<h1>`, `<img>`                                                                                      | `<View>`, `<Text>`, `<Image>` from `@sveltynx/kit/components`. The only HTML elements are `<a href>`, `<button>`, `<form>`, `<input>` and `<textarea>`                                                                                                         |
| `<View>Hi</View>`, `<button>Save</button>`                                                                                     | `<View><Text>Hi</Text></View>`, `<button><Text>Save</Text></button>`. The same in an `<a>`. Loose text is an error on the phone                                                                                                                                |
| `onclick`                                                                                                                      | `ontap`. `onclick` works on the website only. `check` finds it on a `<View>`, and not on a `<button>`                                                                                                                                                          |
| A page or a `<div class="overflow-auto">` that scrolls                                                                         | `<View class="flex h-full flex-col">` with `<ScrollView class="flex-1">` in it. For long lists, `List` from `@sveltynx/kit/components`                                                                                                                         |
| `padding-top: var(--safe-top)` inside a `<ScrollView>`, which scrolls away                                                     | `Header` above it, or a strip with `height: var(--safe-top)` over it, as in the docs' "Under the status bar"                                                                                                                                                   |
| `document`, `window`, `<svelte:window>`, `bind:clientWidth`, and packages that need the DOM, such as bits-ui and shadcn-svelte | `device`, `theme`, `openUrl` and `openSettings` from `sveltynx/device`. Components come from `@sveltynx/kit/components`, and more from `bunx sveltynx add`                                                                                                     |
| `transition:`, `in:`, `out:`, `animate:`, `{@html}`                                                                            | CSS `transition` and `@keyframes`, `{#if}`, and `<Text>`                                                                                                                                                                                                       |
| `<select>`, `<input type="checkbox">`, `bind:checked` on an input                                                              | `Select`, `Checkbox` and `Switch` from `@sveltynx/kit/components`: `<Switch bind:checked label="Wi-Fi" />`                                                                                                                                                     |
| A top bar, a tab bar, a button or a switch drawn by hand                                                                       | `Header`, `Tabs`, `Button`, `Switch`, `Checkbox`, `Segments`, `Select`, `Progress` and `Spinner` from `@sveltynx/kit/components`. They are the phone's own controls and take the colors of `src/theme.json` by themselves. `native={false}` draws one with CSS |
| `swiftUI.Host`, `compose.Host` or a color passed to a control                                                                  | The same controls. `@sveltynx/kit/ui`, `/swift-ui` and `/jetpack-compose` are for a whole tree of the system's views                                                                                                                                           |
| `react-native`, `expo-camera`                                                                                                  | `@sveltynx/camera` and so on, with Expo's function names. Expo's hooks are classes. After `bun add` of one with native code, run `bun run android` or `bun run ios` again                                                                                      |
| `$lib/x`, `$app/environment`, `$env/...`                                                                                       | `#lib/x.ts` with the file's extension, `$app/env`, and `src/env.ts` with `$app/env/private`                                                                                                                                                                    |
| `bg-primary/50`, `oklch()`                                                                                                     | A color of its own in `src/theme.json`, `#rrggbb`. Then run `bunx sveltynx theme`                                                                                                                                                                              |
| Another page for tablets, or a width measured by hand                                                                          | `sm:`, `md:` and `lg:`, which work on the phone too, and `device.window.width` from `sveltynx/device`. Read `guides/large-screens.md`                                                                                                                          |
| `Page.android.svelte`, two versions of a page                                                                                  | One `+page.svelte`, and `device.platform` where they differ                                                                                                                                                                                                    |

`<View>` puts its children from top to bottom. For a row, write `flex flex-row`. Its props are camelCase:
`<Text maxLines={2}>`, `<ScrollView orientation="horizontal">`. Older code has Lynx's own `<view>`,
`<text>`, `<image>` and `<scroll-view>`. They work too, but nothing checks their attributes. Do not write
new ones.

## Check your work

```sh
bun run check    # types: wrong props, values and events of the components too
bun run build    # the phone's bundle and the website. It finds what check does not, such as transition:
grep -rnE '<(div|p|span|h[1-6]|img|ul|li|section|label)[ >]|onclick' src --include='*.svelte'
```

`check` knows every prop and event of the components. Neither it nor `build` finds HTML elements, loose
text or `onclick` on a `<button>`, and the website hides them:
it draws them all. So the `grep` must find nothing, and a page that looks right in a browser is not
proof for the phone. `bun run android` (an emulator or a phone) and `bun run ios` (a Mac) show the app.
