# Widgets and Live Activities

A design, written on 18 December 2026, before any of it is built.

How sure each statement is:

- **[source]**: read in source code or official docs. The links are at the end.
- **[assumed]**: known from experience or worked out, and not checked. Building it has to check it.

[What building it changed](#what-building-it-changed) says what has since been run.

## The decisions

1. One package, `@sveltynx/widgets`. It has home screen widgets on both phones, Live Activities on
   iOS, and the same Live Activity API on Android. There, a Live Activity is an ongoing notification
   with progress, which Android 16 calls a Live Update.
2. Widgets cannot run Lynx, so a widget is not a Svelte page. It is a **template** made of a few
   elements: `column`, `row`, `stack`, `text`, `image`, `spacer`, `progress` and `timer`. The
   app writes it in TypeScript.
3. The template and the data are separate. The layout function gets **placeholders** for its props,
   not values. The app runs it, sends the template to the phone once, and later sends only data. A
   server can then update a Live Activity with data alone, on both phones.
4. No JavaScript runs in the widget. SwiftUI draws the template in a widget extension on iOS.
   Jetpack Glance draws it on Android, in the app's own process.
5. `sveltynx.config.js` lists the widgets: names, sizes and descriptions. `sveltynx ios` adds a
   widget extension and an App Group. `sveltynx android` adds one receiver for each widget. Only an
   app that installs the package gets any of this.
6. A tap opens a link of the app, such as `myapp://orders/12`. The app's routes already handle such
   links.
7. The names are Expo's (`createWidget`, `updateSnapshot`, `createLiveActivity`, `start`,
   `update`, `end`, the push tokens), so its guides still help.

## How others do it

**Expo's `expo-widgets`** **[source]**. A widget is a React component with a `'widget'`
directive, made of `@expo/ui` SwiftUI views. The bundler moves the function's body into a separate
bundle. That bundle runs in a JavaScript engine inside the widget extension, with the props. Module
scope, imports and hooks are not available there. `updateSnapshot(props)` and
`updateTimeline(entries)` update a widget, and `createLiveActivity(name, layout)` makes a Live
Activity. Its layout returns the regions `banner`, `compactLeading`, `compactTrailing`, `minimal`
and `expanded…`. Android needs `enableAndroid`. There, widgets support only `updateSnapshot`, with
Jetpack Compose views. Live Activities and timelines are iOS only.

**`react-native-android-widget`** **[source]**. Android only. JSX with its own elements
(`FlexWidget`, `TextWidget`, `ImageWidget`…). A JavaScript task handler renders a widget whenever
Android asks for one. A click either opens the app, opens a URI or calls the handler.

What we take:

| From                          | What                                                                     |
| ----------------------------- | ------------------------------------------------------------------------ |
| `expo-widgets`                | The names, the config's fields, the Live Activity regions                |
| `react-native-android-widget` | A small set of our own elements, not the platform's whole UI kit         |
| Neither                       | No JavaScript engine in the widget, and the same features on both phones |

Why not a JavaScript engine in the widget, as Expo does:

- iOS has JavaScriptCore, which costs nothing to add. On Android the only engine in the app is
  inside Lynx. Starting it in a broadcast receiver takes time and memory that a widget does not
  have **[assumed]**. Expo brings Hermes for this.
- Android widgets and notifications would then need JavaScript for every push. A template needs
  only the data.
- A template is a few kilobytes of JSON, and drawing one is plain SwiftUI or Glance.

What a template costs the developer: a placeholder is not a value. `props.count > 0 ? a : b` in the
layout cannot work, because the layout runs before there is a count. The template has `when` and
`each` for this, and the app can send ready-made text (`"3 left"`). The docs show this first.

## 1. Writing a widget

```ts
// src/lib/widgets.ts
import { column, createWidget, progress, row, spacer, text, timer, when } from "@sveltynx/widgets";

export const orders = createWidget<{
	title: string;
	status: string;
	progress: number;
	done: boolean;
}>("Orders", (props, { family }) =>
	column({ padding: 14, spacing: 6, link: "myapp://orders" }, [
		text(props.title, { size: 15, weight: "semibold", lines: 1 }),
		text(`Now: ${props.status}`, { color: "secondary" }),
		spacer(),
		when(props.done, text("Delivered ✓", { color: "green" }), progress(props.progress)),
		family === "systemSmall" ? null : text("Tap to open", { size: 11, color: "secondary" }),
	]),
);
```

