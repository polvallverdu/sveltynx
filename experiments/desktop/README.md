# Sveltynx on Lynxtron

Tested Lynxtron 0.0.34 on Apple Silicon macOS with Node 24 and Bun 1.4.2. The host loads the ordinary rspeedy bundles into a `LynxWindow`. Lynx's Clay engine draws the content. The macOS window and menu are native, while the controls, layout and interaction still feel like the phone app.

This page records the original spike. See the [desktop host README](../../packages/desktop/README.md) for the current macOS port and `sveltynx desktop` instructions.

## Run from the repository root

```sh
bun install --frozen-lockfile
bun run build
bun run --cwd examples/hello build
npm --prefix experiments/desktop ci
npm --prefix experiments/desktop start
```

For Notes, build the bundle and server. Keep the server running in a separate terminal.

```sh
bun run --cwd examples/notes build
(cd examples/notes && HOST=127.0.0.1 PORT=4173 ORIGIN=http://127.0.0.1:4173 node build)
```

```sh
npm --prefix experiments/desktop start -- --notes
```

In Notes, use **Sveltynx → Toggle light/dark** or **Open Components**. Append `--check-menu` or `--check-menu=components` to invoke the corresponding registered menu callback after three seconds. Append `--components` to open the gallery via the initial deep link. Set `SVELTYNX_DESKTOP_DEVTOOL=1` on the start command to inspect or capture the page using `npx agent-lynx`. Quit the app and stop the server when finished.

## Observed

| Area | Result |
| --- | --- |
| Main-thread Svelte | Hello rendered, and taps changed the counter, derived value, conditional content and keyed item order. DevTool confirmed `renderPage` in the main-thread VM. |
| Input and lists | Sample text appeared in Notes’ name field. A temporary Hello fixture with 30 rows using the kit’s native `List` rendered rows 16–21 after `scrollToPosition`. |
| Scrolling | The gallery scrolled programmatically and with a synthetic Lynx DevTool wheel event. Clay drew a scrollbar when explicitly enabled. Physical wheel and trackpad input still need a hands-on check. |
| Routes and HTTP | SvelteKit loaded the Notes sign-in page via the root server redirect. The native menu opened the gallery from that running page using the router's deep-link global props. Guest server loads worked through the preload. Authenticated API requests and form submissions were not tested. |
| Pictures and Tailwind | The bundled Notes PNG and Tailwind layout, sizing and dark colors rendered. Remote pictures were not tested. |
| Menu | The registered native menu callback called `setGlobalProps`. The main-thread Svelte page switched from light to dark through Sveltynx’s existing shell listener. |
| Phone APIs | Defaulting to Android caused the gallery to fail on a missing `SveltynxModules` lookup. Sending `platform: "desktop"` selected the portable UI. The spike supplies no AppKit controls or desktop implementations of the phone modules. |

A direct background-thread `lynx.fetch` call stayed pending against the same listening Notes server. The phone hosts install their own HTTP services. The desktop preload uses Node fetch for loopback Notes only and returns a plain response through the existing background-to-main bridge. It has no cookie jar or mobile upload, caching or redirect parity.

### macOS scrollbar

At the same 500 px offset, the Notes gallery showed no thumb with `showsScrollBar` omitted or set to `false`. Setting `showsScrollBar={true}` drew an overlay thumb that faded at rest. Adding `scroll-bar-auto-hide={false}` kept it visible after three seconds. To reproduce, add those two props to the gallery's outer `ScrollView`, rebuild Notes, and launch it with `--notes --components`. This comparison predates the desktop kit default, which now enables the scrollbar. The AppKit host reads the macOS scroller style at launch.

The synthetic wheel event moved the gallery heading from y=28 to y=−12. macOS denied native event posting in the test session, so physical mouse and trackpad behavior and the macOS **Show scroll bars** preference remain unverified.

### Startup samples

| Bundle | Launcher entry to window shown | Lynxtron process RSS at show |
| --- | ---: | ---: |
| Hello | 117 ms | 150 MiB |
| Notes sign-in | 150 ms | 131 MiB |

Single samples with DevTool enabled. The clock starts in the launcher and ends at `show()` from `ready-to-show`, before Notes necessarily finishes fetching its first route. RSS includes the whole Lynxtron process. In a separate Notes run with the gallery open, settled process RSS was 232 MiB.

Screenshots: [Hello](screenshots/hello.jpeg), [Notes light](screenshots/notes.jpeg), [Notes dark with input](screenshots/notes-dark.jpeg), [gallery](screenshots/components.jpeg), [scrolled gallery](screenshots/components-scrolled.jpeg), [temporary List fixture](screenshots/native-list.jpeg). DevTool captures the Lynx viewport without the menu bar.

## AppKit components (`@sveltynx/kit/app-kit`)

A Mac component set sits beside `swift-ui` and `jetpack-compose`. `packages/desktop/macos/appkit-controls.mm` and `appkit-window.mm` register the native elements. On desktop, the universal `@sveltynx/kit/ui` components route to them:

