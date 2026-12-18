# Maps and web views

A design, written on 18 December 2026, before any of it is built.

How sure each statement is:

- **[source]**: read in source code or official docs.
- **[measured]**: built or run on the named platform.
- **[assumed]**: known from experience or worked out, and not checked. The step that builds it has
  to.

[What building it changed](#what-building-it-changed) says what the code ended up doing.

## The decisions

1. Two packages: `@sveltynx/maps`, with the API of `expo-maps`, and `@sveltynx/web-view`, with the
   API of `react-native-webview`. Both bring an element, as `@sveltynx/camera` and
   `@sveltynx/video` do.
2. One `<MapView>` for every platform. Expo has `AppleMaps.View` and `GoogleMaps.View`, and the app
   picks one per platform in its code. We keep both names, as the same component, so code written
   for Expo runs, but a page needs neither.
3. The developer chooses the map for each platform in `sveltynx.config.js`. The app gets the code of
   that one only.

   | Platform | Choices                  | Default      | Needs                      |
   | -------- | ------------------------ | ------------ | -------------------------- |
   | Android  | `"google"`, `"maplibre"` | `"google"`   | Google: a key, and billing |
   | iOS      | `"apple"`, `"maplibre"`  | `"apple"`    | Nothing                    |
   | Web      | `"maplibre"`, `"google"` | `"maplibre"` | Google: a key, and billing |

   Google stays Android's default because it is what Expo does and what users know. An app that
   chooses it without a key fails to build, with a message that names both ways out: a key, or
   `"maplibre"`. A blank grey map that only says why in Logcat is worse.
4. MapLibre draws OpenStreetMap's data with [OpenFreeMap](https://openfreemap.org)'s styles by
   default: free, without a key or a limit. The app can give any other style, also one for dark.
5. Light and dark follow the app, on all three, unless `colorScheme` says otherwise.
6. The web view is the system's: `android.webkit.WebView`, `WKWebView`, and an `<iframe>` on the web.
   Nothing is bundled.
7. **The bridge talks only to the page you loaded.** Messages from another origin, also from a frame
   inside the page, are dropped. `react-native-webview` lets every page that the view navigates to
   talk to the app.
8. **No file access by default**, on both phones, also from `file://` pages.
9. JavaScript does not sit between a touch and the map, or between the page and the network. A
   moving map sends its position at most 10 times a second, and only while somebody listens.

## What may go through JavaScript

Svelte runs on the thread that draws, so the rules of [media.md](media.md) hold.

| Goes through JavaScript                     | Never does                           |
| ------------------------------------------- | ------------------------------------ |
| Markers, lines and shapes, when they change | Tiles, or the map's frames           |
| A tap on the map or a marker                | The camera's position on every frame |
| The camera's position, 10 times a second    | Touches while the user pans          |
| Messages between the page and the app       | The page's requests and answers      |
| Navigation: started, finished, failed       | Each resource the page loads         |
| "May the view open this address?"           |                                      |

## 1. Maps

### API

```svelte
<script lang="ts">
	import { MapView } from '@sveltynx/maps';

	let map = $state.raw<MapView>();
	const markers = [{ id: 'home', coordinates: { latitude: 41.39, longitude: 2.17 }, title: 'Home' }];
</script>

<MapView
	bind:this={map}
	class="h-80 w-full"
	cameraPosition={{ coordinates: { latitude: 41.39, longitude: 2.17 }, zoom: 12 }}
	{markers}
	onmarkerclick={(marker) => console.log(marker.id)}
/>
```

```ts
interface MapViewProps {
	cameraPosition?: CameraPosition; // where it starts; later changes move it
	markers?: Marker[];
	polylines?: Polyline[];
	polygons?: Polygon[];
	circles?: Circle[];
	uiSettings?: MapUISettings; // compass, scale bar, gestures, my-location button
	properties?: MapProperties; // isMyLocationEnabled, mapType, min and max zoom, traffic, buildings
	colorScheme?: "AUTOMATIC" | "LIGHT" | "DARK" | "FOLLOW_SYSTEM"; // default: follows the app
	mapStyle?: string | { light: string; dark: string }; // MapLibre only: a style's address or JSON
	contentPadding?: { top?: number; bottom?: number; start?: number; end?: number };
	userLocation?: { coordinates: Coordinates; followUserLocation: boolean };
	onmaploaded?(): void;
	onmapclick?(event: { coordinates: Coordinates }): void;
	onmaplongclick?(event: { coordinates: Coordinates }): void;
	onmarkerclick?(marker: Marker): void;
	onpolylineclick?(line: Polyline): void;
	onpolygonclick?(polygon: Polygon): void;
	oncircleclick?(circle: Circle): void;
	oncameramove?(event: CameraMoveEvent): void;
	// With bind:this: setCameraPosition({ coordinates, zoom, tilt, bearing, duration }), selectMarker(id)
}

function requestPermissionsAsync(): Promise<PermissionResponse>; // location, as expo-maps
function getPermissionsAsync(): Promise<PermissionResponse>;
```

The types are the union of Expo's `AppleMaps` and `GoogleMaps` ones where they agree, with Expo's
names and enum values. What only one map can do is marked so in the types, and is ignored by the
others, as in Expo. `MapView`, `AppleMaps.View` and `GoogleMaps.View` are one component.

| Expo                                      | Sveltynx                                      | Why                                 |
| ----------------------------------------- | --------------------------------------------- | ----------------------------------- |
| `AppleMaps.View`, `GoogleMaps.View`       | `MapView`, and both names for it              | One page for every platform         |
| The map is chosen in the page             | In `sveltynx.config.js`, for each platform    | Native code is chosen at build time |
| `onMarkerClick`                           | `onmarkerclick`                               | Svelte's events are lower case      |
| `icon` is an image `SharedRef`            | `icon` is an address: a file, an asset, https | We have no image refs yet           |
| `useLocationPermissions`                  | The two async functions                       | Our other modules do it so          |
| No MapLibre                               | `"maplibre"` on every platform                | Google needs a key and billing      |
| `GoogleStreetView`, `openLookAroundAsync` | Not built                                     | Rarely used. Listed in the docs     |

### How it works

**Android, MapLibre.** `org.maplibre.gl:android-sdk` 13.8.0 (BSD-2). Its `MapView` is a
`GLSurfaceView` unless `textureMode` is on. A `SurfaceView` is a layer of its own that the system
moves after the page, so it lags behind a scroll and lies over its neighbours' rounded corners
**[assumed]**. We use `textureMode`, so the map moves and clips with the page, as `textureView` does
for video, and measure both. Markers are symbols of a `GeoJsonSource` drawn by MapLibre itself, so
a thousand of them are one layer, not a thousand views. Lines and shapes are layers too. The map
finds which one a tap hit with `queryRenderedFeatures`.

**Android, Google.** `play-services-maps` 20.1.0. Its code is in Google Play services, so it adds
little to the app **[assumed]**. A `MapView`, with its lifecycle passed on from the activity.
Google's own renderer chooses its surface; `GoogleMapOptions` has no texture switch, so scrolling
is measured as it is **[source]**. The key goes into the manifest as
`com.google.android.geo.API_KEY`, from the config, at build time.

**iOS, Apple.** `MKMapView` from MapKit. No key, nothing added to the app. `MKPointAnnotation` with
`MKMarkerAnnotationView` for markers (title, tint, SF Symbol, picture), overlays for the rest.

**iOS, MapLibre.** The `MapLibre` Swift package 7.1.0 (BSD-2), linked only when chosen. Same
approach as Android. The framework requires iOS 15.5 or later.

**The web.** MapLibre GL JS (BSD-3) or the Maps JavaScript API, loaded with `import()` when the
first map appears, so a page without a map loads neither. On the server the component renders an
empty box of its size.

**Updating.** The arrays are sent whole when they change, as JSON, and the native side compares them
by `id` and changes only what differs. Markers without an `id` get one from their place in the
array. A thousand markers are about 80 kB of JSON **[assumed]**: fine when they change, not on every
frame.

**The camera.** `cameraPosition` is where the map starts. When the page gives a new one, the map
moves there. While the user moves it, the prop does not pull it back. `setCameraPosition` with a
`duration` animates, as Google's does; Apple and MapLibre take the same.

**Scrolling with a map in the page.** A vertical drag that starts on the map pans the map, as in
Expo and in Google's own apps. The map's view asks its parents not to take the touch
(`requestDisallowInterceptTouchEvent` on Android; on iOS a gesture inside `MKMapView` wins already).
A map that should not move in a list gets `uiSettings={{ scrollGesturesEnabled: false, ... }}` and
then the page scrolls over it.

**What is measured.** A page with three maps between text, flung up and down twenty times, release
build: the main thread's time per frame (`dumpsys gfxinfo` and Lynx's own timing), with MapLibre in
both surface modes, and the same page without maps. A map while it pans: its own frame times.

