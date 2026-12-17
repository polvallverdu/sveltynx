---
"@sveltynx/ios": minor
"@sveltynx/kit": minor
"@sveltynx/cli": minor
"sveltynx": minor
---

Add SwiftUI views on iOS through `@sveltynx/kit/swift-ui`, after Expo UI. A `Host` holds one SwiftUI tree (`HStack`, `VStack`, `Button`, `Menu`, `Toggle`, `TextField`, `GlassEffectContainer` and more), which SwiftUI lays out, sizes and draws together. Views take `modifiers` from `@sveltynx/kit/swift-ui/modifiers`. The copy-in controls and tabs use the iOS system controls with colors from the app theme.

Add `@sveltynx/kit/ui`: `Host`, `Row`, `Column`, `Spacer`, `Text`, `Button`, `Switch`, `Checkbox`, `TextInput` and `NavigationBar`, which are SwiftUI on iOS, Material on Android and HTML on the website. `NavigationBar` is the system's navigation bar on iOS. A SwiftUI view outside a `Host` makes its own.
