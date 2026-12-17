---
"@sveltynx/android": minor
"@sveltynx/kit": minor
"@sveltynx/cli": minor
"sveltynx": minor
---

`@sveltynx/kit/material` has Android's own Material 3 controls, with the names and props of Expo UI's Jetpack Compose components: `Button`, `FilledTonalButton`, `OutlinedButton` and `TextButton` with children, `leadingIcon`, `trailingIcon` and a 48-pixel touch area, `Text`, `Switch`, `Checkbox`, `LinearProgressIndicator`, `CircularProgressIndicator`, and `MaterialTheme` (`seedColor`, `colorScheme`, `colorOverrides`). `useMaterialColors()`, `getMaterialColors()` and `isDynamicColorAvailable()` give Material's 35 color roles, from the wallpaper (Material You) or a seed color. The copied-in `Button`, `Switch`, `Checkbox`, `Progress` and `Spinner` use them on Android, in the colors of `src/theme.json`. Give one `native={false}`, or set `controls.native = false` from `@sveltynx/kit/components`, to draw them with Lynx elements as before
