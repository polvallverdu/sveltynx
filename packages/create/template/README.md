# **NAME**

One app for Android and the web, made with [Sveltynx](https://github.com/polvallverdu/sveltynx).

```sh
bun install
bun run dev        # the website, and the phone's bundle. Both reload when you save
bun run android    # builds the app and opens it on your phone or emulator
bun run check      # looks for mistakes in the types
```

- `src/routes` has the screens, as in any SvelteKit app. On the phone each one is a native screen.
- `src/lib/components/ui` has components that are yours to change. `bunx sveltynx add` lists more.
- `src/app.css` has the colors, for light and for dark.
- `sveltynx.config.js` has the app's name, id and icon.
- `android` is an ordinary Gradle project. You can open it in Android Studio.

Write `<view>` and `<text>` instead of `<div>` and `<p>`. Links, forms and fields are the usual
`<a>`, `<form>`, `<input>` and `<textarea>`.
