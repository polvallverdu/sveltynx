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
- `src/lib/components/ui` has components that are yours to change. `bunx sveltynx add` lists more.
- `src/theme.json` has the colors, for light and for dark. `bunx sveltynx theme` writes them to `src/app.css`.
- `sveltynx.config.js` has the app's name, id and icon.
- `android` is an ordinary Gradle project. You can open it in Android Studio.
- `ios` is an ordinary Xcode project. Run `bun run ios` once, which writes what it needs, and then you can open `ios/App.xcodeproj` in Xcode.

Write `<View>` and `<Text>` instead of `<div>` and `<p>`. Links, forms and fields are the usual
`<a>`, `<form>`, `<input>` and `<textarea>`.

`AGENTS.md` tells AI agents how to write this app, and `CLAUDE.md` makes Claude Code read it.
