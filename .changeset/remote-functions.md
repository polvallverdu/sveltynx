---
"@sveltynx/build": minor
"@sveltynx/kit": minor
"sveltynx": minor
---

SvelteKit's remote functions work on the phone: `query`, `query.batch`, `command`, `form` and `prerender` in a `*.remote.ts` call your server, and nothing else of the file gets into the app. `query.live` does not work there yet, and says so. On the website, `{...form}` and other spreads on an element keep their attachments
