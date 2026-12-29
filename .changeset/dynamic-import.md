---
"@sveltynx/build": patch
---

`import()` works on the phone, also inside packages: what it loads is in the app's own bundle. It was in a separate one before, which the main thread does not get. An app that set `dynamicImportMode` in `lynx.config.js` keeps its own choice, and no longer needs `"eager"`.
