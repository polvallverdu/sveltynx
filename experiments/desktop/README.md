# Sveltynx on Lynxtron

Tested Lynxtron 0.0.34 on Apple Silicon macOS with Node 24 and Bun 1.4.2. The host loads the ordinary rspeedy bundles into a `LynxWindow`. Lynx's Clay engine draws the content. The macOS window and menu are native, while the controls, layout and interaction still feel like the phone app.

This page records the original spike, which ran the old notes example. Its components are in `examples/gallery` now, without the login. See the [desktop host README](../../packages/desktop/README.md) for the current macOS port and `sveltynx desktop` instructions.

## Run from the repository root

```sh
bun install --frozen-lockfile
bun run build
bun run --cwd examples/hello build
npm --prefix experiments/desktop ci
npm --prefix experiments/desktop start
```

For the gallery, build the bundle and server. Keep the server running in a separate terminal.

```sh
bun run --cwd examples/gallery build
(cd examples/gallery && HOST=127.0.0.1 PORT=4173 ORIGIN=http://127.0.0.1:4173 node build)
```

```sh
npm --prefix experiments/desktop start -- --gallery
```

In the gallery, use **Sveltynx → Toggle light/dark** or **Open Components**. Append `--check-menu` or `--check-menu=components` to invoke the corresponding registered menu callback after three seconds. Append `--components` to open the gallery via the initial deep link. Set `SVELTYNX_DESKTOP_DEVTOOL=1` on the start command to inspect or capture the page using `npx agent-lynx`. Quit the app and stop the server when finished.

## Observed

| Area                  | Result                                                                                                                                                                                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Main-thread Svelte    | Hello rendered, and taps changed the counter, derived value, conditional content and keyed item order. DevTool confirmed `renderPage` in the main-thread VM.                                                                                                                               |
| Input and lists       | Sample text appeared in Notes’ name field. A temporary Hello fixture with 30 rows using the kit’s native `List` rendered rows 16–21 after `scrollToPosition`.                                                                                                                              |
| Scrolling             | The gallery scrolled programmatically and with a synthetic Lynx DevTool wheel event. Clay drew a scrollbar when explicitly enabled. Physical wheel and trackpad input still need a hands-on check.                                                                                         |
| Routes and HTTP       | SvelteKit loaded the Notes sign-in page via the root server redirect. The native menu opened the gallery from that running page using the router's deep-link global props. Guest server loads worked through the preload. Authenticated API requests and form submissions were not tested. |
| Pictures and Tailwind | The bundled Notes PNG and Tailwind layout, sizing and dark colors rendered. Remote pictures were not tested.                                                                                                                                                                               |
| Menu                  | The registered native menu callback called `setGlobalProps`. The main-thread Svelte page switched from light to dark through Sveltynx’s existing shell listener.                                                                                                                           |
| Phone APIs            | Defaulting to Android caused the gallery to fail on a missing `SveltynxModules` lookup. Sending `platform: "desktop"` selected the portable UI. The spike supplies no AppKit controls or desktop implementations of the phone modules.                                                     |

A direct background-thread `lynx.fetch` call stayed pending against the same listening Notes server. The phone hosts install their own HTTP services. The desktop preload uses Node fetch for loopback Notes only and returns a plain response through the existing background-to-main bridge. It has no cookie jar or mobile upload, caching or redirect parity.

### macOS scrollbar

At the same 500 px offset, the Notes gallery showed no thumb with `showsScrollBar` omitted or set to `false`. Setting `showsScrollBar={true}` drew an overlay thumb that faded at rest. Adding `scroll-bar-auto-hide={false}` kept it visible after three seconds. To reproduce, add those two props to the gallery's outer `ScrollView`, rebuild Notes, and launch it with `--notes --components`. This comparison predates the desktop kit default, which now enables the scrollbar. The AppKit host reads the macOS scroller style at launch.

The synthetic wheel event moved the gallery heading from y=28 to y=−12. macOS denied native event posting in the test session, so physical mouse and trackpad behavior and the macOS **Show scroll bars** preference remain unverified.

### Startup samples

| Bundle        | Launcher entry to window shown | Lynxtron process RSS at show |
| ------------- | -----------------------------: | ---------------------------: |
| Hello         |                         117 ms |                      150 MiB |
| Notes sign-in |                         150 ms |                      131 MiB |

