---
"@sveltynx/kit": patch
---

On iOS, the secondary `Button` has the theme's `secondary` color, with its words in `secondary-foreground`. SwiftUI drew it as a pale shade of `secondary-foreground` before, which could not be seen on a card of that color.