### Configuration and keys

```js
// sveltynx.config.js
maps: {
	android: "maplibre", // or "google" (default)
	ios: "apple", // or "maplibre"
	web: "maplibre", // or "google"
	googleMapsApiKey: { android: process.env.GOOGLE_MAPS_ANDROID_API_KEY, web: process.env.GOOGLE_MAPS_WEB_API_KEY },
}
```

Without `googleMapsApiKey`, the build reads those two environment variables. Keys never go in the
repository.

**What the developer must create for Google** (we cannot, and cannot test it):

1. A Google Cloud project with **billing on** (a card; Google's free monthly credit covers small
   apps).
2. Turn on **Maps SDK for Android** and, for the website, **Maps JavaScript API**.
3. Two API keys, under _APIs & Services → Credentials_:
   - Android: restricted to _Android apps_, with the app id from `sveltynx.config.js` and the SHA-1
     of each signing key (the debug keystore's, and the release or Play App Signing one).
   - Web: restricted to _Websites_, with the site's address. It ends up in the page, which is
     normal for this key.
4. For the web, a **Map ID** if the map should use Google's cloud styles or advanced markers.

### Size and permissions

| Choice           | Adds to the app                                   | Permission                                     |
| ---------------- | ------------------------------------------------- | ---------------------------------------------- |
| Android Google   | Small: the code is in Play services **[assumed]** | None. Location only if shown                   |
| Android MapLibre | Native code, measured in the build                | None. Location only if shown                   |
| iOS Apple        | Nothing                                           | `NSLocationWhenInUseUsageDescription` if shown |
| iOS MapLibre     | A framework, measured in the build                | The same                                       |

The location permission is asked for only by `requestPermissionsAsync`, and declared only by apps
that turn `maps.userLocation` on, as `media.recording` does for the microphone. Apps that show the
user's dot also need it; an app with `@sveltynx/location` has it already.

## 2. Web views

### API

```svelte
<script lang="ts">
	import { WebView } from '@sveltynx/web-view';

	let web = $state.raw<WebView>();
</script>

<WebView
	bind:this={web}
	class="flex-1"
	source={{ uri: 'https://example.com' }}
	onmessage={(event) => console.log(event.nativeEvent.data)}
	onshouldstartloadwithrequest={(request) => request.url.startsWith('https://example.com')}
/>
```

The props, events and methods are `react-native-webview`'s, lower case: `source` (`uri`, `headers`,
`method`, `body`, or `html` with `baseUrl`), `injectedJavaScript`,
`injectedJavaScriptBeforeContentLoaded`, `originWhitelist`, `javaScriptEnabled`,
`domStorageEnabled`, `incognito`, `sharedCookiesEnabled`, `thirdPartyCookiesEnabled`,
`cacheEnabled`, `userAgent`, `applicationNameForUserAgent`, `allowFileAccess`,
`allowingReadAccessToURL`, `allowsBackForwardNavigationGestures`, `setSupportMultipleWindows`,
`setBuiltInZoomControls`, `setDisplayZoomControls`, `textZoom`, `scalesPageToFit`, `scrollEnabled`,
`nestedScrollEnabled`, `mediaPlaybackRequiresUserAction`, `allowsInlineMediaPlayback`,
`webviewDebuggingEnabled`. Events: `onloadstart`, `onload`, `onloadend`, `onloadprogress`, `onerror`,
`onhttperror`, `onmessage`, `onnavigationstatechange`, `onshouldstartloadwithrequest`,
`onfiledownload`, `onopenwindow`, `oncontentprocessdidterminate` / `onrenderprocessgone`.
Methods with `bind:this`: `goBack`, `goForward`, `reload`, `stopLoading`, `postMessage`,
`injectJavaScript`, `requestFocus`, `clearCache`, `clearHistory`. `renderLoading` and `renderError`
are the snippets `loading` and `error`, shown over the view.

