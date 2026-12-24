# The development app

A design, written on 18 December 2026, before it is built. [What building it changed](#what-building-it-changed)
says what has changed since.

How sure each statement is:

- **[source]**: read in source code or official docs.
- **[measured]**: built or run for this document.
- **[assumed]**: worked out, and not checked. The step that builds it has to.

## What a developer does

```sh
bun run android     # once, and again after adding a package with native code
bun run dev         # prints a QR code and the addresses
```

They scan the code with the phone. The app opens their project from the computer and loads it again
on each save. They build the app again only when its native code changes. The app says so when it
has to.

This is Expo's `expo-dev-client` [source]: the app's own debug build is the development app. It has
the app's own modules, name, id, permissions and icon, so what works in it works in the store build.

## The decisions

1. **The development app is the app's own debug build.** No separate app to install, and nothing to
   keep in step with the project.
2. **Release builds have none of it.** On Android the code is in the library's `debug` source set,
   which Gradle gives only to the app's debug build [source]. On iOS it is inside `#if DEBUG`. The
   release build's size and start time are measured before and after.
3. **The launcher, the menu and the error screen are native views,** not a Lynx page. They must work
   when the bundle does not, and must not need a module the app may lack.
4. **One address for the phone: the bundle server's.** `http://192.168.1.20:8090`. The phone asks it
   for `/__sveltynx/manifest`, which gives the website's port, the app's name and id, and the native
   packages the project has. A QR code needs to hold only that one address.
5. **`sveltynx dev` listens on the local network,** as Expo does, so a phone on the same Wi-Fi can
   reach it. `--localhost` keeps it on this computer, for USB and the emulator only.
6. **The QR code holds a link:** `sveltynx-dev://<app id>/?url=http%3A%2F%2F192.168.1.20%3A8090`. The
   phone's own camera app opens it, as can the launcher's scanner. Android sends it only to the app
   with that id. iOS has no such filter, so there the app checks the id.
7. **The scanner is `@sveltynx/camera`'s.** When the app does not have that package, the launcher
   says to use the phone's camera app, which opens the same link.
8. **A mismatch of native code is said, not crashed on.** The app knows the packages with native code
   it was built with, and their versions. The manifest says what the project has now. A package that
   is missing stops the load, with its name and the command that fixes it. A different version is a
   warning.
9. **No "Sveltynx Go" now.** See [Sveltynx Go](#sveltynx-go).

## How the app starts

A debug build tries these in order:

1. A link that opened it: `sveltynx-dev://…?url=…`.
2. The last server it used, if it answers within a second.
3. `http://localhost:8090`, which `adb reverse` leads to the computer over USB and on the emulator.
   This is what happens today, so `sveltynx android` works as before.
4. Otherwise the launcher.

Before step 2 and 3 there was the bundle built into the app, which a debug build showed when there was
no server. It stays, as a button of the launcher.

## The launcher

A native screen with:

- **Recent servers**, newest first, with the project's name from its manifest. At most five.
- **Scan a QR code**, with `@sveltynx/camera`'s scanner, full screen. It asks for the camera.
- **An address field**, for `192.168.1.20:8090` or a whole URL.
- **The bundle inside the app**, as a debug build without a server showed it until now.

It shows what went wrong last: "No answer from 192.168.1.20:8090. Is `sveltynx dev` running, and is
the phone on the same Wi-Fi?"

## The developer menu

Opened by:

- shaking the phone,
- a long press with three fingers,
- the menu key: `adb shell input keyevent 82` on Android,
- Cmd+D (Ctrl+Cmd+Z, or Device ▸ Shake) in the iOS Simulator, which is a shake [source].

It has:

- **Reload**: the bundle again, from the start.
- **Go home**: the launcher.
- **Performance**: a small bar at the top with frames per second, the slowest frame of the last
  second, memory, and how long the last load took. Tap the item again to hide it.
- **Inspector**: Lynx DevTool, for its desktop app over USB. See below.
- **Copy the address**.

### The inspector

Lynx has a desktop DevTool. On Android it is two libraries, `lynx-devtool` and
`lynx-service-devtool`, and a call before Lynx starts [source]. They bring V8 and a router for the
desktop app. They go only into debug builds. On iOS Lynx comes from Swift
Package Manager, and the DevTool is only in CocoaPods [source], so iOS has no inspector for now.

## The error screen

It is there today: red, with the stack, which the server maps to the source with the build's source
map. It gets:

- the lines of source around the first line of the app's own code,
- **Reload** and **Dismiss** buttons, and Copy,
- the build error, when the bundle did not build.

## Wi-Fi and USB

`sveltynx dev` prints:

```
  Scan with the phone's camera, or in the app:

  ▄▄▄▄▄▄▄ ▄ ▄▄ ▄▄▄▄▄▄▄
  …

  Wi-Fi     http://192.168.1.20:8090
  USB       http://localhost:8090, through adb reverse
  Website   http://localhost:5173
```

The address is the first private IPv4 address of a network interface that is up, leaving out the
ones of Docker, virtual machines and VPNs. `--host <address>` chooses another.

Over USB `adb reverse` leads the phone's port 8090 to the computer's. When 8090 was taken and the
server has 8091, the phone still asks for 8090. `sveltynx dev` now also leads each of the real ports
to itself, so the manifest's ports work over USB too.

The bundle names its files with `http://localhost:8090/` [source: `rspeedy.config.ts`]. Over Wi-Fi
the app replaces that with the address it loaded the bundle from, for pictures and fonts.

## Native code that does not match

`sveltynx android` and `sveltynx ios` write into the app the packages with native code and their
versions, `@sveltynx/android` (or `ios`) among them. The manifest gives the same list for the project
now. The app compares them when it connects:

- A package the app lacks: a screen says "This project uses @sveltynx/camera, which this build of the
  app does not have. Build it again: sveltynx android". It has **Open anyway** and **Back**.
- A different version: one line at the top for a few seconds.

A module the bundle calls and the app lacks still throws `ERR_MODULE_MISSING` with the same advice, as
today.

## Sveltynx Go

Expo Go is one app, from the stores, with all of Expo's modules, for trying things without building
[source]. It is worth it for Expo because building needs Xcode or Android Studio. Its cost is that
every project must match its version, and that apps outgrow it as soon as they need their own native
code or config.

It is not worth it for Sveltynx now:

- Nothing to put it in. The App Store and TestFlight need the user's Apple account, and review.
- A module's config is built into the app: the scanner, permission texts, URL schemes, the Firebase
  file. A Go app has one config for every project.
- `sveltynx android` already builds and installs in a few minutes, with Android Studio.

What is cheap, and done: the development app loads any project, and the mismatch check says what is
missing. So the debug build of `examples/native`, which has every module, works as a Go app on
Android for trying things: scan another project's code from its launcher.

## What is not planned

- Keeping `$state` on reload. The hot reload work does that.
- Tunnels for phones on other networks, as `expo start --tunnel`.
- Several projects in one app at the same time.

## What building it changed

Built and run on the Android emulator on 18 December 2026 **[measured]**:

- The whole path works: `sveltynx dev` prints the code; the app found the server over USB
  (`adb reverse`) and, from a `sveltynx-dev://` link, at `10.0.2.2`, the emulator's address for the
  computer, which stands in for the Wi-Fi. A save with an error showed the red screen with the line
  and the lines around it; the next save loaded the page again. A native package added to the
  project showed "Build the app again" with its name. The menu opened with the menu key; Reload,
  Go home, the performance bar and an item of the page's own worked. The `dev-client` page passed.
- **The scanner reads no code from the emulator's camera.** Frames reach zxing-cpp at 640×480, and it
  finds nothing in them; `@sveltynx/camera`'s own `CameraView` finds nothing in the same picture
  either, also mirrored. Our emulators show a picture file as the camera, not Google's virtual scene.
  The launcher's scanner is the same code as the camera's, so it needs a real phone to be shown.
- **Release builds**: the first `examples/notes`, built with this branch and with main. The APKs have the same
  size, 48,201,557 bytes; the code in them is 2.6 kB smaller with this branch, as the dev server
  moved to the debug source set. Neither has the `sveltynx-dev` link. Cold start, 10 times each on
  a shared emulator: a median of 963 ms with this branch and 905 ms with main, with spreads of 709 to
  1,170 and 715 to 1,359 ms. That is within what this machine varies; a release build does no more
  work than before.
- **The inspector** makes the debug APK of that app 173 MB instead of 62 MB: Lynx DevTool has
  27 MB of native code for each of four kinds of processor, and V8. So it is off until
  `android.inspector` asks for it. Whether the desktop app connects was not tried: it needs a
  desktop with Lynx DevTool and a phone on USB.
- A page's own items in the menu come through a native module, `DevMenu`, which only the debug build
  declares. `@sveltynx/dev-client` has `expo-dev-client`'s functions on top, and
  `isDevelopmentBuild()`. Expo's `setToolsButtonVisible` is left out: there is no floating button.
- `$app/environment` does not exist on the phone. The page uses `import.meta.env.DEV`, which Rspeedy
  and Vite both define.
