# create-kestrel

Scaffolds a Kestrel site: a Nuxt 4 app that extends the
[`@michaelthielemann/kestrel-web`](https://www.npmjs.com/package/@michaelthielemann/kestrel-web)
layer and embeds a Kestrel backend in its own Nitro server.

```bash
pnpm create kestrel my-site
```

`npm create kestrel@latest my-site`, `yarn create kestrel my-site` and `bun create kestrel my-site`
work the same way. The package has no runtime dependencies and needs Node 22.13 or newer.

## What it asks

Project directory and package name, package manager (prefilled from the one that started it),
default locale and further locales, features, blobstore, and the bootstrap admin user with a
password of at least 12 characters that is not on a short list of well-known passwords. The password is hashed with scrypt in the `scrypt2` format
(`scrypt2$<N>$<r>$<p>$<salt>$<hash>`), which `@michaelthielemann/kestrel-authn-multi` 6.1.0 and later verifies, and written to `.env` as `KESTREL_ADMIN_PASSWORD_HASH`; no clear-text password and no
credential ever reaches a scaffolded file. `.env.example` carries placeholders only.

Preselected features: `sanitizeSvg`, `references`, `links`, `delivery`, `redirects`,
`images`, `audit`, `insights`, `eventsQueue`, `revisions`. The rest of what the preset knows can be switched on:
`replication`, `migrations`, `workflow`, `trash`, `mfa`, `presence`, `inbox`, `transfer`, `bulk`. The feature list recommends `mfa` when the admin is reachable from the internet; it is not preselected.

Every project limits sign-in requests per client address (20 per minute, every request counts), failed
sign-ins per account and password checks; the preset includes the rate limits whatever the feature list says, and
`.env` gets a fresh `KESTREL_DEVICE_KEY` for the cookies of known devices. Choosing `delivery` always brings `sanitizeSvg`
along, since every uploaded file is then published next to the site, and choosing `transfer` brings `eventsQueue`,
whose background worker runs the import and export.

With `eventsQueue`, work that follows a write runs in a background worker: an upload answers as soon as
the file is stored and its image variants follow shortly after; publishing a page still completes before
the save returns.

## Flags

| Flag | Meaning |
| --- | --- |
| `--name <name>` | package name, default the directory name |
| `--pm <manager>` | `pnpm`, `npm`, `yarn` or `bun`; only `pnpm` pins `packageManager` and gets the supply-chain settings described below |
| `--locales <list>` | comma separated; the first entry is the default locale; codes are written in canonical casing (`de-de` becomes `de-DE`), and two spellings of one code are refused |
| `--time-zone <zone>` | the site time zone, an IANA name such as `Europe/Berlin`, default `UTC`; written to `nuxt.config.ts` as `runtimeConfig.public.kestrelTimeZone` |
| `--features <list>` | comma separated feature names |
| `--blobstore <kind>` | `filesystem` or `s3`; `s3` writes env placeholders, never credentials |
| `--admin-user <name>` | username of the bootstrap admin |
| `--admin-password <pw>` | or the `KESTREL_ADMIN_PASSWORD` environment variable; see below |
| `--yes` | take every default and never prompt |
| `--force` | scaffold into a directory that is not empty |

With `--yes` and no password given, a random one is generated and printed once at the end.

An argument is visible to every user of the machine in the process list while the command runs. Set the
`KESTREL_ADMIN_PASSWORD` environment variable instead of `--admin-password` on a shared machine or in a CI log.

## What it writes

`package.json`, `nuxt.config.ts`, `kestrel.config.ts`, `shared/model.ts`,
`shared/collections-ui.ts`, two example blocks under `app/blocks/` (and with `delivery` a search block with its button and field under
`app/components/`), `tsconfig.json`,
`pnpm-workspace.yaml` (the `allowBuilds` list Nuxt needs, the supply-chain settings below and the `overrides` that resolve Nuxt's
`glob` and `minimatch` to releases without known advisories, ignored by the other managers, and an
`auditConfig` that ignores the single advisory GHSA-gcqx-w48m-w2h4 in `deepmerge`, which only Nuxt's build
toolchain pulls in; `nuxt` is a dependency, so `pnpm audit --prod` lists it too. The entry stays until it is
removed; review it no later than 2027-02-13),
`.gitignore`, `.env`, `.env.example` and a README. `.env` is created readable and writable by its owner only
(mode `0600`, also when it replaces an existing file; Windows has no such mode). The generated project has
`@michaelthielemann/kestrel-cli` as a dev dependency and a `check` script, so `pnpm check` runs
`kestrel check` against it; the project then needs Node 22.18 or newer. The sources live as real files under `template/`;
a file whose name starts with `_` is written with a leading dot (`_gitignore` becomes `.gitignore`).

## Cloud Foundry

A project on Cloud Foundry runs one instance and sets the stop window in the manifest. The platform sends `SIGKILL`
10 s after `SIGTERM`, so `NITRO_SHUTDOWN_TIMEOUT` (milliseconds) has to be well below that; the layer gives
kestrel's `stop()` half of it. The health check belongs on `/api/health`.

```yaml
applications:
  - name: mysite
    instances: 1
    health-check-type: http
    health-check-http-endpoint: /api/health
    env:
      NITRO_SHUTDOWN_TIMEOUT: 4000
```

## Supply-chain settings

With `--pm pnpm` the generated `pnpm-workspace.yaml` asks pnpm to install only releases that are at least
three days old (`minimumReleaseAge`), to refuse a package whose publishing trust is weaker than an earlier
release's (`trustPolicy: no-downgrade`; releases published more than 90 days ago are not checked,
`trustPolicyIgnoreAfter`) and to refuse dependencies of dependencies that come from a git
repository or a tarball URL (`blockExoticSubdeps`). The packages under `@michaelthielemann/` are excluded
from the age check (`minimumReleaseAgeExclude`), so a freshly published `kestrel-web` or `kestrel` is
installable at once. `package.json` pins `packageManager` to the pnpm release this repository runs, so
corepack uses the same one.

