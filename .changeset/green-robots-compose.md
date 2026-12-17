---
"@sveltynx/android": minor
"@sveltynx/kit": minor
"@sveltynx/cli": minor
"sveltynx": minor
---

Add Jetpack Compose views on Android through `@sveltynx/kit/jetpack-compose`, after Expo UI. A `Host` holds one Compose tree (`Row`, `Column`, `Button`, `Card`, `Switch`, `Slider`, `TextField`, `SearchBar`, `DropdownMenu`, `NavigationBar`, `TopAppBar` and more), which Compose lays out, sizes and draws with Material 3. Views take `modifiers` from `@sveltynx/kit/jetpack-compose/modifiers`. A view outside a `Host` makes its own.

`@sveltynx/kit/ui` is Jetpack Compose on Android, and its `NavigationBar` is Material's top app bar. The copy-in `Switch`, `Checkbox`, `Progress` and `Spinner` use Compose with colors from the app theme. The `native-search-bar` and `native-navigation-bar` elements are gone: use `SearchBar` and `NavigationBar`.
