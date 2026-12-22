# Trails

A hiking recorder and journal for Android, iOS and the web, from one codebase. It is the example app of
[Sveltynx](https://github.com/polvallverdu/sveltynx), which runs SvelteKit apps as native apps.

- **Journal**: your hikes, and how far you walked in the last eight weeks. It is a database on the phone, so
  it works without a connection. Five example hikes are in it from the start.
- **Hike**: the route on a map, the climb, and the photos. Move the slider to walk along the route.
- **Record**: draws your route as you walk, with the distance, time, pace and climb.

At a desk? Choose **Simulate a hike** on the record screen. It walks a made-up loop above Barcelona, sixty
times as fast.

## Run it

You need [Bun](https://bun.sh). For Android you also need Android Studio's SDK, and for iOS a Mac with Xcode.

```sh
bun install
bun run dev        # the website, and the phone's bundle. Both reload when you save
bun run android    # builds the app and opens it on your phone or emulator
bun run ios        # the same, in the iOS Simulator
bun run check      # looks for mistakes in the types
bun run test
```

No account or key is needed. The map comes from [OpenFreeMap](https://openfreemap.org).

## Where things are

| What                                        | File                                                                                 | Package                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------- |
| Screens, links and going back               | `src/routes`                                                                         | `@sveltynx/kit`, as SvelteKit           |
| The journal's database, also in the browser | `src/lib/db.ts`                                                                      | `@sveltynx/sqlite`                      |
| Showing a new hike on every open screen     | `depends` in `src/routes/+page.ts`, `invalidate` in `src/routes/record/+page.svelte` | `@sveltynx/kit`                         |
| The map, the route and the markers          | `src/lib/map/RouteMap.svelte`                                                        | `@sveltynx/maps`                        |
| The map's own colors, light and dark        | `src/lib/map/style.ts`                                                               | `@sveltynx/maps`                        |
| Following the GPS, and the made-up walk     | `src/lib/sources.ts`                                                                 | `@sveltynx/location`                    |
| Recording, one for the whole app            | `src/lib/recorder.svelte.ts`                                                         | Svelte's `$state`                       |
| A tap you feel on start, pause and finish   | `src/lib/recorder.svelte.ts`                                                         | `@sveltynx/haptics`                     |
| Keeping the screen on                       | `src/routes/record/+page.svelte`                                                     | `@sveltynx/keep-awake`                  |
| Native questions before something is lost   | `src/routes/hikes/[id]/+page.svelte`                                                 | `@sveltynx/dialogs`                     |
| The climb with a native slider              | `src/lib/components/Climb.svelte`                                                    | `Shape` and `Slider` of `@sveltynx/kit` |
| The hills at the bottom of each photo       | `src/lib/components/Ridge.svelte`                                                    | `Shape` of `@sveltynx/kit`              |
| A native switch                             | `src/lib/components/ui/Switch.svelte`                                                | `bunx sveltynx add switch`              |
| Kilometers or miles                         | `src/lib/format.ts`                                                                  | `@sveltynx/localization`                |
| Colors, light and dark                      | `src/theme.json`, then `bunx sveltynx theme`                                         | `@sveltynx/cli`                         |
| The app's name, icon and permissions        | `sveltynx.config.js`                                                                 | `@sveltynx/cli`                         |

`<view>` and `<text>` stand where a website has `<div>` and `<p>`. Classes with `lg:` are for wide windows
of the website. The phone leaves them out.

## Licences

The hikes are invented, and their places are real. Where the routes and photos come from, and their
licences, is in [`src/lib/samples/README.md`](src/lib/samples/README.md). The font is
[Barlow](https://github.com/jpt/barlow), under the [Open Font License](src/lib/fonts/OFL.txt).
