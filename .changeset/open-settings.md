---
"sveltynx": minor
"@sveltynx/android": minor
"@sveltynx/ios": minor
---

`openSettings()` in `sveltynx/device` opens the app's page in the phone's settings, for a permission that the user refused for good. It answers when the user is back, so the page can look again. It is `false` if they did not open, and each call gets its answer. Build the app again to get it.
