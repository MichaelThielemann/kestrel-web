# Architecture

How kestrel-web is built, for anyone changing it. A consuming app does not need this file — that is
`docs/consuming-kestrel-web.md`; this one starts where the consumer surface ends.

## Layers
`nuxt.config.ts` extends three layers in order:

```
extends: ["./layers/core", "./layers/admin", "./layers/public"]
```

- **`layers/core`** — boots the embedded Kestrel backend once per process and serves it under `/api`.
  Owns no UI. Derives `maxBodyBytes` for the embedded HTTP handler from the media module's `maxBytes`
  (`server/utils/limits.ts`) and exposes it to the admin via `GET /api/limits`, together with the account module's
  `minPasswordLength`.
- **`layers/admin`** — the editorial UI at `/admin` (SPA, `ssr: false` for that route). Its own files
  are addressed via the alias `#kestrel-admin/*`. It imports no consumer TypeScript: the content model,
  the collection UI, the workflow, the active features and the pipeline names all arrive at runtime from
  `GET /api/admin/schema` (**Admin client layer**). The only consumer-generated modules it still reaches
  for are `#kestrel/blocks` (the block library, generated from the consumer's `app/blocks/*.vue`) and
  `#kestrel/consumer-block-tags` — renderer code and labels, not schema.
- **`layers/public`** — the public site that resolves and renders published content.

`packages/renderer-nuxt` is a separate package (not a layer): a Kestrel module that implements the
`renderer@2` contract using `layers/public`'s own rendering, so `delivery-static` can produce static
output for a page.

## Layer boundaries
Every layer has one named entry; relative paths never cross a layer.

| Alias | Target | Who may import it |
| --- | --- | --- |
| `#kestrel-core/*` | `layers/core` (the layer root, so `app/utils/*`, `app/types/api` and `pipelines/__fixtures__/*` are reachable) | `layers/admin`, `layers/public`, tests |
| `#kestrel-admin/*` | `layers/admin/app` | `layers/admin` only; the lint rule limits the alias inside this repo, while the imports from it that the consumer guide documents are versioned |
| `#kestrel/*` | the core entries (`pipelines`, `modules`, `collections-ui`, `cast`, `config`) and the virtual ids of the Nuxt modules (`blocks`, `block-images`, `image-sizes`, `layouts`, `build-assets`, `migrations`, `migration-files`, `schemas`, `optional-modules`, `consumer-pipelines`, `consumer-modules`, `consumer-logger`, `consumer-block-tags`, `consumer-site-i18n`, `consumer-data`) | everyone; the main surface documented for consumers, next to the documented parts of `#kestrel-admin/*` |

`#kestrel-core/condition-engine` holds the pattern engine; the admin imports it dynamically, as a part of the bundle of
its own, and code that runs in Node imports it where it judges conditions.

`layers/public` has no alias: nothing imports the public layer. The aliases are registered in
`layers/core/nuxt.config.ts` (Nuxt, Vite and Nitro resolvers), `layers/admin/nuxt.config.ts` and
`vitest.config.ts`. Four ESLint rules in `playground/eslint.config.mjs` enforce the boundaries in CI:
`kestrel/layer-boundaries` fails a relative import that walks into another layer (`../../../core/...`)
or an absolute `~~/layers/...` import that does the same;
`kestrel/no-admin-from-public-or-core` refuses `#kestrel-admin/*` outside `layers/admin`;
`kestrel/no-backend-in-ui-layers` refuses `@michaelthielemann/kestrel*`, including as `import type`, in
`layers/admin`, `layers/public` and `layers/core/app`, except `layers/core/app/types/**` and some
dependency-free subpaths, among them the renderer's `static-marker`, delivery-static's `site-url`, `data-format`, whose paths and
version `useCollectionData()` reads the data files by, and `search-format`, whose functions give an entry in the site
search the texts and the address the export gives it, contracts'
`helpers/html-allowlist`, whose lists and attribute rules `useSanitizedHtml()` shares with the backend's
HTML sanitizer, contracts' `helpers/value-rules`, the rules on the input of a text, which the admin judges as the server does,
contracts' `helpers/markup`, whose limits it reads a text to in the browser as on the server, contracts'
`helpers/mediaType`, whose matching the media picker shares with the
backend's media type check, contracts' `helpers/session-headers`, the request headers and their reason that
`useAdminApi()` shares with the backend's authentication, and images-default's `framing`, whose crop functions the
admin's crop preview runs so that it shows exactly the cut the server renders, images-default's `refit`, with which
the crop editor fits a crop to a replaced picture as the server does, contracts' `helpers/blocks`, and media-default's
`transliterate`, so that slugs and folder names match the server's file names; and
`kestrel/backend-types-only-in-core-app-types` applies inside that `types/**` directory and allows
`@michaelthielemann/kestrel*` there only as `import type`, and bans a package's `*/impl` subpath outright,
type-only import included: those types come from the generated OpenAPI document instead (see "Generated
API types" below). Backend runtime imports live in `layers/core/server`, `layers/core/pipelines`,
`layers/core/config`, `layers/core/module-registry`, `layers/core/modules`, `layers/core/schemas` and
`packages/renderer-nuxt`. Files in `layers/admin/app` and `layers/public/app` import the composables, utils and
values they use from a layer explicitly (`#kestrel-core/app/...`, `#kestrel-admin/...`, a relative path inside their own
layer) instead of relying on Nuxt's auto-import, so a project export of the same name cannot replace what a layer
calls; `kestrel/explicit-layer-imports` enforces it and `node scripts/explicit-layer-imports.mjs` adds the missing
imports (`--check` only lists them; it needs `pnpm exec nuxt prepare playground` first). Auto-imports stay available to
a project's own code.

## Generated API types
`layers/core/app/types/openapi.generated.ts` is derived, not hand-written: `pnpm generate:api-types`
(`scripts/generate-api-types.ts`) composes the pipeline preset with every feature enabled, boots a Kestrel
instance from it, generates its OpenAPI document with `@michaelthielemann/kestrel-openapi`, and runs
`openapi-typescript` on that document. The result exports `paths`, `components` and, since every OpenAPI
operation's `operationId` is the pipeline name, an `operations` map keyed by pipeline name — `api.ts` reads
individual response bodies off it, for example `operations['pagePublishStatus']['responses'][200]['content']['application/json']`
for the publish status of a page.

A read that ends with `authz.fields` (see **Public reads and field grants**) documents two answers: its 200
is the union of `components['schemas'][<pipeline>]`, what a caller whose roles keep every field receives,
and `components['schemas'][<pipeline>.anonymous]`, what a caller without a session receives. `api.ts` reads
them through `FullOf<'getMedia'>` and `AnonymousOf<'getMedia'>` rather than off the 200. `MediaItem` is
`FullOf<'getMedia'>`, the admin's item; the public layer's `PublicMediaItem` is `AnonymousOf<'getMedia'>`.
`PublicPageDocument` is the hand-written page (for its `body` and `seo` types) without its timestamps, and
becomes `never` when it names a field the anonymous `resolvePage` answer does not declare, or when that
answer carries a timestamp, so a drift fails `nuxt typecheck`.

`pnpm test` runs `scripts/generate-api-types.ts --check` first (the package.json `pretest` script) and
fails if regenerating would change the file, so a stale generated file or a renamed response field breaks
both `pnpm test` and `pnpm typecheck` (any type in `api.ts` derived from the stale field disappears or
changes shape, and every place that consumes it stops compiling). Regenerate after a backend upgrade or a
pipeline change with `pnpm generate:api-types`, then commit the updated file.

`pnpm generate:error-fixtures` (`scripts/generate-error-fixtures.ts`) boots the preset with a small block
schema, provokes one refused write or path preview per kind of error the admin maps (block schema problems,
repeater rows, redirect rules, an unknown property, a taken path, a locale code as a path, the reasons of the path
preview) over HTTP and writes each answer, with document ids and `runId` replaced by placeholders, to
`layers/admin/app/actions/__fixtures__/errors/`. The taken path is also written as the layer answers a caller who
may not read the holder's collection. The admin's error mapping is tested against these answers, and `pretest`
runs the script with `--check`, so an installed backend whose messages or details differ fails `pnpm test` until
the fixtures are regenerated and the mapping still places every error.

`api.ts` re-exports a name for every type the admin already imports so its own call sites are unaffected.
The types that used to come from a backend package's `impl` subpath (`ImageSizeRow`, `ImagesJob`,
`ImagesFailedVariant`, `Provenance`, `MediaVariant`, `MediaStatus`, `MediaItem`, `PublishStatusEntry`,
`DeliveryState`, `ReplicationStatus`, `ReplicationPoint`, `RestorePointKind`, `ReplicationSnapshotResult`,
`ReplicationRestoreResult`) now alias a piece of `operations[...]` instead. A field a pipeline's
`describe().output` leaves undeclared or declares as a free map renders as `unknown` or an index signature in
the generated file. A type keeps a hand-written narrowing of such a field only where something other than the
schema guarantees the shape, and says what in its TSDoc: `Identity.claims` (the authn modules set `roles`, and
`authn-multi` also `username`) and `RedirectsDocument.rules` (every write is validated against the layer's
`redirects.rules` schema). Every other response type aliases `operations[...]` or `FullOf`, including fields that
stay `unknown` such as `SettingsDocument.navigation`, which its readers check at runtime.

`MediaItem`, `ReplicationStatus` and `ReplicationSnapshotResult` alias `operations[...]` directly, with no
optionality workaround: the backend packages' `describe().output` marks every field of these three
`required`, matching what the pipelines always set. `layers/core/app/types/api.types.test.ts` pins the
published shape against a hand-written `Expected*` interface, so a field that becomes optional in a future
generated document fails the test instead of silently widening the public type.

The preset that `scripts/generate-api-types.ts` boots grants anonymous callers every public read
(`pages.read`, `settings.read`, `media.read`, `redirects.read`), so every read that ends with
`authz.fields` gets its `.anonymous` answer documented. It enables every `Feature` this layer defines, so the
generated document — and therefore `operations[...]` in `api.ts` — describes the full surface regardless
of which features or collections a given consumer's own `definePreset` call enables; a route a consumer
drops via `exclude` or narrows via `overrides` is missing at run time even though its type still exists.

## Type-assertion boundaries
`as unknown as T` and `as any` are banned by lint (`eslint.config.mjs`'s third config block, no type
information needed). The one sanctioned double cast is `boundaryCast<T>(value, boundary)`, `boundary`
one of `"json"` (`JSON.parse`/fixture data), `"ast"` (a third-party parser's nodes), `"dom"` (a DOM-like
library without types) or `"host"` (augmenting a host/global object) — the only kinds of untyped-source
crossing it may be used at. Server and build code imports it from `@michaelthielemann/kestrel/cast`
(`packages/core/src/cast.ts` in the backend repo); app/browser code, which does not bundle runtime code
from the core package, imports the same function from `layers/core/app/utils/cast.ts` via the
`#kestrel/cast` alias (`layers/core/nuxt.config.ts`, the same mechanism as `#kestrel/pipelines`/`#kestrel/modules`).

Type-aware lint (`playground/eslint.config.mjs`'s `kestrel/type-aware` block) covers every tracked `.ts` and
`.vue` file — layers, `layers/core/upgrade`, `packages`, `playground`, `scripts` and `e2e`, tests included — except
the exclusion list in that block. It catches unsafe use of `any`-typed values (the
`no-unsafe-*` rules: `no-unsafe-argument`, `no-unsafe-assignment`, `no-unsafe-call`,
`no-unsafe-member-access`, `no-unsafe-return`, `no-unsafe-type-assertion`), unhandled or misused
promises (`await-thenable`, `no-floating-promises`, `no-misused-promises`, `require-await`),
unnecessary type assertions (`no-unnecessary-type-assertion`) and template expressions that stringify
something other than a string (`restrict-template-expressions`). A new directory is covered without a
change to the config; `scripts/eslint-rules.test.ts` fails when a tracked file outside the exclusion list does
not get `no-floating-promises` as an error.

`kestrel/linear-expressions` refuses a regular expression in shipped code of the layers and packages that takes time by the
square of its text, such as `/\/+$/` on a path of slashes that ends in a letter: the text is often one somebody else sent or
stored. Start the match only where the run starts (`/(?<!\/)\/+$/`), or count from the end where the code runs in the browsers of
visitors, some of which know no lookbehind. `layers/core/upgrade` is left out, since it reads the files of its own project.

The block's `parserOptions.project` is `playground/.nuxt/tsconfig.app.json` with `playground/tsconfig.json` as
the fallback for files the app project does not include, and `extraFileExtensions: ['.vue']` lets it read `.vue`
files. Two blocks without rules only change the project: `kestrel/type-aware-project-server` uses
`playground/.nuxt/tsconfig.server.json` for server, pipeline, module and registry code, `packages/renderer-nuxt`
and `playground/shared`, and `kestrel/type-aware-project-e2e` uses `e2e/tsconfig.json` for `e2e/**`. The exclusion
list holds declaration files (`*.d.ts`), the scaffold under `packages/create-kestrel/template/**`, which ships to a
consumer project with its own TS project, the sample projects under `layers/core/upgrade/__fixtures__/*/**` and three
`packages/create-kestrel` test files (`prompts.test.ts`, `scaffold.e2e.test.ts`, `template.test.ts`). The test files
and helpers that sit directly in `layers/core/upgrade/__fixtures__/` (`fixture.test.ts`, `kestrelCli.test.ts`,
`materialize.ts` and others) are checked like the rest of the layer. The create-kestrel tests consume the package's
untyped `.mjs` sources, which resolve to `any` and cascade into `no-unsafe-*` findings unrelated to what these checks
guard.

`layers/core/nuxt.config.ts` sets `typescript: { shim: true }`, and every consumer extending the layer
inherits it: the layer ships a `*.vue` shim so a plain `.ts` file's `.vue` import resolves to a real, if
loosely-typed, component (`utils/field-components/builtin.ts` and `register-builtin-editors.ts` rely on this) instead of
an unresolvable module. `vue-tsc` (`pnpm typecheck`) is unaffected either way, since it resolves `.vue`
files itself and keeps checking real prop types whether or not the shim is present. The shim cannot match
`InsightsGraph.vue`'s `defineAsyncComponent(() => import('#kestrel-insights-canvas'))`, since that bare
alias does not end in `.vue`, so `layers/admin/modules/insights-graph/index.ts` declares that virtual
module's shape directly instead.

## Runtime
```
browser (Nuxt SPA, /admin/**)
   │  useApi()  →  /api/*  (HttpOnly session cookie __Host-kestrel_token)
   ▼
Nitro  server/api/[...].ts  →  createKestrelHandler(kestrel, { mountPath: "/api" })
       server/plugins/kestrel.ts  (layers/core)  boots once per process:
         boot({ config: kestrel.config.ts, modules: #kestrel/consumer-modules, pipelines: #kestrel/consumer-pipelines,
                localStart: localStartRequested() })
         kestrel.start()  (cron + event triggers, off in a local start)
       server/api/health.get.ts  →  { ok, uptimeSeconds } | 503        (liveness)
       server/api/ready.get.ts   →  { ready, uptimeSeconds } | 503     (readiness)
       server/api/admin/schema.get.ts  →  kestrel.run("adminSchemaModel")  (admin schema)
```
`GET /api/health` is liveness and `GET /api/ready` is readiness, and once booted they can disagree:
`/api/ready` is 200 `{ ready: true, uptimeSeconds }` once the boot promise has resolved and the booted
`Kestrel`'s `health()` reports `ok: true`, otherwise 503 `{ ready: false, state, error?, code }` with
`state` (and `code`, the same value — `useApi()`'s generic `ApiError.code` is how the admin layout reads
it without a bespoke fetch) one of `booting`, `failed` (boot rejected) or `degraded` (booted, but
`health().ok` is false). `/api/health` stays 200 through `booting`/`failed` — a bad config must not
become a restart loop — and only answers 503 `{ ok: false, error, uptimeSeconds }` once
`health().restartRequired` is true. `health()` aggregates every module's own synchronous `health(
instance)` hook (`readiness.ts`'s `readinessFromHealth`/`livenessFromHealth`); it does no I/O and never
reflects an in-flight call's outcome, so a contended write cannot make either probe flap. Use
`/api/health` for a restart policy and `/api/ready` for load-balancer traffic.

### `GET /api/admin/schema`
One route in `layers/core/server/api/admin/schema.get.ts` answers everything the admin needs to know
about the content model, and which pipelines the caller may reach and where. It runs the preset
pipeline `adminSchemaModel` (`authn.requireUser`, `content.describeModel`,
`authz.describePipelineAccess`) through `kestrel.run` with the request headers and the client IP —
resolved by Kestrel's own `clientIp()` under the `trustProxy`/`proxyHops`/`trustedHeader` policy the h3
adapter uses, never from a raw `x-forwarded-for` — so token and rate limits are checked exactly as on
any backend route; a run with `status >= 400` is passed through with `responseForRun`, the same status,
body and headers the h3 handler produces, so `useApi()`'s `ApiError` mapping works unchanged. On
success `schemaFromRun` (`server/utils/admin-schema.ts`) joins the run's `pipelineAccess` with the
booted HTTP trigger table (`buildCapabilities`, `server/utils/admin-capabilities.ts`) and the pure
assembly (`buildAdminSchema`) answers

```
{ locales: { all, primary, prefixPrimary },
  homeSlug,                            // the slug served at a locale's root; the admin shows it as an empty slug field
  collections: AdminCollection[],      // ordered like the model's types, each with its own capabilities
  features: Feature[],
  capabilities: Record<string, { method, path, maxLimit? }> }  // every other pipeline the caller can reach and is not denied; maxLimit is the `limit` maximum a list route declares
```

A pipeline appears only when the booted trigger table still exposes it over HTTP and the caller passes
every `authz.require` step on it; one gated by anything else, or by nothing, still appears — the
server's own check on the actual call is the only guarantee. A pipeline a collection's verbs claim
(`collectionVerbs`, `layers/core/pipelines/capabilities.ts`) never appears in the top-level
`capabilities` map, even when it is absent from the collection's own entry. If the run ends without a
valid `pipelineAccess` — a consumer override of `adminSchemaModel` dropped the step, or a step replaced
`ctx.result` with something that is not an object — the route answers 500 instead of guessing.

Under the same response headers every backend answer carries: `cache-control: no-store`,
`x-content-type-options: nosniff` and `x-kestrel-run-id`. While Kestrel is booting or failed the route
throws the same 503 the `/api/**` handler throws — `bootFailure()` in `server/utils/boot-failure.ts`,
`{ statusCode: 503, statusMessage: "Kestrel failed to boot", data: { state, error? } }` — so both share
one shape.

`AdminSchema` and `AdminSchemaLocales` live in `layers/core/app/types/api.ts`, so the admin imports them
from `#kestrel-admin/types/api`. A field stored as `json` carries the schema the booted `validate-jsonschema` checks it with
(`fieldSchemasOf`, `server/utils/bundled-schemas.ts`), all but those checked against the generated block schema, which the admin
builds from its own block definitions (`blockShape`, `layers/core/block-shape.ts`). The model comes from the run result (the backend's own config), the UI
hints from `~~/shared/collections-ui` and `features`/`prefixPrimary` plus the fallback locales from
`~~/shared/model` — all server-side, the same way `server/plugins/kestrel.ts` imports `~~/kestrel.config`.
`layers/core/server/__fixtures__/admin-schema.json` freezes the playground's answer for an admin role with no
capability denied. Its `features` are those the playground declares in `playground/shared/model.ts`, so features
the playground leaves out (`migrations`, `eventsQueue`, `mfa`) are absent. The fixture action tests seed
`ActionDeps.capabilities` with it.

The `kestrel/admin-api-routes` ESLint rule (`playground/eslint.config.mjs`) keeps `layers/admin/app`
from growing a second, hard-coded way to reach the backend: it bans a path literal passed to the admin
API client, a hand-built `{ method, path }` route object (including one built by spreading an existing
route and overriding `path`), a raw `/api` URL outside `apiUrl()`, importing `useApi` under any name,
and calling `useApi()`, `$fetch`, `useFetch()`, `fetch()`, `globalThis.$fetch` (directly or through
`.create()`) or `new XMLHttpRequest()` directly — everything goes through
`useAdminApi()`/`useUploadTransport()` with a route from `useCapabilities()`. `useApi.ts` (in `layers/core`),
`useAdminApi.ts`, `useAuth.ts`, `useSchema.ts`, `useUploadTransport.ts`, `utils/capabilities.ts`,
`utils/admin-client.ts` and `utils/reauth.ts` are exempt, since they are the routing primitives
everything else is built on (`useAuth`/`useSchema` call `useApi()` directly rather than
`useAdminApi()`, which would import them back). Being
an AST-only rule, it does not see a bypass written as a Vue `<template>` expression (`@click="api({
method: 'DELETE', path: '/users/x' })"`), a route object assembled through a computed key
(`{ method: 'GET', [key]: '/users' }`) or `Object.assign({ method }, { path })`, or reached through a
renamed import of `$fetch`/`fetch` — the server still authorizes every call regardless, so these are a
maintenance gap, not a security one.

Three routes the admin needs before it can read a schema at all — `login`, `logout`, `me` — are fixed
regardless of the consumer's trigger list (`ADMIN_BOOTSTRAP_ROUTES`, `layers/core/fixed-routes.ts`):
`server/plugins/kestrel.ts` refuses to start unless the booted trigger table still binds them to
`POST /login`, `POST /logout` and `GET /me` (an alias next to the fixed route is fine).

A failed boot is loud: `server/plugins/kestrel.ts` logs it through the Kestrel `consoleLogger`
(`module` + `reason` from `KestrelBootError`), keeps the state observable via its exported
`getKestrelState()`, answers every `/api/*` request with 503 instead of 500, and — outside `nuxt dev` —
exits the process with code 1. When a check fails after `boot()` returned, the boot path stops the instance itself
before it records the failure (best effort, for at most 3 s: a failing or late `stop()` is logged and does not replace the boot error), so no
trigger, database connection or instance lock outlives the failed boot; the `close` hook therefore skips `stop()`
after a failed boot. The media path check runs before `kestrel.start()`, so a failing one leaves no cron or event
trigger running and no HTTP listener open.

`reportBootFailure` (`server/utils/boot-failure.ts`) prints a multi-line banner in every mode (`module`,
`reason` and a hint) through the same `consoleLogger`, one line per call, so a broken config does not scroll
off as a single JSON line among many, and then ends the process with code 1 outside `nuxt dev`. The hint is
to fix `kestrel.config.ts` and restart. For `instance-locked` it follows the reason instead: a lock held by
another process names its host and PID and the `allowConcurrentProcesses: true` opt-out, a lock
that recorded no host and PID gets a general hint, a lock file that cannot be used as a lock is to be deleted when
no process uses the database, a heartbeat lock file of Kestrel 6 is to be stopped or deleted, and a lock that could not
be taken because other processes keep replacing it asks to retry. Every lock hint names the restart, because `nuxt dev`
keeps a failed boot until it is restarted. In `nuxt dev` a restart starts the new server before the old one
has released the lock, so the new server can find the old one as the holder; the hint then adds that a
restart can overlap the process it replaces and to restart once more if that process has just exited.

`layers/admin`'s `admin` layout — the layout every
admin page, including `login.vue`, renders under — calls `GET /api/ready` once on mount
(`useBootStatus`); when it reports `state: "failed"`, the layout renders a full-page notice (`role="alert"`,
the boot error, a hint to check the server log) instead of the rail and the page's own content, so a
broken backend cannot be mistaken for an ordinary login screen. There is no polling: the check runs once
per app load.

The Nitro plugin registers the image sizes declared by blocks and layers (`imageSizes` from
`#kestrel/image-sizes`) after `kestrel.start()`, by running the triggerless preset pipeline
`registerImageSizesBoot`. It imports them from `#kestrel/image-sizes`, not from `#kestrel/blocks`:
the blocks module statically imports every block SFC, and a `.vue` import inside the Nitro bundle
breaks the server build (`nuxt build`) and every dev request. `images-default` keeps code-declared sizes in memory only, so without that
call a restarted instance would only know its config/default sizes and variant URLs of declared sizes
would 404.

`layers/core`'s server utils (`server/utils/modules.ts`) identify submodules by the steps they register,
not by package name in three places:

- The upload limit (`server/utils/limits.ts`) looks up the module that registers `media.upload`.
- The inline-SVG check (`http.inlineTypes`, `server/utils/inline-types.ts`) looks up the module that
  registers `sanitize.svg`.
- The media-paths boot check (`assertMediaPaths`, `server/utils/media-paths.ts`) looks up the modules
  that register `media.upload`, `images.attach` and `delivery.exportIndexes`.

The owning module name comes from the booted instance's `kestrel.steps.owner(step)` — the real step
registry, not a pre-boot probe of each module's `steps()` factory — so all three run after
`boot()`/`kestrel.start()` resolves. Readiness (`server/utils/readiness.ts`) does not look up a step
owner at all: it reads `kestrel.health()`, the synchronous, no-I/O per-module health hook, not a probe of
any particular step. A
drop-in replacement for any of those three modules works without touching `layers/core`. A configured media
module whose `maxBytes` cannot be determined — not in the entry config and not defaulted by the module's
own `configSchema` — fails the boot with a clear message instead of silently dropping the limit.

The preset checks (`checkPreset()`, `definePreset()`) and the admin schema read the standard modules
`kestrel-authz-roles`, `kestrel-delivery-static`, `kestrel-events-queue`, `kestrel-replication-sqlite`,
`kestrel-revisions-default` and `kestrel-site-default` by their package name in the module list, through the `configSchema` each of those
packages exports (`pipelines/module-config.ts`, `parsedConfigOf()`): a default such as `site-default`'s
`maxCascade` or `replication-sqlite`'s `prefix` is the schema's, not a copy. A config that does not parse is read as
written and left to the boot to report; a key the schema would fill but the entry does not write counts as not
written. A replacement module under another package name, loaded through `presetModules(modules, extra)`, is not seen
by these checks.

`kestrel.config.ts` (triggers, module config, and the exported `preset` from `definePreset` — see
**Pipeline presets**) is a consumer file at the app root. `kestrel.modules.ts` and `pipelines/index.ts`
are optional consumer files; `server/plugins/kestrel.ts` imports the module list and the pipeline list
through two aliases instead, `#kestrel/consumer-modules` and `#kestrel/consumer-pipelines`
(`layers/core/modules/consumer-entries`), each resolved once at Nuxt startup: to the consumer file when it
exists at the app root, else to a default in `layers/core` — `presetModules(config.modules)` (see
**Module registry**) for modules, `preset.pipelines` unchanged for pipelines. The same module resolves
`#kestrel/consumer-block-tags` to the optional `shared/block-tags.ts` (block tag labels for the admin
picker), `#kestrel/consumer-admin-i18n` to the optional `shared/admin-i18n.ts`, `#kestrel/consumer-site-i18n` to the optional
`shared/site-i18n.ts` (the public site's frame texts, resolved per text by `layers/public/app/utils/site-texts.ts`
and read through `useSiteTexts()`) and `#kestrel/field-types`
to the optional `shared/field-types.ts` (consumer-declared field types, see `docs/field-types.md`), each to an empty
map when the file is absent. `#kestrel/consumer-data` resolves to the optional `shared/data.ts` or to a declaration without
collections; `useCollectionData()` imports only its type, so the content model does not reach the browser. All of them stay statically imported either way, so Nitro and Vite bundle them
without dynamic loading and without "import is undefined" warnings. `http: null` — Kestrel serves through
Nitro's `server/api/[...].ts`, not its own listener. Data lives in the consumer's `./data` (SQLite +
blobs), git-ignored.

Creating or deleting `kestrel.modules.ts`/`pipelines/index.ts` while the dev server is running needs a
restart — the exists-else-default check runs once, in the Nuxt module's `setup()`.

Because `kestrel.config.ts` is bundled into the Nitro server, neither the process cwd nor
`import.meta.url` points at the app any more, and a built `.output` must not depend on the build machine's
paths. `layers/core/modules/schemas` therefore bundles the JSON Schemas: its template `#kestrel/schemas`
lists the schema *paths* in dev (the generated `<buildDir>/kestrel/pages.body.json`, the consumer's
`schemas/*.body.json` and `schemas/settings.navigation.json` when present, else the layer defaults) and, on
`nitro:build:public-assets`, is rewritten with the schemas *inlined*. The Nitro plugin passes them through
`applyBundledSchemas` (`server/utils/bundled-schemas.ts`), which swaps the matching keys of the
`validate-jsonschema` module config before boot — so `presetSchemas`' path defaults only matter outside
Nuxt. `process.env.KESTREL_APP_ROOT` is replaced in the dev bundle only (with the app root); a production
server reads it from the environment and falls back to the process cwd (it decides where `data/export`
and the `here()` helper of a config resolve).

IP allowlists: `server/plugins/access.ts` parses `runtimeConfig.kestrel.access` (`admin`, `site`,
`trustProxy`, `proxyHops`, `trustedHeader`, `trustedProxies`, `probes`, `probeDetails`, `siteCredentials`) into `net.BlockList`s and the core's
`clientIpResolver` at start (an invalid entry throws); `server/middleware/ip-allowlist.ts` calls `guardAccess`
(`utils/ip-allowlist.ts`) for every request. It maps the request to a scope with `accessScope` (admin UI,
admin/account API, all API writes and the signed-in reads of the media library, that is folders, trash and a
list without `ids` unless `media-default` lists anonymously, are `admin`, everything else `site`), classifying `routedPath`: the
path with dot segments resolved and each segment decoded, which is the path the API adapter routes, so
`/api/x/../users` is judged as `/api/users` (the adapter itself answers 400 to it). Under `siteCredentials: "admin"`,
the default, an admitted `site` request from outside a set `admin` list loses `Authorization` and the session cookie
(named by `sessionCookieName(secureCookies(modules))`) before its handler. It answers 403 when a
trusted proxy sent the request without the configured trusted header, or when the scope has a list and the
client address is not in it; a `GET` of `/api/health` or `/api/ready` without the trusted header, or under
`trustProxy` alone without any `X-Forwarded-For` while the `site` list is set (the optional `policy` of
`AccessRules`), is judged by the peer address instead and answered with `{ ok }` or `{ ready }` alone
(`probeBody`); with `probes: "minimal"` a probe the `site` list refuses gets that answer too. Under
`probeDetails: "admin"`, the default, `probeAnswer` (`utils/probe-details.ts`) gives `error`, `state` and `uptimeSeconds`
only to a caller inside the `admin` list whose request passes the trigger-less preset pipeline `probeDetails`
(run like `adminSchemaModel`, with the request headers and the client address), and `bootFailure()` drops
`error`; both read the setting through `probeDetailsSetting()`, which answers `all` under `nuxt dev`. A request whose
forwarding header was ignored because the peer is not a trusted proxy is logged through the core's
`forwardingWarner`, once per peer and hour. The address is the core's: the socket peer, and only when that peer is in
`trustedProxies` (default loopback; a Unix socket counts as loopback) the trusted header or the
`X-Forwarded-For` entry `proxyHops` from the right. The same resolver feeds `ctx.ip` through the API, the
`/media/**` and the index file handlers. Each answers `HEAD` on every route it answers `GET` on, through the same pipeline and with the
headers of the `GET`, so `curl -I` on a media file or on `/api/media/<id>/file` reports what a download would. Only Nitro's in-process `localFetch` (SSR, publishing, static delivery) passes
unchecked, recognized by its mock socket; the `nuxt dev` server does not enforce the lists. IPv4-mapped IPv6
addresses are checked as IPv4. Nitro serves the hashed `/_nuxt/*` build assets and the app's own `public/` files before
server middleware runs, so those stay reachable even with a closed `site` list; a `public/robots.txt` that wins over the
exported one is among them.

## Consumer contract
An app that extends `kestrel-web` provides, at its root:

| file | purpose |
|---|---|
| `kestrel.config.ts` | `defineConfig({ modules, triggers, http: null })` — the backend's module config and HTTP-trigger routing; also exports `preset` (`definePreset({ modules, features, collections, ...pipelineChanges })`, see **Pipeline presets**; the same `pipelineChanges` go to `presetModuleConfig({ pipelines })`). The `modules` list comes from `presetModuleConfig()` (see **Consumer module config**); writing it out by hand still works; see consumer guide §3 (your own responsibility). |
| `kestrel.modules.ts` *(optional)* | The module *implementations*, a record keyed by the `use` of each entry in `kestrel.config.ts`'s `modules`. Needed only when a `modules` entry isn't a standard `@michaelthielemann/kestrel-*` package — see **Module registry**. |
| `kestrel.logger.ts` *(optional)* | The `Logger` the embedded backend writes to (boot, handlers, boot failure), as its default export; `consoleLogger` without it. See consumer guide §4, "Writing the server log somewhere else". |
| `pipelines/index.ts` *(optional)* | Exports `pipelines`, the list of pipeline definitions referenced by `kestrel.config.ts` triggers — `[...preset.pipelines, ...ownPipelines]`. Needed only once you have pipelines of your own. |
| `shared/model.ts` | The content model — `locales`, `defaultLocale`, `prefixPrimary` (whether public URLs prefix the default locale too; the backend resolves a default-locale path with or without the prefix, and builds `_paths`, internal links and the exported paths with it), `contentTypes` — and `features`, the `Feature[]` list passed to `definePreset`/`presetSchemas`/`presetCollectionsUi`. Backend config: consumed by `kestrel.config.ts`, by `shared/collections-ui.ts` and, server-side, by the `GET /api/admin/schema` route (so backend and admin UI can't drift). The admin browser bundle does not import it. |
| `shared/collections-ui.ts` | The admin UI for each collection: labels, icon, editor, field layout/labels/overrides, and the optional `workflow`. `defineCollectionsUi({ ...presetCollectionsUi({ features }), ...ownEntries }, contentTypes)`, see **Collection UI**. |
| `shared/field-types.ts` *(optional)* | Field types of your own: `defineFieldTypes({ color: { storage, schema, empty } })`. Passed to `presetModuleConfig`/`definePreset` as `fieldTypes`, read by the blocks module at build time and by the admin through `#kestrel/field-types`. See `docs/field-types.md`. |
| `shared/data.ts` *(optional)* | The collections published as JSON files and the fields everyone may read there: `defineCollectionData(contentTypes, { team: { fields } })`. Passed to `presetModuleConfig`/`definePreset` as `data`; types `useCollectionData()`. See **Collections as data files**. |
| `app/blocks/*.vue` | One SFC per block. Its `defineProps({ … field factories … })` IS the block schema and its `defineBlock({ … })` the block metadata; the file name is the block name. No registry, index or definitions file. |
| `migrations/*.ts` *(optional)* | One `defineMigration({ id, collection, up })` per file, collected sorted by filename into `#kestrel/migrations` (`modules/migrations`, directory configurable via `kestrel.migrationsDir`). Needed only with the `migrations` feature on. |

## Consumer module config
`layers/core/pipelines/config.ts` (`presetModuleConfig`, re-exported from `#kestrel/pipelines`) builds a
`kestrel.config.ts` `modules` list from `{ dataDir, blobstore, model, features, roles, bootstrap, media?,
ratelimit?, llms?, migrations?, session? }`. It emits the base modules, `kestrel-ratelimit-memory` among them, plus
exactly the modules the given features require — the same feature→module mapping `definePreset` checks (`pipelines/features/*.ts`) — in
the canonical order, and derives from the model what is derivable: `media.locales`/`defaultLocale`,
`references.targets` (media, every multi collection and every `ref` field's `to`; the references feature
wires check/index/guard/unindex into every generic multi collection and a re-index after every single
collection's write group, right before its emit), `references.schemas`
(`referenceSchemas()`: the `json` field schemas from `presetSchemas()`, or from the `schemas` of an override
on `validate-jsonschema`, which a hand-written list (your own responsibility, consumer guide §3) passes the same way; with the `references` feature
`definePreset` warns about a missing `<collection>.body` schema or inline one carrying `x-kestrel-ref`; the
block schema marks media and relation fields with `x-kestrel-ref`), `delivery.types` (every
routed collection), `site-default`'s `routes`, `validate-jsonschema.schemas` via `presetSchemas()`, `publicPath` on
both media modules from `MEDIA_PUBLIC_PATH`, and, with `delivery`, `publicCopy: { prefix }` on both from
`SITE_PREFIX`. Both constants live in `layers/core/mount-path.ts` (`MEDIA_PUBLIC_PATH`) and
`pipelines/config.ts` (`SITE_PREFIX`), shared with `server/plugins/kestrel.ts` and the media-paths boot
check — nothing can drift. `authz-roles` gets `roles` and `anonymous` as given and `anonymousFields`
derived from the model and the features (see **Public reads and field grants**).

`layers/core/config/` (`#kestrel/config`) is the environment half, deliberately free of preset types:
`kestrelDataDir()`, `requiredEnv(name)`, `adminPasswordHash()`, `envBlobstore(dataDir)`,
`envStorageMigrations()` and `envRecovery()`; all but `adminPasswordHash()` also take an environment map in place of `process.env`,
which the upgrade plugin's `ops` hook passes for a deployed environment. Production
without `KESTREL_ADMIN_PASSWORD_HASH`, or an S3 blobstore without its variables, throws while the config
loads, naming the variable. `playground/kestrel.config.ts` uses `kestrelDataDir()` with a literal
filesystem blobstore and the development hash, so building and previewing the playground needs no
environment.

## Module registry
`layers/core/module-registry/` is the `#kestrel/modules` public API: `moduleRegistry` (every standard
`@michaelthielemann/kestrel-*` package's default export, keyed by its package name) and
`presetModules(modules, extra?)`, which maps `kestrel.config.ts`'s `modules` list to a record of
implementations keyed by each entry's `use:` name, as `boot()` takes it, looking each name up in `extra` first,
then `moduleRegistry`, throwing naming the `use:` value when neither has it. `layers/core/nuxt.config.ts` aliases it as `#kestrel/modules`, the same
mechanism as `#kestrel/pipelines`. `layers/core/modules/consumer-entries` (see **Runtime**) is the only
built-in caller — its default `#kestrel/consumer-modules` fallback is `presetModules(config.modules)`
with no `extra`, so it only ever resolves standard packages; a consumer with a non-standard module keeps a
`kestrel.modules.ts` that calls `presetModules` itself, passing that module through `extra`.

## Pipeline presets
`layers/core/pipelines/` (`index.ts` — the `#kestrel/pipelines` public API: `definePreset`,
`presetSchemas`, `referenceSchemas`, `presetModuleConfig`, `Feature`; `config.ts` — the module-config builder, see
**Consumer module config**; `base.ts` — the always-on pipelines (auth including `adminSchemaModel`
(`authn.requireUser`, `content.describeModel`), which has no trigger and is run by the
`GET /api/admin/schema` Nitro route, `getSettings`/`getAnySettings`/`setSettings`, media
including the nightly report-only `reconcileMedia` and its two admin routes `reconcileMediaReport`
(`POST /admin/media/reconcile`) and `reconcileMediaDelete` (`POST /admin/media/reconcile/delete`,
`media.reconcileDelete` — the deletion is in the pipeline, not in the request body), plus `resolvePage`
when `pages` is in `collections`); `collections.ts` — generates a `multi` or `single`
collection's CRUD pipelines and HTTP triggers from its name and `kind`/`fields`; `features/*.ts` — one
factory per feature; `triggers.ts` — the canonical, feature-tagged, collection-independent trigger list
(auth, `settings`, `redirects`, `site/*path`, media, cron/event); `compose.ts` — the
patch/override/exclude/schedule mechanics, including the `after` anchor a step uses to sit directly
behind another) ships every standard pipeline, its HTTP/cron/event triggers,
and the `<name>.body`/`redirects.rules` JSON-Schema paths as one preset. `layers/core/nuxt.config.ts`
aliases it as `#kestrel/pipelines`, the same mechanism as `#kestrel/blocks`, so a consumer's
`kestrel.config.ts` and (optional) `pipelines/index.ts` can import it.

`definePreset({ modules, features, collections?, collectionsUi?, overrides?, exclude?, schedules?, exportDir?, homeSlug? })`
composes pipelines in this fixed order:

1. Base pipelines.
2. Collection-derived pipelines (`collections.ts`, one `multi` or `single` CRUD set per entry in
   `collections`; `settings`/`redirects` are excluded here since they're already in base/the `redirects`
   feature).
3. Feature patches, in this feature order — `ratelimit` (always on, whether `features` lists it or not), `sanitizeSvg, references, links, delivery,
   redirects, images, replication, migrations, audit, insights, eventsQueue, workflow, revisions, trash, mfa, presence, inbox, transfer, bulk` — and, within
   one feature, in the order its patches are declared.
4. The emit fold and the relay (§ Events and the relay), then the field step on every public read and the two
   steps of a role's field grant (§ Public reads and field grants, § Field grants of a role).
5. `overrides`.
6. `exclude`.
7. `schedules`.

Each feature also names the module(s) it needs; a feature without its module throws at compose time, a
configured module whose feature is off only warns (the consumer may still use the module with pipelines
of its own).

`definePreset<C, S extends string = PresetStep>(options: PresetOptions<C, S>)` types `overrides`'s step
lists against `S`, which defaults to `PresetStep` (`module-registry/index.ts`) — the union of every step
name a registered module's `describe()` declares. A misspelled step in an `overrides` list fails
`nuxt typecheck`, not just boot; a consumer adding a module outside `moduleRegistry` widens `S` explicitly
(`definePreset<typeof contentTypes, PresetStep | "my-module.myStep">`) so the preset's own step names stay
checked alongside the addition.

`collections` defaults to `{ pages: <the built-in pages shape> }` when omitted, so a consumer that passes
none gets the `pages` pipelines and triggers. `pages` is the one collection name the generator
special-cases (`layers/core/pipelines/collections.ts`'s `NAME_OVERRIDES`): every other `multi` collection
uses its own name for every pipeline (`listNews`, `readNews`, `createNews`, …), but `pages` uses
singular forms (`readPage`, `createPage`, …) and event names (`page.created`, not
`pages.created`), so overrides, triggers and listeners written against those names keep working. A routed
collection — `pages`, and every multi collection declaring `mount: true` (`capabilities.ts`'s
`isRoutedCollection(name, model)`) — also gets the path index steps, the links feature patches
and the `delivery` feature's own publish/unpublish event pipelines (`publishPage`, or `publish<Name>` for a
mounted collection, `delivery-names.ts`'s `routedPipelineNames`); `pages` gets `resolvePage`, a mounted
collection `resolve<Name>`. Every other collection's pipelines are untouched by those features.

A `multi` collection with at least one `localized: true` field (`collections.ts`'s `hasLocalizedField`)
additionally gets `delete<Name>Translation` (`authn.requireUser`, `authz.require:<name>.delete`,
`content.removeTranslation:<name>`, `events.emit:<event>.translationRemoved`) and
`DELETE /<name>/:id/translations/:locale`, so a single locale's fields can be cleared without removing
the document — the backend answers 409 when it is the last remaining translation.

The same collections get three translation-state pipelines: `read<Name>TranslationState` (`GET /admin/translations/of/<name>/:id`,
`<name>.manage`), `list<Name>TranslationStates` (`GET /admin/translations/of/<name>?ids=a,b`, at most 200 ids) and
`mark<Name>TranslationCurrent` (`POST /admin/translations/of/<name>/:id/:locale/current`, `<name>.write`, with
`expectedUpdatedAt` required, answering the new state). A single collection with a localized field gets the first and
the last on `GET /admin/translations/of/<name>` and `POST /admin/translations/of/<name>/:locale/current`. The state lives in system columns of `content-default`, outside the `content@1`
document. The admin reads it into `useEditFormLocale` (`staleByLocale`, `currentStale`) to mark outdated languages in
`LocaleBar.vue`, to show `TranslationStaleBanner.vue` with its confirm action (disabled while the form has unsaved
changes; a refusal stays in the banner) and, through `useStaleTranslations`, to badge outdated rows in the tree and the
list. In a non-primary locale `useEditFormLocale` keeps the primary-locale document as
`source`; `useTranslationSource` and `useBlockSource` turn it into the read-only source regions
(`field/Source.vue`, `BlocksSource.vue`) and their copy actions: a field's source replaces the field, and
"Insert" (`insertMissingBlocks` in `block-source.ts`) adds only the source blocks the translation has no
block id for, next to their source neighbour, leaving the translation's own blocks as they are. Meta title and meta
description of a localized `seo` field show their source in `SeoFields.vue`; single collections read their source
through `getAny` of the primary locale.

An empty localized field of such a translation that takes the default language's content on the website, by a public
read with fallback or by data files with `fallback: true`, says what the website shows there (`field/EmptyNote.vue`),
unless the field is required or an address, the default language holds nothing either, or the translation is being
created. `emptyTranslation` of `useEditForm` names the value the next save leaves stored, by the rule that save uses;
the line follows from it and from `publicFallback` in the admin schema (`emptyOutcome` in `utils/field-source.ts`):
`true` for a read with fallback that a visitor may use, otherwise the fields the data files fill. `null` shows the
default language's content once that language holds the workflow's live value, and until then nothing. Any other empty
value shows nothing, and a button sends the field back to `null`. Where a field grant hides the status, the schema says
`statusHidden` and the form shows no line. The line reaches the field's control through `fieldDescriptionKey`, which
`UiField` and `UiFieldset` add to `aria-describedby`.

`triggers.ts` holds one ordered list, each entry optionally tagged with the feature that gates it;
`definePreset` filters it by the enabled features, splices the `pages` collection's 7 routes in right
after `resolvePage`'s (reproducing their original position exactly) when `pages` is in `collections`,
appends every other collection's routes at the end, and the consumer appends its own triggers after
that. List order itself is not load-bearing for route resolution: Kestrel matches HTTP triggers by
specificity, not declaration order (`core/src/triggers/http.ts`'s `sortRoutes`/`bySpecificity` — literal
segment beats `:param` beats end-of-route beats `*rest`), so `GET /admin/references/to/pages` always
wins over `GET /admin/references/to/pages/:id` regardless of where either is registered. Two triggers
that resolve to the same method-and-pattern are a boot error (`boot.ts`), not a silent override — the
list order only matters for readability and for where a route logically belongs among its feature group.

`golden.test.ts` compares the pipeline and trigger lists that `definePreset` composes with four full fixtures
under `layers/core/pipelines/__fixtures__/` (`playground.json`, `without-images.json`, `synthetic.json`,
`queued-events.json`). The inputs of the four cases live in `__fixtures__/golden-cases.ts`, which the test and the
generator share. A mismatch is a change indicator: read the diff in the review and keep it only when every
line of it is intended, including the ones in the other delivery mode. `pnpm golden:update` rewrites the four
files from `definePreset`; `pnpm exec tsx scripts/golden-fixtures.ts --check` (`--dir` points it at another
directory) exits with 1 when a file differs. The pipelines are listed sorted by name and the output is
deterministic, so a run without a preset change leaves no diff.

### Atomic groups

A generic collection's `create`/`update`/`delete`/`delete<Name>Translation` pipeline wraps its
`content.*` write in `{ atomic: [...] }`: the runner commits every step of the group or none of it. The
group starts as just the content write; `references`, `links` and `revisions` insert their own steps
into it by anchor the same way they patch any other step. `delivery` no longer touches a page write
pipeline at all — `delivery.publish`/`delivery.unpublish` run in the separate `publishPage`/
`unpublishPage` event pipelines the `delivery` feature registers, triggered by the events a write
pipeline emits (§ Events and the relay, below). A pipeline's step list therefore nests one level in
places: `PresetEntry` is a step name or `{ atomic: readonly PresetEntry[] }`, and
`@michaelthielemann/kestrel/definePipeline`'s `pipelineSteps()` flattens it back to a plain list wherever
only the order matters (golden fixtures, `status-filter.ts`, the admin's insights graph).

`compose.ts`'s anchors work the same inside a group as outside it — an anchor that names a step inside
the group inserts inside it — plus one reserved anchor, `ATOMIC_END`, meaning the group's own boundary:
`{ at: "before", anchor: ATOMIC_END }` appends to the group, `{ at: "after", anchor: ATOMIC_END }` inserts
right after it. A pipeline with no group, or with more than one, makes `ATOMIC_END` a compose-time error.

With the `eventsQueue` feature, `definePreset` folds each pipeline once, after every feature patch and
`derive()`: if a pipeline's last entry is its `events.emit:` step and it has exactly one atomic group,
the emit — and only the emit — moves to the end of that group. Nothing between the group and the emit
moves with it, `revisions.reportRestore` included; that ordering no longer carries the caveat it once did
— `delivery.publish` has left the pipeline, and every step that adds to the response now merges via
`extendsOutput` regardless of order.

`updateUser`, `deactivateUser` and `deleteUser` run their one authn step in a group in both delivery
modes. authn-multi's last-admin guard reads the other admins before it writes, so two admins who
demote, deactivate or delete each other at the same time only serialise inside a group: the second
request then sees the first one's result and answers `409 LAST_ADMIN`. With the queue the fold also
moves the emit into the group, so the user change and its event row (for `deleteUser` the
`user.deleted` row the two shipped subscribers `anonymizeAuditUser` and `reassignRevisionAuthor` read)
commit or roll back together.
The remaining single-write pipelines (`createUser`, `setPassword`, `activateUser`, `uploadMedia`, …) keep
no group in both delivery modes: none of them has a guard that reads before it writes or a shipped event
subscriber whose loss would need undoing, and a consumer who adds one overrides that pipeline with its
own group.

### Events and the relay

Every preset pipeline that ends in an `events.emit:` step — after the fold above, with the queue, or bare
without it — additionally ends in `events.relay` (`appendRelay` in `compose.ts`, wired unconditionally in
`index.ts`'s fold pass, after every feature's patches and `derive()`). The relay is not gated by
`eventsQueue`: both delivery modules register the step, so the composed pipeline list and the response
shape are the same regardless of mode — only whether the emit sits inside an atomic group differs.
`events.relay`'s own `describe()` never declares `atomicSafe`, so kestrel's boot rejects any attempt to
put it inside a group; it always runs after the group's commit. `atomic-safe.ts` does not enforce this —
it is a local list of every step this layer's shipped modules do declare `atomicSafe` for, which
`boot.test.ts` asserts against the booted manifest so the list cannot drift from what those modules
actually declare; `events.relay` is correctly absent from it.

`appendRelay` inserts the step immediately after the entry carrying the emit — the emit itself when bare,
or the atomic group it ends when folded — not necessarily at the very end of the pipeline: `restorePageRevision` ends
`…, revisions.reportRestore` after its group, because `revisions.reportRestore` reads the group's result
outside the group and `restorePipeline`'s composition (`features/revisions.ts`) is otherwise unchanged;
the relay sits between the group and that trailing step, which is correct because both only add
independent members to the result.

`delivery` (`features/delivery.ts`) contributes `publishPage` (`delivery.publish:pages`,
`delivery.requestIndexes`) and `unpublishPage` (`delivery.unpublish:pages`, `delivery.requestIndexes`) as plain
event pipelines with no relay of their own — they run as the payload of another pipeline's relay — and
up to five event triggers tagged with the `delivery` feature: `page.created` and `page.updated` →
`publishPage`, `page.restored` → `publishPage` only when a composed pipeline emits `page.restored`,
`page.translationRemoved` → `publishPage` only when `context.pagesTranslatable`, and `page.deleted` →
`unpublishPage`. A mounted collection gets the same set on `publish<Name>` and `unpublish<Name>`. The
`<event>.restored` and `<event>.restoredFromTrash` triggers of a publish pipeline (`restoredPublishTriggers`) are kept
only when a composed pipeline emits that event, which `restore<Singular>Revision` of the `revisions` feature and
`restore<Singular>FromTrash` of the `trash` feature do, each with its own event;
`checkPreset` drops it after `exclude` and `overrides` are applied, the same way it drops a dependents trigger.
Without `revisions`, or with `restorePageRevision` excluded, `page.restored → publishPage` is not composed. A
consumer whose own pipeline emits `page.restored` declares the trigger itself. The `created`, `updated`,
`deleted` and `translationRemoved` triggers are composed regardless of what is emitted, so a consumer who excludes a write
pipeline and defines it from scratch still gets the boot warning when the replacement does not emit the event.
Its dependents pipelines and their triggers are described under "Dependent re-rendering" below.

An `overrides` entry for a pipeline that had a group is rejected at compose time if it drops the group
around the `content.*` write — a flat replacement loses atomicity silently otherwise. The override may
reorder or extend the group, or add unrelated steps around it; it may not remove it. A consumer who
genuinely wants no transaction must `exclude` the pipeline and define it from scratch.

Two pipelines are exempt on purpose: `replicationRestore` replaces the database file, which cannot be
inside a transaction of that same database, and `deleteMediaFolder` has a check-then-act window between
its reference guard and the blob removal that no database scope closes — closing it needs a different
mechanism than grouping and is tracked separately.

### Public reads and field grants

Which fields of an answer a caller receives is `authz-roles`' decision: its step
`authz.fields:<resource>?shape=<item|list|array|file>`, last in a pipeline, cuts the answer to the fields
`anonymousFields[<resource>]` grants a caller without a session (a signed-in caller keeps everything unless
every one of its roles has a grant in `fields`). kestrel refuses to boot when a pipeline an anonymous caller
reaches over HTTP does not end with the step, when its resource has no anonymous grant, or when a grant
names a field no pipeline of that resource declares.

After the relay pass, `definePreset` appends the step (`field-grants.ts`, `fieldCutSteps(collections)`) to
every read an anonymous caller can reach, whether or not the consumer's `anonymous` permissions grant it
today, so that granting `<name>.read` later needs nothing else. `getAny<Name>`, the read the editor loads a single
collection from, carries it too (`singleEditorRead()` in `collections.ts`), for a role with a field grant of its own
(§ Field grants of a role has the pipelines only an editor reaches):

| Pipelines | Step |
|---|---|
| `resolvePage`, `readPage` | `authz.fields:pages?shape=item` |
| `listPages` | `authz.fields:pages?shape=list` |
| `getSettings`, `getAnySettings` | `authz.fields:settings?shape=item` |
| `getMedia` / `listMedia` | `authz.fields:media?shape=item` / `?shape=list` |
| `setMediaFraming` (signed in, `media.write`; it answers the item like `getMedia`) | `authz.fields:media?shape=item` |
| `downloadMedia`, `serveMediaFile`, `serveImageVariant` | `authz.fields:mediaFile?shape=file` |
| `renderRedirects` | `authz.fields:redirectRules?shape=array` |
| `getRedirects` | `authz.fields:redirects?shape=item` |
| `serveSitemapXml`, `serveRobotsTxt`, `serveLlmsTxt`, `serveLlmsFullTxt`, `serveSearchIndex`, `serveData` | `authz.fields:indexFile?shape=file` |
| each collection's `list<Name>`, `read<Name>`, `get<Name>`, `getAny<Name>` | `authz.fields:<name>?shape=list` / `item` / `item` / `item` |

The step therefore follows `images.attach` and `redirects.lookup`. An override replaces the step list whole
and keeps the step only when it names it; one that drops it from a public read fails boot, naming the
pipeline.

`presetModuleConfig()` derives the anonymous grants from the content model, the features and
`roles.anonymous` (`anonymousFieldGrants(model, features, anonymous)`), for each resource whose read
permission `anonymous` holds (`<type>.read`, `media.read` for `media` and `mediaFile`, matched as
`authz-roles` matches) and for the ungated redirect rules: every model field of each content type with its `id`, plus
`_locales` and `_translations` when the model has locales; on `pages` also `_locale` (with locales),
`_links` and, with `redirects`, `redirect` (the hit `resolvePage` can answer early); on `settings` also
`_links`; the public media fields (`id`, `path`, `filename`, `contentType`, `size`, `width`, `height`,
`alt`, `title`, `description`, `provenance.origin` and `textOrigin.<text>.kind` of the three texts) and, with `images`, `focus`, `variants[].size`, `.width`, `.height`,
`.format`, `.path` and `.crop`, and `framing.width` and `.height`; the file headers `cache-control`, `x-content-provenance` and, with `images`,
`x-kestrel-variant`; with `redirects`, the redirect rules' `from`, `pattern`, `target` and `status`; with `delivery`, the
index files' headers `etag` and `cache-control`, which no permission gates. It names only
members a read declares, so every path passes kestrel's check. What it leaves out is cut for anonymous
callers: a document's `createdAt` and `updatedAt`, a media item's `folder`, timestamps, the tool and the
model behind it or its texts, `available`, `variantCounts` and the rest of `framing`, a variant's `bytes` and `state`, any other file header, and — on every collection,
unconditionally — a field named `blockAliases` (see "Page builder"). `roles.anonymousFields`
replaces the grant of a resource it names (an empty list removes it), and `roles.fields` is passed through.

`presetModuleConfig` also takes the `exclude` and `overrides` the consumer gives `definePreset`, as its
`pipelines` option, and derives no grant for a resource whose every preset read they exclude or override
without its cut (`presetCutResources` in `field-grants.ts`; a read whose feature is off counts as absent).
The derivation is a pure function of its options: `definePreset` never touches the module list, so cloning
it or composing several presets from it is safe. kestrel refuses a grant whose resource no pipeline cuts;
when a consumer passes different changes to the two functions, that refusal is the result, and the Nitro
plugin adds to it (`server/utils/field-grant-hint.ts`) that both functions need the same `exclude` and
`overrides`. A trigger on a pipeline the project never loaded (`unknown-trigger-pipeline`, owner `kestrel`)
gets a second hint (`server/utils/pipeline-entry-hint.ts`) that pipelines of your own are read only from
`pipelines/index.ts`; `layerHostProblems` reports it as the warning `pipeline-entry-hint`, and the
`kestrel-consumer-entries` module warns at Nuxt setup about a `modules.ts` or a `pipelines/<name>.ts` in a
project without `pipelines/index.ts` (`modules/consumer-entries/orphans.ts`). The template and the playground keep them in one `PresetPipelineChanges` object passed to
both. A consumer pipeline that cuts a resource whose preset reads are all excluded needs that resource in
`roles.anonymousFields`; boot refuses a server that lacks the grant, and a
hand-written `authz-roles` entry (consumer guide §3) whose grants leave out a resource a preset read anonymous callers reach still
cuts.

The same entry gets `publicWrites`, `permissionlessPipelines` and `unlimitedPublicWrites` from
`presetAuthzPipelines(features, pipelines)` (`pipelines/authz-pipelines.ts`): `login` and, with `mfa`,
`setupSecondFactor` are the write pipelines a caller without an identity reaches; `me`, `logout`, `changePassword`,
`confirmPassword` and the three own-session pipelines (`listOwnSessions`, `endOwnSession`, `endOtherSessions`) need a signed-in caller and no permission; with `unlimitedLogin` the public writes, which then run no
`ratelimit.check`, are also unlimited ones. A pipeline in `exclude` is left out. `permissionlessPipelines` replaces `authz-roles`' default
`["me", "logout"]`, so the list starts from `ROLELESS_PIPELINES`. Without the two keys `authz-roles` reports these
pipelines as `public-write` and `missing-permission` boot warnings; `boot.test.ts` boots every feature and expects
none from `authz/roles`.

### Field grants of a role

A grant in `roles.fields` holds for what a role reads and for what it writes. `withFieldGrantsKept()`
(`kept-fields.ts`) goes over every pipeline behind the field step above and adds up to two steps to each one that asks
for a permission:

- `authz.keepFields:<resource>` stands right behind `authz.require:…`, in front of every step that changes an entry or
  shows it in a form of its own: a version, a working copy, the trash, the page tree, the state and the history of a
  workflow. It names the fields the caller may change, and these steps leave the others as they are stored and out of
  what they answer.
- `authz.fields:<resource>?shape=<item|list|array>` ends a pipeline that answers entries, media items or accounts.

`<resource>` is the name of the collection, `media` or `users`. The file lists the steps by name: `HANDLES_ENTRY` and
`HANDLES_ITEM` need the first step, `ANSWERS` says which shape the second one takes. A pipeline only an event or a
schedule starts asks for no permission and stays as it is. `server/field-grants.test.ts` boots the features with a role
that sees every collection in part and fails when kestrel reports `restricted-read` or `restricted-write` for a pipeline
of the preset, so a pipeline with a step that is missing in the lists does not go unnoticed.

The pipelines that restore a version, bring back an entry from the trash and apply a working copy are built from the
`create` or `update` pipeline of the collection. `entriesWithout()` (`compose.ts`) takes the steps they replace out by
name and throws when one is missing, so a step the preset adds in front of the write cannot shift what they take over.
A working copy is applied with `revisions.reportCopy` behind the write, which tells such a role that the copy went into
the entry whole.

The admin learns from its schema what the caller does not see. Where a role has a field grant, `GET /api/admin/schema`
runs `me` for the caller's roles, `fieldAccessOf()` (`server/utils/field-access.ts`) joins the grants the way
`authz-roles` does, and `partialSchema()` (`server/utils/partial-schema.ts`) leaves out of each collection what the
caller does not see whole: the field, its place in `fieldLayout`, the conditions and options that name it, and each
control the server would always refuse. Without a required field that is `create`, without the status field it is the
workflow with its transitions and the two bulk jobs that publish and unpublish. Such a collection has `partial: true`,
which the version history and the working copy read to say what a restore leaves as it is. A collection whose
`updatedAt` the caller does not see has `versionHidden: true`, with or without `partial`: the form, the lists, the tree,
the version history and the workflow steps take from it alone that no change can be sent, lock what would send one with the
reason, and tell it apart from a version that could not be read. When `me` fails, the route answers with that failure instead of the uncut schema, and the admin keeps the schema
it has or shows the failure with a way to try again. `mediaFields` and `userFields` name what the caller sees of a media
item and an account; `useSeenFields()` answers from them, and a request leaves out the rest, since the server refuses a
hidden field even with an empty value. The admin's forms are built from this schema, so a hidden field is neither shown
nor sent.

## Content migrations
A consumer that changes a block's props or a collection's field shape needs existing documents rewritten,
not just new ones written correctly — the `Migration` type and the helpers (`defineMigration`, `mapBlocks`,
`renameBlock`, `renameProp`, `omit`) come from `@michaelthielemann/kestrel-contracts/migrations` and
`@michaelthielemann/kestrel-migrations-default/helpers` (server-side packages, never imported by client code),
and `modules/migrations`
(the `#kestrel/migrations` discovery module, same `addTemplate`/`builder:watch` mechanism as
**Block discovery**, collecting `<rootDir>/migrations/*.ts` sorted by filename, directory configurable via
`kestrel.migrationsDir`) are `layers/core`'s half of this; applying the migrations to the database — the
ledger, the boot-time `apply`/`check`/`off` modes, `mapBlocks`/`renameBlock`/`renameProp`/`omit` helpers —
is `@michaelthielemann/kestrel-migrations-default` (contract `migrations@1`), a standard module like any
other feature's. The `migrations` feature (`features/migrations.ts`) only adds `listMigrations` and
`applyMigrations` (`GET /admin/migrations`, `POST /admin/migrations/apply`, both
`authz.require:migrations.manage`) — it does not itself know how migrations run. See
`docs/consuming-kestrel-web.md#10-optional-schema-evolution--migrations`.

The same module writes the server-safe twin `#kestrel/migration-files` (`.nuxt/kestrel/migration-files.mjs`), whose
only export is `migrationFiles: string[]`, the file names without their directory, as inlined JSON with no
imports. It is registered as a Nuxt, Vite and Nitro alias, typed by `layers/core/types/migration-files.d.ts`
(referenced through `prepare:types` and added to the Nitro tsconfig `include`) and refreshed by `builder:watch`
together with `#kestrel/migrations`. `server/plugins/kestrel.ts` reads it before the boot and refuses to boot when the
`kestrel-migrations-default` entry in `config.modules` lists no migration while the twin names files; with no such
entry it says nothing. Only `kestrel.config.ts` imports `#kestrel/migrations`, so the server bundle never loads the
migration files unless the config does.

## Content model
`shared/model.ts` exports `contentModel` (locales, types) for the backend module config and the typed
field list for the UI. `serializeCollections` (`layers/core/collections-ui/serialize.ts`) turns it into
the `SerializedCollection` shape (labels, icons, editor body, layout rows) that the generic editor, list
and field renderer read; the admin gets the result over
`GET /api/admin/schema`, not from a build-time import. Mapping: `enum → choice`, `ref(media) → media`, `ref(x) → relation`,
`date → datetime` (ms epoch on the wire), everything else 1:1. Enum choice labels and relation
`labelField` are consumer-owned (see **Collection UI**) — kestrel-web carries no consumer collection,
field or enum name.

## Collection UI
`layers/core/collections-ui/` is the `#kestrel/collections-ui` public API: `CollectionUi` (labels, icon,
editor, `fieldLayout`, `fieldLabels`, `editorOwned`, `fieldOverrides`, `placement`, `nav`),
`defineCollectionsUi(map, collections?)` (a shape guard, including `placement` and `workflow`) and `presetCollectionsUi({ features })`,
which returns the `settings` entry always — including a `navigation` repeater fieldOverride
(`label`/`link`/`target`, plus one nested `children` repeater) — and the `redirects` entry (with its
`rules` repeater fields) only when the `redirects` feature is on; both with `placement: "system"` set.
`placement` (`"rail" | "system" | "account"`, default `"rail"`) decides where `serializeCollection`
(`layers/core/collections-ui/serialize.ts`) puts a collection in the admin — `AdminNav.vue`
filters the rail on `placement === 'rail'`, `pages/admin/system.vue` builds its tab list from every
`placement === 'system'` `single` collection (settings first, then the rest in model order, then the
fixed feature tabs — including the Events tab from the `eventsQueue` feature), `pages/admin/index.vue`'s dashboard cards link `"rail"` to the list and `"system"`
to the tab (skipping `"account"` cards), and `AdminAccount.vue`'s menu in the top bar lists every
`placement === 'account'` collection. `nav: false` still opts a `"rail"`-placed collection out of the
rail link and dashboard card. An invalid `placement` value throws, in both `defineCollectionsUi` and
`serializeCollection` (a consumer can build a `CollectionUi` map without going through
`defineCollectionsUi`, e.g. in tests). The `Repeater` field component nests to any depth, and row-level
validation errors follow the same nesting. A consumer's `shared/collections-ui.ts` spreads the preset and adds its own collections, e.g. `pages`.
The merge and validation live in `layers/core/collections-ui/serialize.ts`
(`serializeCollections(contentTypes, ui, routing)`), exported through `#kestrel/collections-ui`, and
`server/utils/admin-schema.ts` (`GET /api/admin/schema`'s route) is its only real caller; a consumer
never calls it directly. `SerializedCollection` carries `editorOwned` and `workflow` alongside the
fields, so a client needs no second look at the UI map. It also carries `routed`, `published` and
`hasSlug`, decided in one place (`admin-schema.ts`, from `collectionVerbs`/`isRoutedCollection` in
`#kestrel/pipelines`) instead of from the collection's field shape: `routed` is
`isRoutedCollection(name, model)`, the single place that decision lives, with the `mount` flag read from the
preset's model since the stored model does not carry it; `published` is true when the
collection's `publishStatus` pipeline both exists and has a booted HTTP trigger, independent of the
calling user's access; `hasSlug` is a plain `"slug" in fields` check for the list's slug column.
`serializeCollection`/`serializeCollections` take the `routing` map as a required parameter, so a caller
must decide it rather than silently getting `routed: false, published: false` for every collection.
`validateReservedFields` requires `title` and `status` on a collection that is `routed` or `published`,
not merely on one that carries a `slug` field. Enum choice labels come from
`fieldOverrides.<field>.options.choices` (matched by value): every model value needs a matching choice,
and every choice's `value` must be one of the model's `options` — either mismatch throws. A relation's
`labelField` comes from `fieldOverrides.<field>.relation.labelField` (a partial override — `collection`
and `many` still come from the model), else the target type's first `text` field, else `'title'` — and
that resolved name must exist on the target type or serialization throws. Field-level overrides are
deep-merged one level into the generated field (`options` and `relation` merge rather than replace) so a
partial override like `{ options: { from: 'title' } }` or `{ relation: { labelField: 'nick' } }` keeps
generated keys. A UI entry for an unknown collection, or `fieldLayout` (checked recursively into
`LayoutGroup` rows) / `fieldLabels` / `fieldOverrides` / `editorOwned` naming a field the content model
lacks, throws at collection-serialization time, naming the collection and field; `options.from` is
checked for every field of type `slug`, not only one literally named `slug`. Completeness is a boot error:
`collectionLayoutProblems(contentTypes, collectionsUi)` (`collections-ui/serialize.ts`) lists each declared field a
`fieldLayout` does not name — `editorOwned` (with the derived `blockAliases`), `seoFields`, `layout`, the resolved
workflow field and `settings.mounts` excepted — each field named twice, and the same gaps in repeater
`options.fieldLayout`s, which it reads from the fields with their `fieldOverrides` so override repeaters count. The
Nitro plugin throws with them before `boot()`, and the upgrade plugin's `hostChecks` reports them as
`collection-layout` errors; `serializeCollection` (`GET /api/admin/schema`) does not check them. The helpers live in
`layers/core/field-layout.ts`. A layout the editor renders without a field would
otherwise leave that field unreachable while a required one still blocks saving.

`workflow` (`{ field, live, draft, done? }`) names the field and the values that drive the admin's status
light, publish button and the public-site filter. `resolveWorkflow(name, model, ui)`
(`collections-ui/workflow.ts`, re-exported from `#kestrel/collections-ui`) returns the declared
`CollectionUi.workflow` when there is one, else derives the conventional
`{ field: "status", live: "published", draft: "draft", done: "finished" }` from a `status` field: a
`status` enum listing `draft` and `published` gets it (with `done` only when `finished` is among the
options), a `status` field whose definition carries no options at all (the placeholder shape of
`DEFAULT_COLLECTIONS`) gets it unconditionally, and anything else gets no workflow. `defineCollectionsUi`
checks a declared workflow against the model when it is given one: the field must exist and be
`type: "enum"`, and `live`/`draft`/`done` must be among its `options` — the error names collection and
field. Declaring a `workflow` without passing the content types throws: `defineCollectionsUi(map)` cannot
check it, so it demands `defineCollectionsUi(map, contentTypes)`. A declared workflow also relaxes the
reserved `status` check in `collections-ui/serialize.ts`: a collection that names its own values
(`workflow: { field: "status", live: "live", draft: "entwurf" }`) is validated against the workflow
instead of against `STATUS_VALUES`; `status` still has to be `type: "enum"`.

### The status-filter boot guard
The workflow decides what the public `list`/`read` pipelines filter on, so it has to reach
`definePreset` as well — a consumer that declares a `workflow` in `shared/collections-ui.ts` but forgets
`definePreset({ collectionsUi })` would serve drafts anonymously. `server/utils/status-filter.ts` is the
pure check (`contentCollections`, `statusFilterProblems`, `statusFilterFailure`, `unknownUnfilteredPipelines`): for every generic
`multi` collection it resolves the workflow from the content module's own model plus
`~~/shared/collections-ui` — the same inputs the schema route uses — and compares the resulting
`content.list:<name>`/`content.get:<name>` step of `list<Plural>`/`read<Singular>` against what
`#kestrel/consumer-pipelines` actually carries. A pipeline that is absent (excluded) or no longer runs
that step (overridden) is skipped. Every `site.resolve:<name>` and `site.resolveLinks:<name>` step of such
a collection, in any pipeline, must carry `<workflow.field>=<workflow.live>` among its arguments, unless
it runs after `authn.requireUser` (a signed-in preview). site-default checks the same steps against the
`liveWhen` that `presetModuleConfig()` derives from the same workflow and refuses to boot first when one
lacks it; content-default does the same for `content.get` and `content.list` with the `liveWhen` the preset derives for it, and the check below leaves such collections to it. `server/plugins/kestrel.ts` runs the check right after `kestrel.start()` and
before the state flips to `ready`, so a mismatch fails the boot through `recordBootFailure` with the
collection, the expected filter and the fix in the message.

Given the names of the pipelines an HTTP trigger reaches (`kestrel.describe().triggers.http`, in `kestrel check`
`manifest.triggers.http`), the check also reads every other `content.list:<name>` and `content.get:<name>` step of
a collection with a workflow in those pipelines, with the same argument rule and the same `authn.requireUser`
exception, because `content.list` filters only through its step argument. A step the preset check compares (the
first step of the preset's name for that pipeline) is left to it, so a preset pipeline whose step now reads another
collection is checked here and an unchanged one is never reported twice. These problems carry `own: true`;
`statusFilterFailure` formats both kinds in one boot error, the preset's first, each with its own fix, and
`layerHostProblems` reports it under `status-filter` with `severity: "error"`. The optional `unfilteredPipelines` of a
collection in `shared/collections-ui.ts` (`CollectionUi`, `WorkflowUi`; not serialized for the admin) names pipelines
that read the collection unfiltered on purpose and exempts them from the `own` check only. A name in it that no HTTP
trigger reaches exempts nothing; `unknownUnfilteredPipelines` words the warning the plugin logs and `kestrel check`
reports under `status-filter` with `severity: "warning"`. `projectStatusFilter` returns the failure and that warning.

## Admin client layer
- `app/composables/useSchema.ts` — the one place the admin learns what it is editing, and what it is
  allowed to do. It holds `GET /api/admin/schema`'s answer in `useState('kestrel-schema')` as
  `{ schema, error, generation }`: `load()` returns `"ok"` straight away when a schema is already in the
  state, and concurrent calls share one in-flight request. `clear()` bumps `generation` and empties the
  state; an in-flight `load()` started before a `clear()` checks `generation` before writing, so it
  cannot resurrect a previous caller's schema. `refresh()` refetches without clearing: the schema in use stays
  in effect until the new answer replaces it in one assignment, a failed refetch keeps serving it, and only a
  `401` empties it. Calls within a second of the last answer return `"ok"` without a request, and concurrent
  calls share one. The
  `admin-auth` middleware calls `load()` after a successful session check, and `login.vue` after a
  successful login (`useAuth().login` clears first, since the schema is caller-specific). A 401 answers
  `"unauthenticated"` and nothing else happens there — `useAdminApi()`'s own reauth interceptor
  (`utils/reauth.ts`, built into the `$fetch.create()` instance that every `useAdminApi()` call shares
  its construction with) already handles every 401, so the middleware would only add a second reset and
  a competing navigation. The interceptor navigates to login and resets the session afterwards, but only
  when the navigation went through: a navigation that answers `false` or a `NavigationFailure` (a route
  guard aborted it) leaves the session as it is. While an editor holds unsaved changes
  (`hasUnsavedChanges()` of `useUnsavedGuard`), a 401 neither navigates nor resets, so the editor stays
  mounted with its input and undo history. A save or status change that met the 401 shows a
  `role="alert"` notice in the editor that asks to sign in again in another tab, with a link to the
  sign-in page (`target="_blank"`), and toasts the same text. Another save while still signed out keeps
  that notice in place and replaces its toast; a save that fails for another reason replaces the notice
  with its form error. A 401 from any other request of the editor shows only that request's own error.
  `failureText()` words every kestrel refusal with `UNAUTHENTICATED` without the server message, the HTTP
  status or the error id: as the request to sign in again in another tab while `hasUnsavedChanges()` keeps
  the view open, and as "Session expired" alone once the interceptor has left for the sign-in page, whose
  layout shows the toasts that were still open. The delete dialog shows the same notice in place of the
  reference warning when the reference check or the delete met an expired session, keeps its delete
  buttons disabled, and asks for a new check (`recheck`) when the window gets focus again. The notice with
  its sign-in link is `SessionExpiredNotice.vue`, shared by the editor, the delete dialog and the upload
  panel. With an idle limit (`capabilities.has('sessionTimes')`), `IdleSessionDialog.vue` in the admin
  layout follows the session through `useIdleSession()`: it reads `GET /me/session` at mount and on a
  person's input at most once a minute, checks it again in the background shortly before the warning and
  at the limit, and rechecks when the window gets focus or becomes visible, so another tab that kept the
  session alive moves the warning on and a sign-in in another tab ends the expired state. A check that
  meets a 401 marks the session expired and opens the dialog's expired view only while
  `hasUnsavedChanges()` holds; otherwise the reauth interceptor's navigation stands, and when the 401 comes after
  the idle limit read last has run out (`useIdleLimit()`), whichever request meets it, the redirect adds
  `idle=<minutes>` to the sign-in URL, which the login page turns into its note. Signing out over unsaved changes is a second step inside the
  dialog (`allowDiscard()` lets the logout navigation pass the leave guard), and an extension that got no answer
  shows its error with the error id above the buttons while the countdown runs on. Closing that view
  leaves `IdleSessionEnded.vue` at the top of the main area, the same notice with its sign-in link, until a
  check finds a live session again. Timer-driven requests
  carry `x-kestrel-background` (`ApiRequestOptions.background`), which the backend does not count as
  activity; it is a same-origin header, since the admin and its API share one origin. Every request of a signed-in page,
  uploads, exports, the password change and sign-out included, names its account in `x-kestrel-account`, except the
  admin's reads of `/me`. A backend that finds another account in the session answers 409 with `details.reason`
  `otherAccount` without running the request or counting it as activity; the admin then reads `/me`, shows the
  account dialog and no other message, and holds background requests back until the first account returns. Images,
  the preview frame and links opened in a tab are loaded by the browser and carry no such header. After another tab
  announced a different account, or after a 401, the admin also reads `/me` before it writes, which covers a
  backend or an authn module without that refusal. A confirmed leave of the editor
  removes its dirty check from `hasUnsavedChanges()` right away, so a 401 on the next page redirects
  even while the old editor is still mounted. When the next save or status change goes through after that
  notice, the editor calls `useAuth().checkSession()` and then `useSchema().load()`: if the other tab
  signed in a different account, `checkSession()` clears the schema and `load()` fetches the new
  account's schema and capabilities, which remounts the editor after the save. The server checks every
  request against the new session either way. Any other failure answers
  `"failed"` and keeps its message in the state: the admin layout then renders `BootFailure.vue` with it
  instead of the page, the same treatment a failed backend boot gets. The schema is never cached across
  callers: `useAuth().reset()` (logout, the 401 interceptor after a redirect to login) clears it, `checkSession()` clears it when
  the session answers a different identity than before, `useAuth().refreshAccess()` (own user edited)
  clears and reloads it, and the reauth interceptor's `schemaStaleAfter()` triggers a background
  `refresh()` on a 403 from any kestrel route other than the schema route itself.
- `app/utils/collections.ts` — the pure readers over that answer: `collections(schema)`,
  `findCollection(schema, name)`, `editorOwnedFields(schema, name)` (appends `LAYOUT_FIELD` when the
  collection has one) and `contentLocales(schema)`. They take the schema as a parameter and answer empty
  while none is loaded, so they stay unit-testable and actions can be handed schema data through their
  input instead of calling a composable. `useCollections()`, `useFeatures()` and `useContentLocales()`
  are the thin composable clients on top. They all answer computed refs — `useContentLocales()` returns
  `{ locales, primary, prefixPrimary }` as `ComputedRef`s, not a snapshot — because the schema arrives
  after a component's setup has run and a value read at setup time would stay empty forever.
- Workflow: a collection's `workflow` (`{ field, live, draft, done? }`, see **Collection UI**) is the only
  source of publish state in the client. `EditorStatus.vue` colours the light by comparing the saved
  status against `workflow.draft`/`workflow.done`/`workflow.live`, `pages/admin/[collection]/[id].vue`
  writes `workflow.live`/`workflow.draft` from publish/unpublish, `actions/list.ts`'s `bulkSetStatus`
  takes `{ workflow, live }` and writes `{ [workflow.field]: live ? workflow.live : workflow.draft }`, and
  `CollectionListTable.vue` reads the status cell from `workflow.field`. Its first column is the name the header
  of the editor shows (`utils/record-title.ts`), whichever field holds it; `RecordName.vue` draws it there, in the
  tree and in the trash. `utils/workflow-status.ts` turns a
  status value into the choice label of the status field in the admin language (the list column and the
  picker hints share it), and `useRecordOptions` marks every option whose record is not live with that name, a
  missing status counting as `workflow.draft`. `useRecordOptions` lists a collection newest first
  (`sort: '-updatedAt'`, like the list view) and pages through it without sending a `limit`, so the server's
  default page size, which never exceeds its `maxLimit`, applies; it stops at 2000 records per locale. A chosen
  record that the first page of the list does not contain is also read through `readAny` and shows its title (in a
  locale other than the primary one without a title of its own, the primary title with a locale suffix); until then it shows
  "Loading…", "Entry not found" if the record does not exist and "Not loaded" if the read failed otherwise, never the id.
  These stand-in labels carry `FieldOption.placeholder` and the combobox draws them in the muted text colour. A failed list sets `error`, which
  `field/Relation.vue` and `field/LinkInternalPicker.vue` pass to the combobox as `loadFailed`. The search filters the loaded records only. A collection without a workflow
  gets no status light, no publish button and no bulk status actions rather than writing a value its model
  does not know.
- Rail: `layouts/admin.vue` draws the rail. A page that sets `route.meta.foldRail` (typed in `types/page-meta.d.ts`; the record editor does) gets the rail folded in below 1280 px without storing the choice: the toggle widens it for the visit only and a route change folds it again. Above 1280 px the rail shows as the user set it. From 1100 px up the record editor's header is one row: `useHeaderFold` measures the room beside the title and folds, one step at a time and only as far as needed, duplicate, delete, history, the "Open page" link, cancel, a secondary step or unpublish, and undo and redo into one "More" menu, then tightens the back link and the menu button, drops the delivery word (its mark keeps a shape and a tooltip), then leaves apply as an icon and, only if that is not enough, Save. The badge of the state ("Published", "Draft") never folds. Through the first five of these the room left for the title is the width it has when the header opens, up to 16rem; from the secondary step on it is the title's minimum. That width is kept while the title is typed and after it is saved, and is measured again when the bar changes its width; another record or language opens a new header. The note that names the source of a translation gives way before the title does. Below 1100 px the first five are always in the menu and nothing else folds: the row wraps. Cancel stays inline where it would be the menu's only entry. Nothing is measured while a menu of the header is open. On a live entry with working copies the apply button shows disabled before the first save creates a copy, and the header keeps the room of the menu. Saving moves no control: `UiSaveButton` reserves its words, and the room of the "Changes not live" badge counts in the fold calculation while the badge is not shown, less what a shown delivery badge takes, without taking it from the title, so only the title gives way when it appears. From 1100 px up, what deviates (changes not live, the delivery, an older version) stands before the badge of the state and below 1100 px after it, so that badge does not move when one of them appears. Its System link is `AdminSystemLink.vue`, which shows a `counter`
  `Badge` with the number of areas of the system page that have something to do, from `useSystemAttention()`: static
  delivery (failed re-renders), replication (notes that count in the table of `utils/replication-note-body.ts`),
  content migrations (pending ones), events (dead ones of the persistent queue, `scope: "store"`) and images (failed
  variants), named in the order of their tabs. An area counts only with its capability and a tab to open. The number
  is in the warning tone, and in the danger tone while a counted answer reports an error. With `poll` (off by default,
  on for the rail) each area is asked on mount, events every 30 seconds and the others at most every five minutes,
  while the document is visible, as background requests with a timeout; no area waits for another. A failed request
  keeps the last value, is asked again at the next turn and raises no toast; a missing endpoint forgets the area. The
  answers are shared state, dropped on a change of account: the system pages report their own loads
  (`begin(area)`), and the overview reads them through `read(area)`. The system page marks the tabs of the areas. The
  badge is hidden from assistive technology; the link's accessible name is "System", then the areas
  (`nav.systemAttention`), and nothing announces on its own. The tooltip names them in the wide and the collapsed
  rail. With the rail collapsed the badge sits on the icon.
- `layers/core/app/composables/useApi.ts` — the HTTP client for JSON requests, shared by the admin and the public layer; errors become
  `ApiError { status, code, retryable, message, runId, step?, details? }`. `retryable` is `true` for a `503`
  (with a `Retry-After` header) or `429`; the UI offers a retry and names the `Retry-After` seconds when
  present (`editor.retryable`).
- `app/composables/useUploadTransport.ts` — the one exception to `useApi.ts`: the multipart `POST /media`
  upload, which needs `upload.onprogress` (`$fetch` has none). An `XMLHttpRequest`-based transport that
  authenticates like `useApi.ts`: the session cookie travels with the same-origin request, and the admin holds
  no token of its own. It takes `(route, body, { onProgress, signal, timeoutMs })`: a `{ loaded, total, percent }` progress callback, an
  `AbortSignal` that aborts the request, and a timeout. Every request settles exactly once. A kestrel
  error answer becomes the same `ApiError` as in `useApi.ts`. Everything else becomes an
  `UploadTransportError`, a subclass of `ApiError` that keeps the HTTP status: `NETWORK`, `ABORTED` or
  `TIMEOUT` with status 0 when no answer arrived, and, for an answer without kestrel's JSON error body
  such as a proxy or gateway page, `PAYLOAD_TOO_LARGE` (413), `TIMEOUT` (408, 504), `UNAVAILABLE` (502,
  503) or `HTTP`. A 2xx answer counts as a success only when its body is a JSON object and it did not
  arrive through a redirect away from the requested address, so a sign-in page behind an auth proxy or a
  firewall's block page fails with `HTTP` and its status. Used only by the `upload` action's
  `upload.request` step (**UI actions**), which sets the timeout with `uploadTimeoutMs(size)`: two minutes
  for kestrel to store and process the file, plus the time to send it at 32 KiB/s.
- `app/utils/upload-queue.ts` — the framework-free runner behind `useMediaUpload`. It works on a live list
  and picks its `queued` items in order, one at a time unless configured otherwise, so a batch added
  during a run joins it. Every item ends `done`, `failed`, `cancelled` or `skipped`, also when its upload
  or a callback throws. `skipped` is set before the run for a file over the upload limit from
  `GET /limits`, which is never sent. A 401 stops the run: the waiting items fail with the same "session
  expired" message, and the idle callback receives `{ stopped: true }`. `retry(id)` and `retryFailed()`
  queue failed and cancelled items again, except files refused for their size or type. `cancel()` removes
  the waiting items and aborts a request whose body is still being sent. A file already `processing` has
  reached kestrel, which stores it whether or not the client waits, so it runs to its end and settles
  `done` or `failed`. `useMediaUpload` disposes the runner when its component unmounts: every request is
  aborted, no callback runs afterwards, and files whose `GET /limits` call was still loading are not
  queued. A new batch on an idle queue drops the finished items of the last run but keeps the failed files
  that can still be retried.
- Upload UI in `MediaLibrary.vue`, the same in the media library and in the media picker;
  `useMediaLibraryUploads()` connects the queue to the library.
  - Dialog. Choosing or dropping files opens `MediaUploadDialog.vue`. It lists each file with its size and
    marks a file over the limit from `GET /limits` as skipped, "Too large (size, limit)", in a muted row.
    Its description and its confirm button ("Upload 3 files") count only the files that will be sent; the
    description adds how many are skipped.
  - Panel. While the queue holds anything, `MediaUploadPanel.vue` sits below the listing. Its header shows
    the summary ("3 of 4 uploaded, 1 failed, 1 skipped"; skipped files are not part of the total), an
    overall bar and "Retry all" while a failed file can be retried. One button reads "Cancel"
    during the run and "Close" afterwards, so keyboard focus stays on it when the run ends. While files
    upload, the summary sits next to a spinner. Once they are sent and an image's variants are still being
    generated, the header reads "Generating variants (1 of 3 files)" with a spinner and keeps the upload
    count beside it ("3 of 3 uploaded"). A finished run then
    reads "Done: 3 of 3" with a check when every file sent was uploaded and every image has its variants,
    the same with a warning icon when some variants failed, or with a clock when the poller stopped
    waiting for them, and a detail line says for how many files ("Variants failed for 1 of 3 files"). It
    reads "Finished" with a failure icon when files failed, or with a plain cross when files were only
    cancelled. The panel never closes by itself; "Close" drops the finished items and aborts nothing: the
    variants are generated on the server, `useVariantWatch()` keeps polling and the grid tiles keep their
    chips. The state belongs to the panel, so it is the same in the grid and the table and stays across a
    folder change.
  - Rows. Below the header, a list with its own scroll bar holds one `MediaUploadRow.vue` per file.
    `utils/upload-state.ts` maps the file's state to what the row shows, one status at a time: waiting,
    "Uploading…" with the percentage on the bar, processing, the variant phase of an image, done, failed
    with the reason and a retry button, cancelled, or skipped in a muted tone with the reason. With the `images` feature,
    `uploadVariantPhase()` gives an image its variant phase from the polled entry of its file, else from
    the upload's response: "Generating variants…" while the server still answers (inline event delivery
    generates the variants inside that request, so no counts exist yet), then "Generating variants (3 of
    8)" with a determinate bar while sizes are pending (queued event delivery), then "Done" with a check.
    Failed sizes show "2 of 8 variants failed" with a warning icon and where to retry them; a stall shows
    "Variants delayed". A file that is not an image, or an image without sizes, has no variant phase and
    never shows "0 of 0". The counts follow the poller's cadence and can lag by up to ten seconds. A row
    has a bar, named "Progress: <file>", only while its file uploads, is processed or has variants
    pending. `uploadRunView` in the same file builds the header from the run's summary and the variant
    phases.
  - Layout. The library scrolls as a whole when the listing, kept at least `min(10rem, 25svh)` tall, and
    the panel do not fit, so on a short screen or at a high zoom neither is cut off.
  - Announcements. The panel holds the only live region for uploads, a polite, visually hidden and
    non-atomic region in its header with two nodes: the header's text and the batched results. Each node
    is announced only when it changes, so a new result does not repeat the header, and clearing a result
    announces nothing. The header node carries the upload summary and the phase ("3 of 3 uploaded.
    Generating variants…", then "Done: 3 of 3") but none of the per-file or per-file-count variant
    progress, so changes of "3 of 8" are never announced one by one. It adds the variant results of one second as one sentence
    per outcome ("Variants ready: a.png, b.png, c.png and 2 more", built by
    `utils/variant-announcement.ts`), so each file is announced once. The spinners are decorative and stand
    still under `prefers-reduced-motion`; every state pairs an icon with text. An expired session puts one `role="alert"` line into the header that
    asks the user to sign in again in another tab and links to the sign-in page with `target="_blank"`;
    the rows and tiles only say "Session expired" and carry no live region. The toolbar's file count adds
    the uploaded files the library does not list yet and turns its own live region off while the run goes
    on. While no panel is shown, `MediaLibrary.vue` renders the follow-up in a `role="status"` line of its
    own in the panel's place; the two never exist at once.
  - Expired session. A run stopped by a 401 does not refresh the library, and `useVariantWatch().pause()`
    stops the image-variant polls until the next file is tracked after a successful upload. A 401 on
    either request would make the reauth interceptor leave the page and drop the files that wait to be
    retried.
  - Grid tiles. The tiles of the open folder (`MediaUploadTile.vue`) show the same states, with a spinner
    while an image's response is outstanding ("Generating variants…"), and offer retry
    and dismiss on a failed, cancelled or skipped file. A retry from a row or a tile moves keyboard focus
    to that row or tile, since the retry button disappears once the file is queued again. When the library
    then lists the uploaded file and the tile leaves the grid, focus moves to the listed file, or to the
    library when the file is not listed.
  - Toasts. No toast is raised per file. The panel is in view whenever the queue holds anything, so there
    is no summary toast either.
- `app/composables/useAuth.ts` — login/logout/me/change password/`refreshAccess()` (own-role change);
  gating goes through `useCapabilities()` (`has(pipeline)`/`hasVerb(collection, verb)`; `hasPipeline(name)`/`pipelineRoute(name, params?)` for a consumer's own pipelines), not a role
  table.
- `app/utils/admin-client.ts` (`installAdminClient()`, a deprecated no-op that stays exported until kestrel-web 5; the admin layout no longer calls it). The reauth interceptor (403 refetches the schema; 401 redirects to login and clears the session once the redirect went through, and does neither while an editor holds unsaved changes) lives in `useAdminApi()` itself, not here — see below.
- `app/composables/useUnsavedGuard.ts` — refuses a navigation that would drop input, asks in the shared dialog and
  makes the navigation again on a yes; closing the tab gets the browser's warning. Every form that holds more than one
  short value registers a guard, directly or with `useUnsavedInput(isUnsaved, { guard: true })`. An update of the
  current route counts as leaving: the record page is keyed by its whole address and a list by its language. On the
  system page a tab unmounts, and the panel of a single is keyed by tab and language, since a form reads its language
  only when it is built: another language in the address builds it anew, so a confirmed discard drops the input. Only
  the media library keeps its input across a change of its query (`updateDrops`, `utils/route-update.ts`), unless the
  trash takes its place. While the texts or the framing of a file are being written, a navigation passes (`saving`):
  the write goes on and reports a refusal, and only closing the tab warns. Signing out ends in a page without the
  editor, so no route guard sees the input any more: the account menu asks with `confirmDiscard` before it calls
  `logout`, in the words a question carries for it (`signOut`), and keeps the guards closed until the page is left, so
  that a refused sign-out drops nothing. The idle warning asks in its own dialog.
- `app/composables/useEditDraft.ts` (with `utils/draft-store.ts`) — keeps the unsaved form values of one editor in the
  browser's IndexedDB, one draft per account (`Identity.id`, taken when the editor opens), collection, id and
  language; a new record uses the id `new`. Every change to `values` while the record is dirty schedules a write
  500 ms later, leaving the editor writes at once, and a form that is back at the saved content removes the draft.
  `useEditForm` calls `begin()` after loading: a stored draft that differs from the loaded record becomes
  `draftOffer`, which `CollectionEditor.vue` shows as `EditorDraftOffer.vue` above the form, before the first paint, with the time the backup was saved (a notice; a warning
  with the reminder that saving overwrites a newer saved version when the draft's `updatedAt` differs from the loaded
  record's). While the offer is open nothing is written. Restoring sets every differing field the collection still
  has through `setField` under the one history key `draft:restore`, so a single undo takes the restore back, and
  discarding removes the draft. A successful save (`applySaved`, also for a status change) removes the draft, or
  writes it again when the form is dirty again. The draft holds form values only, no undo history and no
  credentials; it stays when the editor is left, when a 401 sends the editor to the sign-in page and when the account
  signs out, and only another account is never offered it. Without an account, without `indexedDB` or when it cannot
  be opened (a private window) the store keeps nothing.
- `app/composables/useEditForm.ts` — load one document in one locale (`?locale=`), dirty tracking, undo/redo;
  saving and status changes are delegated to the actions below. `canSave` is what the Save button and
  every submit path read: a stored, unchanged record cannot be saved (the button is `disabled`, carries
  `title`/`aria-describedby` "No changes to save", and `CollectionEditor.onSave` returns early, so a form
  submit from anywhere is a no-op). A record that does not exist yet (`new`, or a singleton the backend
  answers `NOT_FOUND` for) and a language nothing is stored in stay saveable, because saving
  is what creates them. Publish/unpublish go through `setStatus` and are unaffected, and a restore or a
  locale switch re-baselines, so neither leaves the form falsely dirty. Whether something is stored in a
  language is the `stored` of the translation state (`content.translationState`), never `_translations`: a language was
  stored once it was saved, also with every text empty, and one begun without its address has `stored` and no
  translation. While the state loads, or when it cannot be read, the editor claims nothing: no "not translated yet",
  no "not saved yet", no blocked publishing, no take over, no "add" in the language bar (`LocaleBar.vue`, which reads
  the same map) and no removal of the translation alone. The state is asked again whenever the stored record replaces
  the form. What a save sends never depends on it: the row itself says whether it holds the language
  (`storedInLocale`, `utils/stored-values.ts`), and a language it does not hold is sent with every localized field.
  `missingTranslation` drives
  `CollectionEditor.vue`'s translation-copy banner (`TranslationCopyBanner.vue`, placed above the
  field/blocks body so it renders for either editor kind), whose source picker defaults to the primary
  locale when translated, else the first translated locale from `_translations`. The copy itself runs
  through the `copyTranslation` action (**UI actions**), which writes only `localized: true` fields into
  the form via `setField`, so the record stays dirty and unsaved until the editor submits.
- On a translatable `multi` collection with more than one remaining translation, the delete dialog
  (`CollectionDeleteDialog.vue`'s `translation` prop) offers deleting only the current locale
  (`deleteTranslation`, **UI actions**) next to deleting the whole document, and lands the editor on the
  default locale afterwards if that one survives, else the first remaining one. Deleting the current locale alone is offered
  when something is stored in it. On the last language that is there it
  offers only the whole-document delete, with a note explaining why, which names the languages that are only begun.
  The referrers answer of that one entry, asked with `?locale=`, carries `translation.refusals` for this delete
  (`translationRefusalSteps` in `features/references.ts`); the dialog words one sentence per reason
  (`utils/translation-refusals.ts`) and names pages the reader may read by title, counting the others. A missing
  `translation` means unknown: the dialog then only knows the live state and the `DELETE` decides.
- `app/actions/` — the declared step sequences behind every user-triggered write, see **UI actions**.
- `app/composables/useMediaLibrary.ts` — media list and folder tree from `GET /media/folders` (persistent,
  including empty folders and implied ancestors), plus navigation state.
- Origin label. In the library, a file whose provenance is disclosed (anything but human-made) carries a small
  label: in the top right corner of the grid thumbnail, clear of the checkbox and the menu button at the left,
  and beside the filename in the table. The picker (`pick`) and the media field's rows show none, so
  nothing covers the picture there, which opens the crop editor.
- Detail column. `MediaDetailColumn.vue` sits beside the listing of the library page (not in the picker) from 64 rem
  on and shows `MediaDetail.vue` for the one selected file: preview, facts, the file name and the alt text of the
  default language as inputs, the usage section, download, move, delete, and "All details" for the viewer. Below 64 rem the
  same content opens in a dialog from "Details" in the selection bar. Without a file, or with more than one selected, the
  column shows an `EmptyState` with the hint or the number. `useMediaDetail()` holds the shown file and the
  save (rename first, then the alt text, both for the version the input began on). While the column holds unsaved input it stays on that file when the
  selection moves or another folder is opened and says so, so nothing is dropped silently; leaving the library,
  for another page or for its trash, asks first, except while the save is under way. From 64 rem on a plain
  click on a file selects only that file, so the column follows it; Ctrl or Cmd, Shift and the checkboxes extend.
- Selection in `MediaLibrary.vue`, the same in the media library and in the media picker.
  - Model. `useMediaSelection()` is the one selection of the listing, the multi-pick and the context menu.
    In the library it holds files and folders. A chosen file stays chosen, in the state it was last listed,
    while the listing changes its page, page size or order; another folder, a search, the type filter and
    the usage filter clear the selection (`useMediaLibrarySelection`). A folder that is no longer listed leaves it. A multi-pick
    holds files only and keeps picks from other folders, including the ids the field already holds; a
    deleted pick is dropped, and the confirm check refuses a pick it no longer finds, names it and drops
    it, so a later confirm sends the rest. Actions (the bar, the context menu, Delete) act on the whole
    selection in the library and on the listed part of it in a picker. A single pick holds one file and shows no checkboxes.
  - Checkboxes. Every grid tile has a checkbox beside its button, never inside it, labelled "Select
    <name>", with a 24 × 24 px target; the table has a checkbox column and a header checkbox that is
    indeterminate while part of the page is selected. The table stays a native table whose rows take the
    roving focus; the checkboxes carry the selected state (no `aria-selected` on rows). While anything is
    selected in the library, a click on a tile or row toggles it instead of selecting it alone or opening a
    folder; Enter on a folder always opens it. Ctrl/Cmd-click toggles and Shift-click selects a range at any
    time. Upload tiles are never selectable. `MediaItemCheck.vue` is the checkbox of a tile or row in both
    views. A focused tile shows a double ring inside its border, so focus stays visible on a selected tile.
  - Bar. `MediaSelectionBar.vue` (on the kit's `BulkBar`) sits at the bottom of the library above the pager while
    anything is selected, except from 64 rem on for a single file, whose actions are in the detail column, unless the
    library lists more files than the page shows and has them to offer. It holds
    the count with the number of files the page does not show, "Select all n files" beside it,
    "Details" where the file details are not in view, "Move" in the library when the role
    may move everything selected, "Select all n on this page", or "Add n folders to the selection" once every file of the page is
    selected, "Delete" when the role may delete everything selected (not rendered otherwise), worded as in the lists of
    entries, with the trash or without it, and "Clear selection". The toolbar stays where it is, so nothing
    moves when the first item is selected. A multi-pick counts the listed picks as "selected here" (the footer
    counts all picks), and "Clear selection" drops only the listed picks. "Use" stays in the footer. A
    `LiveStatus` that stays mounted announces the count and "Selection cleared".
  - Keyboard (`useMediaKeyboard()`, one listener on the listing). The tiles or rows are one tab stop
    (roving `tabindex`); the arrow keys move it, Home and End to the ends. Up and down go to the tile in the
    same column of the next row, counting the cells of upload tiles, or to the nearest tile of that row when
    that cell is an upload. Shift+arrow selects from the anchor to the focus on top of what was selected
    before, so moving back shrinks it; Space toggles the focused item, Ctrl/Cmd+A selects the page, Escape
    clears the listed selection, Delete and Backspace open the delete flow for the selection while focus is
    on an entry that can be selected, and for the focused item only while nothing is selected (in a single
    pick, always the focused item); on an entry that cannot be selected, such as a folder or a file still
    processing in a multi-pick or the ".." tile, they do nothing, like Space. An item's checkbox
    (`data-item-check`) acts for its tile or row, so the keys work while it holds focus after a click;
    only Space is left to the checkbox itself. In the bar, Ctrl/Cmd+A, Escape and Delete/Backspace act on the selection
    too, and focus goes back to the listing when Escape removes the bar. Keys typed in a form field or on
    an upload tile are left alone. In the picker the first Escape clears the listed picks and the next one
    closes the dialog (`Dialog.vue`'s `escapeKeyDown`). The shortcuts are shown in the tooltips of the bar's
    buttons and exposed as `aria-keyshortcuts`. After a removal, focus goes to the first remaining item after
    the focused one, else to the nearest remaining one before it, or to the listing, also when focus fell to
    an element around the library, such as the picker's dialog; after an undo, to the first restored item: the
    view that offered the undo moves focus there unless the user is typing in a field, and any other mounted
    library does so when focus was lost. In the table, the keys pressed on a row's "…" button (Space, Enter,
    the arrows, Home, End) stay with its menu and do not reach the row or the listing.
  - View switch (`useMediaViewSwitch()`). When the library unmounts with focus inside it, as when "Trash
    (n)" is pressed, the trash view puts focus on its heading; the way back puts it on the library. A view
    mounted without that hand-over leaves focus alone.
  - Every file (`useMediaSelectAll()`). It reads the files of the current folder, search and type filter with `readPages`
    (`utils/list-reader.ts`) and offers them as the lists of entries do, see "Choosing entries of a list". The usage filter
    works in the browser, so with it the files that were read are looked up with `readUse` (`utils/media-use.ts`) and
    only those that fit are chosen; the button then names no number. Selected folders stay selected beside the files, and a
    folder alone is enough for the offer; the reading ends once nothing is selected any more.
  - Move (`useMediaMoveTo()`). "Move" in the bar, the context menu and the file details asks for the target in
    `MediaMoveToDialog.vue`. A drop names it and moves at once, unless files the page does not show go along, which opens
    the dialog with the target set. Both send the same way. The dialog lists the folders something would move to
    (`utils/media-move-targets.ts`) and counts the files that are there already. A move changes no public address.
  - Removal (`useMediaBulkActions()`, one flow for the bar, the context menu, Delete/Backspace, the
    viewer and the picker). Whether a delete moves to the trash is a property of the site, not of the role:
    the admin schema carries `mediaTrash: true` when the trash pipelines are composed, whatever the caller
    may reach (`presenceInLists: true` is its counterpart for who is editing in lists: it is set when any
    `peek<Name>Presence` pipeline is routed). Then Delete is offered to roles that hold `trashMedia` (and `trashMediaFolder` for folders),
    and a role without them gets no delete at all, never the final `deleteMedia`. With the trash, the
    selection moves to the trash at once
    through `trashItems` (`actions/mediaTrash.ts`) and a toast says how many files or folders moved, "items" only for both (`trashOutcome()`
    in `utils/media-removal.ts`: a folder whose request moved nothing is named as an empty folder deleted,
    as are the empty folders below a trashed one, since a restore recreates only folders that hold
    files). It carries an "Undo" action for roles that hold `restoreMedia` and stays 8 seconds, longer
    while hovered or focused (`useMediaUndo()`). The undo restores only the ids the move put in the trash,
    not those the server reports as `unchanged` because they were there already, and its outcome names
    each item by file name, skipped ones with the reason. The restore reloads every mounted media view
    through `notifyMediaChanged()` (`useMediaChanges.ts`), so an undo from a toast that outlived its library
    also refreshes the trash view. In the picker, whose modal dialog keeps focus and the screen reader
    inside it, the undo and its outcome show in `MediaUndoNotice.vue` above the listing instead of a toast.
    When a move ends in `MediaDeleteDialog.vue` with something left to report, the same reasoning holds for
    that dialog: it names what moved and carries the "Undo" button itself, which closes it and restores;
    closing it without undoing makes the usual offer, as a toast or in the picker's notice. Removals and
    restores also reach the media fields through `notifyMediaRemoved()` and `notifyMediaChanged()`, which
    look the held ids up again, so a field marks an item trashed from its picker at once.
    Every trash action hands its per-item report to `report` before the reload, so a failed reload still
    leaves the undo, the forgotten picks and the dialog's report. Before that, `previewDeleteItems` (`actions/mediaPrecheck.ts`) looks up
    the referrers of every file and of every file below a selected folder (`listMedia` with `folder` and
    `recursive`), 200 ids per `mediaReferrersMany` request. `MediaDeleteDialog.vue` opens first only when a
    file is in use, or when the site tracks references and the lookup did not finish (refused, failed or no
    route for the role); it names the pages per file, starts on "Cancel" and shows progress once a run takes
    more than one request. A check that answers after a newer delete request opened the dialog is dropped.
    "Stop" replaces "Cancel" only while another request is left to send after the one under way; during
    the last or only request, "Cancel" stays disabled. Items the server leaves alone (`skipped`) or whose request failed are
    listed in the dialog by name and reason, stay in the listing and stay selected; the rest leave. The
    row of a failed one gives the cause and the error id of an unexpected failure, and offers to copy the id:
    `bulkFailureText()` (`utils/media-removal.ts`) words it for the trash, `deleteReason()` (`utils/bulk-files.ts`) for a
    final delete, with the cause and the fix `resultReason()` gives for any failed item. While a final delete still
    runs, `deleteFailure()` puts the name of the file or folder in front; a reference check that failed says so in the dialog's warning with its
    id. In the final delete without a trash, each file is one row of `MediaRemovalList.vue` (a
    `ProgressRow` with thumbnail, one-line name, the entries that use it and the number of those the account may not read, used files
    first); the dialog's text comes from `removalView()` (`utils/media-removal-view.ts`). A file in use is sent with
    `breakReferences`, the number the dialog named, and a notice says it will be missing there. A refusal without `consent` cannot be agreed to:
    where it holds for every file, "Delete" is disabled, else the button names the others and only those are sent; a file the answer leaves open makes the button say "Delete up to" with a note that the
    server decides on delete. "Delete" stays disabled while the check runs. A refusal after a passed check (a `409`, because more
    entries use the file by then) is reported as kept with those entries, in a warning tone and without status code or error id.
    A selected folder is one row (icon, file count, the pages that use files inside); it counts as in use when any file below it is, and a stopped run lists what it did not reach.
    The contents of the chosen folders are read before a final delete can be confirmed, whether or not the site tracks references; until then
    the dialog says that the files are counted. Should that fail, it says so and calls their number unknown. Once
    confirmed, the contents are read a second time, before a job starts or a request is sent: when a folder holds a file or a
    folder that was not counted, or a file that a page has come to use (`holdsMore()` in `utils/media-removal.ts`), or when its
    contents had not been read before, nothing is deleted and the dialog asks again with the new numbers and without the tick (it asks for the tick again only where
    it had been set); when they cannot be read, nothing is deleted
    either and the dialog gives the cause and the fix. What arrives between that reading and the request goes with a
    recursive delete, since the server compares no contents.
    Under the first sentence a final delete offers to delete that content as well and says that a folder that is not empty stays without the tick. Title
    and button follow the tick: without it such a folder is neither counted nor sent (`staysFull()` in `utils/media-removal.ts`),
    and where nothing else is chosen the button stays focusable but blocked, described by that sentence. The
    dialog of a move to the trash says that the content goes along. Real failures keep both and an error notice.
    A folder the server refuses because it is not empty (`isNotEmpty()` in `utils/bulk-files.ts`) is reported as kept, like
    one that was not sent. A check of the use that did not finish blocks nothing, since the server stays the authority. The title counts what was deleted ("2 of 3 deleted", "Nothing deleted"). An item
    the server reports as `not_found` is gone already: it counts as removed, opens no report by itself and,
    when the report opens for another item, is listed without the "Kept" status. When a run ends in a dialog
    that was already open, focus moves to its "Undo", or to "Close" without one, and a status region in the
    dialog announces the outcome. While a removal runs, "Use" in the picker's footer is disabled,
    and the media field refuses a new pick that its own lookup no longer finds. The viewer's delete button
    reads "Delete", like the bar and the menu; the dialog and the notice say that the files go to the trash. A
    multi-pick forgets the removed files, the files below a removed folder included. "Stop" aborts the run
    between two requests, in the trash and in the final delete; the dialog then stays open and says what was
    not sent, and the toast counts only the items that went. Without the trash the same dialog confirms the
    final delete (`deleteItems`, with `signal` and `onProgress`).
  - Single pick. Without checkboxes, every file tile and row has a "…" menu (the kit `ActionMenu`) whose
    only entry deletes that file; the context menu stays.
  - Many files. `useMediaJobs()` starts a job for a move or a final delete above the limit of `bulk`, where the schema
    offers it in `mediaBulk`; `useMediaMoveTo`, `useMediaBulkActions` and `useMediaTrash` run their action themselves where
    it answers `null`. Folders have no job: the browser moves or deletes them once the job of the files has started.
    A move from the browser (`useMediaMove`) goes on after a refused file and ends where a job would stop, or without an
    answer; `KestrelMediaMoveDialog` lists what failed and what was left as the result of a job does,
    one drop after the other, and sends again what can go through, what ended the run and what was left. What a later
    drop moved leaves the lists of the earlier ones.
    `useJobReload` reads the library and the trash again while the job runs, not under a selection, a dialog or an open viewer.
  - One file. `/admin/media?file=<id>` opens that file's viewer over the library (`useMediaFileLink`) and
    drops the parameter; an id the library no longer holds ends in a "File not found" toast, and a failed lookup in an error toast with the error id.
  - Trash. The path bar links to `/admin/media?trash=1` as "Trash (n)" for roles with `listMediaTrash`;
    `pages/admin/media.vue` then renders `MediaTrash.vue` instead of the library. It lists one page of
    trashed items (`MediaTrashTable.vue`: name, folder, trashed on, when it is deleted for good) under
    `TrashBar.vue`, which holds the text and "Empty trash" here and in the trash of a collection, with the
    list selection (`useListSelection`) and the kit `BulkBar`: "Restore" runs at once and reports renamed
    and skipped items in a toast, and failed ones by file name with the error id of
    their request in an error toast that stays until it is dismissed, "Delete permanently" and "Empty trash" go through `MediaDeleteDialog.vue`,
    which names items that stayed because they are in use by file name, also when they are not on the page
    shown (looked up with `searchTrash()`), and offers to delete exactly those; a failed "Empty trash" is reported under "Trash". "Delete permanently" first looks up
    the use of the chosen files (`useMediaPrecheck()`), as the final delete of the library does: the dialog names the entries that use
    them and sends their number. A failed
    delete for good or empty names what failed and the error id like the library's
    dialog, and so does the view when its page of trashed items cannot be loaded. With
    `mediaReferrersMany`, the rows of items in use say so beside
    the date, and a row past its date says it goes with the next cleanup. A trashed item
    has no public copy, so the dialog shows type icons. Only the answer to the latest page request is shown. After a restore or a delete for good,
    focus goes to the checkbox of the row that took its place, or to the heading once the page is empty.
    The entry and the way back carry the library's folder (`?trash=1&folder=…`), and a page emptied by a
    removal falls back to the last page, in the trash as in the library. A reload after a change made
    elsewhere, such as an undo from a toast, puts focus back the same way when it was lost.
  - Media field. An id the library no longer lists is looked up in the trash (`searchTrash()`, the 1000
    most recently trashed items); a hit shows its name with "In the trash" and a warning that pages show
    nothing in its place until it is restored.
- Folder create/rename/move/delete, file rename/move, upload, and per-file meta/provenance edits are
  declared actions in `app/actions/media.ts` (`createFolder`, `renameMedia`, `deleteItems`, `upload`,
  `setMediaMeta`, `setMediaProvenance`) and `app/actions/media-move.ts` (`moveItems`), called with `runAction`
  from the composables of the library — see **UI actions**. Folder ops go through `POST|PATCH|DELETE /media/folders` (one
  request per folder, no per-item loop); file rename/move stays `PATCH /media/:id`. On disk a file's blob
  key is `<folder>/<filename>` (no folder → `<filename>`), so a folder rename moves every blob under it.

### Choosing entries of a list

`useListSelection` holds the ids a person chose and, per id, what the list last said about the entry (`ListedEntry` in
`utils/listed-entry.ts`: name, version, state, working copy). An entry that shows again takes over what the list says now.
`CollectionList.vue` keeps the choice across pages, page sizes and orders and clears it with the search, the language, the
collection and the filter for working copies. The two trash views clear it when they change the page.

`useListSelectAll` offers every entry of the list and reads them with `readListEntries` (`utils/list-reader.ts`), the one place that
reads a whole list. `useSelectAll` holds what the media library shares with it: reading, aborting, the limit and what is said
about them; `useSelectionBar` holds what the bars of both say. Entries are read sorted by `id`, so that a save meanwhile moves nothing, and once more from the start where the count changed.
Its button stands beside the count (`beside` of a `BulkAction`), not among the actions. The bar keeps the room of the two until
the pointer leaves it, so that no action comes to lie under the pointer when the button goes.
Escape and "Clear selection" abort the requests; until the last answer the earlier choice stands. A list that proves longer
than a job takes ends them too, and the bar and the status region say so. It goes by `bulkMaxEntries` of
the schema and offers nothing without it. After a search every hit is on the page already, so the box in the table head is enough.

Both dialogs take their numbers from one snapshot made when they open (`useListBatchActions`): `ShownFacts` from the list, such as the
entries it does not show and those with a presence mark, and the report of the checks. `utils/selection-facts.ts` puts them into
one line per fact and the sentences that explain them, which `CollectionSelectionFacts.vue` keeps behind the button of a
`KestrelUiInfoToggle`. What a delete loses for good is no fact but a warning of its own (`CollectionCopyLoss.vue`,
`CollectionOfflineWarning.vue`), and so are the entries a job cannot take because the list does not know their version
(`admit` of `useBulkStart`, `CollectionLeftOut.vue`). `CollectionDeleteReasons.vue` shows the cause of every entry that
stays; it draws twenty at a time as the list is scrolled, and all of them share six reads of names (`shareReferrerReads`). Something that could not be read is a count of its own, never part of the
unaffected ones, and nothing asks for the presence of an entry the list does not show.

### A page that waits for its data

`useOpenedDirectly()` tells whether a page is the first one of the visit. A list of entries, a singleton and the
insights then show the rail, their title and a loading line until the first answer, because there is no earlier page to
keep on screen. Opened from another page they wait for their data, so that page stays and the progress line runs. The page
of a collection does it with a `<Suspense>` that is `suspensible` unless the page was opened directly; the insights
pages await their manifest only when they were not. The value is read in the setup before the first `await`.

### UI kit first
`layers/admin/app/components/ui/` is the admin UI kit. Admin components, layouts and pages use it instead of raw
`<table>`, `<button>`, `<input>`, `<select>`, `<textarea>` and `<dialog>`; those elements belong to the kit
alone, so focus rings, disabled states, ARIA wiring and design tokens live in one place. **Rule for
admin UI work: new admin UI uses `components/ui`; a missing variant is added to the kit.**

The `kestrel/ui-kit-first` block in `playground/eslint.config.mjs` enforces the rule with lint over
`layers/admin/app/**/*.vue` — components, layouts, pages and anything added next to them — ignoring
`components/ui/**`, the kit itself. Inline ESLint suppressions (a template `<!-- eslint-disable … -->` or
a script `/* eslint-disable … */`) do not work there; a suppression that is genuinely needed goes into a
`.ts` file or into the kit. `layers/public` has no kit and is out of scope; its markup is the consumer's
site, not the admin UI.

Lint cannot tell whether a class has a rule, so `layers/admin/app/assets/scss/raw-elements.test.ts` covers the
rest: it reads the templates under `components/` (outside `ui/`), `pages/` and `layouts/` and fails on a `ul`, `ol`,
`details`, `summary` or a `li` outside a list that has no class with a rule in the admin stylesheet or in a `<style>`
block, and on no ancestor class whose rule names the tag. The admin's reset gives such an element the browser's
bullets, indent and disclosure triangle on purpose, which is exactly what must not reach an editor. A link without a
class takes the admin's own link style and passes. A sanctioned exception is an entry of `EXCEPTIONS` in the test,
with the file, the tag and the reason.

Every admin page starts with `AdminBar.vue` (`components/`, not the kit): a `title` prop rendered as the page's
`h1`, or a `title` slot for a page that needs its own heading element (System focuses it on tab change); a
`context` slot for one line of muted context beside or under the title; a `tabs` slot for the page's `TabList`,
which takes a row of its own below 40rem; and the default slot for the page's actions, the one filled primary
first. With `tabbed` (System and Insights) the bar is one 44 px row from 40rem up: the title and the tabs are laid
out first, the context or the actions take the rest, so the tabs keep their place whichever tab is open. Given
`moreItems`, the actions move into a "More" menu (`moreSelect` carries the chosen value, `moreMark` a dot for unsaved
changes or a running save) as soon as they are wider than that rest. The page's `TabList` takes `overflow="menu"` to
move the tabs that do not fit into an "Other sections" menu at the end of the row instead of scrolling; below 40rem it
scrolls. The page body below it uses the `page-frame` and `page-body` mixins, so only the body scrolls.

The admin layout renders `AdminProgress.vue` above every page: while a navigation takes longer than 200 ms
(Nuxt's `useLoadingIndicator`), the kit's `Progress` in its indeterminate form runs along the top edge, labelled
for assistive technology and layered at `--k-z-dropdown`, below popovers, dialogs and toasts.

A `Dialog` remembers what had focus when it opened and gives focus back there when it closes. When that was an
item of an open `ActionMenu`, it gives focus to the menu's trigger instead, so a dialog opened from a row menu
returns the keyboard to that row.

Kit inventory:
- `ActionMenu.vue` — dropdown menu behind a trigger button. By default it draws its own icon button with three
  dots, sized by `size`; the `trigger` slot replaces the button. `triggerTabindex` lets a roving listing keep the trigger out of the tab order
  except on the active item. While `busy` the menu stays closed with every trigger, which keeps its focus and carries
  `aria-disabled` and `aria-busy`. `tooltip` gives the button a tooltip. `selection` makes the entries choices:
  `single` and `multiple` as radios and checkboxes, `toggle` makes switches of the entries that carry `checked` and
  closes after a choice. An entry may carry an `icon`.
- `Alert.vue` — inline message box; `role="alert"` for warning/error, `role="status"` otherwise. `band` draws it as a
  full-width band (no radius, only a bottom line and the tone stripe) for notice areas above a page body. The `actions`
  slot holds what can be done about the message, below its text. A box that reports a list, tree or panel that did not
  load shows the failure as `apiErrorDisplay` words it, in `MessageLines`, and offers "Try again" there; `useLoadRetry`
  runs it, says that the content was read and moves the focus to it once the button is gone. A panel with a reload
  button in its head gets none in the box.
- `Badge.vue` — a small label that carries its meaning as text. `variant="muted"` (the default) names a state next
  to a name, `variant="counter"` shows a number, in the danger tone or, with `tone="accent"`, in the accent tint for a count that is no failure; neither announces itself, so a caller that wants a screen reader
  to hear it ties it to the control with `aria-describedby` or into the accessible name. `variant="info"`,
  `"success"`, `"warning"` and `"danger"` mark a state in their tone, still as text. These and `muted` show
  the glyph named by `icon` before its text, by default the icon of its tone (`utils/notice-icon.ts`); `muted`
  shows a dot, and `dot` puts the dot in place of the glyph on any other variant (a status column draws `success`
  and `muted` pills with it), and `wrap` lets the text wrap and the badge shrink to its container where a long
  state would otherwise overflow, such as a stacked table cell. `variant="chip"` shows a value as a chip, without glyph or dot. `variant="outline"` names a kind with a
  border in `tone` (`neutral` by default), without glyph or dot; `tone="strong"` is the mark of a required value,
  `tinted` fills it with the accent tint and `dashed` draws the border dashed. The counter takes `tone` `accent` or
  `danger` only, and `size="sm"` for a count that sits on an icon. A caller places a badge and never restyles it. The tone is never carried by colour alone, and a text clipped by the badge's width shows in full in a tooltip.
- `Brand.vue` — the decorative product mark.
- `Button.vue` — every button and button-shaped link (`to` renders a `NuxtLink`).
  The fill of an icon button under the pointer, or with its menu or popover open, is `--ui-button-hover`; a row
  that fills itself sets it one step stronger than its own ground (the `row-hover`, `selected-row` and
  `selected-accent` mixins do). The last two also set `--ui-badge-edge`, the border of an `info` badge, whose tint is
  the ground of a selected row.
  A `sm` button with text, a slim text or number field and a slim select take their height from `--ui-control-h` and
  are 26 px without it, a switch 28 px; an icon button keeps the height of its `size`.
- `BulkBar.vue` — the toolbar shown while rows or tiles are selected: the count as text that also names the
  toolbar, an `extra` slot (e.g. "select all on this page"), the actions in the default slot and a clear
  button last, with an optional shortcut in its tooltip and `aria-keyshortcuts`. The `note` slot takes a line under the
  actions, such as a limit and what to do about it, and describes the toolbar. An action with `progress` shows that text in
  place of its label while it loads. An action may carry `short`, a
  shorter label with an accessible name that contains it, which the bar shows where the labels do not fit two
  lines. One with `beside` stands next to the count, shortens too and never goes into the menu. What still does not fit goes into the "More actions" menu, from the last action to the second and the
  destructive one at the end; padding and gaps stay the same at every width. When an action leaves the bar
  after it has run, focus moves to the next one that is not destructive, else to the clear button, and a held Enter
  presses a button of the bar once. The tooltips of a two-line bar open below it, above it where a note stands there. The bar mounts with the
  selection, so a screen reader would not hear a count inside it; announce the count through a status
  region that stays mounted (`LiveStatus.vue`, or the list's own).
- `ButtonGroup.vue` — segmented single- or multi-select toggle group. `checkmark` marks each chosen option with a check icon, which replaces the option's own `icon` while it is chosen; `mark` puts a `WarningMark` behind an option's label;
  with `multiple` every chosen option carries the check. `iconOnly` shows each option's icon alone, keeps the label
  as its accessible name and shows it in a `Tooltip`.
- `Checkbox.vue` / `CheckboxGroup.vue` — native checkbox with indeterminate support; a group bound to `string[]`; an option may
  carry a `badge` text, a warning `Badge` behind the label that becomes part of the checkbox's name, or a `mark`, the text
  of a `WarningMark` there.
  `standalone` wraps a checkbox that no other label wraps (a table cell, a tile) in a label with a
  24 × 24 px click target; the caller's attributes stay on the input either way.
- `Combobox.vue` — a field that opens a popover with a search box, an option list and, for a multiple selection, a
  footer ("2 selected", "Clear all"). The field is a button with `role="combobox"` that shows the chosen option, or
  the chips of a multiple selection, which stay reorderable. The search emits `search` with the typed term (and an
  empty term when the popover opens); the match in each label is emphasised and the caller filters. Arrow keys move
  the active option, Enter chooses it, Escape closes and returns the focus to the field. A `FieldOption` may carry a
  `hint`: it shows as a `Badge` behind the label in the list, on the chips and on the field of a single choice. An
  option with a hint gets the accessible name "label hint". Its `detail`, such as the offset of a time zone, is muted
  text behind the label, in the list and on the field of a single choice. A failed load (`loadFailed`, with the text and error id in
  `loadError`) shows a line with a retry button below the field and in the popover; the button emits `retry`. A `group` lists the option under a heading; options
  without one come first. With `loadFailed` set, an empty open list shows "Could not load options" instead of "No
  results", and the same line stays below the closed field, is announced through the live region and describes the
  field.
- `Code.vue` — a value or a name as monospace text in a `code` element. In a sentence it has a surface tinted
  from the text colour; `plain` is for a value that stands on its own (a table cell, a list of codes, a key, a
  command on its own line).
- `ControlRow.vue` — a wrapping row for a field and the buttons that belong to it. It sets `--ui-control-h` to the
  height of a field, so a `sm` button in it has the edges of the field. The bars of the admin do the same through the
  `control-line` mixin; `bar-height` gives a bar and the head of a panel the same height and the same centre line.
- `CropFrame.vue` — a fixed frame in an aspect ratio (`ratio`, a reduced key such as `"16:9"`) over an image
  that pans and zooms below it, bound to a manual crop (`v-model`, a rectangle normalised to the image as
  displayed, `null` for automatic) on an image of `width` × `height` pixels after EXIF orientation. It shows the
  cut through `cropForRatio` and `centredCrop` of `@michaelthielemann/kestrel-images-default/framing`, so the
  frame holds exactly what the server renders, the cut centred on `focus` while no crop is set. The frame takes
  86 % of the stage (90 % below 48rem), so the image shows around it, dimmed by a mask clipped to the edges of
  the image. Dragging pans and starts anywhere on the stage, not only on the frame; the wheel and a two-finger
  pinch zoom around the pointer, measured against the frame; the arrow keys pan by 1 % of the image (Shift
  10 %), `+` and `-` zoom; a slider with zoom buttons and numeric left, top and zoom fields do the same
  without dragging. A typed number applies on Enter or when the field is left (or on a step with its
  arrows), not digit by digit. Zoom stops at the closest whole-pixel crop within the limit where the crop's
  shorter side reaches 64 pixels, or `maxZoom` (8); the slider and the zoom field end there, and a zoom button
  that reaches its end hands keyboard focus to the slider. A crop that would not keep its ratio within the 2 %
  the server allows (on an image a few dozen pixels high) is not set, so the ratio stays automatic. With
  `snap` (on by default), dragging, pinching and the wheel snap the crop within 8 screen pixels: the middle
  of the image to the middle of the frame, and the centre of `focus` to the middle and the thirds of the
  frame, per axis, never past the edge of the image and never on an axis that leaves the crop at most two pixels of room
  (`utils/crop-snap.ts`). The guide it snapped to is drawn
  until the gesture ends (after the wheel, 600 ms later) as a 2 px white line with a 1 px edge of
  `--k-media-scrim`, which keeps one of the two at 3:1 or more against any image. Alt held during the
  gesture, the keys, the slider and the number fields place the crop exactly. `CropGuides.vue` draws the
  thirds and the snapped guides. The pointer and wheel logic is `usePanZoom()` on top of
  `usePointerDrag()`, whose `move` and `pinch` handlers receive the pointer event last. `usePanZoom()` takes an
  optional `surface` element a drag may start on in place of the frame, and `usePointerDrag()` an optional
  `measure` handler naming the element the pointer positions are measured against. While `disabled` is set the
  stage leaves the touch gestures to the browser (`touch-action: auto`), so a swipe scrolls; `focus()` is
  exposed.
- `DatePicker.vue` / `DateRangePicker.vue` / `TimeInput.vue` — ISO date, date-range and time entry; the two pickers
  take `invalid`, `warning`, `disabled`, `readonly` and `timeZone` (IANA name that Today and Now read, default the
  browser's zone). The calendar ends in a footer: Today and Clear for a date, Clear for a date with a time (or one
  end of a range); a read-only picker has no footer. A date with a time (and each end of a range of mode `datetime`) is
  two fields side by side: the date with its calendar button, and a `TimeInput` with a Now button that fills both in
  the zone. Picking a day in the calendar keeps the time, or puts 00:00 (range From) or 23:59 (range To) there; the
  single picker moves the focus to an empty time field instead. The parts of the date stay as they were typed
  (`utils/date-typing.ts`, `useTypedDate()`; `DateSegments.vue` draws them, takes the keys, the digits an input method writes at once and a pasted date, and hands a time
  behind the date to the time field, in place of Reka UI, whose field moves an impossible day to the last one of the month). Parts that make no date (one is missing, the
  year has fewer or more than four digits, there is no such day or month) leave the date the value had, are reported with
  `incomplete` and its second argument, the cause, and are named with cause and fix under the field from the moment it is
  left until they are a date. `utils/date-problem.ts` holds the one statement for each cause; field, notice and kept input
  read it there. A consumer of the
  picker must not use its value while `incomplete` is `true`. A day without a time, or a time without a day, is not a
  value: the picker writes `null`, emits `incomplete` (a typed time that is no time of day counts too) and names the
  missing part in the error tone once the focus has left the pair or the `reveal` prop is set, with `invalid` on the
  field of that part; both fields have their messages in one row below them (`useClockMessages()`); the field components (`field/Datetime.vue`, `field/DateRange.vue`) report it to the form through
  `useHeldDate()`, built on `useHeldInput()`, which refuses saving until both parts are set or both are empty. A field that leaves the screen
  with such input (another block is chosen) leaves it with the form (`utils/kept-inputs.ts`): it still counts as
  unsaved, is named by a refused save and by the report before the account changes, and is back in the field when
  that is shown again for the same value. Removing its row or block, hiding it by a condition or discarding the changes
  drops it: after the screen has updated, every kept path is followed through the values, the rows of a repeater by the
  keys it last had (`fieldShownAt`, `utils/row-memory.ts`). The same holds for
  unparsable JSON and for a time that is no time. The date picker writes
  `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm:ss`. `TimeInput` is a text field that reads a typed time (`9`, `930`, `9:30`,
  `09.30`) as `HH:MM` on blur or Enter, and only after an edit, never while read-only or disabled; its clock button
  opens a list of times `step` minutes apart (default 30). A text that is no time keeps the value, marks the field
  invalid with a message under it and emits `invalid` (`false` again once the text is a time or the bound value is set);
  `showModel()`, exposed, shows the bound value again and drops a pending typed text. The date picker calls it on Now. `field/Datetime.vue` holds back the
  field's own error while its time is typed invalid.
- `DialogCancel.vue` — the button of a dialog footer that leaves without doing anything: "Cancel", or `label` where
  the word differs; `alone` draws it with a border for a footer that has nothing else to press.
- `DismissButton.vue` — the cross that closes a notice, named "Dismiss" unless `label` says more.
- `Dialog.vue` — modal with title, optional description, footer slot and `md|lg|xl|screen` sizes. It
  re-emits `openAutoFocus` (prevent it and focus another element to choose where focus starts) and
  `escapeKeyDown` (prevent it to keep the dialog open, e.g. while Escape first clears a selection). A long
  title wraps. A press on a toast does not close it, but a modal dialog keeps focus and the screen reader
  inside itself, so a toast is out of their reach while it is open: show anything to act on inside the dialog.
  `persistent` keeps the dialog open on a press outside it, for content that cannot be fetched again; Escape, the
  close button and the caller's own buttons still close it.
  `locked` keeps it open while a step of the dialog runs: the close button is disabled and Escape and a press outside
  do nothing; the caller disables its own cancel button for that time.
  Enter in a text field submits the field's `<form>` through `requestSubmit()`, with or without a submit button, and
  cancels the submit event's native default, so a form without `@submit.prevent` never navigates. A
  field outside a form, or one whose own `keydown` already prevented Enter, keeps Enter blocked. A footer button
  reaches a form in the body with `type="submit"` and `form="<id>"`. A body that scrolls and holds nothing
  focusable takes a stop in the tab order (`role="region"`, named by the title), so a keyboard user can scroll it.
- `EmptyText.vue` — the muted line that says there is nothing, inside a list, panel or table. Without words it
  draws the dash of a missing value; `value` shows a table cell's or a fact's value and that dash where there is none.
  The dash is read as "no value", or as `label` where the caller knows why the value is missing.
- `EmptyState.vue` — empty-list placeholder with an optional action slot. `illustration` turns it into a whole-page empty state with the bird illustration (`MarkIllustration.vue`, decoration only, `aria-hidden`) beside or below the text; use it only where the whole page is empty, panels keep the dashed box.
- `Mark.vue` — the bird mark; `busy` beats its wings, still under `prefers-reduced-motion`. Uploads use it as their busy indicator.
- `Menu.vue` / `ActionMenu.vue` — `MenuItem.separatorBefore` draws a divider above an item. Entries with `danger` come
  last, in their own order, behind one rule, wherever the caller lists them (`utils/menu-order.ts`). `ActionMenu` takes
  a `trigger` slot to use any button as its trigger.
- `Disclosure.vue` — a native `details` with a chevron before the `summary` slot; `label` names the summary for
  assistive technology where its text repeats. The content sits in a box, or without one with `plain`. `v-model:open`
  opens and closes it from outside.
- `FailureLines.vue` — one failure in three parts: the cause in the text colour, the fix as a "Fix" line (`FixLine.vue`) and, folded, the English message of the server (`ServerMessage.vue`). A `cause` of `null` is one that is not known and
  is drawn as the dash of a missing value. The font size is the one of its container.
- `CopyBox.vue` — a text of the server or a technical detail in a box with a button that copies it; `value` for a stored
  value, in the language and the font of the admin.
- `HintRemove.vue` — the button of a hint at a field that removes what the hint names; `name` says what. `useHintRemoval()`
  runs the removal, announces it and moves the focus on when the button goes with the hint.
- `FactList.vue` — a `dl` of labels and values in two columns; each pair is a `div` with `dt` and `dd`.
  `values="end"` aligns the values to the end, `labels="secondary"` gives the labels the stronger text colour a
  tinted surface needs.
- `Field.vue` / `Fieldset.vue` — label, hint, error and warning wrappers that hand `id` and `aria-*` to the control slot. A `warning` (shown while
  there is no `error`) also hands `class="is-warning"` to the slot, which the text controls draw as a warning frame;
  `Combobox`, `DatePicker`, `DateRangePicker` and `Richtext` take a `warning` flag for it. A `note` on `Field.vue` says
  what the admin did with an entry that is valid: an info line under the field, beside an error or a warning, part of
  the control's description and said once with the label. It takes a `DisplayText`, so a fix stands on its own line.
  A field that may give one passes `null` while it has none; the live region is there from the start then.
- `FileInput.vue` — hidden file picker; `open()` opens it, `select` emits the chosen `File[]`.
- `Icon.vue` — sanitized inline SVG icon, `aria-hidden` unless it carries a name.
- `InsertDivider.vue` — the button between two entries of a list that inserts one there, on a line: `label` names
  the button, `insert` is the event. An open divider looks the same everywhere: 8 px free above and below the
  24 px button, a 1 px line through its middle. `reveal` is `always` or `hover`; left out, the input device decides.
  In `hover` mode the divider is a 4 px gap that takes no click; it opens when the pointer rests on it, or over the
  edge of a row beside it if that row stays where it is, or when the button takes the keyboard focus. At most one gap
  is open, and `useInsertZone` keeps it open while the pointer is anywhere in the scroll area around it (a dialog, menu
  or tooltip lying over the area counts as part of it), so no row below moves under the pointer. `idle` keeps the gap
  without a button (a full list), `still` keeps it closed under a passing pointer (while an entry is dragged).
- `LiveStatus.vue` — a visually hidden polite status region for `message`; mount it once and keep it
  mounted, so each change of the text is announced.
- `LoadingText.vue` — the spinner beside the text of the default slot, as a status region; `silent` leaves the
  region out where another one already announces the state.
- `Menu.vue` — right-click context menu.
- `MessageLines.vue` — shows a `DisplayText`: a plain string as it is, or a failure's sentence, one line for each
  thing it names (`lines`), what the `facts` slot adds (such as the entry that has the address), the fix and its technical
  segments (pipeline, step, error id) on a line of their own, each segment kept whole, the error id with a copy
  button unless `copyId` is false. `alert` makes the sentence alone an alert region, so that a long list in `facts` is
  not read out with it. Every inline error, toast and progress row renders its message through it.
  A segment marked `server` is the English text of the server or of the page and is folded into
  `ServerMessage.vue`; the component is then a block element, so it stands in no `p` or `span`, and a toast that
  holds one stays until it is closed and does not speak it. `answeredMessage` (`utils/api-failure.ts`) is the one
  place that decides who reads that text: it stays in the sentence only for the admin's own account refusals. A
  refusal whose details name fields reads as sentences built from them (`utils/refusal-lines.ts`); for what is left,
  accounts that may manage the system get the text in such a segment and everybody else is told that an administrator
  can check it. Such a text is marked `unworded`: it keeps the error id even as a 4xx refusal, and one with no worded
  part at all shows as an error, not as a warning. `subject` names the disclosure of a server message after what its
  row is about.
- `NumberInput.vue` — numeric input with min/max/step and an optional suffix; the arrow keys step, the browser's
  spin buttons stay hidden.
- `Popover.vue` — anchored popover with a trigger slot; `label` names its dialog.
- `Progress.vue` — progress bar, determinate or indeterminate, `size` `sm|md` and `tone` `default|success|danger`.
- `NoteLine.vue` — a line with the icon of its `tone` before the words; the icon carries the tone, the words keep
  the text colour unless `toned` gives them the colour of the tone, as a message at a field has it. `icon` replaces the tone's own icon. It is for warnings and hints; the failure of an action is
  `Alert.vue` with `variant="error"`.
- `RemovalNotice.vue` — the warning beside a value of which a save removes something that is stored: a `heading` and the
  `text` that says what goes; `harmless` where it is only not shown and nothing goes. The default slot takes what lets
  that content be read or copied before it goes. The question before the save is `removalQuestion`
  (`utils/questions.ts`), asked by the step `guard.removal`: first about what texts lose, then about what has no field any
  more, so that a yes to the one is none to the other. `StrayValues.vue` is the one for values without a field: in
  the panel of a block and in a row. `EditorStrayNotice.vue` names them all above the form, and apart from them those that
  are stored and that the form does not hold any more, however they went. What counts as such a value is
  decided in one place, `withoutStrays()` (`utils/stray-values.ts`), which also makes the body of a save, the copy of an
  entry and both sides of the comparison of versions. `straysBeyond()` beside it compares two versions of an entry: a part
  is the same one wherever its block or its row stands, and with another value it is another part. `EditorCleanedNotice.vue` names the stored texts the server takes
  something out of with the next save that sends them. `cleaningLoss()` (`utils/richtext/cleaned-content.ts`) reads what
  that is from the allowlist the server cleans by, and `cleanedTextsReader()` (`utils/richtext/cleaned-texts.ts`) finds
  the texts of a form through `heldHtml()` and `blockHtml()` (`#kestrel-core/held-html`). `useAwaitedChange()` says which
  change of the form a save needs before it sends a field. After the save `correctionText()` names what went in the words
  of the question; where only the report of the server is known, `reportedItems()` turns it into these words. A file keeps
  the names of its elements.
- `ProgressRow.vue` — one row of a progress list: `leading` slot, truncated title with a tooltip, meta text at
  the end of its line, a thin bar, the status as icon and text with `tone` `default|muted|success|warning|danger` (or the
  `status` slot), a message line and an `actions` slot. The message of a warned or
  failed row without a status is a note line. A
  row narrower than 28rem puts the status below the title and wraps the title instead of cutting it off;
  in a wider row a title cut off with an ellipsis joins the tab order (measured by `useOverflowing()`), so
  its tooltip with the full name opens on keyboard focus too. `truncate` keeps the title on one line, cut with
  an ellipsis, in a narrow row as well, a `facts` slot goes to the message (see `MessageLines.vue`), and a `details`
  slot puts further content below it. It knows nothing about what it tracks.
- `RectSelect.vue` — a rectangle drawn on an image (`v-model`, normalised to 0..1, `null` for none): drag
  across the image to draw it, drag its body to move it and one of its eight 24 × 24 px handles to resize it,
  double-click for a point (`w` and `h` 0). The focused image takes the arrow keys to move it by 1 % (Shift
  10 %), Alt with the arrow keys to resize it, Enter to create a centred one and Delete to remove it; numeric
  left, top, width and height fields in percent do the same without dragging. A draw starts once the
  pointer has moved 4 pixels, and one that stays under 1 % of the image wide or high gives back the rectangle
  it replaced, so a click or tap beside the rectangle keeps it. Pointer handling is `usePointerDrag()` (its
  `threshold` option), the geometry `utils/rect-select.ts`; `focus()` is exposed.
- `SelectionCount.vue` — how many entries are selected, in the bar that holds their actions.
- `ReferenceList.vue` — a row of link chips, each with a page icon, a label cut with an ellipsis and its full
  text as the title, and a link to its target, in a list without bullets. Entries are plain `{ key, label, to }`;
  past `limit` the rest collapses into "+N more", whose title names the hidden entries, or which opens them below as
  links with `unfolds`; an entry without `to` is no link; `label` puts a text in front of the chips in the same flow and `extra` counts entries the caller left out. It knows nothing about references: `ReferrerList.vue` is the
  wrapper that turns `ReferenceTo` entries into chips with the page title and the editor path, each page once and
  sorted by title; it always sets `unfolds`, loads titles for the first 20 pages only until the rest is opened, and links a page only where the
  account may open it. `variant="rows"` on both draws full-width rows with
  a trailing arrow instead of chips, without lines between them.
- `Richtext.vue` / `RichtextToolbar.vue` — the TipTap editor and its toolbar, one row: the block type and the everyday formats first, the formats that do not fit in a "More" menu; a word count sits above the toolbar. The link button opens the URL panel (the internal panel for an internal link) on the active link with its target; both panels end with a line (`RichtextLinkActions.vue`) that holds "Remove link" at its start, while a link is active, and "Apply" at its end, each at full width where the line is too short, take the focus when they open and close with Escape. A last button, outside the row that overflows into the menu, switches the editor to full screen: the same editor, with its content, selection and undo history, moves into a screen-sized `KestrelUiDialog` (a `Teleport` that is disabled again on leaving, so nothing remounts), takes the focus there and gives it back to the button on leaving. Escape closes an open link panel first and leaves full screen with the next press; the dialog frees the page scroll when it closes or the editor unmounts. Pasted text is written as if it were typed (`utils/richtext/paste-as-entered.ts`), pasted HTML goes through `readPastedHtml` (`utils/richtext/pasted-html.ts`), which turns tables into paragraphs and lists what the field cannot take; `v-model:note` hands that list as a text to the field, which shows it as its `note` until the next change of the text. In full screen the dialog shows it too.
- `RowList.vue` — a `ul`, or an `ol` with `ordered`, of `li` rows with a line between them; `plain` draws none.
- `Select.vue` — a dropdown field that opens a `role="listbox"` popover (30 px options, the chosen one in semibold
  with a check). It keeps the keyboard behaviour of a native select: arrows, Home and End, typing to jump, Enter or
  Space to choose, Escape to close, Tab to choose the highlighted option and move on. The popover is as wide as the
  field and fills the viewport width on a phone. `v-model` stays a plain string; an option whose value is the empty
  string is allowed, and while it is chosen the field shows the `placeholder` where one is set. The `mark` of an option
  is the text of a `WarningMark` behind its label, in the list and on the field. Attributes (`id`,
  `aria-*`, `data-*`) land on the field button. A list with more options than fit ends inside a line of text, which
  `useListCut()` measures from the rows, here and in `ComboboxList.vue`.
- `Panel.vue` — a section with a 38 px head and a 1 px divider below: `title` is a level 2 heading naming the section,
  the `help` slot puts the info button behind it, `status` takes a status pill and `actions` the buttons at the end of
  the head (they wrap under the title on a phone). `flush` removes the body padding and the outer border of a table
  inside, `fill` lets the panel grow with the page. A panel without a default slot has no body.
- `Slider.vue` — a labelled native range input bound to a number, with `min`, `max`, `step`, an optional
  `valueText` for `aria-valuetext`, `hideLabel` to keep the label for assistive technology only and `showValue` to
  show the current value (or `valueText`) beside the track.
- `StatusDot.vue` — a 6 px dot in `tone`. It is decorative, so the state it marks must also be in text, unless
  `label` names it: then it is announced as an image of that name.
- `Stat.vue` / `StatStrip.vue` — a strip of figures with 1 px dividers. `StatStrip` (`label`, `busy`, `busyLabel`) is the
  list and announces a busy state once as a status; `Stat` (`label`, `value`, `to`, `hint`, `error`, `plain`, `loading`)
  is one cell: a number gets tracking and tabular figures, a text value does not, `to` makes the cell a link with a
  chevron, `error` is a short text beside the value (the full message belongs in an `Alert` band), `loading` shows a
  skeleton instead of the value. The `help` slot puts an explanation behind a button beside the label; a cell with `to`
  does not render it.
- `SortList.vue` — a list of entries the user orders and removes: `items` (`key`, `label`), `label` names the list,
  events `move`, `remove` and `empty`; slots `lead`, `label`, `meta` and `actions`. It announces each step, keeps the
  focus on a control that deletes nothing and ends a move when the entries change under it. Keyboard moves are
  `useKeyboardLift()`, pointer moves `useBlockPointerDrag()`. `warnings` names the entries with a warning icon,
  `warningLabels` the words of its tooltip by key ("Needs attention" without one).
- `SortRow.vue` — one entry of a sortable list: grip, label, arrows and remove button; an arrow at the end of the list
  stays focusable as `aria-disabled` and emits `end`. `as` renders it as an `li` or a `div`, `upLabel`, `downLabel`
  and `removeIcon` rename its controls, the `heading` slot replaces the label, `trailing` follows the arrows (in a
  list 20rem or narrower a `menu` slot stands in for it, the rule of `mixins.sort-list-narrow`), `note` is a line with a
  warning under the row, and a `body` slot makes the row expandable. It emits the grip's keys and pointer events and owns no order.
- `Spinner.vue` — the busy ring `Button.vue` shows while `loading`; it stops rotating under
  `prefers-reduced-motion`.
- `Switch.vue` — an on/off switch bound to a boolean: a `button` with `role="switch"` and `aria-checked`,
  named by its `label`, with a track that keeps 3:1 against the surface in both states.
- `TabList.vue` — the horizontal tab strip the system and insights screens sit in.
- `Table.vue` / `TableSort.vue` — the table shell (`head`/`body` slots, sticky header, `plain` for a table
  inlined in a card: no frame, no header fill, no row hover) and its sortable column header. The select and
  actions cells are sticky and opaque, so a row state such as "selected" is painted on the row's cells, not
  on the `<tr>`. `stack` turns each row into a card below 40rem: the header row is hidden visually and every
  cell shows its column's header text before its value (`data-label`, copied from the header row after each
  render; a cell spanning columns shows none). The insights tables and the broken references and links stack.
  `folds` puts checkbox and actions on the first line of the name where a view moves its columns under the name:
  `sm` and `md` below 40rem and 48rem of the window, `container` below 48rem of the nearest size container, where the
  lists and trashes move their columns. The head cell of the name has `ui-table__col--name`, which keeps 8rem for the
  names until the table folds, with `container` down to 40rem.
- `TableScroll.vue` — the scroll container around a table that may be wider than its column or higher than its box
  (`label` names it). While it scrolls, sideways or down, it is a focusable, labelled region, so the keyboard can
  scroll it. While the table is wider it also shows a visible hint above it and fades the clipped edge; while the table
  fits it adds nothing. The collection list, the
  users, events, migrations, replication points, paths, images and automatic redirects use it. It is the size
  container `table-scroll`: below 48rem of it the lists show the path, the trash of a collection the day of the
  deletion and the media trash the folder under the name instead of in a column.
- `Textarea.vue` — multi-line text input.
- `TextInput.vue` — single-line input with optional leading icon and password reveal; a `search` field with text has
  a button of its own that clears it and leaves the focus in the field.
- `Toasts.vue` — the toast host with its polite/assertive live regions. `useToast().push(type, message,
  { timeout, action: { label, run } })` (`message` is a `DisplayText`: a string, or a failure's sentence with its
  technical segments; the live region speaks it in one line) (types `success`, `error`, `warning` and `info`; a warning is announced in the assertive region like an error) adds a button that runs the action and dismisses the toast; a
  bare number as the third argument is still the timeout. An action with `done` keeps the toast: `run` answers a
  promise, `null` puts `done` with a check mark on the button for two seconds and into the polite live region, a text
  takes the place of the message. A toast whose message has a `fix`, or a text of the server to unfold, stays until it is
  closed, whatever timeout it is given, as does one with the timeout 0; it takes the place of one that says the same and
  does not count towards the limit of four. Over that limit the oldest of the others without an action goes first, never
  the one that just came. A toast's timeout pauses while the pointer
  rests on it or focus is inside it, and the timer is cleared on dismiss and when the host unmounts. A stack
  higher than the screen scrolls inside: it shows the newest toast, or the one that holds the focus, and Tab brings each
  toast into view. The live region speaks a toast
  with an action as "<message>. <label> available in the notifications.", so a screen reader learns that
  the action exists and where it is. When the action or the close button dismisses the toast that holds
  focus, focus goes back to the element it came from, or to the layout's `<main>` when that element is
  gone.
- `Tooltip.vue` — hover and focus tooltip. `when` is asked as it is about to open and keeps it closed when it
  answers `false`, so a caller can measure then instead of watching its element.
- `KeyTip.vue` — what a tooltip says of a button with a shortcut: the label, the key, or both apart from each other.
- `TrendLine.vue` / `TrendKey.vue` — a small curve of one value over time, without an animation. `points` hold `at`,
  `value` and `from`, where the line of the point starts: the `at` of the one before, or later after a gap, where the
  line breaks. `gaps` marks the stretches without a value, `bound` draws a dashed line, `limit` a solid one, `top` is the value at the upper
  edge and `ticks` holds the written ends of both axes. The plot is one image named by `label` and `summary`; the caller
  offers the values as a table as well. `v-model:active` is the `at` of the point under the pointer, so curves over the
  same time can share it. `TrendKey` (`kind`: `gap`, `bound` or `limit`) explains a mark below the curves.

- `WarningMark.vue` — an amber warning triangle for one entry of a field; `label` says what it means to a screen reader.
  The field names cause and fix below, so the mark needs no words beside it.

Adding a variant: extend the kit component rather than dropping back to a raw element. A button variant is
a new member of `Button.vue`'s `variant` union plus its SCSS block. `primary`, `secondary`, `ghost`,
`danger`, `danger-primary` and `danger-ghost` are fully styled and carry the `.ui-button` base class and a size class.
`danger` is the outlined destructive trigger on a page; `danger-primary` is the filled one and belongs only on the
confirming button of a dialog that deletes or overwrites stored content, one per dialog and never on a page.
`icon` (square, ghost, icon-only — the caller supplies `aria-label`; text content is not supported) and
`bare` (native button semantics, no styling — a clickable card, tile or tree row) carry only their own
modifier class, render the default slot unwrapped, and declare their rules inside `:where(…)`: call-site
classes win, and properties a call site does not set take the variant's defaults, on the `to` branch as
well (see **Admin CSS isolation** below). `icon` takes a square
box from `size`: `xs` 24 px (the remove button inside a chip), `sm` or left out 26 px, `md` 30 px, `lg` 38 px; on a text button `xs` is `sm`. An icon button with `aria-pressed="true"` shows the toggled look: a tinted
fill, an `accent` ring of two pixels and an `accent` icon. The focus ring of both variants is declared
outside `:where(…)`, so a call-site `outline: none` on the modifier class cannot remove it. `Button.vue`
exposes `focus()` for components that move focus after a list edit; it focuses the `to` branch's link as
well as the button.

A disabled button of any styled variant, and `icon`, carries `.ui-button--disabled` and takes the
`--k-disabled-bg`, `--k-disabled-text` and `--k-disabled-border` tokens instead of a flat opacity:
`primary`, `danger-primary`, `secondary` and `danger` turn into a flat grey fill with a weaker outline, `ghost` keeps only a weaker label
colour, and `danger-ghost` and `icon` take `--k-disabled-text`, which is clearly lighter (light theme) or darker
(dark theme) than the active `--k-text-secondary`. `bare` is unstyled by definition: its call site shows the disabled state itself, and the kit
only sets the `not-allowed` cursor. The same look applies to a raw element that carries a kit class and the
`disabled` attribute, such as the trigger of `KestrelUiActionMenu`. A disabled button never reacts to hover and
shows the `not-allowed` cursor. A disabled `to` button renders a plain `<a>` without a destination, with
`aria-disabled="true"`, `tabindex="-1"` and `role="link"` that attributes of the caller cannot override; it swallows
the click, so neither navigation nor any click listener of the caller (`onClick` and its `.once`, `.passive` and
`.capture` forms) runs. A `loading` button of any variant, disabled or not, keeps its active colours and shows a progress
cursor, with a spinner in place of its icon. A loading button that is not `disabled` stays natively enabled and carries
`aria-disabled="true"` and `aria-busy="true"`, so it keeps the focus; it swallows the click (and with it Enter, Space and
the implicit submission of its form), so no click listener of the caller (`onClick` and its `.once`, `.passive` and
`.capture` forms) runs and no form is submitted. An action declared `exclusive` is discarded by `runAction` while `input.ops.busy()` is true.

An open `KestrelUiMenu` or `KestrelUiActionMenu` keeps reka's default modal mode: a focus trap, outside pointer events blocked, and the rest of the page `aria-hidden`. An open `KestrelUiSelect` hides the rest of the page too, without a trap: Tab and Shift+Tab close its list before the focus moves on (`onContentKeydown`).
The axe rule `aria-hidden-focus` reports the focusable content under that `aria-hidden` in the stories that open one of them.
`pnpm storybook:axe` runs every rule on every story and compares its findings with `scripts/accepted-axe-findings.ts`, which
names each accepted finding by rule, story and element, with its reason.

### Admin search
The rail starts with a Search button (`AdminSearchTrigger.vue`; on a phone the header carries an icon button instead, because the rail is a closed drawer there), and Ctrl+K or Cmd+K opens the same search from any
admin page (`AdminSearch.vue`, mounted by the admin layout). The search is a kit `Dialog` around the kit's
`ComboboxList`: a field with `role="combobox"` that keeps the focus, a listbox of options grouped by heading, arrow
keys to move, Enter to jump, Escape to close. The first result is active again after every change of the results, and
the dialog is anchored to the top (`anchor="top"` of the kit `Dialog`) so that it does not move while the list grows. Its results are announced in a polite live region, settled after 500 ms
so that typing does not announce every letter. The shortcut is ignored inside a rich text editor and while another
dialog is open, and it closes the search when it is open. The editor keeps Ctrl/Cmd+K to itself, so a link shortcut
can be added to it later without a clash; the button reaches the search from there.

What is searched depends on the caller's capabilities, and nothing about a route is written into the admin:

- Admin sections: the dashboard, the collections the rail links to (`useRailCollections`, shared with the navigation),
  Media with `listMediaFolders`, Insights with `insightsManifest`, and the visible System tabs. With no text typed these
  are the only entries, and no collection is read.
- Entries: each multi collection shown in the navigation with a `listAll` capability, read when the first text is
  typed. The list pipeline is read in pages of up to 100 entries, newest change first, through the shared record lists
  of `utils/record-lists.ts` (reused for 30 seconds unless the admin wrote something), and matched in the browser by
  title (`titleKeyOf`, as the list search does), falling back to the slug, and by path or slug. The line below a title
  holds the status chip and the path as the list's Path column shows it. A collection is read up to 2000 entries; the dialog says when it was cut short. Opening an entry goes
  to `/admin/<collection>/<id>`.
- Media: the `q` parameter of `listMedia` matches file names on the server; the request starts 250 ms after the last
  keystroke, shows the first 8 files and opens one in the library's viewer (`/admin/media?file=<id>`).

Each group shows its 8 best matches (a title that starts with the text first, then a word start, then any occurrence,
then the slug) and the dialog says that more exist. A source that fails is named, with its error id, and offers a Retry button while the
others keep their results.

### Admin CSS isolation
The admin styles share a document with the consumer's own global CSS: Nuxt merges every layer's and the
app's `css: []` into one stylesheet for all routes, and a consumer's `body { font-family; color }` or
element selectors reach `/admin` like any other page. Cascade layers cannot hold that off — an unlayered
declaration beats every layered one whatever its specificity — so the admin styles carry no `@layer` at
all and win on specificity instead. `assets/scss/_scope.scss` holds the two root selectors and the two
mixins every rule in `assets/scss/` goes through:

- `$root` is `:is(.admin, .admin-portal)`, specificity (0,1,0) — one class-level selector, enough to
  outrank a plain element selector like `body`. `.admin` is the layout root
  (`layouts/admin.vue`), `.admin-portal` an admin root rendered outside it — the portal host below, the
  `Toasts.vue` region and `BootFailure.vue`, which renders instead of the layout. `.admin-portal` is
  `display: contents`, so it carries the inherited base (font, colour, line height) and the design tokens
  without adding a box.
- `_theme.scss` declares the `--k-*` tokens of `_tokens.scss` on `$root`, not on `.admin` and not on `:root`: a teleported
  overlay gets the same values as the rest of the admin, a consumer that defines `--k-text` on `:root` does not
  reach the admin (the admin's own declaration shadows it by inheritance, not by the cascade), and the admin
  never redefines the consumer's tokens on the public site. Only `color-scheme` stays on `:root[data-theme=…]`, because the UA reads it from the
  document root; the attribute is set by the admin layout, so it exists only on admin routes.
- `_base.scss` binds the inherited base — `font-family` (`--k-font`), `font-size` (`--k-text-md`), `line-height`,
  `color`, `-webkit-font-smoothing` — to `$root` (0,1,0), so it outranks the consumer's `body` (0,0,1) and
  ends inheritance from it.
- `_base.scss` also owns the layout utilities that more than one view uses: `.u-stack`, `.u-measure` and
  `.u-scroll` (`flex: 1 1 auto; min-height: 0; overflow: auto`, the scroll container inside the
  full-height panes). A class used by more than one component belongs here, never in a single
  component's `<style>`, so it stays available wherever it's used. `scope.test.ts` fails on a `u-*`
  class a template uses that the compiled `main.scss` does not declare, and on a `u-*` rule declared
  inside a `.vue` file.
- `element-defaults($selectors)` emits element defaults so they beat a consumer's element selector but
  never an admin class, which makes bundler order irrelevant. `font-family: inherit` is the one exception,
  applying blanket to all admin elements, because no admin class sets a font family except the three that
  say so explicitly (`Richtext.vue`'s `code`, `SystemEvents.vue`'s mono cell, `Textarea.vue`).
- The kit's `:where(…)` variant rules (`Button.vue`'s `icon` and `bare`, `FileInput.vue`) are prefixed
  with `$root`, which lifts them from specificity 0 to (0,1,0): a consumer's `a { color }` or
  `button { border }` no longer reaches an icon button, while a call-site class still wins — it is
  declared in the component that uses the kit, and a component's styles are emitted after the styles of
  the component it imports.

- `_base.scss` pins the whole inherited set on `$root`, not just font and colour: weight, style, variant,
  letter and word spacing, text align/indent/transform/shadow, white space, word break, hyphens, tab size,
  list style, cursor, caret colour, accent colour and visibility. Inheritance from the consumer's `body`
  ends at the admin root for all of them, and `_reset.scss` re-inherits the same set for unclassed
  elements so the chain continues inside the admin.
- `_reset.scss` also carries three blanket rules at (0,1,0) — `letter-spacing: inherit` (excluding the six
  kit classes that set tracking on purpose) and `caret-color`/`word-spacing`/`text-indent`/`text-shadow`/
  `hyphens`/`font-variant`/`visibility: inherit` — which beat a consumer's element selectors on *classed*
  admin elements too. They are safe only while no kit class declares those properties; `scope.test.ts`
  scans every component for exactly that and fails when one does.
- The admin owns its `::selection`, `::placeholder` and `::marker`, resets `outline-offset` and
  `text-decoration-thickness`, and resets `content` on `::before`/`::after` for unclassed elements.
- `:root[data-theme=light|dark]` carries `scroll-behavior: auto` next to `color-scheme`; the attribute is
  set by the admin layout, so the rule exists only on admin routes. The `rem` basis is neutralised by the
  layout's inline `style: 'font-size: initial'` on `htmlAttrs`, which outranks a consumer's
  `html { font-size }`. The theme is set on the `.admin` element as well as on `:root`, and the token
  blocks match both, so a consumer's `useHead` cannot strip the palette by clobbering the root attribute.
- `layers/admin/nuxt.config.ts` registers the kit with `priority: 10`. Without it an app component named
  `KestrelUiButton.vue` replaces the kit's button everywhere — the login form loses its submit control.

#### The portal host
reka-ui teleports every overlay — `DialogPortal`, `DropdownMenuPortal`, `ContextMenuPortal`,
`PopoverPortal`, `SelectPortal`, `TooltipPortal` and the portal inside `DatePickerContent` /
`DateRangePickerContent` — and its default target is `document.body`, which is outside `.admin`. Scoping
the stylesheet to the admin roots therefore left every overlay unstyled in a consumer app. The layout
renders `KestrelUiPortalHost` (`components/ui/PortalHost.vue`) before anything else: one
`<div id="kestrel-admin-portal" class="admin-portal" :data-theme>` teleported to the body, registered in
`composables/useAdminPortal.ts` while it is mounted. Every portal in the kit takes its target from
`useAdminPortal()` — `:to="portalTarget"` on a `*Portal`, `:portal="{ to: portalTarget }"` on the two
pickers that portal internally, and `Toasts.vue` teleports into the same host. The target falls back to
`'body'` while no host is mounted, which is what a standalone component test sees.

`components/portal-target.test.ts` reads every admin `.vue` file and fails when a
reka `*Portal` has no `:to="portalTarget"`, when `DatePickerContent`/`DateRangePickerContent` has no
`:portal="{ to: portalTarget }"`, or when anything but `PortalHost.vue` teleports straight to the body.
`components/ui/PortalHost.dom.test.ts` mounts the host and asserts that a dialog's overlay and content,
an open dropdown menu and the toast region all sit inside it.

What stays outside this: a consumer's element selector can still win over an *inherited* value on an
admin element that does carry a class and whose class does not declare that property — `color` is the
main one, and the properties derived from it (`outline-color`, `text-decoration-color`, `caret-color`,
`-webkit-text-fill-color`, the marker and placeholder colours) follow it. `!important` on a bare element
selector, and `content` on a global `*::before`/`*::after` rule that also matches classed admin elements,
cannot be beaten at all without an `!important` war or a specificity tie that would depend on stylesheet
order. A consumer can shut all of it off by putting its own reset in a named `@layer`; that is documented
as a consumer rule in `docs/consuming-kestrel-web.md`, not something the admin can enforce.

`layers/admin/app/assets/scss/scope.test.ts` compiles `main.scss` with Sass and fails if a rule is not
bound to `.admin`/`.admin-portal`, if a `@layer` comes back, if the document root carries anything but
`color-scheme` and `scroll-behavior`, if one of the inherited properties is no longer pinned on the admin
root, if `::selection`/`::placeholder`/`::marker` lose their admin scoping, or if a kit component starts
declaring one of the blanket-inherit properties. It also compiles every global `<style>` block under
`components/`, `pages/` and `layouts/` (blocks marked `scoped` are skipped) and fails if one holds a rule
outside the admin root. Such a block opens with `@use '…/assets/scss/scope' as *;` and nests its rules in
`#{$root} { … }`, so every rule weighs (0,2,0) or more and a consumer class of the same name cannot win by
stylesheet order. A rule that targets the root element itself is written compound — `.admin.admin--rail-collapsed
.admin__rail`, never nested below the root, where the class on `.admin` could not match. `KestrelUiButton` binds its
base rules with `$root-where` instead: `:where()` adds no specificity, so they keep ranking below the `:where()`
rules of its icon and bare variants. The one global import allowed is
`@vue-flow/core/dist/style.css` in `InsightsGraphCanvas.vue`: third-party CSS whose classes carry the
`vue-flow__` prefix. That is also what keeps the admin reset off the public
site: it does not depend on where the stylesheet is imported, the rules simply do not match outside the
admin. The one rule the test allows outside `.admin`/`.admin-portal` is `body.admin-body { margin: 0 }`,
which zeroes the browser's default body margin under `/admin`; `layouts/admin.vue` sets the `admin-body`
class through `useHead`'s `bodyAttrs` only while it is mounted, so the rule cannot match a public route.
The development server applies consumer stylesheets under `/admin` exactly as a production build does, so a
collision shows up while developing. What stays open is a consumer rule that names an admin class and sets a
property the admin rule for that class does not declare: it still reaches the element.

`scripts/isolation-diff.mjs` is the end-to-end proof. Run the playground and a consumer app that extends
the packed layer on two ports, then diff every admin view in both themes:

```bash
PLAYWRIGHT_CORE=/path/to/playwright-core/index.mjs \
  node scripts/isolation-diff.mjs http://localhost:3011 http://localhost:3012
```

It signs in to both apps with `ADMIN_USER` and `ADMIN_PASSWORD` (default `admin` / `change-me`, the playground's
credentials), so the consumer app has to use the same pair; a project created with `create-kestrel` asks for its own
password. It opens the account menu, the user row menu, the new-user dialog and the new-folder dialog of every view
that has them, and reports per computed property. Geometry (`width`/`height`/`margin`) is expected to differ since
the two apps have different content, row counts and scrollbars; it is reported but does not fail the run. Anything
but geometry is a real leak.

| Exit code | Meaning |
|---|---|
| `0` | no style leak, no unscoped element in the body, every view and overlay measured |
| `1` | a style leak, an unscoped element, or a view or overlay that could not be measured (an overlay that did not open, a failed measurement) |
| `2` | wrong call, or the sign-in did not leave the login page |

### Design tokens and contrast
`assets/scss/_tokens.scss` is the only place in `layers/admin` that names a colour; every other rule reads a
`--k-*` token, and `assets/scss/no-hex-colours.test.ts` fails on a hex colour anywhere else. How components use
the tokens, the modes and the tokens for admin-only surfaces are described in `docs/admin-tokens.md`.

The contract: **the admin meets WCAG 2.2 AA in the light and the dark theme, and in both with more contrast** —
4.5:1 for text against the surface it sits on, 3:1 for the borders and graphics that identify a control and for
the focus ring. With more contrast, secondary and muted text and accent text reach 7:1 on the page, the
surfaces and the accent tint. Inactive controls keep their label at 3:1 although 1.4.3 exempts them. `--k-border`
is decorative: 1.4.11 does not apply, and the script reports it without a threshold.

The pairs below are measured in all four modes by `scripts/token-contrast.ts`
(`node --experimental-strip-types scripts/token-contrast.ts` prints the light and dark columns) and again by
`scripts/token-contrast.test.ts` in `pnpm test`, so a new or retuned token cannot drop below its threshold.

| Pair | Foreground | Background | Required | Light | Dark |
|---|---|---|---|---|---|
| body text on bg-canvas | `--k-text` | `--k-bg-canvas` | 4.5:1 | #1c2128 on #f3f4f6 — 14.71:1 | #e2e5ea on #15181d — 14.09:1 |
| secondary text on bg-canvas | `--k-text-secondary` | `--k-bg-canvas` | 4.5:1 | #47505e on #f3f4f6 — 7.40:1 | #aeb5c0 on #15181d — 8.62:1 |
| body text on bg-surface | `--k-text` | `--k-bg-surface` | 4.5:1 | #1c2128 on #fcfcfd — 15.78:1 | #e2e5ea on #1c2027 — 12.94:1 |
| secondary text on bg-surface | `--k-text-secondary` | `--k-bg-surface` | 4.5:1 | #47505e on #fcfcfd — 7.95:1 | #aeb5c0 on #1c2027 — 7.91:1 |
| body text on bg-subtle | `--k-text` | `--k-bg-subtle` | 4.5:1 | #1c2128 on #e9ebef — 13.56:1 | #e2e5ea on #252a33 — 11.41:1 |
| secondary text on bg-subtle | `--k-text-secondary` | `--k-bg-subtle` | 4.5:1 | #47505e on #e9ebef — 6.83:1 | #aeb5c0 on #252a33 — 6.98:1 |
| body text on accent-tint | `--k-text` | `--k-accent-tint` | 4.5:1 | #1c2128 on #e8eef7 — 13.88:1 | #e2e5ea on #1e2b40 — 11.28:1 |
| secondary text on accent-tint | `--k-text-secondary` | `--k-accent-tint` | 4.5:1 | #47505e on #e8eef7 — 6.99:1 | #aeb5c0 on #1e2b40 — 6.90:1 |
| body text on accent-tint-hover | `--k-text` | `--k-accent-tint-hover` | 4.5:1 | #1c2128 on #dee7f4 — 12.98:1 | #e2e5ea on #223250 — 10.14:1 |
| secondary text on accent-tint-hover | `--k-text-secondary` | `--k-accent-tint-hover` | 4.5:1 | #47505e on #dee7f4 — 6.54:1 | #aeb5c0 on #223250 — 6.20:1 |
| body text on accent-tint-active | `--k-text` | `--k-accent-tint-active` | 4.5:1 | #1c2128 on #d5e0f1 — 12.15:1 | #e2e5ea on #27395a — 9.14:1 |
| secondary text on accent-tint-active | `--k-text-secondary` | `--k-accent-tint-active` | 4.5:1 | #47505e on #d5e0f1 — 6.12:1 | #aeb5c0 on #27395a — 5.59:1 |
| body text on bg-active | `--k-text` | `--k-bg-active` | 4.5:1 | #1c2128 on #dde1e7 — 12.33:1 | #e2e5ea on #2f3541 — 9.75:1 |
| secondary text on bg-active | `--k-text-secondary` | `--k-bg-active` | 4.5:1 | #47505e on #dde1e7 — 6.21:1 | #aeb5c0 on #2f3541 — 5.96:1 |
| muted text on bg-canvas | `--k-text-muted` | `--k-bg-canvas` | 4.5:1 | #5f6978 on #f3f4f6 — 5.05:1 | #8c95a3 on #15181d — 5.88:1 |
| accent text on bg-canvas | `--k-accent` | `--k-bg-canvas` | 4.5:1 | #244e87 on #f3f4f6 — 7.59:1 | #86ace6 on #15181d — 7.67:1 |
| visited link on bg-canvas | `--k-link-visited` | `--k-bg-canvas` | 4.5:1 | #753861 on #f3f4f6 — 7.65:1 | #debad2 on #15181d — 10.22:1 |
| muted text on bg-surface | `--k-text-muted` | `--k-bg-surface` | 4.5:1 | #5f6978 on #fcfcfd — 5.42:1 | #8c95a3 on #1c2027 — 5.40:1 |
| accent text on bg-surface | `--k-accent` | `--k-bg-surface` | 4.5:1 | #244e87 on #fcfcfd — 8.15:1 | #86ace6 on #1c2027 — 7.05:1 |
| visited link on bg-surface | `--k-link-visited` | `--k-bg-surface` | 4.5:1 | #753861 on #fcfcfd — 8.21:1 | #debad2 on #1c2027 — 9.38:1 |
| muted text on bg-subtle | `--k-text-muted` | `--k-bg-subtle` | 4.5:1 | #5f6978 on #e9ebef — 4.66:1 | #8c95a3 on #252a33 — 4.76:1 |
| accent text on bg-subtle | `--k-accent` | `--k-bg-subtle` | 4.5:1 | #244e87 on #e9ebef — 7.00:1 | #86ace6 on #252a33 — 6.21:1 |
| visited link on bg-subtle | `--k-link-visited` | `--k-bg-subtle` | 4.5:1 | #753861 on #e9ebef — 7.05:1 | #debad2 on #252a33 — 8.27:1 |
| muted text on accent-tint | `--k-text-muted` | `--k-accent-tint` | 4.5:1 | #5f6978 on #e8eef7 — 4.76:1 | #8c95a3 on #1e2b40 — 4.71:1 |
| accent text on accent-tint | `--k-accent` | `--k-accent-tint` | 4.5:1 | #244e87 on #e8eef7 — 7.16:1 | #86ace6 on #1e2b40 — 6.14:1 |
| visited link on accent-tint | `--k-link-visited` | `--k-accent-tint` | 4.5:1 | #753861 on #e8eef7 — 7.22:1 | #debad2 on #1e2b40 — 8.18:1 |
| accent text on selected row (hover) | `--k-accent-hover` | `--k-accent-tint-hover` | 4.5:1 | #1b3d6c on #dee7f4 — 8.72:1 | #9dbcec on #223250 — 6.61:1 |
| accent text on selected row (pressed) | `--k-accent-active` | `--k-accent-tint-active` | 4.5:1 | #142f55 on #d5e0f1 — 10.06:1 | #b5cdf2 on #27395a — 7.13:1 |
| label on accent | `--k-on-accent` | `--k-accent` | 4.5:1 | #fcfcfd on #244e87 — 8.15:1 | #15181d on #86ace6 — 7.67:1 |
| label on accent-hover | `--k-on-accent` | `--k-accent-hover` | 4.5:1 | #fcfcfd on #1b3d6c — 10.61:1 | #15181d on #9dbcec — 9.18:1 |
| label on accent-active | `--k-on-accent` | `--k-accent-active` | 4.5:1 | #fcfcfd on #142f55 — 13.07:1 | #15181d on #b5cdf2 — 11.00:1 |
| danger text on bg-canvas | `--k-danger-text` | `--k-bg-canvas` | 4.5:1 | #8c2113 on #f3f4f6 — 8.15:1 | #f0796f on #15181d — 6.50:1 |
| danger text on bg-surface | `--k-danger-text` | `--k-bg-surface` | 4.5:1 | #8c2113 on #fcfcfd — 8.75:1 | #f0796f on #1c2027 — 5.97:1 |
| danger text on bg-subtle | `--k-danger-text` | `--k-bg-subtle` | 4.5:1 | #8c2113 on #e9ebef — 7.51:1 | #f0796f on #252a33 — 5.26:1 |
| danger text on danger-tint | `--k-danger-text` | `--k-danger-tint` | 4.5:1 | #8c2113 on #fbece8 — 7.80:1 | #f0796f on #3a1f1d — 5.50:1 |
| danger text on danger-tint-active | `--k-danger-text` | `--k-danger-tint-active` | 4.5:1 | #8c2113 on #f5d6ce — 6.57:1 | #f0796f on #4b2724 — 4.75:1 |
| danger as text on bg-canvas | `--k-danger` | `--k-bg-canvas` | 4.5:1 | #b8321f on #f3f4f6 — 5.43:1 | #f0796f on #15181d — 6.50:1 |
| danger as text on bg-surface | `--k-danger` | `--k-bg-surface` | 4.5:1 | #b8321f on #fcfcfd — 5.83:1 | #f0796f on #1c2027 — 5.97:1 |
| danger as text on bg-subtle | `--k-danger` | `--k-bg-subtle` | 4.5:1 | #b8321f on #e9ebef — 5.01:1 | #f0796f on #252a33 — 5.26:1 |
| label on danger | `--k-on-danger` | `--k-danger` | 4.5:1 | #fcfcfd on #b8321f — 5.83:1 | #15181d on #f0796f — 6.50:1 |
| label on danger-hover | `--k-on-danger` | `--k-danger-hover` | 4.5:1 | #fcfcfd on #9f2a19 — 7.26:1 | #15181d on #f39389 — 7.92:1 |
| label on danger-active | `--k-on-danger` | `--k-danger-active` | 4.5:1 | #fcfcfd on #84220f — 9.24:1 | #15181d on #f6aca4 — 9.62:1 |
| success text on bg-canvas | `--k-success-text` | `--k-bg-canvas` | 4.5:1 | #125a45 on #f3f4f6 — 7.41:1 | #74cfb0 on #15181d — 9.57:1 |
| success text on bg-surface | `--k-success-text` | `--k-bg-surface` | 4.5:1 | #125a45 on #fcfcfd — 7.96:1 | #74cfb0 on #1c2027 — 8.79:1 |
| success text on bg-subtle | `--k-success-text` | `--k-bg-subtle` | 4.5:1 | #125a45 on #e9ebef — 6.84:1 | #74cfb0 on #252a33 — 7.75:1 |
| success text on success-tint | `--k-success-text` | `--k-success-tint` | 4.5:1 | #125a45 on #e5f4ee — 7.19:1 | #74cfb0 on #15302a — 7.59:1 |
| success as text on bg-canvas | `--k-success` | `--k-bg-canvas` | 4.5:1 | #1b7a5e on #f3f4f6 — 4.78:1 | #74cfb0 on #15181d — 9.57:1 |
| success as text on bg-surface | `--k-success` | `--k-bg-surface` | 4.5:1 | #1b7a5e on #fcfcfd — 5.13:1 | #74cfb0 on #1c2027 — 8.79:1 |
| label on success | `--k-on-success` | `--k-success` | 4.5:1 | #fcfcfd on #1b7a5e — 5.13:1 | #15181d on #74cfb0 — 9.57:1 |
| label on success-hover | `--k-on-success` | `--k-success-hover` | 4.5:1 | #fcfcfd on #166650 — 6.71:1 | #15181d on #8cd9bf — 10.84:1 |
| label on success-active | `--k-on-success` | `--k-success-active` | 4.5:1 | #fcfcfd on #11523f — 8.90:1 | #15181d on #a5e2ce — 12.17:1 |
| warning text on bg-canvas | `--k-warning-text` | `--k-bg-canvas` | 4.5:1 | #6b4700 on #f3f4f6 — 7.55:1 | #e8be4e on #15181d — 10.09:1 |
| warning text on bg-surface | `--k-warning-text` | `--k-bg-surface` | 4.5:1 | #6b4700 on #fcfcfd — 8.11:1 | #e8be4e on #1c2027 — 9.26:1 |
| warning text on bg-subtle | `--k-warning-text` | `--k-bg-subtle` | 4.5:1 | #6b4700 on #e9ebef — 6.96:1 | #e8be4e on #252a33 — 8.17:1 |
| warning text on warning-tint | `--k-warning-text` | `--k-warning-tint` | 4.5:1 | #6b4700 on #fdf4d7 — 7.56:1 | #e8be4e on #3a2f14 — 7.46:1 |
| label on warning | `--k-on-warning` | `--k-warning` | 4.5:1 | #1c2128 on #f2c230 — 9.66:1 | #15181d on #e8be4e — 10.09:1 |
| label on warning-hover | `--k-on-warning` | `--k-warning-hover` | 4.5:1 | #1c2128 on #e3b01e — 8.09:1 | #15181d on #edcb6e — 11.33:1 |
| label on warning-active | `--k-on-warning` | `--k-warning-active` | 4.5:1 | #1c2128 on #cf9f12 — 6.64:1 | #15181d on #f1d78d — 12.58:1 |
| info text on info tint | `--k-info-text` | `--k-info-tint` | 4.5:1 | #1b3d6c on #e8eef7 — 9.33:1 | #9dbcec on #1e2b40 — 7.35:1 |
| neutral badge text | `--k-neutral-text` | `--k-neutral-tint` | 4.5:1 | #47505e on #e9ebef — 6.83:1 | #aeb5c0 on #252a33 — 6.98:1 |
| tooltip text | `--k-on-inverse` | `--k-bg-inverse` | 4.5:1 | #fcfcfd on #1c2128 — 15.78:1 | #15181d on #e2e5ea — 14.09:1 |
| search hit | `--k-text` | `--k-highlight` | 4.5:1 | #1c2128 on #fdf4d7 — 14.72:1 | #e2e5ea on #3a2f14 — 10.42:1 |
| current search hit | `--k-on-warning` | `--k-highlight-current` | 4.5:1 | #1c2128 on #f2c230 — 9.66:1 | #15181d on #e8be4e — 10.09:1 |
| selected text | `--k-text` | `--k-selection-bg` | 4.5:1 | #1c2128 on #d5e0f1 — 12.15:1 | #e2e5ea on #27395a — 9.14:1 |
| label on media scrim | `--k-on-media` | `--k-media-scrim over --k-bg-canvas` | 4.5:1 | #ffffff on rgba(9, 9, 11, 0.72) over #f3f4f6 — 8.74:1 | #ffffff on rgba(9, 9, 11, 0.72) over #15181d — 19.40:1 |
| preview text on preview canvas | `--k-preview-text` | `--k-preview-bg` | 4.5:1 | #18181b on #ffffff — 17.72:1 | #18181b on #ffffff — 17.72:1 |
| control border on bg-canvas | `--k-border-strong` | `--k-bg-canvas` | 3:1 | #7e8796 on #f3f4f6 — 3.29:1 | #6f7887 on #15181d — 3.99:1 |
| control border on bg-surface | `--k-border-strong` | `--k-bg-surface` | 3:1 | #7e8796 on #fcfcfd — 3.54:1 | #6f7887 on #1c2027 — 3.67:1 |
| control border on bg-subtle | `--k-border-strong` | `--k-bg-subtle` | 3:1 | #7e8796 on #e9ebef — 3.04:1 | #6f7887 on #252a33 — 3.23:1 |
| focus ring on bg-canvas | `--k-focus-ring` | `--k-bg-canvas` | 3:1 | #244e87 on #f3f4f6 — 7.59:1 | #86ace6 on #15181d — 7.67:1 |
| focus ring on bg-surface | `--k-focus-ring` | `--k-bg-surface` | 3:1 | #244e87 on #fcfcfd — 8.15:1 | #86ace6 on #1c2027 — 7.05:1 |
| focus ring on bg-subtle | `--k-focus-ring` | `--k-bg-subtle` | 3:1 | #244e87 on #e9ebef — 7.00:1 | #86ace6 on #252a33 — 6.21:1 |
| focus ring on accent-tint | `--k-focus-ring` | `--k-accent-tint` | 3:1 | #244e87 on #e8eef7 — 7.16:1 | #86ace6 on #1e2b40 — 6.14:1 |
| focus ring on accent-tint-active | `--k-focus-ring` | `--k-accent-tint-active` | 3:1 | #244e87 on #d5e0f1 — 6.27:1 | #86ace6 on #27395a — 4.98:1 |
| focus ring on bg-active | `--k-focus-ring` | `--k-bg-active` | 3:1 | #244e87 on #dde1e7 — 6.36:1 | #86ace6 on #2f3541 — 5.31:1 |
| danger graphic on bg-canvas | `--k-danger` | `--k-bg-canvas` | 3:1 | #b8321f on #f3f4f6 — 5.43:1 | #f0796f on #15181d — 6.50:1 |
| success graphic on bg-canvas | `--k-success` | `--k-bg-canvas` | 3:1 | #1b7a5e on #f3f4f6 — 4.78:1 | #74cfb0 on #15181d — 9.57:1 |
| warning graphic on bg-canvas | `--k-warning-icon` | `--k-bg-canvas` | 3:1 | #946200 on #f3f4f6 — 4.76:1 | #e8be4e on #15181d — 10.09:1 |
| icon on bg-canvas | `--k-text-muted` | `--k-bg-canvas` | 3:1 | #5f6978 on #f3f4f6 — 5.05:1 | #8c95a3 on #15181d — 5.88:1 |
| danger graphic on bg-surface | `--k-danger` | `--k-bg-surface` | 3:1 | #b8321f on #fcfcfd — 5.83:1 | #f0796f on #1c2027 — 5.97:1 |
| success graphic on bg-surface | `--k-success` | `--k-bg-surface` | 3:1 | #1b7a5e on #fcfcfd — 5.13:1 | #74cfb0 on #1c2027 — 8.79:1 |
| warning graphic on bg-surface | `--k-warning-icon` | `--k-bg-surface` | 3:1 | #946200 on #fcfcfd — 5.11:1 | #e8be4e on #1c2027 — 9.26:1 |
| icon on bg-surface | `--k-text-muted` | `--k-bg-surface` | 3:1 | #5f6978 on #fcfcfd — 5.42:1 | #8c95a3 on #1c2027 — 5.40:1 |
| history lane 1 on surface | `--k-lane-1` | `--k-bg-surface` | 3:1 | #244e87 on #fcfcfd — 8.15:1 | #86ace6 on #1c2027 — 7.05:1 |
| history lane 2 on surface | `--k-lane-2` | `--k-bg-surface` | 3:1 | #946200 on #fcfcfd — 5.11:1 | #e8be4e on #1c2027 — 9.26:1 |
| history lane 3 on surface | `--k-lane-3` | `--k-bg-surface` | 3:1 | #1b7a5e on #fcfcfd — 5.13:1 | #74cfb0 on #1c2027 — 8.79:1 |
| history lane 4 on surface | `--k-lane-4` | `--k-bg-surface` | 3:1 | #7c3aed on #fcfcfd — 5.56:1 | #c4a2fc on #1c2027 — 7.72:1 |
| history lane 5 on surface | `--k-lane-5` | `--k-bg-surface` | 3:1 | #b8321f on #fcfcfd — 5.83:1 | #f0796f on #1c2027 — 5.97:1 |
| history lane 6 on surface | `--k-lane-6` | `--k-bg-surface` | 3:1 | #0e7490 on #fcfcfd — 5.23:1 | #67c8d8 on #1c2027 — 8.43:1 |
| disabled label on bg-canvas | `--k-disabled-text` | `--k-bg-canvas` | 3:1 | #7e8796 on #f3f4f6 — 3.29:1 | #6f7887 on #15181d — 3.99:1 |
| disabled label on bg-surface | `--k-disabled-text` | `--k-bg-surface` | 3:1 | #7e8796 on #fcfcfd — 3.54:1 | #6f7887 on #1c2027 — 3.67:1 |
| disabled label on bg-subtle | `--k-disabled-text` | `--k-bg-subtle` | 3:1 | #7e8796 on #e9ebef — 3.04:1 | #6f7887 on #252a33 — 3.23:1 |
| set disabled control mark | `--k-disabled-bg` | `--k-disabled-fill` | 3:1 | #e9ebef on #7e8796 — 3.04:1 | #252a33 on #6f7887 — 3.23:1 |
| separator on bg-canvas | `--k-border` | `--k-bg-canvas` | decorative | #d5d9e0 on #f3f4f6 — 1.29:1 | #343a46 on #15181d — 1.56:1 |
| separator on bg-surface | `--k-border` | `--k-bg-surface` | decorative | #d5d9e0 on #fcfcfd — 1.38:1 | #343a46 on #1c2027 — 1.43:1 |

## UI actions
Every user-triggered write in `layers/admin` — save, publish, delete, discard, bulk status, media
folder and upload work, the system-screen operations — is a declared step sequence run by the small
runner in `layers/core/app/utils/actions.ts`, mirroring the backend's `definePipeline({ name, steps })`.
Components own UI state (dialog flags, selections, busy refs, queues) and call `runAction`; the action
owns the order of guard, validation, request, rebaseline, toast and navigation.

### Actions vs loads
An **action** is a user action: something a person triggers that writes, navigates, guards against
unsaved changes, confirms through a dialog, or reports through a toast or an inline error. Those go
through `runAction` and named steps. A **load** is data a screen fetches to render itself — on mount,
on opening a viewer, on switching a tab. Loads stay in the component or composable that owns the data
and call the api client directly; `useEditForm.loadDelivery` and `SystemReferences.vue`'s two
broken-list fetches are the reference examples. The reason: a load has no guard, no dialog, no toast,
no error mapping and no navigation — the runner's whole surface would be ceremony around a single
`await`, and its failures are handled by the screen that renders the data, typically by showing an
empty or error state.

`SystemImages.vue` follows the same split: registering, syncing, pruning image sizes and retrying the
variants that gave up are actions (`imagesRegisterAndSync`, `previewPrune`, `prune`,
`imagesRetryFailed`); polling `GET /admin/images/status` for job progress
is a load, and stays a plain `setInterval`/`clearInterval` in the component rather than a repeated
`runAction` call — the runner (`layers/core/app/utils/actions.ts`) has no cancellation, it only ever
runs a step sequence to completion, so a poll loop that needs to stop when the tab unmounts has to live
outside it.

### The runner
`layers/core/app/utils/actions.ts` exports four things, auto-imported app-wide:

| export | what it does |
|---|---|
| `defineStep(name, run)` | One named step. `run` receives the context and may be async. |
| `defineAction({ name, steps, always? })` | Validates the definition (non-empty name, at least one step, every step named) and returns it. |
| `runAction(action, input, options?)` | Runs it, returning `{ ok: true, result? }` or `{ ok: false, error, meta? }`. `options.rethrow` (default `import.meta.dev`) picks dev or production behaviour for an unexpected throw — see below. |
| `setActionDebug(enabled)` | Turns per-step logging on. |

The context a step sees is `{ input, result?, fail(message, meta?), done(result?) }`; calling either ends
the step, and the runner turns the outcome into an `ActionResult`. `ctx.result` starts `undefined`; the
first step of an action that carries a result seeds it, and later steps read and extend it. A step that
throws anything else is a bug, not a designed failure, so the runner never disguises it as one: it is
always logged with `console.error`, and then, in dev (`import.meta.dev`, overridable through `runAction`'s
third argument so tests don't have to stub a global), rethrown — the exception surfaces as an unhandled
rejection instead of a toast, the same as any other uncaught bug. In production it becomes
`{ ok: false, error, meta: { action, step, unexpected: true, errorId } }` instead, where `errorId` is a fresh
id of twelve hex digits that the `console.error` line names too.

`always` steps run after the main loop in **every** outcome — a clean pass, `ctx.done`, `ctx.fail` and
an unexpected throw — and cannot change the action's result. They are how a `try/finally` is expressed:
the flags a run switched on (`form.saving`, `ops.busy`) and the refreshes that must happen even after a
failed write go there. The same dev/production split applies to an `always` step's own unexpected throw,
except every remaining `always` step still runs first — cleanup is never skipped.

`runtimeConfig.public.kestrelDebugActions` (set it from a consumer's `nuxt.config.ts` or
`NUXT_PUBLIC_KESTREL_DEBUG_ACTIONS`) makes `plugins/actions-debug.client.ts` call `setActionDebug(true)`,
which logs one `console.debug` line per step with the action name, the step name, the outcome and the
duration in milliseconds.

### Dependency injection
A step never reaches for a composable. Every collaborator arrives as a field of `ctx.input`, typed in
`layers/admin/app/actions/types.ts`:

| port | stands for |
|---|---|
| `ActionDeps` (`api`, `t`, `toast`, `capabilities`, optional `lang`) | `useAdminApi()`, `useT().t`, `useToast()`, `useCapabilities()`, `() => useT().lang.value` (read when a message is built, so it follows a language switch), built together by `useActionDeps()`. `api` takes an `ApiRoute` (`{ method, path }`) from `capabilities.route(pipeline, params?)`/`.pipelineRoute(name, params?)`/`.verbRoute(collection, verb, params?)`, never a path literal. Actions that talk to the backend take `WithDeps`. |
| `EditFormPort` | The editor form's whole state surface — field keys, dirty keys, request body, block tree, errors, the expired-session notice (`setSessionExpired`, and `sessionExpired()`, which answers false once the editor was left for the sign-in page), saving flag, `validateAll` / `validateBlocks`, `applySaved`, `setDelivery`, `revealError`. Built by `useEditForm`. |
| `BusyPort` (`setBusy`, `busy`, `setError?`) | A screen's busy flag, with a reader so `ops.busy:off` only clears what its own run turned on, plus an optional inline error line. The error, like `EditFormPort.setFormError` and every message of the `ToastPort` (`success`, `error`, `info` and `warning`), takes a `DisplayText`: a plain string, or the parts `failureDisplay` gives, whose technical segments `KestrelUiMessageLines` sets apart. |
| `NavigatePort` | `navigateTo(path)` or `router.replace({ query })`, chosen by the `Destination` union the step hands it. |
| `ConfirmPort` | Takes a `Question` (title, text or a warning of paragraphs and lists, and the words of the two buttons) and resolves to whether it was confirmed. The pages pass `confirmDiscard` from `useUnsavedGuard` around the shared dialog of `useConfirmQuestion`, which asks only while something is unsaved. |
| `RefreshPort` | Whatever the screen does to refetch (`list.refresh` / `data.reload`). |

A step takes its collaborators as input, never a composable, so it is testable without Nuxt. Inside
`layers/admin/app/actions/**`, imports from `#kestrel/*` must be `import type` only, and runtime imports
use `#kestrel-core/...` instead — a relative path that walks into another layer is a lint error
(`kestrel/layer-boundaries`).

One relative import does pull a `#kestrel-admin/*` module at runtime (`../../utils/edit-form` imports
`#kestrel-admin/utils/field-empty`), so only the `admin` project (`layers/admin/**/*.test.ts`) carries the
`#kestrel-admin/` → `layers/admin/app/` alias; both projects resolve `#kestrel-core/` and `#kestrel/cast`.

A third project, `components`, covers what `admin` and `rest` cannot: `.vue` files, and browser-only
code such as DOMPurify. It runs `environment: "nuxt"` (`@nuxt/test-utils/config`'s `defineVitestProject`,
`environmentOptions.nuxt.rootDir` pointing at `playground`), which boots the real playground Nuxt app
once per run and mounts components with `mountSuspended` (`@nuxt/test-utils/runtime`) under jsdom
(`environmentOptions.nuxt.domEnvironment`) — layer aliases and Nuxt auto-imports resolve exactly as they
do in the app, so a component test needs no hand-rolled stubs beyond `registerEndpoint` for `/api/*` calls
and `vi.mock` for an explicit module import. Its `include` is `layers/**/*.dom.test.ts`; `admin` and
`rest` exclude that pattern, so a component is never picked up twice. Write a `*.dom.test.ts` next to a
component when its behavior needs rendering, DOM interaction (click, keyboard, form submit) or a browser
API (DOMPurify's `window`, focus) that a plain-node `*.test.ts` cannot exercise; keep composables and
utilities that take their dependencies as plain arguments in the fast node-environment `admin`/`rest`
projects.

### Step names
Steps live in `layers/admin/app/actions/steps/`. Each is either a plain step or a factory that takes
declarative configuration — plain strings and pure functions of `ctx` — and returns one. A factory never
receives a component, a composable, a ref or a reactive object.

Every step in `actions/**` is declared with `defineUiStep(name, run)` (`layers/admin/app/actions/define.ts`),
a thin wrapper over the core `defineStep`. Step names are a checked union (`UiStepName`, from
`layers/admin/app/actions/step-names.ts`'s `uiStepNames`), so a misspelling is a `tsc` error, not a
runtime surprise; `actions/step-names.test.ts` fails if a registered name is missing from that union or a
listed name is never registered.

| step | file | what it does |
|---|---|---|
| `guard.unsaved` | `steps/guard.ts` | Awaits `confirm(changesQuestion(t))` and fails when the person declines. |
| `guard.bypass` | `steps/guard.ts` | Calls `bypassGuard()`, the page's own skip flag for the router guard. |
| `guard.selection` | `steps/guard.ts` | Fails on an empty selection. |
| `delete.offline` | `shared.ts` | Adds to the report what the delete takes off the public site. With a publishing step: reads each entry that can be deleted (`readAny`, every language with a state of its own, except the shown one where the view already shows it as public). Without one, for a collection with `previewPath`: every entry with an address, read from `tree` where there is one. An entry that cannot be read is counted as unknown. |
| `delete.copies` | `shared.ts` | Adds to the report how many of the entries that go have a working copy in any language. Each language is one read of `listWorkingCopies` when the step runs. Where a read fails, the entries without a known copy count as unknown; for the language the view shows, the copies it knows still count. `shownCopy` says whether that language has one, also for an entry that stays. |
| `guard.tab` | `steps/guard.ts` | Fails on an unknown tab id or the already-active tab. |
| `guard.status` | `steps/guard.ts` | Fails while a save runs, without a status field, or when the record already has that status. |
| `guard.removal` | `steps/guard.ts` | Asks through `form.confirmRemoval` before a write that takes stored content out which the person editing did not remove, such as a table a rich text field cannot keep; asks nothing when there is none, or when the same loss of a text was confirmed before a save that then failed. A yes about stored parts without a field covers these parts and this save only: the step notes them in the outcome of the save (`agreed`), and nothing leaves the form before the server has stored it. A stored repeater row is found again by the key the form gives it, or by its words after a value from outside, such as an undo or a restored draft, replaced the rows (`rowHeirs`, `utils/row-pairs.ts`). The step passes on whether the write publishes, for the words of the question, and `utils/stored-version.ts` reads the newest version before the question promises that the content can be restored; the form counts as `saving` meanwhile, its fields stay editable, and an answer that takes too long leaves the promise out. A no fails the action with `meta.declined`, which is no refusal: no notice, no toast, the full screen stays. |
| `dialog.confirm` | `steps/guard.ts` | Fails when the dialog's already-collected answer is false. It does not open anything. |
| `guard.anySucceeded` | `steps/guard.ts` | Fails a per-item batch only when *nothing* in it succeeded, writing the batch's last failure, named by the record's title, as the inline error (as a warning for an answered 4xx refusal); shared by `deleteRecord` and `bulkDelete`. |
| `api.write` | `steps/api.ts` | The one document write of the editor. Collects an `ApiError` into `ctx.result.failure` instead of throwing. It agrees to delete stored parts without a field only after a yes in the same save, and only with the number of parts that question named (`form.agreedNumber`); where the write deletes others, it sends no number, the server refuses it, and the step asks with the parts the server counted (`form.agreeToDelete`) and sends the write again. `utils/lost-parts.ts` names those the form does not know by the place the server gives, and keeps a field too large to look into (`kind: "value"`) apart from them. A no ends the save like one at `guard.removal`. |
| `api.request` | `steps/api.ts` | One arbitrary request, with `onSuccess` and an optional `onError`; without `onError` the `ApiError` propagates. |
| `api.each` | `steps/api.ts` | One request per id, sequentially, with policy `'continue'` or `'stop'`, a per-item error hook and one report at the end. `stops` ends a run that goes on otherwise; the report then names the items `left`. |
| `media.each:move` | `actions/media-move.ts` | The `api.each` factory for `moveItems`: goes on after a refused item and stops where every request would fail (`stopsRun`). |
| `media.each:files` / `media.each:folders` | `actions/media.ts` | The `api.each` factory under batch-specific names, so `deleteItems`'s file batch and its later folder batch log as distinct steps. |
| `references.precheck` | `steps/api.ts` | `GET /admin/references/to/{target}?ids=` in blocks of 200 ids (one `.../{id}` per id without that route): the referrers and the `refusals` of each id, to say before a delete what cannot go. |
| `media.precheck` | `actions/mediaPrecheck.ts` | The files below the folders being removed and, for `listFolders`, the paths of all folders, then their referrers and those of the files, 200 ids per `mediaReferrersMany` request (one request per id without it); keeps the referrers per file and whether the lookup finished. |
| `media.trash` / `media.restore` / `media.purge` / `media.emptyTrash` | `actions/mediaTrash.ts` | One request per block of at most 200 ids (one per folder for `media.trash`); collects `ids`, `skipped` and `renamed` from the answers and every id of a failed block, stops between blocks once the input's `signal` aborts and reports each block to `onProgress`. |
| `form.reset` | `steps/form.ts` | Seeds `ctx.result` and clears form, field and row errors. |
| `form.validate` | `steps/form.ts` | Runs client field validation and, only if that passes, client block validation. An empty required field of an existing entry is a gap and no refusal while the save does not go live (see [field types](field-types.md)). |
| `form.setStatus` | `steps/form.ts` | Writes the requested status into the form before the save, through `form.writeField` where the form has it, so the change leaves no undo entry that could stage it again. |
| `form.restoreStatus` | `steps/form.ts` | In `always` of `setStatus`: when nothing was saved, puts the status the form held before (`previousStatus`) back through `form.writeField`, without an undo entry, so the next save does not send the status that failed, and leads the form notice with what failed and whether the entry is still live (`editor.publishFailedLead`, `editor.unpublishFailedLead`, `editor.statusFailedLead`), its error id kept. Skipped when `guard.status` stopped the action and while a conflict dialog holds the change as a version to choose. |
| `form.saving` | `steps/form.ts` | `form.saving:on` / `form.saving:off` around the request. |
| `form.rebaseline` | `steps/form.ts` | Hands the saved document to `applySaved`. |
| `form.corrected` | `steps/form.ts` | Shows what the server corrected in the saved values, from `_corrected` of the answer, above the fields with a way to each; a new entry, whose page opens next, says it in a toast. `api.write` takes the member out of the document, so no form holds it. |
| `form.rebase` | `steps/rebase.ts` | After a write refused as stale (`409` with `details.reason: "stale"`) or a `404` on an update, reads the record again and carries the form's own edits over onto it; see "Saving a record changed meanwhile" below. It asks as `guard.removal` does before the write takes out what the other change stored, and a no ends the save the same way. |
| `form.mapErrors` | `steps/form.ts` | Turns the collected failure into a block, row, field or form error; an expired session (`UNAUTHENTICATED`) sets the expired-session notice instead and leaves the form error empty, and any other outcome clears that notice. |
| `form.revealError` | `steps/form.ts` | Leaves a notice that links to places to the editor, which goes to the first of them: it shows the block (on a phone its fields), opens the rows around the field, focuses it and scrolls it, with its message, above any toast (`utils/go-to-place.ts`, `utils/reveal-above-toasts.ts`). Without a link it selects the first flagged block, and the editor focuses the first invalid input. |
| `form.outcome` | `steps/form.ts` | Converts a collected failure into `ctx.fail`. |
| `toast.success` | `steps/notify.ts` | One success toast, skipped when the picker returns `null`. |
| `toast.error` | `steps/notify.ts` | One error toast, from a raw message or a translation key (`message || t(key)`). |
| `toast.summary` | `steps/notify.ts` | One success toast for a per-item loop, only when nothing failed. |
| `ops.busy` | `steps/notify.ts` | `ops.busy:on` / `ops.busy:off`; the `:on` variant also clears the inline error, `:off` only fires while `busy()` is still true. |
| `toast.partialFailure` | `steps/notify.ts` | After a delete that partly succeeded: one toast for the last failed record, named by its title and followed by how many of the records were deleted; records the refused view reports (`details.referrers`) are left out. |
| `toast.statusOutcome` | `actions/list.ts` | One toast for the failed items of `bulkSetStatus`: how many changed and how many did not, then each reason (`itemReason`) after the titles of its entries, at most three named; a warning when every failure is a 4xx refusal, else an error with the error id. With `inline` it toasts nothing, since the dialog lists the failed entries with their reasons and error ids. One stale entry (`list.statusStale`) among refusals only gets an "Open entry" button through `ToastPort.warningWithAction` and the input `open`. |
| `route.navigate` | `steps/route.ts` | Awaits the `NavigatePort` with a path or a query destination. |
| `list.refresh` | `steps/route.ts` | Awaits the `RefreshPort`. |
| `data.reload` | `steps/route.ts` | The same factory under the name the media and system screens use. |
| `data.reload:media` | `steps/route.ts` | A reload that only fires when there is something to show: for `deleteItems` when it had files or folders, once after both batches; for `renameMedia` after a success; for `moveItems` when at least one request was answered for its own item. |
| `guard.filesDeleted` / `guard.foldersDeleted` | `actions/media.ts` | Fails `deleteItems`'s main sequence when the file batch, respectively the folder batch, reported any failure. |
| `media.rename` | `actions/media.ts` | The one write of `renameMedia`: a file or a folder rename. |
| `upload.begin` / `upload.request` / `upload.settle` | `actions/media.ts` | Marks the queued item `'uploading'` (`progress` 0) and clears an earlier attempt's message and code; sends the multipart POST through the injected `useUploadTransport` transport with the caller's abort signal and a timeout from `uploadTimeoutMs()`, updating `progress` from its callback and switching to `'processing'` at 100% until the response arrives. A failure sets `'failed'`, the error code and a translated message: `media.upload.sessionExpired` for a 401, the refused content type or the file size and limit for a 415 or 413, the kestrel message without its `<module>/<name>:` prefix otherwise, and the note that the request did not reach the server for an answer that did not come from kestrel, without the error id, which the row shows on its copy button; an abort sets `'cancelled'`. Then seeds `ctx.result` with the item. |
| `user.validate` | `actions/system.ts` | Field validation before the request; declared separately, under the same name, in `userCreate` (username + password) and `userUpdate` (username, plus the password only when one was typed). |
| `user.patch` / `user.active` / `user.password` | `actions/system.ts` | The three halves of `userUpdate`: `PATCH /users/{id}` with only the changed fields, `POST /users/{id}/deactivate` or `/activate`, `PUT /users/{id}/password`. Each is a no-op when its part did not change, and each maps the failure through `utils/user-errors.ts` into the inline error. |
| `user.delete` | `actions/system.ts` | `DELETE /users/{id}`, with the same error mapping. |
| `delivery.snapshot` | `steps/delivery.ts` | Before the write of a published collection, reads the edited locale's entry of the publish status, for two seconds at most, so that the follow of the save can tell what changed; without an answer the entry the editor had loaded stands in. |
| `delivery.refresh` | `steps/delivery.ts` | When the caller has the collection's `publishStatus` capability, reloads `GET /admin/publish-status/{collection}/{id}` after a successful save, so the live lamp reflects the authoritative per-locale state in both delivery modes. A read that fails is its own state: the head says the delivery is unknown, with the cause and a retry, and the editor reads again in the background, slower each time and then once a minute. After 401 or 403 nothing more is requested, the follow of a save included. A render failure read before stays shown beside the failed read. The published badge is green, and the link to the page offered, only while the last read was answered and finds the page online. When the queue still owes the save's own delivery `form.trackDelivery` shows it as waiting (a save that leaves the locale unpublished only when that locale had a delivered entry, until the entry is a draft) and reloads by the waiting rule of `delivery-static`: rendered once the entry's `sourceUpdatedAt` is at least the save's `updatedAt` and it is not `stale`; failed (`staleFailed`, or `error` and not `stale`) or not published (`draft`) only when the entry changed since `delivery.snapshot`; otherwise it keeps waiting, and after the time limit says it is overdue. A failed render with attempts left (`stale`, not `staleFailed`, `error` or a `staleError`) written since the save is shown as failed and tried again, with one toast that names the cause and what visitors see; it is followed on and never turns overdue. |
| `delivery.toast` | `steps/delivery.ts` | For a collection the schema reports as `published` (independent of the caller's own access), toasts when the write response's `_events.status` is `"error"` or `"pending"`, naming the retry route for the active delivery mode. |
| `delivery.deleteToast` | `actions/editor.ts` | For a collection the schema reports as `published`, toasts that the record was deleted but is still online when `_events.status` of the delete response is `"error"`. |
| `api.request:register` | `actions/system.ts` | Inline step (not the `api.request` factory): a no-op when the declared size list is empty, otherwise `PUT /admin/images/sizes`; a 409 (name collision with a `source: "config"` size) returns silently, the same as the empty-list case — nothing is written to `ctx.result` either way. Used by `imagesRegisterAndSync`. |
| `api.request:sync` | `actions/system.ts` | The `api.request` factory under this name — the sync half of `imagesRegisterAndSync`, run after `api.request:register`. Named separately so the two requests of one action log as distinct steps, the same convention as `media.each:files`/`media.each:folders`. |

A write that is no save follows the same way (`followWrite`): a workflow step and an applied working copy (`snapshotDelivery` before, `followDelivery` with the answer after), and a restored version (`followReload`) or a change another tab or a schedule made (`useEditFormFreshness`'s `changed`), which judge by the entry the editor had loaded. No status read is waited for longer than two seconds, and discarding a working copy is not followed.

`api.write` picks its request from the form's mode and id: `PUT /{collection}` in single mode,
`POST /{collection}` for a new record, `PATCH /{collection}/{id}` for an existing one. Only the `PATCH`
sends a partial body — the dirty keys; the other two send every field key. The `PUT` and the `PATCH`
carry `?expectedUpdatedAt=` with the `updatedAt` of the record as the form last read or saved it
(`form.expectedUpdatedAt()`), and the `PUT` of a single type never stored carries `0` (`NEVER_STORED`), so a second
editor who opened it before the first save meets the conflict instead of replacing it; the `POST` carries none. The
preset refuses a write without the parameter (`lastWriteWins` in `docs/consuming-kestrel-web.md`). The response **is** the saved
document; `api.write` reads its `_events` member (added by `events.relay`, absent for a pipeline with no
subscriber) into the outcome's `events` field and leaves everything else of the response on `record`
untouched — a document with extra sibling members (`_locales`, `_translations`, or `PUT /redirects`'s
`redirects` field) passes through exactly as before.

#### Saving a record changed meanwhile

Every write of an open record sends the record's `updatedAt` as `?expectedUpdatedAt=`
(`withExpectedUpdatedAt` in `utils/save-conflict.ts`): `api.write`, `restoreRevision` and
`deleteRecord` and `deleteTranslation`; `bulkSetStatus` and `bulkDelete` send the `updatedAt` each entry was listed with (`updatedAtOf`, from
`useListSelection`, also for a chosen entry the page does not show), and an entry saved
elsewhere since reads `list.statusStale` as its reason. An entry whose listed `updatedAt` is unknown is never sent
without it: `apiEach`'s `refuse` fails it as `versionUnknown` (`list.statusVersionUnknown`), as a refusal. Kestrel answers a write whose token no longer matches with `409` and
`details: { reason: "stale", updatedAt }`, and an update of a deleted record with `404`. `updatedAt`
belongs to the whole record, so a save in another language or of another field makes the token stale
too; that is why the editor never stops at the `409` alone:

1. `form.rebase` reads the record again (`form.readStored()`, the editor's own read pipeline in the
   language being edited) and compares, field by field, the form's values, the values it was read with
   and the values stored now (`planRebase`). The block aliases are compared for the edited language only.
2. When no field was changed on both sides to different values, the form takes the stored record as its
   new baseline, puts its own edits back (`form.rebaseOnto`) and sends the write again with the new
   token, at most twice (`MAX_REBASES`); the success toast says that changes stored meanwhile were kept.
   A single type is covered too: its `PUT` replaces the whole language, but after the rebase every field
   the form did not change carries the stored value.
3. When a field other than the blocks was changed on both sides, `EditorConflictDialog.vue` shows the
   stored and the own value of each such field (`conflictValuePair`: long texts from where they part, how
   many entries of a list differ with both versions of each of the first five, by the labels of the sub-fields
   the field serves, or which parts of an object differ) and saves only after a choice per field. What is stored
   without a field and the form does not hold stands in a line of its own.
   The workflow status is never carried over unasked: it joins these fields when the stored status of the
   edited language changed meanwhile and the form holds another one, and when `setStatus` publishes while
   other fields of that language were stored meanwhile, which the person publishing has not seen
   (`planRebase` returns `status`, a `StatusConflict`; `form.rebase` passes `publishing`).
   `EditorConflictStatus.vue` then says what happened (published or taken back meanwhile, or, for a
   publish, which fields stored meanwhile go live with it), names the stored status and the form's (the one it
   was opened with, unless the person editing chose another), and says what each does: stays live, goes live,
   takes the entry offline or stays offline. Keeping on editing from such a dialog puts the status the form
   held before the publish back; loading the stored version takes the stored status.
   Keeping on editing from any overlap leaves the form on the version it was read from: the notice "Changed
   meanwhile" (`EditorStoredChange.vue`) offers to load the stored version, and the save state in the header
   reads "Older version" (`behind` on the editor) beside the save button until the form holds the stored version.
4. When the blocks or their aliases were changed on both sides, `mergeBlockTrees` (`utils/block-merge.ts`)
   merges them by block id. A block counts as changed when its type, props, hidden state or alias in the
   edited language differ from the baseline; the blocks in its slots are blocks of their own. An empty prop
   counts as not stored, unless its field has a `default`: the default applies only while the prop is not
   stored, so emptying the prop is a change (`comparableProps`). A block changed on one side takes that
   side's version; one changed on both sides is listed in the dialog with a choice of the whole block, unless
   both versions show the same. A block deleted on one side and changed or moved into another container on the
   other stays, and so does any container it sits in; the dialog marks each such block, saves on "Apply and save"
   without a further choice, and after the save the block tree marks them, and the inspector of a selected one
   says why, until the next save. The dialog names a block like the block tree, with its place among its
   siblings and, inside a slot, its parent block and slot. The order
   comes from the side that moved blocks; blocks added on the other side go after the block they followed
   there. With no other overlap and no marked block the merge is saved without a dialog.
5. When a block lacks an id, an id occurs twice, both sides moved blocks differently, both sides added a
   block with the same id, both sides added or kept a block at the same place, or a block holding slots has
   another type in one version, nothing is merged and
   nothing is saved. The dialog offers to load the stored version of the overlapping fields, keeping the
   form's other edits and the given-up own values as the browser draft (`useEditDraft.keep`, offered at once
   above the form); to save the own version over the stored one (`ownVersionOver`) after saying what it
   replaces and whether the version history keeps it; or to keep editing. The dialog stays open, and cannot
   be closed, until its save returns.
6. When the record no longer exists, the dialog offers to create it again from the form (`POST` for a
   multi type, `PUT` without token for a single type) and never discards the form. Until the record is
   created again, the save button in the header of a record or a single type reads "Create again" and does
   the same, and delete and publish are off. Without the collection's `create` (or, for a single type, `set`)
   verb the dialog only says the record is gone, and saving stays off.

Expected refusals (overlap, deleted, still stale after the last rebase) show as a warning, not as an error.

`restoreRevision` and `deleteTranslation` do not rebase: a stale answer says the record was stored
meanwhile and asks the editor to check it again. The editor also checks on its own whenever its tab
becomes visible (`useEditFormFreshness`), and after such a stale answer: a form without edits loads the
stored record and says so; a form with edits keeps them and offers to load the stored record when a field
it was read with differs. When no such field differs (another language or a field set to the value it
already had was saved), the form takes the stored `updatedAt` as its token, so the next restore or
translation removal is not refused again.

The texts of a file (alternative text, title, description) follow the same way through `useMediaTextSave()`,
which the detail column and the file dialog of the media library share. A save sends the `updatedAt` the texts
were read with, not the one a reload of the listing brought meanwhile (`followStored`, `metaOf`); where a new
name or the origin of the file goes first, that write carries it too and the texts take the version it answers.
On a stale `409` the texts are read again in the edited language and compared with `planRebase`: a new name,
folder, file or other text goes through without a question, at most `MAX_REBASES` times; a text both sides
changed opens `EditorConflictDialog` through `MediaTextConflict.vue`. A name or origin of the same save is not
stored while the texts were already changed when it was sent; where they change between its write and the write
of the texts, it is stored and only the texts are in question. The column and the dialog share one
`useMediaTextSave()`, which asks one question after the other. A deleted file opens the same dialog; the input
stays in fields that can only be read and copied, next to a message with cause and fix, and nothing that needs
the file is offered. A save whose view was left asks nobody and shows no error inline: `useLeftInputToast()` names
the file and the cause in a toast without a timeout and copies every unsaved field with its label, the name and the
origin of the same save included, or lists them when the browser refuses the clipboard. A view counts as left from the navigation that leaves it, not only once it is unmounted, so an answer
that arrives while the next page loads is not lost. A role whose field grant
for media leaves out `updatedAt` finds the texts locked, with the reason at the fields (`MediaVersionLocked.vue`).

These writes carry no token:

- `bulkSetStatus` sends a status-only `PATCH` per selected record from the list, which holds no form whose
  edits could be lost; an editor open on one of these records gets the `409` on its next save and rebases
  onto the new status.
- Creating a record again after it was deleted: a `POST` for a multi type, a `PUT` for a single type.
- Duplicating a record, which creates a new one with a `POST`.
- The first `PUT` of a single type that was never stored, because kestrel has no precondition for "not stored
  yet": two editors storing it for the first time at the same moment are not detected, and the later write wins.

### Actions
| action | file | steps | called from |
|---|---|---|---|
| `saveRecord` | `actions/editor.ts` | `form.reset`, `form.validate`, `guard.removal`, `form.saving:on`, `delivery.snapshot`, `api.write`, `form.rebase`, `delivery.refresh`, `delivery.toast`, `form.rebaseline`, `form.corrected`, `form.mapErrors`, `form.outcome`, `toast.success`; always `form.saving:off`, `form.revealError`, `toast.error` | `useEditForm.submit` |
| `setStatus` | `actions/editor.ts` | `guard.status`, `form.setStatus`, then `saveRecord`'s steps; always `form.restoreStatus`, then `saveRecord`'s | `useEditForm.setStatus`, reached from `CollectionEditor.vue` |
| `discardRecord` | `actions/editor.ts` | `guard.unsaved`, `route.navigate` | `pages/admin/[collection]/[id].vue` cancel |
| `leaveEditor` | `actions/editor.ts` | `guard.bypass`, `route.navigate` | the post-create redirect in `pages/admin/[collection]/[id].vue` |
| `previewDeleteRecord` | `actions/editor.ts` | `guard.selection`, `references.precheck`, `delete.offline`, `delete.copies` | the delete dialog of `pages/admin/[collection]/[id].vue` |
| `deleteRecord` | `actions/editor.ts` | `dialog.confirm`, `ops.busy:on`, `api.each` (`DELETE /{collection}/{id}?expectedUpdatedAt=`; a stale 409 keeps the record and asks the editor to check it again), `delivery.deleteToast`, `guard.anySucceeded`, `toast.partialFailure`, `guard.bypass`, `route.navigate`, `toast.success`; always `ops.busy:off` | the delete dialog's confirm |
| `deleteTranslation` | `actions/editor.ts` | `dialog.confirm`, `ops.busy:on`, `api.request` (`DELETE /{collection}/{id}/translations/{locale}?expectedUpdatedAt=`; a stale 409 shows a warning in the dialog and asks the editor to check the record again; any other 409 — last remaining translation — toasts the backend message and fails), `guard.bypass`, `route.navigate`, `toast.success`; always `ops.busy:off` | the delete dialog's "delete only this translation" confirm |
| `copyTranslation` | `actions/editor.ts` | `dialog.confirm` (only required when the form is dirty — the caller passes `confirmed`), `api.request` (`GET /admin/{collection}/{id}?locale={source}`; on success runs `translationSourceValues` and writes each entry through `form.setField`; toasts and fails on error), `toast.success` | `useEditForm.copyTranslation`, from `TranslationCopyBanner.vue`'s copy button |
| `switchSystemTab` | `actions/editor.ts` | `guard.tab`, `guard.unsaved`, `route.navigate` | `pages/admin/system.vue::setTab` |
| `bulkSetStatus` | `actions/list.ts` | `guard.selection`, `dialog.confirm` (publishing passes only with `confirmed`; taking entries back needs none), `ops.busy:on`, `api.each` (`PATCH /{collection}/{id}?expectedUpdatedAt=` with the listed `updatedAt` of each entry; none sent without it), `toast.statusOutcome`, `toast.summary` (the number that changed, without failures and not under `inline`, where `useListBatchActions` reports the total once the dialog closes), `list.refresh`; always `ops.busy:off` | `useListBatchActions.setStatus` (taking back) and `confirmPublish`, after `CollectionPublishDialog.vue` listed the selected entries with their last change; the dialog stays open when an entry did not go live and lists only those, with `publishFailures` beside them and `publishDone` counted, and a second `confirmPublish` retries only the entries that were not refused. A publish sends the `updatedAt` each entry had when the dialog opened (`publishUpdatedAt`), on a retry too, never one re-read after `list.refresh` |
| `previewBulkDelete` | `actions/list.ts` | `guard.selection`, `references.precheck`, `delete.offline`, `delete.copies` | `useListBatchActions.askDelete` |
| `bulkDelete` | `actions/list.ts` | `dialog.confirm`, `ops.busy:on`, `api.each` (`DELETE /{collection}/{id}?expectedUpdatedAt=` with the listed `updatedAt` of each entry), `guard.anySucceeded`, `toast.partialFailure`, `list.refresh`, `toast.success` (the guard and the toasts not under `inline`, where `CollectionDeleteDialog.vue` lists the failed entries); always `ops.busy:off` | `useListDelete`, through `useListBatchActions.confirmDelete` |
| `createFolder` | `actions/media.ts` | `ops.busy:on`, `api.request`, `data.reload`; always `ops.busy:off` | `MediaLibrary.vue`, new folder and drop |
| `renameMedia` | `actions/media.ts` | `ops.busy:on`, `media.rename`; always `data.reload:media`, `ops.busy:off` | `useMediaRename` and `useMediaDetail` |
| `moveItems` | `actions/media-move.ts` | `ops.busy:on`, `media.each:move`; always `data.reload:media`, `ops.busy:off` | `useMediaMove`, drag-and-drop; what failed or was left goes to `KestrelMediaMoveDialog` |
| `deleteItems` | `actions/media.ts` | `dialog.confirm`, `ops.busy:on`, `media.each:files` and `media.each:folders` (both try every item and hand the per-item report to the input's `report`), `data.reload:media`, `guard.filesDeleted`, `guard.foldersDeleted`, `toast.success`; always `ops.busy:off` | `useMediaBulkActions`, final delete without the trash |
| `previewDeleteItems` | `actions/mediaPrecheck.ts` | `media.precheck` | `useMediaBulkActions`, before a move to the trash or a final delete |
| `trashItems` | `actions/mediaTrash.ts` | `media.trash`, `data.reload` | `useMediaBulkActions` |
| `restoreItems` | `actions/mediaTrash.ts` | `media.restore`, `data.reload` | the undo toast and `MediaTrash.vue` |
| `purgeItems` | `actions/mediaTrash.ts` | `media.purge`, `data.reload` | `MediaTrash.vue`, "Delete permanently" |
| `emptyTrash` | `actions/mediaTrash.ts` | `media.emptyTrash`, `data.reload` | `MediaTrash.vue`, "Empty trash" |
| `upload` | `actions/media.ts` | `upload.begin`, `api.request`, `upload.settle` | `useMediaUpload`, once per queued file |
| `setMediaMeta` | `actions/media.ts` | `ops.busy:on`, `api.request` (`PATCH /media/{id}?expectedUpdatedAt=`; inline error only on failure, none for a stale `409` or a `404`, which `lostVersion` hands to the caller; no toast either way), `data.reload`; always `ops.busy:off` | `MediaLibrary.vue`, media viewer save |
| `setMediaProvenance` | `actions/media.ts` | `ops.busy:on`, `api.request` (with `expectedUpdatedAt` as `setMediaMeta`; inline error only on failure, no toast either way), `data.reload`; always `ops.busy:off` | `MediaLibrary.vue`, media viewer save |
| `publishAll` | `actions/system.ts` | `ops.busy:on`, `api.request` (toasts and fails on error; toasts how many pages it queued); always `ops.busy:off` | `SystemDeliveryStale.vue` |
| `retryStale` | `actions/system.ts` | `ops.busy:on`, `api.request` (toasts and fails on error; toasts how many pages it queued again); always `ops.busy:off` | `SystemDeliveryStale.vue` |
| `rerenderRecord` | `actions/system.ts` | `ops.busy:on`, `api.request` (the collection's `rerender` verb; toasts and fails on error, and says nothing of the render, whose outcome `form.followRetry` reads from the delivery status); always `ops.busy:off` | `DeliveryRetry.vue`, in the editor's status and at a block a new attempt can pass |
| `exportMedia` | `actions/system.ts` | `ops.busy:on`, `api.request` (toasts and fails on error; toasts on success); always `ops.busy:off` | `SystemDelivery.vue` |
| `replicationSnapshot` | `actions/system.ts` | `ops.busy:on`, `api.request` (toasts on success; on error toasts unless the status is 404 — then calls `onNotFound` instead — and always fails), `data.reload`; always `ops.busy:off` | `SystemReplication.vue` |
| `replicationRestore` | `actions/system.ts` | `dialog.confirm` (passes only with `confirmed` and a target), `ops.busy:on`, `api.request` (no success toast; toasts and fails on error), `data.reload`; always `ops.busy:off` | `SystemReplication.vue`, confirm dialog for a listed point and for an entered time |
| `migrationsDryRun` | `actions/system.ts` | `ops.busy:on`, `api.request` (`POST /admin/migrations/apply` with `{ dry: true }`; toasts and fails on error); always `ops.busy:off` | `SystemMigrations.vue`, "Dry run" button |
| `migrationsApply` | `actions/system.ts` | `dialog.confirm`, `ops.busy:on`, `api.request` (`POST /admin/migrations/apply` with `{ dry: false }`; toasts the applied count on success; toasts and fails on error), `data.reload`; always `ops.busy:off` | `SystemMigrations.vue`, "Apply" confirm |
| `userCreate` | `actions/system.ts` | `user.validate`, `ops.busy:on`, `api.request` (toasts on success; inline error only, no toast, on failure), `data.reload`; always `ops.busy:off` | `UserNewDialog.vue` |
| `userUpdate` | `actions/system.ts` | `user.validate`, `ops.busy:on`, `user.patch`, `user.active`, `user.password`, `toast.success`, `data.reload`; always `ops.busy:off` | `UserEditDialog.vue` |
| `userDelete` | `actions/system.ts` | `dialog.confirm`, `ops.busy:on`, `user.delete`, `toast.success`, `data.reload`; always `ops.busy:off` | `UserDeleteDialog.vue` |
| `userToggle` | `actions/system.ts` | `ops.busy:on`, `api.request` (`POST /users/{id}/deactivate` or `/activate`; no success toast; toasts the mapped message and fails on error), `data.reload`; always `ops.busy:off` | `SystemUsers.vue`, row menu |
| `eventsRetryAll` | `actions/system.ts` | `dialog.confirm` (only when there's at least one dead-letter event), `ops.busy:on`, `api.request` (toasts the retried count on success; on error hands the failure to `ops.setError` when given, else toasts it, and fails), `data.reload`; always `ops.busy:off` | `SystemEvents.vue`, which shows the failure inside its confirmation |
| `eventsAbandon` | `actions/system.ts` | `ops.busy:on`, `api.request` (`POST` through the `eventsAbandon` capability; toasts on success; on error hands the failure to `ops.setError`, with `warning` for a 4xx refusal and the text `events.abandonGone` for a 404, which also fails with `meta.gone`), `data.reload`; always `ops.busy:off` | `SystemEventsAbandonDialog.vue`, opened by "Give up run" in `SystemEventsBlocked.vue`; the dialog is the confirmation and shows the failure |
| `eventsRetryOne` | `actions/system.ts` | `ops.busy:on`, `api.request` (toasts on success; on error toasts `events.retryNotFound` on 404, otherwise the raw message; always fails), `data.reload`; always `ops.busy:off` | `SystemEvents.vue` |
| `referencesRebuild` | `actions/system.ts` | `ops.busy:on`, `api.request` (toasts and fails on error; toasts on success), `data.reload`; always `ops.busy:off` | `SystemReferences.vue` |
| `linksRebuild` | `actions/system.ts` | `ops.busy:on`, `api.request` (toasts and fails on error; toasts on success), `data.reload`; always `ops.busy:off` | `SystemReferences.vue` |
| `previewPrune` | `actions/system.ts` | `api.request` (`GET /admin/images/status`; on success sets the result to the orphaned sizes and variant count; toasts and fails on error), `guard.selection` (fails when nothing is orphaned) | `SystemImages.vue`, "Delete orphaned permanently" button, to fill the confirm dialog |
| `prune` | `actions/system.ts` | `dialog.confirm` (requires `confirmed` and a non-empty size list), `ops.busy:on`, `api.request` (`POST /admin/images/prune`; toasts success; on error sets the inline dialog error, toasts and fails), `data.reload`; always `ops.busy:off` | `SystemImages.vue`, prune dialog confirm |
| `imagesRetryFailed` | `actions/system.ts` | `dialog.confirm` (requires `confirmed` and at least one failed variant), `ops.busy:on`, `api.request` (`POST /admin/images/retry-failed`; toasts the retried variant and media counts; on error sets the inline dialog error, toasts with the run id and fails), `data.reload`; always `ops.busy:off` | `SystemImages.vue`, "Retry failed variants" dialog confirm |
| `imagesRegisterAndSync` | `actions/system.ts` | `ops.busy:on`, `api.request:register` (`PUT /admin/images/sizes`; no-op on an empty size list; a 409 collision returns silently; any other error toasts and fails), `api.request:sync` (`POST /admin/images/sync`; toasts success; a 409 — a sync already running — returns silently, any other error toasts and fails), `data.reload`; always `ops.busy:off` | `SystemImages.vue`, "Synchronize" button |

The system actions above that toast from inside `api.request` (`publishAll` through
`imagesRegisterAndSync`) do so because their `onSuccess` / `onError` callbacks call `deps.toast.success`
/ `deps.toast.error` directly — there is no separate `toast.success` or `toast.error` step to name in
the sequence. `api.request:register` breaks the pattern: it stays silent on both a clean registration
and a 409 collision — nothing is written to `ctx.result` and no toast fires either way — and only toasts
when the request fails for another reason. A 409 collision still surfaces to the user, just not through
this step: `SystemImages.vue`'s own `conflictingSizes` comparison, computed after the action's
`data.reload`, is what turns it into an inline alert (see **Registration at boot, variants by
sync**).

### Adding an action
1. Declare the input interface next to the action, extending `WithDeps` when it talks to the backend and
   adding only the ports it needs.
2. Reuse a step from `actions/steps/`. Add a new shared step only when a second action would otherwise
   repeat the same logic; a one-off stays inline in the action file.
3. Put the action in the file that matches its screen (`editor.ts`, `list.ts`, `media.ts`, `system.ts`).
4. The component builds the input from its own auto-imported composables and reacts to `{ ok }` alone —
   closing a dialog, clearing a selection. It does not re-run any of the action's own work.
5. Add a unit test with a faked `api`; the tests run in plain node, so keep the step free of Nuxt.
6. List the action in the table above.

### Failure conventions
`ctx.fail` short-circuits the main loop, so anything that has to run in both outcomes goes into
`always`: the `saving` and `busy` flags, and the media refresh that fires even after a failed delete.
`form.saving:off` and `ops.busy:off` only undo what their own run switched on, so a guard that rejects
before the flag went up leaves a concurrent run alone. An `*.outcome` step is for the other case — a
failure that was deliberately collected in `ctx.result` (so that the mapping steps after it still run)
and has to become a visible failure at the end; `form.outcome` is the only one.

`meta.unexpected` (see **The runner**) is attached by `runAction` itself, after every step — main and
`always` — has already run, so no step can inspect it to decide whether to toast. `useEditForm`'s
`submit`/`setStatus`/`copyTranslation`, `useListBatchActions`'s `askDelete`/`confirmDelete`/`setStatus`/`confirmPublish`,
`useMediaUpload`'s upload, and every other `runAction` call site under `layers/admin` — the system-screen
components, the record editor's save/delete/discard/leave flow, the user dialogs and the media library and
its viewer — call `toastUnexpected(deps, result, lead?)` (`layers/admin/app/actions/steps/notify.ts`) right after
`runAction` resolves, which shows `toast.unexpected` ("Unerwarteter Fehler." / "Unexpected error."), after `lead`
when the toast names the action ("Retry failed. Unexpected error."), with `meta.errorId` as its copyable error id
exactly when `meta.unexpected` is `true`; the browser console holds the error under the same id. A call site whose
dialog shows the failure itself, such as the retry of all failed events, puts `unexpectedText(t, result, lead)`
there instead of toasting it. `scripts/run-action-toast.test.ts` scans the call sites as a heuristic: a call passes
when a `toastUnexpected` or `unexpectedText` follows later in the same block (or in the body of the local helper the
call is handed to),
so it catches a forgotten call but does not prove that the toast belongs to that very result. No call site is
exempt.

Per-item loops choose their policy explicitly: `'continue'` for bulk status and bulk delete, which
report every failure and act on the partial success, `'stop'` for media delete and multi-target move,
where a later item would compound the damage.

Where a message lands is part of the behaviour, not a detail:

- editor save and publish — the inline form error **and** an error toast **and** `revealError()`;
- editor and list delete — one toast per failed id, plus the inline dialog error only when *nothing*
  succeeded;
- bulk status — one toast per failed id, the inline error whenever anything failed, and a success toast
  only on a clean run;
- media folder create, rename and delete, media meta and provenance edits, and user create and
  set-password — the inline dialog error only, no toast; a success toast only on success;
- media upload — no toast; the failed file's row in the upload panel and its grid tile show the message, a
  401 included;
- media drag-and-drop move, user toggle,
  publish-all, retrying failed re-renders, media export, snapshot and restore, references rebuild and
  links rebuild — toast only;
- replication `notFound` — the inline alert, no toast;
- `imagesRegisterAndSync` — toast only on either half's failure; a 409 on either half (a name collision
  on register, or a sync already running) is not a failure at all — the step returns without a toast or
  an inline error and the action continues (a register 409 still lets the sync request run). The tab's
  own polling and its client-computed `missingSizes`/`conflictingSizes` alerts are the only feedback for
  that case;
- image prune — the inline dialog error **and** a toast on failure, a success toast only on a clean run;
  `previewPrune`, which only loads the orphan list to fill that dialog, toasts on failure and fails
  without opening it.

## Version history
`revisions@1` (`@michaelthielemann/kestrel-revisions-default`) records a full snapshot of the stored
fields on every save, per collection, document and locale. The `revisions` feature
(`layers/core/pipelines/features/revisions.ts`) wires it:

- `revisions.record:<c>` goes **directly after** `content.create:<c>` and `content.update:<c>` — an
  `at: "after"` patch, so it lands next to the content step whatever `references`, `links` or
  `delivery` insert further down. `revisions.remove:<c>` and `revisions.removeTranslation:<c>` follow
  the matching content step the same way, so a deleted document takes its history with it.
- Per `multi` collection it adds `<c>Revisions` (list), `<c>Revision` (read, with the snapshot),
  `label<C>Revision` and `restore<C>Revision`, routed under `/admin/<c>/:id/revisions…`. Reading needs
  `<c>.manage`, labelling and restoring `<c>.write`. `pages` keeps its historical singular names
  (`pageRevisions`, `restorePageRevision`), like every other pipeline of that collection.
- The restore pipeline is **derived**, not written out: `FeatureModule.derive` receives the pipelines
  as composed so far and builds `authn.requireUser, authz.require:<c>.write, revisions.restore:<c>` +
  the `update<C>` pipeline from its third step + `events.emit:<event>.restored`. That is why
  `revisions` is last in `featureOrder` — the tail it copies has to be complete. A restore is
  therefore exactly a save: it validates, sanitizes, checks references and records its own revision and
  indexes, and its `page.restored` emit triggers `publishPage` the same way `updatePage`'s does, so a
  restored published page goes live again, and a restored draft takes a published language offline.
  `revisions.reportRestore` sits
  between the tail and the event and puts what the restore had to
  leave out on the response as `restore: { revisionId, dropped, missing }` — `dropped` are the
  snapshot's fields the model no longer has (the restore leaves them out instead of failing),
  `missing` the fields added since, which keep their current value. `GET …/revisions/:revisionId`
  carries the same analysis next to the snapshot.
- `pruneRevisions` (`revisions.prune`, cron `15 4 * * *`) applies retention across the whole store.
- `presetModuleConfig` passes `keep`, `maxSnapshotBytes`, `pruneOnWrite` and `maxLimit` through from
  `options.revisions`, and derives `statusField`/`liveStatuses` from the collections' workflow
  (`resolveWorkflow`), so "never prune a state that was live" follows a custom workflow instead of the
  literal `status`/`published` default. Collections that disagree about their status field are a
  configuration error naming `overrides` as the way out.

### The history in the editor
The button sits left of Undo in `pages/admin/[collection]/[id].vue`, shown when the feature is on, the
record exists and the user has `<c>.manage`. It opens `PageHistory.vue` (a `size="screen"` kit dialog):
the tree on the left, the selected version on the right.

`utils/revision-lanes.ts` is the whole graph logic and has no Vue in it. `layoutRevisions(items, head)`
walks the page newest-first, assigns each row a lane, a branch number and a per-branch colour, and
reports `truncated` when a parent is off the loaded page.

`PageHistoryTree.vue` renders that as one small SVG per row plus text; it is a `listbox` of `option`s
with a roving tabindex and Arrow/Home/End/Enter. A visually hidden per-row sentence is the option's only
accessible name; the visible row text is `aria-hidden`. Below 30rem the lanes collapse into indentation
with a coloured left border. Colour is never the only carrier: the spoken sentence names the branch, the
origin and the markers in words, and the visible row shows the branch and the badges in words too. A branch
point is the exception: sighted users see it only as the line drawing. No graph library is involved — a git
graph is a list with lanes and has to scroll, focus and read out like a list.

`utils/revision-restore.ts` turns the restore report and a validator's `details` into lines that name
a field by its label: the details pane shows the gap as a warning **before** the restore, the
confirmation repeats it, the success toast names what was left out, and a 400 on the restored body
lists the validator's own problems instead of a generic failure.

`utils/revision-diff.ts` compares the selected snapshot with the editor's current values: the changed
top-level fields (order-independent, treating `null`/`undefined`/`""`/`[]` as the same absence), the
block count per type and the block tree. Both block trees go through `normalizeBlocks`
(`utils/revision-normalize.ts`), where empty values drop out at every depth, so a block with `props: { title: "" }`
equals one without props. An empty prop whose field has a `default` stays as `null`, because the block renders with
the default only while the prop is not stored (`comparableProps`). Any difference between the normalized trees (props, order,
structure) sets `blockContentChanged` and keeps `equal` false. When every block carries a unique `id`,
`utils/revision-block-diff.ts` also lists the blocks by id across the whole tree: `added` and `removed` (the
id exists in one tree only, or has another type), `moved` (another parent block or slot, or outside the longest
run of blocks that kept their order inside one container, so inserting or removing a block moves none of its
siblings), `changed` (the block's own props, named; children count separately) and `hidden` or `shown` (its own
`hidden: true` differs). A block has one entry
carrying all its kinds and its 1-based position in the depth-first order of the editor's tree (of the
version's tree for a removed block); the entries are sorted by that position. A tree with a missing or
repeated `id` has no list and shows the "block content changed" line alone. The block aliases are compared per block
(`diffBlockAliases` in `utils/revision-aliases.ts`): the details pane and the differences dialog name each block with its
old and its new alias, no alias counts as equal however it is stored (`null`, `{}`, an empty map), and an alias that came or
went with its block is no change of its own. The aliases of the other languages follow, because a restore writes them too:
with the block and its language where one of the two trees holds the id, with the language alone where none does. Only they
make the confirmation name the field among those of every language. The admin's own word for the field stands in
`fieldLabel()` (`utils/field-label.ts`). A field one side does not have at all (`notInVersion`, `notInCurrent`) is no
change: the details pane and the differences dialog name it in a line of its own, and a restore keeps its value. `actions/revisions.ts` holds the four UI actions (`loadRevisions`,
`readRevision`, `restoreRevision`, `labelRevision`); `usePageHistory.ts` keeps the paging, the
selection and the detail fetch.

The values themselves are compared by `utils/revision-value-diff.ts` (`diffValue`): `text`, `slug` and richtext (by
its plain text, `richtextPlainText`) word by word through `utils/revision-word-diff.ts` (`diffWords`, a local
longest-common-subsequence over word and whitespace tokens with a size cap that falls back to one removed and one
added run), a `repeater` row by row (rows are aligned by their normalized known fields, rows between two equal rows
are paired in order as changed, the rest is added or removed) with the same comparison recursively for every field
of a row, everything else as a before/after pair. A repeater without sub-fields is compared as a whole value, and
block props are compared against the block's definition (a type without a definition is compared prop by prop). A prop
with a default that only one version stores always counts as different, and `notStored` names the other side: its words
or rows are shown in full below a line that reads "(not stored)" for that side, any other value as a before/after pair
with "(not stored)" in it. For richtext, `utils/revision-richtext-diff.ts` adds what the plain text does not show: the
pictures, tables and anchors only one version has, and the formats that words of both versions have in only one of them.
The default itself is never shown, because the one of today says nothing about the one the
site had when the version was stored.
`composables/useRevisionComparison.ts` turns a snapshot and a second set of values (the editor's, or a second
snapshot) into the changed fields and block entries; `usePageHistory` keeps `compareId`/`compareDetail` for the
second version, read through the same `readRevision` endpoint. The details pane offers the target in a select
("Compare with": the editor, or any loaded version), "Differences" opens `PageHistoryCompare` in a nested
dialog and "Preview" opens `PageHistoryPreview`. Added text is an `<ins>` (underlined, green tint) and
removed text a `<del>` (struck through, red tint), each with a screen-reader label, so colour never carries the
meaning alone; a long unchanged stretch is folded to a few words of context behind a button. The preview publishes
the snapshot to `sessionStorage` under the key `<documentId>~<revisionId>` (the editor's own preview key stays
untouched), shows it in a sandboxed frame of `/_preview/<key>?embed=1` (the snapshot is flagged `readOnly`, so blocks are neither selectable nor hover-marked) whose links and forms are inert, and removes
the key when the dialog closes. Neither dialog writes to the form: restoring still goes through the confirmation. After a restore the editor reloads through
`EditorExpose.reload()` (`useEditForm`'s `reload`, which re-fetches the row and re-baselines) and the
history reloads, so the head marker moves without a page reload. The restore confirmation also lists the blocks the
restore makes visible or hides (`visibilityChanges` in `revision-block-diff.ts`, saved record against version): a
block counts when it or a block around it is hidden, only the outermost block of a subtree that turns with it is
named, and a block in one tree only is no visibility change.

## Page builder
`pages.body` is `BlockNode[]` (`{ id?, type, props?, slots? }`), opaque JSON to the backend. Definitions
and components live in the consumer's `app/blocks/`. `layers/admin`'s `components/BlockRenderer.vue`
renders the tree in-app for the live preview (no public site round-trip, no iframe/postMessage);
`layers/public` renders the same tree for real page delivery.
A local copy of a backup holds `pages.body` as it is stored; [Taking the data out](https://github.com/MichaelThielemann/kestrel/blob/main/docs/operations.md#taking-the-data-out) describes how to make that copy and the format of its tables and originals.

A block instance may carry an editor-only alias (findable in the block picker's search, shown in the
block tree and in its fields panel, never in public output), but the alias never travels inside `body`: it lives in a sibling `blockAliases`
field (`{ type: "json" }`). `presetModuleConfig()` derives that field for every collection whose editor
is `"blocks"` and which has a `body` field; a hand-written module list (consumer guide §3) declares
`blockAliases: { type: "json" }` in the content type itself and leaves it out of
`roles.anonymousFields`. The admin offers aliases only where the served schema has the field:
`composables/useBlockAliases.ts` returns no binding when the collection's `fields` lack `blockAliases`,
and `BlocksBody.vue` then hands `useBlockTree` no alias map, `BlockFields.vue` shows no alias input and
the picker lists no alias matches. `useEditForm`'s `setField` throws for any name outside the served
`fields` other than the reserved `layout` field, because such a value is never sent, never comes back
and would keep the form dirty after every save. The existing field grants
(`authz.fields`) keep the field from anonymous callers on every pipeline that answers the collection —
`resolvePage`, `readPage`, `listPages` and their generic-collection equivalents alike — the same way
they already keep out any other field a consumer excludes. The field is deliberately not localized
(a localized field's name still shows up in `_locales`' per-field origin map, which is granted
anonymously for every other localized field): instead it holds one `id`-keyed alias map per locale,
`{ [locale]: { [blockId]: alias } }`, since block ids differ per locale body. `BlocksBody.vue` reads
and writes only the current locale's map, via `#kestrel-admin/app/utils/block-tree.ts`'s
`withLocaleAliasMap`, leaving every other locale's aliases untouched. That same file's
`stripAliases`/`aliasMapOf`/`withAliasMap` move a locale's alias map between the in-memory `BlockRow`
tree (which keeps it inline, for the picker's search) and the two separately persisted fields.

### The left pane
`BlockTree.vue` with `root` owns the whole pane in one reading order: the page entry (which selects the
page fields), then the structure header (`sectionLabel`, "Block structure", with the add button for the top
level), then the block rows. DOM order is the visual order, so the keyboard walks it top to bottom.

A row is one line of 28 px: drag handle, a chevron for a block that holds blocks, the block's icon
(`SerializedBlock.icon`), its name, and the alias or the start of its first text as a muted, truncated rest of the
same line. A hidden block shows a struck-through eye and the word "Off" at the end of the line, a block with an
error an error icon, and a folded block holding an error a dot. Each level indents by 16 px (`--block-tree-depth`),
and by 32 px where a slot has a title row. In a tree of at most 20rem the levels from the third on indent by 8 px, and
those from the fifth on show no block icon, which leaves room for the name beside a mark and the buttons. The two
indentations come from `utils/block-tree-indent.ts`. The drop line of a dragged block starts at the indentation of its
list.
The selected row takes the accent tint and a 4 px bar and carries no inline buttons; its "More actions" menu
(Duplicate, Copy, Paste after, Move up, Move down, Hide or Show, Remove) shows on hover and on focus, and always
on a phone, where moving a block needs no dragging.

A block with exactly one slot has no slot row: its children hang directly below it and the add button sits on its
row. A block with several slots gets a 28 px group row per slot, with the slot's label and an add button.
Folding is kept in the browser only (`useBlockTreeCollapse`): selecting or focusing a block opens its holders. On
a row, Up and Down move the focus through the visible rows, Left folds or goes to the holder, Right unfolds or goes
to the first child.

### Block clipboard
`layers/admin/app/utils/block-tree.ts` (`BlockTree.vue`'s per-row Copy/Paste entries in the "More actions" menu and Ctrl/Cmd+C /
Ctrl/Cmd+V, scoped to focus inside `.editor3__tree` so they never shadow a real text copy elsewhere) and
`BlockPicker.vue`'s "Paste from clipboard" entry all go through `useBlockClipboard.ts`
(`layers/admin/app/composables/`). Copy writes the selected block's subtree as JSON to the system
clipboard (`navigator.clipboard.writeText`) under the marker envelope
`{"kestrel":"blocks","version":1,"blocks":[…]}`, and always also to `localStorage` under
`kestrel.blockClipboard` — the fallback used when the Clipboard API is unavailable or its read permission
is denied, and what makes paste work across browser tabs of the same origin without a clipboard-read
grant. Paste reads the system clipboard first (only possible from a user gesture — the keyboard shortcut,
the row action and the picker's paste entry all qualify), falling back to `localStorage` when that read fails
or the text doesn't parse. Opening the block picker never reads the system clipboard, because browsers answer
that with a paste bubble or a permission prompt even when the clipboard holds something unrelated: the
picker's "Paste from clipboard" entry and its count come from `localStorage` only (`refreshLocal`), so it lists
what was copied in this browser. Clicking the entry reads the system clipboard at that moment, like the row
action, and pastes what it holds; the toast names the number of blocks actually pasted. Blocks that exist only
in another browser's clipboard are pasted with the keyboard shortcut or the row action.

Normalization is a pure function, `normalizeClipboardBlocks` (`layers/admin/app/utils/block-clipboard.ts`,
unit-tested): every node gets a fresh id via the same injectable generator `useBlockTree`'s `add`/
`duplicate` use (`crypto.randomUUID` by default), a node whose `type` isn't in the target project's
current block registry is dropped (recursively, together with its own children) and its type name is
collected for a "n blocks skipped: …" toast, and every kept node keeps its `props`. A prop, a row field or a slot the
schema does not have comes along, so that the notice at the block names it and the question before the save asks
about it; an unknown slot without blocks is left out. A field the schema newly requires but the clipboard node lacks stays absent, so client
validation reports it same as an empty field on a freshly added block. Media and link references are
left untouched (same referenced id/instance). An alias names one block, so a duplicate (`duplicateById`, children included)
never takes the alias along and its info toast says which aliases it left out. A node's `hidden: true` travels with
the copy, the clipboard envelope and the paste, so a copy of a hidden block is hidden too; any other value is
dropped. A pasted block keeps its alias unless
the target tree, or an earlier block of the same paste, already carries it (`normalizeClipboardBlocks` takes the
taken aliases); those are left out and named in the paste message, as are all aliases when the target has no
`blockAliases` field. The actual splice into the tree — `pasteBlocks`
(`block-tree.ts`, alongside `addBlock`/`duplicateById`) inserting after the focused block or at the end
of the target slot — and the resulting `blocks.value` assignment go through `useBlockTree`'s own `emit`,
i.e. the same `setField`/dirty-tracking/undo-redo path as `add`, `duplicate`, `move` and `remove`.

### Block discovery (`layers/core/modules/blocks`)
A block is a single `.vue` file — schema and template in one place:

```vue
<script setup lang="ts">
const props = defineProps({
  heading: textField({ required: true, label: { en: "Heading", de: "Überschrift" } }),
  image: mediaField({ accept: "image" }),
  cta: linkField(),
});
defineBlock({ label: "Hero", slots: ["default"], icon: "image" });
</script>
```

- **Field factories** (`layers/core/app/utils/field-factories.ts`, auto-imported): `textField`,
  `richtextField`, `slugField`, `numberField`, `booleanField`, `datetimeField`, `choiceField`,
  `linkField`, `mediaField`, `relationField`, `jsonField`, `repeaterField`, plus `field(type, opts)`
  for a consumer-registered custom type. Each returns a **Vue prop declaration** (`{ type, required,
  default }`) that also carries the `SerializedField` under the `Symbol.for("kestrel.field")` key, so
  `defineProps` stays an ordinary runtime props declaration at runtime and the extractor can lift the
  schema out of it at build time. Base keys (`required`, `unique`, `label`, `default`, `condition`) sit
  on the field; everything else lands in `options`. An object/array `default` is handed to Vue as a
  factory (cloned per instance) while the field keeps the literal.
- **`defineBlock(meta)`** (`layers/core/app/utils/define-block.ts`, auto-imported) is a runtime no-op
  returning its argument; only the build-time extractor reads it. `slotLabels` gives each slot an editor-facing
  name (`{ left: { en: "Left column", de: "Linke Spalte" } }`); a slot without one shows its humanized name, an
  unlabelled `default` slot shows none, and a label for a slot missing from `slots` fails the build.
- **Extraction** (`modules/blocks/extract-block.ts`): the SFC's `<script setup>` is parsed with
  `@babel/parser`; the first top-level `defineProps(…)` / `defineBlock(…)` argument object (also found
  inside `withDefaults(…)`, and behind `as` / `satisfies` / `!` / parentheses) is sliced from the source
  and evaluated with the factories in scope. The arguments must therefore be **self-contained literals
  plus factory calls** — an imported constant, a computed value or the type-only `defineProps<T>()` form
  fails the build with the offending file name. A prop with no field definition (`media: Object`) is a
  display-only Vue prop and is skipped, and a block with at least one prop and no field at all reports
  `<file>: props "a", "b" carry no field factory — the block has no editable fields. …` (singular for one prop) through `onWarning`
  (the array form of `defineProps` names its entries); an uncalled factory (`heading: textField`) and a function
  `default` are hard errors.
- **Scanning** (`modules/blocks/scan.ts`): every layer's `app/blocks/*.vue`, in `nuxt.options._layers`
  order (the consumer first), deduped by block name so a consumer file shadows a same-named layer file,
  then sorted — so the block list order in the editor is alphabetical and deterministic. The block name
  is the kebab-cased file name (`BoxedContainer.vue` → `boxed-container`).
- **Virtual module `#kestrel/blocks`**: a written template (`.nuxt/kestrel/blocks.mjs`) exporting
  `blockDefinitions: SerializedBlock[]` (inlined JSON), `blockComponents: Record<string, Component>`
  (static imports of the SFCs), `imageSizes: ImageSize[]` (the merged, discovered set — see
  **Image variants**) and `imageSizeLabels: Record<string, Localized>` (the labels of
  `app/image-sizes.ts`, which the crop editor reads). Aliased ahead of `#kestrel/*` in the Vite and Nitro resolvers; its types come
  from the ambient `layers/core/types/blocks.d.ts`, referenced through `prepare:types`. `BlockRenderer`
  (public) imports `blockComponents`; `SystemImages.vue` imports `imageSizes`. Because of the SFC
  imports this module is client/app only — server code must never import it.
- **Virtual module `#kestrel/image-sizes`**: the server-safe twin, a written template
  (`.nuxt/kestrel/image-sizes.mjs`) whose only export is `imageSizes: ImageSize[]` — the same merged
  set, as inlined JSON with no imports at all. Registered as a Nuxt, Vite and Nitro alias
  (`modules/blocks/index.ts`, the same shape as `#kestrel/build-assets`), typed by the ambient
  `layers/core/types/image-sizes.d.ts`, which is both referenced through `prepare:types` and added to
  the Nitro tsconfig `include`. `server/plugins/kestrel.ts` imports its `imageSizes` from here.
- **Picker images and `#kestrel/block-images`**: a `defineBlock({ image: "./Hero.png" })` relative to
  the SFC resolves to a file path at extraction time (`block.imageFile`, stripped back out of
  `blockDefinitions` so no filesystem path ships to the client) and is emitted as its own template,
  `.nuxt/kestrel/block-images.mjs` (`#kestrel/block-images`, `blockImages: Record<string, string>`) —
  one `import` per relative image, so Vite bundles it into the admin chunk. `useBlocks` merges that map
  onto `blockDefinitions` for `BlocksBody`/`BlockTree`'s picker; `blockComponents` and the public
  renderer never reference it, so the file never reaches the public site's bundle or `.output/public`
  outside a hashed `_nuxt` asset. An absolute/`http` `image` stays a plain URL string on `blockDefinitions`.
  Without an explicit `image`, extraction looks for a sibling file with the block's basename and the
  first matching extension in `webp`, `jpg`, `jpeg`, `png` (`extract-block.ts`,
  `SIBLING_IMAGE_EXTENSIONS`/`detectImage`) and uses it the same way as an explicit relative path. A
  consumer can redirect this lookup to one shared directory with `kestrel: { blockImagesDir }` in
  `nuxt.config.ts` (`modules/blocks/index.ts`, `configKey: "kestrel"`); when set, candidates become
  `<blockImagesDir>/<Basename>.{webp,jpg,jpeg,png}` and the sibling lookup is skipped entirely — an
  explicit `defineBlock({ image })` still wins either way.
- **Watching**: `builder:watch` re-runs the extraction for any `.vue` or sibling-image-extension change
  under a block directory (`BLOCK_WATCH_EXTENSIONS`) or any `app/image-sizes.ts` change — plus, when
  `blockImagesDir` is configured, the same extension change under that directory — and invalidates the
  template, so adding a field, a picker image or an image size HMRs into the editor and the preview.
- **Tags**: `defineBlock({ tags: [...] })` extracts onto `SerializedBlock.tags` the same way as `image`/
  `description` — a literal array of kebab-case strings (`^[a-z0-9]+(-[a-z0-9]+)*$`), everything else a
  build error naming the file (`extract-block.ts`, `normalizeTags`). The set of tags offered in the "Add
  block" picker is derived from `blockDefinitions` at render time, not tracked separately. `layers/admin`'s
  `BlockPicker.vue` filters `ctx.allowedTypes` through the pure `filterBlockTypes`/`collectBlockTags`
  helpers (`layers/admin/app/utils/block-picker-filter.ts`): a search box matches `label`/block name
  accent-insensitively, tag chips AND-combine, and both compose across all three picker views. An optional
  label map from the consumer's `shared/block-tags.ts` (`defineBlockTags`, resolved through
  `#kestrel/consumer-block-tags` by `modules/consumer-entries`, see `docs/consuming-kestrel-web.md` §5)
  supplies the chip text, falling back to the raw tag key; it is not
  cross-validated against the tag set in the registry. The search box also matches a block's localized
  `description` (`filterBlockTypes`, same accent-insensitive comparison as `label`/name).
- **Types not on offer**: `defineBlock({ offered: false })` sets `SerializedBlock.offered`, a literal boolean checked like
  `tags`; `true` leaves the key out. Only the picker reads it: `BlockPicker.vue` builds its list, tag chips, favorites
  and recently used from `offeredBlockTypes()` (`layers/admin/app/utils/block-picker-filter.ts`), and still gets every
  type, to name the blocks on the page its search finds by alias. `BlockFields.vue` shows a note at a block of such a
  type. `blockSchema()`, the renderer, the image sizes, duplicating and pasting treat it like any other type.
- **Field layout**: `defineBlock({ fieldLayout: [...] })` is optional and takes the same `LayoutNode[]`
  grammar as a collection's top-level `fieldLayout` and a repeater's `options.fieldLayout`
  (`layers/core/app/types/kestrel.ts`) — rows (`{ kind: "row", fields, tracks }`) optionally grouped
  (`{ kind: "group", label, hint?, rows }`), checked recursively. `extract-block.ts` validates it at build
  time the same way as `tags`: every named field must exist among the block's own extracted fields, no
  field may appear twice across the whole layout, a row's `tracks` length (when given) must match its
  `fields` length, and any violation — or a non-literal value — fails the build naming the block file and
  the offending field (`normalizeFieldLayout`/`validateFieldLayout`). Stored on `SerializedBlock.fieldLayout`
  only when present; `BlockFields.vue`'s `KestrelFieldLayout` falls back to one field per row, in
  prop-declaration order, when it's absent — the same default a collection or repeater uses. Completeness is
  an error: `extractBlockDef` (and so `extractBlocks` and the build) throws with the file and the names for each
  declared field the block's layout does not name, and for each repeater's `options.fieldLayout` that leaves out
  a sub-field (nested repeaters included), all in one message. With an optional last `onLayoutGap(message)` it hands the message
  over and returns the block instead: `blockLayoutGaps` (`modules/blocks/scan.ts`) collects them for the upgrade
  plugin's `hostChecks`, which reports each as a `block-layout` error, and `projectBlockSchema` passes one so
  `kestrel upgrade data` still checks the stored bodies of every block.
- **Source**: `SerializedBlock.source` is the block's own `.vue` path relative to the root, POSIX-separated,
  never an absolute filesystem path, which must not reach the client bundle.
- **Details popover**: each `BlockPicker.vue` item (`BlockPickerItem.vue`) carries an (i) button —
  always visible in the list view, shown on hover/focus in the grid and large views — that opens a
  `KestrelUiPopover` (`BlockPickerDetails.vue`) built from the pure `blockDetails(block, lang)` helper
  (`layers/admin/app/utils/block-details.ts`): the resolved description, slot labels (or "No slots"), a
  compact fields table (label, type, required), declared `imageSizes` (name + dimensions) and the
  `source` path. The info button sits next to the pick button as a sibling, not nested inside it, so
  opening details never triggers a pick.
- **Favorites and recently used**: a star toggle per item persists block names to `localStorage`
  `kestrel.blockPicker.favorites` (`useBlockPickerFavorites.ts`, mirroring the tag composable's
  read/try-catch/persist shape); picking a block records it to `kestrel.blockPicker.recent`
  (`useBlockPickerRecent.ts`), capped at 6 entries with dedupe via the pure `updateRecentList`
  (`layers/admin/app/utils/block-picker-groups.ts`). With no search or tag filter active, `groupBlockTypes`
  (same file) splits the picker into "Favorites" and "Recently used" lead groups (each shown only when
  non-empty) ahead of "All blocks"; an active filter collapses back to the single flat filtered list, same
  as before favorites/recent existed.

## Image variants
An image size is a named crop/resize spec (`width`, optional `height`, `fit`, `quality`) that the
backend renders as a WebP variant. Which sizes a site needs follows from the blocks that render
images, so they are declared next to the components that need them and discovered the same way
blocks are — statically, at build time — rather than configured by hand.

### Declaring sizes
Two ways to declare a size, both static object literals read by the block scanner (no composable, no
runtime discovery):

- **Field-owned**: `mediaField({ imageSizes: [...] })`, sizes written out or named. `field-sizes.ts` checks them,
  `collectImageSizeCatalog` merges the written ones with all others, and `nameFieldImageSizes` leaves names on the
  built field and adds the field's sizes to its block's `imageSizes`. `collection-sizes.ts` checks the names of
  `fieldOverrides.<field>.options.imageSizes`. The admin's hint for a small picture reads them
  (`utils/picture-size.ts`, `useMediaSizeHint`); the library opened from the field asks the same judge
  (`pictureJudgeKey`).
- **Block-owned**: `defineBlock({ imageSizes: [{ name, width, height?, fit?, quality? }] })` inside a
  block SFC (`layers/core/app/utils/define-block.ts`). `defineBlock` itself is a type-level identity
  function with no validation; the sizes are validated when the block scanner extracts them.
- **Free-standing**: a consumer's `app/image-sizes.ts`, a default export calling
  `defineImageSizes([...])` (`layers/core/app/utils/define-image-sizes.ts`, itself just `(sizes) =>
  sizes`) — for images rendered outside a block's own template (teaser lists, hero layouts driven by
  other data).

Both are extracted with `@babel/parser` and evaluated as self-contained literals, the same rule
`extract-block.ts` applies to `defineProps`/`defineBlock`: no imported constants, no computed values.
Validation (`layers/core/modules/blocks/image-sizes.ts`, `normalizeImageSize`) is identical for both
sources:

- `name` must match `^[a-z][a-z0-9-]*$`.
- `width` and `height` (when given) must be integers between 16 and 8192.
- `fit` is `"inside"` or `"cover"`, defaulting to `"inside"` when omitted.
- `fit: "cover"` requires `height` — a build error otherwise.
- `quality` is an integer 1–100, defaulting to 82.
- Only `name`, `width`, `height`, `fit`, `quality` are allowed keys; a declared `format` is rejected
  with its own message (format is fixed to `webp` and is never declared), any other unknown key is
  rejected naming it.
- `app/image-sizes.ts` also allows `label`, a non-empty `Localized` (`normalizeLabelledImageSize`). It is
  split off before the size is normalized, so it never takes part in the collision check below and never
  reaches a size entry. On a block's size `label` is rejected, naming `app/image-sizes.ts`: the admin
  names a block's sizes after the block.
- **Collisions**: sizes are merged across every block and every `app/image-sizes.ts` in
  `nuxt.options._layers` order, keyed by `name`. Two declarations with the same name are fine and
  collapse into one entry *only if they normalize to the exact same spec*; if they differ in any
  field the build fails naming both files (`image size "X" is declared differently in A and B`). The
  merged list is sorted by name.

### Discovery
The existing block scanner (`layers/core/modules/blocks/scan.ts`, `layers/core/modules/blocks/index.ts`)
does the discovery: `collectImageSizeFiles` finds every layer's `app/image-sizes.ts`, `collectImageSizes`
gathers those plus each block's `imageSizes` and calls `mergeImageSizes` (`collectImageSizeCatalog`
returns the merged sizes together with the labels). The labels are merged by `mergeImageSizeLabels` in the
same layer order: the first label of a size wins, and a later, different one is a build warning naming both
files (`useLogger("kestrel-blocks")`, printed once per message). The result is:

- written into the virtual module **`#kestrel/blocks`** as a third export, `imageSizes: ImageSize[]`,
  alongside the existing `blockDefinitions` and `blockComponents` (ambient types in
  `layers/core/types/blocks.d.ts`) — this is what `SystemImages.vue` imports to know the full declared
  set — and the labels as a fourth export, `imageSizeLabels: Record<string, Localized>`, which the crop
  editor reads;
- written into the virtual module **`#kestrel/image-sizes`** (`renderImageSizesModule`, ambient types
  in `layers/core/types/image-sizes.d.ts`) as its only export, free of the block SFC imports — this is
  what `server/plugins/kestrel.ts` imports for the boot registration;
- written to **`<consumer>/.nuxt/kestrel/image-sizes.json`** (`renderImageSizesJson`), only when its
  content actually changed. Same rule as `.nuxt/kestrel/pages.body.json`: generated, never hand-edited —
  both carry a `$comment` marker for the same reason.

Both files regenerate on the same `builder:watch` hook that already re-runs block extraction, so
adding a size to a block or to `app/image-sizes.ts` is picked up on save in dev.

### Registration at boot, variants by sync
Registration happens twice, on two different paths, for two different reasons.

At boot, `layers/core/server/plugins/kestrel.ts` hands the declared set (`imageSizes` from
`#kestrel/image-sizes`) to the embedded instance in-process by running the triggerless preset pipeline
`registerImageSizesBoot`. `images-default` keeps code-declared sizes in memory only, so a restarted
instance that skipped this would know its config/default sizes alone and every variant URL of a
declared size would 404. The path has no auth step because it is not a route: it runs inside the boot
sequence, before any request exists, from a module the build generated.

Registering a set that differs from the one the instance already holds starts the sync job that renders the
missing variants, so a deployment that adds or changes a size needs no manual step: the boot registration and the
registration itself (`images-default`'s `register()`) detect the gap and begin the job in the background. The job
renders the new or changed size for every existing image and can run for a while on a large library.

The **System → Images** tab stays the manual path: `SystemImages.vue`'s "Synchronize" button runs
`imagesRegisterAndSync` (`layers/admin/app/actions/system.ts`), which sends the full declared set from
`#kestrel/blocks`' `imageSizes` to `PUT /admin/images/sizes` and then starts a sync job, both over the normal
authenticated API client, gated by the `images.write` and `images.manage` permissions. Use it, for instance, after
a job failed.

Until a size's variants exist nothing breaks: while an item lists no variant of the size, `KestrelImage` links the
original, and once the job has placed one, its path answers the original's bytes until the render replaces them (see
below). The tab's own status view shows the gap: `missingSizes` (declared sizes
absent from `GET /admin/images/status`) and `conflictingSizes` (a declared size whose spec differs from a
`source: "config"` row already on the backend) are computed client-side in `SystemImages.vue` and surfaced as
inline alerts. Registration only
ever happens through these two paths, the boot-time in-process call and the admin Synchronize button —
there is no remote-backend registration path, since kestrel-web always boots Kestrel in-process
(`server/plugins/kestrel.ts`).

### `KestrelImage`
`layers/public/app/components/Image.vue` is auto-registered as `<KestrelImage>` by
`layers/public/nuxt.config.ts` (`components: [{ path: …, prefix: "Kestrel" }]`). It is a component, not
a block — the layer does not ship a block, because the consumer owns its block library
(`app/blocks/*.vue`, no registry — see **Consumer contract**). A consumer wraps it in its own block,
e.g. `playground/app/blocks/Image.vue`:

```vue
<script setup lang="ts">
defineProps({ image: mediaField({ accept: "image", required: true }), alt: textField({}) })
defineBlock({ label: "Image", imageSizes: [{ name: "content", width: 1200 }] })
</script>
<template>
  <KestrelImage v-if="image" :media="image" size="content" sizes="(min-width: 60rem) 60rem, 100vw" :alt="alt?.trim() || null" />
</template>
```

Props: `media` (a media id string, or an already-fetched `MediaItem` — the component only fetches
`GET /api/media/:id` through `useMediaItem` when given a string id and no inline item), `size` (the
declared size name to prefer), `sizes` (the `<img sizes>` attribute, only rendered when a `srcset` is
present), `art` (art direction, below), `only` (restrict the `srcset` candidates to specific size names), `alt`,
`loading`/`decoding`/`fetchpriority` (defaulting to `lazy`/`async`).

**Art direction.** `art` is a list of `{ media, size, sizes? }` entries. With a non-empty list the component
renders `<picture>`, one `<source media srcset sizes width height>` per entry in list order, then the `<img>` for
`size`. `pickArtSources` builds each source by calling `pickImageSources` for the entry's size, so the rules below
hold per source: a `srcset` is one aspect ratio and one cut. An entry whose size has no variant follows the
reference rule below, the original and the uncut variants of its ratio; when no variant is left (the item has none,
or `only` leaves none that show the picture of the entry), the `src` of that size is the single candidate, without
`sizes`, since there is no width descriptor. All entries read one media
item, hence one focus and one set of crops. The component sets `inheritAttrs: false` and merges `class`, `style`
and the other attributes over its own values on the `<img>`, so a consumer's `width`, `style` or `class` win as
they do on the plain image. The scope attributes Vue puts on the root element (the `<picture>`) are set on the
`<img>` too: that of the parent and, as long as each component is the root of its parent, those of the ancestors
above it; `class` and scoped CSS of the consumer keep applying to the image element. The slot scope ids of a scoped
slot owner are not copied, because the server render does not expose them to the component and the two renders must
agree: a `:slotted()` rule of such an owner reaches the `<picture>` only.

With `art` the inline `aspect-ratio` is left out, since one value does not fit two sources, and `width` and
`height` alone do not hold the box: a loaded image replaces `aspect-ratio: auto w / h` with its natural ratio,
and a variant that is still pending or failed serves the original's bytes. `artBoxCss` therefore builds a
stylesheet rule per source, written through `useHead` under a `data-kestrel-art` marker (the `useId` of the
component, stable across server and client): the fallback's ratio as the base rule and a `@media` rule per entry
in reverse list order, so the first matching entry wins as in `<picture>`. The base rule also sets
`display: block`, so that the inline image leaves no line box (a descender gap) below it inside the `<picture>`.
The selector is wrapped in `:where()`, which leaves the specificity at zero for consumer CSS. `object-fit: cover` and `object-position` stay inline.
Without a list, or with an empty one, the template renders the single `<img>` the rules below describe.

`layers/public/app/utils/image-variants.ts` (`pickImageSources`) implements the rules:
- **`src`/`srcset` come only from the item's `path` and `variants[].path`, never constructed.** Every
  media URL is data the API returned; kestrel-web builds none of it from an id. This holds regardless of
  a variant's `state`: an item can be referenced in content only once every declared variant path exists
  (`available`, checked by the admin at insertion time, §**Media availability**), so a listed path always
  resolves, on Node and on a static export alike.
- **The variant named by `size` is looked up regardless of its state.** If found, its `path` becomes
  `src` and its planned `width`/`height` are used, whatever state it is in — `pending`, `done`, `error`
  or `failed` all answer at that path (the original's bytes until a render replaces them, or after one
  fails for good). If the item carries no matching variant (no `images` feature, a non-image file, or a
  format the module does not generate variants for), `src` is the item's own `path` and there is no
  `srcset`.
- **`srcset` candidates are every variant sharing the reference aspect ratio**, deduped by width and
  sorted ascending — the reference is the named variant's own ratio, or the original media's
  `width`/`height` when there is no named variant; `null` (no `srcset`) only when neither is known. This
  exists because the candidates in a `w`-descriptor `srcset` must be the same image at different widths:
  a `cover` crop has a different aspect ratio than the original, and mixing it into the same `srcset`
  would let the browser pick it purely for viewport size or pixel density and render it into a box built
  for a different ratio — a visibly wrong crop, e.g. a content image picking up both `avatar` (96×96,
  square) and `teaser` (480×320, 3:2) in one `srcset`. Consequence for a consumer declaring its own
  sizes: a `cover` size of another ratio than the original forms its own `srcset` family and is never mixed
  with `inside` sizes, even when both are named through `only`.
- **A `srcset` never mixes pictures.** A focus or a manual crop makes a `cover` variant a different picture
  from the `inside` variants of its ratio, so the ratio alone does not tell them apart. Every variant carries
  `crop`, the pixel rectangle of the oriented original its bytes show (`null` for the whole image or the
  centred cut of its ratio, up to a pixel per edge). The candidates are the variants with the reference's
  aspect ratio, compared as kestrel defines it (the ranges from `(width - 0.5) / (height + 0.5)` to
  `(width + 0.5) / (height - 0.5)` overlap), and an equal `crop`: both `null`, or both set with every edge
  within a pixel. The reference is the named variant. Without one it is the original, with `crop` `null`;
  its box (and the answered `width`/`height`) is `framing.width`/`height`, the dimensions after its EXIF
  orientation that every `crop` refers to. Without them it is the item's `width`/`height`, turned when the
  uncut variants of the declared `inside` sizes show only the swapped aspect, since a photo with an EXIF
  rotation stores its dimensions swapped; a variant whose rounded aspect fits both boxes tells nothing, and a
  nearly square original whose two boxes round alike keeps the stored one. Variants of sizes the build does
  not declare never turn it, because their fit is unknown to the public site. When no declared `inside`
  variant tells the orientation, the declared `cover` sizes stay out, because the centred cut of the swapped
  ratio lists `null` as well. On a width tie the named variant stays. A variant without a `crop`
  member, or with one that lacks any of its four edges, never combines with one that has it. When the variants carry no `crop` (an anonymous grant without
  `variants[].crop`), ratios match within 1 % and the declared sizes (`#kestrel/image-sizes`, which
  `pickImageSources` reads when no fourth argument is given) decide: a declared `cover` size lists the
  variants of the declared `cover` sizes with its exact ratio key, any other size leaves them out. The cases
  where kestrel's listing and the bytes at a path differ are in images-default's README ("Which variants show
  the same picture").
- **`width`/`height` come from the named variant's planned dimensions**, decided from the original at
  plan time and identical to what the eventual render produces — never the original's own dimensions
  while a variant is still pending, so `<img width height>` and the `cover`/`inside` box are correct from
  the first render. `KestrelImage` also sets the inline style `aspect-ratio: <width> / <height>;
  object-fit: cover` whenever `src` links a variant, so the placeholder (the original, at its own aspect)
  fills the box the eventual crop will have; an item without variants gets neither style, since its `src`
  is the original at its native aspect.
- **A variant path may end in `?v=<token>`**, which kestrel adds once a later render replaced bytes the
  path already had (a new crop, a changed size). The query is opaque: `pickImageSources` passes the path
  through as it is, in `src` and in `srcset`, and the grouping reads only `width`, `height` and `crop`. A check
  that compares an exported URL with a file strips the query first.
- **`object-position` follows the focus.** With a `focus` on the item, `KestrelImage` adds
  `object-position: <x + w/2> <y + h/2>` (percent of the image, `focusObjectPosition`) on the original when no
  variant is named and on a variant of every size. An `inside` variant shows the whole image, so a box that
  crops it (a site's CSS with `object-fit: cover`) keeps the focus in view. A `cover` variant sits in a box of
  its own aspect with `object-fit: cover`, so the position changes nothing once it is rendered; until then its
  path serves the original's bytes, and the position keeps the focus of that stand-in in view. A site whose CSS
  gives a rendered `cover` variant a box of another ratio sees it shifted towards where the focus lies on the
  original, not on the cut.
- **`alt=""` stays possible**: the prop is `alt?: string | null`, and the template's `altText` is
  `props.alt ?? item.value?.alt ?? ''` — an explicit empty string from the block (a purely decorative
  image) is not coalesced away, only `undefined`/`null` fall through to the media's own alt text and
  then to `''`. A block's text field is `null` once the editor empties it, which already means the media's own alt
  text; a block passes `alt?.trim() || null` so that a field with only spaces means the same. An image is then
  decorative wherever it is used once its alt text in the media library stays empty. A block that lets the editor mark one use of an
  image as decorative adds a field of its own:

  ```vue
  <script setup lang="ts">
  defineProps({
    image: mediaField({ accept: "image", required: true }),
    alt: textField({}),
    decorative: booleanField({ label: { en: "Decorative image", de: "Dekoratives Bild" } }),
  })
  defineBlock({ label: "Image", imageSizes: [{ name: "content", width: 1200 }] })
  </script>
  <template>
    <KestrelImage v-if="image" :media="image" size="content" :alt="decorative ? '' : (alt?.trim() || null)" />
  </template>
  ```

**A deleted image.** `MISSING_IMAGE_PLACEHOLDER` (`utils/missing-image.ts`) is an inject key holding a ref. Where
it is provided and true, `KestrelImage` renders `KestrelMissingImage` (`components/MissingImage.vue`) for a media id
that resolves to nothing to show. Only the preview page provides it, for a snapshot with `readOnly` set (the preview
of a stored version), so the published page, the static export and the editor's preview leave the image out. The
placeholder takes the box of a `cover` size, per art direction entry through the same `aspect-ratio` rules as the
image, or of a `width` and `height` the caller sets.

### Crop editor
The crop editor (`MediaCropEditor.vue` on `useMediaCropEditor()`) is one view of three columns: a tile list, the
stage of the chosen tile, and a side column with its fields. The tile list (`MediaCropTiles.vue`) is a
`KestrelUiTabList` with `variant="tiles"`, vertical from 48rem up and a horizontal strip below. Its first tile is
the focus for every ratio, followed by one tile per entry of the item's `framing.ratios`, the ratios kestrel
derives from its `cover` sizes. Each ratio tile names what its sizes are used for (`sizeUsages` in
`utils/media-crop.ts`): per size, the labels of the blocks in `blockDefinitions` that declare it and its
`imageSizeLabels` entry, resolved in the admin language; a size with neither shows its name, and a name appears
once per tile. A tile's accessible name is its text, so it reads "16:7 Banner Manual Focus too tall"; its preview is
hidden from assistive technology. The chosen tile picks the panel: `MediaCropFocus.vue` with `KestrelUiRectSelect`
draws the focus on the whole image, `MediaCropRatio.vue` with `KestrelUiCropFrame` moves and zooms the crop of a
ratio with the focus drawn as an outline over it. Both kit components draw their own stage and side column and
fill the side column from the slots `aside-start` (above the fields) and `aside-end` (below them), so the
fields keep sharing the state of `usePanZoom` with the frame.

The tile the editor opens on comes from `initialTile`: from the media viewer it is the focus; from a media field
it is the ratio of the first size of the field, or else of its block, in the declared order, that
one of `framing.ratios` carries, so a block that declares a `16:9` size before a `3:4` one opens on `16:9`.
`BlockFields.vue` provides the block's size names under `blockImageSizesKey`, `field/Media.vue` passes the field's
names, or else those, to the editor as `sizes`, and the field's own names as `first`, whose ratios `ratiosFirst`
puts in front. A tile whose ratio disappears from a freshly loaded
item falls back to the focus. The draft covers the focus and every crop, so switching tiles loses nothing,
every preview follows the draft, and Save writes all of it in one `PUT`.

After the save the editor stays open while the changed variants render (`useCropRendering()` follows them through
`useVariantWatch()`) and closes once none is pending, or when the wait stalls. The footer reads Close, a status
text and Save: the text says "Saving the crop…" during the request, then "Generating variants (x of y)", and
stays empty otherwise. Save keeps focus and carries `aria-disabled` and `aria-busy` while the editor waits, and
the stage is locked. The counter is plain text; the editor's live region announces only the phase changes (saving,
generating) and a failed save, and the outcome is the toast raised when the editor closes: success, a warning when
some variants failed, with the retry under System → Images or the hint to ask an administrator, and a warning
when the wait stalls.

Why the focus misses a ratio comes from `focusMiss` in `utils/crop-advice.ts`, which uses the server's
`focusFits` and `centredCrop`: `tall` or `wide` when the focus sticks out of the largest crop of the ratio, and
`covered` when a manual crop cuts a focus that would fit. `useMediaCropEditor` exposes the result per ratio as
`misses`; a tile marks a miss with a warning triangle and its short text ("Focus too tall", "Crop hides the
focus", "Misses 2 of 7" on the focus tile), the focus panel lists the ratios per kind, and the ratio panel gives
one advice, with the reset button right after it. These lines, the "smaller than" hint, the state and a save
error live in `MediaCropStatus.vue`, the last element of the side column. It sticks to the bottom of the column
while the column scrolls, so the advice and its button stay in view with the help open, and it sets the
column's `scroll-padding-bottom` to its own height, so a field reached with the keyboard scrolls clear of it.
It is not a live region, because it changes while a gesture runs; a `KestrelUiLiveStatus` of its own speaks its
lines 700ms after they last changed and empties three seconds later, so an old advice is not read again. Only
the tile list and the side columns scroll, and the stage is a size
container whose content is sized from the dialog alone, so no warning moves the image.

Below 48rem (`$narrow` in `assets/scss/_crop-stage.scss`, `CROP_NARROW_QUERY` in `utils/media-crop.ts`) the
editor scrolls as one column: the tile strip, the stage, whose image is at most 40svh high so the side column
shows below it, and the side column, where the status block keeps its place after the fields. A tile of the
strip shows its warning as a label over the bottom of its preview, so a warning never changes the height of the
strip. The styles of `KestrelUiCropFrame`, `KestrelUiRectSelect`, `KestrelUiCropGuides`, `KestrelUiTabList`
and `KestrelUiInfoToggle` are bound to the admin root (`$root` from `assets/scss/_scope.scss`), which
`assets/scss/scope.test.ts` checks.

The help of each panel sits behind the info button of `KestrelUiInfoToggle`, closed by default; the stage keeps
a short description of its keys for assistive technology through `aria-describedby`. `useCropHelpPreference()`
remembers the help for both panels under `kestrel.mediaCrop.help`, and `useCropSnapPreference()` remembers the
"Snap to guides" switch of the ratio panel under `kestrel.mediaCrop.snap`, on by default. Both build on
`useStoredToggle`: one value per key for every editor of the page, stored as `on` or `off`, and kept in memory
for the page's lifetime when storage throws. While a drag, a pinch or the wheel snaps the crop, each lit guide
carries a label from `snapLabelKey` (`SnapGuide.kind` tells the middle of the image from the centre of the
focus, and the line tells the centre from a third); `usePanZoom` reports the guides a gesture ended on as
`settledSnap`, and the frame announces them once through `useLiveAnnouncer` and a `KestrelUiLiveStatus`, which
empties three seconds later. The plain wheel zooms finely, Shift with the wheel in large steps (a horizontal
delta counts when the vertical one is 0), and Ctrl with the wheel, which is how Chrome and Firefox report a
trackpad pinch, at the pinch speed. Safari reports a trackpad pinch as `gesturestart`, `gesturechange` and
`gestureend`; `usePanZoom` zooms by the change of their `scale` around the point under the fingers and ignores
them while a pointer is down, so a touch pinch, which the pointer events already carry, does not count twice.
Every cut the editor shows comes from the same `framing` functions the server renders with, so a tile, the frame
and the rendered `cover` variant of that ratio, which `KestrelImage` serves for a size or an art direction
entry, show the same part of the image.

### Media URLs
Every media file has exactly one public URL, generated by the module that stores it and returned as data
— `path` on the item, `path` on each entry of `variants[]` — never built from an id anywhere in
`layers/public` or `layers/admin`. `presetModuleConfig()` sets `publicPath: "/media"`
(`MEDIA_PUBLIC_PATH`, `layers/core/mount-path.ts`) on both `media-default` and `images-default`; the Node
server answers it directly, next to the `/api` mount `layers/core` uses for everything else. A base
pipeline `serveMediaFile` runs `media.serve` at `${MEDIA_PUBLIC_PATH}/:id/:name`; the `images` feature's
`serveImageVariant` runs `images.serve` at `${MEDIA_PUBLIC_PATH}/:id/variants/:file`. `server/plugins/kestrel.ts`
builds a second `createKestrelHandler` from the same booted instance, its trigger table filtered to
exactly those two patterns (`server/utils/public-media.ts`, `publicMediaRoutes`) and mounted with no
prefix (`mountPath: ""`); `layers/core/nuxt.config.ts` registers it as a Nitro server handler on
`${MEDIA_PUBLIC_PATH}/**`. The API's own media routes (`GET /api/media/:id`, `/api/media/folders`, …) stay
reachable only under `/api`.

With the `delivery` feature, both media modules also get `publicCopy: { prefix: "site/" }`, so the static
export holds a copy of every file at the same URL the live site uses — nothing to rewrite, so
`delivery-static` stores rendered output byte for byte. `assertMediaPaths`
(`server/utils/media-paths.ts`) runs once at boot, after `kestrel.start()`, and **fails the boot** —
not a warning — when either module's `publicPath` is not `/media`, when the trigger table cannot reach
`media.serve`/`images.serve` there, or, with `delivery-static`, when a loaded media module has no
`publicCopy` under the export's own prefix or `delivery-static.reservedPaths` is missing `/api`, `/admin`
or `/media`.

### Media availability
`images.attach` adds `available: boolean` to a media item: `false` while an eligible image still lacks
one of its declared variant paths, `true` otherwise (including for a file with no variants at all — an
SVG, a PDF, `images` not enabled). No item output ever lists a variant path without an object behind it,
so a page links what exists and needs no republish once a pending variant renders — only its `srcset`
width may change on the next render. The admin uses `available` to gate **insertion**: `MediaLibrary` in
picker mode, and `field/Media.vue` for a restored value, refuse an unavailable item
(`layers/admin/app/utils/media-insert.ts`, `isInsertable`), so a page's first render already links an
item's full set of variant paths. `KestrelMediaThumb` and the rest of the admin's media UI read `path`
from the item like the public layer does; nothing there builds a media URL from an id either.

## Static delivery / renderer contract
`delivery-static` (a backend module) renders every published locale of a page through whatever module
satisfies `renderer@2` and stores the result in the blobstore:

```ts
interface Renderer {
  formats(): string[];                                   // e.g. ["html"] or ["html", "pdf"]
  render(input: { type, id, locale?, path, format, document }): Promise<Result<
    | { kind: "rendered"; data: Uint8Array | string; contentType: string; extension: string;
        assets?: Array<{ path: string; data: Uint8Array | string; contentType: string }> }  // _nuxt/*, CSS — for hydration
    | { kind: "withheld"; reason: "redirected"; target: string }   // the address is not shown as a page
    | { kind: "withheld"; reason: "gone" }
  , RendererError>>;
}
```
`path` is the page's eventual public path (e.g. `/en/kontakt`); `document` is the resolved document
in the page's own locale. `packages/renderer-nuxt` implements this using `layers/public`'s own
Nitro rendering (`localFetch`); the contract test is
`@michaelthielemann/kestrel-contracts/renderer2.contract.test`.

**Build assets.** A statically served page needs the hashed `/_nuxt/*` files its markup and chunks load
(including lazy-chunk CSS listed only in Vite's `__vite__mapDeps` and Nuxt's app manifest under
`_nuxt/builds/`), so the renderer ships the *whole* build assets directory rather than walking
references: `layers/core/modules/build-assets` writes the file list of `.output/public<buildAssetsDir>`
into the `#kestrel/build-assets` template during `nitro:build:public-assets` (Nuxt fires it after
`copyPublicAssets`, before the server bundle is rolled up, so the list is baked into the server); the
Nitro plugin registers it as `buildAssets: { dir: app.buildAssetsDir, paths }` plus `baseURL` on the
`NuxtTarget`, unless `app.cdnURL` is set (the markup then points at the CDN and nothing is synced). The
renderer fetches every path through `localFetch` under the baseURL once per process (16 at a time), keeps
the bytes in memory and returns them with every render under site-relative keys; `delivery-static` writes
each key once per process (`<prefix>_nuxt/…`). An empty manifest is a publish
error, never a page without assets. `.gz`/`.br` siblings (`compressPublicAssets`) and `.map` files are
not exported. Old hashes are never deleted from the blobstore. Files in the consumer's `public/`
directory (favicons, fonts) are **not** part of `site/`; serve them next to it. `robots.txt` is written by
`delivery-static` unless its `robots` option is `false`.

**Publishing needs a production build.** Against `nuxt dev` the markup references Vite source URLs
(`/_nuxt/@fs/…`, `…?vue&type=style…`) that exist only on that dev server, so `render()` throws
(`target.dev`, plus a markup check as safety net) and every publish — including the one that runs on
each page save — ends in delivery state `error` with that message; the previously published file stays.
Run `nuxt build` and `node .output/server/index.mjs` to publish.

Site URL resolution: the primary locale is never prefixed (`/kontakt`), other locales are
(`/en/kontakt`); the start page is the document whose slug is `homeSlug` (default `home`).

### What the export holds

| Path on the static host | Written by | Lifecycle |
|---|---|---|
| `<path>/index.html`, the page; `<html>` carries `data-kestrel-delivery="static"` and `data-kestrel-build="<build id>"` | `delivery-static` through `renderer-nuxt` | per page and locale: written on publish, moved on a path change, removed on unpublish; replaced atomically on a filesystem store |
| `_nuxt/**`, the build assets and the app manifest (`builds/`) | `renderer-nuxt` assets | written once per process, never removed |
| `media/<id>/<name>`, `media/<id>/variants/<size>.<ext>` | `media-default`, `images-default` (`publicCopy`) | per media item, independent of page publishes; removed with the item |
| `redirects.json` | `redirects-default` | with every saved rule, and by `refreshRedirects` after moved pages are delivered at their new address (`delivery.deliveredPaths`, on `delivery.pathsChanged`), a second later at the earliest; read by the edge, never by the app |
| `sitemap.xml`, `robots.txt`, `llms.txt` | `delivery-static` (`delivery.exportIndexes`), from the database | about a second after every change that alters what they list, and at every start; read by crawlers, from the static host or from the Node server (below) |
| `llms-full.txt` | `delivery-static` (`delivery.exportLlmsFull`), from the stored HTML | after the re-renders queued before it; read by crawlers, from the static host or from the Node server (below) |

There is no separate data file: the page HTML is both what a visitor loads and what client navigation
reads. `/api` is not part of the static target. A deployment may forward it to the origin for features
of its own, but the exported app never depends on that route.

### The index files on the Node server

The Node server answers `/sitemap.xml`, `/robots.txt`, `/llms.txt` and `/llms-full.txt` with what the static
host would send, so a site started locally (`nuxt dev`, or a build started with `node .output/server/index.mjs`)
shows the files the export wrote. The `delivery` feature composes one pipeline per file, `serveSitemapXml`,
`serveRobotsTxt`, `serveLlmsTxt` and `serveLlmsFullTxt` (`INDEX_FILE_PIPELINES`,
`pipelines/delivery-names.ts`), each `delivery.readIndexFile:<file>` followed by
`authz.fields:indexFile?shape=file`, and routes it at `GET /<file>`. The step takes no request input: it
reads the blob `<prefix><file>` and answers its bytes as a binary result with the content type the export
writes the file with, the bytes' SHA-256 as `ETag` and `Cache-Control: no-cache`, 404 (`NOT_FOUND`) when the
export has not written the file and 503 (`TRANSIENT`) when the blob store fails. Like the media files, the
routes are answered on the site root by a handler of their own: `server/utils/index-files.ts`
(`createIndexFileHandler`) builds a `createKestrelHandler` from the booted instance whose trigger table holds
only these four routes and their `HEAD` twins, mounted with no prefix and with `application/xml` and
`text/plain` as inline types, so a browser shows the files rather than downloading them;
`layers/core/nuxt.config.ts` registers it on the four paths for `GET` and `HEAD`, and `layers/public`'s
`asset-404` middleware lets the four paths through. That middleware answers 404 with an empty body, before the router
and the renderer, to every path that ends in a file extension other than `.html`, so scanner paths never reach SSR.
It lets through `/api`, `/media`, the build assets (`app.baseURL` joined with `app.buildAssetsDir`), `/__nuxt`,
`/__nuxt_island`, `/_ipx` (these below `app.baseURL`), `/.well-known`, the four index files and every path the runtime key
`kestrel.serverRoutePrefixes` names (`NUXT_KESTREL_SERVER_ROUTE_PREFIXES`, a comma or whitespace separated list relative to `app.baseURL`; an
entry matches the path itself and everything below it). Without `delivery` the routes do not exist and the
handler answers 404. The same routes also answer under `/api`, as the media file route does. The handler
answers every request with the full body; neither it nor kestrel's h3 adapter answers `If-None-Match` with a
304, so the `ETag` is informational. `asset-404` and the routes match the four unprefixed paths, so the files
are answered only while `app.baseURL` is `/`; below another base URL they answer 404. The search index files are the
exception: with `search`, the same handler answers `GET`/`HEAD /_search/:file` below `app.baseURL`, where the browser
asks for them (`serveSearchIndex`, "Site search"), and with `data` it answers `/_data/:collection/:file` the same way
(`serveData`, "Collections as data files").

Nitro serves the app's public assets (`public/`, and `.output/public` in a build) before any server handler,
so a `public/robots.txt` of the consumer's own is what the Node server sends at `/robots.txt`. A static host
that serves the export at the root answers the four paths before a request reaches the Node server, with the
same bytes.

### How the browser tells an exported page from a live one

`renderer-nuxt` inserts `data-kestrel-delivery="static"` into the `<html>` tag of every page it renders
for delivery, after fetching it; no response of the Node server carries it. `isStaticDelivery()`
(`layers/core/app/utils/static-delivery.ts`, auto-imported) reads it in the browser and is `false` on
the server. Markup never depends on it, since the server renders every page as a live page and hydration
would mismatch; it switches two behaviours only, client navigation and `useApi()` reads.

`data-kestrel-build` is rendered by the app (`layers/public/app/plugins/build-attribute.ts`) on every
public page, live or exported, with the value of `useRuntimeConfig().app.buildId`, which the page
already carries in `window.__NUXT__.config`.

### Client navigation on a static page

With the marker present, `layers/public/app/plugins/static-delivery.client.ts` registers one global
route middleware. It skips the navigation that hydrates the page and any navigation that stays on the
same site path (`sitePath()`: `/about/` stands for `/about`). For every other
navigation it fetches the target's exported document (`<app.baseURL><path>`, `redirect: "error"`,
`Accept: text/html`), parses it with `DOMParser` (scripts in a parsed document never run), revives the
`__NUXT_DATA__` payload with devalue and Nuxt's payload revivers (`nuxtApp._payloadRevivers`, without
the `Island` reviver, so reading a page never fetches `/__nuxt_island/…`), and writes the payload's `data`
into `nuxtApp.static.data`, where `useAsyncData`'s default `getCachedData` looks outside hydration, the
same way Nuxt's own payload loader does. The keys the previous navigation added are removed first. The
target's `state`, `once` and `_errors` are not applied. A navigation that a newer one has superseded
(another click, Back, a hash link) while its fetch was pending does nothing when the fetch settles: it
neither writes data nor leaves for a document load.

The fetched document is used only when the request succeeds without a redirect, the status is 2xx, the
content type is `text/html`, `<html>` carries the marker and the running build's id, the payload is
embedded (no `data-src`), was rendered on the server (no `data-ssr="false"`), is a devalue array that
revives and holds no server component (island), names the target's site path as its `path` (Nitro records
it without `app.baseURL`; a base in front of it is removed only at a segment boundary), and holds
`site:<path>`. Otherwise the navigation becomes one document load of the target URL: `location.assign`
after a click, `location.reload` when the browser already shows the target (Back and Forward). The
console gets one warning per path naming the reason, and the host, or the edge in front of it, answers
the load with the page, a redirect or its 404. A link to a redirected path is therefore redirected by the
edge, since the fetch refuses the redirect; a link to an unpublished page ends in the host's 404; a page
of another build is loaded as a document. Requiring `site:<path>` keeps `[...slug].vue` from ever
missing its own data on a static page; a Nuxt page of the consumer that is not a page document always
takes the document load. Links are not prefetched, so a navigation costs exactly one request, the target's
HTML, which the HTTP cache keeps for a later reload of the same page.

The static host must not answer an unknown path with another page's HTML (an SPA fallback such as
`try_files … /index.html`): the path check turns that into a document load, and the wrong page then
hydrates into a client-side error page.

`/about/index.html` is a file path, not a page path: the Node server answers it with 404, as the API
does. On the static host the file exists; a document load of it hydrates as `/about`, because Nuxt
takes the route from the path the page was rendered for, and a client-side link to it fails the path
check and becomes a document load.

### `useApi()` on a static page

On a page with the marker, `useApi()` sends no `GET` or `HEAD`. It rejects with
`ApiError(404, "GET /api<path> is not available on the static site; a page's data comes from its HTML",
"STATIC_DELIVERY")` and warns once per request. The message names the full API path, so a refused
`/api/media/<id>` read is not mistaken for the media file URL `/media/<id>/<name>`, which the static host
does serve. Callers that treat a 404 as "nothing there", such as `useMediaItem()` and
`useSiteSettings()`, stay quiet. Other methods are sent unchanged; they need the origin and work only
where the static host forwards their path, and a write under `/api/` counts as admin for the IP allowlist. Reads
stay refused even then: a static page shows its published snapshot and never mixes in live data.

### Freshness of an exported site

Each exported page is a snapshot of its last publish, including the shared data it embeds: settings,
navigation, locale links, resolved link paths and media metadata. Client navigation reads the same
snapshot a full load of the target shows. Within one visit the header and navigation come from the page
the visitor entered on, since every new layout instance reuses the settings key that is still alive, and
the content comes from each target page. A settings change, a renamed page or any other change a page
shows renders the affected pages again in the background (see "Dependent re-rendering"). Until the last of
them is done, one visit can show pages of different ages, a locale switch reads the target's settings as
last rendered, and a link to a renamed page answers 404 through a document load; no redirect is created
automatically. After a new build, pages not yet rendered again carry the old build id, and navigating to
them is a document load until their background render has run.

### Only public data in an exported page

An exported page, and therefore the data client navigation reads from it, holds only what an anonymous
visitor may see on that published page: no draft, no preview, no unpublished translation, no internal
media field, no timestamp, no user or audit data. Five things keep it so.

1. **The render is anonymous.** `renderer-nuxt` calls `NuxtTarget.fetch(path, onProblem)`, and the
   layer's target (`layers/core/server/utils/renderer-target.ts`) is `nitro.localFetch(path)`: a new
   in-process request without cookie, `Authorization` or forwarded headers, whatever request triggered the
   publish. Its `context` carries only `onProblem`, which takes what the render leaves out
   (`layers/core/app/utils/render-report.ts`) and never reaches the page. Every read during the render runs with the anonymous role's grants and the public status
   filters. Previews never render on the server (`/_preview/**` is `ssr: false`).
2. **The server cuts every public read.** Each read an anonymous caller reaches ends with
   `authz.fields` (see **Public reads and field grants**), so the render receives only the fields the
   anonymous grants name.
3. **Navigation data is the exported HTML.** Nothing reaches the browser by navigation that the page's
   own HTML does not already hold.
4. **The layer stores public shapes.** `site:<path>` is `toPublicPage()` of the `resolvePage` answer: the
   page without its timestamps; `site:locales:<id>:<locale>` is `{ locale, path, current }[]` of published
   siblings; `site:settings:<locale>` holds the five fields of `toSiteSettings`; `media:<id>:<locale>` holds
   what `toPublicMedia()` (`layers/public/app/utils/public-shapes.ts`) keeps: no library folder, no
   timestamps, no tool or model behind the file or its texts, no variant counts, no variant state, and an empty `variants` list for an item a preset
   without `images` answers. On the export these transforms change nothing, since the render is
   anonymous; on the Node site, with the derived grants, they keep a signed-in editor's page data equal to
   a visitor's. A consumer who narrows the `pages` grant in `roles.anonymousFields` narrows only the
   visitor's answer: the editor's page data then keeps the fields visitors lose.
5. **A test that fails on a leak.** `layers/public/static-export.e2e.test.ts` (run with
   `KESTREL_STATIC_E2E=1`) builds the playground, publishes a German page whose English translation is a
   draft, a draft page, a media item in its own folder and an English page whose German original is a
   draft, runs Publish all as a second user and waits for its background renders, and checks that none of
   their marker strings reaches any exported file, that every payload key keeps its public shape, and that
   an exported payload equals an anonymous render of the same path, and that the Node origin renders every
published page the same for a visitor, a signed-in editor and an editor who logged out. It runs once with the inline event
   delivery and once with the queue (`KESTREL_PLAYGROUND_EVENTS_QUEUE=1` on the same build), and in both
   changes the settings, a media item's alt text and a page's slug to check that exactly the pages showing
   them are rendered again. The build takes the layer `e2e/fixtures/faulty-layer` in as well (`KESTREL_E2E_LAYER_DIR`),
   whose block fails in every way a block can, to check that such a page keeps its file.

A consumer's own `useAsyncData` results are exported the same way; `docs/consuming-kestrel-web.md` §8
lists the rules for them.

### Dependent re-rendering

An exported page is refreshed when content it shows changes. The recording and the marking are
`delivery-static`'s (its README, "Dependent outputs"); the layer supplies what they need:

- **Reads happen where they can be seen.** A render is `nitro.localFetch(path)` in the process and async
  context of the publish; every `useApi()` read of the page, its layout and its blocks goes through the
  in-memory Nitro handler to the kestrel instance, whose providers note what they answer. The layer keeps
  no server-side cache of `/api` answers, which would hide such a read. `presetModuleConfig()` sets
  `rendererReadsDocument: true`, so a render that did not read its own page (a lost read scope) is stored
  with unknown dependencies and re-rendered on every change instead of going stale. It also sets
  `maxAgeSeconds: 86400`, so a page whose read was never seen (a cache kept across requests) is re-rendered
  after a day at the latest.
- **Every change raises an event.** Collection writes already emit `<event>.created|updated|deleted|…`;
  `setSettings` and every single collection's `set<Name>` gain an atomic group and emit
  `settings.updated` / `<name>.updated`. `features/delivery.ts` composes one dependents pipeline per
  collection plus `settingsDependents` and `mediaDependents`; `definePreset()` drops each dependents trigger
  whose event neither a composed pipeline (after `exclude` and `overrides`) nor a configured module
  (`MODULE_EMITS`: `images-default` raises `images.variantsChanged`) emits, so boot has no trigger without
  an emitter.
- **Renders run outside the request.** With `eventsQueue`, `delivery-static` raises `delivery.outputStale`
  per marked page and language (`render: "events"`), `republishOutput` renders it and `refreshLlms` writes
  `llms-full.txt` after a coalesced `delivery.llmsStale`; both run in the queue's `pages` lane (`lanesFor`).
  Without the queue, `render: "background"`: the module's own loop renders in the marking process.
  `definePreset()` refuses a render mode that does not match the event delivery module, and a lanes config
  that leaves the two pipelines out of a lane of their own.
- **Index exports are requested, never run in the request.** Every pipeline that changes what
  `sitemap.xml`, `robots.txt` or `llms.txt` list ends in `delivery.requestIndexes` (`REQUEST_INDEXES_STEP`).
  With the queue that raises `delivery.indexesStale`, and `refreshIndexes` (`delivery.exportIndexes`) runs
  in a lane of its own, `indexes`, so a re-render backlog never holds the index files back; `checkPreset()`
  refuses a lanes config that puts anything next to it (`preset/index-exports-lane`). The queue's `delayMs`
  (`delaysFor(features)`, `INDEX_EXPORT_DELAYS` in `pipelines/index-delays.ts`) holds `refreshIndexes` back
  1000 ms and `refreshLlms` 3000 ms, so one export follows a burst of saves and llms-full.txt trails the
  re-renders a save marks in the main lane, and with `redirects` `refreshRedirects` 1000 ms, so one `redirects.json`
  follows many moved pages; without the queue the same constant sets delivery-static's
  `dependencies.indexesDelayMs`. Neither is a `presetModuleConfig()` option, like the lanes, and
  `checkPreset()` refuses a configured `delayMs` or background `indexesDelayMs` with other values
  (`preset/index-export-delays`).
- **A deploy re-renders.** The Nitro plugin runs `deliveryBuildCheck` after `start()` with
  `<buildId>|<siteUrl>` as the build key (`server/utils/build-check.ts`: `useRuntimeConfig().app.buildId` and
  the normalised `public.siteUrl` (`NUXT_PUBLIC_SITE_URL`), the URL the pages build their canonical link from;
  `siteUrlMismatch` warns when delivery-static's `siteUrl` differs), except in dev, before it reports
  ready. A new build or a changed site URL marks every output, so every page is rendered, and its
  dependencies and absolute URLs recorded, by the deployed code. The pipeline ends in
  `delivery.requestIndexes`, so every start exports the index files once. When replication-sqlite (or else
  backup-blobstore) is configured on persistence-sqlite's database file, its `checkRestored` step
  (`restoreCheckSteps()`) runs directly before `delivery.checkBuild`, which reads the restore it reports and
  then marks every output as well. A check that answers `restored: true`, once per reported restore, is
  followed by `syncPublicMedia` before the start reports ready, so the public media copies match the restored
  rows; a later start whose check succeeds leaves them alone. A check that fails at a step after
  `delivery.checkBuild` (the run's `step` lies behind it in `deliveryBuildCheck`) may already have stored a
  restore and answers no result that tells, so the sync runs then whether a restore was reported or not, at
  every start that fails this way; a failure at `delivery.checkBuild` or before it leaves the restore to the next
  start.
- **The admin reads the backlog.** `pagesStaleStatus` feeds `useStaleStatus()` (polled every two seconds
  while pages wait; after Publish all or Retry (`watch()`) until the index export and, with `llms.full`, the
  llms-full.txt export have recorded a newer outcome, for at most a minute; a drained backlog replaces that wait
  with one for an outcome newer than the drain-time status: of the llms-full.txt export that trails the
  re-renders, for at most a minute from the drain, or, without `llms.full`, of the index export a last
  re-render asks for when it moved a page or started or stopped serving one, for at most the `refreshIndexes`
  window plus two polls; paused while the document is hidden; the polite live region reads out the first
  outcome of each export after `watch()` or a drain that failed or was skipped, even one that repeats the
  failure before it, and within that wait or without one only an outcome that starts to fail or to be skipped
  or fails with another error) for System › Static delivery, which also lists
  the last index export, named by the files the admin schema says are written (`robots` and `sitemap` from
  `robotsOf()` and `sitemapOf()` in `server/utils/admin-schema.ts`), and, while the schema carries
  `llmsFull: true` (`llmsFullOf()`, from delivery-static's `llms.full`), the last llms-full.txt export from its
  `exports` (`SystemDeliveryExports.vue`) with the pages it lists without their text, which `pageTypeStatus` names, and `DashDeliveryStaleAlert.vue`; the same list carries one line for the
  robots.txt policy from the schema's `robotsPolicy` (`robotsPolicyOf()`: `policy` and `source`, `config` for a
  `robots.policy` in the entry's own config, `env` for one the preset took from `KESTREL_ROBOTS_POLICY` or one in the config that equals it, `default`
  for none, where the module decides by the running process's `NODE_ENV`), with a warning for a default that lets
  crawlers in; the field is absent when `robots` is; the publish status rows carry `stale`, `staleFailed` and `staleError` for
  the editor's delivery line. The save and delete messages fold only the `publishPage`/`unpublishPage`
  entries of `_events` (`ownDeliveryStatus()`), since a save now also queues marking work.
  The schema's `reports` (`{ links?: true, references?: true }`, absent when empty) names the report whose module
  drops rows for the caller: `server/api/admin/schema.get.ts` runs the pipelines `linksReportScope`
  (`links.reportScope`) and `referencesReportScope` (`references.reportScope`) with the caller's headers, under the
  trigger name `GET /admin/schema`, for each report that is composed (`reportScopesOf()` in
  `server/utils/report-scope.ts`). Only an answer `{ filtered: false }` means nothing is left out; a failed run or a
  missing scope pipeline counts as scoped. The trigger name has to start with a reading method: under any other, kestrel
  refuses a request with the session cookie that does not state its origin. System › Defekte Verweise words its
  status chip and empty text per report from it (`SystemReferences.vue`).

## `NUXT_PUBLIC_SITE_URL`
`layers/admin` reads `runtimeConfig.public.siteUrl` (env `NUXT_PUBLIC_SITE_URL`) for anything that needs
the public site's absolute base URL — the editor status's "open page" link, shown once a page is live
(`EditorStatus.vue`, computed in `pages/admin/[collection]/[id].vue`) — and the SERP preview
(`SeoFields.vue`). Empty by default; set it in a consumer's `.env` once the public site has a real host.
Under `nuxt dev`, `modules/dev-site-url` gives an empty value the dev server's own origin: on Nuxt's `listen`
hook, before the Nitro dev worker starts and reads its environment, it sets `NUXT_PUBLIC_SITE_URL` to the
listener's URL, normalised (protocol, host, port and `app.baseURL`; `localhost` for a server bound to every
interface, brackets around an IPv6 address, `https` with `--https`), and records the value in
`__KESTREL_DEV_SITE_URL__`, so that a restart on another port replaces it while a value set by hand stays.
The runtime config, `presetModuleConfig()` and a hand-written `delivery-static` entry (consumer guide §3) that reads the variable
all see the same URL, so `siteUrlMismatch` stays quiet and the warning about a missing site URL is not
printed. A production build never derives one.
With `delivery`, `presetModuleConfig()` reads the same variable, normalises it with `normalizeSiteUrl` from
`@michaelthielemann/kestrel-delivery-static/site-url` and passes it to `delivery-static`'s top-level
`siteUrl`, from which sitemap.xml, robots.txt's `Sitemap:` line and llms.txt are built; it has no option of
its own for the site URL. The server plugin keys `deliveryBuildCheck` by the normalised `public.siteUrl` and
warns at start when `delivery-static`'s `siteUrl` differs from it (`siteUrlMismatch` in
`layers/core/server/utils/build-check.ts`). `[...slug].vue` builds the canonical link and `og:url` with `canonicalUrl()`
(`layers/core/app/utils/canonical.ts`), which uses the same `normalizeSiteUrl` and `pageUrl`, so a page's
canonical URL is its sitemap `<loc>`; `config.test.ts` pins that. The path is the same too: `presetModuleConfig()`
passes `prefixPrimary` to `delivery-static` as well as to `site-default`, `definePreset()` adds `prefixPrimary=true`
to the `site.resolveLinks` rules of the public reads when `site-default` has it, `siteModelProblem` refuses to boot
when either module differs from `shared/model` (as `siteDataProblem` does when `shared/data.ts` names a collection without
data files), and `server/prefixed-export.test.ts` checks an export with every
locale prefixed. That subpath imports nothing, which is why
it is the one delivery-static import the UI layers may make (`kestrel/no-backend-in-ui-layers`).

## Public site (`layers/public`)
`app/pages/[...slug].vue` resolves `/api/site<path>` through `useApi()` (in-process `localFetch` during
SSR), renders the document with `KestrelBlockRenderer` and sets `<head>` from `seo`. The renderer gives a block
component only the stored values named exactly like one of its declared props (`utils/declared-values.ts`). Its data keys are
deterministic, so a server-rendered key is found again on client navigation of a static page: the page
under `site:<site path>` (`sitePath()` maps `/about/` to `/about`), its locale
links under `site:locales:<id>:<locale>`, the site settings under `site:settings:<locale>`
(`useSiteSettings()`, shared with the layout) and media items under `media:<id>:<locale>`
(`useMediaItem()`). A key that depends on the locale carries it instead of watching it, since inside a
page the route, and with it the locale, is fixed for that page's instance.
`app/layouts/default.vue` draws header (site title + `settings.navigation`, resolved — see below),
locale switch (`_translations` decides which locales exist) and footer; `app/assets/css/site.css` is
imported only there, so admin and site styles never mix. Locale comes from the path (`/en/…`;
`prefixPrimary` from `shared/model.ts`).

`app/app.vue` renders Nuxt's `<NuxtRouteAnnouncer />` next to `<NuxtLayout>`, so it survives the layout being mounted anew
on every route change (`[...slug].vue` keys its page by path). The announced text is `document.title` after the render.
`app/plugins/route-focus.client.ts` hooks `page:finish` and calls `focusMain()` (`app/utils/focus-main.ts`: `#site-main`,
`preventScroll`) when `route.path` differs from the previous route's path. The previous path starts as the path at plugin
setup, so the first `page:finish` after hydration is quiet; a query-only change, a hash that names an element, a path
under `/admin` and a missing `#site-main` do nothing. With a page transition the element is looked for once
`~transitionPromise` has resolved. `app/plugins/unknown-anchor.client.ts` wraps `router.options.scrollBehavior` after
`app:suspense:resolve` and answers the top of the page where the router would scroll to an anchor another path does not
have. `app/error.vue` replaces `app.vue` while it shows, so neither the
announcer nor the plugin reaches it: its `<main id="site-main" tabindex="-1">` takes the focus itself when it mounts
after hydration. `#site-main:focus` has no outline: the landmark is no control, and the skip link keeps its own focus style.

`useMediaItem()`, `useSiteSettings()` and `useCollectionData()` treat a `404` as "nothing there": the media item is `null`,
the settings are empty and the collection is `unavailable`, without an error. During the server render the `404` of a
collection is a render problem all the same (`servedDataReader()` in `layers/public/app/utils/served-data.ts`): the data
route answers from the database, so it means wrong wiring or an unknown language, each with a code of its own in
`MISSING_DATA_CODES` of `renderer-nuxt`'s `static-marker`. Any other failure sets the composable's `error` and leaves `data` as before (`null`, or
the empty settings). During the server render it also records a render problem for the page, which the response
header `x-kestrel-render-problems` counts like a block that was left out; a page rendered on request still answers `200`
without the image, the share image or the site texts, and the export refuses it. `useSanitizedHtml()` cleans on the server with
`cleaningGuard()` of `kestrel-contracts/helpers/markup`, the limits a write is held to. For a text over them it renders `''` and records a problem of
kind `text` with the block, the field and the reason: `BlockBoundary` provides the block's place and props (`BLOCK_CONTENT`), and
`fieldOfText()` in `utils/text-source.ts` finds the field that holds the text, since a block hands over the text alone. The settings are shared by the layout, the page and the preview, so one failed read is recorded once per render.

#The document title and `<html lang>` are set by the pages themselves (`[...slug].vue`, `_preview/[key].vue`):
`title` = SEO title or page title, `titleTemplate` appends the site title from `settings.title`. A consumer
layout does not have to repeat this; it only renders the chrome. `[...slug].vue` also sets `og:site_name`
to `settings.title` and, with a site URL, `<link rel="canonical">` and `og:url` to the page's own path in
its locale (`_paths[locale]`, else the requested site path) under that URL.

`<meta name="description">` and `og:description` follow the same shape: `metaDescription(seo.description,
siteSettings.description)` (`app/utils/site-settings.ts`) takes the page's SEO description and falls back
to the `description` field of the `settings` singleton in the current locale — a blank-only value counts
as unset, and when both are empty no meta tag is rendered at all. The site value reaches the page through
`useSiteSettings()`, whose mapping (`toSiteSettings`) lives next to it in `app/utils/site-settings.ts` so
it can be unit-tested without Nuxt. In the admin, `SeoFields.vue` shows that inherited value as the
description field's placeholder and in the SERP preview (`useSiteDescription(locale)` reads
`GET /settings` once per mount and locale; a failed request is not remembered and is retried on the next
mount or locale change; the preview shows a note instead of the no-description text while the value is missing
because of a failed request), so an empty field shows what will actually be delivered.

## Collections as data files

`shared/data.ts` is built with `defineCollectionData()` (`layers/core/collection-data/`), whose types know every field
of the content types; the file imports nothing from the server. `presetModuleConfig({ data })` turns it into
`data.collections` of `delivery-static` (`deliveryDataConfig`, `pipelines/collection-data.ts`): it adds the live state of
the workflow, the target type of each referenced entry and the names of the search hits. `features/delivery.ts` reads
the result off the module list and composes `serveData` (`GET /_data/:collection/:file`, ending in the `indexFile` field
cut) and, with `eventsQueue`, `refreshData` on `delivery.dataStale` in the lane `data`. `/_data` is reserved like
`/_search`.

The files are public, and `authz.fields` never sees them. `definePreset({ data })` therefore compares every published
path with the anonymous grants (`pipelines/collection-data-check.ts`) and stops for one beyond them that
`confirmPublic` does not name. The names of the published fields come from `publishedDataFields()` of `delivery-static`,
the function that also builds the files, so the check and the export cannot disagree. A confirmed path is a note of the
composition: logged at the start and reported by the upgrade tool as `preset/data-public-beyond-grants`.
The same check compares each `liveWhen` with the live state of the workflow and with `where`, which only a hand-written
module list can leave out, and warns of a collection `shared/data.ts` offers to a search that does not name it.
`pipelines/export-paths-check.ts` stops the start for a `reservedPaths` of `site-default` or `redirects-default` without
`/_search` or `/_data` while the export writes there; `delivery-static` reserves its own folders.

`useCollectionData()` (`layers/public/app/composables`) reads them. On the server it asks the route in the same process,
through `$fetch` and not `useApi()`, so the render records what it read and the page is rendered again when an entry
changes. The result, the first `limit` entries and the counts, is an ordinary `useAsyncData` value. In the browser
`utils/data-files.ts` fetches the files, over `utils/exported-file.ts`, which `useSiteSearch()` shares: one request per
file and tab, aborted when its last user unmounts, asked for again after five minutes. When that fails, the held file
stays in use without a word (`loadExportedFile()`); `refresh()` and the second reading of a split collection go through
`renewExportedFile()`, which rejects and does not count the held file as checked. `readEntries()` starts over once
when two parts carry different revisions. The new entries are listed together with the index over them, so a query that
is on never shows the whole list in between. A use with a `filter` or a compare function has a key of its own from `useId()`,
since two such uses cannot be told apart by their options, and reads the page data only while hydrating; after a client
navigation it loads the file. Entries the page carries in another order than the files never count as complete, so the
file is read before they are arranged anew. `reveal()` reads one part after the other until it meets the entry. With the
option `anchor`, `utils/entry-anchor.ts` follows links to entries: it listens to `router.afterEach()`, which also reports
a navigation to the address the page is on already, and keeps a register of the lists per app and collection, of which
the first names its elements. On the
server a list without a limit and with more than 100 entries is logged by `reportLargeList()`; the page is complete, so
the `x-kestrel-render-problems` header does not count it. Rich text is told from text by its form, because the type-only import leaves no field types
at run time.

## Site search

The preset option `search` sets `search.enabled` of `delivery-static` and reserves `/_search`; `features/delivery.ts`
reads it off the module list and composes `serveSearchIndex` (`GET /_search/:file`, ending in the `indexFile` field
cut) and, with `eventsQueue`, `refreshSearch` on `delivery.searchStale` in the `pages` lane. The handler for the index
files at the site root answers it, `asset-404` lets `/_search/<name>.json` pass, and System → Delivery lists
`exports.search`. `e2e/specs/flows/site-search.spec.ts` follows a page from the export to a search and out again.

`app/composables/useSiteSearch.ts` (`layers/public`) holds the state, `app/utils/search-data.ts` the loading: one file per URL and tab, shared
by its users, the request aborted when the last one unmounts (`app/utils/exported-file.ts`). `app/utils/site-search.ts` is the pure part: parsing the
file, normalisation, matching, ranking and the highlight segments. MiniSearch is imported with `import()` in the
composable only, in the browser only, and `layers/public/nuxt.config.ts` turns prefetch and preload off for its
chunk; `layers/public/site-search-bundle.e2e.test.ts` builds a site with and without a search and checks both.
The choice of a collection filters the matches after the ranking, so the counts of all collections come from one search.
It belongs to one use of the composable, unlike `query`: a second search on the page that has no filter would otherwise be
narrowed without a word. The block keeps it in `useState()` for the way back from a hit.

`utils/search-data.ts` loads what a search looks through: the index file, then the data files its `collections[].source`
name, over the reader `useCollectionData()` uses, so a file both need is fetched once. The entries become part of one
MiniSearch index with the pages (`utils/search-sources.ts`); the address of a hit comes from `searchTargetsOf()` of
`delivery-static/search-format`. `anchored` in the file tells whether the delivered page has elements with the anchor at
all: if it has one, every hit names its own, since the list shows the others on request. A data file that fails leaves
the search working without its entries, `incomplete`. A page repeats the entries it lists, so `withoutRepeatedPages()`
drops it from the hits of all collections: when one entry that leads to it holds every word it was found by, and every
term found on it stands in such an entry. It compares terms, because a query of `Preis` finds "Preise" on the page and
"Preisträgerin" in the entry. A heading counts as text there, because a list shows its entries' names as headings. The
hits of the page's own collection and their number keep it, so a search in the pages alone finds it.
With the `fragment` option, `utils/sync-search-fragment.ts` keeps the term in `#<name>=…` through
`history.replaceState`, not the router, whose navigation would scroll; `playground/app/pages/search-link.vue` uses it.
The layer renders no search interface: `playground/app/blocks/Search.vue` and the block of the `create-kestrel`
template are the same file, as are the two components it uses, `SiteButton.vue` and `SiteField.vue` in `app/components`.
The layer has neither: it ships no look for a site.

## Layouts
`[...slug].vue` and `_preview/[key].vue` opt out of Nuxt's route-meta layout (`definePageMeta({ layout:
false })`) and render `<NuxtLayout :name="resolvePageLayout(page.layout)" fallback="default">`
themselves, so the record's own `layout` column — not the route — picks the frame.
`resolvePageLayout` (`app/utils/page-layout.ts`) coalesces every empty/non-string form to `'default'`;
an unknown (e.g. deleted) name passes through unchanged and `fallback` catches the miss at render time,
so a page never renders with no frame at all. The offered names come from `#kestrel/layouts`
(`kestrelLayouts: string[]`) — every layer's and the consumer's `app/layouts/*.vue`, minus the admin
shell, collected by `layers/core/modules/blocks/index.ts` in the `app:resolve` hook (Nuxt has already
done the layer-ordered, name-first dedup) and written to a `kestrel-layouts.mjs` template. The public
layer ships `app/layouts/default.vue`, so a consumer with no layouts of its own still renders normally.

### The rendered page in state
`useSitePage()` (`app/composables/useSite.ts`) is a `useState<PublicPageDocument | null>('site:page', ...)`,
written reactively — not in `onMounted` — by both `[...slug].vue` and `_preview/[key].vue` as soon as
`page` resolves, so it is set before their `<NuxtLayout>` (and therefore the layout's own components,
e.g. a header) renders on the same pass, on the server and the client alike; a layout/component that only
reads it (never assigns) stays consistent between SSR and hydration. It carries the same page
`KestrelBlockRenderer` gets, without its timestamps, including any consumer-defined field beyond the
reserved ones (via the page's inherited index signature) — a layout reaching for a per-page value (e.g. a
page-specific header CTA) reads `useSitePage().value?.someField` and casts it itself; kestrel-web has no
notion of that field's name or type.

### Preview
`BlockPreview.vue` (`layers/admin`) shows the editor's live preview as an `<iframe :src="/_preview/<key>?embed=1">`
instead of rendering `KestrelBlockRenderer` in the admin DOM — the iframe runs `_preview/[key].vue`
through the public layer's own layout and CSS, so header/menu/footer and site styles render for real and
never leak into the admin bundle. The snapshot channel (`layers/core/app/utils/preview-channel.ts` —
`sessionStorage` + `BroadcastChannel`) keeps the iframe's content in sync with unsaved editor changes;
`BlockPreview` also publishes a snapshot synchronously before the iframe's first load so
`readPreviewSnapshot` on mount already has data.

The block editor (`BlocksBody.vue`) places structure, preview and inspector in three columns of 248 px, the rest and
288 px. Up to 1000 px structure and inspector share the first row and the preview takes the full width below them.
On a phone (`useIsPhone`, 640 px) one column shows either the structure, with the preview below the tree, or the
fields; `useEditorPanelView()` holds that choice, a switch above the column changes it, choosing a block shows its
fields, and a viewport that narrows to phone width with a block selected keeps its fields in view.
`BlocksPreviewPane.vue` wraps the preview on a phone and starts it collapsed behind a disclosure button with
`aria-expanded`; the iframe is not mounted while it is collapsed. The choice is remembered per browser under
`kestrel.pageEditor.preview` by `usePagePreviewPreference()`, built on `useStoredToggle`.

`BlockPreviewBar.vue` holds the size buttons, the shown width with its scale, and the fit, reload and new-tab
buttons. Width and height fields show for "Free" only. It is reached by its size button or by the shown width, a button
that also moves the focus into the width field; both start from the size shown. `usePreviewViewport()` keeps the size
in the cookie `kestrel-preview-viewport`.

`BlockPreview`'s `buildPreviewSnapshot` builds `PreviewDocument` from `ctx.values` generically:
`id`/`slug`/`title`/`body`/`seo`/`layout` stay explicit (editor-owned or, for `body`, sourced from the
live block tree rather than raw form state), and `buildPreviewDocument` (`preview-channel.ts`) then
copies every other renderable field (`Object.keys(pageFieldsBindings.value.fields)` — the same set
`PageFieldsPane` renders) across from `values` by name, so a consumer field never needs
`BlockPreview.vue` to know its name. `_preview/[key].vue` turns the snapshot back into a
`PublicPageDocument` with `previewPageDocument` (same file), which spreads the whole `PreviewDocument`
through and then pins `status`/`shareImage` to `null` — those two are never meaningful in a preview.

The editor and the preview iframe are different documents, so block selection crosses that boundary via
`postMessage`. `app/utils/preview-messages.ts` defines four message shapes: `kestrel-preview:select`,
`kestrel-preview:selected`, `kestrel-preview:ready` and `kestrel-preview:zoom`. `parsePreviewMessage` checks `event.origin` against
`window.location.origin` on both sides and drops anything else, and `BlockPreview` also checks
`event.source` against the iframe's `contentWindow` before acting on a message. The preview page posts
`ready` from `onMounted` once its own message listener is registered (client-only mount plus an awaited
`useSiteSettings` in the layout otherwise make the very first `select` reply arrive too early to be heard);
`BlockPreview` replies with `selected` on `ready` and on every `selectedId` change, with the name of the selected block
as `label`, which the preview page draws as a tab on the selection frame (`.block-marker__name`, hidden from assistive
technology), and sends `zoom` (a finite scale
greater than 0) on `ready` and on every change of the preview scale; the preview page, which only accepts messages
from `window.parent`, writes it to `--kestrel-preview-zoom` on `<html>`, and the block frames widen by the inverse
factor so they stay visible when the page is scaled down. `?embed=1` puts
`KestrelBlockRenderer` in `editable` mode inside the preview page — a block click posts `select` to
`window.parent`, the parent replies with `selected` to keep the tree pane and the iframe's outline in sync.
A capture-phase `click` listener on the preview page's `document` prevents default on any `a[href]` click
(stopping in-iframe navigation, including `NuxtLink`s in the layout's header/footer) and deselects when the
click did not land on a `.block-marker`, covering clicks on blocks, on chrome outside the article, and on
empty canvas alike.

A block is selected by keyboard or screen reader through a `<button>` of its own (`.block-marker__select`), laid over
the block as the first child of its wrapper: it contains nothing, so the block's content and the blocks nested in it
stay readable beside it, and it lets pointer events through, so a click reaches the block and then the wrapper. Its
accessible name is the block's type label, its alias, its place among its siblings and, for a nested block, the
blocks around it and the slot, plus whether it is hidden. `usePreviewBlockNames` builds it in the admin's language
with the functions the block tree uses (`blockTypeLabel`, `blockDisplayName`), never from the block's content, and
sends it as `blockNames.markers` in the preview snapshot; a block without such a name is named by its type.

`?embed=1` also adds a `kestrel-embed` class to `document.documentElement`; `site.css` neutralises
`body { margin: 0 }` under that class. `BlockPreview` sizes the iframe itself (not its document) from the
width/height inputs, scaling it for the viewport presets; when height is `"auto"` it fills the space
available in the admin's preview stage, measured with a `ResizeObserver` on that stage container. The
refresh button republishes the snapshot and forces a reload by reassigning the iframe's `src`
(`iframe.src = ''` then back), since `contentWindow.location.reload()` can throw or reload the wrong
document once the user has navigated inside the iframe.

### Untranslated pages
`GET /site<path>` finds a page only through the requested locale's own slug and answers the values of that locale
alone: no pipeline of the preset resolves a page or an entry of a mounted collection with `fallback=true`,
`delivery-static` renders without a fallback, and `checkPageFallback` (`layers/core/pipelines/page-fallback.ts`)
refuses either in the composed preset; `bootedPageFallbackProblems` judges the booted pipelines an HTTP trigger reaches by
the same rule, for the server at its start and for `layerHostProblems`. Only a read behind `authn.requireUser` may ask for
the default language. So the live answer, the static export and the preview of a translation hold the
same values. The response carries `_translations` (which locales have all required localized fields). A translation
with a slug of its own that lacks another required field resolves, but does not exist in the locale
(`isUntranslated` in `layers/public/app/utils/untranslated.ts`), and `[...slug].vue`
applies `shared/model.ts`'s `untranslatedPages` policy — `"redirect"` (302 to the primary-locale page)
or `"notFound"` (404) — so a consumer never serves a page whose content for that locale wasn't released.

### Redirects
When a `redirects` content type is configured (`kestrel-redirects-default`), `GET /site/*path` may
answer `{ redirect: { to, status, maxAge? } }` instead of a document — a rule matched ahead of page resolution.
`[...slug].vue` checks the `/site` response for a `redirect` key before treating it as a page
and calls `navigateTo(to, { redirectCode: status, external: /^https?:/.test(to) })`, which answers a
real 30x during SSR and performs the equivalent navigation client-side. With `maxAge`, which only the
redirect of a moved page has, the 30x carries `Cache-Control: private, max-age=<maxAge>`
(`redirectCacheControl`). Rules are edited under
**System → Redirects** (a `field/Repeater.vue` over the `rules` json field); a 400 from `PUT /redirects`
(`redirects: Row N: …`) is mapped back to that row by `useEditForm`.

### Navigation link resolution
`settings.navigation` entries store a `link` value (internal/external only — the same shape the admin
`link` field emits, restricted to those two types here), not a raw path. `getSettings`
(`layers/core/pipelines/base.ts`) appends `site.resolveLinks:settings` after `content.get:settings`, the
same step `resolvePage` runs over page bodies, filtered to `status=published` — a link to an unpublished
or missing page comes back with `broken: true` set inline on the link value itself, not nested under a
separate `_links` key, and without a `path`. `useLinkHref` (`app/composables/useLinkHref.ts`) turns a
resolved entry into an href (`null` for external/email/tel with no value, or a broken internal link);
`default.vue` renders `item.children` one level deep and a broken entry as plain text, never a dead link.
The admin editor loads the settings, as every single collection, from `getAny<Name>` (`GET /admin/<name>`,
`singleEditorRead()` in `collections.ts`), which answers the stored document: without link resolution, without the
workflow filter and with the hidden blocks. It asks for `<name>.write`, since a save replaces everything this read
answered. A role that may only read gets `get<Name>` in a form that is view only. `useEditForm`'s `rebaseline` strips
`path`/`broken` off any internal link value before it becomes the form's baseline (`stripLinkResolution` in
`layers/admin/app/utils/edit-form.ts`), so that a project whose own admin read resolves links does not send them back
into `PUT /<name>`, where the write schema's `additionalProperties: false` refuses them.

## Renderer (`packages/renderer-nuxt`)
Kestrel module `renderer/nuxt` fulfilling `renderer@2`: `render({ path })` calls the running Nitro's
`localFetch(path)` (under `app.baseURL`) and returns the SSR HTML, marked with
`data-kestrel-delivery="static"`, plus the complete build assets directory; a dev server is refused — see
"Static delivery / renderer contract" above. A page without an `<html>` element, without an embedded
`__NUXT_DATA__` payload, rendered with `ssr: false`, or keeping its payload in a separate `_payload.json`
(an `isr` or `cache` route rule) is refused with `RENDER_FAILED` naming the cause, since it could not
hydrate on a static host. The core layer's
Nitro plugin registers `localFetch`, `baseURL` and the build-assets manifest via `setNuxtRenderer()`
before `boot()`, so `delivery-static` renders inside the same process when a page is published.
A page whose render left out a block, data or a text is refused with `RENDER_FAILED`: the public layer's
`render-problems.server.ts` plugin hands each problem to the reporter in the request context, and the renderer writes
them into the message (`renderProblemsReason()`), which the admin reads back with `renderFailureOf()`.
A problem carries a `code` (`errorCode()` in `layers/core/app/utils/source-error.ts`) and never the error message, which
goes to the server log alone. `BlockBoundary` captures the error and `utils/block-guard.ts` keeps the half-written
markup of the block out of the page; the comment it writes instead tells the hydrating `BlockBoundary` to start empty.
In a production build `public-errors.server.ts` puts `reducedErrors()` in place of the payload's store of read errors, so
the `error` of `useFetch()` and `useAsyncData()` is a `publicError()` from the start; `originOf()` gives the whole error
behind it to the server log and to `errorCode()`. Nuxt writes a plain 500 into that store in place of an error without a
status, such as a refused connection, and hands the error itself to `ssrContext['~captureError']`, right before; the plugin
takes it there. An error that carries a status without being an `H3Error` or a `FetchError` is replaced too, but not
handed over, which is why `ApiError` extends `H3Error`. With `experimental.inlineErrorRendering` Nuxt also gives a
captured error to Nitro's `error` hook, tagged `async-data`; the core plugin does not count it as the end of the page. The core plugin marks every request that renders a page in Nitro's
`render:before`, the public one a server component's too, and `reportPageFailure()` reduces the answer of a marked
request that ended in an error at any moment, the head and the `render:*` hooks after `app:rendered` included. API
routes are never marked.
A redirect with a `Location` header is answered
as `withheld`/`redirected`, a 410 as `withheld`/`gone`; neither is a failure and neither syncs the build assets.
`pnpm test` runs the `renderer2.contract.test` against it.

## Block schema
`layers/core/block-schema.ts` turns the extracted definitions into JSON Schema 2020-12; the blocks
module writes it to `<buildDir>/kestrel/pages.body.json` (`.nuxt/kestrel/pages.body.json` with the
default `buildDir`) on every build, `nuxt prepare` and watch change (only when the content actually
differs). The file is **generated — never hand-edit it**: it is the contract the backend validates
against, regenerated by the Nuxt build that must run before a production boot, so nothing needs to be
checked in.

The module does not set `process.env.KESTREL_BLOCK_SCHEMA`. `presetSchemas()` takes that variable when it is set and
otherwise `<KESTREL_APP_ROOT, or the working directory>/.nuxt/kestrel/pages.body.json`, so a project with the default
`buildDir` needs nothing. A hand-written module list (consumer guide §3) can point at the same file:

```ts
{ use: "@michaelthielemann/kestrel-validate-jsonschema",
  config: { schemas: { "pages.body": here(process.env.KESTREL_BLOCK_SCHEMA ?? "./.nuxt/kestrel/pages.body.json") }, watch: process.env.NODE_ENV !== "production" } }
```

With `watch: true` the validator re-reads the file whenever the blocks module rewrites it, so a block
SFC edit is live in the editor, the preview and the validator without a restart. With `watch: false`
(production) the validator reads the file once at boot: the one the build generated.

A `schemas/<name>.body.json` of the project is not used as it stands. `layerBootInput()` hands the validator and the reference
index `withBlockMarks(own, generated)` (`block-marks.ts`) for every body (`isCheckedBody()`) whose schema is not the generated
one: the project's schema with one more member in `allOf`, copied from the generated schema per block, which holds the marks
(`format: "html"`, `x-kestrel-ref` with `x-kestrel-accept`, `x-kestrel-address`) and the `pattern` of a link address. The marks
stand in branches of an `anyOf` that takes everything, so they refuse nothing; the address patterns stand under an `if` on the
type of the block. Two changes go into a copy of the project's schema itself. `withPointers()` (`schema-pointers.ts`) writes
each reference as a JSON Pointer from the root, because a name or an address would no longer lead to its part inside the
composed schema, and Kestrel refuses a mark behind a reference it cannot follow. `withTextsOfBlocks()` (`stated-blocks.ts`)
puts `format: "html"` beside the props of each block the schema describes by the constant of its type, so that a text the
schema calls plain is no text of two kinds, about which the validator would warn. A prop with humps, digits or underscores is
marked under `patternProperties` with every name Vue's `camelize()` turns into it (`prop-spellings.ts`). Everything that reads the schema of a body, from the sanitizer to the delete protection, reads this one.
`kestrel check`, `kestrel upgrade check` and `kestrel upgrade data` load a project through the same function. Since the validator
gets an object and no path, there is nothing for it to watch: the schemas module watches the folder `schemas/` and restarts Nuxt
for such a file, and the blocks module restarts Nuxt when the generated schema changed and the project has such a file.
