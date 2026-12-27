---
"sveltynx": minor
"@sveltynx/cli": minor
"@sveltynx/android": minor
"create-sveltynx": minor
"@sveltynx/notifications": minor
"@sveltynx/maps": minor
"@sveltynx/camera": minor
"@sveltynx/location": minor
"@sveltynx/sensors": minor
"@sveltynx/google-sign-in": minor
"@sveltynx/purchases": minor
"@sveltynx/purchases-ui": minor
"@sveltynx/store-review": minor
"@sveltynx/application": minor
---

One project builds for phones, Android TV, Android XR and Meta Quest.

- `android: { tv: true }` in `sveltynx.config.js` puts the app in the launcher of Android TV and Google TV, with a banner made of the icon and the name, or `tv: { banner: "banner.png" }`.
- `android: { headset: { width, height } }` is the window's first size on Android XR and Meta Quest, in dp.
- `device.isTV` and `device.isHeadset` from `sveltynx/device`, the classes `tv` and `headset` on the page, and Tailwind's variants `tv:` and `headset:` from `sveltynx/tailwind`.
- `sveltynx android --quest`, with `--build`, `--release` or `--store`, makes the build for Meta Quest: Meta's manifest, and no Google Play services or Firebase. Maps use MapLibre and the camera reads codes with ZXing there. Push tokens, Google sign-in, RevenueCat, the install referrer and the Play Store's review fail with a clear error or `false`, and Meta's refused permissions are left out.

An Android project made before needs two lines in `android/app/build.gradle.kts` for `--quest`, which the command prints.
