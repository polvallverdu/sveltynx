---
"sveltynx": minor
"@sveltynx/kit": minor
"@sveltynx/android": minor
"@sveltynx/ios": minor
---

Elements move from one place to the next, as in the transition patterns of Material Design, with the web's own names for it.

- Give an element the same `style="view-transition-name: cover-1"` on two pages, and the phone moves it from its place on one to its place on the other, also when going back. A card can become a whole page.
- `startViewTransition(() => (open = true))` from `@sveltynx/kit/transitions` does the same within a page: a button becomes a sheet.
- `view-transition-class` says how something comes and goes: `expand`, `from-top`, `from-right`, `from-bottom`, `from-left`, and `slide-left` or `slide-right` for one tab in place of another.
- On Android the tabs of `Tabs` fade into each other.
- A website does all of it after `pageTransitions()` in its layout, and its other pages come from the right, as on Android.
- What is `position: fixed` on a page goes with that page. It stayed over the pages opened after it, and over other tabs.
