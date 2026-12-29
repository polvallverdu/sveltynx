---
"@sveltynx/ios": patch
---

On iOS, a screen reader finds the native components where they are drawn after a view around them moved, as with a `Button` in a `Sheet`, in a view that is dragged, or in one with a `transform`. They kept the place they had before.
