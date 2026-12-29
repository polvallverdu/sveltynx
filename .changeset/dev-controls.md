---
"@sveltynx/kit": patch
---

The controls show while you develop, also on a page that a link opened and with `ssr = false`. Vite prepared the package without the `sveltynx()` plugin, so there `Header` had no height and a `Button` no words. An app that has `optimizeDeps: { exclude: ['@sveltynx/kit'] }` for this can take it out.
