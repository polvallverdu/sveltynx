---
"@sveltynx/kit": minor
"@sveltynx/build": minor
"@sveltynx/cli": minor
"create-sveltynx": minor
---

`Button`, `Checkbox`, `Header`, `Progress`, `Segments`, `Select`, `Spinner`, `Switch` and `Tabs` come from `@sveltynx/kit/components`. They are the phone's own controls and take the colors of the app's `src/theme.json` by themselves, so an app writes `<Switch bind:checked label="Wi-Fi" />` and nothing else. `sveltynx add` no longer copies these nine, and a new app starts without them. Files that were copied before keep working. To move, delete them and import the same names from the package: the props are the same.

`@sveltynx/kit/ui` has its views under one name, `ui`: `<ui.Host><ui.Text>`. They are for a tree that SwiftUI and Compose lay out, and their names no longer stand next to the page's `Switch` and `Text` in an editor. `controls.style = 'glass'` and its colors moved to `controls` of `@sveltynx/kit/components`.
