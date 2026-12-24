# The website

A plan, written on 18 December 2026, before the work. [What building it changed](#what-building-it-changed)
is filled in at the end.

## What it should become

1. **Our own look.** Not Starlight's. A name, a mark, colors, type, spacing, code blocks and cards
   that belong to Sveltynx, in light and dark. The same feel as the components: shadcn's tokens,
   surfaces that are translucent and blur what is behind them, as on iOS.
2. **Examples that run.** The code of an example and the example itself, side by side, from the same
   `+page.svelte`. A button to edit the code and see it change.
3. **Short recordings** of the real apps on the Android emulator and the iPhone Simulator.
4. **A theme editor**, as shadcn has: change the colors and the radius, see the components change,
   copy `theme.json`.
5. **True pages.** Every claim checked against `main`.

## Rules for all of it

- Fast. No web fonts, no framework on the docs pages. Each example is an `<iframe loading="lazy">`,
  so a page loads none of its examples until they are near the screen. Recordings are small MP4s
  with `preload="none"` and a poster, and never play by themselves.
- Accessible. Text has at least 4.5:1 contrast in both schemes, every control has a visible focus
  ring, and `prefers-reduced-motion` turns off the transitions.
- Lighthouse is measured before and after, with `website/scripts/lighthouse.sh`.

Before, on 18 December 2026 (Lighthouse 13.9, phone settings, `astro preview` on this server):

| Page                          | Performance | Accessibility | Best practices | SEO | LCP   | Bytes  |
| ----------------------------- | ----------- | ------------- | -------------- | --- | ----- | ------ |
| `/`                           | 100         | 100           | 100            | 91  | 1.0 s | 72 kB  |
| `/components/button/`         | 100         | 97            | 100            | 100 | 1.8 s | 136 kB |
| `/guides/styling/`            | 100         | 97            | 100            | 100 | 1.1 s | 65 kB  |
| `/reference/what-is-missing/` | 100         | 100           | 100            | 100 | 1.1 s | 58 kB  |

## 1. The look

- **Tokens once**, in `website/src/styles/tokens.css`: colors (the components' zinc neutrals and the
  orange theme's primary), radii from the same 12 px base as `theme.json`, a 4 px spacing scale,
  type sizes, the glass surface and the focus ring. `custom.css` maps them onto Starlight's variables
  and styles the rest. Nothing else picks a color.
- **Mark and wordmark** as SVG in `website/src/assets/`: a rounded square with an "S" that ends in a
  lynx's ear tuft. The favicon is the same mark.
- **Type**: the system's own fonts (San Francisco, Segoe, Roboto), tighter headings, `ui-monospace`
  for code. Nothing to download.
- **Header and sidebar** are glass: translucent, with `backdrop-filter: blur()`, and a hairline
  border. Without `backdrop-filter` they are plain and opaque.
- **Code blocks** (Expressive Code) take the tokens: the card color, the border, the radius.
- **Cards** and the home page's hero are ours.

## 2. Examples that run

- A small SvelteKit app, `examples/docs`, builds to static files in `website/public/demos/`. It has
  every component, copied in by `sveltynx add all` before each build, so they are always the ones on
  `main`. It is built and checked with the other examples.
- An example is a file in `examples/docs/src/demos/`, written as a `+page.svelte`. The page
  `/demos/<name>/` draws it alone.
- In the docs, `<Demo name="button" />` reads that file, shows its code with Expressive Code, and
  shows `/demos/button/` beside it in a lazy iframe. The code on the page is the code that runs. The
  iframe follows the site's light or dark scheme.
- **Edit**: a button turns the code into a text field. The iframe then loads Svelte's compiler (only
  then), passes the code through `toWeb` as the website build does, compiles it and draws it. The
  imports it knows are Svelte, the components, `@sveltynx/kit` and the modules with a website
  version. A Tailwind class that no page of the site uses has no CSS there; this is said under the
  editor.
- First the component pages, then the main guides: your first screen, elements and events, styling,
  theming, forms, dialogs, scrolling and lists.
- The screenshots of the website version go, as the live example replaces them.

## 3. Recordings

- Scripts in `website/scripts/record/`: one for Android (`adb shell screenrecord`, the screens are
  opened with links into `examples/gallery` and `examples/native`), one for the iPhone Simulator.
  `ffmpeg` makes each a short MP4 (H.264, about 360 px wide, no sound) and a poster JPEG.
- The files go to `website/public/recordings/`. A `<Recording>` component shows one with
  `preload="none"`, `muted`, `playsinline` and controls. It does not play by itself; with reduced
  motion nothing changes, as nothing moves until it is played.
- First: tabs, drawer, sheet, dialogs, menu, date picker, camera, video. The emulator is taken for
  short turns, only to record. iOS in one Mac turn near the end.

## 4. Theme editor

- A page, `/theme/`, with the three presets of `sveltynx theme`, a color field for each token in
  light and dark, the radius, and a font. Beside it a big example (`/demos/gallery/`) with most
  components, which takes the values through `postMessage` and sets the CSS variables.
- It shows the contrast of each text color on its background.
- **Copy** gives `src/theme.json`, which `sveltynx theme` writes into `app.css`. The font is a line
  for `app.css`, as `theme.json` has none.

## 5. True pages

- `reference/what-is-missing.mdx` first: each claim checked against the code on `main`, the modules'
  READMEs and their iOS notes. Then the home page, the introduction and the guides it points to.
- Work landing on other branches (background tasks, the development app, purchases, maps, web view,
  widgets, shortcuts, hot reload) is named in one list, "Being built", with no pages until it is on
  `main`. The sidebar has groups for modules, so their pages have a place.

## What building it changed

- **Lazy iframes were needed.** With every example loading at once, `/guides/styling/` fell to 95
  (TBT 250 ms, 468 kB). The iframes now load when they come within 200 px of the screen.
- **The examples' shared code is about 260 kB**, cached once for every iframe on a page. Svelte's
  compiler (876 kB) loads only when someone presses Edit.
- **The screenshots went**: a page shows the live example instead, so `website/src/assets/shots` was
  removed. Pages whose example needs a server (`data-and-your-server`) keep a plain code block.
- **Links in asides** use the aside's text color; orange on the tinted background was 3.6:1.
- **Recordings** are 360 px H.264 without sound, 36 to 193 kB each, with a poster, `preload="none"`,
  and controls instead of autoplay. Android: `website/scripts/record/build-android.sh` and
  `android.sh` on the emulator. iOS: `build-ios.sh` and `ios.sh` on an iPhone 17 Simulator (Xcode
  27.1, iOS 26.5), in one Mac turn; five clips of 63 to 155 kB. The camera has no iOS clip, as the
  Simulator has no camera.

After, on 18 December 2026 (same settings, `website/scripts/lighthouse.sh`, a static server with
gzip):

| Page                           | Performance | Accessibility | Best practices | SEO | LCP   | Bytes  |
| ------------------------------ | ----------- | ------------- | -------------- | --- | ----- | ------ |
| `/`                            | 100         | 100           | 100            | 91  | 1.1 s | 77 kB  |
| `/components/button/`          | 100         | 100           | 100            | 100 | 1.2 s | 185 kB |
| `/guides/styling/`             | 100         | 100           | 100            | 100 | 1.3 s | 168 kB |
| `/reference/what-is-missing/`  | 100         | 100           | 100            | 100 | 1.2 s | 59 kB  |
| `/components/tabs/`            | 100         | 100           | 100            | 100 | 1.2 s | 181 kB |
| `/guides/elements-and-events/` | 100         | 100           | 100            | 100 | 1.1 s | 166 kB |
| `/theme/`                      | 100         | 100           | 100            | 100 | 1.0 s | 189 kB |

The bytes are higher on pages with examples: each one is a small app. The home page's SEO score was
91 before too, and is left as it was.