| Universal | AppKit |
| --- | --- |
| `Button` | `NSButton` (filled → prominent, outlined → push, text → borderless) |
| `TextInput`, `Switch`, `Checkbox` | `NSTextField`, `NSSwitch`, checkbox `NSButton` |
| `Picker` | `NSSegmentedControl`, or `NSPopUpButton` for the menu style |
| `Slider`, `Menu` | `NSSlider`, pull-down `NSPopUpButton` |
| `TabBar` | Segmented tab group centred in the window toolbar, as SwiftUI's `TabView` does on Mac |
| `NavigationBar` | Toolbar title and items. A page's bar covers the app's and restores it when the page leaves. |

`AppKit.Sidebar` puts a source-list `NSOutlineView` in the sidebar item of an `NSSplitViewController`. It has a toggle button and a tracking separator in a unified `NSToolbar`. Notes uses it for app navigation, and `AppKit.Toolbar` holds New Note.

Verified: the gallery showed native toolbar tabs, the "…" menu and the AppKit controls. Clicking the Search tab switched views. Selecting a sidebar row navigated between Sign In and Components, and the title and toolbar updated. Not verified: the signed-in sidebar sections, the segmented, pop-up, slider and progress controls on screen, physical clicks on sidebar rows, and window resizing.

Two learnings:
- Changing the window inside a Lynx property callback resizes the Lynx view, which deadlocks on Clay's renderer. Window changes are dispatched asynchronously to the main queue.
- Lynxtron pins the Lynx view to the window, so it is hosted in a flipped view below the toolbar. `lynx_view_set_viewport` sets the layout size.

[AppKit gallery screenshot](screenshots/appkit-gallery.jpeg). It is captured in-process with `cacheDisplayInRect`, which leaves the Liquid Glass sidebar blank.

### More components

`appkit-more.mm` adds these elements, each with an `AppKit*` component:
- `DatePicker` (`NSDatePicker`), `Stepper`, `ColorWell`, `LevelIndicator` (including the rating style), `Separator`, `SecureTextField`, `Link`, `Label`.
- `Disclosure`.
- `ContextMenu`: right-click or Control-click opens an `NSMenu`.
- `Table`: a source-list `NSTableView`.
- `Alert`: an `NSAlert` sheet.

`Sheet`, `Popover`, `Form`, `Section` and `FormRow` are drawn in Lynx with the macOS colors.

The universal `DateTimePicker`, `Collapsible` and `BottomSheet` route to `DatePicker`, `Disclosure` and `Sheet`. The Notes Components page shows them in its More tab.

AppKit views sit above the whole Lynx page. So a sheet or popover drawn in Lynx marks its layer with `desktop-modal`, and `DesktopOverlays` hides every native control outside the topmost modal layer.

Verified on screen:
- The date pickers, the form, stepper, color well, level indicators, secure field, link, disclosure, separator and table.
- The universal date picker and collapsible.
- The alert: Delete ran its action and closed it.
- The context menu: choosing an item reported its id.
- The sheet hid the controls behind it, and Cancel restored them.
- The popover is placed below its button.

Not verified:
- Physical clicks and real right-clicks. They were driven through an in-process test hook.
- The universal `BottomSheet`.
- Scrolling: after DevTool scrolls, the native controls stayed where they were until the next scroll. Synthetic wheel events don't scroll Clay, so real trackpad scrolling is untested.

Known issue: the popover's own button is hidden while it is open.

Screenshots: [form and table](screenshots/appkit-form-table.jpeg), [date pickers](screenshots/appkit-more.jpeg), [sheet](screenshots/appkit-sheet.jpeg), [popover](screenshots/appkit-popover.jpeg). They are the DevTool page capture with the AppKit views composited on top.

### Native modules

`packages/desktop/native.cjs` now also provides these modules on macOS:
- `Application`
- `Sensors`
- `Updates`
- `GoogleSignIn`: browser auth session plus a keychain store.
- `AppleAuthentication`: `ASAuthorizationController`.
- `AudioApi`: the C++ engine. `modules/audio-api/scripts/build-macos.sh` builds it with clang and `AVAudioEngine` output.

Desktop native calls that must answer synchronously use the `SveltynxDesktopSync` Lynx module (`synchronous-modules.mm`, enabled by `desktopSync`). AudioApi's `run` reaches the engine through an exported symbol, so the Node addon and the Lynx thread share one engine.

In the web-audio example on desktop, 9 of 10 self-tests passed: the clock, effects, timing under JS load, decoding, the compressor, and buffer checks. The app's own audio processors (bitcrusher) are not registered on desktop yet. No test listened to the output.

Not tried in the app: the Apple and Google sign-in flows, Updates, and Sensors.

## What a `sveltynx desktop` target would need

Generate and package the desktop host and bundle, define the desktop shell contract for links, persistence and window state, and supply an HTTP transport with cookie, redirect, upload and cache behavior. Test desktop wheel, trackpad, keyboard and accessibility. Desktop layouts and menus would live in the app or kit. AppKit-backed controls and native modules would need desktop implementations registered through Lynxtron’s native extension APIs. Validate packaging and runtime support per OS.

[Lynxtron Quick Start](https://lynxjs.org/next/lynxtron/introduction) · [Node–Lynx communication](https://lynxjs.org/next/lynxtron/learn/Communication-Between-Node-And-Lynx) · [Lynx native libraries](https://lynxjs.org/next/lynxtron/Native-Libraries/Lynx-Native-Libraries) · [Node native modules](https://lynxjs.org/next/lynxtron/Native-Libraries/NodeJS-Native-Modules)
