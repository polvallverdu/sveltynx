---
"sveltynx": minor
"@sveltynx/build": minor
"@sveltynx/cli": minor
"@sveltynx/android": minor
"@sveltynx/ios": minor
"create-sveltynx": minor
"@sveltynx/localization": minor
---

Languages and regions. `@sveltynx/localization` has the functions of `expo-localization`, as Svelte state. `Intl`, `toLocaleString` and `localeCompare` work on the phone, with its own formatters, and only apps that use them get the code. `languages` in `sveltynx.config.js` lets the user choose the app's language in the phone's settings. Requests send `Accept-Language`. An Android app made before this needs `android:localeConfig="@xml/sveltynx_languages"` on `<application>` in its `AndroidManifest.xml`, and `locale|layoutDirection` in the `configChanges` of its activity.
