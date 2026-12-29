---
"@sveltynx/cli": patch
"create-sveltynx": patch
---

On iOS, the question before a sign-in with `openAuthSessionAsync` says the app's `name` from `sveltynx.config.js`. It said "App" before. `CFBundleName` in `ios.infoPlist` gives another one. The next `sveltynx ios` changes the Xcode project of an app that exists, unless its `PRODUCT_NAME` is no longer `App`. Commit that change: the project is a part of the iOS runtime version, so updates made after it are for apps built with it.
