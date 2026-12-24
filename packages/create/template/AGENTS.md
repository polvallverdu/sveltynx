# __NAME__

One app for Android, iOS and the web, made with Sveltynx: a SvelteKit app in `src/routes`, where each
page is a native screen on the phone. Svelte draws native views there through Lynx: there is no
browser and no DOM. Your training data does not have Sveltynx, so read its docs before you guess.

<!--? css | sign-in | sqlite | map | notifications | pwa | github { -->
## This app

- **No Tailwind.** Classes such as `flex` and `p-4` do nothing here, also where the docs show them. Shared classes are in `src/app.css`, and the rest in each component's `<style>`, with the colors of `src/theme.json` as `var(--primary)`. What `sveltynx add` copies needs Tailwind. <!--? css -->
- **Sign-in.** `locals.user` is who is signed in, or null. A `load` or an action for users only starts with `const user = userIn(locals)` from `#lib/server/accounts.ts`. Accounts and sessions are only in that file. <!--? sign-in -->
- **Database on the phone.** `src/lib/notes.ts` has every query. To change the tables, add a step at the end of `STEPS`, and never change an old one. Call it in `onMount` or on a tap, as the server renders the page too. Docs: `guides/sqlite.md`. <!--? sqlite -->
- **Map.** `MapView` from `@sveltynx/maps`, in `src/routes/map`. Docs: `guides/maps.md`. <!--? map -->
- **Notifications.** `src/lib/notifications.ts`. `data.url` is the page that a tap opens. Docs: `guides/notifications.md`. <!--? notifications -->
- **PWA.** `src/service-worker` is for the website only, and keeps only what is the same for everybody. Do not make it keep answers of the server. A page that needs nothing from the server gets `export const prerender = true` in its `+page.ts`, and opens offline. A page with a server `load`, or with actions, does not. Docs: `guides/pwa.md`. <!--? pwa -->
- **CI.** `.github/workflows/ci.yml` runs `check`, `build` and an Android build. <!--? github -->

<!--? } -->
__RULES__
