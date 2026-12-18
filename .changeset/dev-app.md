---
"@sveltynx/cli": minor
"@sveltynx/build": minor
"@sveltynx/android": minor
"@sveltynx/ios": minor
"@sveltynx/camera": minor
"@sveltynx/dev-client": minor
---

The debug build is a development app, as Expo's development builds. `sveltynx dev` listens on the Wi-Fi and prints a QR code; scanning it, or a `sveltynx-dev://` link, opens the project. The app has a launcher, a developer menu (shake, three fingers, the menu key), a performance bar, an error screen with the lines of source, and says when the project needs native code that the app was built without. `android.inspector` adds Lynx DevTool. `@sveltynx/dev-client` has the functions of `expo-dev-client`. Release builds have none of it.
