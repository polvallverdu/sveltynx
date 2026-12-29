---
"sveltynx": patch
---

With `onlayoutchange` on a view, the views after it no longer keep an older place when something else changes in the same moment. On iOS this left a white band over the keyboard, as high as the tab bar, in the tabs after the one with the handler.
