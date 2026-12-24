# Trails

A hiking recorder and journal for Android, iOS and the web, from one codebase. It is the example app of
[Sveltynx](https://github.com/polvallverdu/sveltynx), which runs SvelteKit apps as native apps.

**[Try it in your browser](https://sveltynx-trails.polv.dev)**, without an account.

- **Journal**: your hikes, and how far you walked in the last eight weeks. It is a database on the phone, so
  it works without a connection. Five example hikes are in it from the start.
- **Hike**: the route on a map, the climb, the photos and the voice notes. Move the slider to walk along the
  route.
- **Record**: draws your route as you walk, also with the screen off or the app closed. Take photos and speak
  voice notes, and they are pinned to the map. A notification, or an iPhone's lock screen, shows how far you are.
  If the app ends in the middle of a hike, nothing is lost: it asks whether to go on.
- **Share**: publish a hike as a page on the website for 30 days, without its start and end if you like, or
  send the route as a GPX file.
- **Around it**: a home screen widget with this week's distance, and "Start a hike" in the menu of the icon.

At a desk? Choose **Simulate a hike** on the record screen. It walks a made-up loop above Barcelona, sixty
times as fast.

## Run it

You need [Bun](https://bun.sh) and [Node](https://nodejs.org) 24. For Android you also need Android Studio's SDK, and for iOS a Mac with Xcode.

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

The website runs on [Cloudflare Workers](https://developers.cloudflare.com/workers/). On your own computer it needs
no account: `bun run dev` has a small copy of Cloudflare, with its data in `.cloudflare/state`. `bun run build` and
then `bun run start` run the finished Worker, also on your computer.

There are no accounts. The app gets a key for each hike it publishes, and only that key can change the page or take
it down. Anyone can publish, so there are limits:

- A page is gone after 30 days. Publishing it again starts them anew.
- One visitor can publish 20 times a day, and send 6 forms a minute. All hikes together have 4 GB.
- A hike has 20 photos at most, and 16 MB with them. The camera makes photos of 1280 pixels.
- The server takes everything but the picture out of a photo, such as the place where it was taken.
- Search engines are told to leave the pages out.
- Each page has "Report this page". When three visitors have reported it, nobody sees it any more.

To count, the server keeps a hash of a visitor's address with a random salt. Both are deleted when somebody
publishes or reports on a later day.

### Put it on your own Cloudflare account

These steps need an account, and R2 has to be turned on in it.

1. Sign in: `bunx cf auth login`.
2. Make the database and the bucket:

   ```sh
   bunx cf d1 create --name sveltynx-trails
   bunx cf r2 buckets create --name sveltynx-trails-hikes
   ```

   Write the `id` of the database into `cloudflare.config.ts`. The tables make themselves.
3. Let the bucket delete what is older than 30 days. Without this the pages go, and their files stay:

   ```sh
   bunx cf r2 buckets lifecycle replace sveltynx-trails-hikes --body "$(cat lifecycle.json)"
   ```
4. Build and deploy. `TRAILS_DOMAIN` is a domain of your account. Without it the website is on `workers.dev`:

   ```sh
   TRAILS_DOMAIN=trails.example.com bun run build
   bunx cf deploy --prebuilt
   ```
5. Build the app with that address:

   ```sh
   TRAILS_SERVER=https://trails.example.com bun run android --release
   ```

To see what was reported, and to remove a page:

```sh
bunx cf d1 raw <id> --sql "SELECT hike, reason, count(*) FROM report GROUP BY hike, reason"
bunx cf d1 raw <id> --sql "DELETE FROM hike WHERE id = '<the end of its address>'"
```

The page and its photos are gone at once, and the files with the rule of step 3.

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
| The published hikes, in D1 and R2           | `src/lib/server/store.ts`                                                            | `@sveltejs/adapter-cloudflare`          |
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