```svelte
<script lang="ts">
	import { orders } from "#lib/widgets";
	await orders.updateSnapshot({ title: "Pizza", status: "Baking", progress: 0.4, done: false });
</script>
```

`family` is a real value. The layout runs once for each size, so ordinary JavaScript can choose by
it. Only `props` are placeholders.

### The elements

| Element                        | iOS (SwiftUI)               | Android (Glance)                       |
| ------------------------------ | --------------------------- | -------------------------------------- |
| `column(style, children)`      | `VStack`                    | `Column`                               |
| `row(style, children)`         | `HStack`                    | `Row`                                  |
| `stack(style, children)`       | `ZStack`                    | `Box`                                  |
| `text(content, style)`         | `Text`                      | `Text`                                 |
| `image(src, style)`            | `Image(uiImage:)`           | `Image(ImageProvider(bitmap))`         |
| `spacer(size?)`                | `Spacer`                    | `Spacer` with `defaultWeight()`        |
| `progress(value, style)`       | `ProgressView(value:)`      | `LinearProgressIndicator`              |
| `timer(date, style)`           | `Text(date, style: .timer)` | `Chronometer`, in `AndroidRemoteViews` |
| `when(condition, then, else?)` | Chosen when drawn           | Chosen when drawn                      |
| `each(list, item => element)`  | Repeated when drawn         | Repeated when drawn                    |

The style of any element: `padding`, `background`, `radius`, `width` and `height` (a number or
`"fill"`), `grow`, `align`, `spacing` (rows and columns), and `link`. Text adds `size`, `weight`,
`color`, `align`, `lines` and `design: "monospaced"`.

