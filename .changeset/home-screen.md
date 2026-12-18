---
"@sveltynx/quick-actions": minor
"@sveltynx/alternate-app-icons": minor
"@sveltynx/cli": minor
"@sveltynx/kit": minor
"@sveltynx/ios": minor
"create-sveltynx": minor
---

The home screen. `@sveltynx/quick-actions` puts actions in the menu of the app's icon, from `quickActions` in `sveltynx.config.js` or from the app, as `expo-quick-actions` does, and asks Android to pin a shortcut to the home screen. `@sveltynx/alternate-app-icons` lets the user choose the icon, as `expo-alternate-app-icons` does. The CLI makes every size of the icon from one PNG, on any computer: Android's adaptive icon with a themed shape and an icon for Android 7, iOS 18's dark and tinted looks, and the website's favicon and manifest, whose `shortcuts` are the quick actions. `android.adaptiveIcon` and `ios.icon` take a picture for each part
