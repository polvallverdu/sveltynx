---
"@sveltynx/cli": minor
"@sveltynx/kit": minor
"@sveltynx/android": minor
---

`Header` is the system's own bar on the phone: UIKit's on iOS and Material's on Android. It takes buttons as `items` and `leadingItems`, a `large` title, and `transparent` to float over a map or a photo, which `NavigationBar` of `@sveltynx/kit/ui` has too. `native={false}` draws the bar of before, and so do the snippets `start` and `actions`, as the system's bar takes only buttons. Copy it again with `sveltynx add Header --force`.