Colors are `#rrggbb`, `#rrggbbaa`, `{ light, dark }`, or a name: `primary`, `secondary`, `accent`
(the app's own), `background`, `red`, `green`, `blue`, `orange`… A widget with no `background`
gets the system's widget background.

A timer counts by itself, without updates: SwiftUI's `.timer` style and Android's `Chronometer` both
do. Its date is a placeholder like any other prop.

An image is a file that the app put in `sharedDirectory`. Both the extension and the widget can
read it. A widget cannot download anything when it is drawn, on either phone.

Not in the first version: buttons that run code without opening the app (App Intents on iOS 17,
broadcasts on Android), lists that scroll, widgets that the user configures, and fonts of the app's
own.

### How a placeholder becomes a template

`props` is a `Proxy`. `props.title` is an object that turns into `{"$": "title"}` in JSON, and into
`title` inside a text. A template literal such as `` `Now: ${props.status}` `` keeps
working. Native code walks the template, puts in the values and formats numbers. `each` gives
`item.name` the path `$0.name`, where `$0` is the item of the outer `each`.

```json
{
	"t": "column",
	"padding": 14,
	"c": [
		{ "t": "text", "v": "Now: status", "color": "secondary" },
		{
			"t": "when",
			"if": { "$": "done" },
			"yes": { "t": "text", "v": "Delivered ✓" },
			"no": { "t": "progress", "v": { "$": "progress" } }
		}
	]
}
```

### Families and sizes

The families are Expo's: `systemSmall`, `systemMedium` and `systemLarge` on both phones, and
`accessoryCircular`, `accessoryRectangular` and `accessoryInline` on the iOS lock screen. The layout
runs for each family that the widget's config lists.

Android widgets have no families, only sizes. A widget lists them as cells: small is 2×2, medium
4×2 and large 4×4. Glance's `SizeMode.Responsive` keeps one layout for each size and draws the
closest one when the user resizes the widget **[source]**. Before Android 12, Glance picks it from
the size the launcher reports.

### Light and dark

Colors with both values, and the named ones, follow the phone. SwiftUI does this with dynamic
colors. Glance does it with `ColorProvider(day, night)`, which sends both colors to the launcher on
Android 12 and newer. Older Android picks one when the widget is drawn **[source]**.

### Data, timelines and refreshing

```ts
interface Widget<Props> {
	updateSnapshot(props: Props): Promise<void>;
	/** Entries take turns at their dates without the app. */
	updateTimeline(entries: { date: Date; props: Props }[]): Promise<void>;
	getTimeline(): Promise<{ date: Date; props: Props }[]>;
	reload(): Promise<void>;
	/** Android: asks the launcher to put the widget on the home screen. iOS cannot. */
	requestPinAsync(): Promise<boolean>;
}
function reloadAllWidgets(): Promise<void>;
const sharedDirectory: string; // a file:// folder that widgets can read
```

The app writes the template and the data to shared storage: the App Group's `UserDefaults` on iOS,
`SharedPreferences` on Android. Then it asks the phone to draw again. On iOS,
`WidgetCenter.reloadTimelines(ofKind:)` does this. On Android, `GlanceAppWidget.update` does.

A timeline is a list of entries with dates. iOS shows each entry at its date on its own. Android
has no timelines, so the widget sets an inexact alarm for the next entry. That alarm needs no
permission.

Limits that the docs must state:

- **iOS** gives a widget a budget of roughly 40 to 70 reloads a day **[source]**. A reload asked by
  the app while it is open does not count. A timeline uses no budget, so plan ahead with one.
- **Android** draws when the app asks, with no budget. `updatePeriodMillis` cannot be under 30
  minutes, and we leave it at 0: the app updates the widget itself.
- Neither phone runs the app to fill a widget. A widget shows its last data, or its `placeholder`
  props until the app has run once.

## 2. Live Activities

```ts
import { column, createLiveActivity, progress, row, text, timer } from "@sveltynx/widgets";

export const delivery = createLiveActivity<{ status: string; progress: number; eta: number }>(
	"Delivery",
	(props) => ({
		banner: column({ padding: 16, spacing: 8 }, [
			text(props.status, { weight: "semibold" }),
			progress(props.progress),
		]),
		compactLeading: text("🍕"),
		compactTrailing: timer(props.eta, { style: "timer" }),
		minimal: text("🍕"),
		expandedCenter: text(props.status),
		expandedBottom: progress(props.progress),
		android: {
			title: props.status,
			progress: props.progress,
			shortText: "Pizza",
			timer: props.eta,
		},
	}),
);

const activity = await delivery.start(
	{ status: "Baking", progress: 0.2, eta: Date.now() + 9e5 },
	"myapp://orders/12",
);
await activity.update({ status: "On the way", progress: 0.6, eta: Date.now() + 4e5 });
await activity.end("default");
```

```ts
interface LiveActivityFactory<Props> {
	start(props: Props, url?: string): Promise<LiveActivity<Props>>;
	getInstances(): LiveActivity<Props>[];
}
interface LiveActivity<Props> {
	readonly id: string;
	update(props: Props): Promise<void>;
	end(policy?: "default" | "immediate" | { after: Date }, props?: Props): Promise<void>;
	/** iOS: this activity's ActivityKit token. Android: null, the server uses the device's FCM token. */
	getPushToken(): Promise<string | null>;
	addPushTokenListener(listener: (token: string) => void): Subscription;
}
function addPushToStartTokenListener(listener: (token: string) => void): Subscription; // iOS 17.2+
function areActivitiesEnabled(): boolean;
```

### iOS

One `ActivityAttributes` type, `SveltynxActivityAttributes`, serves every Live Activity of the
app. Its attributes hold the activity's `name` and its `url`. Its `ContentState` is the props, as
any JSON object. The extension has one `ActivityConfiguration`. It finds the activity's template
by `name` in the App Group, which the app wrote there before `start`.

The same Swift file is compiled into the app's module and into the extension. ActivityKit matches
them by the type's name **[assumed]**, as other React Native libraries do it so.

A server updates an activity with ActivityKit's push. The props are the `content-state`:

```json
{
	"aps": {
		"timestamp": 1765000000,
		"event": "update",
		"content-state": { "status": "On the way", "progress": 0.6, "eta": 1765000400000 }
	}
}
```

Push to start (iOS 17.2) sends `"event": "start"`, `"attributes-type": "SveltynxActivityAttributes"`
and `"attributes": { "name": "Delivery", "url": "myapp://orders/12" }`. The app must have run once,
so that the template is in the App Group. `addPushToStartTokenListener` writes every template there
for this reason.

The app needs `NSSupportsLiveActivities` in Info.plist. A server also needs the `aps-environment`
entitlement, which `widgets.enablePushNotifications` adds. `frequentUpdates` adds
`NSSupportsLiveActivitiesFrequentUpdates`.

### Android: the same API, as a Live Update

Android 16 promotes an ongoing notification to a Live Update: a chip in the status bar and a place
at the top of the notifications **[source]**. Only the platform's own styles can be promoted, not
custom views. So the layout's `android` part is not a template of elements. It names the parts of a
notification, and they can be placeholders too:

| `android` field | Android 16 and newer                          | Before 16                  |
| --------------- | --------------------------------------------- | -------------------------- |
| `title`, `text` | Title and text                                | The same                   |
| `progress`      | `Notification.ProgressStyle`, 0 to 1          | `setProgress(1000, value)` |
| `shortText`     | `setShortCriticalText`: the status bar's chip | Not shown                  |
| `timer`         | `setWhen` with a countdown chronometer        | The same                   |
| `dismissAt`     | `setTimeoutAfter`: Android takes it away      | The same, from Android 8   |
| `icon`          | The small icon, from the app's drawables      | The same                   |

`start` posts the notification with `setOngoing(true)` and `setRequestPromotedOngoing(true)`. The
manifest gets `POST_PROMOTED_NOTIFICATIONS`, a normal permission. It also needs
`POST_NOTIFICATIONS` from Android 13. `start` asks for it, as `@sveltynx/notifications` does. A tap
opens `url`. `end` removes the notification.

A server updates it through Firebase. That works only if the app also uses
`@sveltynx/notifications` with a `google-services.json`. A data message with a
`sveltynx.liveActivity` field goes to this package instead of becoming a notification:

```json
{
	"message": {
		"token": "…",
		"data": {
			"sveltynx.liveActivity": "{\"id\":\"…\",\"name\":\"Delivery\",\"event\":\"update\",\"props\":{…}}"
		}
	}
}
```

`getPushToken()` is `null` on Android. The server uses the device's FCM token and the activity's
`id`.

## 3. What the command line does

```js
// sveltynx.config.js
export default defineConfig({
	widgets: {
		groupIdentifier: "group.com.example.app", // the default: group.<id>
		bundleIdentifier: "com.example.app.widgets", // the extension's, the default too
		enablePushNotifications: true, // aps-environment, for Live Activities from a server
		frequentUpdates: false,
		widgets: [
			{
				name: "Orders", // the name given to createWidget
				displayName: "Orders",
				description: "Where your order is",
				supportedFamilies: ["systemSmall", "systemMedium"],
				placeholder: { title: "Pizza", status: "Baking", progress: 0.4, done: false },
				android: { resizeMode: "horizontal|vertical" }, // or false: iOS only
			},
		],
	},
});
```

Nothing happens unless the app uses `@sveltynx/widgets`. `findModules` already tells this.

**iOS** (`ios-widgets.ts`, beside the share extension's `ios-sharing.ts`):

- A target `SveltynxWidgets`, of the type `app-extension`, written into `project.pbxproj` between
  markers and embedded in the app. This is how the share extension does it. Its Swift is the
  package's `ios/Shared` folder and its `extension` folder, joined into one file in
  `.sveltynx/ios/widgets/`.
- Its Info.plist has `NSExtensionPointIdentifier = com.widgetkit-extension` and the App Group. Its
  entitlements have the App Group.
- The app gets the App Group, `NSSupportsLiveActivities`, and `aps-environment` when push is on.
- The CLI writes the extension's `WidgetBundle` itself, with one `Widget` struct for each widget in
  the config. Swift wants a separate type for each, as `Widget` is made with `init()` alone.
- The extension's deployment target is iOS 16.1, as ActivityKit needs. Widgets themselves need iOS
  14. The app stays at iOS 15. On iOS 15 it simply has no Live Activities.

**Android** (in the package's `build.gradle.kts`, as `@sveltynx/sharing` does it):

- `app.properties` gets the widget list as JSON.
- Gradle writes, into the build folder: a `GlanceAppWidgetReceiver` subclass for each widget, the
  `<receiver>` entries, and `res/xml/sveltynx_widget_<name>.xml` with `minWidth`, `minHeight`,
  `targetCellWidth`, `targetCellHeight`, `resizeMode`, `description` and a preview layout.
- The manifest of `main` has the module, the alarm receiver and the Live Update permissions.

## 4. Size and cost

- An app without the package gets nothing.
- On Android, Compose is in every Sveltynx app already, for `native-compose-host`. Glance adds
  `androidx.glance:glance-appwidget` **[assumed: a few hundred kB before R8]**. Writing
  `RemoteViews` by hand would save that. But it would mean an XML layout for each element and each
  size rule, and our own code for colors and rounding on old phones. Glance already has all of that.
- On iOS the extension is a separate small program. A widget extension may use about 30 MB of
  memory **[assumed]**. A template is drawn with plain SwiftUI, with no engine.
- JavaScript makes a template in well under a millisecond, and only when the app updates a widget.

## 5. On the web

`createWidget` and `createLiveActivity` work, and their functions do nothing. `isAvailable` is
false. A page can call them without asking where it runs.

## 6. How it is checked

- Unit tests: the placeholders and templates in TypeScript, the config, and the generated Xcode
  target and Android files.
- `examples/native/src/routes/widgets`: it updates a widget, pins it on Android, and starts,
  updates and ends a Live Activity. It checks what the phone reports back: the widget ids on
  Android, and the activities and their state on iOS.
- Android emulator: put the widget on the home screen, update it from the app, tap it and land on
  the page.
- One turn on the Mac: the widget in the Simulator, and the Live Activity in the Dynamic Island of an
  iPhone simulator.
- Push needs the user's Apple account and a Firebase project, and is listed for the user.

## What building it changed

Built on 18 December 2026. Android ran in a release build on a Pixel 8 emulator with Android 16.0
(API 36). iOS: see the last item.

- **No `placeholder` in the config.** Placeholder props are of no use without a template, and the
  template only comes when the app runs. Until then a widget shows the app's name.
- **`when` has `yes` and `no`, not `then` and `else`.** An object with a `then` key looks like a
  promise to `await`.
- **The props' type** maps interfaces too, not only `Record<string, unknown>`. The example's
  `svelte-check` found this.
- **Glance asks for WorkManager 2.7.1**, whose old Room looks for its database class by name. R8
  removed it, and the release app crashed at its start. The package now asks for WorkManager 2.12.0.
- **A running Glance session does not draw again for `update()` alone.** The module now changes a
  value in Glance's own state of the widget first, and the widget reads it while it draws.
- **`setRequestPromotedOngoing` and `setShortCriticalText` came with Android 16 QPR1 (36.1)**,
  not with 16.0. The module sets the extras that they set, `android.requestPromotedOngoing` and
  `android.shortCriticalText`. On the 16.0 emulator the notification shows with `ProgressStyle` and
  its countdown, but Android does not promote it: `canPostPromotedNotifications()` is false there.
  A phone with 36.1 has to show the chip.
- **Size.** The release APK of `examples/native` is 886 kB bigger with the package (65.26 against
  64.37 MB), 647 kB of it in code: Glance, WorkManager and Room. An app without the package gets none
  of it.
- **Store builds with extensions.** `sveltynx ios --store` refused every app with an extension.
  It now reads each target's entitlements file from the Xcode project, signs each extension with its
  own, and runs the same checks on the extension's program. It also checks that the extension's id
  starts with the app's, and that the versions are the same.

## Links

- Expo widgets: https://docs.expo.dev/versions/latest/sdk/widgets/
- react-native-android-widget: https://saleksovski.github.io/react-native-android-widget/
- WidgetKit, keeping a widget up to date: https://developer.apple.com/documentation/widgetkit/keeping-a-widget-up-to-date
- ActivityKit push notifications: https://developer.apple.com/documentation/activitykit/starting-and-updating-live-activities-with-activitykit-push-notifications
- Jetpack Glance: https://developer.android.com/develop/ui/compose/glance
- Android Live Updates: https://developer.android.com/develop/ui/views/notifications/live-update
