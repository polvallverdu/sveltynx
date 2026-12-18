---
"@sveltynx/widgets": minor
"@sveltynx/cli": minor
"@sveltynx/notifications": patch
---

Add `@sveltynx/widgets`: home screen widgets on Android and iOS, and Live Activities, with the names of `expo-widgets`. A layout of a few elements is written once in TypeScript, and drawn with Jetpack Glance and SwiftUI. On Android a Live Activity is an ongoing notification, which Android 16 shows as a Live Update. `widgets` in `sveltynx.config.js` lists the widgets, and `sveltynx ios` adds the widget extension and its App Group. `sveltynx ios --store` now builds apps with extensions, each signed with its own entitlements. `@sveltynx/notifications` hands Firebase messages for a Live Activity to `@sveltynx/widgets`.
