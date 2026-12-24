---
"@sveltynx/kit": patch
---

On iOS, the label of a filled `ui.Button` has the theme's `primary-foreground`. SwiftUI wrote it white on any `primary`, so it could not be read in a dark theme whose `primary` is nearly white.