Single samples with DevTool enabled. The clock starts in the launcher and ends at `show()` from `ready-to-show`, before Notes necessarily finishes fetching its first route. RSS includes the whole Lynxtron process. In a separate Notes run with the gallery open, settled process RSS was 232 MiB.

Screenshots: [Hello](screenshots/hello.jpeg), [Notes light](screenshots/notes.jpeg), [Notes dark with input](screenshots/notes-dark.jpeg), [gallery](screenshots/components.jpeg), [scrolled gallery](screenshots/components-scrolled.jpeg), [temporary List fixture](screenshots/native-list.jpeg). DevTool captures the Lynx viewport without the menu bar.

## AppKit components (`@sveltynx/kit/app-kit`)

A Mac component set sits beside `swift-ui` and `jetpack-compose`. `packages/desktop/macos/appkit-controls.mm` and `appkit-window.mm` register the native elements. On desktop, the universal `@sveltynx/kit/ui` components route to them:

| Universal                         | AppKit                                                                                       |
| --------------------------------- | -------------------------------------------------------------------------------------------- |
| `Button`                          | `NSButton` (filled → prominent, outlined → push, text → borderless)                          |
| `TextInput`, `Switch`, `Checkbox` | `NSTextField`, `NSSwitch`, checkbox `NSButton`                                               |
| `Picker`                          | `NSSegmentedControl`, or `NSPopUpButton` for the menu style                                  |
| `Slider`, `Menu`                  | `NSSlider`, pull-down `NSPopUpButton`                                                        |
| `TabBar`                          | Segmented tab group centred in the window toolbar, as SwiftUI's `TabView` does on Mac        |
| `NavigationBar`                   | Toolbar title and items. A page's bar covers the app's and restores it when the page leaves. |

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
- The popover is placed below its button, and its button stays visible while it is open.

Not verified:

- Physical clicks and real right-clicks. They were driven through an in-process test hook.
- The universal `BottomSheet`.
- Scrolling: after DevTool scrolls, the native controls stayed where they were until the next scroll. Synthetic wheel events don't scroll Clay, so real trackpad scrolling is untested.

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

## Windows

Tested Lynxtron 0.0.34 (`win32-x64`) on Windows 11 24H2 (build 26100), with Node 24, Bun 1.4.2, Visual Studio 2022 Build Tools (MSVC, Windows 11 SDK 10.0.26100) and Windows App Runtime 1.8. The display was at 100 % scale.

### Run the gallery

```sh
bun install
bun run build
bun run --cwd examples/gallery build
(cd examples/gallery && HOST=127.0.0.1 PORT=4173 ORIGIN=http://127.0.0.1:4173 node build)   # keep running
cd examples/gallery && GALLERY_SERVER=http://127.0.0.1:4173 node node_modules/@sveltynx/cli/bin.js desktop
```

The native addon needs the same two development packages as on the Mac: `@lynx-js/lynx-library-headers` for the headers, and `@lynx-js/lynxtron` for `native-paths`'s `importLibraryPath` (`dist/<variant>/lynxtron.dll.lib`), which exports both Node's N-API and the Lynx C API. The Windows version of "the addon builds when the app resolves the headers" is therefore "when the app resolves the headers and Lynxtron's import library". Notes does not declare them in this commit, as on the Mac. Add both as devDependencies locally to build the addon. Bun skips Lynxtron's postinstall, so `sveltynx desktop` fetches the runtime itself with `runtime-manager` (`desktop-windows.ts`).

`sveltynx desktop` on Windows (`packages/cli/src/desktop-windows.ts`):

- Builds `controls.node` with MSVC (`packages/desktop/windows/build.cjs`). It finds Visual Studio with `vswhere` and runs `vcvars64`, then `cl`/`link` with `/std:c++20`.
- Downloads the pinned Windows App SDK 1.8 NuGet packages into `%LOCALAPPDATA%\sveltynx\windowsappsdk-1.8.260921001`. It generates their C++/WinRT projection with the SDK's `cppwinrt.exe` and links the bootstrapper.
- Copies `controls.cjs` beside it.

`LYNXTRON_RUNTIME_VARIANT=release` selects the release runtime; local runs default to `devtool`. All the results below were taken on the devtool runtime, so they say nothing about performance.

Screenshot: [Notes sign-in](screenshots/windows-1-notes-sign-in.jpg).

### WinUI 3 components (`@sveltynx/kit/win-ui`)

