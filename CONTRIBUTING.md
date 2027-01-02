# Work on Sveltynx

Needs Bun 1.4 and Node 24.

```sh
bun install
bun run build
bun run check        # format, lint, types
bun run test         # unit tests
bun run test:e2e     # builds the examples and drives both in Chrome
```

The docs site is in `website/`: `bun run dev` in there opens it.

To try the notes app, run `bun run android` in `examples/notes`. `examples/gallery` has every component. The [plan](docs/PLAN.md) says what
comes next.

## Pull requests

`main` takes changes only through a pull request, and only when CI passes. Run `bun run changeset` in
one that changes a package.

CI of a first contribution from a fork waits until a maintainer starts it.

Report a vulnerability [in private](SECURITY.md), not in an issue.

## Release

Every package releases at one version. Merging changesets into `main` keeps a "Version Packages"
pull request open; merging that pull request publishes to npm from GitHub Actions with
[trusted publishing](https://docs.npmjs.com/trusted-publishers), so no npm token is stored
anywhere, and tags the release.

Once, and again when a new package is added, a maintainer logged in to npm runs
`bun run release:setup-npm`. It publishes a 0.0.0 placeholder for each package npm does not have
yet, since npm only lets an existing package trust a workflow, and makes each package trust
`release.yml` in the `npm` environment of this repository. `--dry-run` shows what it would do.
