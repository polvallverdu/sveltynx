# Notes

A notes app for Android, iOS and the web, from one codebase. It is an example app of
[Sveltynx](https://github.com/polvallverdu/sveltynx), which runs SvelteKit apps as native apps. Its website is at
[sveltynx-notes.polv.dev](https://sveltynx-notes.polv.dev).

- **Write**: a note opens in the editor and saves by itself. It keeps what you write on the device first, so a lost
  connection or a closed app costs no letter.
- **Tick**: enter makes the next thing to do, and several lines that you paste become as many.
- **Photos** from the camera or the library. Only you can open them.
- **Labels** are strokes with a highlighter. Pin a note, archive it, or take it back out of the bin.
- **Search** every word that you ever wrote.
- **Two devices** that write in one note at the same time both keep their text.
- **An account, or none**: try it as a guest, and make an account later, which gets your notes.

It is an ordinary SvelteKit app: [Better Auth](https://better-auth.com) for the accounts,
[Drizzle](https://orm.drizzle.team) on Cloudflare's D1 for the notes, and R2 for the photos. The same server
answers the website and the phone. The website also works without JavaScript: you can sign in, read, write and tick.

## Run it

You need [Bun](https://bun.sh) and Node. For Android you also need Android Studio's SDK, and for iOS a Mac with Xcode.
You need no account at Cloudflare.

```sh
bun install
bun run dev        # the website, and the phone's bundle. Both reload when you save
bun run android    # builds the app and opens it on your phone or emulator
bun run ios        # the same, in the iOS Simulator
bun run check      # looks for mistakes in the types
bun run test
```

The first time, `dev` makes a `.env` with a secret for your computer. It also brings the database up to date, each
time. The notes are in `.cloudflare/state`. Cloudflare's tool warns that `BETTER_AUTH_SECRET` is missing: `dev` takes it from
`.env` in another way, so that does no harm.

`dev` runs the server in Node. `bun run build` and then `bun run preview` run it in Cloudflare's own runtime, still on
your computer. A line says then that the helper does not answer: that is a second Worker, which `bun run helper` starts
to try the cleaning.

## Where things are

| What                                           | File                                                   | Package                         |
| ---------------------------------------------- | ------------------------------------------------------ | ------------------------------- |
| Screens, links and going back                  | `src/routes`                                           | `@sveltynx/kit`, as SvelteKit   |
| The list next to the note, in a wide window    | `src/routes/+layout.svelte`                            | `device` of `sveltynx`          |
| What the app asks of the server                | `src/lib/notes.remote.ts`, `src/lib/account.remote.ts` | SvelteKit's remote functions    |
| Writing without a connection                   | `src/lib/outbox.ts`                                    |                                 |
| Two texts for one note                         | `src/lib/server/save.ts`                               |                                 |
| A note as text, and as blocks in the editor    | `src/lib/text.ts`, `src/lib/components/Editor.svelte`  |                                 |
| Accounts, guests and GitHub                    | `src/lib/server/auth.ts`, `src/hooks.server.ts`        | `better-auth`                   |
| The database, and searching it                 | `src/lib/server/schema.ts`, `migrations`               | `drizzle-orm`                   |
| Photos in two sizes                            | `src/lib/server/pictures.ts`                           | Cloudflare's R2 and Images      |
| How much one person can keep                   | `src/lib/server/limits.ts`                             |                                 |
| Deleting old things, and the work of passwords | `helper`                                               | A second Worker                 |
| Buttons, bars, switches and boxes to tick      | everywhere                                             | `@sveltynx/kit/components`      |
| Menus and questions                            | `src/lib/components/Editor.svelte`                     | `@sveltynx/dialogs`             |
| The camera and the photo library               | `src/lib/components/Editor.svelte`                     | `@sveltynx/image-picker`        |
| The share sheet, and a tap you feel            | `src/lib/components/Editor.svelte`                     | `@sveltynx/sharing`, `/haptics` |
| "New note" in the menu of the icon             | `sveltynx.config.js`, `src/routes/+layout.svelte`      | `@sveltynx/quick-actions`       |
| Colors, light and dark                         | `src/theme.json`, then `bunx sveltynx theme`           | `@sveltynx/cli`                 |

### Why Drizzle

Its tables are TypeScript, so a wrong column is an error in the editor, and Better Auth has an adapter for it. It
writes the migrations: change `schema.ts` and run `bun run migration`. The search is plain SQL, in
`migrations/0001_search.sql`, as Drizzle has no words for SQLite's full-text search.

### What happens to a text

1. Each key goes into the `Outbox`, which writes the note to the device at once.
2. After a moment without a key it goes to the server, with the version that it was written on.
3. If the server has a newer text from another device, it keeps both: the one that comes now becomes a note of its
   own, and says so.
4. If no answer comes, it tries again, also after the app was closed. The server knows a text that it has already.

`outbox.test.ts` lets two devices write a thousand times over a bad connection, and looks for each word at the end.

## Limits

It is open to everyone, so there are limits. They are in `src/lib/server/limits.ts` and `cloudflare.config.ts`.

|                          | A guest                      | An account     |
| ------------------------ | ---------------------------- | -------------- |
| Notes                    | 100                          | 5,000          |
| Photos, as they are kept | 10 MB                        | 100 MB         |
| Text of a note           | 50,000 letters               | 50,000         |
| Deleted                  | 30 days after the last visit | when you do it |

All together make 1,000 guests, 500 accounts and 500 MB of photos in a day. One address can make 20 guests or accounts
in a day, ask 300 things in a minute, and try to sign in 10 times. The bin is emptied after 30 days.

The app never sends an email. So nobody can give you a new password, and nobody checks that an address is yours.

## On Cloudflare

These steps put it on your own account. R2 has to be turned on in it.

1. Sign in: `bunx cf auth login`.
2. Make the database and the bucket:

   ```sh
   bunx cf d1 create --name sveltynx-notes
   bunx cf r2 buckets create --name sveltynx-notes-pictures
   ```

   Write the `id` of the database into `cloudflare.config.ts`, as `DATABASE_ID`. Then make its tables:

   ```sh
   bun scripts/migrate.ts --remote
   ```
3. Make a file `.env.production` with a secret. Git leaves it out. Do not take the one of your computer:

   ```sh
   echo "BETTER_AUTH_SECRET=$(openssl rand -base64 32)" > .env.production
   ```
4. Deploy the helper first, as the website asks for it:

   ```sh
   cd helper && bunx cf deploy && cd ..
   ```
5. Build and deploy the website. `NOTES_DOMAIN` is a domain of your account. Without it the website is on
   `workers.dev`:

   ```sh
   NOTES_DOMAIN=notes.example.com bun run build
   bunx cf deploy --prebuilt --secrets-file .env.production
   ```
6. Build the app with that address:

   ```sh
   NOTES_SERVER=https://notes.example.com bun run android --release
   ```

After a change of `schema.ts`, run step 2's `migrate.ts --remote` before step 5.

### Sign in with GitHub

Make an [OAuth app](https://github.com/settings/developers) at GitHub, with the callback
`https://notes.example.com/api/auth/callback/github`. Add `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` to
`.env.production`, set `HAS_GITHUB` in `cloudflare.config.ts` to `true`, and deploy again. The button is then on the
website and in the app.

### What it costs

Cloudflare's free plan gives a request 10 ms of work. Reading and saving a note take less. Turning a password into what
is kept of it takes about 50 ms, on purpose, so the helper does that in a Durable Object, which may take 30 seconds.
Measured on sveltynx-notes.polv.dev, saving took about 6 ms, a page 4 to 12 ms, signing in 12 ms, and making an account
22 ms. When a Worker had just started it was up to 50 ms. Nothing was refused, but with many visitors, take the paid plan.
Photos are made smaller by Cloudflare Images, twice for each: the free plan has 5,000 of these in a month.

## Licences

The font is [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/), and its Mono, of the Braille
Institute, under the [Open Font License](src/lib/fonts/OFL.txt). Icons are of [Lucide](https://lucide.dev), under the
ISC license.
