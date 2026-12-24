# __NAME__

One app for Android, iOS and the web, made with [Sveltynx](https://github.com/polvallverdu/sveltynx).

```sh
bun install
bun run dev        # the website, and the phone's bundle. Both reload when you save
bun run android    # builds the app and opens it on your phone or emulator
bun run ios        # the same, in the iOS Simulator. It needs a Mac with Xcode
bun run check      # looks for mistakes in the types
```

- `src/routes` has the screens, as in any SvelteKit app. On the phone each one is a native screen.
- Buttons, switches, bars and other controls come from `@sveltynx/kit/components`, in the colors of `src/theme.json`.
- `src/lib/components/ui` has components that are yours to change. `bunx sveltynx add` lists more. <!--? tailwind -->
- `src/theme.json` has the colors, for light and for dark. `bunx sveltynx theme` writes them to `src/app.css`.
- `src/app.css` has the few classes that the screens share. The rest of the look is in each page's `<style>`. <!--? css -->
- `sveltynx.config.js` has the app's name, id and icon.
- `android` is an ordinary Gradle project. You can open it in Android Studio.
- `ios` is an ordinary Xcode project. Run `bun run ios` once, which writes what it needs, and then you can open `ios/App.xcodeproj` in Xcode.

<!--? sign-in | sqlite | map | notifications | pwa | github { -->
## What was added

- **Sign-in**: `src/lib/server/accounts.ts` has the accounts and the sessions, in `.data/accounts.json` on your server. Keep that file out of git, and in your backups. `src/hooks.server.ts` finds out who is asking, and `userIn(locals)` in a `load` or an action sends anyone else to `/login`. `/account` is a page that does so. Before a release, limit how often somebody may try a password, such as in your proxy. <!--? sign-in -->
- **A database on the phone**: `src/lib/notes.ts` opens it with `@sveltynx/sqlite` and makes its tables, and `src/routes/notes` shows what is in it. On the website it is in the browser. <!--? sqlite -->
- **A map**: `src/routes/map`, with `@sveltynx/maps`. It draws with MapLibre on Android and the website, and with Apple's map on the iPhone. `maps` in `sveltynx.config.js` chooses. <!--? map -->
- **Notifications**: `src/lib/notifications.ts` shows one in some seconds, and opens the page it names when it is tapped. `src/routes/reminder` tries it. <!--? notifications -->
- **The website as an app (PWA)**: browsers can install the website. `src/service-worker` keeps its files, so that pages with `export const prerender = true` open without a connection. The others show `static/offline.html`. <!--? pwa -->
- **GitHub Actions**: `.github/workflows/ci.yml` checks each change, and builds the website and the Android app. Commit the lockfile, which it installs from. <!--? github -->

<!--? } -->
Write `<View>` and `<Text>` instead of `<div>` and `<p>`. Links, forms and fields are the usual
`<a>`, `<form>`, `<input>` and `<textarea>`.

`AGENTS.md` tells AI agents how to write this app, and `CLAUDE.md` makes Claude Code read it.
