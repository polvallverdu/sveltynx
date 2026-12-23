---
"@sveltynx/localization": patch
---

`getLocales()` and `getCalendars()` ask the phone once, and again when something changed. Each call took Android some milliseconds, which an app that writes numbers paid for each of them, such as while a slider moves.