The controls are WinUI 3 (Fluent) in XAML islands: one `DesktopWindowXamlSource` per control, a child of the Lynx view's window (`FLUTTERVIEW`), placed like the Mac's `ControlView`. Lynxtron's process is unpackaged, so `controls.node` bootstraps the Windows App Runtime (`MddBootstrapInitialize2`) on Lynxtron's UI thread and starts a `DispatcherQueue`, the XAML `Application` and `WindowsXamlManager`. Without the runtime, `controls.winui` is false, the page gets no `native-winui-*` elements, and kit draws its own controls.

An earlier pass used Win32 common controls with visual styles. They were replaced by WinUI 3 on request.

| Universal                       | WinUI                                                         |
| ------------------------------- | ------------------------------------------------------------- |
| `Button`                        | `Button` (filled → accent, outlined → default, text → subtle) |
| `TextInput` (secure)            | `TextBox` (`PasswordBox`)                                     |
| `Switch`, `Checkbox`            | `ToggleSwitch`, `CheckBox`                                    |
| `Picker`                        | `SelectorBar`, or `ComboBox` for the menu style               |
| `Slider`, `Menu`                | `Slider`, `DropDownButton` with a `MenuFlyout`                |
| `DateTimePicker`, `Collapsible` | `DatePicker`/`TimePicker`/`CalendarView`, `Expander`          |

`WinUI*` components: `Button`, `TextBox`, `PasswordBox`, `CheckBox`, `ToggleSwitch`, `ComboBox`, `DropDownButton`, `SelectorBar`, `Slider`, `ProgressBar`, `ProgressRing`, `DatePicker`, `NumberBox`, `ColorPicker`, `Separator`, `HyperlinkButton`, `Expander`, `ContextMenu` (`MenuFlyout` at the pointer), `ListView`, `ContentDialog`, `Flyout` and `NavigationView`. The Notes Components page shows them in its More tab.

As on the Mac, controls inside a `desktop-inactive` subtree (a page navigated away from) or outside the top `desktop-modal` layer are hidden. Window elements answer `setScrollGeometry` with success.

Learnings:

- **WinUI stops rendering while the display is off; Lynx keeps drawing.** With the monitor asleep (`GUID_CONSOLE_DISPLAY_STATE` = 0), islands were created and loaded but showed nothing, which looked like a hosting bug. A standalone island test showed it.
- Each island sits in a clip window sized to the control's visible rectangle, not to the scroll area. Sibling child windows clip each other, so full-size clip windows hid every island but one.
- `ComboBox`, `MenuFlyout` and `Flyout` popups are windowed (`ShouldConstrainToRootBounds(false)`), so they leave the small island. `ContentDialog` needs the whole view: its island covers the view and hides the other islands while it is open. The context menu opens from a 1×1 anchor island at the pointer.
- Lynx passes an empty string attribute as boolean `true`. Window chrome with no size gets no layout from Lynx and **its events are dropped**, so `NavigationView`'s element is 1×1 px.
- N-API methods are non-enumerable, so `controls.cjs` copies them with `Object.getOwnPropertyNames`.

Verified on screen, with events checked in the page through UI Automation (Toggle, Invoke, Value, RangeValue, ExpandCollapse and SelectionItem) and posted window messages:

- Every control above rendered, with a pill on `SelectorBar`.
- The `ComboBox` popup, the `DropDownButton` menu, the `ColorPicker` flyout, and the context menu with a submenu and a destructive item.
- `ContentDialog`.
- Keyboard focus inside an island.
- Clipping under the tab bar while scrolling.
- The page's summary line updated from the toggle, picker, slider, menus, list and dialog.
- Typing reached a `TextBox` through `WM_CHAR`.

Not verified: physical mouse clicks and the physical keyboard, hover visuals, display scales other than 100 %, and the release runtime. Native controls lag behind fast scrolling, as on the Mac. This is a known open issue and was not tuned.

Screenshots: [Controls tab](screenshots/windows-2-winui-controls.jpg), [gallery](screenshots/windows-2-winui-gallery.jpg), [gallery scrolled](screenshots/windows-2-winui-gallery-scrolled.jpg), [results line](screenshots/windows-2-winui-gallery-results.jpg), [ComboBox](screenshots/windows-2-winui-combobox.jpg), [DropDownButton and SelectorBar](screenshots/windows-2-winui-dropdown.jpg), [ContentDialog](screenshots/windows-2-winui-content-dialog.jpg), [context menu](screenshots/windows-2-winui-context-menu.jpg), [ColorPicker](screenshots/windows-2-winui-color-picker.jpg).

