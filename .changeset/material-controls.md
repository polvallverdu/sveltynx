---
"@sveltynx/android": minor
"@sveltynx/kit": minor
"@sveltynx/cli": minor
---

`@sveltynx/kit/material` has Android's own Material 3 controls, with the names and props of Expo UI's Jetpack Compose components: `Button`, `FilledTonalButton`, `OutlinedButton`, `TextButton`, `Switch`, `Checkbox`, `LinearProgressIndicator`, `CircularProgressIndicator` and `MaterialTheme` (`seedColor`, `colorScheme`, `colorOverrides`). Their colors are the phone's (Material You) unless given. The copied-in `Button`, `Switch`, `Checkbox`, `Progress` and `Spinner` use them on Android, in the colors of `src/theme.json`. Give one `native={false}`, or set `controls.native = false` from `@sveltynx/kit/components`, to draw them with Lynx elements as before