With `npm`, `yarn` or `bun` the file is still written, but those managers ignore it and
`package.json` has no `packageManager` field. Any release-age delay for those managers has to be set in their own configuration.

### Checking a release, and when none comes

Releases of the `@michaelthielemann/` packages are tagged, approved and published by a single maintainer
account. Because of the exclusion above, a new release installs as soon as it is published, and the three-day
delay does not apply to it. A project that wants to check a release before using it:

- keeps `pnpm-lock.yaml` in version control and installs with `pnpm install --frozen-lockfile` in CI and
  deployment, so a new release arrives only through a reviewed change of the lockfile;
- reviews what changed in the repository between the last release it trusts and the new release's tag before
  it updates the lockfile;
- removes `@michaelthielemann/*` from `minimumReleaseAgeExclude` to give these packages the same delay as
  every other dependency, so a release has been public for three days before the project takes it.

Every package is published from the repository's release workflow with npm provenance. The provenance proves
that this workflow built the package from the commit it names (the package's page on npmjs.com shows the
commit, and `npm audit signatures` verifies the attestation for packages that npm installed); compare that
commit with the release's tag. It does not say whether the commit itself can be trusted: whoever controls the
maintainer account can release any commit through the same workflow. The review of the changes and the delay
are what protect a project.

A project that does not check releases itself takes the packages through a registry proxy of its own that
approves and mirrors them, rather than straight from the public registry.

When no release comes, for a fix the project needs now or because a release cannot be trusted, the project
builds the packages itself from a fork at the last trusted tag with the change applied. The published packages
ship built files, so build before packing:

- `kestrel`: `pnpm install --frozen-lockfile` and `pnpm build` at the repository root, then `pnpm pack` in each
  package directory the project needs (or `node scripts/release.mjs plan --tag v<version> --dir <out>`, which
  packs every package of that version into `<out>`);
- `kestrel-web`: `pnpm install --frozen-lockfile` and `pnpm build:packages` at the repository root, then
  `pnpm pack` at the root for the layer and in `packages/renderer-nuxt` for the renderer.

Point the project at the tarballs through `overrides` in `pnpm-workspace.yaml`, for example
`"@michaelthielemann/kestrel-renderer-nuxt": "file:vendor/michaelthielemann-kestrel-renderer-nuxt-<version>.tgz"`,
or depend on an npm alias of a fork the project publishes under its own scope. Keep the lockfile frozen while
doing so, and return to the published packages once a release carries the change.

## Versions

`versions.json` pins what the generated `package.json` asks for. It is derived from this
repository's root manifest by `scripts/create-kestrel-versions.mjs`, a test fails when the two
differ, and `prepack` refuses to pack a stale file — so the scaffolded project can never ask for a
layer or engine version this repository does not itself use.