### Window chrome

`WinUI.NavigationView` (`windows/window.cc`) is window chrome, as `AppKit.Sidebar` is on the Mac. Notes' `DesktopSidebar` uses it on Windows. While it shows:

- `AppWindow.TitleBar` extends the content into a tall title bar, and the system draws the caption buttons with transparent backgrounds.
- Two islands with a `MicaBackdrop` each draw the title strip and the `NavigationView` pane (left mode, collapsible to icons). `InputNonClientPointerSource` makes the strip a caption region.
- The Lynx view's window moves beside the pane and below the title. A `WM_WINDOWPOSCHANGING` subclass keeps it there against Lynxtron's own sizing, and `lynx_view_set_frame` sets Lynx's layout size to match.

On Windows the launcher also creates the window with `backgroundMaterial: "mica"` and `autoHideMenuBar` (menu behind Alt), and sets the menu before the window so that the bar starts hidden.

Places are chosen through `SelectionChanged`, so the keyboard and UI Automation work as well as clicks. Footer actions (`New Note`) are invoked, and the selection stays on the current place. When the page is hidden the pane uninstalls and restores the system title bar and the full-size view. Its items are kept, so it comes back. When the window closes (`WM_CLOSE`/`WM_DESTROY`), it stops moving or resizing the Lynx view.

Learnings:

- Lynxtron's top-level window paints itself white, so Mica on the window alone does not show through. The islands carry their own Mica.
- The caption-button and non-client input windows must stay above the title island.
- Raising them while walking `GW_HWNDNEXT` loops forever, because each raise reorders the siblings being walked.

Verified on screen:

- Mica (tinted by the wallpaper when the window is active), the title, and the caption buttons. Hit-testing returned `HTCAPTION` on the strip, `HTCLIENT` on the page and `HTCLOSE` on the close button.
- Selecting Sign In and the signed-in pane: Notes / App sections with Segoe Fluent icons.
- New Note opened the editor, and the selection stayed on All Notes.
- Collapsing the pane to icons reflowed the page.
- Resizing the window.
- Closing the window exited the process with no crash report. Lynx logs one "post a task to a destroyed thread host" line at shutdown.

Not verified:

- Dragging the window with a real mouse, Snap layouts on the maximize button.
- The uninstall/reinstall path on screen: Notes keeps the pane in its layout, so no page hides it.

Screenshots: [signed-in pane](screenshots/windows-3-navigation-view.jpg), [sign-in](screenshots/windows-3-navigation-view-sign-in.jpg), [compact pane](screenshots/windows-3-navigation-view-compact.jpg), [New Note action](screenshots/windows-3-navigation-view-new-note.jpg). They are captures of the app's window only.

### Native modules

`native.cjs` registers modules by the functions `controls` has, so Windows supplies the macOS addon's names (`windows/system.cc`, `windows/sync.cc`, `windows/controls.cjs`).

| Module                                                                 | Windows                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SecureStore`                                                          | Credential Manager generic credentials (DPAPI, per user), named like the Mac's items (`dev.sveltynx.store:<app>:<service>:<key>`). `requireAuthentication` asks Windows Hello before a read. `keychainAccessible` has no equivalent. `accessGroup` is an error. Values are limited to 2,560 bytes. |
| `LocalAuthentication`                                                  | Windows Hello through `UserConsentVerifier` over the app's window. Fingerprint and face hardware come from WinBio. Hello always offers its PIN, so `disableDeviceFallback` and the button labels are ignored.                                                                                      |
| `WebBrowser`                                                           | The system browser. `openBrowser` answers `opened`, as on Android. An auth session either registers its redirect scheme for the user, which comes back through Lynxtron's single-instance lock (`second-instance`), or, for a loopback `http://127.0.0.1:<port>` redirect, listens there.          |
| `GoogleSignIn`                                                         | Uses the auth session above and the Credential Manager store.                                                                                                                                                                                                                                      |
| `Clipboard`                                                            | URLs are written as text plus the shell's `UniformResourceLocatorW`. The change count is `GetClipboardSequenceNumber`.                                                                                                                                                                             |
| `Crypto`                                                               | MD2 and MD4 through CNG.                                                                                                                                                                                                                                                                           |
| `WebCrypto` (synchronous), `AudioApi.run`                              | The `SveltynxDesktopSync` Lynx module, registered with Lynx's own N-API (the `_weak` symbols that `lynxtron.dll.lib` exports).                                                                                                                                                                     |
| `Battery`, `KeepAwake`, `Haptics`, `Device`, `Network`, `Localization` | `GetSystemPowerStatus`, `SetThreadExecutionState`, no haptics, and Node's `os`/`Intl`.                                                                                                                                                                                                             |
| `Application`, `Sensors`, `Updates`, `Dialogs`                         | Portable JS, as on the Mac. `Application` answers from `sveltynx.config.js`, since there is no packaged Windows app to read.                                                                                                                                                                       |
| `AppleAuthentication`                                                  | Not provided. Windows has no Apple ID API. Sign in with Apple on Windows is a web flow the app can run through `WebBrowser`.                                                                                                                                                                       |

