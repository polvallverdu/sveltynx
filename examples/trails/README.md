# Trails

A hiking recorder and journal for Android, iOS and the web, from one codebase. It is the example app of
[Sveltynx](https://github.com/polvallverdu/sveltynx), which runs SvelteKit apps as native apps.

- **Journal**: your hikes, and how far you walked in the last eight weeks. It is a database on the phone, so
  it works without a connection. Five example hikes are in it from the start.
- **Hike**: the route on a map, the climb, the photos and the voice notes. Move the slider to walk along the
  route.
- **Record**: draws your route as you walk, also with the screen off or the app closed. Take photos and speak
  voice notes, and they are pinned to the map. A notification, or an iPhone's lock screen, shows how far you are.
  If the app ends in the middle of a hike, nothing is lost: it asks whether to go on.
- **Share**: publish a hike as a page on the website, without its start and end if you like, or send the
  route as a GPX file.
- **Around it**: a home screen widget with this week's distance, and "Start a hike" in the menu of the icon.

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

### The website, and publishing

`bun run build` makes the website, and `bun run start` runs it. It keeps the published hikes in the folder
`data`, or in the one that `DATA_DIR` names. Set `ORIGIN` to its address, such as `https://trails.example.com`.

While you develop, the app finds the website on your computer. A released app has to know its address:

```sh
TRAILS_SERVER=https://trails.example.com bun run android --release
```

There are no accounts. The app gets a key for each hike it publishes, and only that key can change the page or
take it down. A website for many people should also limit how much one visitor can publish.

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
| A native switch                             | `src/routes/record/+page.svelte`                                                     | `Switch` of `@sveltynx/kit`             |
| Kilometers or miles                         | `src/lib/format.ts`                                                                  | `@sveltynx/localization`                |
| Colors, light and dark                      | `src/theme.json`, then `bunx sveltynx theme`                                         | `@sveltynx/cli`                         |
| The app's name, icon and permissions        | `sveltynx.config.js`                                                                 | `@sveltynx/cli`                         |

`<View>` and `<Text>` stand where a website has `<div>` and `<p>`. Classes with `lg:` are for wide windows:
those of the website, and of the app on a tablet.

## Licences

The hikes are invented, and their places are real. Where the routes and photos come from, and their
licences, is in [`src/lib/samples/README.md`](src/lib/samples/README.md). The font is
[Barlow](https://github.com/jpt/barlow), under the [Open Font License](src/lib/fonts/OFL.txt).
