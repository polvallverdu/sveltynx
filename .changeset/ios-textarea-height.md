---
"@sveltynx/ios": patch
---

On iOS a `textarea` without a height of its own is as high as its text. It counted its padding twice, and stayed a line too high after a line was taken out.