On Windows the launcher takes Lynxtron's single-instance lock. A second instance hands its link to the first and exits; `app.quit()` before ready did not end it, `app.exit(0)` does. A link is delivered to a pending sign-in first, otherwise to the page as on the Mac's `open-url`. A packaged app registers its own scheme.

Verified with a Lynxtron test app that loaded `controls.cjs`, without opening a browser (`shell.openExternal` stubbed), and with the user's clipboard text restored:

- SecureStore set, get (non-ASCII), services kept apart, delete, and the `accessGroup` and size errors.
- MD2/MD4 of "abc" matched the reference digests.
- Clipboard URL round trip, and plain text read as no URL.
- Battery: a desktop with no battery reads level −1, state unknown.
- Browser `opened`, `locked` while a session is pending, `dismiss`, and a loopback redirect.
- A custom-scheme redirect launched through Windows protocol activation (`start <scheme>:/oauth2redirect?code=7`). It reached the first instance through `second-instance` and completed the session. The scheme was unregistered afterwards.
- `crypto.randomUUID()` and `crypto.getRandomValues()` in the Notes page went through `SveltynxDesktopSync` (a temporary probe, since removed).

Not verified: Windows Hello prompts (not set up on the test machine, which reported level 0), a real Google sign-in, and Updates and Sensors in an app.

#### AudioApi through WASAPI

`modules/audio-api/scripts/build-windows.cjs` builds the same C++ engine with MSVC into `windows/sveltynx-audio-api.lib`, rebuilding only what changed. `cpp/sveltynx/windows/` is the platform layer, in place of the Mac's `AVAudioEngine`. `WasapiAudioPlayer.cpp` drives `IAudioClient`/`IAudioRenderClient` directly: shared mode, event-driven, float32 stereo at the context's rate (Windows converts it), on a "Pro Audio" thread. It reopens on the new default device if the device changes. The engine's miniaudio is built without device I/O, so it has no WASAPI backend to reuse. `packages/desktop/windows/audio-api.cc` is `audio-api.node`, with the same API and exported `sveltynx_desktop_audio_run` as the Mac's. It delay-loads N-API from `lynxtron.dll`, or from `node.exe` in plain Node. `sveltynx desktop` builds it when the app has `@sveltynx/audio-api`. Three portable fixes were needed for MSVC in the engine (a compiler barrier, `localtime_s`, a missing include).

Verified:

