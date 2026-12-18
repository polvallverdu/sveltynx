# Sveltynx desktop host

Run `sveltynx desktop` from a Sveltynx app to build its Lynx bundle and open it in Lynxtron. Add `@lynx-js/lynxtron@0.0.34` as an app dev dependency. On macOS, add `@lynx-js/lynx-library-headers@0.0.34` and use the Xcode toolchain to build the AppKit controls. Use `--link <url>` to open a route by deep link.

The launcher reads `server` from `sveltynx.config.js`. It keeps app settings, local storage and route history in the generated `.sveltynx/desktop` directory. The HTTP bridge keeps same-origin cookies in memory for the lifetime of the window.

## macOS port status

- AppKit buttons, text fields, checkboxes and switches are live Lynx native elements. AppKit events reached main-thread Svelte in Notes fixtures. The toggle fixture also verified that bound values and disabled state reach AppKit. The shell reads the system appearance and scroller style at launch. The host moves and clips AppKit controls using the offsets and bounds of their enclosing Lynx scroll views. A macOS fixture verified two nested offsets, partial and full clipping, recovery after scrolling back, and a refreshed clip after resizing the window. Virtual lists use Lynx’s measured row positions and hide native controls when a row is recycled. A 40-row Notes fixture verified alignment and clipping after scrolling in both directions. Sticky scroll items still need verification.
- Async native module calls and events run through Lynxtron's Node bridge. Synchronous application and device metadata use the startup props. Locale and calendar snapshots also update while a Svelte subscriber is active. Preserving mutable synchronous APIs and shared native object semantics requires a separate runtime integration.
- Native alerts and dismissal were verified with Notes. Date, time and date-time pickers use AppKit sheets with a native date picker. The Notes fixture verified bounds, confirmation, cancellation and programmatic dismissal. Popup menus anchor to the visible Lynx or AppKit control, and both were tested after scrolling. Action sheets use an AppKit alert. Menu icons and anchored action sheets remain pending.
- Clipboard text, image, URL and change methods have host implementations. Clipboard events were verified with an isolated fixture. HTML plain-text fallback, browser parity options and real pasteboard integration tests are pending.
- KeepAwake uses an IOKit display assertion. Haptics maps the existing styles onto AppKit feedback patterns. The bridge exercised one acquire/release and one feedback request.
- WebBrowser opens HTTP(S) pages in a native WebKit sheet with its own temporary browser data. Sign-in uses macOS AuthenticationServices. A loopback fixture verified the page load, one-session locking, browser and sign-in dismissal, a matching custom-scheme redirect, and rejection of a different callback path. HTTPS callbacks and extra request headers require macOS 14.4 and still need runtime verification. Higher-level AuthSession still needs desktop support for cryptographic randomness and PKCE.
- Device, Localization, Battery and Network were exercised through their public APIs in Notes. The fixture read real macOS values and simulated locale, battery and connectivity changes to check event delivery.
- Network reports the primary interface and its IPv4 address when present. As on iOS, the reported internet reachability follows connection state. Battery reports unknown state and a level of `-1` on Macs without an internal battery. Device reports root status for the running process.
- Notes has an initial desktop sidebar for signed-in routes. The signed-in layout, full keyboard workflows, screen-reader behavior and distributable packaging need further verification.

The unsigned macOS arm64 packaging trial with `@lynx-js/lynxtron-builder@0.0.34` failed with `Unable to locate a Lynxtron fuse wire in the target binary`. Lynxtron's own read-only fuse API returned the same error for the original release and DevTool framework binaries. Development launches work on this version. Distribution needs a runtime with a valid fuse wire.

Windows comes after macOS. Linux is last.
