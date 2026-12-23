---
"@sveltynx/android": minor
"@sveltynx/kit": patch
---

On Android the page follows the keyboard on every frame, as Compose's `imePadding` does, where it jumped to its new height before. What is at its end moves on top of the keyboard, the focused field stays in sight, a `<scroll-view>` that shows its end keeps showing it, and the tabs stay in place until the keyboard has covered them.
