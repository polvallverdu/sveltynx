---
"@sveltynx/build": minor
"@sveltynx/kit": minor
"sveltynx": minor
---

`await` in components works on the phone. The phone's build reads `compilerOptions` of `sveltekit()` in `vite.config.js`, so `experimental: { async: true }` there is for the website and the phone. It also takes `runes`, `preserveWhitespace`, `accessors`, `immutable`, `compatibility` and `warningFilter`, and names the options it does not use. A row of a `List` that awaits something waits by itself. An error while a page draws now shows `+error.svelte`, as on the website, and errors reach a `<svelte:boundary>` through `handleError`