Events keep RN's shape, `{ nativeEvent: { ... } }`, so handlers written for it work unchanged.

The page talks back with `window.ReactNativeWebView.postMessage(string)`, the same name as in React
Native, so pages already written for it work. The app's `postMessage(data)` reaches the page as a
`message` event on `window`.

### Navigation, and why the answer may come later

Svelte runs on the main thread. Android asks `shouldOverrideUrlLoading` on that same thread and
wants the answer before it returns, so it cannot wait for JavaScript. React Native blocks its UI
thread while its own JavaScript thread answers; we have no second thread to wait for.

- Without `onshouldstartloadwithrequest`, the native side decides alone: an address that matches
  `originWhitelist` (default `http://*`, `https://*`, `about:*`) opens in the view, any other is
  opened by the system (`tel:`, `mailto:`, another app's links, the store).
- With it, on **Android**, a navigation of the top frame by `GET` is stopped, JavaScript is asked,
  and on `true` the view loads that address. Navigations with a body (a form's `POST`) are not asked
  about, as they cannot be started again the same way. On **iOS** `WKNavigationDelegate` takes its
  answer later, so it simply waits. On the **web** a browser does not tell a page where its
  `<iframe>` goes, so it is never called there.
- `intent:` addresses on Android are opened only as a browsable link to another app, never to one
  of this app's own screens.

### Security

| Default                         | Android                                                                   | iOS                                            |
| ------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------- |
| Files                           | `allowFileAccess`, `allowContentAccess` and both `FromFileURLs` are false | `file://` only with `allowingReadAccessToURL`  |
| The bridge                      | `WebViewCompat.addWebMessageListener`, for the loaded page's origin only  | A message handler that checks frame and origin |
| Injected JavaScript             | Only into pages of that origin                                            | The same, main frame only                      |
| Mixed content                   | Never                                                                     | The system's                                   |
| Debugging (Chrome, Safari)      | In debug builds only, unless `webviewDebuggingEnabled`                    | The same (`isInspectable`)                     |
| Geolocation, camera, microphone | Refused                                                                   | Refused                                        |

`addJavascriptInterface`, which React Native uses on Android, gives its object to every frame of
every page **[source]**. `addWebMessageListener` from `androidx.webkit` takes the origins that may
use it, and Android checks them. It needs a WebView of 2021 or later; on an older one the bridge is
off and `onerror` says why. `messagingOrigins` lets more origins talk. An `html` source has the
origin of its `baseUrl`; without one it gets a private one, `https://web-view.invalid`, which
nothing on the network answers.

### Cookies

| Prop                       | What                                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------------------- |
| Default                    | The web view's own cookies, kept between starts, shared by all web views of the app            |
| `sharedCookiesEnabled`     | Also the app's `fetch` cookies: copied in before a page loads, and back after it, for its site |
| `incognito`                | None kept: a separate store that ends with the view                                            |
| `thirdPartyCookiesEnabled` | Android, default true as in React Native                                                       |

`sharedCookiesEnabled` is how a login in the page reaches the app's server, or the other way.
Incognito is `WKWebsiteDataStore.nonPersistent()` on iOS and an `androidx.webkit` profile on
Android, which needs WebView 2023 or later; without it `onerror` says so and nothing loads, rather
than leaking into the shared cookies.

### Files

- **Uploads.** `<input type="file">` opens the system's picker on Android (`onShowFileChooser`) and
  on iOS (WKWebView does it). Taking a photo from the page needs the camera permission, which a
  web view does not ask for.
- **Downloads.** With `onfiledownload` the app gets the address and decides. Without it Android hands
  it to the system's download manager, which shows it in a notification and puts it in Downloads,
  and iOS downloads it with `WKDownload` and opens the share sheet to keep it.

### The web

An `<iframe>`. `html` goes into `srcdoc`, in a sandbox without `allow-same-origin`, so it gets an
origin of its own and cannot read the app's. Messages are checked by `event.source` and by origin.
What a browser does not allow an app: to know where a page of another origin goes, to inject into
it, its history, its cookies, and pages that refuse to be framed (`X-Frame-Options`). The docs list
these.

### Scrolling inside a page

On Android a web view in a scrolling page takes a vertical drag while its page can still scroll,
then lets the page take over (`nestedScrollEnabled`, default true in a scrolling page). iOS does this
already. Measured like the maps.

## 3. Order to build it

| #   | Step                                          | Proof                                                                                                                                                                              |
| --- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | This document                                 |                                                                                                                                                                                    |
| 2   | `@sveltynx/web-view`: Android and the web     | A page checks itself: html and url sources, messages both ways, injection, a blocked address, an error, back and forward, a message from another origin dropped, `file://` refused |
| 3   | `@sveltynx/maps`: config, MapLibre on Android | Markers, a line, a shape, taps, camera, dark. A screenshot shows the tiles                                                                                                         |
| 4   | Maps on the web, both                         | MapLibre in Chrome; Google up to the missing key                                                                                                                                   |
| 5   | Google on Android                             | Builds with a key from the environment; without, the build stops with the message                                                                                                  |
| 6   | Scrolling, measured                           | Frame times with and without maps and web views                                                                                                                                    |
| 7   | iOS, one turn on the Mac                      | Both built and run in the Simulator                                                                                                                                                |

## What building it changed

- **Android cannot know a WebView's address of an `html` page.** `getUrl()` gives `about:blank` for
  `loadDataWithBaseURL` without a history address, so injected scripts went nowhere. The page is now
  loaded with its base address as the history address too, and trust is checked with the address
  that `onPageFinished` gets.
- **Chromium replaces a page that a script leaves right after it loads**, so it is not in the
  history. The check of back and forward now changes `source`, as an app would.
- **MapLibre GL JS 6 finds its worker next to its own file**, by an address that no bundler sees, so
  the built website had no worker and no tiles. The worker is imported with Vite's `?url` and given
  to `setWorkerUrl`.
- **On the web, a function the app puts into a frame sends its messages from the app's window**, not
  the frame's, so they were dropped. The bridge for a page of the app's own origin is now made
  inside the frame. Such a page gets it only after it has loaded: a browser has no moment before
  the page's own scripts. `injectedJavaScriptBeforeContentLoaded` works on the web only for `html`.
- **Scrolling, measured** on the shared emulator (no GPU, release build, 16 flings with
  `dumpsys gfxinfo`): a page of text alone, 182 frames, p50 65 ms, p90 93 ms, p99 121 ms; the same
  page with three MapLibre maps and a web view, 235 frames, p50 69 ms, p90 97 ms, p99 113 ms. The
  emulator is slow for everything; the maps add little to it. A phone with a GPU will tell more.
- Google's map on Android is built with a placeholder key and compiles; it is not run, as it needs a
  real key. Without a key the build stops with the message.
- **iOS.** Release builds on an iPhone 17 Pro Simulator (iOS 26.5) passed all 10 WebView checks
  and all 7 map checks on each engine. Both maps drew dark tiles, three pins after the update, a
  line, a polygon and a circle. Marker, polygon, circle and empty-map taps reached the page on
  both. The new window opened Safari, the 1 KB download opened the share sheet, and the file
  input opened the Files picker. The Simulator refused the telephone link.
  MapKit now takes the camera width in projected map points. SwiftPM sets a compiler condition
  when it links MapLibre, so switching engines also recompiles the Swift code that picks one.
  MapLibre uses its native expression initializer, reports immediate camera changes and lets
  its own gestures and the page's tap recognizer run together. The 400 ms camera request gave
  two events on Apple's map and five on MapLibre. Apple's region update came back immediately. WebKit reads the title from the
  finished document, and the native Svelte wrapper converts Lynx's numeric history flags to
  booleans. Incognito keeps its own cookies even with cookie sharing enabled.
  Eight flings per engine with three maps and a web view mostly scrolled steadily, with brief
  pauses in both captures. In 30 fps screen recordings, the median gap between visibly changed
  frames during the swipes was 33 ms on both engines. The largest gaps were 100 ms for Apple
  Maps and 133 ms for MapLibre. The Animation Hitches instrument does not support the Simulator,
  so these numbers describe the recordings.

## Links

- expo-maps 58.0.11 (MIT), react-native-webview 14.0.1 (MIT), read from npm.
- [MapLibre Native](https://github.com/maplibre/maplibre-native) (BSD-2),
  [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) (BSD-3),
  [OpenFreeMap](https://openfreemap.org), data © OpenStreetMap contributors (ODbL, which needs the
  attribution MapLibre shows).
- [Maps SDK for Android: API keys](https://developers.google.com/maps/documentation/android-sdk/get-api-key)
- [`WebViewCompat.addWebMessageListener`](https://developer.android.com/reference/androidx/webkit/WebViewCompat#addWebMessageListener(android.webkit.WebView,java.lang.String,java.util.Set%3Cjava.lang.String%3E,androidx.webkit.WebViewCompat.WebMessageListener))
- [Android WebView security](https://developer.android.com/privacy-and-security/risks/webview-unsafe-file-inclusion)
