---
"@sveltynx/ios": minor
"@sveltynx/kit": minor
"@sveltynx/core": minor
---

The iPad code was tried on iPadOS 26, and `Tabs` is iPadOS's own floating bar at the top of a wide window there, from iPadOS 18 on. It moves to the bottom while the window gets narrow, and the screens stay as they are. `--safe-top` counts the three buttons of a free window, so no header is under them. `:hover` follows the pointer and an Apple Pencil over the screen.
