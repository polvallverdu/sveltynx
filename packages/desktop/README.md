# Sveltynx desktop host

Run `sveltynx desktop` from a Sveltynx app to build its Lynx bundle and open it in Lynxtron. Add `@lynx-js/lynxtron@0.0.34` as an app dev dependency. On macOS, add `@lynx-js/lynx-library-headers@0.0.34` and use the Xcode toolchain to build the AppKit controls. Use `--link <url>` to open a route by deep link.

The launcher reads `server` from `sveltynx.config.js`. It keeps app settings, local storage and route history in the generated `.sveltynx/desktop` directory. The HTTP bridge keeps same-origin cookies in memory for the lifetime of the window.

## macOS port status

- AppKit buttons and text fields are live Lynx native elements. AppKit events reached main-thread Svelte in the test gallery. The shell reads the system appearance and scroller style at launch. In a nested scroll view probe, scrolling by 118 px left the AppKit button at its original window-relative frame. This host adds native views to the Lynx window content view, and Lynxtron 0.0.34 did not send another layout callback on scroll. `boundingClientRect` also returned the original control frame after scrolling. Embedded controls need scroll tracking and ancestor clipping.
- Async native module calls and events run through Lynxtron's Node bridge. Synchronous application and device metadata use the startup props. Locale and calendar snapshots also update while a Svelte subscriber is active. Preserving mutable synchronous APIs and shared native object semantics requires a separate runtime integration.
- Native alerts and dismissal were verified with Notes. Action sheets and popup menus have host implementations. Date/time pickers and anchored menu positioning are pending.
- Clipboard text, image, URL and change methods have host implementations. Clipboard events were verified with an isolated fixture. HTML plain-text fallback, browser parity options and real pasteboard integration tests are pending.
- KeepAwake uses an IOKit display assertion. Haptics maps the existing styles onto AppKit feedback patterns. The bridge exercised one acquire/release and one feedback request.
- Device, Localization, Battery and Network were exercised through their public APIs in Notes. The fixture read real macOS values and simulated locale, battery and connectivity changes to check event delivery.
- Network reports the primary interface and its IPv4 address when present. As on iOS, the reported internet reachability follows connection state. Battery reports unknown state and a level of `-1` on Macs without an internal battery. Device reports root status for the running process.
- Notes has an initial desktop sidebar for signed-in routes. The signed-in layout, native control clipping, full keyboard workflows, screen-reader behavior and distributable packaging need further verification.

The unsigned macOS arm64 packaging trial with `@lynx-js/lynxtron-builder@0.0.34` failed with `Unable to locate a Lynxtron fuse wire in the target binary`. Lynxtron's own read-only fuse API returned the same error for the original release and DevTool framework binaries. Development launches work on this version. Distribution needs a runtime with a valid fuse wire.

Windows comes after macOS. Linux is last.