- In plain Node: a context at 48 kHz (the default device's rate) played a quiet 440 Hz tone. WASAPI rendered 48,960 frames in 1.02 s, matching `currentTime`. Closing stopped rendering. A WAV decoded, and garbage was refused.
- In the web-audio example on Lynxtron: **9 of 10 self-tests passed, as on the Mac**. That covers the clock, the five browser sound effects, 16 clicks on their samples, timing under JS load, decoding, samples from JS, the compressor, and buffer checks. The app's bitcrusher processor is not registered on desktop, also as on the Mac. No one listened to the output. [Screenshot](screenshots/windows-4-web-audio.jpg).

Not supported on Windows:

- Decoding FLAC, Ogg/Opus/Vorbis and AAC/M4A. The engine's miniaudio decodes WAV and MP3, while the Mac uses Apple's decoders.
- Encoding.
- Recording, which is off on the Mac too.

Waking an idle output device takes 1–2 s in `IAudioClient::Initialize`, so the first `resume()` settles after that. `getOutputTimestamp().performanceTime` counts from boot; whether that matches Lynxtron's `performance.now()` on Windows was not checked.

### Not done on Windows

- Packaging and installing an app (MSIX or an installer), and so the app's own scheme registration.
- macOS was not rebuilt after these changes, because no Mac was available. What the Mac shares:
  - `native.cjs` and `DesktopOverlays` are unchanged.
  - The launcher now sets the menu before creating the window. The single-instance lock and link handling apply only on Windows.
  - `audio-api-build.cjs` keeps the Mac build as it was, behind a platform switch. Its new date makes each Mac rebuild `audio-api.node` once.
  - The three engine fixes leave clang's code identical.
- One `packages/desktop` test fails on Windows: creating a symlink needs Developer Mode (`EPERM`), and it is unrelated to these changes. The other 16 pass.
## In-page controls: real ones, with scroll sync as a known alpha limit

Decided on 2026-12-19: on macOS the controls inside a page stay real AppKit views. An AppKit view
sits above the Lynx surface, so Lynx cannot move it in the same frame as the page. On a fast scroll
it lags a little, and on the bounce at the top or bottom it does not follow. That is accepted for
the alpha.

Tried and set aside:

- Real controls drawn into a texture that Lynx composites (`IsSurfaceEnabled`). They rendered and
  scrolled in step, but hover and the first press did not reach the control in three attempts.
- Controls drawn by Lynx in the system's look. They scroll in step and need no native code, but
  they are imitations and cannot be Liquid Glass.

The drawn set is kept as the fallback: `@sveltynx/kit/ui` uses the AppKit control where the window
has one, the WinUI control where it has that, and `Desktop*.svelte` on a desktop host that has
neither (Linux, or a host built without its controls). Its colors and sizes are the `--sx-*` variables in kit's `App.svelte`, per
`.macos`, `.macos-dark`, `.windows`, `.windows-dark` (Linux takes the Windows ones).
`screenshots/drawn-controls.jpeg` shows the set on macOS.

Verified on macOS for the drawn set, with synthetic clicks in the app's own process: button, switch,
checkbox, segmented control, disclosure, slider drag, typing in the text field, hover. The Windows
look has not been run.

### What the page knows about the system

- The page has the classes `desktop`, the system (`macos`, `windows` or `linux`) and
  `macos-dark` and the like, next to `light` or `dark`.
- `device.desktopOs` and `theme.accentColor` (the system's accent color, `#rrggbb`).
- `--sx-accent`, `--sx-accent-hover`, `--sx-accent-down`, `--sx-accent-ring` and `--sx-on-accent`
  on the page. They are hex: `rgb(r, g, b)` in an inline style did not reach the page.

### Window background

The window is see-through (`transparent`, `vibrancy`) and a page paints nothing unless the app
names `--screen-background`, so the system's material shows. With the AppKit sidebar the window's
own material went away with Lynxtron's content view and the desktop showed through, so the content
pane has an `NSVisualEffectView` with the window-background material. Lynxtron hides the title and
the window's buttons of a see-through window; the toolbar code shows them again.
`screenshots/window-material.jpeg` is an in-process capture, which does not show real blur.

### Found on the way

- Lynx on desktop sends mouse events (`mousedown`, `mousemove`, `mouseup`, `mouseleave`), not touch
  events. `tap` and `:hover` work. A mouse event's `x` is from the element under the pointer and
  `clientX` from the page.
- A menu opened from a page element was placed from the page's corner, not the window's, so a
  sidebar and a toolbar moved it. `controls.pageOrigin` gives the difference, and `Dialogs.menu`
  adds it.
- A menu closes when the app is not the active one, so it cannot be tested while the app is in the
  background.

## What a `sveltynx desktop` target would need

Generate and package the desktop host and bundle, define the desktop shell contract for links, persistence and window state, and supply an HTTP transport with cookie, redirect, upload and cache behavior. Test desktop wheel, trackpad, keyboard and accessibility. Desktop layouts and menus would live in the app or kit. AppKit-backed controls and native modules would need desktop implementations registered through Lynxtron’s native extension APIs. Validate packaging and runtime support per OS.

[Lynxtron Quick Start](https://lynxjs.org/next/lynxtron/introduction) · [Node–Lynx communication](https://lynxjs.org/next/lynxtron/learn/Communication-Between-Node-And-Lynx) · [Lynx native libraries](https://lynxjs.org/next/lynxtron/Native-Libraries/Lynx-Native-Libraries) · [Node native modules](https://lynxjs.org/next/lynxtron/Native-Libraries/NodeJS-Native-Modules)
