# kestrel-web

`@michaelthielemann/kestrel-web` is a Nuxt 4 layer that gives a Nuxt app two things at once:

- **an editorial admin UI at `/admin`** — content list and record editor, page builder, media library,
  users, and the system screens for delivery, redirects, images, references, replication, events and
  version history;
- **a public site** that resolves and renders the published content.

Both talk to a [Kestrel](https://github.com/MichaelThielemann/kestrel) backend that the layer boots
**inside the app's own Nitro server** and serves under `/api`. There is no second process and no
separate deployment: `nuxt build` produces one `.output` that contains the site, the admin and the CMS.

> **Status:** kestrel-web is under rapid development. Breaking changes arrive as new major versions, and
> majors follow each other quickly; every one of them is listed in [`CHANGELOG.md`](CHANGELOG.md). Only the
> latest major receives fixes. For a project that has to run unchanged for years this is a limited fit —
> commit the lockfile, install with `--frozen-lockfile` (a `^` range never crosses a major) and plan time
> for upgrades.

A consuming app owns its content model, its Kestrel configuration and its block library. Everything
else — pipelines, module wiring, admin UI, validation schemas — comes from the layer.

```ts
// nuxt.config.ts of your app
export default defineNuxtConfig({
  extends: ["@michaelthielemann/kestrel-web"],
});
```

Full walkthrough: [`docs/consuming-kestrel-web.md`](docs/consuming-kestrel-web.md).

## Working on this repository

## Start a site

```
pnpm create kestrel my-site
```

`create-kestrel` (`packages/create-kestrel`) asks for locales, features, blobstore and an admin
password and writes a ready-to-run consumer. `docs/consuming-kestrel-web.md` describes the same
project by hand.

## Develop this layer

```
pnpm install
pnpm dev          # http://localhost:3000/admin — admin / change-me
```

Requires Node 22.18 or newer (`node:sqlite`) and pnpm 11 (`corepack enable`). The Kestrel backend
packages (`@michaelthielemann/kestrel*`) are installed from npm.

`pnpm dev` runs `playground/`, the reference consumer of this layer.

| command | what it does |
|---|---|
| `pnpm dev` | `nuxt dev playground` → http://localhost:3000 (admin at `/admin`, API at `/api`) |
| `pnpm build` / `pnpm preview` | production build of the playground, and a preview server for it |
| `pnpm typecheck` | `nuxt typecheck playground` |
| `pnpm test` | vitest (`layers/**/*.test.ts`, `packages/**/*.test.ts`, `scripts/**/*.test.ts`) |
| `pnpm test:e2e` | Playwright in Chromium against a production build of the playground (`e2e/`, see `docs/testing.md`) |
| `pnpm test:e2e:inputs` | enters texts into every kind of field of the admin and compares them with the request (see `docs/testing.md`) |
| `pnpm test:e2e:visual` | the suite's screenshot comparisons, inside the pinned Playwright container (podman) |
| `pnpm format` / `pnpm format:check` | Prettier, write or check |
| `pnpm lint` | `nuxt prepare playground && eslint --config eslint.config.mjs .` |
| `pnpm build:packages` | builds `packages/*` (the renderer's `dist/`) |

To develop against an unpublished backend checkout, point the packages at its sources: add these two
entries to the existing `overrides:` block of `pnpm-workspace.yaml` and do not commit them (a second
`overrides:` key makes pnpm reject the file):

```yaml
overrides:
  # the committed entries stay as they are
  "@michaelthielemann/kestrel": "link:../kestrel/packages/core"
  "@michaelthielemann/kestrel-contracts": "link:../kestrel/packages/contracts"
```

## Repository layout

- `layers/core` — boots the embedded Kestrel backend (a Nitro plugin) from the consumer's
  `kestrel.config.ts`, plus its optional `kestrel.modules.ts`/`pipelines/` (each falls back to a
  `layers/core` default via `#kestrel/consumer-modules`/`#kestrel/consumer-pipelines` when absent). It
  serves every backend route under `/api` and provides the standard pipelines/triggers/schemas as a
  preset (`#kestrel/pipelines`), the standard module implementations (`#kestrel/modules`) and the
  standard admin collection UI (`#kestrel/collections-ui`). It also discovers the consumer's block SFCs
  into `#kestrel/blocks` and its migration files into `#kestrel/migrations`.
- `layers/admin` — the editorial UI at `/admin` (Nuxt SPA; reaches into the consumer via
  `#kestrel/blocks` only — the content model, collection UI, workflow and features arrive at runtime from
  `GET /api/admin/schema`).
- `layers/public` — the public site that renders published content.
- `packages/renderer-nuxt` — the `renderer@2` module that lets `delivery-static` render pages through
  `layers/public`.
- `playground` — the reference consumer used for development.

## Conventions

- Backend routes go through `useAdminApi()` with a route from `useCapabilities()` in `layers/admin`, or
  `useApi()` in `layers/public` (the session travels in the server-set `HttpOnly` cookie `__Host-kestrel_token`); never `$fetch('/api/…')` for
  `/api/*` and never a hand-written path literal in `layers/admin`.
- The consumer owns its content model and feature selection (`shared/model.ts`), its Kestrel config
  (`kestrel.config.ts`), its admin collection UI (`shared/collections-ui.ts`) and its block library
  (one `app/blocks/*.vue` per block; the picker thumbnail is a sibling `<Block>.webp|jpg|png` or lives in
  `kestrel.blockImagesDir`). Standard pipelines, module implementations and the `settings`/`redirects`
  UI come from the presets in `layers/core`, never from the consumer; `layers/admin` never imports a
  specific consumer — and never `~~/shared/*` at all: it reads `GET /api/admin/schema`
  (`useSchema()`) for the model, collection UI, workflow, features and the caller's own capabilities
  (which pipelines it may reach and where). The schema is per caller and is never cached; it refetches
  on login, logout, the signed-in user's own role change, and a 403 from any other kestrel route.
- A block SFC's `defineProps({ heading: textField(…) })` is its schema and `defineBlock({ … })` its
  metadata; both arguments must be self-contained literals plus factory calls (read statically at
  build). `.nuxt/kestrel/pages.body.json` is generated from them — never hand-edit it.
- Ids are strings; dates are ms since epoch, entered and rendered (`formatFieldDate`) in the site time zone
  `runtimeConfig.public.kestrelTimeZone`; one locale is edited at a time (`?locale=`).
- `NUXT_PUBLIC_SITE_URL` (runtime config `public.siteUrl`) is the public site's URL: the admin's preview
  links and SEO fields, every page's canonical link and `og:url`, and with `delivery` the URLs in
  `sitemap.xml`, `robots.txt` and the llms files. Under `nuxt dev`, left empty, it is the dev server's own
  origin (such as `http://localhost:3000`); a production build keeps it empty.
- With `delivery`, the Node server answers `/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/llms-full.txt` and, with `search`, `/_search/<locale>.json`
  with the bytes of the last export, the same files a static host serves from the export, and 404 for one
  not written; a file of the same name in the app's `public/` directory is served instead.
- Admin UI is built from `layers/admin/app/components/ui` (see `docs/architecture.md` § UI kit first);
  a missing variant is added to the kit.
- Every admin style rule is bound to the admin roots `.admin` / `.admin-portal` and carries no
  `@layer`, so the consumer's global CSS does not reach `/admin` and the admin reset does not reach the
  public site (`docs/architecture.md` § Admin CSS isolation). Consumers are advised to put their own
  reset in a named `@layer` — defence in depth, not a requirement.
- English in code and docs. Code explains itself through names and types; longer explanations live in
  `docs/`.

## Documentation

| doc | when to read |
|---|---|
| [`docs/consuming-kestrel-web.md`](docs/consuming-kestrel-web.md) | You are building an app on kestrel-web: install, content model, collections, backend config, blocks, images, running, deploying, upgrading. Start here. |
| [`docs/deployment.md`](docs/deployment.md) | You are putting a build into production or operating one: environment variables, persistent volumes, a systemd unit and a Containerfile, reverse proxy, hardening, health probes, backups, restarts, reading the logs. |
| [`docs/architecture.md`](docs/architecture.md) | You are changing kestrel-web itself, or need to know why it behaves the way it does: layers and aliases, the embedded backend, the pipeline preset, the admin client, the UI kit and CSS isolation, UI actions, blocks, images, delivery. |
| [`docs/paths.md`](docs/paths.md) | Pages' public paths: what is unique, automatic redirects on a move, `_paths` in every answer, the admin's path preview, and what an override must keep. |
| [`docs/field-types.md`](docs/field-types.md) | A field needs an editing control the built-in types don't have: the factories, the admin field registry, the generated schema, and what `field("myType")` does and does not get you. |
| [`docs/admin-tokens.md`](docs/admin-tokens.md) | You are styling an admin component: the `--k-*` tokens, light, dark and more contrast, states, icons, the bird mark and the font. |
| [`docs/admin-i18n.md`](docs/admin-i18n.md) | The admin's own language: the two catalogs, the language cookie, how `Localized` labels resolve, and what overriding a string costs. |
| [`docs/migrations.md`](docs/migrations.md) | Stored content has to be rewritten after a block or model change: enabling the module, writing migrations, run modes, the admin tab. |
| [`docs/insights.md`](docs/insights.md) | The `/admin/insights` page: what it shows, the two routes behind it, enabling it, the wiring graph. |
| [`docs/testing.md`](docs/testing.md) | You are running or extending the Playwright end-to-end suite: the production server it starts, its seed, the screenshot container and the CI jobs. |
| [`RELEASING.md`](RELEASING.md) | You are cutting a release of this repository. |
| [`packages/renderer-nuxt/README.md`](packages/renderer-nuxt/README.md) | The `renderer@2` module: how a published page is rendered and which assets travel with it. |
| [`CHANGELOG.md`](CHANGELOG.md) | Every behaviour change visible to a consumer, newest first under `## Unreleased`. Read it before upgrading. |
| [backend `docs/api.md`](https://github.com/MichaelThielemann/kestrel/blob/main/docs/api.md) | The HTTP contract every composable and pipeline is written against. |

## License

Apache-2.0 — see `LICENSE`.

Security vulnerabilities are reported privately, see [`SECURITY.md`](SECURITY.md).

The admin icons are taken from [Lucide](https://lucide.dev) (ISC; the icons derived from Feather under MIT). The full notice is in `layers/admin/app/utils/icons.ts` and, after a build, in `third-party-notices.txt` in the public output.

A built `.output` contains the native image library libvips (LGPL-3.0-or-later and others) through sharp; see [`docs/deployment.md`](docs/deployment.md) (Third-party native code).
