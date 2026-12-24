---
"@sveltynx/kit": patch
"@sveltynx/build": patch
---

Apps with `@sveltejs/adapter-cloudflare` answer the first request in development. It failed with an error 500, as Vite found parts of `@sveltynx/kit` only then

`sveltynx dev` no longer writes over the packages that Vite prepared for the website when it asks SvelteKit what a file of remote functions has
