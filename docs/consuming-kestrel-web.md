# Consuming kestrel-web

How to add the kestrel-web admin + public site to your own Nuxt 4 app, from an empty directory to a
deployed build. `playground/` in this repo is a complete working example of everything below — copy
from it freely.

The five files an app has to bring are `nuxt.config.ts` (§1), `shared/model.ts` (§2),
`kestrel.config.ts` (§3), `shared/collections-ui.ts` (§3.5) and one `app/blocks/*.vue` per block (§5).
Everything else is optional.

| | |
|---|---|
| §1 Extend the layer | the dependency and the one line of `nuxt.config.ts` |
| §2 Define your content model | collections, fields, locales, the `features` list, every model-level option in full |
| §3 Configure the backend | `kestrel.config.ts`, the module-config builder, environment variables |
| §3.5 Collections in the admin | labels, field layout, placement, workflow |
| §4 Write the pipelines | the preset, every feature and what it adds, user administration |
| §5 Define your blocks | one SFC per block, field factories, the generated body schema |
| §6 Declare image sizes | `imageSizes`, `<KestrelImage>`, registering variants |
| §7 Run it | first login, where data lives, deploying, IP allowlists, health probes |
| §7.5 Importing content | moving existing pages and media into a site with a script, and what the example script does |
| §8 Optional: static delivery | exporting the site, the index files, what an exported page requests, redirects at the edge |
| §8.5 Dynamic features on delivered pages | reading published data, forwarding paths to the origin, forms and third-party services, a rate limit of your own |
| §9–§10 Optional | redirects, content migrations |
| §11 Upgrading | moving to a newer kestrel-web |
| [`deployment.md`](deployment.md) | Running the build in production: environment, persistent volumes, systemd and container examples, reverse proxy, scaling public traffic, hardening, backups, restarts, reading the logs |
| [`field-types.md`](field-types.md) | How a field type reaches the editor and the schema, and how to declare your own in `shared/field-types.ts` |
| [`admin-i18n.md`](admin-i18n.md) | The admin UI's own language: overriding its strings and adding a language from `shared/admin-i18n.ts`, and how `Localized` labels resolve against it |

## 0. The short way

```bash
pnpm create kestrel my-site
```

`create-kestrel` asks for locales, features, blobstore and an admin user and writes every file of
§1 – §5 for you, with the layer and engine versions pinned to a release that belongs together. `.env` is written
readable by its owner only. With pnpm, the project also pins `packageManager` and delays new releases of
third-party packages by three days (`minimumReleaseAge`); the other managers get neither. Read
on for what those files mean, and for adding kestrel-web to an app that already exists.

## 1. Extend the layer

```bash
pnpm add @michaelthielemann/kestrel-web @michaelthielemann/kestrel nuxt vue vue-router
```

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  extends: ["@michaelthielemann/kestrel-web"],
});
```

The layer brings every standard Kestrel module with it (`@michaelthielemann/kestrel-*` are its
dependencies); your own `kestrel.config.ts` imports `defineConfig` from `@michaelthielemann/kestrel`,
so list that one directly. `typescript`, `@types/node` and the other type packages the layer's
sources need come with the layer. `nuxt`, `vue` and `vue-router` are peer dependencies, so your app
owns their versions.
The `insights` feature needs three optional peers on top: `@michaelthielemann/kestrel-insights`,
`@vue-flow/core` and `@dagrejs/dagre` (see the Features table below). To develop against a checkout
of this repository, point `extends` at its path instead (as `playground/nuxt.config.ts` does with
`extends: [".."]`).

A kestrel-web release depends on one Kestrel major line — its `@michaelthielemann/kestrel*` dependencies are
`^7.0.0`, which any 7.x from 7.0.0 on satisfies — so the `@michaelthielemann/kestrel` you install directly has to
come from that same major, at 7.0.0 or later. See §11 before moving to a newer kestrel-web.

## 2. Define your content model

```ts
// shared/model.ts
import type { ContentModelType, Feature } from "#kestrel/pipelines";

export const locales = ["de", "en"] as const;
export const defaultLocale = "de";
export const prefixPrimary = false; // public URLs never prefix the default locale
export const untranslatedPages = "notFound" as const; // or "redirect"
export const previewBanner = true; // "unsaved changes" notice on /_preview pages; false hides it

export const contentTypes = {
  settings: {
    kind: "single",
    fields: { title: { type: "text", required: true, localized: true }, navigation: { type: "json", localized: true } },
  },
  pages: {
    kind: "multi",
    fields: {
      slug: { type: "slug", required: true, localized: true },
      title: { type: "text", required: true, localized: true },
      body: { type: "json", localized: true },
      status: { type: "enum", options: ["draft", "finished", "published"], required: true, localized: true },
      seo: { type: "json", localized: true },
      shareImage: { type: "ref", to: "media" },
    },
  },
  redirects: { kind: "single", fields: { rules: { type: "json" } } },
} satisfies Record<string, ContentModelType>;

export const contentModel = { locales: [...locales], defaultLocale, types: contentTypes };

export const features = ["references", "links", "delivery", "redirects"] as const satisfies readonly Feature[];
```
See `playground/shared/model.ts` for the full field-type list. A field type of your own — one
declaration, usable on a collection field and on a block prop — goes in the optional
`shared/field-types.ts`: [`docs/field-types.md`](field-types.md). Collections the static site reads as JSON files go in the
optional `shared/data.ts`: §8.5, "Collections as data files".

A collection name must match `^[a-z][a-z0-9_]*$`, the pattern the backend's content and validation
modules accept, and must not be one the preset keeps for itself (`system`, `images`, `insights`, … — see
[`field-types.md`](field-types.md#collection-names)); `definePreset` rejects anything else at config time,
naming the collection and the reason.

`features` is the single source for the `Feature[]` list, typed against `#kestrel/pipelines`'s `Feature`
union so an unknown name fails to typecheck rather than throwing at compose time. `kestrel.config.ts`
(§3) and `shared/collections-ui.ts` (§3.5) both import it from here, and the admin gets it over
`GET /api/admin/schema` (§7) — system tabs and dashboard checks for a feature only appear when it is
listed — so the three cannot drift.

Some features need a matching content type, which the preset cannot supply for you: the `redirects`
feature in the list above is why the model declares a `redirects` type. Enabling it without that type
fails the boot. §4 lists every such prerequisite.

`shared/model.ts` is backend configuration and is not part of the admin's browser bundle: the admin
imports no `~~/shared/*` file and reads the model, the collection UI, the workflow, the features and
the caller's own capabilities from `GET /api/admin/schema`, per caller and never cached — it refetches
on login, logout, the signed-in user's own role change and a 403 from any other kestrel route. The
route assembles that answer server-side from these very files.

`settings.navigation` is a preset field: the preset admin UI (§3.5) renders it as a repeater
(label / link / target / one level of children), the preset schema validates its stored shape, and
`getSettings` resolves internal links to public paths (§3). Add the field to your model with this
exact name and `type: "json"` — `presetCollectionsUi()` always includes a `fieldOverrides.navigation`
entry for the `settings` collection, and serialization throws if the model's `settings` type doesn't
have a matching field, so this is not optional once you spread the preset's collections UI.

### Adding a collection

A collection is a content type in `contentTypes`. Its `kind` decides how the admin shows it, and its
`fields` decide which pipeline steps the preset generates for it (§4):

| `kind` | Admin | API the admin calls |
|---|---|---|
| `single` | one document; `placement` (§3.5) decides where it's edited — a **System → \<name\>** tab, a rail entry, or the account menu | `GET /admin/<name>`, `PUT /<name>` |
| `multi` | list + record editor under `/admin/<name>`, rail entry (unless `nav: false`), dashboard card with count | `GET /admin/<name>`, `GET /admin/<name>/:id`, `POST /<name>`, `PATCH /<name>/:id`, `DELETE /<name>/:id` |

A `multi` type with at least one `localized: true` field also gets `DELETE /<name>/:id/translations/:locale`,
which the delete dialog offers next to the whole-document delete (§4, editor section of `docs/architecture.md`).
Opening a record in a locale it has no translation for offers a banner to copy every `localized: true`
field — including block ids — from an already-translated locale as a starting point (`copyTranslation`,
**UI actions** in `docs/architecture.md`).

Two files have to agree on the name:

1. `shared/model.ts` — the type itself (`kind`, `fields`). These field names are reserved by
   kestrel-web and `serializeCollections` enforces them at build time, throwing with the collection and
   field name on a violation — the app fails to build rather than rendering broken UI:
   - `title`, when present, must be `type: "text"` — it is the record's display name.
   - `status`, when present, must be `type: "enum"`. Without a declared `workflow` its `options` have to
     be exactly `["draft", "finished", "published"]` (any other value, missing value, or renamed value
     throws); with a `workflow` (§3.5) it is checked against that instead, so you can name the values
     yourself. Either way it carries the publish workflow and gets the preset's `?status=<live>` read
     filtering (§4), on a `single` type as on a `multi` one.
   - `slug`, when present, must be `type: "slug"` — the admin shows a slug column for the collection,
     but by itself a `slug` field does not make the record routed or published (see below).
   - `body`, when present, must be `type: "json"` — it holds blocks, and gets the preset's
     `validate.check`/`validate.sanitize`/`validate.check` steps and a `<name>.body` schema entry from
     `presetSchemas()`.
   - Any other field that holds HTML is sanitized on every write, with the allowlist block richtext uses:
     a `richtext` field, or one of a custom type stored as `richtext`, gets `validate.sanitizeHtml:<field>`
     and `validate.check:<name>.<field>` in `create<Name>`, `update<Name>`, `set<Name>`, `setSettings` and
     `setRedirects`, so it takes a text only; a field whose schema
     marks a position `format: "html"`, that of a custom type or of a `json` field shown as a repeater with rich
     text in its rows, gets `validate.sanitize:<name>.<field>` between two
     `validate.check:<name>.<field>` steps instead. Markup outside the allowlist, such as event handler
     attributes and `<script>`, is dropped when the value is saved (§3.5, "Stored HTML").
   - `seo`, when present, must be `type: "json"` — it is editor-owned. The preset checks its `title` and `description`
     (a text or `null`) and `noindex` in every save and lets every other member through. A schema of your own for
     `<name>.seo` in `kestrel-validate-jsonschema` takes the place of that one.
   - A collection the preset routes into the public `resolvePage` route or publishes through a
     `publishStatus` pipeline must additionally have both `title` and `status` — today that is only
     `pages`, regardless of which fields it declares.
   - `layout` (`{ type: "text" }`, never `localized`) picks the `app/layouts/*.vue` a page-like record
     renders in — editor-owned like `seo`, see **Layouts** below.
   - No field name may start with `_`: that namespace is reserved for members the system merges onto a
     document after your model is applied — `_locale`, `_links`, `_translations`, and, on a page, `_delivery` from
     `delivery.publish` and `_events` from `events.relay`. `content/default` refuses such a field at boot,
     naming the type and the field.
2. `shared/collections-ui.ts` (§3.5) — label, icon, editor, field labels/overrides, `placement`. Without
   an entry the collection still renders, with raw field names and `placement: "rail"`.

`definePreset({ modules, features, collections })` (§4) takes the very same `contentTypes` record
(or a reduced one with just `kind` and field names) and derives every pipeline, trigger and permission
name from it — `pages`, `settings` and `redirects` included. No consumer pipelines or triggers to write
for a plain CRUD collection.

A collection that a list view, a lookup by field or a sort reads through often declares its secondary indexes in
`indexes`, lists of field names of the collection or `createdAt` and `updatedAt`:

```ts
pages: {
  kind: "multi",
  fields: { slug: { type: "slug", required: true, localized: true }, status: { type: "enum", options: ["draft", "finished", "published"], required: true }, /* … */ },
  indexes: [["slug"], ["status", "updatedAt"]],
},
```

An index never changes which entries a read finds, only what it costs. Every collection has one on `updatedAt`; any
other exists only when declared. A localized field in an index is built once per locale, each time with that locale's
column. `presetModuleConfig()` hands the lists to
`content-default` as its `indexes` and keeps them out of the stored types; a name that is not a field of the collection
fails the start naming the collection, and a list that is empty or holds anything but field names fails
`presetModuleConfig()`. Removing an entry drops its index at the next start. The indexes of the preset's own
collections (revisions, references, the queue and the others) are declared by their modules.

`contentModel` may also carry `renames`, `dropped` and `droppedLocales`, which acknowledge a field, a collection or a
locale that the model no longer declares; `presetModuleConfig()` hands each to `content-default` unchanged, and only
when set. `content-default` stores the declared model in the collection `content_model`, so a collection cannot take
that name. See "Renaming a model field" in `docs/migrations.md`.

Only `pages` and mounted collections get the `links`/`delivery` feature wiring (§4). The `references`
feature wires every generic multi collection: its writes are checked and indexed, its deletes guarded and
unindexed, and it gets `<name>Referrers(Many)` for the admin's delete dialog. Every single collection
(`settings`, `redirects` and generic singles) is re-indexed after each write, so an internal link in its
`json` fields guards the page it points to.

### Layouts

Any layer or consumer's `app/layouts/*.vue` is offerable to a page-like record (one with both a `slug`
and a `layout` field) — `layers/core` collects Nuxt's resolved `app.layouts` at build time, filters out
the admin shell, and exposes the sorted names as `#kestrel/layouts` (`kestrelLayouts: string[]`). Add
`layout: { type: "text" }` to a page-like content type to turn the select on; it stays hidden while the
build only offers one layout (typically just `default`). The public site (`layers/public/app/layouts/`)
ships `default.vue`, so a consumer with no layouts of its own still renders. See **Layouts** in
`docs/architecture.md` for the render path.

#### Accessibility

The layer sets `lang` on `<html>`, the page title and the meta tags from `[...slug].vue`, and the default
layout and the error page carry the landmarks below. A project with its own layout, block or collection view
supplies the rest; `layers/public/app/layouts/default.vue` is the reference.

A layout of your own needs:

- a skip link that is the first focusable element and points at `#site-main`;
- exactly one `<main id="site-main" tabindex="-1">`. The sanitizer for editor HTML reserves the id `site-main`, so
  content cannot claim it a second time. The `tabindex="-1"` matters: after every client-side navigation the
  layer's route-focus plugin moves focus to this element, and it does nothing when the attribute is missing. A
  project that manages focus itself sets `runtimeConfig.public.kestrelRouteFocus` to `false`
  (`NUXT_PUBLIC_KESTREL_ROUTE_FOCUS=false`) and the plugin moves no focus; where a navigation scrolls to stays as
  described below;
- a label on every `<nav>` (`aria-label`, or `aria-labelledby` for a visible label), so a screen reader can tell
  the main navigation from the language switch;
- `aria-current="page"` on the menu entry of the current page;
- in the language switch, the current language as a plain element (not a link) with `aria-current`, and every other
  language as a link with `lang` and `hreflang` set to its language.

The document title is the page's `seo.title`, falling back to `page.title`; the page template never renders either
as a heading. A page gets its `h1`
from a block, so the block library has to provide exactly one per page (the starter's `Hero` block renders its
`heading` as `h1`; a page without such a block has none, a page with two has two). A collection view, the
component in `app/components/global/<Name>.vue` that renders a mounted collection's documents instead of the
blocks, is responsible for the `h1` of those pages the same way.

Blocks and collection views also respect `prefers-reduced-motion` for animation. Colour contrast and the
marking of links in running text belong to the layout and the theme, not to the blocks. Nothing checks any of this
in a project's own layouts; the end-to-end suite of kestrel-web covers the layer's own markup.

### Untranslated pages

A page is found in a locale only through its own slug there, so a page with no translation, or a
translation without a slug of its own, answers 404 in that locale whatever `untranslatedPages` says. A page
that has a slug in the locale but lacks another required localized text there does not exist in it
(`_translations[locale]` is not `true`), and `[...slug].vue` applies `untranslatedPages`:
`"redirect"` sends a 302 to the primary-locale page, `"notFound"` throws a 404. Only pages with
`_translations[locale] === true` are ever offered by the language switcher.

Apart from being the translation of the other, a page in one language has nothing in common with the page in
another: a field without a value in a translation is empty on its page, in the static export, in the search files,
the sitemap and `llms.txt`, and nothing of the default language stands in for it. That includes the SEO details, so
`noindex` holds for the language it is set in. The same goes for the entries of a mounted collection. A field that is
not localized has one value for all languages. The preset has no option that changes this and refuses a step or a
module that would (`preset/page-fallback`, §4, "Errors and warnings"). A page without a meta description shows the site
description of its own language.

### Model-level options in full

`shared/model.ts` is an ordinary module, and its exports are read by name. `contentModel` and
`features` travel through `kestrel.config.ts`; the rest is imported directly from `~~/shared/model` by
`layers/public` (five files) and by `layers/core`'s `GET /api/admin/schema` route — the one place the
server reads your model to hand it to the admin, which never imports `~~/shared/*` itself. No
interface constrains the module. **Only `untranslatedPages` and `previewBanner` have a default**: omit any
other and the files that import it fail to typecheck, naming the missing export. Copy the whole set from
`playground/shared/model.ts`.

| export | type | default | read by | effect |
|---|---|---|---|---|
| `locales` | `readonly string[]` | none | `contentModel`; `[...slug].vue`, `default.vue`, `useSite.ts`; the schema route | the locales a document can be translated into, the language switcher's candidates, and `locales.all` in the admin schema |
| `defaultLocale` | `string` | none | as above, plus `error.vue` and `_preview/[key].vue` | the primary locale: the one that is not URL-prefixed, the redirect target for an untranslated page, and `locales.primary` in the admin schema |
| `prefixPrimary` | `boolean` | none | `[...slug].vue`, `default.vue`, `error.vue`, `useSite.ts`; the schema route | `false`: the primary locale gets no URL prefix (`/about`; `en` is `/en/about`). `true`: every locale is prefixed. Either way, `GET /api/admin/schema` reports this back so the admin's slug preview and canonical-URL field match the site |
| `untranslatedPages` | `"notFound" \| "redirect"` | `"notFound"` | `[...slug].vue` only | what happens when a page has a slug in the requested locale but lacks a required localized text there: `"redirect"` 302s to the primary-locale path, `"notFound"` throws 404. See **Untranslated pages** above |
| `previewBanner` | `boolean` | `true` | `_preview/[key].vue` only | `true` shows the "unsaved changes, not published" banner on `/_preview/<key>`. It is suppressed inside the editor's own iframe either way (`?embed=1` with a parent window); `false` hides it everywhere. The note of the preview tab that says how many hidden blocks it leaves out does not depend on it: it shows whenever the page has hidden blocks |
| `homeSlug` | `string` | none | `[...slug].vue` (via `primaryPathOf`) | the slug whose page is the site root: `primaryPathOf` turns that record's slug into `/` instead of `/home` when it builds a locale or redirect path. Backend counterpart: `presetModuleConfig({ homeSlug })` (§3), the slug `site-default` serves at the root; `definePreset()` takes it from that entry (§4) and interpolates it into `resolvePage`'s `site.resolve:pages?home=…`. The admin takes its own value from `site-default`: `GET /api/admin/schema` names, on each collection whose route has a `home`, that slug and its field (`startPage`, see **Empty address** below). |
| `contentTypes` | `Record<string, ContentModelType>` | none | `kestrel.config.ts` (`definePreset`), `shared/collections-ui.ts`, `[...slug].vue` | the collections: their pipelines, routes, permissions and admin UI (§2 above) |
| `contentModel` | `{ locales, defaultLocale, types, renames?, dropped?, droppedLocales? }` | none | `presetModuleConfig({ model })` | the `content-default` and `media-default` module config |
| `features` | `readonly Feature[]` | none | `presetModuleConfig`, `definePreset`; the schema route | which modules, pipelines, triggers and admin system tabs exist (§4) |

With `prefixPrimary: false`, the first path segment of a URL is parsed as a locale only when it names
a locale other than the primary one, so `/about` still resolves to the primary locale rather than
being mistaken for a locale segment.

**Pass `homeSlug` to `presetModuleConfig()`:** the server refuses to start when `site-default` serves
another slug at the root than `shared/model`'s `homeSlug` (§7). `definePreset()` needs no `homeSlug`; one you
pass must equal `site-default`'s, or it throws `preset/home-slug`.

The layer reads no type from `shared/model`. `#kestrel/pipelines` exports the model's types for your own
code: `NavigationItem`, `NavigationLink` and `NavigationLinkType` (the `settings.navigation` field as
`layers/public` reads it), `UntranslatedPagesPolicy`, and `ContentModelType` and `ContentModelField` for
`contentTypes`; `ContentModelType<keyof typeof fieldTypes>` admits your own field types too
([`field-types.md`](field-types.md)). `Locale` and `ContentTypeName` are your own conveniences, derived from
`locales` and `contentTypes`. A `shared/model.ts` with copies of these types of its own keeps working.

Nuxt auto-imports these six types into app code, and the public layer's `untranslatedPagesOf(model)` and
`previewBannerOf(model)` (the `untranslatedPages` and `previewBanner` of a `shared/model` namespace, with their
defaults) as well. `shared/model.ts` itself is not auto-imported, so its own exports do not collide; a composable,
util or type of the same name in your `app/` makes unimport warn about a duplicated import and use only one of the
two. Rename yours, or import it explicitly where you use it.

`layout` is not a module-level export but the reserved content **field** `layout: { type: "text" }`
(never `localized`), and it belongs to the same set of knobs. Add it to a page-like type and the page
builder shows a select of `#kestrel/layouts` — every layer's and your own `app/layouts/*.vue` minus
the admin shell, sorted, with `default` represented by an empty value. The select stays hidden while
the build offers only `default`. An empty or missing value renders the `default` layout
(`resolvePageLayout`); a stored name the build no longer has is kept, shown in the select as an extra
option with an inline error, and renders as `default` on the site and in the preview. See **Layouts**
above and in `docs/architecture.md`.

## 3. Configure the backend

`kestrel.config.ts` carries the backend's module config and its HTTP-trigger routing. Build the
`modules` list with `presetModuleConfig()` (`#kestrel/pipelines`): it emits the standard modules in the
canonical order, only the ones your `features` imply, with kestrel-web's fixed conventions (the `/api`
mount path, the `media/` blob prefix, the `site/` delivery prefix) and everything derivable from the
content model already filled in. What stays in the file is what is genuinely yours.

This is the one way the guide documents and kestrel-web tests: `presetModuleConfig()` plus `overrides` for the
modules you need to adjust. A module list you write out by hand is possible, but it is your own responsibility
(see "What the builder expands to" below).

```ts
// kestrel.config.ts
import { defineConfig } from "@michaelthielemann/kestrel/defineConfig";
import { adminPasswordHash, envBlobstore, kestrelDataDir } from "#kestrel/config";
import { definePreset, presetModuleConfig } from "#kestrel/pipelines";
import type { PresetPipelineChanges } from "#kestrel/pipelines";
import { contentModel, contentTypes, features } from "./shared/model"; // add a feature name once you want it — see §4
import collectionsUi from "./shared/collections-ui";

const dataDir = kestrelDataDir();

const pipelineChanges: PresetPipelineChanges<typeof contentTypes> = {}; // your exclude, overrides and dropGuards — see §4

const modules = presetModuleConfig({
  dataDir,
  blobstore: envBlobstore(dataDir),
  model: contentModel,
  features,
  collectionsUi,
  roles: {
    roles: { admin: ["*"], editor: ["pages.read", "pages.write", "pages.manage", "media.*", "images.read", "settings.read", "redirects.*"] },
    anonymous: ["pages.read", "settings.read", "media.read"],
  },
  bootstrap: { username: "admin", passwordHash: adminPasswordHash() },
  pipelines: pipelineChanges,
});

export const preset = definePreset({ modules, features, collections: contentTypes, collectionsUi, ...pipelineChanges });

export default defineConfig({
  modules,
  triggers: preset.triggers, // append your own: [...preset.triggers, { http: "POST /myRoute", pipeline: "myPipeline" }]
  http: null, // the admin talks to Nitro's /api mount, not a standalone HTTP server
});
```

`features` is a plain list — order in the array doesn't matter, the preset applies them in a fixed
canonical order internally. `#kestrel/pipelines` is an alias into `layers/core/pipelines/`, the same
mechanism as `#kestrel/blocks`.

The `editor` role of the example writes pages without deleting them: `pages.read` and `pages.write` read and save,
`pages.manage` opens every page in the admin, drafts included, with its version history. Whatever removes stored
content for good needs `pages.delete`: deleting a page, and removing one of its translations, which takes that
language's content and version history with it. The example leaves both to `admin`; add `pages.delete` to a role
whose accounts should do them, or grant `pages.*`. The same holds for every other collection.

Every HTTP trigger is mounted under `/api`. With an `admin` allowlist set (§7), a trigger that writes, such as the
`POST /myRoute` above, counts as admin: a request from an address outside the list gets 403 before the pipeline runs,
whatever the pipeline's authorization says.

The admin follows this trigger list, not a copy of it: `exclude`-ing a pipeline or moving its path here
changes the route the admin calls, with no admin code change. Reaching one of your own pipelines from
admin code you add goes through `useCapabilities().pipelineRoute('myPipeline', params?)` (and
`hasPipeline('myPipeline')` to ask first) — the same resolver the preset's own controls use, so a typo in
the pipeline name throws instead of silently building a bad URL. `has()` and `route()` take only the
preset's pipeline names (`StaticPipelineName`), so a typo in one is a type error; a pipeline of your own
goes through `hasPipeline()` and `pipelineRoute()`. kestrel-web's own test suite checks the names it passes
to the first two, not yours. Three routes are fixed regardless of this list — `login`, `logout` and `me` must stay
reachable at `POST /login`, `POST /logout` and `GET /me` (an alias next to them is fine) — the admin
calls them before it has read a schema at all.

### `presetModuleConfig()` options

| option | required | default |
|---|---|---|
| `dataDir` | yes | — the SQLite database lands at `<dataDir>/kestrel.db` unless `KESTREL_DATABASE_FILE` names another file; `envBlobstore()` puts filesystem blobs under `<dataDir>/blobs` unless `KESTREL_BLOBS_DIR` names another directory |
| `blobstore` | yes | — a `{ use, config }` entry; `envBlobstore()` builds the usual two |
| `model` | yes | — your `contentModel` (`{ locales?, defaultLocale?, types }`), handed to `content-default` |
| `features` | yes | — the same list you pass to `definePreset` and `presetSchemas` |
| `roles` | yes | — `{ roles, anonymous, anonymousFields?, fields? }` for `authz-roles`; the field grants of the resources `anonymous` may read are derived, `anonymousFields` replaces the grant of each resource it names (an empty list removes it), `fields` keeps a role to some fields, for reading and for writing (see §4, "What a visitor without a session receives" and "What a role sees and changes") |
| `bootstrap` | yes | — `{ username, passwordHash, roles? }`, `roles` defaulting to `["admin"]` |
| `collectionsUi` | no | — your `shared/collections-ui.ts` map; the `revisions` module's `statusField`/`liveStatuses` are derived from the workflows in it |
| `fieldTypes` | no | — your `shared/field-types.ts` map of custom field types; it resolves each custom field of `model` to its storage type and adds the value schema of the field to the validated schemas. Pass the same map to `definePreset()` |
| `media` | no | `{ maxBytes: 5242880, allowedTypes: ["image/*", "application/pdf"], deniedTypes: ["text/html", "application/xhtml+xml"], trashRetentionDays: 30 }` — `trashRetentionDays` is how many days a trashed item waits, used or not, before the nightly `purgeExpiredMedia` deletes it for good, default 30; `0` composes no trash pipelines, so restore or empty the trash before setting it (§4, "The media trash"); `replaceOriginals: true` lets an editor replace a file by a new version of the same type under the same URL (§4, "Replacing a media file"), default `false` |
| `ratelimit` | no | `{ login: { limit: 20, windowSeconds: 60 }, loginAccount: { limit: 10, windowSeconds: 300, maxBlockSeconds: 900 }, passwordCheck: { limit: 5, windowSeconds: 300, maxBlockSeconds: 900 }, knownDevice: { limit: 10, windowSeconds: 300, maxBlockSeconds: 900 } }` — `login` counts every request to `POST /api/login` (and, with the `mfa` feature, `POST /api/login/second-factor`) per client address (an IPv6 address by its /64), successful ones included: a sign-in with a second factor takes two, setting one up three; `loginAccount` counts failed sign-ins per account from any address, keyed on the field `session.identifier` names, and a successful sign-in clears it; `knownDevice` counts failed sign-ins of a browser that carries the device cookie of an earlier sign-in to that account, in place of `loginAccount`, so a blocked account stays open to its owner's browsers; `deviceCookies: { secretKey?, previousSecretKeys?, maxAgeSeconds? }` signs those cookies, the keys defaulting to `deviceKeys()` from `#kestrel/config`: `KESTREL_DEVICE_KEY`, else the `mfa` feature's keys, else a random key per process, `maxAgeSeconds` to 30 days; `passwordCheck` counts failed password checks per signed-in user on `changePassword` and `confirmPassword`; a key that keeps exceeding its budget is blocked for twice as long each time, never longer than `maxBlockSeconds` |
| `llms` | no | `{ full: true, headings: { pages: "Pages" } }` — `full` also writes `llms-full.txt`, `headings` names each type's section (§8, "Index files"); `llms.siteUrl` is refused: the site URL is `NUXT_PUBLIC_SITE_URL` (§8, "Site URL") |
| `search` | no | off — `true`, or `{ labels?, maxTextChars?, warnBytes? }`, writes the index files `useSiteSearch()` reads and serves them at `/_search/<locale>.json` (§8.5, "Site search"); `labels` names the hits of a collection with pages where the plural in `collectionsUi` does not fit; needs the `delivery` feature |
| `data` | no | none — your `shared/data.ts`, built with `defineCollectionData()`: the collections published as JSON files under `/_data/` and the fields everyone may read there (§8.5, "Collections as data files"); needs the `delivery` feature. Pass the same value to `definePreset()` |
| `unlistedPaths` | no | none — public path prefixes, such as `"/intern"`, whose pages `sitemap.xml`, `llms.txt`, `llms-full.txt`, the search index and the data files leave out; every folder only the web server protects belongs here (§8, "Index files") |
| `sitemap` | no | `true` — `false` writes no `sitemap.xml` |
| `redirectedFiles` | no | `"keep"` — what static delivery does with the files of an address a redirect rule covers. `"keep"` leaves the last rendered page at the address, so nothing changes there until the host answers the rule. `"remove"` takes the files away; use it only with a host that answers rules at once (§9, "Redirects on a static host") |
| `robots` | no | `{}` — `{ policy?: "allow" \| "disallow", extra?: string[] }` for `robots.txt`; without `policy`, the one `KESTREL_ROBOTS_POLICY` names, otherwise `allow` in a production build and `disallow` under `nuxt dev`, with a warning at boot. `extra` lines follow the policy verbatim. `false` leaves `robots.txt` to you. `envRobots()` from `#kestrel/config` reads the policy from `KESTREL_ROBOTS_POLICY` |
| `migrations` | with the `migrations` feature | — `{ migrations, mode? }`, the `#kestrel/migrations` list (§10); the feature without it throws |
| `recovery` | no | `envRecovery()` — `{ username, passwordHash }` or `null`: emergency access after a lockout, given to `authn-multi` and, with the `mfa` feature, to `mfa-totp`. At the next start the existing account named `username` gets `passwordHash` as its password, its sessions end and its second factor is removed, once per value; `null` turns it off whatever the environment says. The deployment guide's "Locked-out administrator" gives the steps |
| `mfa` | no | `{}` — `{ secretKey?, previousSecretKeys?, issuer?, enforce? }`, used only with the `mfa` feature: `secretKey` seals every second factor's secret (32 bytes as 64 hex digits; default `mfaKey()` from `#kestrel/config`, which reads `KESTREL_MFA_KEY` and requires it in production), `previousSecretKeys` lists keys it replaced, whose factors keep working, `issuer` is the name an authenticator app shows, `enforce` (`"all"` default, `"none"`, `{ permissions }`) who must set a factor up |
| `session` | no | `{ identifier: "username", minPasswordLength: 12, sessionTtlSeconds: 86400, secureCookie: true }`; the minimum applies when a password is set (bootstrap excluded), so an account whose existing password is shorter still logs in and meets the minimum at its next change; `idleTimeoutSeconds` (no default, at least 120) also ends a session after that long without activity, see "Idle limit" in §4 |
| `eventsQueue` | no | `{}` — the `events-queue` module config (`pollMs`, `batch`, `maxAttempts`, `backoffSeconds`, `lockTtlSeconds`, `retentionDays`, `relayMs`), used only with the `eventsQueue` feature, plus `publishInLane` (`false` by default; `true` answers a save before its page is rendered, see the deployment guide); `relayPipelines` and `lanes` are derived, and `maxAttempts`/`backoffSeconds` also set how often `delivery-static` retries a failed re-render |
| `transfer` | no | `{ blockFields: hiddenBlockFields(…) }` of the declared collections — `{ blockFields? }`, used only with the `transfer` feature: per collection the `json` fields that hold a block tree, which an export or an import check started with `omitHiddenBlocks` strips of their hidden blocks |
| `inbox` | no | `{ retentionDays: 30, maxPerUser: 100 }` — `{ retentionDays?, maxPerUser? }`, used only with the `inbox` feature: how many days a message is kept, read or not, and how many messages one account holds before its oldest is pushed out |
| `presence` | no | — `{ inLists? }`, used only with the `presence` feature: `inLists: true` shows in the page list, the tree, collection lists and the overview who is editing an entry, to everyone who may write that collection, without them opening it. Off by default; `true` without the feature is refused — see "Who is editing, in lists (`presence.inLists`)" |
| `workflow` | no | — `{ <collection>: "default" \| "review" \| definition \| false }`, used only with the `workflow` feature: the workflow of each collection, as a template of `workflow-default`, as a definition of your own, or `false` to leave the collection out. Every other multi collection with a status workflow (§3.5) gets `"default"`. The option without the feature throws |
| `revisions` | no | — `{ keep?, maxSnapshotBytes?, pruneOnWrite?, maxLimit? }`, passed through to `revisions-default`; used only with the `revisions` feature (§4) |
| `audit` | no | — `{ retentionDays?, recordAttemptedUsername? }`, passed through to `audit-persistence`; used only with the `audit` feature. Recording deletions and changes is not a module setting: it is `definePreset({ audit: { recordChanges } })` (§4), and `presetModuleConfig()` refuses it, as it does `recordTransferFailures`. `recordAttemptedUsername: false` keeps the username a failed sign-in tried out of the audit entry (default `true`; a password typed into the username field is otherwise stored, `deployment.md` §11). It is what turns the `pruneAudit` cron on (§4); the module's own default of 90 days applies to a pipeline of your own that runs `audit.prune`, not to the preset |
| `trash` | no | `{}` — `{ retentionDays?, recordActor? }`: whole days a deleted document stays in the trash, used or not, before the nightly run deletes it for good, default 30, and whether an entry records who deleted it, default `false`; written as `trashRetentionDays` and `trashRecordsActor` into the `content-default` entry only with the `trash` feature |
| `replication` | with the `replication` feature | — `{ siteId }`, used only with the `replication` feature: the name of the site the replica belongs to, given to `replication-sqlite` as `siteId`. The first start writes it into the replica as `replica.json`; a start whose replica names another site refuses to boot (`deployment.md` §9). Give each environment its own value; `envReplication()` from `#kestrel/config` reads it from `KESTREL_REPLICA_SITE_ID`. It is never derived from the site URL. Without it `definePreset()` stops the start with `preset/replica-site-id-unset`; with it and without the feature the composition throws |
| `homeSlug` | no | `"home"` — the slug `site-default` serves at a locale's root; `definePreset()` takes it from there (§4) |
| `prefixPrimary` | no | `false` — `shared/model`'s `prefixPrimary`, passed to `site-default` and `delivery-static`, so the `_paths` of every answer, internal links, the exported paths and the sitemap match the site's URLs |
| `paths` | no | `{ maxCascade: 1000 }` — the most paths (documents × locales) one save may move ([`paths.md`](paths.md)) |
| `buildAssetsPath` | no | `/_nuxt` — the URL path the Nuxt build assets are served under: `app.baseURL` joined with `app.buildAssetsDir` (`/assets` for `buildAssetsDir: "/assets/"`, `/site/assets` with `baseURL: "/site/"`). It is one of the paths redirects may not take (§9). Without the option the path comes from `NUXT_APP_BASE_URL` and `NUXT_APP_BUILD_ASSETS_DIR` as they are set when the server starts. A site that moves the build assets at build time, in `nuxt.config.ts` or through these variables, passes the path here or sets the same variables at start too |
| `overrides` | no | — per-module escape hatch, keyed by package name; becomes that module's `config`, merged over its derived defaults at boot |
| `pipelines` | no | `{}` — the `exclude` and `overrides` you give `definePreset()`, the same object (`PresetPipelineChanges`); a resource whose every preset read they exclude or override without its `authz.fields` step gets no derived anonymous field grant (§4) |

`blobstore`, `roles` and `bootstrap` have no default at all — a missing one throws naming the option
rather than booting with something plausible.

### What the builder derives

- **The module set** — the always-on modules (your blobstore, `persistence-sqlite`, `media-default`,
  `authn-multi`, `authz-roles`, `content-default`, `site-default`, `validate-jsonschema`,
  `events-inmemory` plus one delivery module, `events-direct` or, with the `eventsQueue` feature,
  `events-queue`) plus exactly the modules the features in `features` require (§4's table), in the
  canonical order. Drop a feature and its module goes with it.
- **`media.locales` / `media.defaultLocale`** — from `model.locales` / `model.defaultLocale`, so the
  media library can't drift from the content model.
- **`references.targets`** — `media` as `{ media: true }` (the files `media-default` serves through
  `media@1`) and every multi collection as `{ content: <name> }`, plus a `ref` field's `to` naming another
  collection. A `to` pointing at neither is left out.
- **`references.schemas`** — the schema of every `json` field that `validate-jsonschema` checks, the
  block schema of `pages.body` included. The generated block schema marks each block `media` field with
  `"x-kestrel-ref": "media"` and each `relation` field with its collection, so a file or page used only
  inside a block — also in a `multiple` field, a repeater or a nested block — is indexed, and deleting it
  answers 409 like a top-level `ref` field. The schema of a collection `json` field shown as `media` marks its file or
  files, and that of one shown as `repeater` the media and relation fields of its rows, at every depth. Internal links in rich text and `link` fields are indexed
  as before. `references.watch` follows `NODE_ENV` like the validator, so a block edit in development
  applies to the next save; the index itself rebuilds at boot whenever targets, fields or schemas change.
  The schemas come from `referenceSchemas()` (`#kestrel/pipelines`), which a hand-written list uses too
  (see below); an override on `validate-jsonschema`'s `schemas` feeds them as well. With the `references`
  feature, `definePreset()` throws when the `references-default` entry lacks a `<collection>.body` schema or
  an inline `json` field schema with `x-kestrel-ref` that `validate-jsonschema` carries, since a file used
  only there could then be deleted.
- **`redirects-default.reservedPaths`** — `/api`, `/admin`, `/media`, the build assets path (`buildAssetsPath`),
  `/__nuxt_island`, `/__nuxt_error`, `/_ipx` and `/_preview`: the paths the server answers itself or Nuxt's
  tooling reserves, none of which a redirect source may equal, lie below or match through a wildcard (§9).
- **`delivery.types`** — every routed collection, i.e. `pages` and every mounted collection
  ([`paths.md`](paths.md)), so the module's own field defaults apply, each with `omitHiddenBlocks` naming its block
  fields from `hiddenBlockFields()`: the renderer never gets a block an editor hid (§5, "Hidden blocks").
- **`site-default`** — `routes` for `pages` and every mounted collection, with the workflow's live status as
  `liveWhen`, `parentField` when pages have a parent field, `mounts` when a collection mounts, and the
  server's reserved paths ([`paths.md`](paths.md)).
- **`media-default.maxPixels`** — with the `images` feature, the most pixels (width times height) an image sent to
  `media.upload` may have: `52000000`, the default of `images-default`'s `limitInputPixels`, which the preset leaves
  unset. An `overrides` entry that sets `limitInputPixels` moves `maxPixels` with it; an entry that sets `maxPixels`
  wins. A larger image is refused with `VALIDATION` before anything is stored; the admin reads the limit from
  `GET /api/limits` and skips such an image before sending it, naming its size and the limit. Without the `images` feature nothing is set and no image is refused for its pixels. Set the limit with
  `overrides["@michaelthielemann/kestrel-images-default"] = { limitInputPixels: … }`. Uploads that name their id and
  the import do not check it; AVIF, HEIC and TIFF are not checked.
- **`content-default.liveWhen` and `unfilteredPipelines`** — `liveWhen` for `pages` and every mounted collection with
  the workflow's live status, the same condition as the `site-default` routes; `unfilteredPipelines` per type from
  the `unfilteredPipelines` of its `collectionsUi` entry. content-default then refuses at boot an HTTP pipeline that
  reads such a type with `content.get` or `content.list` without that condition in its argument, unless it runs
  after `authn.requireUser` or is named there. The layer's own status-filter check leaves those collections to
  it. A hand-written module list keeps the two `liveWhen` in step by hand: `checkPreset()` reports a type whose
  conditions differ (`preset/live-when-differs`), and a hand-written `media-default` `maxPixels` above the
  `limitInputPixels` of `images-default` (`preset/pixel-limit-differs`).
- **`storageMigrations` on `media-default`, `images-default` and `authn-multi`** — from
  `KESTREL_STORAGE_MIGRATIONS` through `envStorageMigrations()`: `check` when it is unset or empty, `apply` when
  it says so. A module entry in `overrides` wins over the variable.
- **The database file** — `KESTREL_DATABASE_FILE` when it is set, else `kestrel.db` in `dataDir`, for
  `persistence-sqlite` and `replication-sqlite`.
- **`publicPath` on both media modules** — `media-default`'s and `images-default`'s — set to `/media`, the
  path the Node server answers media on directly (see "Media URLs"). With the `delivery` feature, both
  modules also get `publicCopy: { prefix: "site/" }`, and `delivery-static` gets `reservedPaths: ["/api",
  "/admin", "/media"]` instead of a `media` option, which the module no longer accepts.
- **`delivery-static.dependencies`** — `{ render: "background", rendererReadsDocument: true, maxAgeSeconds:
  86400, indexesDelayMs: 1000 }`; with `eventsQueue`, `render: "events"` plus the queue's `maxAttempts` and
  `backoffSeconds` instead of `indexesDelayMs` (§4, "`delivery` and the pages that show a change").
- **`events-queue.relayPipelines`, `lanes` and `delayMs`** — `relayPipelinesFor(features)`,
  `lanesFor(features)` and `delaysFor(features)` (§4).
- **`validate-jsonschema.schemas`** — `presetSchemas({ features, collections, collectionsUi, fieldTypes })`, with `watch` on
  outside production.
- **`authz-roles.anonymousFields`** — which fields of each answer a caller without a session receives,
  from the content model, the features and `roles.anonymous` (§4, "What a visitor without a session
  receives").
- **`authz-roles.publicWrites`, `permissionlessPipelines` and `unlimitedPublicWrites`** —
  `presetAuthzPipelines(features, { exclude, unlimitedLogin })`: the write pipelines a caller without a session
  reaches on purpose (`login` and, with `mfa`, `setupSecondFactor`), the pipelines every signed-in account may run
  without an `authz.require` step (`me`, `logout`, `changePassword`, `confirmPassword`, `listOwnSessions`, `endOwnSession`, `endOtherSessions`), and, with
  `unlimitedLogin: true`, the public writes that run no rate limit because something in front of the server limits
  them. kestrel refuses to boot another pipeline a caller without a session reaches with a write step (`public-write`)
  and warns about another one without a permission (`missing-permission`). Set a key in `overrides` and it replaces
  the derived list, so build it from `presetAuthzPipelines()` and append your own pipelines.
- **The conventions** — `media/` for the media prefix, `site/` for delivery and redirects, the empty
  configs of the modules that take none.
- **`persistence-sqlite.acquireTimeoutMs`** — left unset, so the module derives it itself: `busyTimeoutMs`
  (default `5000`) plus a 10 second margin, `15000` with every default in place. An atomic write group (§4)
  holds the database's single connection for its duration; `acquireTimeoutMs` bounds how long a second
  request waits for its turn before it is answered `503`, and `persistence-sqlite` refuses to boot if it is
  set to a value at or below `busyTimeoutMs` — an equal pair fails exactly when the wait would have
  succeeded, because the connection is held synchronously while SQLite waits out `busyTimeoutMs` and no
  timer can fire during that block. A request that has to wait experiences that wait, then either
  proceeds once the lock frees or gets `503` at the `acquireTimeoutMs` deadline; the client's own
  retry, if any, sees the same `Retry-After` handling as any other `503`. Raise `busyTimeoutMs` through
  `overrides: { "@michaelthielemann/kestrel-persistence-sqlite": { busyTimeoutMs } }` and the derived
  margin follows it; set `acquireTimeoutMs` explicitly there only if you need a different margin, and keep
  it above `busyTimeoutMs`.

- **One process per database file.** `persistence-sqlite`, `replication-sqlite` (with the `replication`
  feature) and `backup-blobstore` (an entry you add yourself) each keep a second process off the database
  file. To run several processes on one file on purpose, for example with `eventsQueue`, set
  `allowConcurrentProcesses: true` on every one of those entries that names the file:
  `overrides: { "@michaelthielemann/kestrel-persistence-sqlite": { allowConcurrentProcesses: true }, "@michaelthielemann/kestrel-replication-sqlite": { allowConcurrentProcesses: true } }`
  for the preset's two, and the option in the `config` of your own `backup-blobstore` entry. Name the
  `replication-sqlite` key only with the `replication` feature, since an override for a module that is not
  enabled fails the config. A mismatch,
  one entry with the option and another without, fails the boot with `invalid-module-config`. Without the
  option a second process fails with `instance-locked` (`docs/deployment.md` §10).

Anything the builder doesn't expose goes through `overrides`, keyed by package name. Every module
`presetModuleConfig()` builds carries what it derived as `defaults`, not `config`; a value you pass to
one of the builder's options (`audit`, `mfa`, `session`, `revisions`, `eventsQueue`, `ratelimit`,
`media`, `sitemap`, `redirectedFiles`, `robots`, `llms`, `prefixPrimary`, `homeSlug`, `paths`, `migrations`) and that the
module receives as given is its `config` instead. An override is merged into that `config`, replacing
the derived value or your option's value at each top-level key it names — shallow: a key that names a
nested object or a named-key record (a role, a lane, a reference target, a bundled schema) replaces the
whole derived value at that key rather than merging into it, and setting a key to `undefined` clears the
preset's value there so the module's own schema default applies.
`overrides: { "@michaelthielemann/kestrel-replication-sqlite": { prefix: "database/", restoreOnStart: true, retentionSeconds: 604800 } }`
keeps the derived `file` — a key the override doesn't name — and sets the three it does. `/admin/insights`
shows a path only the derived defaults still carry as "Default · Preset"; one your `config` or an
override carries is "set", the same as a value you wrote yourself. A key naming a module the built
list doesn't contain — a typo, or a module whose feature is off — throws
`presetModuleConfig: overrides name module "<use>" which is not enabled`, so it can't pass silently.

### What the builder expands to

The same config written out by hand, for the playground's model and features. It shows what
`presetModuleConfig()` produces, so you can read an entry's shape; it is not a template to copy. Change a module
the builder emits with `overrides`, and add one it does not emit by appending its entry to the list
`presetModuleConfig()` returns.

A module list written out entirely by hand is not part of what kestrel-web documents or tests. `definePreset`
accepts any `modules` list, and `defineConfig` takes the same form, so it keeps working, but you then own what
the builder would have derived: the grants and routes that follow from your model, and the security-relevant
parts, such as `liveWhen` on `site-default`, which decides
which pages get a public path. Upgrade rules that rewrite a config apply to the builder's output; some of them
can only report a hand-written entry and leave the edit to you. The notes below and in later sections that
begin with "a hand-written entry" or "a hand-written module list" say what such a list has to carry; they are
not a recommendation to write one.

A list with `kestrel-persistence-sqlite` of which no entry comes from the builder is reported at start with
`preset/hand-written-modules`. To move to the builder, replace the list with the result of `presetModuleConfig()`,
put the values that differ into its `overrides` and append modules of your own to what it returns.

```ts
const modules = [
  { use: "@michaelthielemann/kestrel-blobstore-filesystem", config: { root: resolve(dataDir, "blobs"), privatePrefixes: ["replica/"] } },
  { use: "@michaelthielemann/kestrel-replication-sqlite", config: { file: resolve(dataDir, "kestrel.db"), ...envReplication() } },
  { use: "@michaelthielemann/kestrel-persistence-sqlite", config: { file: resolve(dataDir, "kestrel.db") } },
  { use: "@michaelthielemann/kestrel-sanitize-svg", config: {} },
  { use: "@michaelthielemann/kestrel-media-default", config: { prefix: "media/", publicPath: "/media", allowedTypes: ["image/*", "application/pdf"], deniedTypes: ["text/html", "application/xhtml+xml"], maxBytes: 5242880, locales: ["de", "en"], defaultLocale: "de", publicCopy: { prefix: "site/" }, storageMigrations: envStorageMigrations(), trashRetentionDays: 30, maxPixels: 52000000 } },
  { use: "@michaelthielemann/kestrel-images-default", config: { publicPath: "/media", publicCopy: { prefix: "site/" }, storageMigrations: envStorageMigrations() } },
  { use: "@michaelthielemann/kestrel-authn-multi", config: { identifier: "username", minPasswordLength: 12, sessionTtlSeconds: 86400, bootstrap: { username: "admin", passwordHash: adminPasswordHash(), roles: ["admin"] }, storageMigrations: envStorageMigrations() } },
  {
    use: "@michaelthielemann/kestrel-authz-roles",
    config: {
      roles: { admin: ["*"], editor: ["pages.read", "pages.write", "pages.manage", "media.*", "images.read", "settings.read", "redirects.*"] },
      anonymous: ["pages.read", "settings.read", "media.read"],
      anonymousFields: {
        settings: ["id", "title", "titlePosition", "titleSeparator", "description", "navigation", "_locales", "_translations", "_links"],
        pages: ["id", "slug", "title", "body", "seo", "status", "shareImage", "accent", "layout", "_locales", "_translations", "_locale", "_links", "redirect", "_paths", "route.type"],
        media: ["id", "path", "filename", "contentType", "size", "width", "height", "alt", "title", "description", "provenance.origin", "textOrigin.alt.kind", "textOrigin.title.kind", "textOrigin.description.kind", "focus", "variants[].size", "variants[].width", "variants[].height", "variants[].format", "variants[].path", "variants[].crop", "framing.width", "framing.height"],
        mediaFile: ["headers.cache-control", "headers.x-content-provenance", "headers.x-kestrel-variant"],
        redirectRules: ["from", "pattern", "target", "status"],
        indexFile: ["headers.cache-control", "headers.etag"],
      },
      ...presetAuthzPipelines(features),
    },
  },
  { use: "@michaelthielemann/kestrel-content-default", config: { ...contentModel, rejectNullRequired: false, liveWhen: { pages: { status: "published" }, blog: { status: "published" } } } },
  { use: "@michaelthielemann/kestrel-site-default", config: { routes: { pages: { home: "home", liveWhen: { status: "published" }, parentField: "parent" }, blog: { mount: true, liveWhen: { status: "published" } } }, mounts: { type: "settings", field: "mounts" }, prefixPrimary: false, reservedPaths: ["/api", "/admin", "/media"] } },
  { use: "@michaelthielemann/kestrel-references-default", config: { reportVerb: "manage", targets: { pages: { content: "pages" }, blog: { content: "blog" }, media: { media: true } }, schemas: referenceSchemas({ features, collections: contentTypes, collectionsUi, fieldTypes }), watch: process.env.NODE_ENV !== "production" } },
  { use: "@michaelthielemann/kestrel-links-default", config: { timeoutMs: 10000, concurrency: 4, recheckAfterSeconds: 21600, reportVerb: "manage" } },
  { use: "@michaelthielemann/kestrel-validate-jsonschema", config: { schemas: presetSchemas({ features, collections: contentTypes, collectionsUi, fieldTypes }), watch: process.env.NODE_ENV !== "production" } },
  { use: "@michaelthielemann/kestrel-renderer-nuxt", config: {} },
  { use: "@michaelthielemann/kestrel-delivery-static", config: { types: { pages: { omitHiddenBlocks: hiddenBlockFields({ collections: contentTypes, collectionsUi }).pages } }, prefix: "site/", reservedPaths: ["/api", "/admin", "/media"], siteUrl: process.env.NUXT_PUBLIC_SITE_URL || undefined, robots: { policy: envRobots().policy ?? (process.env.NODE_ENV === "production" ? "allow" : "disallow") }, llms: { full: true, headings: { pages: "Pages" } }, dependencies: { render: "background", rendererReadsDocument: true, maxAgeSeconds: 86400, indexesDelayMs: 1000 } } },
  { use: "@michaelthielemann/kestrel-redirects-default", config: { prefix: "site/", reservedPaths: ["/api", "/admin", "/media", "/_nuxt", "/__nuxt_island", "/__nuxt_error", "/_ipx", "/_preview"] } },
  { use: "@michaelthielemann/kestrel-audit-persistence", config: {} },
  { use: "@michaelthielemann/kestrel-events-inmemory", config: {} },
  { use: "@michaelthielemann/kestrel-events-direct", config: {} },
  { use: "@michaelthielemann/kestrel-ratelimit-memory", config: { buckets: { login: { limit: 20, windowSeconds: 60 }, loginAccount: { limit: 10, windowSeconds: 300, maxBlockSeconds: 900, key: "username", field: "username", counts: "failures", knownDevices: { limit: 10, windowSeconds: 300, maxBlockSeconds: 900 } }, passwordCheck: { limit: 5, windowSeconds: 300, maxBlockSeconds: 900, key: "identity", counts: "failures" } }, deviceCookies: { ...deviceKeys(), secure: true } } },
  { use: "@michaelthielemann/kestrel-insights", config: {} },
  { use: "@michaelthielemann/kestrel-presence-memory", config: {} },
];
```

If you keep a hand-written list, give its `references-default` entry its `schemas` from `referenceSchemas()`, with the options you
give `presetSchemas()`, as above: it picks the schemas of the `json` fields from what `presetSchemas()` returns,
under the same keys and paths, so the built server swaps in the bundled schemas for both modules. Without
`pages.body` among them the index sees no file or page that only a block uses, and deleting one succeeds
instead of answering 409, also in a bulk or folder delete; `definePreset()` warns about such an entry with
`preset/references-needs-schemas`, naming the missing keys and the fix. It is a boot warning (below, "What the
server says at start"), and `kestrel check` reports it (§7); kestrel-web 5 refuses such an entry. The
check asks for each `<collection>.body` schema and each inline `json` field schema carrying `x-kestrel-ref`;
it reads no other schema file, so a schema file of your own that marks references belongs in the entry too. A validator config of your own goes in as `referenceSchemas({ …, schemas })`.

With mounted collections, the `settings.mounts` schema of both entries carries `"x-kestrel-ref": "pages"` on each property, as
`presetSchemas()` and `referenceSchemas()` produce it. That mark indexes the mount pages as references: deleting a page a
collection is mounted under is refused with the settings named as referrer. A hand-written schema without the mark makes
`definePreset()` warn with `preset/mounts-unmarked`; the server still starts, and kestrel-web 5 refuses it.

Give each type of a hand-written `delivery-static` entry its `omitHiddenBlocks` from `hiddenBlockFields()` (`#kestrel/pipelines`),
with the `collections` and `collectionsUi` you give `definePreset()`, as above. Without it the renderer gets the blocks an
editor hid; `definePreset()` warns about such a type with `preset/hidden-blocks-static` (§5, "Hidden blocks").

Give a hand-written `delivery-static` entry its `siteUrl` from `NUXT_PUBLIC_SITE_URL`, as above: the pages
build their canonical link, `og:url` and `og:image` from that variable, and the server warns at start when the
entry's `siteUrl` differs from it (§8, "Site URL"). A hand-written entry reads `KESTREL_ROBOTS_POLICY` only
through `envRobots()` from `#kestrel/config`, as above; without it, the variable has no effect. The same holds
for `KESTREL_STORAGE_MIGRATIONS`, which hand-written media-default and images-default entries read only through
`envStorageMigrations()` from `#kestrel/config`, and for `KESTREL_DATABASE_FILE`, which the literal `file`
above ignores.

**What removing one translation would refuse.** `GET /admin/references/to/<collection>/:id?locale=de` also answers
`translation: { locale, refusals }`, what `DELETE /<collection>/:id/translations/de` would refuse over. `reason` is
the one the delete would answer: in `details.reason`, or for a path reason in `details.fields[].reason`. No
`translation` means unknown. The preset adds these steps to the
referrer pipeline of one entry, after its other steps, each while the delete of the translation runs the step it
speaks for: `content.translationRefusals`, `workflow.translationRefusals` (with a workflow) and
`site.translationRefusals` (routed collections), with `?deletedBy=` naming that delete. A referrer pipeline you
override has to list them itself:

```ts
overrides: {
  pageReferrers: [
    "authn.requireUser",
    "authz.require:pages.manage",
    "references.referrers:pages?deletedBy=deletePage",
    "site.refusals:pages?deletedBy=deletePage",
    "content.translationRefusals:pages?deletedBy=deletePageTranslation",
    "workflow.translationRefusals:pages?deletedBy=deletePageTranslation",
    "site.translationRefusals:pages?deletedBy=deletePageTranslation",
  ],
},
```

Leave out the `workflow` step without a workflow on the collection.

**What a delete would refuse.** The referrer routes answer `{ referrers, refusals? }`, with `referrers` keyed by id
for `?ids=`, and each referrer carries `fields`, every field that holds the reference. `refusals` lists what the
delete would refuse over: `{ reason, step, type, id?, collection? }`, with `reason` `reference`, `child` or `mount`,
or one that a step of another module adds. The preset wires each referrer pipeline to the pipeline of
`DELETE /<collection>/:id` (`?deletedBy=`), and adds `site.refusals:<collection>` for `pages` and mounted
collections. Without that route the answer has no `refusals`, which means unknown, not allowed. A referrer pipeline
you override stays as written, so its answer has no `refusals` unless it names the delete itself:

```ts
overrides: {
  pageReferrersMany: [
    "authn.requireUser",
    "authz.require:pages.manage",
    "references.referrersMany:pages?deletedBy=deletePage",
    "site.refusals:pages?deletedBy=deletePage",
  ],
},
```

An override of `deletePage` that drops `references.guard` or `site.indexPath` changes the answer with it, since the
modules read the delete pipeline. A guard step of your own is not predicted; the delete still refuses with 409. The
admin's delete dialog decides from `refusals` alone, for entries and for files of the media library: it disables
nothing without them, and it warns of broken links for a delete that runs no guard. A media folder is kept while a
page uses a file in it, since `deleteMediaFolder` runs a guard of its own.

`brokenReferences` and `brokenLinks` stay behind `pages.manage`, and the preset gives `references-default` and
`links-default` `reportVerb: "manage"`: a row of a collection shows only to a caller whose role grants
`<collection>.manage`, so a role with `pages.*` alone does not see the rows of `blog`. The referrers pipelines are not
filtered, so deleting a medium still names every use. A hand-written entry sets `reportVerb: "manage"` itself;
`definePreset()` warns about one without it (`preset/report-verb-unset`), and `overrides` change the verb.

A hand-written `replication-sqlite` entry takes its `siteId` from `envReplication()` (`...envReplication()` in its
config); without one `definePreset()` stops the start with `preset/replica-site-id-unset`.

A hand-written list reads `KESTREL_RECOVERY_USERNAME` and `KESTREL_RECOVERY_PASSWORD_HASH` only where its
`authn-multi` and `mfa-totp` entries take the same `recovery` from `envRecovery()` of `#kestrel/config`:
`const recovery = envRecovery();` above the list and `...(recovery === undefined ? {} : { recovery })` in the
`config` of both entries. Without it the variables have no effect, and the emergency access of the deployment guide
("Locked-out administrator") does not work.

### `#kestrel/config` — the environment plumbing

A second alias, independent of the preset, for what every deployment needs anyway:

| helper | what it returns |
|---|---|
| `kestrelDataDir(env?, base?)` | `KESTREL_DATA_DIR`, else `data/` under `KESTREL_APP_ROOT` (the app root in dev, that variable or the process cwd on a production server); `KESTREL_APP_ROOT` and the fallback resolve against `base`, the process cwd by default. |
| `requiredEnv(name, env?)` | The variable's value, or throws `kestrel.config: <name> must be set in this environment`. |
| `adminPasswordHash()` | In production `KESTREL_ADMIN_PASSWORD_HASH`, required. Otherwise that variable when set, else the built-in development hash of `change-me`, with a boot warning. |
| `envBlobstore(dataDir, env?)` | Picks the blobstore module from `KESTREL_BLOBSTORE`; see the list below the table for the exact variables each choice reads. |
| `envRecovery(env?)` | `{ username, passwordHash }` from `KESTREL_RECOVERY_USERNAME` and `KESTREL_RECOVERY_PASSWORD_HASH`, `undefined` while neither is set; one without the other throws naming the missing variable. The hash is not checked there; the module refuses a malformed one at boot, naming `recovery.passwordHash`. `presetModuleConfig()` uses it as the default of its `recovery` option. |
| `envReplication(env?)` | `{ siteId }` from `KESTREL_REPLICA_SITE_ID`, `{}` while it is unset or empty. Pass it as the `replication` option. |
| `envStorageMigrations(env?)` | `check` or `apply` from `KESTREL_STORAGE_MIGRATIONS`; unset or empty means `check`, any other value throws. `presetModuleConfig()` passes it to media-default, images-default and authn-multi as `storageMigrations`. |

`env` is a map of variable names to values, `process.env` when it is left out; the helpers read nothing
else from the environment then. The layer's upgrade plugin answers kestrel's `ops` hook through them: from a
deployed environment's variables it derives that environment's blob store and database file, with relative
paths resolved against the project root. `kestrel update` reads from the hook the environment of a local start of
the release, the names of the secret variables and the release's content migrations; `kestrel status`, `backup` and
`restore` take an environment's storage and target from `kestrel.environments.json`, and where the files are from the
`blobAreas` the hook answers. The hook also
answers a readiness route, an export check and the migration switches; `kestrel update` reads none of them.
`instanceStateTables` names the tables that hold only instance state, which the automatic rollback of an update
discards without a question: those of every module the layer ships, whether the module list comes from
`presetModuleConfig()` or is written by hand, and those the project names in `export const instanceStateTables`
of `kestrel.config.ts` or `shared/model.ts`, an array of string literals. Name there the tables of a module of your
own whose rows the app writes again after a start on an earlier state. The names of the shipped modules' tables are
reserved for those modules.
A table in which even one row is there because a person entered or decided something does not belong there: a
rollback discards named tables without a question. `kestrel update prepare` and the gate of a deploy refuse only the
media library, the accounts, the second factors, the audit log and the content types recorded in the database. No
other table is checked. The rollback goes back on its own only when the new release saved no stored content, and the
first update to a release that adds and fills a table at its first start is held when its verification fails, also
when the table is named.
`blobAreas` names the parts of the blob store the project writes to. The hook loads `kestrel.config.ts` and calls the
`blobAreas` export of every module it lists with the settings of its entry, so a changed prefix needs no second entry
anywhere. For a module of your own that stores files, export the function from the module's file when the entry names that
file, or name the areas in `kestrel.config.ts` or `shared/model.ts`:

```ts
export const blobAreas = [
  { prefix: "invoices/", role: "stored" },
  { prefix: "price-lists/", role: "derived" },
];
```

`derived` is for files the module writes again on its own, which a backup only lists; `delivery` for files of the public
site, which a restore sets back exactly; `transient` for files of running work, which a backup leaves out. Files under
any other role, and files in no area at all, are backed up, put back when they are missing and never deleted.
A `prefix` that ends with `/` stands for every file under it, any other one for exactly the file of that name. `rest`, a
regular expression, names what may follow the prefix instead: `{ prefix: "feed-", rest: "[a-z]+\\.xml", role: "derived" }`
stands for `feed-news.xml` and not for `feed-news.xml.bak`, and `rest: ".*"` for every file that begins with the prefix.
When neither the project nor the layer finds a file for the `use` of an entry, as with a module registered under a name of
its own, the areas of the other modules apply, and every command that writes warns with that name. Put the path of the
module's file into the entry, or name its areas with that name as `module`:
`{ prefix: "orders/", role: "stored", module: "shop-orders" }`.
The release's content migrations are the ids of the migration files, `migrations/*.ts` or the directory
`kestrel.migrationsDir` of `nuxt.config.ts` names, when the `features` in `shared/model.ts` or `kestrel.config.ts`
include `migrations` or cannot be read statically: a value that is no array literal, or an element that is neither
a string literal nor a spread of an array declared in the same file (a spread of the `features` export of
`shared/model`, whatever name it is imported under, counts as read, since that file is read on its own). `kestrel update` plans and rehearses those the database's ledger does not hold.
Features that are readable and leave `migrations` out name none, whatever `migrations/` holds. A migration file
whose default export has no `id` written as a string literal, and a `kestrel.migrationsDir` that is no string
literal, make the hook fail with the file's name, once the ids are collected.
A project that does not wire `KESTREL_MIGRATIONS` into the migrations module's `mode`, such as one from the
starter template, applies pending content migrations at every start whatever the variable says: the preset passes
no content migrations mode of its own.

- `s3` (`KESTREL_BLOBSTORE=s3`) → `blobstore-s3`, reading `KESTREL_S3_BUCKET`, `_ENDPOINT`, `_REGION`,
  `_ACCESS_KEY_ID`, `_SECRET_ACCESS_KEY` (each via `requiredEnv`) with `forcePathStyle: true`.
- `filesystem` or unset outside production → `blobstore-filesystem` at `KESTREL_BLOBS_DIR` when it is set
  (resolved against the process cwd), else under `<dataDir>/blobs`.
- Production with neither set → throws. With an `env` map, production means its `NODE_ENV` is `production`;
  without one it is the mode of the build, so a built server applies the rule whatever `NODE_ENV` its process
  has, like `adminPasswordHash()` and `mfaKey()`.

`presetModuleConfig()` opens `KESTREL_DATABASE_FILE` (resolved against the process cwd) for persistence-sqlite
and replication-sqlite when it is set, else `kestrel.db` in `dataDir`. With both variables, a start uses a
database file and blob directory outside the data directory. `kestrel update` runs pending content migrations
on a local start of the release on a copy of the database. With the server `nuxt build` writes to `.output`, the
`update` block of an environment in `kestrel.environments.json` starts it with the node server, answers the
readiness route the hook names and hands that start the copy, the blob directory, the port and a build id of its
own through `update.localBoot.env`. The start gets no variable beyond the hook's `localBootEnv` and these:

```json
{
  "release": { "dir": ".output" },
  "localBoot": {
    "command": ["node", "server/index.mjs"],
    "dir": ".",
    "env": { "KESTREL_DATABASE_FILE": "{database}", "KESTREL_BLOBS_DIR": "{blobs}", "PORT": "{port}", "NITRO_PORT": "{port}", "NUXT_APP_BUILD_ID": "{build}" },
    "readyPath": "/api/ready"
  }
}
```

`NUXT_APP_BUILD_ID` replaces the build id the server compares at start-up. Without it the local start stores
the release's own build id, and the production start of the same release with the same site URL sees no new
build and renders no page again, so the public export keeps what the pages showed before the content
migrations.

So a missing production hash or a missing S3 variable fails when the config loads, naming the variable,
instead of at the first request. `playground/kestrel.config.ts` deliberately keeps a literal filesystem
blobstore and the development hash instead, so `nuxt build` and `nuxt preview` need no environment at all.

### `kestrel.modules.ts` — only for a non-standard module

`kestrel.modules.ts` — the module *implementations* of `kestrel.config.ts`'s `modules` list, a record keyed by
each entry's `use:` — is optional. `#kestrel/modules` ships a registry of every standard kestrel module and a
`presetModules()` helper that looks each `use:` name up in it and returns that record:

```ts
// kestrel.modules.ts — only needed for a non-standard module
import { presetModules } from "#kestrel/modules";
import config from "./kestrel.config";
import myCustomModule from "./modules/my-custom-module";

export default presetModules(config.modules, { "./modules/my-custom-module": myCustomModule });
```

Omit the file entirely when every module in `kestrel.config.ts`'s `modules` list is a standard
`@michaelthielemann/kestrel-*` package — everything `presetModuleConfig()` emits is — so
`#kestrel/consumer-modules` falls back to `presetModules(config.modules)` with no `extra`, resolving
every entry from the registry. An unresolved `use:` name (not in the registry, and not in `extra`)
throws naming it. Boot's own order/provider/contract validation (`@michaelthielemann/kestrel`'s
`boot()`) is unaffected either way — `presetModules()` only builds the record of implementations. A
`kestrel.modules.ts` written by hand exports a record keyed by `use` as well, not a list in the order of
`config.modules`; a list stops the boot with `module-not-loaded`.

Like `pipelines/index.ts` (§4), this resolves once at Nuxt startup — adding or deleting
`kestrel.modules.ts` while the dev server is running needs a restart.

A module of your own builds its `configSchema` with zod 4: list `zod` `^4.6.6` in your dependencies
and `import { z } from "zod"`, so the install resolves the one copy the layer's
`@michaelthielemann/kestrel-renderer-nuxt` and Kestrel use. Kestrel reads the JSON Schema, variables,
defaults and secrets of a module's config through zod 4's own definitions and refuses to boot when any
node of a `configSchema` was built with zod 3, with a zod release older than 4.6.6 or with a copy that
reports no version (`invalid-config-schema`, naming the module and the path of the node). Kestrel's upgrade guide lists what zod 4 changes in a schema and which of it
`kestrel upgrade fix` rewrites ([zod 4 schemas](https://github.com/MichaelThielemann/kestrel/blob/v6.1.0/docs/upgrading.md#zod-4-schemas)).

`presetSchemas()` resolves `settings.navigation`'s schema to `<appRoot>/schemas/settings.navigation.json`
when that file exists, else the layer's own default (`layers/core/schemas/settings.navigation.json`) —
override it only if your navigation entries need a shape the default doesn't allow. A `min` or `max` of the list, or a bound of a field in
its rows, needs no file: declare it in `collectionsUi`, and the server checks it beside the schema. The default entry
is `{ label, link, target?, children? }`: `link` is the same value the admin `link` field stores, restricted
to `internal`/`external` here (the admin `link` field itself also supports `email`/`tel` elsewhere), and
`children` is at most one level deep. `getSettings` resolves every internal `link` to a public path via
`site.resolveLinks`, the same mechanism `resolvePage` uses for page bodies — an internal entry survives
the target page's slug changing, and a link to an unpublished or deleted page comes back with
`broken: true` set inline on the link value itself, not a `path`, rather than a path a public layout
could render.

## 3.5 Collections in the admin

```ts
// shared/collections-ui.ts
import { defineCollectionsUi, presetCollectionsUi } from "#kestrel/collections-ui";
import { contentTypes, features } from "./model";

export default defineCollectionsUi({
  ...presetCollectionsUi({ features, collections: contentTypes }),
  pages: {
    label: { singular: { en: "Page", de: "Seite" }, plural: { en: "Pages", de: "Seiten" } },
    icon: "file-text",
    editor: "blocks",
    fieldLabels: { title: { en: "Title", de: "Titel" }, status: "Status" },
    editorOwned: ["body", "seo"],
    fieldOverrides: {
      slug: { required: false, options: { from: "title" } },
      status: {
        options: {
          choices: [
            { value: "draft", label: { en: "Draft", de: "Entwurf" } },
            { value: "finished", label: { en: "Finished", de: "Fertig" } },
            { value: "published", label: { en: "Published", de: "Veröffentlicht" } },
          ],
        },
      },
    },
  },
}, contentTypes);
```

`presetCollectionsUi({ features, collections })` returns the `settings` entry always (pass your `contentTypes` so the optional standard fields get their labels, choices and a shared first row: `settings.titlePosition` (`suffix` | `prefix`, site title after or before the page title in `<title>`, default suffix) and `settings.titleSeparator` (the string between them, default `·`), and `settings.description` (localized text, the
site summary that heads `llms.txt` — see §8); the preset then also lays out every other settings field one per row — set your own `fieldLayout` to override), plus `redirects` (with its
`rules` repeater) when the `redirects` feature is on — both with `placement: "system"` set, so they
keep showing up as System tabs. Spread it first, then add your own collections (typically `pages`).
`serializeCollections()` (`layers/core/collections-ui/serialize.ts`, exported from
`#kestrel/collections-ui`) merges this against your `shared/model.ts` content types to build the
`SerializedCollection`s the editor renders and `GET /api/admin/schema` returns (§7).

Pass your `contentTypes` as `defineCollectionsUi(map, contentTypes)`'s second argument: without it the
shape guard can only check what needs no model.

- **Placement**: `placement?: "rail" | "system" | "account"` decides where a collection shows up —
  `"rail"` (the default for every collection that doesn't set one) gives it its own rail entry and
  dashboard card, linking to `/admin/<name>`; `"system"` puts it in a **System → \<name\>** tab
  (`single` kind only — `system.vue`'s tab list is `settings` first, then every other
  `placement: "system"` collection in model order, then the fixed feature tabs); `"account"` puts a
  `single` collection in the account menu (rail foot) instead. An invalid value throws, and so does a
  `multi` collection setting `placement: "system"` or `"account"` — only `"rail"` is valid for `multi`.
  `nav?: boolean` opts a `"rail"`-placed collection out of the rail link and dashboard card when set to
  `false`.

The `settings` entry's `navigation` field is a repeater the same way, with a `link`-typed sub-field
(restricted to `internal`/`external`) and a nested `children` repeater one level deep — the `Repeater`
field component supports a repeater inside a repeater generically, at any depth, so a consumer
`fieldOverrides.navigation` override isn't limited to one level either.

- **Enum labels**: an `enum` field's choices come from `contentTypes.<type>.fields.<field>.options` (the
  raw values); give them display labels with `fieldOverrides.<field>.options.choices` — a `{ value,
  label }` per value, matched by `value`. Every model value needs a matching choice, and every choice's
  `value` must be one of the model's `options` — either mismatch throws.
- **Field hint**: `fieldOverrides.<field>.hint` is a localized help text shown at the field in the editor, and
  `textField({ hint })` and the other field factories take the same key for a block's fields. The built-in slug and
  mounts fields show their own explanation behind it.
- **Slug source**: `fieldOverrides.<field>.options.from` names the field a `slug`-typed field is generated
  from — checked for every field of type `slug` in your model, not only one literally named `slug`; the
  named field must exist on the same collection, or serialization throws.
- **Empty address**: in a collection whose `site-default` route names a `home` (the pages), an empty address field
  of a page without a parent stands for that slug: the admin says so at the field and warns when the start page is
  taken; saving or publishing such a page sends it. Everywhere else, also below a parent page, the admin puts no address in place of an empty one. It is an
  empty field like any other: a required one is asked for when the entry is created and before it goes live, and a
  stored draft may be saved without it. An address of spaces only is removed at the field, which says so.
- **Address length**: a `slug` value has at most 255 characters (`SLUG_MAX_LENGTH` of
  `@michaelthielemann/kestrel-contracts/helpers/content-schema`). The admin refuses a longer typed address at the field
  and shortens one it derives; the bound does not apply to a slug field inside a block or a row. A stored longer
  address stays until it is changed, and `kestrel upgrade data` lists it. A save that does not send it is accepted,
  but the static export of a page whose address does not fit a file name fails.
  A live entry with a working copy is the exception: the copy carries every field and publishing it is refused, so
  the admin asks for a shorter address before it saves a change.
- **Relation labelField**: for a `ref` field pointing at a non-media collection, the record label shown in
  pickers is `fieldOverrides.<field>.relation.labelField` (a partial override — `many` and `collection`
  still come from the model), else the target collection's first `text` field, else `'title'` — the
  resolved name must exist on the target collection or serialization throws.
- **Field condition**: `fieldOverrides.<field>.condition` shows the field only while the condition holds, with
  the operators of a block prop's condition, and so do the fields nested in a repeater's
  `fieldOverrides.<field>.options.fields`. The content model has no condition of its own, so the override's
  condition is the field's whole condition: nothing is merged into it, and only the override's pattern is checked. A
  condition of the wrong shape, or a `regexp` that is not valid with the `u` flag, stops the start, naming the
  collection and the field. So does a `regexp` on a required row field of a repeater that the server's engine cannot
  check, such as one with look-around or a back-reference (see the patterns of a required block prop, under
  [Blocks](#blocks-condition)); `kestrel upgrade check` reports it as `blocks/condition`.
- Any `fieldLayout`, `fieldLabels`, `fieldOverrides` or `editorOwned` key naming a field your content model
  doesn't have throws, naming the collection and field — `fieldLayout` groups are checked recursively. A
  group (`{ kind: "group", label, hint?, rows }`) may carry a localized `hint`, shown as an (i) tooltip next
  to the group label rather than as text. A
  UI entry for a collection missing from the model throws too.
- `body` and `seo` (as `editorOwned` field names) and `media` (as a `ref.to` target) are names
  `layers/admin` itself expects — reserved by kestrel-web, not consumer-chosen; see the full reserved
  field list (`title`, `status`, `slug`, `body`, `seo`) and its enforced types/values in **Adding a
  collection** (§2) above.
- `layout` is reserved the same way, but never needs listing in `editorOwned` — serialization always
  treats it as editor-owned when the model has it, and throws if it is named in `fieldLayout` or
  `seoFields`. The page builder renders its select itself, directly below the row that holds slug/status, only
  when the collection has both a `slug` and a `layout` field and the build offers more than one layout.
- **SEO-section fields**: `seoFields: string[]` names fields (e.g. a `shareImage` media ref) that render
  inside the SEO section, below the meta title/description/noindex inputs, instead of in the main
  `fieldLayout` — useful for fields that are conceptually part of a page's social/share metadata. A field
  in `seoFields` must not also appear in `fieldLayout`, and the content model must have a `seo` field;
  either mismatch throws. Fields named in `seoFields` are never auto-appended to the main layout.
- **Layout inside a repeater**: a `repeater` field's own `options.fieldLayout` lays out its row's fields
  the same way a collection's top-level `fieldLayout` does — rows with `tracks`, optionally grouped —
  letting a repeater row read as one compact line (e.g. `label`/`link`/`target` side by side) instead of
  one field per line. It nests to any depth: a `children` repeater inside a repeater gets its own
  `fieldLayout` independently of its parent's. A block's own fields support this same `fieldLayout`
  grammar and validation too, through `defineBlock({ fieldLayout })` — see **5. Define your blocks** below.
- **A layout must name every field.** The editor renders only the fields a layout names; a field it leaves
  out is hidden, and if it is required its error still blocks saving with nothing to fix. The server therefore
  refuses to boot when a collection's `fieldLayout` or a repeater's `options.fieldLayout` (also one from
  `fieldOverrides`) leaves out a declared field, or when a collection's layout names a field twice; the error names
  the collection and the field, and `kestrel check` reports the same as `collection-layout`. Fields the editor
  handles elsewhere need no row: `editorOwned` fields
  (the way to hide a field on purpose), `seoFields`, `layout`, the workflow field (`status` unless
  `workflow` names another), which the status toolbar sets, and the preset's `mounts` field on `settings`.
- **Workflow**: `workflow?: { field, live, draft, done? }` names the field and the values that drive the
  status light, the publish/unpublish button and the public site's filter. You normally leave it out: a
  collection with the reserved `status` enum (`draft`, `finished`, `published`) gets
  `{ field: "status", live: "published", draft: "draft", done: "finished" }` derived for it, and that is
  also the filter the preset pins on the public `list`/`read` pipelines. Set it when your model names the
  field or the values differently, e.g.
  `workflow: { field: "state", live: "live", draft: "entwurf" }` or, keeping the field name and renaming
  only the values, `workflow: { field: "status", live: "live", draft: "entwurf" }` — a declared workflow
  replaces the reserved `draft`/`finished`/`published` check on a `status` field, which still has to be
  `type: "enum"`.
  **You must pass the same map as `definePreset({ collectionsUi })` (§4)**, or the public `list`/`read`
  pipelines would keep serving every status to anonymous callers; the layer refuses to boot when they
  disagree, naming the collection, the expected `?<workflow.field>=…` filter and this fix. `defineCollectionsUi`
  checks a declared workflow against the model you hand it: the field must exist and be `type: "enum"`,
  and `live`/`draft`/`done` must be among its `options`; the error names collection and field. Declaring a
  workflow without the content types — `defineCollectionsUi(map)` instead of
  `defineCollectionsUi(map, contentTypes)` — throws, because nothing could be checked.
  The status field's choice labels (in the admin language) are also the status names the admin shows: in the list's
  status column, and as a muted badge behind every record of the link picker and the relation field that is not
  live. A record without a status is shown as a draft. A collection without a workflow shows no badge.
- **`unfilteredPipelines`**: `unfilteredPipelines?: string[]` names pipelines of your own that read this collection
  without the workflow's live filter on purpose, for example because a step of your own filters after
  `content.list`. It only exempts those pipelines from the boot error about pipelines of your own described under
  "What a visitor without a session receives" (§4); the preset's own read pipelines are always checked. The collection
  needs an entry here with `label.singular` and `label.plural` for the list to exist, even when its workflow is derived
  from a `status` field. The admin does not receive the list. A name that no HTTP trigger reaches exempts nothing and is
  reported as a warning at start and in `kestrel check`.
- **Link fields**: a `link` field always renders as one row — the primary control (URL/email/phone input,
  or the internal-record picker) plus a settings icon button at the row end. The button opens a popover
  with the link type switch, the anchor field (internal links only) and the link-text field; it picks up a
  small active dot when an anchor or link text is already set, so editors can see there is more without
  opening it. `options.types` still limits which link types are offered.

### The admin's own language

`shared/admin-i18n.ts` is optional and overrides the admin's own chrome — the strings that are not
yours to name, unlike the `Localized` labels above:

```ts
// shared/admin-i18n.ts
import { defineAdminI18n } from "#kestrel-admin/i18n/define";

export default defineAdminI18n({
  en: { "nav.dashboard": "Overview" },
  fr: { "nav.dashboard": "Aperçu", "common.save": "Enregistrer" },
});
```

A shipped language (`en`, `de`) keeps every key you do not name; any other tag adds a language to the
account menu's language switch and falls back to English key by key. Unknown keys fail the typecheck.
Creating or deleting the file needs a dev restart, like the other optional consumer entries.
[`admin-i18n.md`](admin-i18n.md) has the whole mechanism, including how the initial language is picked
from `navigator.languages`.

### Suggesting texts for media files

The media viewer can offer a suggested alt text and description for an image. The layer ships no source of
suggestions: a project registers a provider, and without one the viewer looks exactly as before. Register it from a
Nuxt plugin, the way `registerFieldComponent` is used:

```ts
// app/plugins/media-suggestions.client.ts
export default defineNuxtPlugin(() => {
  registerTextSuggestionProvider({
    id: "describe-service",
    tool: "Describe service",
    model: "describe-2",
    locales: ["en", "de"],
    contentTypes: ["image/*"],
    async suggest({ file, locale, fields, signal }) {
      const answer = await $fetch<{ alt: string; description: string }>("/api/describe", {
        method: "POST",
        body: { id: file.id, locale, fields },
        signal,
      });
      return { alt: answer.alt, description: answer.description };
    },
  });
});
```

The example sends the media id, not a path or a URL, to a route of the project's own; nothing like it ships with the
layer. That route must require the admin session and the permission to edit media, look the file up by its id on the
server, and be the only place that calls the model service, so a caller cannot make the server fetch an address of its
choosing and no API key reaches the browser. `tool` and `model` are recorded with every text taken from the provider;
the server checks them, like the texts, when the editor saves, and shows its refusal as it is. A provider that runs in
the browser reports what it still has to download with `pendingDownload`, and `suggest` receives `onProgress`, with
`stage` set to `download` while it fetches and to `suggest` while it writes, to report the loading; a `total` it
cannot name leaves the bar without a percentage.

What the editor sees:

- **When.** A button "Suggest texts" in the viewer's texts section, only for a content language and a content type the
  provider names, only for someone who may save, and only when the server accepts a text origin (see below). The
  button asks per file and language; nothing runs on upload or for several files at once.
- **Download.** When `pendingDownload` answers more than `0`, the editor sees the size and confirms before anything is
  fetched. Loading shows "Downloading" with the percent and the size, then "Creating a suggestion", and can be cancelled; leaving the file, switching the language or closing the
  viewer cancels it too, and the provider's `AbortSignal` fires.
- **A replaced file.** Replacing the file stops a running request and removes a suggestion not taken yet. A text already
  taken stays in its field with its mark, and the viewer says that the AI texts still describe the previous file, until a
  new request fills or offers a text, answers with the same text, or no such text is left. Replacing in the viewer itself
  is always noticed. A change by somebody else is noticed when the viewer reads the file again and its size differs, so a
  replacement of the same size, or one read by a role that may not see `size`, gives no notice, and removing the stored
  metadata (`media.stripStored`) counts as a replacement. Reading the same file again changes nothing.
- **The answer.** An empty field is filled as an unsaved edit and marked "AI text"; the unsaved-changes guard
  applies. A field that already holds text is left as it is: the suggestion appears below it, labelled "Suggestion", and
  replaces the text only when the editor takes it. A standing note says the texts can be wrong. The viewer never
  shortens or drops a suggestion; a text the server refuses on saving, for its length for instance, comes back with the
  server's own message. After each action focus moves to the field or the button that stays, and a polite live region
  announces the result.
- **Failures.** A provider that throws `TextSuggestionError` with `unsupported`, `storage` or `memory` reports a refusal
  the editor can act on: the viewer shows it as a warning, and for `unsupported` it disables the button and says why.
  `unavailable`, and any other error, reads as a plain sentence; when the failure came from a request of the provider's
  route that carries an error id, the id follows the sentence with a copy button. The error itself is written to the
  browser console. An answer without a usable text says so.

Each text keeps where it came from. A suggestion saved as it was written is recorded as `ai`; one the editor changed
before saving, and a stored `ai` text an editor changes later, as `mixed`; a text written by hand, or changed without a
suggestion behind it, records none. The viewer and the library's detail column show the mark ("AI text", "AI text, edited") beside the text, and
visitors receive it as `textOrigin` on the media item. The admin sends `textOrigin` only when the served `updateMedia`
names it. `kestrel-media-default` accepts it since Kestrel 6.1.0; a server on 6.0.x, or one whose `updateMedia` was
replaced, answers a request that carries one with `400`, so the viewer offers no suggestions there. The file-level
origin of the viewer ("Origin") is a separate record about the whole file. Nothing is recorded about the editor who took a
suggestion.

Visitors receive only the kind (`ai` or `mixed`), not the tool or the model. A project that replaced the derived
`roles.anonymousFields.media` grant needs `textOrigin.alt.kind`, `textOrigin.title.kind` and
`textOrigin.description.kind` in it, or visitors cannot tell such a text from one an editor wrote (§4, "What a visitor without a session receives"; the upgrade rule
`preset/media-text-origin-grant` reports the gap).

## 4. Write the pipelines

`layers/core` ships every standard pipeline, its triggers, and the `pages.body`/`redirects.rules` schema
paths as a **preset**, grouped by feature and coupled to the Kestrel modules that implement it.
`pipelines/index.ts` is optional — you only need it once you have pipelines of your own to add to the
preset:

```ts
// pipelines/index.ts — only needed once you have pipelines of your own
import { preset } from "~~/kestrel.config";
import { definePipeline } from "#kestrel/pipelines";

const myJob = definePipeline({ name: "myJob", steps: ["authn.requireUser", "authz.requireRole", "authz.require:pages.read", "content.list:pages"] });

export const pipelines = [...preset.pipelines, myJob];
```

A pipeline of your own is not composed by the preset, so nothing is inserted into it: with `authz-roles`,
`authn.requireUser` needs `authz.requireRole` right after it, or the server refuses to boot, and
`authz.requireRole` only turns away an account without a role, so the pipeline also needs an
`authz.require:<permission>` step for what it does; without one, kestrel warns at boot with
`missing-permission`. A pipeline every signed-in account may run on purpose goes into `permissionlessPipelines`,
and a write pipeline open to callers without a session into `publicWrites`, both through the `overrides` of
`authz-roles` on top of `presetAuthzPipelines()` (§3, "What the builder derives").

The Nitro plugin imports `#kestrel/consumer-pipelines`, an alias `layers/core` resolves to your
`pipelines/index.ts` when that file exists, else to a default that re-exports `preset.pipelines`
unchanged — so a consumer with no pipelines of its own (like `playground`) needs no `pipelines/` directory
at all. `definePipeline` (exported from `#kestrel/pipelines`, alongside `preset`) is bound to `PresetStep`,
the union of every step name the preset's modules register, so a misspelled step in your own pipeline
fails `nuxt typecheck` the same way it does inside `overrides` (see below). If your own pipeline calls
steps from a module you added yourself, outside the preset's module registry, use
`pipelineDefiner<PresetStep | StepsOf<typeof myModule>>()` (also exported from
`@michaelthielemann/kestrel/definePipeline`) to widen the checked union to include that module's steps.
For pipeline shapes and trigger config beyond what `definePreset` covers, see the backend's own
[pipeline docs](https://github.com/MichaelThielemann/kestrel/blob/main/docs/pipelines.md).

That alias is resolved once, at Nuxt startup — adding or deleting `pipelines/index.ts` while the dev
server is running needs a restart to switch between the consumer file and the default.

### Checking step results in development

The backend can check what every step leaves in `result` against the output the pipeline's steps declare up to that
step, and fail the run when they differ. The dev server runs with that check; a production build never does. With
the check on, a step whose result does not match the declared output ends the request with a `500` and the code
`INTERNAL`, for the preset's steps as well as for your own, so a step of your own or a pipeline override that returns
something other than it declares fails while you write it, not later in production. Set `KESTREL_VALIDATE_OUTPUT=0`
to start the dev server without the check:

```sh
KESTREL_VALIDATE_OUTPUT=0 pnpm dev
```

Any other value, or none, leaves the check on.

### Writing the server log somewhere else

The embedded backend logs to the console. A file `kestrel.logger.ts` at the project root, with a `Logger` of
Kestrel as its default export, replaces that console logger: the boot, the request handlers, the report of a failed
boot and the start-up checks of the layer write to it.

```ts
import { consoleLogger, type Logger } from "@michaelthielemann/kestrel";

const logger: Logger = {
  ...consoleLogger,
  error(message, data) {
    consoleLogger.error(`[site] ${message}`, data);
  },
};

export default logger;
```

`step`, `info` and `error` are required, `warn` is optional. Without the file `#kestrel/consumer-logger` resolves to
`consoleLogger` and the output stays as it was. Creating or deleting the file needs a dev restart, like the other
optional consumer entries.

### Adding an endpoint of your own

An endpoint of your own is a module that provides the step, a pipeline that calls it and an HTTP trigger. The
layer loads them from fixed files, which differ from the backend's layout
([`getting-started.md`](https://github.com/MichaelThielemann/kestrel/blob/main/docs/getting-started.md) §6
describes the module itself):

1. **The module**: a `module.ts` with a default export from `defineModule()`, anywhere in the project, for example
   `modules/greet/module.ts`. Its `configSchema` is a zod 4 schema (§3, `kestrel.modules.ts`).
2. **The config entry**: append `{ use: "./modules/greet/module.ts", config: {} }` to the list
   `presetModuleConfig()` returns, and `{ http: "GET /greet", pipeline: "greet" }` to `preset.triggers`:

   ```ts
   // kestrel.config.ts
   const modules = [...presetModuleConfig({ /* … */ }), { use: "./modules/greet/module.ts", config: {} }];
   export const preset = definePreset({ modules, features, collections: contentTypes });
   export default defineConfig({ modules, triggers: [...preset.triggers, { http: "GET /greet", pipeline: "greet" }], http: null });
   ```

3. **The implementation**: pass the module to `presetModules()` in `kestrel.modules.ts`, keyed by its `use` string.
   Without it, `presetModules()` throws that it knows no implementation for the entry.

   ```ts
   // kestrel.modules.ts
   import { presetModules } from "#kestrel/modules";
   import config from "./kestrel.config";
   import greet from "./modules/greet/module";

   export default presetModules(config.modules, { "./modules/greet/module.ts": greet });
   ```

4. **The pipeline**: export it from `pipelines/index.ts` next to `preset.pipelines`. `pipelineDefiner()` widens the
   step names `nuxt typecheck` accepts by those of your module, so a misspelled `greet.say` fails the check. The route
   needs a signed-in caller here; see the last paragraph for a public one.

   ```ts
   // pipelines/index.ts
   import type { StepsOf } from "@michaelthielemann/kestrel/catalogue";
   import { pipelineDefiner } from "@michaelthielemann/kestrel/definePipeline";
   import type { PresetStep } from "#kestrel/pipelines";
   import { preset } from "~~/kestrel.config";
   import greet from "~~/modules/greet/module";

   const definePipeline = pipelineDefiner<PresetStep | StepsOf<typeof greet>>();

   const greetPipeline = definePipeline({
     name: "greet",
     steps: ["authn.requireUser", "authz.requireRole", "authz.require:settings.read", "greet.say"],
   });

   export const pipelines = [...preset.pipelines, greetPipeline];
   ```

   The layer loads no other file under `pipelines/`, so a `pipelines/greet.ts` that `index.ts` does not import is never read, and a trigger
   on it fails the start with `unknown-trigger-pipeline`. The error then points at `pipelines/index.ts`, `kestrel
   check` reports the warning `pipeline-entry-hint`, and the build warns about a `pipelines/<name>.ts` or a
   `modules.ts` in a project without `pipelines/index.ts`.
5. **Restart** the server after creating or deleting `kestrel.modules.ts` or `pipelines/index.ts`; the layer
   resolves both once at startup.

Mounted under `/api`, the route above answers `GET /api/greet` for a signed-in caller whose role holds
`settings.read`. A pipeline that visitors without a session reach follows the rules in "What a visitor without a
session receives" below.

| | backend (`kestrel/docs/getting-started.md`) | this layer |
|---|---|---|
| module implementations | `modules.ts`, a record keyed by the `use` of each `config.modules` entry | `kestrel.modules.ts`, `presetModules(config.modules, extra)` |
| pipelines | one file per pipeline, `pipelines/<name>.ts` | `pipelines/index.ts` exporting `pipelines`; no other file is read |
| triggers | in the config's `triggers` | the same, appended to `preset.triggers` |
| new file | read on the next start | read on the next start; the dev server needs a restart |

### What a visitor without a session receives

Every read of the preset that a caller without a session can reach ends with
`authz.fields:<resource>?shape=<item|list|array|file>`, the step of `authz-roles` that cuts the answer to
the fields that caller may see: `resolvePage`, `readPage` and `listPages` (`pages`), `getSettings`
(`settings`), `getMedia` and `listMedia` (`media`), the media file routes (`mediaFile`, response headers
only), `renderRedirects` (`redirectRules`), `getRedirects` (`redirects`), the index file routes
(`indexFile`, response headers only) and every collection's
`list<Name>`, `read<Name>` and `get<Name>` (the collection's name). The pipelines only a signed-in editor
reaches end with it as well where they answer entries, media items or accounts. A caller without a session, or with
one whose roles are none of the configured ones, keeps the fields `anonymousFields` grants for the
resource; a signed-in editor or admin keeps the whole answer, unless you give their roles a field grant
("What a role sees and changes" below).

`presetModuleConfig()` derives `anonymousFields` from your content model and features, for the resources
whose read permission `roles.anonymous` holds (`<type>.read` for a content type, `media.read` for media and
its files) and for the redirect rules and the index files, which no permission gates. `roles.anonymous` takes read permissions
only: `authz-roles` refuses to start with `*`, `<type>.*` or any permission other than `<type>.read` there.

| Resource | Fields a visitor receives |
|---|---|
| each content type | `id` and every field of the model (the workflow's status field included), plus `_locales` and `_translations` when the model has locales |
| `pages`, additionally | `_locale` (with locales), `_links`, `_paths`, `redirect` with the `redirects` feature, and `route.type` when another collection has public addresses |
| `settings`, additionally | `_links` |
| `media` | `id`, `path`, `filename`, `contentType`, `size`, `width`, `height`, `alt`, `title`, `description`, `provenance.origin`, `textOrigin.alt.kind`, `textOrigin.title.kind`, `textOrigin.description.kind`; with `images` also `focus`, `variants[].size`, `.width`, `.height`, `.format`, `.path`, `.crop`, and `framing.width`, `.height` |
| `mediaFile` | the headers `cache-control` and `x-content-provenance`; with `images` also `x-kestrel-variant` |
| `redirectRules` | `from`, `pattern`, `target`, `status` (with `redirects`) |
| `indexFile` | the headers `etag` and `cache-control` (with `delivery`) |

Everything else is cut for them: a document's `createdAt` and `updatedAt`, a media item's `folder`,
timestamps, the tool and the model behind the file or one of its texts, `available`, `variantCounts` and every member of `framing` but `width` and `height`, and a
variant's `bytes` and `state`.

`presetModuleConfig()` takes the `exclude` and `overrides` you give `definePreset()` as its `pipelines`
option, and derives no grant for a resource whose every preset read they exclude or override without its
field step, so excluding or keeping private all reads of a collection needs no grant change. Pass one
object to both functions, as the example in §3 does with `pipelineChanges`:

```ts
const pipelineChanges: PresetPipelineChanges<typeof contentTypes> = {
  exclude: ["listNews", "readNews"],
};
const modules = presetModuleConfig({ …, pipelines: pipelineChanges });
export const preset = definePreset({ modules, …, ...pipelineChanges });
```

Given only to `definePreset()`, the server does not start as soon as no pipeline is left that cuts the resource,
as for `mediaFile` without `downloadMedia` and `serveMediaFile`: `authz-roles` refuses the grant it derived, and the
message names the resource and says to pass the same `exclude` and `overrides` to both functions. The grant of a
collection whose pipelines still save entries stays without an effect.

The model is the public contract: a field you add to a content type is public on every published
document. To keep a field from visitors, narrow the grant of its resource in `roles.anonymousFields` —
the list replaces the derived one field by field, and an empty list removes the resource. The example
keeps every derived `pages` field except `layout`, and gives visitors a smaller media item that still says whether its alt text is machine-written:

```ts
roles: {
  roles: { admin: ["*"], editor: ["pages.read", "pages.write", "pages.manage", "media.*", "images.read", "settings.read", "redirects.*"], reviewer: ["pages.read"] },
  anonymous: ["pages.read", "settings.read", "media.read"],
  anonymousFields: {
    pages: ["id", "slug", "title", "body", "seo", "status", "shareImage", "_locales", "_translations", "_locale", "_links", "_paths", "redirect"],
    media: ["id", "path", "alt", "textOrigin.alt.kind", "width", "height", "focus", "variants[].size", "variants[].path", "variants[].width", "variants[].height", "variants[].crop", "framing.width", "framing.height"],
  },
  fields: { reviewer: { pages: ["createdAt", "updatedAt"] } },
},
```

The page data a public page keeps (`toPublicPage()`: the page without its timestamps) matches what a
visitor receives under the derived `pages` grant, so with it a signed-in editor, a logged-out editor and a
visitor get the same page data on the Node site. A narrowed grant cuts only the visitor's answer: an
editor's page data on the Node site then keeps the fields visitors lose. It goes to the editor alone, and
the static export, rendered without a session, keeps the narrowed shape.

With `images`, the derived `media` grant carries `focus`, `variants[].crop`, `framing.width` and
`framing.height` next to the variant fields. A narrowed grant that keeps the variants needs `width`, `height`,
`focus`, `framing.width`, `framing.height` and `variants` whole or `variants[].size`, `variants[].path`,
`variants[].width`, `variants[].height` and `variants[].crop`. The server starts without any of them, but the
public page changes:

- without `variants[].path`, a linked variant has no source and the image is broken;
- without `variants[].size`, the named size is never found and the whole image is shown from the original;
- without `variants[].width` or `variants[].height`, no variant is linked and the original is shown;
- without the item's `width` and `height`, an original shown for a size without a listed variant gets no
  `srcset` and no box;
- without `framing.width` and `framing.height`, an original shown for a size without a listed variant takes
  the item's `width` and `height` as its box, turned only when a declared `inside` variant shows the other
  orientation, and leaves the declared `cover` variants out of its `srcset` when none does;
- without `variants[].crop`, the `srcset` is grouped by the declared `cover` sizes (§6): a `cover` size
  loses the `inside` widths of its ratio, and a cut variant of a `cover` size declared only in
  images-default's own `sizes` config can enter an `inside` size's `srcset`. With only some of
  `variants[].crop.left`, `.top`, `.width` and `.height`, uncut variants still group by their crop, and only a
  variant whose crop is set falls back to that grouping;
- without `focus` (or all of `focus.x`, `.y`, `.w` and `.h`), there is no `object-position`, so an original or `inside` variant in a box of another
  ratio stays centred.


A path is relative to one item of the answer: `title` keeps the member whole, `provenance.origin` keeps
`provenance` holding only `origin`, `variants[].path` keeps each variant holding only `path`. `fields`
grants a role, joined with the anonymous grant, what it keeps of a resource; a role without an entry
keeps everything. The server does not start when a grant names a field no pipeline of its resource declares
(`anonymousFields.media names "folderr", which no pipeline ending with authz.fields:media declares`), or
when a grant you named in `roles.anonymousFields` has a resource no pipeline cuts.

The rules for your own pipelines follow from kestrel's boot check:

- **An override of one of these reads** replaces the step list whole. Write it in the pipeline changes
  object both preset functions get. While anonymous callers can reach it, it ends with the same
  `authz.fields:…` step, or the server does not start
  (`pipeline "getMedia" answers anonymous callers but does not end with authz.fields:<resource>?shape=item`).
  An override behind `authn.requireUser`, or of a read whose permission `anonymous` does not hold, needs no
  step; keep it anyway if you may grant the read to visitors later.
- **A pipeline of your own** that a caller without a session reaches over HTTP and that answers with a
  result ends with `authz.fields:<resource>?shape=<shape>` too, and `roles.anonymousFields` grants that
  resource's fields unless it is one of the resources above and a preset read of it still ends with its
  cut. When you exclude every preset read of a resource and read it through your own pipeline, name the
  resource in `roles.anonymousFields`; the server refuses to start while a
  pipeline needs such a grant. The boot message names the shape
  the declared output needs.
- **A pipeline of your own that reads content** with `content.list:<collection>` or `content.get:<collection>`
  carries the workflow filter in the step argument when a caller without a session reaches it, because the
  step returns every status otherwise: `content.list:news?<field>=<live value>`, for the default workflow
  `content.list:news?status=published`. The server refuses to start, and `kestrel check` reports the error
  `status-filter`, for such a step in a pipeline an HTTP trigger reaches unless the pipeline runs
  `authn.requireUser` before it; the message names the pipeline, the step and the step it expects.
  `authz.require` does not count as a sign-in, since a permission can be granted to visitors. A pipeline that reads
  unfiltered on purpose is named in `unfilteredPipelines` of the collection's entry in `shared/collections-ui.ts`
  (§3.5). The preset's own `list<Plural>`, `read<Singular>` and `get<Plural>` pipelines are checked the same way and
  cannot be named there.
- **A step of your own that answers early** with `ctx.done()` declares `terminalOutput`; a run that ends
  this way without it fails, and in a pipeline anonymous callers reach every member of that early answer
  needs a grant, or the server does not start.

### What a role sees and changes

`roles.fields.<role>` keeps a role to some fields of a collection, of `media` or of the accounts (`users`). It holds
for reading and for writing. A field the role does not see is missing in every answer and in the admin, it keeps its
stored value when somebody with this role saves the entry, and a request that names it, even with `null`, is answered
400 with the reason `kept-field`. Here an assistant looks after the team without the phone numbers:

```ts
roles: {
  roles: { admin: ["*"], assistant: ["team.read", "team.write", "team.manage", "media.read"] },
  anonymous: ["pages.read", "settings.read", "media.read", "team.read"],
  anonymousFields: {
    team: ["id", "name", "role", "photo", "status", "_locales", "_translations"],
  },
  fields: {
    assistant: { team: ["updatedAt", "_corrected", "_incomplete", "_unoffered", "_undeclared", "_replaced", "_events", "restore"] },
  },
},
```

**What decides whether a field is hidden**

- A role always sees what visitors see. To hide a field from a role, take it out of `anonymousFields.<resource>` too,
  since the derived grant names every field of the model. A field the public pages need cannot be hidden from a role.
- A role without a grant for a resource sees all of it, and so does an account as soon as one of its roles has none. An
  account whose roles all have one sees the fields of all of them.
- A path into a field, such as `provenance.origin`, shows that part only. The field cannot be changed, and the admin
  leaves it out of its forms.

**What the grant has to name besides the fields of the model.** A grant cuts what the server says about an entry too:

| Member | Without it |
|---|---|
| `updatedAt` | the role changes no entry: a save, a deletion, a workflow step and the restore of a version have to name the state they were made on. The admin opens such an entry view only, plans no workflow step, locks these changes in the editor, the lists and the page tree and names this field as what is missing; a list has no column for it and is sorted by its first one. All of this holds also where the role sees every field of the model and for a collection in `lastWriteWins`. Of a file, the texts and the framing are locked. `kestrel check` warns about a role that may write and does not see it |
| the status field | no publishing, no workflow steps and no history of them; `kept-field` for a request that tries |
| `_locales`, `_translations` | the editor does not know which languages an entry has |
| `_paths` | no address in lists and in the search (collections with public addresses) |
| `_corrected` | the editor does not say what the server changed in a saved value |
| `_incomplete`, `_unoffered` | the message about an entry from the trash does not name the empty fields and the values the site no longer offers |
| `_undeclared`, `_replaced` | the message about a restored entry does not name what has no field any more and which choice was replaced |
| `restore` | restoring a version does not say what stayed as it is (with `revisions`) |
| `_workingCopy`, `_appliedCopy` | no mark in lists, and no word that a working copy was applied whole (with working copies) |
| `_events` | a save does not say that the delivery failed or is still waiting |

The server does not start when a grant names a member no pipeline of the collection has, for example `_appliedCopy`
without working copies or `_paths` in a collection without addresses. A narrowed `anonymousFields.pages` keeps `redirect`
and `route.type` where the table above names them, or the server does not start either.

For `media` a grant needs `id`, `filename`, `path`, `contentType` and `size`, which visitors see anyway, and `folder`,
`updatedAt` and `_corrected`. The media library and the picker ask for a folder and a type, and the server refuses to
filter by a field the role does not see (400 with `unreadable-field`). `alt`, `title`, `description`, `provenance` and
`framing` belong in it where the role changes them, and `textOrigin` with the texts. Without `createdAt` the library shows
no upload date and lists files by name, and without `trashedAt` and `expiresAt` its trash shows no dates. For `users` name
at least `id`, `username` and `_changeable`: without `_changeable` the admin cannot tell which accounts the role may change,
and offers actions the server refuses.

Where a role sees neither the title nor another text field of a collection, the admin names its entries by their address.

**What the role cannot do**

- It cannot create an entry whose collection requires a field it does not see, and the admin does not offer it.
  A required field that is empty in a stored entry blocks publishing until somebody who sees it fills it in
  (`kept-required`). The answer and the admin say that such a field is empty, never which one; the server log has the name.
- It cannot bring back an older value of a hidden field: restoring a version leaves these fields as they are today, and the
  admin says so before. A working copy is applied whole, hidden fields included, and the admin says so afterwards; an entry
  comes back whole from the trash too.
- A copy it makes of an entry has no value in the hidden fields, and the admin says so.
- It exports no collection it sees in part: the export fails with `withheld-fields` instead of writing an incomplete file.

**What a grant does not cover.** The reports of broken links and references, the list of entries that use a file or an
entry, the list of failed runs and the delivery state show names of fields, addresses or messages of entries of every
collection. `kestrel check` names the ones a restricted role reaches, and Insights lists them with what it found at the start:
the report of broken links, the list of failed runs and the list of undelivered events as warnings, since they can repeat a
value the role does not see, the others as notes. With `--fail-on warning` the check fails on the warnings alone. Where that
is too much, give their permissions only to roles without a field grant.

**Pipelines of your own and overrides.** One that changes an entry or shows it to editors names both steps:

```ts
steps: ["authn.requireUser", "authz.require:team.write", "authz.keepFields:team", "content.update:team", "authz.fields:team?shape=item"],
```

The server does not start when a role with a grant reaches a pipeline without the step it needs, and names the pipeline
and the step. A project without `roles.fields` needs neither.

### User administration

The preset wires the whole user lifecycle to `authn-multi` and guards every route with
`authz.require:users.manage`:

Nobody changes an account that has a right they lack, nor gives a role that does (`@michaelthielemann/kestrel-authn-multi`,
"Accounts with more rights"). `listUsers` and `getUser` answer `_changeable` per account; for one that is `false`
the admin offers only a read-only view with the reason. A role for user administration therefore needs the rights of
the accounts it looks after.

| route | pipeline | answer |
|---|---|---|
| `GET /users`, `POST /users`, `GET /users/:id` | `listUsers`, `createUser`, `getUser` | the user(s) |
| `GET /users/roles` | `listAssignableRoles` | `{ roles: string[], grantableRoles: string[] }`: the role names `presetModuleConfig`'s `roles` defines, in configuration order, and those the caller may give; the admin's user dialogs offer the latter and keep the roles an account holds |
| `PATCH /users/:id` | `updateUser` | the user; `{ username?, roles? }`, emits `user.updated` |
| `PUT /users/:id/password` | `setPassword` | `{ ok: true }`, emits `user.passwordSet` |
| `POST /users/:id/deactivate` / `/activate` | `deactivateUser`, `activateUser` | `{ ok: true }`, emits `user.deactivated` / `user.activated` |
| `DELETE /users/:id` | `deleteUser` | `{ ok: true, reassignTo: { id, name } \| null }`, a hard delete, emits `user.deleted` with the step result |
| `POST /admin/users/:id/revisions/reassign` | `retryReassignRevisionAuthor` | with the `revisions` feature: `{ from, to, revisions }`, re-runs the author reassignment against a freshly verified target; 409 while `:id` still names a user, 400 when it is not a UUID, and each run raises `user.revisionsReassignRetried` |
| `POST /admin/users/:id/audit/anonymize` | `retryAnonymizeAuditUser` | with the `audit` feature: `{ entries }`, re-runs the audit anonymisation; needs a recent password check; 409 while `:id` still names a user, 400 when it is not a UUID, and each run raises `user.auditAnonymizeRetried` |

**Accounts without a role.** An account none of whose roles `presetModuleConfig`'s `roles` defines may
sign out and read its own identity (`GET /me`), and nothing else behind a login: the preset puts
`authz.requireRole` right after `authn.requireUser` in every pipeline but `me` and `logout` — in your
`overrides` too — so each answers it 403, `GET /api/admin/schema` included. Public reads serve it like an
anonymous visitor. The admin shows such an account a notice and the sign-out, no navigation.

The username is the identity — there is no e-mail field. Roles are free strings, but `createUser` and
`updateUser` reject a `roles` array containing a name absent from `presetModuleConfig`'s `roles` option
with 400 `VALIDATION` and `details.unknown` before writing anything. Nobody can delete or deactivate
their own account (400), and the last active holder of `users.manage` can be neither deactivated, nor
deleted, nor stripped of that permission (409 `LAST_ADMIN`).

**`users.manage` reaches as far as the rights of its holder.** A holder gives only roles whose rights it has itself (roles an account already
has may stay), and
changes, activates, deactivates, deletes or sets the password (`PUT /users/:id/password`) only of accounts whose rights it has; the
rest is refused with 403 and `details.reason` `role-beyond-rights` or `account-beyond-rights`. With the `mfa` feature the
same holds for resetting a second factor. With `*` that is every account down to the last admin. A role that grants
`users.manage`, also through `users.*`, still decides who gets in, so keep it to people who may.

**Recent password check.** `createUser`, `updateUser`, `setPassword`, `deactivateUser`, `activateUser`,
`deleteUser` and, with the `replication` feature, `replicationRestore` run
`authn.requireRecentAuth:300` after their permission check: when the session's password was last
checked more than five minutes ago (at login, a password change, or a confirmation) they answer
`403 REAUTH_REQUIRED`. `POST /me/confirm-password` (`confirmPassword`, `{ password }`, rate-limited like
the password change) confirms it: 200 and the session counts as fresh again, 400 when
the password is wrong. The admin asks for the password in a dialog and repeats the action on its own.
`setPassword` refuses the caller's own account with 400; one's own password changes through
`POST /me/password` with the current one.

**Own sessions.** Three pipelines let a signed-in account see and end its own sessions, behind `authn.requireUser` and
the role check and with no permission: `GET /me/sessions` (`listOwnSessions`) answers `[{ id, createdAt, lastSeenAt,
current }]`, `DELETE /me/sessions/:id` (`endOwnSession`) ends one and answers 404 for a session of another account,
and `POST /me/sessions/end-others` (`endOtherSessions`) ends every other one. Ending the current session removes the
session cookie. They need `authn-multi` with the steps `authn.listSessions`, `authn.endSession` and
`authn.endOtherSessions`, and store nothing beyond the session rows. The admin offers them as "Active sessions" in the
account menu, asks before ending anything and warns before ending the session in use, which signs the account out.
`lastSeenAt` is `null` without an idle limit. The idle limit of the account is unchanged.

**Idle limit.** `session.idleTimeoutSeconds` passes `idleTimeoutSeconds` to `authn-multi`, which then also
ends a session after that many seconds without a request, up to 60 seconds earlier, because it records
activity at most once a minute; `sessionTtlSeconds` stays the longest a session lasts. It needs an
`authn-multi` that knows the setting. Without it nothing changes. With it the preset adds the pipeline
`sessionTimes` at `GET /me/session` (`authn.requireUser`, `authz.requireRole`, `authn.loadSession`), which
answers `{ remainingSeconds, idleTimeoutSeconds, idleRemainingSeconds }`. A request with the header
`x-kestrel-background` does not count as activity; the admin sends its timer-driven requests with it, and
`ApiRequestOptions.background` does the same for your own admin code.

The admin counts a person's input as activity: keys, pointer, wheel, touch and focus in the admin send one
request to `GET /me/session` at most once a minute. `runtimeConfig.public.kestrelSessionActivity`
(`NUXT_PUBLIC_KESTREL_SESSION_ACTIVITY`) set to `"requests"` counts only the requests the admin sends for a
person's actions; the default is `"interaction"`. Two minutes before the limit, or a third of a shorter one,
a dialog counts down and offers "Sign out" and "Extend session". Signing out over unsaved changes asks
first, in the dialog itself. When extending gets no answer the dialog says so with the error id and the
countdown keeps running. When the session ends while an editor holds unsaved changes, the admin stays on the page, keeps the
input and offers sign-in in a new tab, as for any other ended session, and after the dialog is closed keeps
that offer at the top of the page until the session is live again; without unsaved changes it goes to the
sign-in page, which says that the idle limit signed the person out (query `idle`, the limit in minutes) and
leads back to the page they were on after signing in.

`DELETE /users/:id` takes an optional `{ reassignTo }` in the body: the id of an active user other
than the one being deleted, whose name the deleted user's revisions take over. Without it the author
reference is anonymised. An unusable target answers 400, an unknown one 404, and the user is *not*
deleted in either case. The admin's delete dialog offers both, defaulting to anonymising — see
**Personal data** below.

`POST /admin/users/:id/revisions/reassign` and the `reassignRevisionAuthor` listener on `user.deleted`
both verify the target through `authn-multi` right before the reassignment runs: an id that names no
user or an inactive user is rejected (404 or 400) and no revision is touched; a caller-supplied `name`
is ignored, the canonical username is looked up fresh. This closes the gap between a delete-time target
that was valid and the same target having since been deactivated or removed by the time the listener
or a retry actually runs.

### Features

| feature | required module(s) | adds |
|---|---|---|
| `ratelimit` | kestrel-ratelimit-memory | part of every preset, listed in `features` or not, and the module is required: `sweepRateLimits` (cron); `ratelimit.check:login` and `ratelimit.check:loginAccount` at the start of `login` and `ratelimit.rememberDevice:loginAccount` before its `events.emit:auth.loggedIn` (all three left out with `unlimitedLogin: true`), `ratelimit.check:passwordCheck` after `authn.requireUser` in `changePassword` and `confirmPassword` |
| `sanitizeSvg` | kestrel-sanitize-svg | SVG sanitize step before the upload step in `uploadMedia`; only with this module configured does `layers/core` serve SVG inline (`inlineTypes`), otherwise SVGs are delivered as attachments. Required with `delivery` unless `image/svg+xml` is denied — see the note below the table |
| `references` | kestrel-references-default | `brokenReferences`, `pageReferrers(Many)`, `mediaReferrers(Many)`, `<name>Referrers(Many)` per generic multi collection, `rebuildReferences`, `scanReferences` (cron); check/index/guard/unindex steps in the create/update/delete pipelines of `pages` and every generic multi collection, `deleteMedia`, `deleteMediaFolder`, `references.dropReferenced` before the purge steps that a person starts, `references.recheck:media` after every change that takes a file away or brings it back, a re-index step in each `delete…Translation`, a check step before the write of `setSettings` and each generic single, and a re-index step after the write of these and of `setRedirects` |
| `links` | kestrel-links-default | `brokenLinks`, `rebuildLinks`, `checkLinks` (cron); extract/unextract steps in `createPage`, `updatePage`, `deletePage`, and a re-extract step in `deletePageTranslation` when it exists |
| `delivery` | kestrel-delivery-static + kestrel-renderer-nuxt | `pagePublishStatus`, `publishAllPages`, `pagesStaleStatus`, `retryStalePages`, `rerenderPage` and `rerender<Name>` per mounted collection, `resumeStalePages` (cron), `deliveryBuildCheck` (run at start), two event pipelines that publish the saved page: `publishPage` (triggered by `page.created`, `page.updated`, `page.restored` with `revisions`, `page.restoredFromTrash` with `trash`, and `page.translationRemoved` when the model is translatable) and `unpublishPage` (triggered by `page.deleted`), the same per mounted collection on `publish<Name>` and `unpublish<Name>`, and the dependents pipelines that re-render the pages showing a change: `pageDependents`, one `<name>Dependents` per collection, `settingsDependents`, `mediaDependents`, with `eventsQueue` also `republishOutput`, `refreshIndexes` and `refreshLlms`, and `serveSitemapXml`, `serveRobotsTxt`, `serveLlmsTxt`, `serveLlmsFullTxt` at `GET /sitemap.xml`, `/robots.txt`, `/llms.txt`, `/llms-full.txt` (§8, "Index files"), with the `search` option `serveSearchIndex` at `GET /_search/:file` and, with `eventsQueue`, `refreshSearch`, with the `data` option `serveData` at `GET /_data/:collection/:file` and, with `eventsQueue`, `refreshData`, and with `redirects` `requeueRedirectCoverage` — see the notes below the table |
| `redirects` | kestrel-redirects-default | `getRedirects`, `setRedirects`, `renderRedirects`; redirect-lookup step in `resolvePage`; export step at the end of `publishAllPages` (only when `delivery` is also on); `pathsMovedRedirects` records automatic redirects and `refreshRedirects` (on `redirects.stale`, with `delivery` also on `delivery.pathsChanged`, and every five minutes) writes `redirects.json` after them; with `delivery`, `delivery.deliveredPaths` stands in front of every step that lists the redirects, so the redirect of a moved page is published once the page is delivered at its new address (`waitForDelivery` of `redirects-default`, §8, "Redirects at the edge"), and `setRedirects`, `removeAutoRedirect` and `refreshRedirects` emit `redirects.updated`, `redirects.autoRemoved` and `redirects.autoRecorded`, on which `requeueRedirectCoverage` re-renders the pages a rule covers and those withheld as redirected; the editor refuses a source under `/api`, `/admin`, `/media`, the build assets path (`/_nuxt` unless the site moves it, see `buildAssetsPath`), `/__nuxt_island`, `/__nuxt_error`, `/_ipx` or `/_preview` (the list the preset hands to redirects-default as `reservedPaths`) |
| `images` | kestrel-images-default | Routes, an event and a cron job for image variants, plus boot-time size registration — see the list below the table |
| `replication` | kestrel-replication-sqlite | `replicate` (cron), `replicationStatus`, `replicationPoints`, `replicationSnapshot`, `replicationRestore` |
| `migrations` | kestrel-migrations-default | `listMigrations`, `applyMigrations` (`GET /admin/migrations`, `POST /admin/migrations/apply`), and on `migrations.applied` `rebuildPathsAfterMigrations` (with a `pages` collection) and `rebuildIndexesAfterMigrations` (`references.rebuild` and `references.scan` with `references`, `links.rebuild` with `links`; composed only with one of the two) |
| `audit` | kestrel-audit-persistence | `auditAuth` (on `auth.loggedIn`/`auth.loggedOut`), `auditUsers` (on `user.created`, `user.updated`, `user.deactivated`, `user.activated`, `user.passwordSet`, `user.passwordChanged`), the module's own security entries (`auth.failed` for a failed sign-in or password check with the attempted username, `access.denied` for a 403, `access.rateLimited` for a 429), every entry with the client address, `anonymizeAuditUser` (on `user.deleted`), `retryAnonymizeAuditUser` (`POST /admin/users/:id/audit/anonymize`, `users.manage`), `auditUserRepairs` (on `user.auditAnonymizeRetried`, and on `user.revisionsReassignRetried` with `revisions`; records the caller without the user the repair was about), with `audit: { recordChanges: true }` in `definePreset()` (default off; see the deployment guide, "Security events") one pipeline per kind of change that cannot be taken back or concerns the whole site, each left out with `exclude`: `auditContentDeletions` (on `<event>.deleted` and `<event>.translationRemoved` of every multi collection), `auditMediaDeletions` (on `media.deleted`, and `media.trashed` with a media trash), `auditSettings` (on `settings.updated`), `auditRedirects` (on `redirects.updated` and `redirects.autoRemoved`, with `redirects`), `auditRestore` (on `replication.restorePrepared`, with `replication`) and `auditMigrations` (on `migrations.applied`, with `migrations`), and `pruneAudit` (cron `45 4 * * *`) as soon as `audit: { retentionDays }` is configured (the module's own default is 90 days, but without the key the preset adds no `pruneAudit`), and with `transfer` `auditTransfers` (on `transfer.started`, `transfer.confirmed`, `transfer.cancelled`) and `auditFinishedTransfers` (on `transfer.finished`, and on `transfer.failed` with `audit: { recordTransferFailures: true }`, with the user who started the job) |
| `mfa` | kestrel-mfa-totp | a second sign-in factor: `mfa.check` after `authn.login` in `login` (a time-based code from an authenticator app, or a recovery code, in the login body's `code`), `setupSecondFactor` (`POST /login/second-factor`, rate-limited like the login unless `unlimitedLogin: true`), `secondFactorUsers` (`GET /users/second-factor`, `users.manage`), `secondFactorStates` (`GET /users/second-factor/states`, `users.manage`; the state of each account's factor, `confirmed`, `pending` after a set-up or reset that is not confirmed yet, or none), `resetSecondFactor` (`DELETE /users/:id/second-factor`, `users.manage` and a recent password check; ends the account's sessions, emits `user.secondFactorReset` and answers a new enrollment code, also for an account that has no factor set up, whose earlier code it replaces) and `forgetSecondFactor` (on `user.deleted`). Needs `KESTREL_MFA_KEY` in production (§3, option `mfa`); every account sets up its factor at its next sign-in unless `enforce` says otherwise |
| `insights` | kestrel-insights (optional peer) | `insightsManifest`, `insightsStats`, `insightsLoad` (`GET /admin/insights/manifest`, `GET /admin/insights/stats`, `GET /admin/insights/load`, `insights.read`); the `/admin/insights` page |
| `eventsQueue` | kestrel-events-queue (instead of kestrel-events-direct) | Adds `eventsQueueStatus`, `eventsDead`, `eventsRetryDead`, `eventsRetryOne`, `eventsRunning`, `eventsAbandon` (`/admin/events/*`, `system.manage`), and `purgeEvents` (cron) — see the note below the table |
| `workflow` | kestrel-workflow-default | State changes of a document as transitions with their own permissions, optional comment, schedule and history — see the section below the table |
| `revisions` | kestrel-revisions-default | Per-collection revision pipelines, routes and the history dialog in the record editor — see the list below the table |
| `trash` | — (`content-default` with `trashRetentionDays`, which `presetModuleConfig()` writes) | A trash for the documents of every `multi` collection — see the list below the table |
| `presence` | kestrel-presence-memory | `touch<Name>Presence` and `leave<Name>Presence` (`POST`/`DELETE /<c>/:id/presence` for a multi collection, `/<c>/presence` for a single one, `<c>.write`) for every collection with an editor, `presence.leaveAll` before `authn.logout` in `logout`; the notice in every editor that names the other people editing the record; with `presence.inLists` also `peek<Name>Presence` (`GET /admin/<c>/presence`, `<c>.write`) — see "Who else is editing (`presence`)" |
| `inbox` | kestrel-inbox-default | The bell in the admin bar: `inboxMessages`, `inboxUnread`, `markInboxRead`, `removeInboxMessages` (`GET /admin/inbox`, `GET /admin/inbox/unread`, `POST /admin/inbox/read`, `POST /admin/inbox/remove`; any signed-in account with a role, only its own messages), `removeUserInbox` (on `user.deleted`), `pruneInbox` (cron) and one event pipeline per message type — see "Messages to the user (`inbox`)" |
| `transfer` | kestrel-transfer-default | Import and export of a whole site as zip files under `/admin/transfer/*`, `advanceTransfers` and `sweepTransfers` (cron), plus an import, a check and an export pipeline per collection, media and users, derived at boot. Needs `eventsQueue` — see the note below the table |
| `bulk` | kestrel-bulk-default | One action on many entries as a job the server runs: a start route per action of every `multi` collection (`POST /admin/<c>/bulk/<action>`, the permission of the action), `listBulkJobs`, `readBulkJob`, `cancelBulkJob`, `retryBulkJob`, `removeBulkJob` under `/admin/bulk-jobs` (any signed-in account with a role, only its own jobs), `advanceBulkJobs` (cron), `removeUserBulkJobs` (on `user.deleted`), and a pipeline per action that runs one entry, derived at boot — see "Actions on many entries (`bulk`)" |

**`sanitizeSvg` with `delivery`:** `delivery` publishes every uploaded file under `/media/` on the site
origin, so `presetModuleConfig()` refuses a configuration in which `media-default` has `publicCopy` (which
`delivery` sets) and accepts `image/svg+xml` while `sanitizeSvg` is off. It reads the configuration after
`overrides` are applied and matches `allowedTypes` and `deniedTypes` the way `media-default` does
(`mediaTypeAllowed` from `@michaelthielemann/kestrel-contracts/helpers/mediaType`): case and parameters are
ignored, `*` and `*/*` match every type, `image/*` every image type, and a malformed pattern matches
nothing. Turn `sanitizeSvg` on, or add `image/svg+xml` to `media.deniedTypes`. `create-kestrel` adds
`sanitizeSvg` whenever `delivery` is chosen.

**`transfer`:** the routes are `createTransferUpload` (`POST /admin/transfer/uploads`), `uploadTransferPart`,
`stageTransfer`, `readTransferJob`, `checkTransferJob`, `confirmTransferJob` (also a recent password check),
`cancelTransferJob`, `retryTransferJob` and `readTransferReport` under `/admin/transfer/jobs/:id` for an import
(`transfer.import`), and `startTransferExport` (`POST /admin/transfer/exports`), `readTransferExport`,
`downloadTransferExport` (`GET /admin/transfer/exports/:id/parts?part=n`), `cancelTransferExport` and
`readTransferExportReport` (`GET /admin/transfer/exports/:id/report`), which names the entries a failed export was
refused for, for an export (`transfer.export`). `readRunningTransferJobs` (`GET /admin/transfer/jobs/running`) and `readRunningTransferExports`
(`GET /admin/transfer/exports/running`) list the imports or exports that have not ended yet, with their phase, their start and whether the caller started
them (`mine`), to every account with the right; both run after `authn.requireUser`, since the step reads the caller.
The admin shows that an import or export runs or waits and its phase. The roles the
bootstrap user gets are given both permissions. `createTransferUpload` answers with the open upload of the account when it has one of the same size and SHA-256, so a
client sends the next part with the number `parts` of the answer, from byte `received`; `cancelTransferJob` also
discards an upload that is not staged yet. The body of `startTransferExport`
and of `checkTransferJob` takes `omitHiddenBlocks`, which needs the collection's block fields in the export route's
`blockFields`. `describeTransferExport` (`POST /admin/transfer/exports/describe`, `transfer.export`) takes the body of
`startTransferExport` without starting anything and answers `omittableBlockFields`, the block fields `omitHiddenBlocks`
applies to for that choice; an empty object means the export would refuse it. An import job carries the same
`omittableBlockFields` once it is staged. `presetModuleConfig()` names an import route per save pipeline (`importCreate<Name>`,
`importUpdate<Name>`, `importSet<Name>`, `importMedia`, `importMediaDetails`, `importMediaFraming` with `images`,
`importUser`, `importUpdateUser`, `importActivateUser`, `importDeactivateUser`) and an export route per admin read
(`export<Name>`, `exportMediaItems`, `exportUsers`); `presetTransferConfig()` returns the same lists for a
hand-written entry. These names leave out the underscores of a collection's name (`importCreateCaseStudies` for `case_studies`), so
the preset refuses two collections whose names then are the same, such as `top_10` and `top10` (`preset/derived-name-taken`), also
for `bulk`. The server derives each import, check and export pipeline from the save or read pipeline it
boots, so a pipeline of your own that replaces one in `pipelines/index.ts` is carried into the import; a derived
route whose pipeline you excluded is left out. Every derived pipeline runs in the queue's `transfer` lane, and the
queue makes at least one attempt more than the module: `presetModuleConfig()` raises the queue's `maxAttempts` when
`eventsQueue` or an override of the module's `maxAttempts` asks for less (`transferQueueConfig()` returns both for a
hand-written queue entry); `checkPreset()` refuses a queue that misses either, and a save or read pipeline with a
step that reads the request (the session token, the headers or the client address), which an import or export run
does not have. An export reads what the editor loads: `listAll<Name>`, and `getAny<Name>` of a single collection and of the
settings, so an override that narrows only `getSettings` or `get<Name>` leaves the export and the editor as they are, which
`definePreset()` says with `preset/editor-read-not-overridden`. `createTransferUpload` and
`startTransferExport` emit `transfer.started` (an upload that goes on emits it again, with the id it already has), `confirmTransferJob` emits `transfer.confirmed`, and the two cancel
routes emit `transfer.cancelled`; with `audit` the pipeline `auditTransfers` records them, and
`auditFinishedTransfers` records `transfer.finished` with the user who started the job, and `transfer.failed` too once `definePreset({ audit: { recordTransferFailures: true } })` is set (default off, like `recordChanges`; the inbox message about a failure does not depend on it). With `references` the preset
turns on `richtextLinks`, so an import finds links inside rich text. An export or an import check with
`omitHiddenBlocks` strips the block fields `hiddenBlockFields()` names for the declared collections, or those
`transfer: { blockFields }` sets instead; for a collection without block fields `omitHiddenBlocks` is refused.

Each job route reads only jobs of its own kind: `readTransferJob`, `readRunningTransferJobs`, `cancelTransferJob` and
`readTransferReport` run `transfer.readJob:import`, `transfer.readRunning:import`, `transfer.cancelJob:import` and
`transfer.readReport:import`, and `readTransferExport`, `readRunningTransferExports`, `cancelTransferExport` and
`readTransferExportReport` run `transfer.readJob:export`, `transfer.readRunning:export`, `transfer.cancelJob:export` and
`transfer.readReport:export`. An export id on an import route
answers 404, and so does an import id on an export route. An override of one of these pipelines keeps the scoped
step; `checkPreset()` refuses one that runs the unscoped step with `preset/transfer-unscoped-step`.

Turning `transfer` on also turns on `richtextLinks` in the references module, so the first start after that rebuilds
the reference index; on a large site that start takes longer. The module's limits keep their defaults unless an
`overrides["@michaelthielemann/kestrel-transfer-default"]` entry sets them: a file of at most 1 GiB (`maxArchiveBytes`)
and 4 GiB unpacked, 100,000 entries, 8 MiB per entry (`maxEntryBytes`; keep it at or below the server's JSON body
limit, or a document imported above it can no longer be saved), two open uploads per user, uploads and finished exports
kept for a day and jobs for 30 days. The admin sends a file in parts of at most 4 MiB, or of the media upload limit
when that is smaller. An import never deletes anything: what the file does not contain stays as it is.

The admin's System area shows an **Import/Export** tab to an account with `transfer.import` or `transfer.export`.
An import first checks the file and writes nothing; before an import that replaces stored entries it names each of
them and asks the editor to confirm. Which import this admin follows is kept per browser, so the notice on every
admin page that an import still runs appears in the browser that started it.

**Event delivery status (every instance):** `GET /admin/events/delivery` (`system.manage`) answers
`{ dead, scope, since, lastDeadAt }`, the deliveries the active delivery module gave up on — `scope:
"store"` with `eventsQueue` (a count across every process), `scope: "process"` with the default inline
delivery (this process only, since it started). It needs neither module's feature flag, so the dashboard
link and the System → Events tab work the same whichever module is configured; with `eventsQueue`, Events
also keeps the dead-letter list and its retry actions.
With `eventsQueue`, the System link in the admin rail also carries a badge with that count, so a failed background
job shows without opening System → Events; retrying the events lowers it at once. The badge shows only for
`scope: "store"`: without `eventsQueue` the count covers this process alone and a retry cannot lower it, so the rail
stays plain, and an editor without access to the status route never triggers a request.
With `eventsQueue` and `runTimeoutSeconds`, System → Events also names a run of this process that has gone on past
that limit (`blocked` of `worker` for the main loop, of a `lanes` entry for a lane) in a warning below the queue
counters, with its event, pipeline and start time, until the run ends.
An account whose schema carries `eventsAbandon` (`system.manage`) also gets "Give up run" on each of those runs. The
button opens a confirmation that names the event and the pipeline and says the event moves to the failed deliveries,
where it can be retried only after the run has ended (earlier, it is delivered twice), and that the run itself keeps going and holds up its queue until it ends. A confirmed run is
sent to `eventsAbandon`, resolved through the capability and never a fixed path; the list reloads and the button
gives way to a note that the event is listed under the failed deliveries, which takes the focus. A run that has
finished or been given up meanwhile (404) shows as the warning alone in the dialog, without the question, which then offers only to close; any other
refusal shows as a warning and a server failure as an error with its error id, and the dialog stays open for another
try. An account without the capability sees the blocked runs without the button.

**`images` details:** routes `listImageSizes`, `syncImages`, `pruneImages`, `retryFailedImages`,
`imagesStatus`; boot step `registerImageSizesBoot` (no trigger — the Nitro plugin runs it at boot to
register the sizes declared by blocks and layers); pipeline `registerImageSizes` (`PUT
/admin/images/sizes`); cron `resumeImages`; route `serveImageVariant` at `/media/:id/variants/:file`,
served directly on Node next to `/api`; and attach/remove/removeMany/export steps in `getMedia`,
`listMedia`, `deleteMedia`, `deleteMediaFolder`, `exportMedia`; with the media trash, `images.hideMany` in
`trashMedia` and `trashMediaFolder`, `images.showMany` in `restoreMedia` and `images.removeMany` in its
three purge pipelines.
Placing an image's variant paths and rendering them are two separate pipelines: without `eventsQueue`,
`generateImageVariants` (on `media.uploaded`) does both inline, as before. With `eventsQueue`,
`planImageVariants` (on `media.uploaded`, the main lane) decides every size's path and writes its
placeholder, which is what makes the item `available`; `generateImageVariants` (on the `images.planned`
event it raises) then renders each size in the queue's `variants` lane, so a batch of uploads becomes
usable file by file without waiting for the renders behind it. Every media module always answers its
public URL directly: base pipeline `serveMediaFile` (`/media/:id/:name`) alongside `serveImageVariant`.
`setMediaFraming` (`PUT /media/:id/framing`, `media.write`) stores an image's focus and its manual crops
(`images.setFraming`), renders the `cover` variants whose cut changed within the request
(`images.generate`) and answers the item like `getMedia`, cut to the caller's field grant by the same
`authz.fields:media?shape=item`, with or without `eventsQueue`. It raises no
`images.planned`, which `planImageVariants` alone emits; an override must keep `images.generate` after
`images.setFraming`, or the re-cut variants wait for the `resumeImages` cron. `images.expectFraming` runs before
`images.setFraming`: the request carries `?expectedUpdatedAt=`, the `framing.updatedAt` of the item as read and `0`
where nothing is stored (`null`), is refused with `400 VALIDATION` without it and with `409 CONFLICT` (`reason:
"stale"`, `updatedAt`) where the framing changed meanwhile. Only a signed-in reader receives `framing.updatedAt`.

**`delivery` details:** the three delivery steps are not steps of a page write pipeline any more.
`createPage`, `updatePage`, `deletePage`, `deletePageTranslation` and `restorePageRevision` only emit
the event; the `delivery` feature's own event pipelines pick it up and publish or unpublish the page.
Every preset pipeline that ends in an `events.emit:` step — a write pipeline as much as `login` or
`uploadMedia` — additionally runs `events.relay` right after it, not necessarily as the pipeline's very
last step (`restorePageRevision` still ends `…, revisions.reportRestore` after the relay). The relay
delivers this request's events before the response and adds `_events: { status, pipelines[] }` to the
result: `status` is `"done"`, `"error"` or
`"pending"` (with `eventsQueue`, a pipeline left out of `relayPipelines` reports `"queued"` instead, see
below), and each entry names the event, the pipeline, its attempts, whether it is dead-lettered and
its error. A delivery failure therefore never fails the write request — the response is still 200, and
`_events.status` says so. `GET /admin/publish-status/pages/:id` remains the authoritative per-locale
publish status; the write response's `_events` is about the delivery *run*, not the page's live state.
`delivery` also gains `repairPublicMedia` (`POST /admin/media/repair-public`, `media.manage`, exposed in the
admin as "Repair public media copies") and the nightly cron `syncPublicMedia` (`45 4 * * *`), both
`media.syncPublic` and, with `images`, `images.syncPublic` as well: both reconcile the static export's media
copies with the stored items — writing what is missing, removing what no longer exists — and are the backstop
for §6's media URLs, not something a normal deployment needs to run by hand.

**`delivery` and the pages that show a change:** every published page is rendered again when content it
shows changes, without the page itself being saved (§8, "Pages that show other content"). The preset wires
it like this:

- `setSettings` and every single collection's `set<Name>` write inside an atomic group and emit
  `settings.updated` / `<name>.updated`, with or without `delivery`. An override of either must keep the
  group, like the write pipelines above. With `delivery`, an override of any pipeline must also keep every
  `events.emit:` step a dependents pipeline listens to; `definePreset()` refuses one that drops it, naming
  the pipeline and the event (`preset/override-drops-watched-emit`), since the pages a change by it concerns would
  never be re-rendered. With `redirects` too, the events `requeueRedirectCoverage` listens to are held the same way:
  `redirects.updated` in `setRedirects`, `redirects.autoRecorded` in `refreshRedirects` and `redirects.autoRemoved`
  in `removeAutoRedirect`. In `refreshRedirects` the event stands before `redirects.export`: a run that ends between
  the two raises it again, while after the export the next run would find the file up to date.
- One dependents pipeline per collection, `delivery.markDependents:<name>` (`pageDependents` for `pages`,
  `<name>Dependents` otherwise), runs on the collection's `created`, `updated`, `deleted`, `restored` and
  `translationRemoved` events; a single collection's on `<name>.updated`. `settingsDependents`
  (`delivery.markDependents:settings`, `delivery.requestIndexes`) runs on `settings.updated`, and
  `mediaDependents` (`delivery.markDependents:media`) on `media.updated`, `media.deleted`,
  `images.variantsChanged`, `media.trashed` and `media.restored`. A dependents trigger is composed only for an event that a composed pipeline
  emits or a configured module raises, after `exclude` and `overrides` are applied: excluding
  `updateMedia` drops the `media.updated` trigger.
- The same rule holds for the `<event>.restored` trigger of `publishPage` and of each mounted collection's
  `publish<Name>`: only `restore<Singular>Revision` of the `revisions` feature emits it, so without
  `revisions`, or with `restorePageRevision` excluded, `page.restored → publishPage` is not composed. If a
  pipeline of your own emits `page.restored`, declare `{ event: "page.restored", pipeline: "publishPage" }` in
  your triggers yourself. The `created`, `updated`, `deleted` and `translationRemoved` triggers of the publish
  pipelines are always composed.
- Marking only records which pages need a render. With `eventsQueue`, every marked page and language becomes
  one `delivery.outputStale` job, rendered by `republishOutput` in the queue's `pages` lane; at most one
  job per page and language waits at a time. Without it, `delivery-static` renders them in a background
  loop of the process that marked them. Neither runs inside the save request.
- Every pipeline that changes what the index files list asks for an export with `delivery.requestIndexes`
  instead of writing them in the request: `publishPage`, `unpublishPage`, the publish and unpublish
  pipelines of every mounted collection, `settingsDependents`, `publishAllPages` and each
  `publishAll<Name>`, `retryStalePages`, `rerenderPage` and each `rerender<Name>`, `deliveryBuildCheck` and, with `migrations`,
  `rebuildPathsAfterMigrations`. With `eventsQueue`, `refreshIndexes` (`delivery.exportIndexes` on
  `delivery.indexesStale`) writes `sitemap.xml`, `robots.txt` and `llms.txt` in the `indexes` lane, and
  `refreshLlms` (`delivery.exportLlmsFull` on `delivery.llmsStale`) writes `llms-full.txt` in the `pages`
  lane, after the renders queued before it. Without it, delivery-static's background loop writes them.
  §8, "Index files", has the timings. Neither a save response nor the settings response carries `_llms`.
- **Publish all** (`publishAllPages`: `authn.requireUser`, `authz.require:pages.manage`,
  `delivery.markAll:pages`, `delivery.requestIndexes`, plus `delivery.deliveredPaths` and `redirects.export` with
  `redirects`) marks every page and answers at once
  with `{ marked }`; the pages render in the background. It no longer repairs media copies; that is
  `repairPublicMedia` and the nightly `syncPublicMedia`.
- `resumeStalePages` (`delivery.resumeStale`, cron `*/5 * * * *`) is a recovery net: it releases claims a
  stopped process left, removes old unpublish records, starts renders a lost job left marked, asks for an
  index export every run (written only when its content changed) and asks for `llms-full.txt` again while
  its last export failed. It also finishes removals the render path could not: when a page goes back to a
  draft, moves to another path or stops being written in a format, the status row records the files still to be
  removed, and when the blobstore refuses to delete them the pass tries again until it succeeds, so a withdrawn
  page does not stay reachable under its old URL. A path that another output has taken over by then is left alone.
  `pagesStaleStatus` (`GET /admin/publish-status/pages`) answers `{ stale, failed,
  rendering, unknown, oldestStaleAt, abandoned, exports, undelivered, orphans, withheld, failures, removals }`,
  `exports` holding the outcome of the last index export and the last `llms-full.txt` export
  (`{ at, entries, error, skipped }` or `null`), which System → Delivery shows. `llmsFull` also has `withoutText`, how many
  pages the file lists without their text, while there is one; `pageTypeStatus` names them, and System → Delivery shows them with a link to
  the entry, the cause and the fix. `undelivered` is `{ at, outputs }`,
  the outputs taken offline because their type or locale is no longer delivered (`outputs` lists
  `{ type, locale, count }`), or `null` when the last change took none offline, which System → Delivery names by
  time, type and language; `orphans` is `{ at, count }` of the last scan for page files no status row owns, or `null`
  before the first scan, which the admin shows while `count` is above 0. `withheld` and `failures` are counts over
  every type and name no entry. The entries come from `<type>TypeStatus` (`GET /admin/delivery-status/<type>`,
  `delivery.readTypeStatus:<type>`, `pageTypeStatus` for `pages`), one per content type and only for who manages it:
  System → Delivery asks for the types the account manages, lists the failed pages by cause and says how many more
  there are. `retryStalePages` (`POST /admin/publish-stale/pages/retry`)
  gives the pages whose re-render failed every attempt new attempts. The first two need `pages.manage`.
- `rerenderPage` (`POST /admin/rerender/pages/:id`) renders one stored page again within the request, in every delivered
  language, and answers the publish status of each language, never the stored page; `404` for a page that does not
  exist. It needs `pages.write`, as saving does, and `pages.manage`, as reading the status does. A mounted collection has
  the same as `rerender<Name>` at `POST /admin/rerender/<name>/:id`, with `<name>.write` and `<name>.manage`. The editor uses it for its button **Render page again**.
- `deliveryBuildCheck` (`delivery.checkBuild`, `delivery.requestIndexes`) has no trigger: the layer runs it
  once after start in a production server, with the running build's id and the pages' site URL
  (`NUXT_PUBLIC_SITE_URL`, normalised) as `<buildId>|<siteUrl>`. A new build or a changed site URL marks every page, so each deploy re-renders the
  site in the background with the code that is now running, and every start exports the index files once.
  When `replication` (or else a `backup-blobstore` entry) restores persistence-sqlite's database file, its
  `checkRestored` step runs directly before `delivery.checkBuild`, so a start on a restored database
  re-renders every page even with an unchanged build. A start whose check handles a restore it had not handled
  before then runs `syncPublicMedia` once (`media.syncPublic`, with `images` also `images.syncPublic`) before
  `/api/ready` answers 200; a later start whose check succeeds does not. When the check fails at
  `delivery.checkBuild` or before it, the next start handles the same restore. When it fails at a later step,
  such as `delivery.requestIndexes`, the sync runs at once, whether a restore was reported or not, so it runs
  again at every start whose check fails that way. A failed sync is logged and does not stop the start.

`presetModuleConfig()` sets `delivery-static`'s `dependencies` to `{ render: "events",
rendererReadsDocument: true, maxAgeSeconds: 86400, maxAttempts, backoffSeconds }` with `eventsQueue` (the
queue's own attempts and backoff, so a failed render is retried on the same schedule it reports), and to
`{ render: "background", rendererReadsDocument: true, maxAgeSeconds: 86400, indexesDelayMs: 1000 }` without
it. `maxAgeSeconds: 86400` is a safety net: the five-minute recovery job re-renders every live page that was
last published a day ago or longer, in the background or as queue jobs, so a page that shows something the
dependency tracking missed (§8, "The rule for your own code") is at most a day out of date. An `overrides`
entry for `dependencies` replaces the whole object, so a project that turns the net off or changes it writes
all of it, for example `dependencies: { render: "background", rendererReadsDocument: true, maxAgeSeconds:
null, indexesDelayMs: 1000 }`; with `eventsQueue`, `{ render: "events", rendererReadsDocument: true,
maxAgeSeconds: null, maxAttempts, backoffSeconds }`, because `definePreset()` refuses `render: "background"`
there (`preset/render-mode-needs-queue`) and a missing `rendererReadsDocument` or `render` falls back to the
module's own defaults. A project whose own `dependencies` object leaves out `maxAgeSeconds` keeps the safety
net off; the upgrade tool reports it. With `eventsQueue` it also
gives the queue `delayMs: delaysFor(features)`, `{ refreshIndexes: 1000, refreshLlms: 3000 }`, with `search` also `refreshSearch: 3000`
and with `data` also `refreshData: 1000` (`delaysFor(features, { search: true, data: true })`); the `redirects` feature
adds `refreshRedirects: 1000`, unless the model has no `pages` (`delaysFor(features, { pages: false })`). Neither
delay is an option of `presetModuleConfig()`, and `definePreset()` refuses a `delayMs` that leaves out or
changes the delay of a pipeline it composes, or a background `indexesDelayMs` other than 1000, whether
`overrides` or a hand-written entry sets it (`preset/index-export-delays`). An override replaces the whole
`delayMs`, so a site that holds back pipelines of its own spreads the preset's delays into it:
`delayMs: { ...delaysFor(features), digest: 60000 }`. `definePreset()` refuses `render: "events"`
without the `eventsQueue` feature and anything else with it.

**`eventsQueue` requirement:** delivery is at-least-once, so your event listeners must be idempotent, and
no ordering is guaranteed between the pipelines subscribed to one event. Every event a pipeline receives
carries `eventId` — use it as the dedup key. Events stored while switching to `eventsQueue` (or stored by
a previous major before the per-pipeline dead-letter list) are delivered to every currently subscribed
pipeline at the worker's first tick after start; drain the queue first (`events.readQueueStatus` at
`pending: 0, running: 0`) if you run several worker processes and don't want each of them to fan out on
its own next tick, or if you'd rather not redeliver stored events at all. A dead-letter row from before
that change names no pipeline: `events.listDead` reports `pipeline: ""` for it and the admin's
System → Events tab shows an empty Pipeline cell (and, for a row from before this section's change, an
empty Run cell too).

**`eventsQueue` and the relay:** `events.relay`, appended to every pipeline that ends in an emit, delivers
that request's rows itself instead of waiting for the worker — a page publish happens before the response
goes out, not on the worker's next tick. It has `relayMs` (default 5000) to do so, configured on the
`eventsQueue` module: `presetModuleConfig({ eventsQueue: { relayMs: 8000 } })`. Whatever the relay does not
reach within that budget stays `pending` and is picked up by the worker, exactly like today's deferred
delivery. Setting `relayMs: 0` disables the relay entirely — every subscriber the preset relays runs on
the worker instead, useful when an instance's own relayed subscribers are too slow to run inline. The
relay only ever claims the rows named in `relayPipelines` (below); it is not every subscriber of the
emitting run.

**`eventsQueue` and relay selection:** the preset narrows the relay to `publishPage` and `unpublishPage`
— the pipelines behind `delivery` — whenever that feature is on, and to nothing otherwise;
`presetModuleConfig()` derives this with the exported `relayPipelinesFor(features)` and passes it as the
`eventsQueue` module's `relayPipelines`. `relayPipelinesFor` picks from the exported
`RELAY_CANDIDATE_PIPELINES` (`#kestrel/pipelines`), today just `publishPage`/`unpublishPage`. Every other
event-triggered pipeline (`planImageVariants`, `auditAuth`, `reassignRevisionAuthor`, …) is left to the
worker: its row is due immediately, and `_events` reports it as `"queued"`, not `"pending"`. A page publish
or unpublish therefore still completes before the write's response, while heavier or slower subscribers
never share the request's time budget. Page re-renders and image renders run in lanes of their own, set
on the `eventsQueue` module's `lanes` by the exported `lanesFor(features)`: `republishOutput` and
`refreshLlms` in `pages` and `refreshIndexes` in `indexes` (with `delivery`; with `search` also `refreshSearch` in
`pages` and with `data` `refreshData` in a lane `data`, `lanesFor(features, { search: true, data: true })`), `generateImageVariants` in
`variants` (with `images`). Each lane
has its own worker loop that runs one job at a time, so a site-wide re-render never delays an upload's
placeholders, a relayed publish, the login audit or an image render, and the relay never claims a lane row
regardless of `relayPipelines`. `definePreset()` refuses a lanes config that names a preset pipeline it no
longer composes, or that does not keep `republishOutput` and `refreshLlms` together in a lane of their own
and `refreshIndexes` alone in another (with `delivery`), or `generateImageVariants` in a lane (with
`images`), and a `delayMs` that names a preset pipeline it does not compose; a queue entry without `lanes`
counts as `lanes: {}` and is refused the same way. `checkPreset()` reports each of these, and every other
preset problem, as a `{ code, pipeline?, message }` entry instead of throwing.

A hand-written module list that never calls `presetModuleConfig()` keeps the `eventsQueue` module's own
default, `relayPipelines: "all"` — every subscriber runs inline, bounded by `relayMs`. Call
`relayPipelinesFor(features)` yourself to get the same selection, or name an explicit list, and set
`lanes: lanesFor(features)` and `delayMs: delaysFor(features)`; without lanes, re-renders and image renders
share the main lane and delay every other queued job, and without `delayMs` every save exports the index
files at once. `overrides`
naming the events-queue module directly replaces whichever of the two produced it; `definePreset()` then
checks every name in that list against what it actually composed once `exclude` and `overrides` are
applied, and rejects a name that used to be one of its own pipelines but no longer is. A name it never
defines — your own pipeline appended after `definePreset()` returns — passes through unchecked here; the
`eventsQueue` module itself refuses an unknown pipeline name once every pipeline is resolved at boot.

**`revisions` details:** per `multi` collection `<c>`: `<c>Revisions`, `<c>Revision`,
`label<C>Revision`, `restore<C>Revision` (`/admin/<c>/:id/revisions…`, `<c>.manage` to read, `<c>.write`
to label and restore); plus `pruneRevisions` (cron), `reassignRevisionAuthor` (on `user.deleted`) and
`retryReassignRevisionAuthor` (`POST /admin/users/:id/revisions/reassign`, `users.manage`); record/remove
steps directly after `content.create`, `content.update`, `content.remove` and
`content.removeTranslation`. With the `migrations` feature, `restore<C>Revision` runs `migrations.upgrade:<c>`
directly after `revisions.restore:<c>`; `migrateOnRestore: false` leaves it out.

**`trash` details:** with the feature, `delete<Name>` keeps the document with every language, and
`delete<Name>Translation` the removed language, in the trash before the removal, in the same atomic group; the
version history stays until the entry is gone, so `revisions.remove` is not composed. Per `multi` collection
`<c>`: `list<Names>Trash` (`GET /admin/<c>/trash`, `<c>.write`), `restore<Name>FromTrash`
(`POST /admin/<c>/trash/:entry/restore`, `<c>.write`), `restore<Name>TranslationFromTrash` for a translatable
collection (`POST /admin/<c>/trash/:entry/restore-translation`, `<c>.write`; the `content.update` of it requires
`?expectedUpdatedAt` like every other write), `purge<Names>Trash` (`POST /admin/<c>/trash/purge` with `{ ids }`) and
`empty<Names>Trash` (`POST /admin/<c>/trash/empty`), both `<c>.delete`; plus `purgeExpiredTrash` (cron
`55 4 * * *`, rescheduled through `schedules`) for every collection. Deleting needs `<c>.delete` whether a trash
catches it or not. A restore writes the document back under its old id through `content.createWithId` and the
checks an import runs (`content.planImport`, `site.planImport` for a routed collection, `references.check`);
a path, a unique value or a missing reference that conflicts answers `409` and keeps the entry. The checks of the schemas
pass a value outside a bound, such as `maxLength`, `max` of a list or a bound in the schema of a field type of your own,
and one that breaks a rule of `x-kestrel-rules` in such a schema (`noEmptyContent`, `email`, `url`, a pattern rule):
they run as `validate.check:<c>.<field>?origin=trash`, also when a job restores a selection or undoes a bulk delete.
A value a choice no longer offers passes too, in a collection field, a block or a row, and the answer names each such value
in `_unoffered`, from which the admin names the fields. In a schema of your own, `x-kestrel-choice: true` beside an `enum` says
the same (see [field types](field-types.md#the-choice-field)). Structure, every other `enum`, the address of a link,
references and accepted file types are judged as in a save. The HTML is sanitized by `validate.sanitize` and
`validate.sanitizeHtml` with `?origin=trash`, which leaves the addresses of its links as they were stored; an override of a
restore pipeline needs the argument too. The restores take the
checks the preset composes into `create<Name>` and `update<Name>`; a check you add to these with `patches` or `overrides`
does not run in a restore. Where an entry has to pass it to come back, patch `restore<Name>FromTrash` and
`restore<Name>TranslationFromTrash` too; a step you add there runs exactly as you write it. The restored
document keeps its stored status, so a document that was published is published again straight after the
restore: the server refuses it without `?confirmed=true` (`409`, `details.reason` `confirm`; the step is
`content.requireRestorable:<c>?liveField=<field>&live=<value>` from the collection's workflow, or `?always=true` for a
served collection without one, whose stored documents are all live). A translation that returns onto a live document
asks as well. A published entry that would stand live with an empty required field comes back as a draft, and the
question and the answer (`_incomplete`) name the places. For `pages` and a mounted collection the places its public
address needs count too (`&address=slug` on this step and on `content.complete`): where the languages share the slug and
the status, a page cannot be live before its translations are back, so it comes back as a draft; restore the
translations, then publish it. The exception is a route with `requireTranslatedFields: false` in the config of
`site-default` (default `true`): an empty field keeps none of its languages offline, so the preset leaves `address` out
and the page comes back live. `definePreset()` reads the option from the `modules` you pass it. The admin sends the
restore unconfirmed, lists the entries the server named in a confirmation, each with whether it comes back live or as a
draft and why, and sends those again with `?confirmed=true`. The restore raises
`<event>.restoredFromTrash`, its own event, which republishes a published page and marks the pages that show it;
`<event>.restored` stays with restoring a revision. A refused path names the entry that holds it in
`details.holderId`. The trash shows the stored status with the badge of the page list.

Parts of an entry may not be able to come back: the value of a field whose column is gone, a value its field no longer
takes, a unique value of a removed field that another entry has by now, or a text in HTML over the limits. The step
`validate.findUnrestorable:<c>` in front of the question finds all of them, so the server refuses once (`409`) with every
part in `details.omit`, each with `field`, `reason` and, for a part of a field, `path`. Nothing is lost without a consent:
only a request that names exactly these parts in `?omitFields=` brings the entry back without them, and `?confirmed=true`
stays a consent of its own. The admin asks with the names of the fields and blocks, then sends the restore again. A bulk
restore cannot agree; it lists such an entry as failed, to restore on its own. A choice the site no longer has where the
field must have one, such as a state its workflow no longer has, comes back as the default; the answer names it in
`_replaced`, and the admin says what it was and what it is now. An override of a restore pipeline without
`validate.findUnrestorable` still asks about a value without a field and a unique value that is taken, but refuses a value
its field no longer takes and a text over the limits at the check behind the question, with no way to agree.

Who deleted an entry is recorded only with `trash: { recordActor: true }`, default `false`: the trash otherwise
keeps no name beside the entry, and the table shows no deleter. Turn it on after the staff's representatives have
agreed to the trash naming the person who deleted a page, and list it among the other records of who did what
(audit log, revision authors). Deleting a user runs `anonymizeTrashActor` (on `user.deleted`), which clears the
recorded deleter of every entry that names them. The
`content-default` option `trashRetentionDays` has no default: without it the `trash` feature is refused.

#### Version history (`revisions`)
Turn it on by adding `"revisions"` to `features` and
`@michaelthielemann/kestrel-revisions-default` to your dependencies; `presetModuleConfig()` adds the
module and its config for you. Every save of every `multi` collection then records a full snapshot
with author, locale and status, and the record editor grows a history button left of Undo.

```ts
const modules = presetModuleConfig({
  // …
  features,
  collectionsUi,                 // pass it so retention can read your workflow
  revisions: { keep: 50, maxSnapshotBytes: 1048576 },
})
```

`keep` (default 50) is how many newest revisions survive a prune per document and locale;
`maxSnapshotBytes` (default 1 MiB) caps one snapshot — a bigger one is recorded as `skipped` and
cannot be restored. Beyond `keep`, retention always keeps every revision that was ever live, every
named one, the head, every branch tip and every branch point, and re-parents the survivors so the
tree keeps its shape. `pruneOnWrite` (default true) prunes the document's own group on every save;
`pruneRevisions` (cron `15 4 * * *`, rescheduled through `schedules`) prunes the whole store.

"Was live" is read from the collection's workflow (§3.5): `presetModuleConfig` derives the module's
`statusField` and `liveStatuses` from it, so a custom workflow such as
`{ field: "state", live: "listed", draft: "hidden" }` is followed without extra config. Collections
that declare different status *fields* are refused with an error — give the module explicit values
through `overrides["@michaelthielemann/kestrel-revisions-default"]` in that case.

Reading the history needs `<collection>.manage`, restoring and naming a version `<collection>.write`.
A restore is an ordinary save: it runs the same validation, reference check, indexing and publishing
as `PATCH /<collection>/:id`, so restoring a published state republishes it, and restoring a draft over a
published language takes that language offline and removes its delivered files; over a draft nothing is
published. The confirmation in the history dialog says which of these applies, together with a changed
address, a moved parent and the fields that apply to every language. The next save after a restore branches
the history there; the versions that were newer stay and can be restored again, which is how you switch back to the other branch. There are no merges.

A snapshot older than a model change still restores: fields your model no longer has are left out,
fields it gained keep their current value, and both lists are named in the history — as a warning
before the restore, in the confirmation, and in the toast afterwards.

#### Working copies for live pages (`revisions: { workingCopy }`)
Off by default. With `revisions: { workingCopy: true }` (every `multi` collection that has a status workflow) or
`workingCopy: ["pages"]` (only the named ones), saving a live entry in the editor stores a working copy beside it
instead of changing the published page; the delivered page stays as it was. The collections must be listed in the
`revisions` feature and carry a status field; `definePreset()` refuses the others with
`preset/working-copy-without-revisions`, `preset/working-copy-unknown-collection` and `preset/working-copy-without-status`.
Without the option nothing changes: no table, no pipeline, no route. `presetModuleConfig()` writes the names into the
module's `workingCopies`.

The revisions module has one `statusField` and one `liveStatuses` list for all collections. Each collection with working
copies must keep its state in that field and have its live state in that list, and the list must hold no other state of
that collection. `definePreset()` refuses the rest with `preset/working-copy-status-field` and
`preset/working-copy-live-status`. `presetModuleConfig()` derives both settings from all `multi` collections with a
workflow. When their fields differ it throws, unless `overrides["@michaelthielemann/kestrel-revisions-default"]` sets
both `statusField` and `liveStatuses`; a collection with working copies on another field is still refused by
`definePreset()`. A collection on another field has no revision marked live, so pruning does not spare its live
versions; that concerns its history, not its content. The derived list holds every live state, so a state that is live
in one collection must not be a non-live state of a collection with working copies.

Per collection `<c>` the feature composes `<c>WorkingCopy` (`GET /admin/<c>/:id/working-copy`), `save<C>WorkingCopy`
(`PUT`), `discard<C>WorkingCopy` (`DELETE`), `apply<C>WorkingCopy` (`POST /admin/<c>/:id/working-copy/apply`) and
`list<Plural>WorkingCopies` (`GET /admin/<c>/working-copies`); `list<Plural>` marks the rows that have a copy. Saving,
reading and discarding one need `<c>.write`, the list of all needs `<c>.manage`. Applying needs the permission the workflow demands for the transition into the
live state (`<c>.write` without a workflow); when several transitions lead there with different permissions the preset
reports `preset/working-copy-live-permission`. The apply right also shows the working copy and the state it started from, as `base` in the page-changed refusal. When every such transition carries a `notBy` condition (four eyes), the
person who saved the copy cannot apply it. Applying sets the live entry, records the revision under the person who
applies and drops the copy; if the copy was saved again since it was read, it answers 409 with the current copy.
If the page changed after the copy began (another language, an import), the apply answers 409 as well, and the editor
opens the conflict dialog with the page on one side and the copy on the other, using the version the copy began from as
the base. The refusal carries that version, so a person without the right to read revisions merges in three ways as well;
only when the revision was pruned meanwhile does the dialog offer just the two sides. If the entry went offline in the
meantime, the dialog says that the copy is saved as the ordinary version and not published. The resolved result is saved into the copy with `saveCopy?rebaseOnto=<updatedAt of the page>`, which moves the
base of the copy to that page state; the copy can then be applied. Where applying needs a second person, the editor
disables the apply button up front for the person who saved into the copy, and for a person without the right to
publish, with the reason beside it. A save that the backend refuses because the entry went live meanwhile puts what was
typed on top of the stored entry and switches the editor to saving into a copy; where both changed the same field or
content block, the conflict dialog asks first. The save button and the path of a save follow the entry's status without
a reload. While something waits to be redone, an entry published elsewhere is only announced, so that redo stays, and
the path changes with that refused save.

Taking an entry offline keeps its working copy. Unsaved input is saved into the copy first, then the status is written
alone; when that save is refused, the dialog names the reason and offers to take the entry offline without the input.
The editor then shows the stored draft, and offers whoever opens it to load the copy or to discard it. Loading merges
the copy with what the draft gained since the copy started, and asks where both changed a field. A save takes the copy
up only after it was loaded and not undone; any other save keeps it. Publishing again writes the status alone, so the
entry is live with its copy as before.

A live state declared `locked: true` together with working copies means that the live content changes only by applying
a copy: `presetModuleConfig()` takes the lock off the live state of every collection in `workingCopy`, and a hand-written
module list with such a lock is reported as `preset/working-copy-locked-live`. The workflow guard stays in the apply
pipeline.

The editor saves into the copy while the language is live, shows "Changes not live" in its header from the first input on and an apply button, explains the copy in the status details, offers
discarding behind a confirmation, loads a history version into the form instead of restoring it, and the list shows a
badge and a filter for entries with a copy. No editor names are stored or shown. The admin schema carries the verbs
`workingCopy`, `saveWorkingCopy`, `applyWorkingCopy`, `discardWorkingCopy` and `listWorkingCopies`.

Every other write that sets a listed collection's live content must say what it does to a copy. The preset adds
`revisions.keepLive` before the content update of the save pipelines and a copy-dropping step after it, and gives the
import pipelines of `transfer` `revisions.keepLive?origin=import`. Scheduled and manual transitions go through the
workflow module and restoring from the trash creates the entry anew; neither needs it. A pipeline of your own that
updates a listed collection without `keepLive` fails the start. The playground turns the feature on with
`KESTREL_PLAYGROUND_WORKING_COPY=1`.

#### Messages to the user (`inbox`)
Turn it on by adding `"inbox"` to `features` and `@michaelthielemann/kestrel-inbox-default` to your dependencies;
`presetModuleConfig()` adds the module and names the message types the composed pipelines deliver. The admin bar then
shows a bell with the number of unread messages, labelled "Benachrichtigungen" in German. Opening the list does not
mark anything as read; reading a message, or "Mark all as read", does, and a message can be removed one by one or all
at once. The count is read when the admin loads, when the window gains focus and every 60 seconds while the tab is
visible, as a background request that does not keep an idle session alive.

Only changes by other people produce messages: `account.passwordSet` (`user.passwordSet`), `account.updated`
(`user.updated`) and, with `mfa`, `account.secondFactorReset` (`user.secondFactorReset`) reach the account concerned,
never the person who made the change, and signing in or changing one's own password makes none. With `transfer`, the
person who started an import or an export gets `transfer.finished` (kind, job and the number of failed entries) and
`transfer.failed` (kind, job). With `bulk`, the person who started a job gets `bulk.finished` (action, collection, job,
state and the number of failed entries) when it ended with failed entries or was stopped, and nothing when every entry went
through. The message names the action, the collection, how many entries failed and whether a rest was not carried out, no other person
and no title, and opens the result of the job over the list it worked on. A message stores the type and a few parameters, never the wording; the admin words each
type in the language of the reader. Persistent system notices stay in the system page's insights; the bell holds only
what a person can dismiss.

With `workflow`, the person who planned a step gets one `workflow.missed` when the step was not run. After the account
was deleted with a successor, the successor gets it. An account that no longer holds `<c>.manage` gets none. The
message stores the collection, the id and the language of the entry, the step, the planned time, the code of the
reason and, depending on it, a language, the number of empty fields or the allowed lateness; it stores neither the
title of the entry nor another person. The bell reads the titles anew each time it opens, with the rights of the reader,
and leads to the entry in that language once the server has answered; for an entry that is gone, that the reader may not
read or whose language is no longer configured it names only the collection and leads nowhere. The entry shows the same
reason above its fields until somebody removes the notice.

Each message type has an event pipeline of its own (`inboxPasswordSet`, `inboxAccountUpdated`,
`inboxSecondFactorReset`, `inboxTransferFinished`, `inboxTransferFailed`, `inboxBulkFinished`, and `inbox<Name>Missed` for each collection
with a workflow, which the step `workflow.emitMissed` of `emitDueTransitions` feeds); a project that wants another
message adds a pipeline with an `inbox.deliver:<type>?to=<path>` step and lists the type in the module's `types`. A
message is kept for `retentionDays` and removed with its account (`removeUserInbox`); the `pruneInbox` cron job
removes expired ones daily. If you keep a hand-written module list, give the module's `types` from `inboxTypes(modules)`
(`#kestrel/pipelines`), with the same `modules` list `presetModuleConfig()` would see, and pass `features` as the second
argument to leave out `workflow.missed` while the `workflow` feature is off; `definePreset()` refuses an entry whose
`types` lack one the feature's pipelines deliver (`preset/inbox-needs-types`) and names the missing types.
The bell loads 100 messages at a time and offers the rest with "Show more"; a failed import or export reaches the person who started it as a message whether or not `audit: { recordTransferFailures }` records it.
The messages concern a person's own account, jobs and planned steps and the record is per user, so settle who may know
about it, such as a staff representation or a data-protection officer, before turning it on.

#### Actions on many entries (`bulk`)

Turn it on by adding `"bulk"` to `features` and `@michaelthielemann/kestrel-bulk-default` to your dependencies;
`presetModuleConfig()` adds the module, its routes and, with `eventsQueue`, the lane. The feature is off unless you add
it: without it the project has no route, no table, no lane and no cron run of it. An existing installation gets the two
tables `bulk_jobs` and `bulk_entries` at the next start; nothing stored changes.

One request starts the job and answers at once. The server then runs the entries one after the other, also after the
browser was closed and after a restart. What was done stays when a later entry fails; there is no transaction over the job.
No entry is written twice: one whose run a restart cut off behind the write counts as failed with the reason
`written-before-lost-outcome`, names the steps of which nobody knows whether they ran, and is not offered for a retry.

| route | pipeline | permission |
|---|---|---|
| `POST /admin/<c>/bulk/transition-<t>` for every transition `<t>` of the collection's workflow | `startBulk<Name>Transition<T>` | the transition's |
| `POST /admin/<c>/bulk/publish` and `…/unpublish`, without a workflow and with a status field | `startBulk<Name>Publish`, `startBulk<Name>Unpublish` | `<c>.write` |
| `POST /admin/<c>/bulk/delete` | `startBulk<Name>Delete` | `<c>.delete` |
| `POST /admin/<c>/bulk/restore`, with the `trash` feature | `startBulk<Name>Restore` | `<c>.write` |
| `POST /admin/media/bulk/move`, with the target folder as `folder` in `body` (`""` for the root) | `startBulkMediaMove` | `media.write` |
| `POST /admin/media/bulk/delete`: deletes files for good, with the media trash only those in it | `startBulkMediaDelete` | `media.delete` |
| `GET /admin/bulk-jobs`, `GET /admin/bulk-jobs/:id` | `listBulkJobs`, `readBulkJob` | a signed-in account with a role |
| `POST /admin/bulk-jobs/:id/cancel`, `/retry`, `/remove` | `cancelBulkJob`, `retryBulkJob`, `removeBulkJob` | a signed-in account with a role |

The body of a start is `{ requestKey, selection: { kind: "entries", entries: [{ id, updatedAt }] }, body?, query? }`.
`requestKey` is a value the client makes up per start: a second request with the same key gets the same job. `updatedAt` is
the version the entry was read in; an entry that changed since is left as it is and reported. `body` and `query` reach every
entry as they would reach the route of a single one, such as the comment of a transition or the locale. `publish` and
`unpublish` without a workflow both run the pipeline that saves an entry, and the server sets the status in it itself
(`bulk.start:bulkUpdatePage?action=publish&set.status=published`; field and values as in the collection's `workflow` in
`collectionsUi`): leave it out of `body`. A body that names another status is refused with 400 and `details.reason`
`body-fixed`.

**The trash.** `restore` takes the ids of trash entries, `entries: [{ id }]` without `updatedAt`, and brings each document back
with its translations: one run of `restore<Name>FromTrash` for the document, then one of `restore<Name>TranslationFromTrash` per
translation. A translation that lies in the trash on its own is selected as `{ id, translationOf: "<document>" }`, with
`updatedAt` only onto that version of the document. What somebody wrote in the language of a translation meanwhile is never
overwritten: the translation stays in the trash and is reported with the reason `translation-exists`. To take a bulk
delete back, send `selection: { kind: "job", job: "<id of the delete job>" }` and no `entries`: it restores what that job deleted
and leaves everything else in the trash. This works for the person who started the delete, as long as its job is kept. A page that would be
public again needs `query: { confirmed: "true" }`, otherwise it is reported with the reason `confirm`. One whose public address is
taken is reported with `path` and stays in the trash, and the others go on. When a page came back and a translation did not, the
reason is `translations-failed`, and `translations` names each with its cause; a retry runs those alone.

**Files.** A move compares `updatedAt` as a change of an entry does; a delete takes entries without it. A move runs `updateMedia`
per file, and a file whose name the folder already holds is reported with the reason `name-taken` while the others go on. A delete
runs `purgeMediaItem`, or `deleteMedia` without the media trash; a file somebody restored meanwhile (`not-trashed`) or a page still
uses stays. Moving files to the trash and back stays one request (`trashMedia`, `restoreMedia`). Files are in no transaction, so
what a restart cut off is looked up before it runs again: a file that is gone, or lies in the target folder, is not deleted or
moved a second time and raises no second event and no second audit entry. A failed file says with `written: true` that the change
is stored all the same, with `writtenUnknown: true` that nobody knows, and with neither that it is as it was.

**Same checks as a single action.** Each entry runs the pipeline that serves a single one, with your overrides in the preset
and your own version in `pipelines/index.ts`. The server derives `bulk<Pipeline>` from the pipelines it boots, such as
`bulkTransitionPagePublish` from `transitionPagePublish` and `bulkDeletePressReleases` from `deletePress_releases`, and
compares both at every start. Every entry is checked against the account as it is at that moment and emits the same events. The
audit log gets one entry per document or file, with the person who started the job, as for a single action but without a client address,
since no request runs the entry; the job itself gets none. A right taken away while a job runs stops it.

**When an action has no job.** The preset then has no start route for it, and a boot warning names the cause and the fix:

- `preset/bulk-not-derivable`: the pipeline of the single action cannot run without the request, for example because it asks for
  a recent password check (`authn.requireRecentAuth`).
- `preset/bulk-source-unrouted`: no HTTP trigger runs the pipeline of the single action, because you removed the route or sent it
  to a pipeline with another name. A job would act past your route. Give your pipeline the preset's name (`deletePage`) in
  `pipelines/index.ts` instead: the admin finds the single action by that name too, and a job then runs your steps. A job
  stored before stops at the next start with the code `action-gone`, also when you wrote `routes` by hand.

A pipeline of your own with a `bulk.start` step, one that replaces a `startBulk…` pipeline of the preset included, stays with
its trigger, whether the preset composed the `routes` or you wrote them. Without an HTTP trigger for the single action its
jobs run, those stored before too, and act past your route; `preset/bulk-source-unrouted` then names your pipeline. When the
pipeline of the single action is missing or cannot run without the request, your pipeline could start nothing, so the server
does not start and names the cause. A pipeline with the name, the guards and the start step of the preset counts as the
preset's. So does an override that changes only the permission of the start of a workflow step, of `publish` or of
`unpublish`: the permission holds, but without an HTTP trigger for the single action the route goes, with the same warning.

Restoring a page and restoring its translations are one action here: when one of the two pipelines has no job, `restore` has none.

Excluding a `startBulk…` pipeline turns one action off, and excluding the pipeline of the single action takes the job with it. A
module of your own whose `describe` needs the set-up instance tells nothing about its steps before the start. If one of them reads
the request, the start fails with the name of the pipeline and the step; exclude the `startBulk…` pipeline of that action.

**Who sees a job.** Only the account that started it. For everybody else, administrators included, the answer is 404, and no
list names it. A job carries no duration, neither in an answer nor in the log, and no time per entry is stored. It is removed 7
days after its end (`retentionDays`), by hand at any time after it, and with the account. A failed entry keeps the reason the
single action would have answered; the title of a document that holds a taken path is shown only while the reader may manage its
collection, as in every other answer. The rights are read from the account
for every entry: the job stores no session, and it goes on when the session ends. A client that polls a job sends the header
`x-kestrel-background: 1`, as the admin does with `useAdminApi()` and `{ background: true }`; without it every request
counts as activity and keeps an idle session alive.

**The queue.** With `eventsQueue` the entries run in a lane of their own, `bulk`, so a long job does not hold up a save,
and the queue makes at least one attempt more than the module (`preset/bulk-lane` and `preset/bulk-attempts` refuse a
hand-written entry that misses either; `bulkQueueConfig()` returns both). Without it they run in the process that answered, and
`advanceBulkJobs`, every minute, goes on with what a restart left. Publishing many pages renders each of them, see
"Re-rendering in the background" in the deployment guide.

**After a crash.** An entry whose run ended before it wrote runs again. One that was written is not written again, and it is
done when nothing behind the write can be missing: with `eventsQueue` the queue delivers its stored event, and `resumePaths`
works off the paths of a page. The preset names these steps in `madeUpFor` of the route (`events.relay`,
`site.announcePaths`), as far as the pipeline has them behind the write. Without the queue, or with a step of your own that
writes there, the entry is listed as failed with `details.reason` `written-before-lost-outcome` and the steps in question. In a
hand-written entry you set `madeUpFor` on the routes yourself.

**Limits.** 1000 entries per job and 5 jobs under way per account. Change them with
`overrides["@michaelthielemann/kestrel-bulk-default"]` in `presetModuleConfig()` (`maxEntries`, `maxOpenJobs`,
`retentionDays`). A hand-written module list takes the routes from `presetBulkConfig({ features, collections, collectionsUi,
modules })` (`#kestrel/pipelines`); an entry without routes starts and offers no action (`preset/bulk-no-routes`).

**In the admin schema.** Each collection has `bulk` with the start route per action the caller may run, taken from the
routes the server booted, and `capabilities` holds the routes of the jobs. A transition names its own as `bulk` in
`transitions`, so a transition may be called `delete` or `restore` without being taken for that action; its jobs carry the
`action` `transition-<t>`. An action without a start route runs from the browser, one request per entry; without the feature
there is none. `mediaBulk` beside `collections` holds the same for files (`move`, `delete`), and `bulkMaxEntries` names
`maxEntries` of `bulk-default`.

**In the admin.** From 21 entries on, publishing, withdrawing, a workflow step, deleting a selection and restoring one from
the trash start a job, and so do moving more than 20 files to a folder and deleting more than 20 files for good, in the
media trash or, where the site has none, in the library; up to 20 the browser does it itself. It goes on after a refused
entry or file, ends where a job would stop, and lists what failed in the same result. Change the limit with `runtimeConfig.public.kestrelBulkThreshold`
(`NUXT_PUBLIC_KESTREL_BULK_THRESHOLD`), the highest number the browser handles itself; anything but a whole number above 0
counts as 20. Every entry is sent with the version it was listed with. A selection with an entry whose version the list does not
know runs from the browser, which reports that entry as failed; of a selection larger than the largest page such entries are left
out of the job, and the dialog names them. Folders moved or deleted together with files go from the browser once the job of the files has started.
While jobs run, a line at the foot of every admin page shows how far they are and offers
to cancel; the tab can be closed. The list of the collection reloads in the background, at most every five seconds and never
under a selection or an open dialog. A job without failures ends in a toast and is removed. One with failures, a cancelled
one and a stopped one keep the line with a button to the result, which names each entry, the cause and the fix, and runs again
what can go through. `/admin/<c>?job=<id>` opens that result over the list (`/admin/media?job=<id>` for files). A file of which
nobody knows whether it was moved or deleted stands under "Outcome unknown". A restored entry whose translations stayed in the trash
lists each with its language, cause and fix. The line of a restore also says how many entries came back with empty required fields
or with values their choice no longer offers, and stays for them where every entry came back; the result leads to each of them,
below the entries that did not come back. What the restore corrected stands there too, with links to the entries.

**Undo.** A job that moved entries to the trash keeps its line, also after the page was loaded again, with "Undo" for those who
may restore in the collection; beside a job that was cancelled or stopped it reads "Undo the delete". It restores what that job
deleted and nothing else, also an entry whose delete went through before a later step failed, as a job of its own. Closing the line removes
the job, and the entries are then restored one selection at a time in the trash. Undo and restoring a selection ask first where
entries that were published would be public again. A delete of up to 20 entries has no undo.

**Closing the line.** It hides the job until it ends or runs again or the page is loaded again. The job itself
stays until `retentionDays` have passed. It goes at once where there is nothing to look at, or the opened result listed every failed entry and every restored one that needs a look, and none can
be tried again or was left; where some are, "Remove job" in the result deletes it, and the entries stay as they are.

**Choosing every entry of a list.** Once a row is chosen, the selection bar offers "Select all 480". The admin then reads the
list once, up to 200 entries per request, and keeps the id, name, version and state of each. The choice stays while the list changes its
page, page size or order, and the bar says how many chosen entries the page does not show; a search, another language and
the filter "With working copy" clear it. The offer needs a start route for publishing, withdrawing, deleting or a transition and goes by `bulkMaxEntries`: for a longer list
the bar names the limit and the ways around it. Where more entries are chosen page by page than one job takes, the actions that
start a job are off, and the bar says how many to take out. What is chosen is a fixed set of entries, not a filter: entries added
later stay out, and one that was saved meanwhile is left as it is and reported.

The media library offers the same, "Select all 480 files", for the files of the current folder, search and type filter;
a selected folder is enough for the offer, and another folder, a search or a filter clears the choice. With the filter "Used" or "Not used" the admin looks up every file it
read and chooses those that fit, so the button names no number. The offer needs the start route of `move` or `delete` in
`mediaBulk`. A move takes every file with the version it was read with; a delete does not compare versions. The media trash
has no such offer: "Empty trash" is its way.

An action without a start route runs in the open tab and takes at most as many entries as the largest page (200, or less where
the list route allows less); above that its button is off and the bar says why. Moving files to the media trash is exempt: it
sends one request per 200 files.

Before a job starts, the dialog counts what is about to happen: the entries that change, those the page does not show, those that
stay as they are, those that go off the public site with their languages, those that cannot be deleted, and those with a working
copy. The state and the working copies of the entries to publish or withdraw are those the list was read with. For a delete the
references, the public languages and the working copies of every language are read when the dialog opens; a delete without a
trash warns of the working copies that go with the entries. The page of an entry says the same of its own working copy, and in an
entry with several languages beside the button that deletes it. What could not be checked is counted as possibly affected. Of the entries on the
page the dialog also counts how many other people have open, from the presence marks of the list; it does not ask about the rest
and names nobody. A single entry is published, withdrawn or taken through a step at once only while the page shows it; otherwise
the dialog names it first.

#### Transitions, schedules and history (`workflow`)
Turn it on by adding `"workflow"` to `features` and `@michaelthielemann/kestrel-workflow-default` to your
dependencies; `presetModuleConfig()` adds the module. The feature is off unless you add it: without it every
collection keeps the plain status field and the admin's Publish and Take offline buttons save the status like any
other field.

With the feature on, a document's status changes only through a transition, not through a save. `create<Name>`,
`update<Name>` and the translation pipelines run `workflow.guard`, which refuses a save that changes the stored state
(a new document may carry only the definition's initial state), and a restore of a revision keeps the current state.
Each transition gets its own routes and permission:

| route | pipeline | permission |
|---|---|---|
| `POST /admin/<c>/:id/transitions/<t>` | `transition<Name><T>` | the transition's, `<c>.publish` for `publish` and `unpublish` |
| `PUT` and `DELETE /admin/<c>/:id/transitions/<t>/schedule` | `scheduleTransition<Name><T>`, `unscheduleTransition<Name><T>` | the transition's; only for a schedulable transition |
| `GET /admin/<c>/:id/workflow` | `<name>Workflow` | `<c>.manage` |
| `GET /admin/<c>/:id/workflow/history` | `<name>WorkflowHistory` | `<c>.manage` |

Every transition pipeline runs `content.expect:<c>` before `workflow.apply:<c>`: a request must carry
`?expectedUpdatedAt=` (`400` without it, `409` when the document changed since), as a save must. A collection in
`lastWriteWins` goes without the step. A pipeline of your own that runs `workflow.apply:<c>` puts `"content.expect:<c>"`
before it, as a write of your own carries `expectedUpdatedAt=required`.

A role that holds `pages.write` but not `pages.publish` can edit a draft and cannot publish it. Give the
permission to the roles that should publish; `preset/workflow-permission-unheld` warns when no role holds one.
`emitDueTransitions` (cron, every minute) hands the schedules that are due to `runScheduled<Name>Transition`, which
runs the transition with the revision author `schedule`. A step that could not be run stays on the entry with its reason;
with `inbox`, the person who planned it also gets a message (see "Messages to the user (`inbox`)"). A pipeline of your
own in place of `emitDueTransitions` needs `workflow.emitMissed` after `workflow.emitDue` for that; the start warns with
`missed-schedules-not-reported` when it is missing.
With the `trash` feature, a restore from the trash runs the guard as `workflow.guard:<c>?origin=trash`. An entry that was
live when it was deleted comes back live for a caller who holds the permission of a transition into the live state, and
as a draft for a caller who only holds `<c>.write`, even when the restore is confirmed: the confirmation says that the
entry was live, it is not a permission to publish. The `when` rules of the transition (`notBy`, `complete`) are not
evaluated for a restore. The admin's restore dialog reads from the served transitions whether a live entry comes back
live or as a draft for the caller, and a restore names its outcome, as a warning when the entry came back as a draft.

The definition of a collection comes from the `workflow` option of `presetModuleConfig()`:

```ts
presetModuleConfig({
  // …
  features: [...features, "workflow"],
  workflow: { articles: "review", docs: false },   // pages and every other collection: "default"
})
```

`default` has `publish` and `unpublish` (both schedulable, `publish` only while the languages are complete) and,
with a `finished` option on the status field, `finish` and `reopen`. `review` adds `submit`, `approve` and `reject`.
A transition or state of your own definition needs a label in both admin languages:

```ts
export default defineCollectionsUi({
  articles: {
    // …
    workflowLabels: {
      states: { legal: { de: "Rechtsprüfung", en: "Legal review" } },
      transitions: { check: { de: "Zur Prüfung", en: "Send for review" } },
    },
  },
})
```

The admin reads the definition: the editor offers the transitions the document can take from its saved state, one
button for the step that makes it live (or the first) and the others in a menu, with a step the server blocks disabled
and its reason in words. A transition that takes a comment opens a dialog for it, and unsaved changes are saved first;
when saving fails, the transition does not run and the edits stay. A schedulable transition can be planned in a
dialog for a date and time in the browser's time zone, which it names; planning a step again asks before it replaces
the earlier time, a pending plan is listed under the header with "Unschedule", and one that could not run is
listed as not carried out, with its reason, until it is removed. The admin sends the version it read with every
transition, so a document saved elsewhere meanwhile answers `409` and is reloaded. The bulk "Publish" and "Take
offline" of the list run the transition of the definition that makes entries live or takes them back, for the
language of the list; a definition without such a transition, or one that requires a comment, offers no bulk button.
The version dialog has a "Status history" tab that lists who took which step when, with the comment, and shows a
transition run by the schedule as "Schedule"; the author of its revision reads "Schedule" too. The status field is
read-only in the form, and the delete dialogs say that the history and the schedules are deleted with the entry and
that a live translation has to be taken offline before it can be removed.

The module is configured with `collections` only; `latenessSeconds` (a schedule into the live state that is more than a
day overdue is marked missed instead of run), `claimSeconds` and `dueBatch` are changed through
`overrides["@michaelthielemann/kestrel-workflow-default"]`.

Compose errors: `preset/workflow-module-missing` (the feature without the module entry),
`preset/workflow-label` (a state or transition without a built-in text and without `workflowLabels`),
`preset/workflow-ui-mismatch` (`collectionsUi[x].workflow` names another field or live state than the definition),
`preset/workflow-complete-when` (the content type has a `completeWhen` of its own; the workflow sets it on the live state
when the status field is localized), `preset/workflow-transition-name`, `preset/workflow-delivery-differs` and
`preset/workflow-complete-when-differs` (see below). A schedulable transition that requires a
comment stops the boot instead, as `workflow-default` refuses it: a scheduled run has no one to write the comment.

A module entry you write by hand instead of taking it from `presetModuleConfig()` has to say the same about what is
live as the workflow does: the `delivery-static` type of each workflow collection needs `statusField` and
`publishedValue` set to the field and the live state of the definition (`workflowLiveValues(definitions)` from
`#kestrel/pipelines` returns the pairs), and the `content-default` type needs `completeWhen: { field, equals: <live> }`
when that field is localized and none otherwise. `checkPreset()` compares them and reports
`preset/workflow-delivery-differs` and `preset/workflow-complete-when-differs`.

A collection without a workflow definition is live in what `collectionsUi` declares, `published` of `status` without a
declaration. `presetModuleConfig()` gives its `delivery-static` type that `statusField` and `publishedValue` when they
differ from this default. With the `delivery` feature, `checkPreset()` reports a hand-written type that disagrees as
`preset/delivery-live-differs`, and a `site-default` route whose `liveWhen` names another state, or none where the live
state is not the default, as `preset/route-live-state-differs`.

#### Who else is editing (`presence`)
Turn it on by adding `"presence"` to `features` and `@michaelthielemann/kestrel-presence-memory` to your
dependencies; `presetModuleConfig()` adds the module. It covers every collection with an editor: pages, the entries
of every collection, every single collection, `settings`, and `redirects` while their feature is on. While an editor
has a record open, its editor shows a notice above the form while others have the same record open ("Also being
edited by Ada Lovelace."), whether they were there when it was opened or arrived later. The notice can be closed,
is announced to screen readers without interrupting, and names each person once; the header
of the editor does not change. The confirmations to delete the record, to remove a translation and to restore a version
name the others as well. It is a notice, not a lock: everyone can keep editing, and a save over a newer version is
caught as a conflict as before. Only accounts with
`<collection>.write` see it and are seen; the name shown is the account's username exactly as stored.

The editor tells the server every 30 seconds that it is still open, but only while its browser tab is visible and
there was an input or a click in it in the last five minutes; these are background requests that do not keep an idle
session alive, and they stop for good after a 401 (signed out), 403 (no write access) or 404 (the presence route is
not served). Leaving the editor, closing or reloading the tab and signing out end the entry at once; otherwise it
ends 90 seconds after the last of these requests.

Presence is kept per account, not per tab. With the same record open in two tabs of one account, closing one of them
ends the account's entry until the other tab touches again, so the others may not see that person for up to 30
seconds. Switching the language of the editor keeps the entry.

Nothing about it is stored or evaluated: the names live only in the memory of the server process, without a log
line, an audit entry or a history, so no one can tell afterwards who had what open, when or for how long. Every
process keeps its own list, so with several server processes behind a load balancer an editor sees only the people
whose requests reached the same process.

##### Who is editing, in lists (`presence.inLists`)
Off by default. Pass `presence: { inLists: true }` to `presetModuleConfig()` (or `peek: true` in the config of
`@michaelthielemann/kestrel-presence-memory` in a hand-written module list; `peek: true` without the `presence` feature
is refused) to show a small sign after the title of the rows that the page list, the tree and collection lists show (on
phones in the line with path and status), and beside the card of a single collection in the overview. The sign is one
person or two; its tooltip says who is editing ("Being edited by Ada Lovelace") on hover, focus, click and tap, and its
accessible name adds the entry. The settings tab of the System page says whether it is shown.

This shows more than the editor does: **whoever may write a collection sees who is editing its entries without opening
them, and is not named to anyone for looking.** An account that may not write the collection gets no route and sees no
mark, and no account ever sees itself. There is no list of people, no count, and no filter, sort or search by person or
by being open. The names follow the same rules as in the editor: only people with the record open, a visible tab and
input in the last five minutes, gone 90 seconds after their last sign of life.

A view asks for the rows it shows, at most 50 at a time, every 30 seconds, and stops while its tab is hidden or there
was no input for five minutes. The requests are background requests: a list left open does not keep the session alive.
The browser forgets the names on a sign-out, a change of account, a hidden tab, five minutes without input, a failed
request, and 90 seconds after the answer that brought them. Reading writes nothing: no log line, no event and no audit entry carries a name.

#### Personal data

Page content belongs to you, the operator, and is not personal data about the editor who typed it.
What is personal is the *reference*: who wrote something, and who was logged in when.

| where | what is stored | how it disappears |
|---|---|---|
| the user table | username, password hash, roles, active, created | `DELETE /users/:id` removes the row for good |
| sessions | the SHA-256 digest of the token, user id, expiry | deleted with the user, on logout, on a role or password change, and by the hourly `cleanupSessions` cron |
| the trash (`trash` feature, with `recordActor: true`) | `deletedBy: { id, name }` per entry, the username as it stood when the entry was deleted; without the option nothing about the person is stored | `user.deleted` runs `anonymizeTrashActor`, which clears the deleter of every entry that names the user; the entry itself stays until its retention has run out |
| revisions (`revisions` feature) | `author: { id, name }` per revision, the username as it stood at that moment | `user.deleted` runs `reassignRevisionAuthor`, which moves every revision to the chosen user or anonymises it to `{ id: null, name: null }`; snapshots, count and order stay |
| the `http` log (process output) | one line per request kestrel answers, with the `path`, which can name a user (`/users/:id`), and the client address `ip`: whole on `/api/…`, cut to its network (`/24` for IPv4, `/64` for IPv6) on `/media/**` and the index files | kestrel keeps no copy; the log drain or the host keeps the lines, and how long is the operator's to decide |
| the audit log (`audit` feature) | who acted per login, logout and account change, the client address, the route params, and the username tried in a failed sign-in; with `audit: { recordChanges: true }` also which account deleted or changed what (deployment guide, "Security events"), the ids of the objects concerned and the roles an account got; with `audit: { recordTransferFailures: true }` also which account's import or export failed. In an organisation with employee representation, clear that recording with it before switching the option on | the same event runs `anonymizeAuditUser`, which drops the identity and every param naming that user and keeps event, time and client address; `pruneAudit` deletes entries older than `retentionDays` (the module's default is 90 days, but the preset adds `pruneAudit` only once `retentionDays` is set, so without it nothing is pruned); every stored entry is also written as an `audit` info line to the process output, which neither `anonymizeAuditUser` nor `retentionDays` reaches, so how long it stays is the operator's to decide, and with `recordChanges` on it names the acting account, the deleted ids and the roles |
| second factors (`mfa` feature) | the user id, the sealed secret and the digests of the recovery codes | `user.deleted` runs `forgetSecondFactor`, which removes the row |
| the event queue (`eventsQueue` feature) | the whole event envelope of every event that has a subscriber, with the acting identity (id, username, roles) and the client address; with `audit: { recordChanges: true }` `user.updated` also carries the step result, so its rows name the edited account's username | `retentionDays` (7 by default) deletes delivered events; a dead letter stays until it is delivered again |
| bulk jobs (`bulk` feature) | the account id of the person who started the job, the action, the collection, the `body` and `query` sent with the action, such as the comment of a workflow step, and the ids of the entries with the result of each; for a failed entry also the reason with its details, which can name the title of another document that holds a taken path; when the job was started, last moved on and ended, and no time per entry. Only the person who started it can read it | `retentionDays` (7 by default) after its end, "remove" at any time after it; `user.deleted` runs `removeUserBulkJobs`, which ends and removes every job of the account |
| replica generations (`replication` feature) | a copy of the whole database, password hashes and second factors included | a generation goes after `retentionSeconds` (48 hours by default) |
| backups (§9 of the deployment guide) | the whole database, password hashes and second factors included | the retention of the backup tool, see the deployment guide; a deleted account lives on in every backup taken before |
| the browser's local backup of an editor (admin) | in the editor's browser, IndexedDB `kestrel-admin-drafts`: the account id and the unsaved form values of one record and language, with the base URL of the site | a successful save or "Discard" in the editor removes it; signing out, a session that ended and deleting the user do not, because the backup lives on the editor's machine and is offered again only to the same account |

Documents, media, the reference and link indexes, delivery status and the revision *snapshots* hold
no user id.

**Access requests.** A copy of the data is `kestrel restore --to local <dir> --backup <id>` (through
the `ops` access; without it, read the SQLite file directly). The rows of one person are in the user
table (`id`, `username`), `audit_entries.identityId`, `revisions_entries.authorId`, with `trash` and
`recordActor` `content_trash.deletedById`, with `mfa` `mfa_factors.userId` and, with `bulk`, `bulk_jobs.userId`; a row of the event queue names the person inside its `payload`.

Deleting a user in **System → Users** asks what happens to what they wrote: anonymise the author
reference (the default) or transfer it to another active user. Either way the content and the whole
version history stay; only the name on them changes. The history dialog shows an anonymised author as
"Deleted user". The audit log is only ever anonymised, never transferred — a login belongs to nobody
else.

With the `mfa` feature a third listener, `forgetSecondFactor`, removes the account's second factor.
Each listener runs on its own, so a failed one does not take the deletion with it. It shows up in
**Insights → Live** under the recent failures with its pipeline, step and message. Both steps are
idempotent, so repeating them is safe: `POST /admin/users/:id/revisions/reassign` with
`{ "reassignTo": "<id>" }` or `{ "reassignTo": { "id": "<id>" } }` (a `name` alongside `id` is accepted
but ignored — the current username is looked up fresh), or `null` to anonymise, and
`POST /admin/users/:id/audit/anonymize`, both behind `users.manage`.

Configure the events bus, `kestrel-events-inmemory`, plus exactly one delivery module: `kestrel-events-direct`
(default, inline) or, with the `eventsQueue` feature, `kestrel-events-queue` — never zero, never both;
`presetModuleConfig()` (§3) makes that choice from the feature list. The `eventsQueue` feature also
requires at least one event trigger in the final trigger list (for example `images`'
`generateImageVariants` or `audit`'s `auditAuth`), since otherwise queued events would never be consumed.

With `kestrel-events-direct`, a programmatic `events.on` handler that throws fails the run that emitted
the event with 500 `INTERNAL` instead of being logged and ignored. With `kestrel-events-queue`, a
programmatic bus subscriber sees only events raised through the `events@1` contract by a module (for
example the backend's `migrations.applied`), not the events a pipeline step emits — those go straight to
the queue.

If you write your own module that raises an event through `events@1` from inside its own `setup()`,
declare that event in the module's `emits`. That is also what puts your module's `setup()` after the
delivery module in the boot order; without it, and with `kestrel-events-queue` configured, an event your
module raises before the queue exists is lost — nothing is subscribed yet to store it. If you construct a
`Deps` object by hand — a module's own test, or an embedding that calls `boot()`'s pieces directly rather
than `boot()` itself — it now needs an `eventTriggers` property (the configured event triggers, in
configuration order); reading `kestrel.contracts` is unaffected.


Optional packages: `@michaelthielemann/kestrel-insights`, `@vue-flow/core` and `@dagrejs/dagre` are
optional peer dependencies of kestrel-web. Install the first one only when you configure the
`insights` module; the module registry picks it up when it is present in your `node_modules` and
`presetModules()` throws for it otherwise. The two graph packages are only needed for the wiring
graph tab of `/admin/insights`: without them the page still works and the tab shows a notice
instead of the graph, and they stay out of your bundle and your Vite `optimizeDeps`.

Base pipelines — always present, no feature needed: auth (`login`, `logout`, `me`, `changePassword`, user
management), `getSettings`/`setSettings`, media CRUD + folders, and `reconcileMedia` (cron `30 4 * * *`,
report-only: it compares the blobs under the media prefix with the stored media items and returns
`{ blobsWithoutRow, rowsWithoutBlob }` without deleting anything). The same comparison is available to
the admin as `reconcileMediaReport` (`POST /admin/media/reconcile`) and `reconcileMediaDelete`
(`POST /admin/media/reconcile/delete`, deletes the blobs no row points at, never rows); both need
`media.manage`. While `media-default` strips image metadata (`stripImageMetadata`, on by default), the preset also
composes `stripStoredMedia` (`POST /admin/media/strip-stored`, `media.manage`), which rewrites the stored originals
without their metadata, page by page. System > Images offers it as a button; it asks for a confirmation first, because
the metadata of the stored originals is lost for good, shows the progress with a stop, and reports the cleaned,
unchanged and failed images, the public copies that could not be written (run the public repair for them) and the
originals still waiting. A reply that carries `failed` or `copyFailed` for a trash or a restore is reported the same way,
with a retry for the copies. An upload of an image whose metadata cannot be removed (AVIF, HEIC, TIFF, JPEG XL, or a
JPEG or PNG that cannot be read to its end) is refused with the instruction to convert it to JPEG or PNG. With the
`redirects` feature, `matchRedirects` (`POST /admin/redirects/match`, `redirects.read`) answers which rule redirects
which path, for the rules in the request or the stored ones; the redirects editor and the slug field ask it.
Exact step lists: `layers/core/pipelines/base.ts`.

Every entry in `collections` (§2) gets its own pipelines and triggers, generated by
`layers/core/pipelines/collections.ts`: a `multi` type gets `list<Name>`, `listAll<Name>`, `read<Name>`,
`readAny<Name>`, `create<Name>`, `update<Name>`, `delete<Name>` (list/read are `authz.require:<name>.read`
+ `?<workflow.field>=<workflow.live>` when the type has a workflow (§3.5), listAll/readAny are `<name>.manage` with no
filter beyond `id[in]=a,b` of `listAll`, which answers the entries of these ids (the step is
`content.list:<name>?filter=id`); a list without `limit` answers at most 200 items with the full `total`, so page with `offset`, create/update are `<name>.write` plus the `validate.check`/`validate.sanitize`/`validate.check:<name>.body`
steps when the type has a `body` field (checked before sanitizing, which needs a schema-valid structure,
and again after it, so the stored body is schema-valid), delete is `<name>.delete`) and the matching routes
(`GET /<name>`, `GET /admin/<name>`, `GET /admin/<name>/:id`, `GET /<name>/:id`, `POST /<name>`,
`PATCH /<name>/:id`, `DELETE /<name>/:id`, which compares an `?expectedUpdatedAt=` it is given); a `single` type gets `get<Name>`, `getAny<Name>` and `set<Name>`
(`<name>.read`, `<name>.write` and `<name>.write`) on `GET /<name>`, `GET /admin/<name>` and `PUT /<name>`. `get<Name>` is
the read for visitors: with a workflow it filters the same way, `?<workflow.field>=<workflow.live>`, so while the stored
document is not live, `GET /<name>` answers `404`, for every caller, and hidden blocks are left out (§5). `getAny<Name>` is
the read the admin's editor loads the document from: the stored document in every state, cut to the fields the role sees.
It asks for `<name>.write`, because a save replaces everything it answered. A role with `<name>.write` therefore edits a
single without `<name>.manage`, and reads its unpublished state; a role with `<name>.read` alone sees what visitors get, view
only. The settings have the same pair, `getSettings` and `getAnySettings`. A `multi` type with at least one `localized: true` field also
gets `delete<Name>Translation` (`<name>.delete`, `content.removeTranslation:<name>`, then
`events.emit:<event>.translationRemoved`) and `DELETE /<name>/:id/translations/:locale` — it clears one
locale's fields instead of removing the document; the backend answers 409 on the last remaining
translation. The same `multi` type also gets the translation-state pipelines of `kestrel-content-default`:
`read<Name>TranslationState` (`<name>.manage`, `content.translationState:<name>`, `GET /admin/translations/of/<name>/:id`),
`list<Plural>TranslationStates` (`<name>.manage`, `content.translationStates:<name>`,
`GET /admin/translations/of/<name>?ids=a,b`, at most 200 ids) and `mark<Name>TranslationCurrent` (`<name>.write`,
`content.markTranslationCurrent:<name>`, `POST /admin/translations/of/<name>/:id/:locale/current`), which confirms
one translation as up to date and, like the other writes, needs `?expectedUpdatedAt=`. A `single` type with a
localized field gets `read<Plural>TranslationState` on `GET /admin/translations/of/<name>` and
`mark<Plural>TranslationCurrent` on `POST /admin/translations/of/<name>/:locale/current`. The admin reads them to mark
outdated translations. The settings single has no marks, only the source view. A translation stored before the update counts as current until its
primary language changes, and a write by an older version after a downgrade records no stamps.
`pages` goes through the same generator but is special-cased twice: its pipelines carry
singular names (`readPage`, not `readPages`) and singular event names (`page.created`), and it is the
only collection that gets `resolvePage` and the `delivery`/`references`/`links` feature patches, which
are pinned to the name `pages`. `deletePageTranslation` gets the same delivery/links/references patches
as `updatePage` (re-publish, request the index files, re-extract links, re-index references), right before
its `events.emit:page.translationRemoved`. `settings` and `redirects` are excluded from generation
entirely — their pipelines and routes are hand-written in the preset.

#### The media trash

While `media-default` carries `trashRetentionDays` (what `presetModuleConfig()` writes
unless `media.trashRetentionDays` is `0`), the preset composes eight more media pipelines next to the final
`deleteMedia` and `deleteMediaFolder`, which stay unchanged:

| pipeline | trigger | permission | does |
|---|---|---|---|
| `trashMedia` | `POST /media/trash` (`{ ids }`, 1 to 200) | `media.delete` | moves the items to the trash, emits `media.trashed` |
| `trashMediaFolder` | `POST /media/trash/folders/*path` | `media.delete` | moves every item of the folder's subtree to the trash and drops its folders, emits `media.trashed` |
| `restoreMedia` | `POST /media/trash/restore` (`{ ids }`) | `media.write` | brings the items back to their folders, emits `media.restored`; a name taken meanwhile comes back as `<stem>-<n>.<ext>`, listed in `renamed` |
| `listMediaTrash` | `GET /media/trash` (`q`, `limit`, `offset`, `locale`) | `media.write` | the trashed items, most recently trashed first, with `trashedAt`, `expiresAt` and `path: null` |
| `purgeMedia` | `POST /media/trash/purge` (`{ ids, breakReferences? }`) | `media.delete` | deletes the given trashed items for good, emits `media.deleted` |
| `purgeMediaItem` | `DELETE /media/trash/:id` | `media.delete` | deletes one trashed item for good, emits `media.deleted`; answers 409 for an item that is not in the trash (`details.reason` `not-trashed`), and for one in use without `?breakReferences=<n>` |
| `emptyMediaTrash` | `POST /media/trash/empty` | `media.delete` | deletes every trashed item that nothing uses for good, emits `media.deleted` |
| `purgeExpiredMedia` | cron `50 4 * * *` | — | deletes the items trashed at least `trashRetentionDays` ago, used or not, emits `media.deleted` |

A trashed item leaves the library, the picker, the search and the public copy at once, and with `images` its
variants are no longer served or exported; its URL, folder, texts and variants come back unchanged on a
restore. Moving a media item in use to the trash is allowed: the pages that show it render without it until
it is restored, and with `references` those places are listed under "Broken references" until then. Emptying the trash by hand leaves an
item in use there and names it in the answer's `skipped` with `reason: "referenced"` and the number of entries (`total`); see "Deleting what is used". `trashMedia`, `restoreMedia` and
`purgeMedia` answer per id (`ids`, `skipped`); with `delivery`, `mediaDependents` re-renders the pages that
read a trashed or restored item. `schedules: { purgeExpiredMedia }` moves the nightly run; a schedule for it
while the trash is off throws.

In the admin, "Delete" in the media library and the media picker moves the selection to the trash
without asking and offers "Undo" in a toast for 8 seconds (longer while the pointer or focus rests on it) to
roles with `media.write`; the notice says that the files went to the trash. When the move ends in a dialog
that reports items left behind, the undo sits in that dialog. It asks first only when a file, or a file inside
a selected folder, is in use, or when the site tracks references and the role may not look them up.
The admin offers the delete to roles that may reach `trashMedia` (and `trashMediaFolder` for folders); a role
that may only reach `deleteMedia` gets no delete while the trash is on, and `GET /api/admin/schema` says
whether it is through `mediaTrash: true`.
"Trash (n)" next to the folder path opens the trash: restore, delete permanently and empty, each item with
the date it is deleted for good, with `references` also whether it is in use. A
media field that holds a trashed item names it and says it is in the trash. Trashed files keep using storage
until they are purged; with `media.trashRetentionDays: 0` the admin deletes for good after a dialog, as
without the trash. Restore or empty the trash before setting `0`: items left in it cannot be listed,
restored or purged while the trash is off, keep using storage, and still count as existing media, so the
pages that reference them render without them.

#### Deleting what is used

With the `references` feature the admin names, before it deletes a file or an entry, which entries use it and what happens
there, and deletes after the confirmation. A page with subpages, or one a collection is mounted under, is named with the
number of entries that lose their address. In detail:

- **What visitors get.** A link becomes its text, a button and a menu entry lose their link, a picture and a chosen entry
  are left out. Pages, `_data` and the static export agree. A block of your own receives the stored id of the file: use
  `<KestrelImage>`, which renders nothing for a file that is gone, or `useMediaItem()`, whose value is `null` then.
- **Where the places are listed.** Under System, "Broken references", at once and until they are changed or the target
  comes back; the overview and Insights show their number. A target that still lies in a trash the account may read is named and
  marked as such there. A restore from the trash makes the places whole.
- **Editing goes on.** The entry that refers to something deleted can be saved, published and translated. Only a reference that is newly
  chosen has to exist.
- **Copies.** A copy of an entry leaves such a field empty and names it. A pasted block and a restored version keep the
  reference. A translation or a working copy that puts the reference into another language or into the public page anew is refused at the
  field, and another choice there settles it.
- **Addresses.** A subpage whose parent is deleted has no address and is not delivered. The page tree and the lists mark it, the form of the
  settings marks a mounted collection the same way. Restoring the page or choosing another gives the addresses back; an address that is taken by then is named and
  the restore is refused.
- **How long.** The trash of the entries (`trash.retentionDays`) and of the files (`media.trashRetentionDays`) each hold what
  is in them for 30 days by default. After that the nightly runs delete it for good, **also when it is used**. Both dates stand in the question before
  the delete and in the trash. A person who empties the trash leaves what is used; the result names it and offers exactly that for deletion.
  The trash marks what is in use.
  Before an update, `kestrel upgrade data` lists used files that are past their time (`data/expired-used-files`).
- **What is not named.** An address typed as text (`/media/<id>/…`), an id in a field without a declared reference, and in the counts every entry
  that the account may not read: the question gives their number, not their names.

Over HTTP a delete of something in use answers `409` with `details.reason` `referenced`, `total` and `hidden`, and one that takes addresses
`addressesLost`. The same request with `?breakReferences=<total>` or `?breakAddresses=<total>` goes through, as long as the number is not higher by then; the admin then asks again with the new number. The purge
routes take `breakReferences` in the body, as an object from the id to the number.

#### Replacing a media file

`media.replaceOriginals: true` (default `false`) composes one more media pipeline next to the trash:

| pipeline | trigger | permission | does |
|---|---|---|---|
| `replaceMedia` | `PUT /media/:id/file` (multipart `file`) | `media.write` | puts the uploaded bytes under the item's id and URL, emits `media.replaced` |

The id, public URL, name, folder, texts and framing stay; with `images`, `images.reframe` fits a stored focus and
crops to the new picture within the request and names each crop it narrowed or removed in `framingRefit`. Size, checksum, dimensions and `updatedAt` follow the new
file, the public copy is written again and the earlier bytes are gone for good. The new file must be published as
the same type as the stored one (an image stays an image of that format; `415` with `details.reason:
"type-mismatch"` otherwise), and the same bytes again change nothing. With `sanitizeSvg`, an SVG is sanitized
before it replaces a file. With `images`, `media.replaced` reaches `refreshImageVariants`
(`images.refresh`), which plans the item's variants again from the new dimensions and renders every one of them
again at its path; with `delivery`, `mediaDependents` marks the pages that read the file, which render again.

The option changes how originals are cached: `media.serve` answers `no-cache` with an `ETag` of the stored checksum
instead of `immutable`, and a host in front must do the same (§8, the nginx location "with `media.replaceOriginals`";
`docs/deployment.md` §7.5 has it for the full server block and for an S3 blobstore). A browser or CDN that loaded an original as `immutable`
before keeps that copy for up to a year, so turn the option on before files are linked, or purge the CDN.

A hand-written module list carries what `presetModuleConfig()` derives from the option: the `headers.etag` member in the
anonymous `mediaFile` grant of `authz-roles` (`anonymousFieldGrants()` adds it with its `fileEtag` argument), which
keeps the `ETag` in the answer for a visitor, and `refreshImageVariants` in the lane of `generateImageVariants`
(`lanesFor()` adds it with `replaceOriginals`), since both render variants. `checkPreset()` reports a grant without
the header (`preset/replace-etag-grant`) and a lane that splits the two (`preset/replace-variants-lane`).

In the admin, the media viewer offers "Replace file" to roles that may reach `replaceMedia`: a dialog first states
that the current version is overwritten for good, what happens to the old file, the variants and the pages that
use it, and that the new file must be of the same type; only then does it ask for the file.

### Options

`definePreset({ modules, features, collections?, collectionsUi?, patches?, overrides?, dropGuards?, unlimitedLogin?, migrateOnRestore?, audit?, lastWriteWins?, exclude?, schedules?, exportDir?, homeSlug?, singlesWithFallback? })`:

- `collections` — your `contentTypes` record (or a reduced one with just `kind` and field names per
  type). Omitted, it defaults to a single `pages` entry. Pass your real `contentTypes` so every
  collection you define gets its pipelines and routes for free (§2).
- `collectionsUi` — `Record<string, { workflow? }>`, required as soon as any collection declares a
  `workflow` (§3.5): the public `list`/`read` pipelines then filter on `?<workflow.field>=<workflow.live>` (URL-
  encoded) instead of the derived default, and the layer fails to boot when a declared workflow never
  reached the preset. Pass the whole `shared/collections-ui.ts` map — it is a superset of the expected
  shape, and `playground/kestrel.config.ts` does exactly that:
  `definePreset({ modules, features, collections: contentTypes, collectionsUi })`. The import is safe:
  `shared/collections-ui.ts` only pulls type declarations back out of `#kestrel/pipelines`, so there is no
  cycle with `kestrel.config.ts`.
- `patches` inserts steps into a composed pipeline instead of replacing it, so the pipeline keeps the
  feature patches, the guard steps and the atomic groups the preset gives it. Each entry has the shape of a
  feature patch: `pipeline`, `steps`, `at` (`"before"`, `"after"`, `"start"` or `"end"`) and, for `before` and
  `after`, an `anchor` step of the composed list. Patches apply in the order given, after the features' own
  insertions and before `overrides`; the anchor of a later patch may be a step an earlier one added. An anchor that
  sits inside an atomic group puts the steps into that group. `authz.requireRole` and `events.relay` are placed after
  the patches and cannot be anchors.

  ```ts
  patches: [
    { pipeline: "updatePage", steps: ["authn.requireRecentAuth:300"], at: "after", anchor: "authz.require:pages.write" },
  ],
  ```

  An unknown pipeline, an anchor that is missing or occurs twice, and a step the pipeline already runs stop the
  start with `preset/patch`. A patch for a pipeline that is also overridden or excluded changes nothing and is
  reported as `preset/patch-replaced`; when the override then leaves out a guard step the patch added, the usual
  `preset/override-drops-guard` follows. `presetModuleConfig()` and `presetAuthzPipelines()` do not see patches.
- `overrides` replaces the **fully composed** step list of a named preset pipeline — feature patches no
  longer apply to it, you own the whole list. Collection-derived names (`listNews`, `getProfile`, …)
  work here too. **A preset write pipeline has an atomic group**: `createPage`, `updatePage`,
  `deletePage` and their equivalents for every collection wrap the reference check, the content write,
  the revision and the reference/link index in `{ atomic: [...] }` — either all of them are stored or
  none is. `overrides` accepts the same shape, so an override keeps the group:

  ```ts
  overrides: {
    createPage: [
      "authn.requireUser",
      "authz.requireRole",
      "authz.require:pages.write",
      "authz.keepFields:pages",
      "validate.check:pages.body",
      "validate.sanitize:pages.body",
      "validate.check:pages.body",
      "validate.check:pages.seo",
      { atomic: ["references.check:pages", "content.complete:pages?status=published&initial=draft&origin=new", "content.create:pages", "revisions.record:pages", "references.index:pages", "links.extract:pages", "site.indexPath:pages"] },
      "site.announcePaths",
      "events.emit:page.created",
      "events.relay",
      "authz.fields:pages?shape=item",
    ],
  }
  ```

  This is the `createPage` the preset composes with the `references`, `links` and `revisions` features; start
  an override from the composed list of your own configuration, which `kestrel explain createPage` prints.

  An override of one of those pipelines that no longer wraps its `content.*` write is rejected when the
  preset composes, naming the pipeline — a flat override must not silently lose atomicity. The check is
  by collection, not by exact step: an override that writes with `content.set:pages` instead of
  `content.create:pages` still counts as keeping the group. The same protection covers the groups of
  `updateUser`, `deactivateUser` and `deleteUser` around `authn.updateUser`, `authn.deactivateUser` and
  `authn.deleteUser`, which keep two admins changing each other at the same time from removing the last
  admin. If you deliberately want no transaction,
  `exclude` the pipeline and define your own. Steps inside a group must declare `atomicSafe` in their
  `describe()`; every shipped step that belongs in one does, a step of your own does not by default.
  `delivery.*` is not a step of a page write pipeline at all any more — it runs in the `publishPage` and
  `unpublishPage` event pipelines the `delivery` feature registers, triggered by the events a write
  pipeline emits. `events.relay`, which delivers or reports those pipelines before the response, is
  deliberately outside every group: the database stays consistent, and the published artefact may lag
  only when the relay itself fails, which **Publish all** then repairs in the background.

  An override also owns the **guard steps** of the list, the steps that check the caller or the input:
  `authn.requireUser`, `authn.requireRecentAuth:`, `authz.require:`, `ratelimit.check:`, `mfa.check`, every
  `validate.*` and `sanitize.*` step, `references.check` and `references.guard`. An override that leaves out a
  guard step of the composed pipeline stops `definePreset()` with `preset/override-drops-guard`, once per step,
  naming the pipeline and the step: an override of `updateUser` without `authz.require:users.manage` would let
  every signed-in editor make themselves an admin, and one of `login` without `mfa.check` and `ratelimit.check:`
  would turn off the second factor and both login limits. The preset puts `authz.requireRole` after
  `authn.requireUser` in every override itself.

  The same holds for the **write companions** of a content write: `revisions.record` and `revisions.remove`,
  `content.trash` and `content.trashTranslation` (with the `trash` feature),
  `references.index` and `references.unindex`, `links.extract` and `links.unextract`. An override that leaves
  out one the preset put into the composed pipeline stops `definePreset()` with
  `preset/override-drops-write-companion`, once per step, naming the pipeline and the step: without
  `revisions.record:news`, a save through `updateNews` records no revision, and without
  `references.index:news` the reference index keeps the old references until someone rebuilds it. Keep the
  steps, or `exclude` the pipeline and define your own. A companion of a feature that is off is never asked
  for.
- `dropGuards` — per overridden pipeline, the guard steps its override replaces, each mapped to the step that
  takes its place: `dropGuards: { deletePage: { "authz.require:pages.delete": "authz.require:pages.manage" } }`.
  An entry excuses that step from `preset/override-drops-guard` only while the override runs the
  replacement and the replacement is a guard step itself; a dropped sanitize step (`validate.sanitize*`,
  `sanitize.*`) takes only another sanitize step. An entry for a pipeline without an override, or for a
  step the override keeps, has no effect and is reported under the same code. `mfa.check` and `ratelimit.check:`
  have no replacement: an override that drops them is reported whatever `dropGuards` says. A site without a second
  factor turns the `mfa` feature off; one whose sign-ins something in front of the server limits sets
  `unlimitedLogin: true`. The password-check limit of `changePassword` and `confirmPassword` stays in every preset.
- `unlimitedLogin: true` — something in front of the server limits sign-ins, such as the edge or a proxy.
  `login` and, with `mfa`, `setupSecondFactor` then run without `ratelimit.check:login`,
  `ratelimit.check:loginAccount` and `ratelimit.rememberDevice:loginAccount`, and `presetModuleConfig()` names both
  in the `unlimitedPublicWrites` of `kestrel-authz-roles`, which otherwise refuses to boot a public write that runs no
  rate limit first. Pass the same object to both: `definePreset({ …, ...changes })` and
  `presetModuleConfig({ …, pipelines: changes })` with `changes: PresetPipelineChanges`. The module
  `kestrel-ratelimit-memory` stays required for the password-check limit.
- `migrateOnRestore` — on by default: with the `migrations` and `revisions` features, every `restore<C>Revision`
  pipeline runs `migrations.upgrade:<c>` right after `revisions.restore:<c>`, so a revision recorded before a
  content migration is put back in the shape the migrations applied since then produce, instead of failing
  validation or storing an old shape (see `docs/migrations.md`, "Restoring an older revision"). `false` puts a
  revision back as it was recorded. `true` without both features makes `definePreset()` warn with
  `preset/migrate-on-restore-unused`.
- `audit` — `{ recordChanges?: boolean, recordTransferFailures?: boolean }`, both default off. `recordTransferFailures: true` adds the
  trigger `transfer.failed` → `auditFinishedTransfers` with the `audit` and `transfer` features; `presetModuleConfig({ audit })`
  refuses it, and without the `audit` feature it throws `preset/audit-transfer-failures-unused`. `recordChanges`: `true` composes the pipelines `auditContentDeletions`,
  `auditMediaDeletions`, `auditSettings`, `auditRedirects`, `auditRestore` and `auditMigrations` with the
  triggers of the `audit` feature table (§4), makes `setRedirects`, `removeAutoRedirect` and `replicationRestore` emit
  `redirects.updated`, `redirects.autoRemoved` and `replication.restorePrepared`, and `updateUser` emit `user.updated`
  with the step result so the entry names the roles. Off, the preset composes none of this and the audit log holds
  what it held before the option existed; with `delivery`, `setRedirects` and `removeAutoRedirect` emit
  `redirects.updated` and `redirects.autoRemoved` either way, for `requeueRedirectCoverage` (§4). The option lives only here; `presetModuleConfig({ audit })` refuses it. `true`
  without the `audit` feature throws `preset/audit-changes-unused`, a value that is not a boolean or any other key
  under `audit` throws `preset/audit-option`. Every stored entry is also written as an `audit` info line to the
  process output, which neither the anonymisation of a deleted user nor `retentionDays` reaches; with the option on it
  carries the acting account, the ids of what was deleted and the roles an account got, and a restore entry survives
  only there. The recording ties accounts to deletions and changes: clear it with the employee representation, where
  one exists, before switching it on.
- `lastWriteWins` — the collections, single documents by their name and the base's `settings` and `redirects` among
  them, and `media` for the texts of files, whose writes may go without the stored version. Every other `content.set:`, `content.update:`,
  `content.removeTranslation:` and `content.markTranslationCurrent:` step of a pipeline served over HTTP, and run by no event or schedule, runs as
  `<step>?expectedUpdatedAt=required`: a request without `?expectedUpdatedAt=` is refused with `400 VALIDATION` naming
  `$.expectedUpdatedAt`, and one whose value is not the stored `updatedAt` with `409 CONFLICT` (`reason: "stale"`), so
  a save never silently replaces what another editor saved meanwhile. The admin always sends it, `0` for a single
  document never stored. A listed collection keeps the plain step, and the last write wins. An override written by
  hand writes `requirePrecondition("content.update:news")` (from `#kestrel/pipelines`) for the same step; a name no
  pipeline writes is reported as `preset/last-write-wins-unknown`. For files the preset puts `media.expectTexts`
  before `media.update`: a request that carries `alt`, `title` or `description` needs `?expectedUpdatedAt=` as well,
  while a new name, folder or origin of the file goes without. It puts `images.expectFraming` before
  `images.setFraming`: every change of a focus or crop needs the parameter. An override of `updateMedia` or
  `setMediaFraming` written by hand runs the same step; with `media` in `lastWriteWins` the preset leaves both out.
  A delete needs no version and compares one that is sent: `delete<Name>` runs `content.expect:<name>?optional` first in its
  atomic group, for a collection in `lastWriteWins` too, so `DELETE /<name>/:id?expectedUpdatedAt=` for an entry saved
  meanwhile is answered `409 CONFLICT` (`reason: "stale"`) and deletes nothing. The admin sends the version with every
  delete, a script that sends none deletes as before. An override of `delete<Name>` written by hand puts the same step
  before `content.remove:<name>`; without it the delete ignores the version.
- `exclude` removes a preset pipeline **and** its trigger(s) — same for collection-derived names.
- Keep `overrides`, `dropGuards` and `exclude` in one `PresetPipelineChanges` object that `presetModuleConfig({ pipelines
  })` gets too (§3): the anonymous field grants follow which public reads survive them (§4, "What a visitor
  without a session receives").
- `schedules` changes a cron pipeline's schedule.
- `exportDir` — media/image export directory (default `<KESTREL_APP_ROOT>/data/export`; `KESTREL_APP_ROOT` is the app root in dev and the environment variable or process cwd of a production server).
- `homeSlug` — the slug resolved at `/`. Default: the `routes.pages.home` of the `site-default` entry in
  `modules`, which `presetModuleConfig({ homeSlug })` sets, else `"home"`. A value that differs from that entry
  throws `preset/home-slug`.
- `singlesWithFallback` — the single collections, `settings` among them, whose public read (`get<Name>`,
  `getSettings`) runs with `?fallback=true`: where a further language holds `null`, it answers the default
  language's content ("Emptied texts", §5). Editor reads (`getAny<Name>`, `getAnySettings`) and exports never do.
  Not set or `[]`, a text never entered stays empty. It throws `preset/single-fallback` for a name that is no
  collection (`settings` too, where `collections` does not hold it), a list collection, `redirects`, a single with a
  workflow (its public read is filtered by the publication state, and a filtered read takes no fallback) and a single
  whose public read `exclude` removes. An `overrides` entry replaces the read, with or without the option. A settings
  text read with fallback names its language in `_locales`; `useSiteSettings` gives it as `titleLocale` and
  `navigationLocale`, and a layout of your own sets `lang` where it differs from the page's language.

An unknown name in `overrides`, `exclude` or `schedules` throws, as does a name in both `overrides` and
`exclude`, or both `exclude` and `schedules`.

### Step names are checked at compile time

`definePreset<C, S extends string = PresetStep>(options: PresetOptions<C, S>)` types `overrides` as
`Partial<Record<PresetPipelineName<C>, readonly S[]>>`. `PresetStep` (exported from `#kestrel/pipelines`)
is the union of every step name any preset module can register; a misspelled step in an `overrides` list
(`"authn.requireUsr"` instead of `"authn.requireUser"`) fails `nuxt typecheck`, not just at boot. If your
own pipelines or overrides reference steps from a module you added yourself (outside the preset's
`moduleRegistry`), widen the type parameter explicitly: `definePreset<typeof contentTypes, PresetStep |
"my-module.myStep">({ … })` — include `PresetStep` in the union yourself, so the preset's own step names
stay checked alongside your addition.

### Errors and warnings

- A feature in `features` whose module is missing from `modules` → throws.
- `redirects` enabled without a `validate-jsonschema` module carrying the `redirects.rules` schema key →
  throws (use `presetSchemas({ features, collections })`, see §5, so this can't happen).
- A module present in `modules` whose feature is **not** enabled → `preset/module-without-feature`, a
  warning, not an error — you may use the module with pipelines of your own instead of the preset's.
- An inline schema `<collection>.<field>` in the `validate-jsonschema` entry, for a field of `collections`, that a
  write pipeline of the collection (`create<Name>`, `update<Name>`, `set<Name>`) never runs
  `validate.check:<collection>.<field>` for → `preset/unchecked-field-schema`, throws, naming the field and the
  pipeline, and `kestrel check` reports it as an error: the field would be saved without its schema. The usual cause is `fieldTypes` given to `presetModuleConfig()` but not to
  `definePreset()`; pass both the same map, or run the step in an override. An excluded pipeline is skipped, and so
  is an override that drops the composed step, which `preset/override-drops-guard` reports.
- An `overrides` entry that drops the atomic group of a preset write pipeline → throws, naming the
  pipeline and the `content.*` step whose group it removed (see the `overrides` bullet above).
- An `overrides` entry that keeps `events.relay` but places it before the entry carrying the pipeline's
  own `events.emit:` step → throws, naming the pipeline.
- An `overrides` entry that drops a guard step of the composed pipeline, without a `dropGuards` replacement it
  runs, or a `dropGuards` entry that has no effect → throws `preset/override-drops-guard`, naming the pipeline and
  the step (see the `overrides` bullet above).
- An `overrides` entry that drops a write companion of the composed pipeline (`revisions.record`,
  `revisions.remove`, `references.index`, `references.unindex`, `links.extract`, `links.unextract`) → throws
  `preset/override-drops-write-companion`, naming the pipeline and the step.
- A pipeline of the composed preset, an override and a patch included, that runs `site.resolve`, `site.resolveLinks`,
  `site.route`, `content.get` or `content.list` for `pages` or a mounted collection with `fallback=true` and without
  `authn.requireUser` before it, or a `delivery-static` with `fallback: true` →
  throws `preset/page-fallback`, naming the pipeline and the step: a page holds only the values of its own language
  ("Untranslated pages", §2). The server refuses to start, and `kestrel check` reports the same code, for such a step in a
  pipeline of your own that an HTTP trigger reaches. `fallback` of a data file (§8.5) and `singlesWithFallback` are not concerned.
- A list with `kestrel-persistence-sqlite` in which no entry was built by `presetModuleConfig()` →
  `preset/hand-written-modules`, a warning (§3, "What the builder expands to"). A list without that module is not
  judged.
- A module list without `kestrel-ratelimit-memory` → throws `preset/missing-ratelimit`; `presetModuleConfig()`
  always adds it.
- A pipeline served over HTTP, an override included, that runs `content.set:`, `content.update:`,
  `content.removeTranslation:` or `content.markTranslationCurrent:` without `?expectedUpdatedAt=required` for a collection not in `lastWriteWins` →
  throws `preset/write-without-precondition`, naming the pipeline and the step. The same goes for `media.update`
  without `media.expectTexts` before it, and for `images.setFraming` without `images.expectFraming`, unless
  `lastWriteWins` lists `media`. A `lastWriteWins` entry that names
  a collection no pipeline writes → throws `preset/last-write-wins-unknown`.
- A `ref` to a collection whose `collectionsUi.<collection>.fieldOverrides` entry sets `relation.many: true` → throws
  `preset/relation-many`, naming the collection and the field: a collection field stores one id. Remove `many`; a list
  works as a block prop or in a repeater row.
- A collection field that `fieldOverrides` shows as `type: "relation"` although the model is no `ref` to a
  collection (`json`, `text`, `ref` to `media`) → throws `preset/relation-without-reference`, naming the collection
  and the field: the relation would have no target. A custom field type counts by its `storage`. Declare the field
  as a `ref`, or remove `type` and `relation` from the override. A `ref` without `to` shown that way throws
  `preset/relation-without-target`: set `to` on the model field.
- Bounds in `fieldOverrides`, also of a field in the rows of a repeater, that exclude each other → throws
  `preset/field-bounds-conflict`, naming the collection, the field and the values: a `min` above `max`, a `minLength` above
  `maxLength`, `integer: true` next to `decimals` above 0, or `decimals` that is no whole number from 0 to 100.
- `relation` settings on a field that is no `ref` to a collection and is not shown as a relation →
  `preset/relation-settings-unused`, a warning: they have no effect. Remove them.
- A field that holds files or entries in a column the reference index does not read, such as a `text` field shown as `media`
  → `preset/reference-not-indexed`, a warning where the `references` feature is on: what the field uses can be deleted. See
  "Field bounds and media types".
- `migrateOnRestore: true` set without the `migrations` or the `revisions` feature → `preset/migrate-on-restore-unused`,
  a warning; no restore pipeline runs `migrations.upgrade`.
- `audit: { recordChanges: true }` set without the `audit` feature → throws `preset/audit-changes-unused`; a value
  that is not a boolean, or a key other than `recordChanges` and `recordTransferFailures`, → throws `preset/audit-option`.
- `audit: { recordTransferFailures: true }` set without the `audit` feature → throws `preset/audit-transfer-failures-unused`.
- A public read of a block collection (§5, "Hidden blocks") that an `overrides` entry leaves without its
  `site.omitHiddenBlocks` step → `preset/hidden-blocks-delivered`, a warning naming the pipeline; it delivers
  the blocks editors hid, and the editor no longer offers hiding there. kestrel-web 5 refuses it.
- A read the editor loads a block collection from (`listAll<Name>`, `readAny<Name>`, the revision reads,
  `getAny<Name>`) that runs `site.omitHiddenBlocks` → throws, naming the pipeline: saving would delete every hidden block.
- An `overrides` entry for `getSettings` or `get<Name>` of a single that adds a step of its own while `getAny<Name>` has no
  entry → `preset/editor-read-not-overridden`, a warning naming the step: the editor and an export read `getAny<Name>`, so
  they get what the override leaves out. Override `getAny<Name>` as well, without the step when it is meant for visitors only.
- A single collection or the settings whose `getAny<Name>` the `exclude` of the `pipelines` option removes →
  `preset/editor-read-missing`, a warning: the editor could only load what the public `get<Name>` gives visitors, and a
  save would delete the rest, so the admin opens it view only for every role, admins included.
- A public read of a collection with a `json` field that an `overrides` entry leaves without its
  `content.dropUndeclared:<collection>` step (§5, "Content the site no longer declares") →
  `preset/undeclared-content-delivered`, a warning naming the pipeline.
- A read the editor loads a collection from that runs `content.dropUndeclared` → throws
  `preset/undeclared-content-editor-read`, naming the pipeline: a save would delete what the step leaves out, and nobody
  would be asked.
- A `delivery-static` type of a block collection without `omitHiddenBlocks` for its block fields →
  `preset/hidden-blocks-static`, a warning.
- A collection that sets `hiddenBlocks: true` in `collectionsUi` while the body schema in the `validate-jsonschema`
  entry declares no `hidden` property → `preset/hidden-blocks-schema`, a warning.

`checkPreset()` also returns `notes`, which `definePreset()` prints with `console.info` when the server starts:
`preset/hidden-blocks-own-schema` for a collection with its own body schema that has not set `hiddenBlocks: true`
(§5, "Hidden blocks"). It says why the editor offers no hiding there; `kestrel check` does not list it.

**What the server says at start.** The warnings above, those of `presetModuleConfig()` and of the config helpers
(a fallback key or password outside production, `robots.policy` or `NUXT_PUBLIC_SITE_URL` not set), a collection of
data files that `shared/data.ts` does not name, a write of a pipeline of your own that no `content.complete` stands
before, and a `siteUrl` of `delivery-static` that differs from `NUXT_PUBLIC_SITE_URL` are boot warnings: the server
logs each once with the fix as `hint`, still starts, and lists them under Insights and in
`GET /admin/insights/manifest` as `host-warning` with their `check`. `kestrel check` reports them as warnings (§7),
so `kestrel check --fail-on warning` fails on each, with one exception: it does not compare the two site URLs, which
only the running server knows. `kestrel upgrade check` reports none of them. Where the check asks for a secret such as
`KESTREL_ADMIN_PASSWORD_HASH`, give it a well-formed throwaway hash, never the production one: a placeholder fails
with `invalid_format`, and `.env` is not read. When the start fails before the boot, the log carries them, except when
`presetModuleConfig()` itself throws: then the log has its error alone. `definePreset()` and `presetModuleConfig()` print nothing for them themselves; a `definePreset()`
that throws first prints all of them that were kept until then, with their fix, with `console.warn`.

### Consumer-side prerequisites the preset cannot check

- `redirects` needs a `redirects` content type in your content model (`shared/model.ts`).
- `images` needs the `images.read`/`images.write`/`images.manage` permissions granted in your roles.
- The rate limits need the `login`, `loginAccount` and `passwordCheck` buckets configured in the
  `kestrel-ratelimit-memory` module config — `presetModuleConfig()` (§3) supplies them unless you override
  them. A hand-written entry that leaves one out boots with the layer's default for it, and one whose
  `loginAccount` has no `field` or no `knownDevices`, or which has no `deviceCookies`, boots with the layer's
  defaults for those; the default `field` is the `identifier` authn-multi logs in by.
- Every collection needs its `<name>.read`/`write`/`manage` permissions (`<name>.read`/`write`
  only for a `single` type) granted in your roles config, the same way the `editor` example grants `pages.read`,
  `pages.write` and `pages.manage`, plus `<name>.delete` for a role that may delete entries for good — including
  the `anonymous` role: public reads on a new collection 403 until `<name>.read` is granted there too,
  alongside `pages.read`/`settings.read`/`media.read` (a production deployment's `authz-roles` config is
  a worked example of this, same as `playground/kestrel.config.ts`'s). Once granted, they answer the
  fields `anonymousFields` derives for the collection (§4, "What a visitor without a session receives").

## 5. Define your blocks

One `.vue` file per block under `app/blocks/`, and nothing else — no `index.ts`, no `definitions.ts`,
no schema script. The component's `defineProps` **is** the block schema:

```vue
<!-- app/blocks/Hero.vue -->
<script setup lang="ts">
const props = defineProps({
  heading: textField({ required: true, label: { en: "Heading", de: "Überschrift" } }),
  image: mediaField({ accept: "image" }),
  cta: linkField(),
});
defineBlock({ label: "Hero", slots: ["default"], icon: "image" });
</script>

<template>
  <section>
    <h1 v-if="heading">{{ heading }}</h1>
    <slot />
  </section>
</template>
```

The build scans every layer's `app/blocks/*.vue` (yours first, so a same-named file shadows one a layer
ships), extracts the definitions and exposes them as `#kestrel/blocks` (`blockDefinitions` +
`blockComponents`). The scan reads `app/blocks/` flat: a `.vue` file in a subfolder is no block, and the build warns
about each one with its path. `layers/admin` renders them in the page-builder editor and its in-app preview,
`layers/public` renders the same tree for real page delivery. Adding, renaming or deleting a file is all
it takes; the dev server picks the change up on save. See `playground/app/blocks/` for a working
`hero` / `prose` / `columns` set. An editor can copy a selected block (with its slots/children) to the
system clipboard and paste it back on the same or another page — see **Page builder** in
`docs/architecture.md` for the clipboard format.

An editor can also give a block instance an alias, a name only the admin shows, to find it again through
the block picker's search; the block tree shows it under the block's type. An alias names one block: duplicating a block does not copy it, and
a pasted block keeps its alias unless the page already has it; a message names every alias that was left out. Aliases are stored in the collection's `blockAliases` field (`{ type: "json" }`,
not localized), which `presetModuleConfig()` adds for every `editor: "blocks"` collection with a `body`. With
a hand-written module list, declare `blockAliases: { type: "json" }` in the content type to turn aliases on,
and leave it out of `roles.anonymousFields`. Without the field the editor offers no aliases.

Where the collection allows it (`blocks.hideable`, see "Hidden blocks" in §5), an editor can hide a block from
visitors and show it again: with **Hide** / **Show** in the block's "More actions" menu in the block tree, or with the
**Visible on website** switch above the block's fields, both only with the right to change the content. A block that
is hidden where the collection does not allow hiding, because it was pasted there or the collection stopped allowing
it, still offers **Show** and the switch, but cannot be hidden again; pasting it says so. The tree
marks a hidden block with a struck-through eye named "Hidden" and the word "Off"; the blocks inside it are shown
dimmed and are named "hidden with its parent block" for a screen reader. Hiding or showing is announced to screen readers and is one undo step. The preview next to the
editor shows a hidden block with its pictures and videos dimmed, outlined dashed and labelled "Hidden"; the preview tab shows the page as a visitor
sees it, without the hidden blocks, and says above it how many it leaves out, whatever `previewBanner` is set to. A
duplicated or pasted block, a
duplicated entry and a copy from another language keep every block hidden that was hidden. The revision history names
the blocks hidden or shown in the editor, and the restore confirmation lists the blocks a restore makes visible or
hides. The switch carries the note that hidden is not confidential: the block stays in the saved content, in earlier
versions and in exports, and media it uses stay reachable at their address.

**Block name** = the kebab-cased file name: `Hero.vue` → `hero`, `BoxedContainer.vue` → `boxed-container`.

**Rendering helpers** (auto-imported as well): `resolveRichtextLinks(html, (collection, id) => href)` turns the
editor's internal link scheme into real hrefs, and
`<KestrelRichtext :html="…" />` replaces a link to something deleted or unpublished by its text, sanitizes the result SSR-safe through
`useSanitizedHtml` and renders it inside one `<div>`, which takes the `class` you give the component. Blocks do not import from `#kestrel-admin/*`; that alias is the
admin layer's own entry, but what it exports is part of the versioned surface: removing or changing what it exports
needs a new major and is listed under Breaking.

**Field factories** (auto-imported, no import statement needed):

| factory | value | notable options |
|---|---|---|
| `textField` | `string` | `minLength`, `maxLength` (checked by the server; an empty text passes `minLength`), `multiline` |
| `richtextField` | `string` (HTML) | `headings`, `formats` (see below) |
| `slugField` | `string` | `from`, `prefix` |
| `numberField` | `number` | `min`, `max`, `integer` (default `true`, unless `decimals` is set), `decimals` (the most decimal places) – all checked by the server –, `unit`, `units` |
| `booleanField` | `boolean` | — |
| `datetimeField` | `number` (ms epoch) | `precision` (`"date"`, `"datetime"` default), `zoneField` |
| `timeField` | `string` (`"HH:mm"`) | `step` (minutes) |
| `timeZoneField` | `string` (IANA name) | — |
| `dateRangeField` | `{ from, to }`: ms epoch, or `"HH:mm"` with `mode: "time"`; `null` for an open end | `mode` (`"datetime"` default, `"date"`, `"time"`), `fromLabel`, `toLabel` |
| `choiceField` | `string` / `string[]` | `choices` (required), `multiple`, `min` and `max` (with `multiple`: the fewest and the most choices, checked by the server), `display`, `sortable` (with `multiple`, instead of `display`) |
| `linkField` | `LinkValue` | `types`, `collections` |
| `mediaField` | media id `string` / `string[]` | `accept` (`"any"`, `"image"` or media types such as `["video/*"]`; the server checks it), `multiple` (the editor sets the order of the files), `min` and `max` (with `multiple`: the fewest and the most files, checked by the server) |
| `relationField` | record id `string` / `string[]` | `collection` (required), `many`, `min` and `max` with `many` (checked by the server), `labelField` |
| `jsonField` | anything | — |
| `repeaterField` | `Record<string, unknown>[]` | `fields` (nested factories), `fieldLayout`, `min`, `max` (checked by the server) |

**Row and file limits.** `min` and `max` of a `repeaterField`, of a `mediaField({ multiple: true })`, of a
`choiceField({ multiple: true })` and of a `relationField({ many: true })` are part of the block schema and of the
collection field's schema, so a write through the API, an import and the restore of a version with a list outside them are
refused naming the field; an entry from the trash comes back with the list as it was stored (see "Field bounds and media
types" below). `min` never refuses an empty list, which only `required` does. In the editor, a list with a `max` shows "n of max" and, at the limit, a reason, and blocks adding (the add
button stays focusable and names the reason; insert and duplicate are hidden; a library pick or upload past the
limit keeps as many files as fit and says how many were free). Content stored above `max` stays readable and is delivered: the field names the
excess, the block tree marks the block, and a notice above the editor links to each place until the list is back within the limit. A write that carries the field must meet the bound: the editor refuses it before the request when the field of the collection was changed, when the blocks were changed and a block holds a list above its `max`, and always when the entry is created or a single document is saved; a change to other fields, and a status change, are saved. A multiple choice and a relation with `many` stop offering further values at `max` and count "n of max". A `min` or `max` that is no positive whole number is ignored, and a `min` above
`max` stops the start (`preset/field-bounds-conflict`) or the build of the block.

**Text limits.** A `textField` with `maxLength` shows how many characters it holds. The input takes any length: a longer
text, typed or pasted, stays in the field, the counter changes its colour, the field names both numbers, and a save that
sends the field is refused until the text fits. Stored text above the limit is in the notice above the editor, like a
list above its `max`.

**Whole numbers and decimal places.** A `numberField`, and a number field of a collection, takes whole numbers only.
`decimals: 2` allows up to two decimal places, `integer: false` any fraction; `decimals: 0` means whole numbers.
The server refuses a number with more places and never rounds it. `integer: true` next to `decimals` above 0, `decimals`
that is no whole number from 0 to 100 and a `min` above `max` stop the start or the build of the block, naming the field.

**Limiting the rich text editor.** Without options a `richtextField` offers the paragraph, H1 to H6 and every
format. `headings` lists the heading levels the editor offers (`[2, 3, 4]`; `[]` leaves only the paragraph and drops
the block type menu). `formats` lists what else it offers: `bold`, `italic`, `underline`, `strike`, `code`,
`highlight`, `subscript`, `superscript`, `link` (the external and the internal link button together),
`bulletList`, `orderedList`, `blockquote`, `codeBlock` and `horizontalRule`; `formats: []` offers none of them. A
collection field of the storage type `richtext` takes the same two options through
`fieldOverrides.<field>.options` in `collectionsUi`. An unknown format or heading level (a typo such as `'Bold'`) stops the start
(collection field) or the build of the block, with the field and the entry named; `RICHTEXT_FORMATS` lists the valid formats. The editor also refuses what the set leaves out: of a pasted heading or
list only the text stays, and the field says so. That applies to stored content as well. The editor drops every element the set does not allow when
it loads a value, so a field that already holds an H1 loses it (it becomes a paragraph) the next time the field
is saved after you limit it. The limit is the editor's only; the backend still accepts any HTML its allowlist
allows. The editor has no alignment buttons or shortcuts: the sanitizer removes the inline style an alignment is
stored in. An alignment that is stored already goes with the next save that sends the text, after the notices and the
question for content that is not allowed (see below). The starter project of `create-kestrel` limits its Prose block to
`headings: [2, 3, 4]` and bold, italic, lists, links and quotes, so editors do not add a second H1 below the page's own.

**Pasting into rich text.** Pasted plain text gives the same document as the same text typed: a line break starts a
new paragraph (or list item), empty lines and all spaces stay. The shortcuts for typing are not applied, neither in
pasted text nor in pasted HTML: `# Title`, `- item`, `3. item` and `**word**` stay as they are; a web address becomes
a link where the field offers links. Pasted HTML keeps its paragraphs and the formats the field offers, also bold, italic, underline
and strikethrough of cells copied in a spreadsheet, and runs of spaces count as one, as in every HTML page. A pasted
table becomes one paragraph per row with ` | ` between the cells, for example `Monday | 9 to 5`; an empty cell keeps its
place. A picture, an embedded video or map and a file cannot stand in rich text and are left out, dropped with the mouse
as well as pasted. A note at the field names what was left out, that a table was converted, which links have an address
the website refuses, and which headings, lists, quotes, code blocks or links the field does not offer; it goes away with
the next change of the text. Missing colours, fonts, sizes, alignment, bold or italic, comments and scripts are not mentioned. Text
copied in the editor has one line per paragraph as plain text.

**Stored rich text the editor cannot keep.** The server stores more HTML than the editor can edit, such as tables and
pictures that came with an import, through the API or from an earlier version. The editor opens a table as one paragraph
per row and leaves a picture out; what is stored stays as it is until the text itself is changed and saved, also while
other fields of the entry are saved. A notice at the field says what would go: how many pictures, with their alternative
texts and the address each one links to, how many tables and anchors (elements with an `id`), the words and the address
of links the website refuses, unless their words were given another address since, and the formatting: formats the field
does not offer or cannot have in that place, such as a heading in a list, small print, definition lists, captions, and
`lang`, `dir` and `class` attributes where the editor drops them.
The words stay. The first save or publication that would remove any of it asks once and names every place, also in a
copy of a block or row that was deleted since; undoing the change to the text keeps it. The question says that the
previous version can be restored only when the newest version holds it, `revisions.keep` is high enough for it to
outlive the save (at least 2, for publishing 3; a published or named version always stays) and the person has the right
to restore versions. For a working copy, which has no versions, it points to the published version only while that still
holds the content. The version history shows the text as it was stored and names the pictures, tables, anchors and
formats that went.

**Stored rich text with content that is not allowed.** A text stored before the server cleaned it, or past its checks,
can hold a script, an embedded frame, an alignment or another element or attribute the website does not take. Such an entry opens as
usual. The server takes these parts out with every save that sends the text, also when nobody changed it: a save of the
blocks sends all blocks, and a save of a repeater all its rows. The admin says so first. A notice at the top of the
entry names every such text with its place and leads there, and the notice at the field names what goes: scripts,
embedded content with its address, alignment and other styling, links and pictures whose address is not allowed, the names
of other elements and attributes, and text after a tag that is never closed.
The first save or publication that sends such a text asks once and names what goes; a save of other fields does not touch
it and does not ask. The question says that the previous version cannot be restored, because a restored version is
cleaned as well. After the save the admin names what went in the same words. Content that is needed belongs in a block of
its own, which builds the HTML from its fields. `kestrel upgrade data` lists the stored texts beforehand. The notices do
not cover places that only a body schema of your own marks as HTML. A duplicate and a restored version are cleaned without
a question, since the original stays. An entry restored from the trash is cleaned without a question as well, and there no
original stays: the admin only names afterwards what went.

**Stored values without a field.** Renaming or removing a field of a block, a field of a repeater row, a slot or a
member of a declared field type leaves its stored values without a field. The server refuses a write that carries
them, so a save takes them out; the admin says so first. It finds them with the schemas the server checks a write
with, so this also covers a member a link, a date range or a block itself does not know. A notice at the top of the
entry names every such value with its place and leads there, and a notice at the block, the row or the field shows the
whole value as text, to copy it into another field, with a button that removes it. Where the value refers to a file,
the notice and the question before a save name the file; where it refers to an entry, they name its kind and title, and
the copy button copies the title. The admin looks the entry up with `GET /admin/<name>?id[in]=…` in every collection of
entries the account may list, and says that nothing was found only when each of them answered. An account that may not
read the files or one of these collections is never told that nothing was found. Who cannot change the entry sees
the value there and why it has no field, and nothing to do about it. Every save or publication that deletes such a
value asks first and names each one, also one that was removed by hand, went with its block or holds nothing. A yes
covers the values it named and this one save: where something else is stored by then, or a save failed, the next one asks
again. Where the save takes something out of texts too, that is a question of its own, asked before. A save that does not
send the value neither touches it nor asks: that is a save of other fields, unless every save sends the whole entry, as it
does in a single collection and on a published page with working copies. The comparison of versions does not count such
values as a difference, and a restored version keeps its own. After a restore, from the versions or from the trash, the
admin names what came back without a field. It is still stored and goes with the next save that sends it, after the
question above; a file used only there does not count as used, so it can be deleted.

A block whose type is gone keeps its content and is left out of the public page. While it is there, the structure
marks it, and a save that sends the blocks stops before anything is written, says which block has to go and leads to
the notice that names it. Other fields can be saved, but not where every save sends the whole entry: there the block
has to go first. A copy of an entry leaves all of this out and names it. To keep the values, move them with a
migration before the change goes live, see `docs/migrations.md`.

**Dates and the site time zone.** A `datetimeField` value, like a collection field of the storage type `date`, is
a point in time in milliseconds since the epoch. Editors enter it and visitors read it in the site time zone, the
IANA name in `runtimeConfig.public.kestrelTimeZone` (`NUXT_PUBLIC_KESTREL_TIME_ZONE`), such as `"Europe/Berlin"`:
the admin turns the date `2026-12-01` into midnight of that day in that zone and shows a stored value the same way
back. Set the zone in `nuxt.config.ts`, since it is the same in every environment; `create-kestrel` writes it there. A name the server does not know stops the start,
naming the key, the variable and the value. So does a missing zone while any collection field or block prop reads
dates in it: a `date` storage type, a `datetimeField` of any precision, a `dateRangeField` in mode `datetime` or
`date`, also inside a repeater; the message names those fields. A range of times (`mode: "time"`) needs no zone, and
neither does a date field whose `zoneField` names a required time zone field (below). A form with date fields that
read the site zone names it once above its fields.

**Time of day.** `timeField()` (or a collection field `{ type: "time" }`) holds a time of day as the text `"HH:mm"`
(`"09:30"`, `"00:00"` to `"23:59"`), without a date and without a zone, stored as `text`. `step` (minutes, default 30)
sets the spacing of the times the field offers; a time typed in between is kept. An invalid text is refused by the
block schema, and for a collection field by the backend's schema check (`kestrel-validate-jsonschema`), on a write
through the API or an import as well; the admin names it on the field. Render it with `formatFieldTime(value,
locale, options?)` (auto-imported), which writes the text in the locale's clock (`13:30`, `1:30 PM`) and gives `""` for
anything that is not an `HH:mm` text. The stored text has no zone, so the format needs none.

**Time zone of a date.** `timeZoneField()` (or `{ type: "timeZone" }` in the model) holds the IANA name of a zone
(`"Europe/Berlin"`) as `text`; an unknown name, an offset such as `"+02:00"` and an empty text are refused, by the
block schema and, for a collection field, by the `timezone` format of `kestrel-validate-jsonschema`. The editor picks the zone from a searchable list grouped by region, each entry with its current offset.
A `datetimeField` or `dateRangeField` (not mode `time`) names such a field of the same collection, block or
repeater row with `zoneField`:

```ts
// a block
starts: datetimeField({ zoneField: "zone" }),
zone: timeZoneField({ required: true }),
// a collection: field overrides in collectionsUi
events: { …, fieldOverrides: { starts: { options: { zoneField: "zone" } } } },
```

The date field then reads and writes in the zone of that field instead of the site zone, and the zone field does not
appear as a field of its own: the zone picker sits under the date. The stored value stays milliseconds since the
epoch. A zone field that holds no value means the site zone, so the date field counts as covered, and the server
starts without a site zone, only when the zone field is `required`. Changing the zone keeps the wall-clock time the editor
sees and moves the instant: 18:00 in Berlin becomes 18:00 in Tokyo, which is a different point in time. A required zone
field that is still empty disables its date field and names the reason; a zone this browser does not know is shown with a
notice and leaves the date field read-only until another zone is chosen. Render the value in the zone with
`formatFieldDate(ms, locale, precision, options, zone ?? undefined)`; an empty zone formats in the site zone.

A `zoneField` that names a field that does not exist, is no `timeZone` field, differs from the date field in
`localized`, or is set on a range in mode `time` stops the build of the block (`zone-field-missing`, `zone-field-type`,
`zone-field-localized-mismatch`, `zone-field-mode`) or, for a collection field, the start; `kestrel check` reports it
with the same code.

Render such a value with `formatFieldDate(ms, locale, precision?, options?, timeZone?)` (auto-imported): it formats
with `Intl.DateTimeFormat` in the site time zone, so the server render, a static export and the browser show the
same day and time, whatever zone the process runs in. `precision` (`"date"` or `"datetime"`, default
`"datetime"`) picks a medium date or a medium date with a short time (a time of day without a date is a `timeField`, formatted by `formatFieldTime`); `options` replace that format, and the time zone stays the
site's. `timeZone` names the zone in place of the runtime config, for a caller outside a Nuxt app context, such as a
server route or a script, where `useRuntimeConfig()` of the app is not available. A value that is not a finite
number gives `""`, and without a site time zone it formats in UTC. `siteTimeZone()` reads the setting as `{ state: "unset" }`, `{ state: "set", name }` or
`{ state: "unknown", name }`.

**Date ranges.** A `dateRangeField` (or a collection field `{ type: "dateRange" }`) holds a range as `{ from, to }`,
`null` for an end that is open; a new field starts at `{ from: null, to: null }`. Editors enter it as two fields, From
and To. `mode` says what the ends are:

- `"datetime"` (default): two points in time in milliseconds since the epoch, entered in the site time zone. Both
  fields share one calendar with a time.
- `"date"`: whole days, entered with the shared calendar. From is stored as the start of its day and To as the last
  millisecond of its day, both in the site time zone, so a range of one day runs from 00:00 to 23:59:59.999.
- `"time"`: two times of day such as opening hours, stored as `"HH:mm"` texts without a date and without a time
  zone, entered as two time fields without a calendar. Both lie on one day: a span across midnight (22:00 to
  02:00) is not a value of this mode.

`fromLabel` and `toLabel` (a string or a `{ locale: string }` map) replace the default labels "From" and "To". A
required range needs both ends. In every mode To must not lie before From: the admin names such a To on the field and
does not save it, in a collection form and in a block alike. The schema carries the keyword `x-kestrel-ascending`,
with which a `kestrel-validate-jsonschema` that knows it (kestrel 7) refuses such a range on the backend too; kestrel
6 ignores the keyword, so there only the admin checks the order. The schema also checks the shape of the mode and, for
a required field, both ends. A collection field takes the options through `fieldOverrides.<field>.options`, and the backend
reads the mode from there too, so pass the same `collectionsUi` to `definePreset()` and to `presetModuleConfig()` or,
in a hand-written module list, to `presetSchemas({ features, collections, collectionsUi, fieldTypes })`. When they
differ, `definePreset()` throws `preset/date-range-schema` at boot. The server also refuses to start while the schema
checks another mode than the `shared/collections-ui` it serves, and `kestrel check` reports that as
`date-range-schema`:

```ts
// shared/model.ts
events: { kind: "multi", fields: { title: { type: "text", required: true }, period: { type: "dateRange" } } },
// collectionsUi
events: { …, fieldOverrides: { period: { options: { mode: "date", fromLabel: { en: "Opens", de: "Öffnet" } } } } },
```

Render it with `formatFieldDateRange(value, locale, mode?, options?, timeZone?)`, which works like
`formatFieldDate` and writes both ends as one range (`24–28 Nov 2026`), an open end as a dash (`24 Nov 2026 –`); pass
the field's mode as the third argument. In mode `"time"` it writes the stored times as they are (`09:00–17:30`),
without converting them to any zone. A value without a readable end gives `""`.

Set the zone before editors enter dates; with date fields the server does not start without it. Setting or changing
it on an existing project changes how stored values are shown and saved back: a
date-only value an editor entered in another zone can show one day off, and a time-only value is off by the
difference between the two zones. Nothing converts them; check and re-enter such values after setting the zone.

A browser whose time-zone data does not know the configured name shows a warning above the form, and its date
fields show no value and take no input; `formatFieldDate` then formats in UTC and logs the name once with
`console.error`.

**Schedules and the site time zone.** The cron triggers, those of the preset and your own, are read in the site time zone, and in the time zone of the server
while none is set. A `cron: { timezone: "…" }` in `kestrel.config.ts` wins over the site zone. A time in the hour the
zone skips for daylight saving time does not run that day, and a time in the hour it repeats runs twice. The daily
runs of the preset lie between 04:00 and 04:59, which no zone skips or repeats; several zones, among them
`Europe/Athens` and `Europe/Helsinki`, change their clocks at 03:00. The system view of the triggers names
the zone. The site zone is an IANA name; the server does not start with a fixed offset such as `+01:00`.

Every factory also takes `required`, `unique`, `label` (a string or a `{ locale: string }` map),
`default` and `condition`. `field("myType", { … })` declares a prop of a type of your own — declare
that type once in `shared/field-types.ts` and it validates here and on a collection field alike:
[`docs/field-types.md`](field-types.md).

The admin refuses to publish, or to save live content, while a required prop is blank (no value, `null`, `''` or an
empty list), as it does for the fields of the page; a draft or a working copy is saved and the place is marked. The
server judges live content the same way (see [Required fields of live content](#required-fields-of-live-content)). A required prop with a `default` that is not
empty may be missing, because the block renders with the default, so you can add one without a migration. A `required` prop with a `condition` is
required only while its condition shows it: the admin skips it while
it is hidden, and the block schema the server checks says the same. A required prop whose condition the schema
cannot state fails the build with the block and the prop named: a `field` path outside the block (`../x`,
`a.b`), `gt`/`gte`/`lt`/`lte` against a string, a `regexp` that is not valid with the `u` flag, or one the server
cannot check: the server matches with RE2, which has no look-ahead, no look-behind and no back-reference, repeats at
most 1000 times (nested counts multiplied) and knows of the `\p{…}` names the general categories, `Script=…` with the
long script name, `Any` and `ASCII`. Write the pattern as for the `u` flag, not in RE2 syntax: the build rewrites
`\u…`, `\s`, `.`, named groups and the other forms RE2 reads differently. Make such a
prop optional or use another condition. The admin evaluates every `regexp` condition with the `u` flag, as the language
standard defines it and not as the engine of the browser does, with the engine the server matches with. The one
exception is a pattern of an optional field that engine cannot state, such as one with look-ahead: the server never
judges it, and the admin reads it with the browser's engine. A form with such
a condition shows its fields once that engine is loaded, and says so instead of showing them where it fails to load.
A
pattern that is not valid with it (such as `\-` outside a character class) fails the build for any block prop,
required or not, and the boot for a condition in `collectionsUi` `fieldOverrides`, naming the block or collection
and the field. A condition that is not of the condition shape (such as `{ and: "x" }`, or a rule without `field`)
fails the same way. `kestrel upgrade check` reports the block props as [`blocks/condition`](#blocks-condition).

`defineBlock({ label, slots, slotLabels, icon, image })` is optional; without it the block gets no label,
no slots and no icon. `slotLabels` names each slot for editors, as a string or a `{ locale: string }` map
like `label`: `slots: ["left", "right"], slotLabels: { left: { en: "Left column", de: "Linke Spalte" } }`.
A slot without a label shows its humanized key in English ("Right"), so a German admin needs a label per
slot; the `default` slot reads "Content" / "Inhalt" unless labelled. A label for a slot missing from
`slots` fails the build. `image` is a picker thumbnail shown in the "Add block" dialog in place of the icon. The
easiest way to give a block a picker image: drop `Hero.webp` (or `.jpg`, `.jpeg`, `.png` — checked in
that order) next to `Hero.vue` and skip `image` entirely — it is picked up automatically. Prefer webp or
jpg for a smaller bundle. Set `image` explicitly only to override this — a literal path relative to the
block (`image: "./other-name.png"`, resolved the same way, bundled by Vite instead of living in
`public/`) or an absolute URL (`/blocks/hero.png`, `https://…`) for an image served from elsewhere. An
explicit `image` always wins over an auto-detected sibling file.

By default the sibling file is looked up next to the block's own SFC. To keep picker images in one
shared directory instead, set `blockImagesDir` in `nuxt.config.ts`:

```ts
export default defineNuxtConfig({
  kestrel: { blockImagesDir: "app/block-images" },
});
```

A path is resolved relative to `rootDir` (an absolute path also works). When set, auto-detection looks
for `<blockImagesDir>/<Basename>.{webp,jpg,jpeg,png}` (same extension preference) instead of next to the
SFC — the two lookups are mutually exclusive. An explicit `image` still wins over either.

`defineBlock({ tags: [...] })` declares the technical keys the "Add block" picker filters on (search box
plus tag chips) — a literal array of kebab-case strings matching `^[a-z0-9]+(-[a-z0-9]+)*$`; anything else
fails the build naming the file. Tag labels shown in the picker come from an optional file
`shared/block-tags.ts` exporting `defineBlockTags({ hero: { en: "Hero", de: "Hero" } })` as default (a string
or a `{ locale: string }` map per tag); `#kestrel/consumer-block-tags` resolves to it when present and to an
empty map otherwise (creating or deleting the file needs a dev restart, like the other optional consumer
entries). A tag without an entry falls back to showing its raw key, so the file is only worth adding once
your tag vocabulary needs a friendlier label than its own name.

To phase a block out, keep its file and set `offered: false`:

```ts
defineBlock({ label: "Pull quote", offered: false });
```

The "Add block" dialog then leaves it out: the list, the search, the tag chips, the favorites and the recently used.
Everything else stays. The blocks of the type that pages hold are still edited, checked, saved, restored and
delivered, and an editor can move, duplicate, copy and paste them, so a page that uses one can still be rebuilt. The
editor says at such a block that it is no longer offered. This is about what the admin offers, not a rule: the server
accepts a new block of the type through the API or an import like any other. Renaming or deleting the file is another step: it takes the
type away from the content that uses it, see `renameBlock` in `docs/migrations.md`. Anything but `true` or `false`
fails the build.

A block can lay out its own fields the same way a collection or repeater does, with an optional
`fieldLayout` key on `defineBlock` — the same `LayoutNode[]` grammar (rows with `tracks`, optionally
grouped, checked recursively; see **3.5 Collections in the admin** above):

```ts
defineBlock({ label: "Hero", fieldLayout: [{ kind: "row", fields: ["title", "subtitle"], tracks: [1, 1] }] });
```

Every field it names must exist among the block's own fields, and none may appear twice across the whole
layout; a row's `tracks` length must match its `fields` length when given. Any violation fails the build
naming the block file and the field. Without a `fieldLayout`, `BlockFields.vue` falls back to one field per
row, in prop-declaration order.

With a `fieldLayout`, every field of the block must be named: the editor hides the others, and a required one
would block saving. A block layout or the `fieldLayout` of a repeater field in the block that leaves out a field
fails the build, naming the block file and the fields; `kestrel check` reports the same as `block-layout`.

Every block also gets a `source` in the registry — its own `.vue` path relative to your app root — shown
to editors in the picker's details popover; it is always that relative path, never an absolute filesystem
path.

### Block authoring rules
- **The `defineProps` and `defineBlock` arguments are read statically at build time.** They must be
  self-contained object literals plus field-factory calls: no imported constants, no computed values,
  no `defineProps<T>()` type-only form. Anything else fails the build naming the file. TypeScript casts
  belong in the `computed`s below the macro, not inside its argument.
- A prop without a factory (`media: Object`) is a plain display-only Vue prop and stays out of the
  schema — useful for values the renderer passes in rather than the editor. A block whose props all lack a
  factory (`defineProps({ quote: String, author: String })`, or the array form) has no editable fields at all:
  the build logs one warning naming the file and the props, and the editor shows the block without inputs.
- A block component receives only the stored values whose key is exactly the name of one of its props (from
  `props`, `mixins` or `extends`; a factory prop or a plain one). `KestrelBlockRenderer` leaves out every other key,
  on the website, in the static export and in the preview: the value of a removed field, another spelling of a name
  (`body-text` for `bodyText`), an event handler or a DOM property. Nothing falls through to the block's root element
  or into `$attrs`. A stored value the block is to use therefore needs a prop of that name, for example
  `title: String`.
- A block component is instantiated once per node in the tree — in the editor preview many instances of
  the same block live side by side, often with identical (empty) props right after they were added.
  Derive everything from `props`; do not keep module-level state.
- Never call `useAsyncData`, `useFetch` or `useState` with a fixed key: every instance sharing that
  key shares the state (the left column's text shows up in the right one). Never key by `useId()`
  either, because its value depends on setup-call order and can differ between the server render and
  client hydration, so the client misses the server's cached entry and recomputes it. `useSanitizedHtml()`
  keys by a hash of its input instead: identical content across instances correctly shares one entry,
  and different content never collides.
- Rich text and any other HTML goes through `<KestrelRichtext :html="…" />` (sanitized by `useSanitizedHtml()`,
  SSR-safe, same allowlist as the backend), never through a `v-html` of your own: markup an editor enters would
  run as script on the site and in the admin preview, with the viewer's session. The build fails on every file
  under `app/blocks/`, `app/layouts/` or `app/components/global/` that renders HTML itself: in the template
  `v-html`, a binding of `innerHTML` (`:innerHTML`, `v-bind:innerHTML`, `.innerHTML`) or an `innerHTML` key in an
  object passed to `v-bind`; in a `<script>` block, TSX and JSX included, an assignment to an element's `innerHTML`
  or `outerHTML`, a call of `insertAdjacentHTML`, an `innerHTML` key in the props of `h()` or `createVNode()` or an
  `innerHTML` JSX attribute. An `innerHTML` key passed to `useHead()` is no such place. `nuxt prepare` and the dev server print the same message as a
  warning and go on. A rich text field's value arrives with its
  internal links still in the editor's scheme: pass `resolveRichtextLinks(...)` to the
  component, as `playground/app/blocks/Prose.vue` does. The internal link of a link field arrives resolved
  (`href`, `path`, `broken`) — use `useLinkHref()` for it. In rich text, an element keeps its `id`
  only when the id starts with an ASCII letter and holds at most 64 ASCII letters, digits, `-` and `_` (the
  backend applies the same rule on save) and is none of the ids the page itself uses: `teleports`,
  `site-main` and anything starting with `nuxt`, in any letter case. Other ids are dropped, the element
  stays, so `<h2 id="team">` still works as an anchor. In the browser, a value taken from the server's
  payload is sanitized again before it renders; a clean value renders unchanged.
- Read-only rendering: blocks must not write to the document; the editor owns the tree.
- **A slot can arrive empty.** The site leaves out every block an editor hid, together with the blocks inside it, so a
  slot whose children are all hidden reaches your block as an empty slot. A block whose layout needs children (a
  column grid, a slider) handles an empty slot the way it handles one an editor never filled (see "Hidden blocks").
- **Mark links in running text yourself.** The default layout resets every link inside `.site` to the text colour
  without an underline, with the specificity of a bare element selector (`:where(.site) a`), so any rule of a block
  wins over it. A block with links in running text must make them recognisable by more than colour: give them the
  accent colour and an underline, as `Prose.vue` does (`a { color: var(--color-accent); text-decoration: underline; }`).
  Links the layer draws itself (navigation, language switch, footer) stay plain; the accent colour alone does not
  reach 3:1 against the text in the dark scheme. A rule of your own with one class (`.card__link`) or an element
  selector below `.site a` in specificity (`p a`, `nav a`) now always beats the reset; a bare `a { … }` has the same
  specificity as the reset, so the order of the stylesheets decides. The layer's hover underline and focus ring carry the
  same low specificity, so a button-style link restyles them with its own `:hover` and `:focus-visible` rules.
  Two opt-in ways give the links in the main content that style without writing it per block. Set
  `runtimeConfig.public.kestrelMainLinks` to `true` (`NUXT_PUBLIC_KESTREL_MAIN_LINKS=true`) and the default layout
  marks its `<main>` with `site__main--links`; or put the class `site-links` on any wrapper of your own, such as the
  `<main>` of your own layout. Inside either, every link takes the accent colour and an underline, except a link with
  `role="button"`, `.button` or `.btn`; a link with any other button class (`.cta`, `.action`) gets the link style
  unless its own rule sets colour and `text-decoration`. The rule has the specificity of the reset (`a`), written after it, so a rule of
  a block with one class still wins and a bare `a { … }` of a block depends on the stylesheet order. Without the
  option or the class the layer draws no link style in the main content, and a block that sets none shows its links
  in the text colour.
- **Every block sits in a wrapper element.** The renderer puts each block, on the live page and in the editor
  preview alike, in `<div class="block-marker" data-type="<block type>">` with `position: relative`; a block placed in
  another block's slot sits in the wrapper of its own, inside the parent's. Selectors that depend on direct children
  or sibling position (`>`, `:first-child`, grid or flex children) see this `div`, not the block's own root, and a
  list such as `ul > li` filled by child blocks becomes `ul > div > li`. The wrapper handles no events on the live
  page: a click or a key press in a block reaches the listeners of the page (a menu that closes on a click outside, a
  delegated click counter) as it would without the wrapper. In the editor preview the same wrapper takes the clicks
  that select a block and carries the outlines of the selection, with a tab at the frame's top-left corner that names
  the selected block's type. There the wrapper's first child is an invisible, absolutely positioned
  `button.block-marker__select`, which takes the keyboard focus and the Enter and Space keys; a selector such as
  `:first-child` or `:only-child` on the block's root therefore does not match in the preview, and `* + *` does. The wrapper cannot be changed from a
  block.

### When a block cannot render

A block that throws while rendering, and a stored node whose type has no file in `app/blocks/` (a block that
was renamed, moved into a subfolder or deleted), are left out of a page that is rendered on request; the rest of the page renders and
the response stays `200`. A block that throws is left out whole, also when the error comes from its template, from
`onServerPrefetch`, from an async component or from a component inside it; a block in a slot takes only itself out,
not the block around it. Every preview names the block and the cause in its place: an error in the
block, a data source that is not reachable or an unknown block type. The error message stands there only in
development; a production build writes it to the browser's console. A visitor sees nothing there. The browser tries a
block the server left out once more after the page has loaded, so a block that failed only on the server appears then;
one that fails again writes one line to the browser's console. Content such a block put into a `<Teleport>` on the
server stays in the page, so it stands there twice once the block appears. On the server render each such block writes one error line to the
server log with the block type, its place and the page path, and the page carries the response header
`x-kestrel-render-problems` with the number of parts of the page left out, and nothing else about them. In the HTML
the comment `<!--kestrel:left-out-->` stands in the place of the block, without a type or a message. An HTML minifier
that removes comments breaks the hydration of such a page, as it does for the comments of Vue.

The same holds for data a page needs on the server and fails to load: when a media item read by `useMediaItem()`, a
collection read by `useCollectionData()` or the site settings answer with an error other than `404`, the server log names
the item, the collection or the settings and the page path, the header counts it, and the page renders without the image,
the entries or the site texts. For a collection a `404` counts too: the server answers from the database, so no file means
that the site does not publish this data. The log then names the cause and the fix, and rendering the page again does not
help:

| Code | Cause |
|---|---|
| `ERR_DATA_ROUTE` | nothing answers `/_data/…` with a data file: the pipeline `serveData` is not composed, or a route or a middleware of your own answers first |
| `ERR_DATA_COLLECTION` | `delivery-static` publishes no data files of the collection |
| `ERR_DATA_LOCALE` | the option `locale` of `useCollectionData()` names a language the site does not have |

A text in HTML with more than 512 elements inside each other, with more than 1,000 `<iframe>` elements and pieces of text
directly in them, or with formatting around too many paragraphs, is left out alone: `useSanitizedHtml()` and
`<KestrelRichtext>` render nothing in its place on the server, and the block around it and the page stay. The server refuses
such a text at a save, so only an entry stored before that limit existed can hold one; cleaning 1 MiB of `<b>` inside each
other would keep the server busy for half a minute at each render. The server log names the page, the block, the field, the
cause (`markup-too-deep`, `frames-too-complex`, `formatting-too-complex`) and the fix, the header counts the text, and
rendering the page again does not help: the text has to be changed. `kestrel upgrade data` lists every stored text like it as
`data/deep-html`. The limits hold in the browser as well: a page it renders itself, after a click on a link of the site or in
a preview, leaves the text out too, since the tab would stand still while the browser reads it, about 5 seconds for 256 KiB
of `<b>`.

The third limit counts what a browser builds. Formatting that starts in a paragraph and is not closed there goes on in every
block after it, and the browser builds its elements again in each one: 500 `<b>` with their own `id` before 8,200 paragraphs
are 72 KiB of HTML and 4 million elements. At the start of each block the formatting elements that go on count, of alike ones
three at most, and a field holds up to 20,000 of them in all its texts together. Formatting closed in its own paragraph
counts nothing, so a text from a word processor or from the editor stays far below the limit.

A hook of the head that fails
(`entries:*`, `tags:*` or `ssr:*` of `injectHead().hooks`) is logged and counted too, and the export refuses the page. The
head does not wait for its hooks, so one that fails after the page is sent is only logged. An error a block handles itself,
such as the `error` of a `useFetch()` it shows a text for, is no failure (see "Letting a block handle its own error").

**The static export refuses such a page.** With the `delivery` feature a render that left anything out counts as failed:

- The exported file stays as it was, and with it the page's text in the search index and in `llms-full.txt`. A page that
  was never exported is not written, and is listed in none of the index files.
- The render is repeated like any other failed one (see "Re-rendering in the background" in `docs/deployment.md`), so a block whose
  data source was down recovers by itself while attempts are left. After the last attempt a change of the page, a new
  build, **Render page again** in the editor or **Retry failed re-renders** under System → Delivery starts over.
- The editor status lists the failed blocks and texts by their label and their place in the form, with the cause and the fix, and
  says whether the previous version stays online and whether the render is tried again. A click on a block shows it in
  the structure, where each failed block is marked; of failures beyond the first ten both give the number. After the
  last attempt a user who may write the collection and read its publish status finds **Render page again** there and at each marked block, for this
  page alone. It is not offered for an unknown block type or a failed layout, which a new attempt cannot
  repair, nor for data of a collection the site does not publish. The status never quotes the error message, not to an administrator either, and names the server log to an
  administrator only.
- The stored delivery status holds one line per failure, up to ten, with what failed, its place and a short cause: a
  system code such as `ECONNREFUSED`, the status of an answer or the name of the error class. The error message is not
  part of it, because it can carry internal addresses and keys. With `eventsQueue`, System → Events shows the same
  text on the failed delivery:

  ```text
  /team: Block "quote" (position 3, id b7) failed to render: TypeError
  Block "banner" (position 4.left.1, id c2) has no component in app/blocks/
  Block "offers" (position 5, id d9) could not read its data source: ECONNREFUSED
  Request for media "m1" failed: HTTP 503; the server log has the message
  Request for data "team" failed: ERR_DATA_COLLECTION; the server log has the message
  ```

  The position counts the blocks from 1 as the editor does, hidden ones included; a block in a slot follows its parent
  and the slot. An error in the layout or in another component outside the blocks reads `Page layout failed to render: …`,
  one in a hook of the head `Page head failed to render: …`, and any other outside the blocks, such as one in a
  `render:*` hook or in a getter of `useHead()`, `Page failed to render outside its blocks: …`. With a data source as the
  cause it is `could not read a data source` instead. A visitor gets the error page, except for a failed hook of the head.
- A data source counts as unreachable when the error is a failed connection (`ECONNREFUSED`, `ETIMEDOUT` and the like), a failed
  `fetch`, a timeout, or an answer or a thrown `createError()` with a status from 500. The editor names it as the cause
  then, and not the block.
- The server log has the message and the stack, on a line with the page path, the block type, its position and its id.
  That position counts the visible blocks only, so the id is the sure way to the block.

When an update breaks a block many pages use, all of them keep their exported files, and each one names the block.
A deployment that repairs it renders every page again, also the ones that had used up their attempts.

To get a page out again:

- fix the block;
- hide the block on the page, or delete it there;
- let the block handle the error itself and show a fallback, above all where it asks another service during the render;
- for a block type you want to give up, keep the component in `app/blocks/` with `offered: false` (section 5), or remove
  the stored blocks by a migration (`docs/migrations.md`).

**Letting a block handle its own error.** On the server a component renders once and is not rendered again when a part
inside it fails, so a fallback has to be decided before the template runs:

- `try`/`catch` around the call in `setup`, with a `ref` the template reads;
- the `error` of `useFetch()` or `useAsyncData()`, read in the template.

Print a text of your own there, or the status, never the message of an error you caught yourself: a page whose block
handles its error is exported as live, and everything the block prints is in the page, in the search index and in
`llms-full.txt`. The message of a failed request holds the address with its query.

```vue
<script setup lang="ts">
const { data, error } = await useFetch<Offer[]>("https://feed.example/offers?key=…");
</script>

<template>
  <p v-if="error">The offers are not available at the moment ({{ error.statusCode }}).</p>
  <ul v-else><li v-for="offer in data" :key="offer.id">{{ offer.name }}</li></ul>
</template>
```

The `error` of the two composables is safe by itself in a production build, because the layer has reduced it before the
template sees it (see "What the browser learns of an error"). An error from your own `try`/`catch` is not. Code that
branches on `error.data`, such as the error code of an API answer, works in development and not in production: read the
answer in your own `try`/`catch` for that.

These do not work in a static export:

- `errorComponent` of `defineAsyncComponent()`: Vue still reports the loader's error, and the page is refused.
- `<NuxtErrorBoundary>` around a child that throws: it catches errors in the browser only, and the page is refused.
- `onErrorCaptured()` that returns `false`, with a fallback behind `v-if`: the error stops there, so nothing is
  reported and the page goes live with neither the child nor the fallback. Let the error pass, or handle it in the child.
  The same holds for a layout of your own that captures errors this way: it hides the failure of every component of its
  own from the export.
- A server component (`.server.vue`) that fails: Nuxt renders it in a request of its own and puts an empty `<div>` in its place,
  so nothing is reported and the page goes live without it. Handle the error inside the server component.

A block that reads data has to say when the read failed. `useFetch()` and `useAsyncData()` do not throw, so a block that
ignores their `error` goes live with a gap. Where the block has no fallback, throw it:

```ts
const { data, error } = await useFetch<Offer[]>("/api/offers");
if (error.value) throw error.value;
```

**What the browser learns of an error.** Nuxt writes the `error` of `useFetch()` and `useAsyncData()` into the page, and
its message holds the address that was asked, with the query. In a production build the layer reduces it as soon as the
read has failed, during the server render already, on an exported page and on one rendered on request: `error.value` keeps
`statusCode` and the standard text of that status as `statusMessage` and `message` (`503`, `Service Unavailable`).
`data`, `cause`, the stack, the message and a status text of your own are gone, so a template can print none of them.
The server log gets the whole error of a read that failed with a status from 500, and of one a component throws on. The
same holds for an error a page render ends in, wherever it is thrown: in a page or a layout, in a getter of
`useHead()`, in a hook of Nuxt or in one of the `render:*` hooks of Nitro. The error page, the status line and a JSON
answer show the status with its standard text; `data.requestId` stays there, because the error page shows it as the
support reference. The answers of API routes are not changed. In development everything stays. After a client-side
navigation the browser reads the data itself, and the error of that read is not reduced: it holds only what the browser
was answered.

The status of an error you throw in a handler of `useAsyncData()` arrives in `error.value` when it comes from
`createError()`, `$fetch` or `useApi()`. Nuxt answers any other error with a plain 500, also one that carries a `status` or
`statusCode` of its own. The log and the delivery status name the cause of such an error, except when it carries a status:
then they say `HTTP 500`. Throw `createError({ statusCode: 404 })` for a status that is meant for the page.

A text that depends on more than the status is decided inside the read, where the error is complete, and handed on as
data:

```ts
const { data } = await useAsyncData("offers", async () => {
  try {
    return { offers: await $fetch<Offer[]>("/api/offers"), notice: "" };
  } catch (error) {
    console.error("offers could not be read:", error);
    return { offers: [], notice: "The offers are not available at the moment." };
  }
});
```

`useState()` carries such a text as well; a plain `ref` does not, because the browser computes it anew. An error caught
in your own `try`/`catch` is written to no log unless the block does it.

The preview's error notice names the block by its label and takes its colours from `--color-danger` and
`--color-surface`. A site with its own layout tokens, and especially a light-only site, defines both itself, because
without them the notice falls back to a light red (`#f87171`) on a dark background whenever the editor's system is in
dark mode. A layout that fails is reported in place of the preview, in `--color-text` on `--color-surface`.

### Hidden blocks

A block node may carry `hidden: true` next to `id`, `type`, `props` and `slots`. The block stays in the stored
document, in its revisions and in the references index, and it is left out, with every block inside it, wherever the
page is delivered:

- **The public reads.** `definePreset()` puts `site.omitHiddenBlocks:<collection>?field=body` into every public read of
  a block collection, right after the read step and before `site.attachPaths`, `site.resolveLinks` and the field cut:
  `list<Name>` and `read<Name>`, the resolve pipeline of a routed collection (`resolvePage`, `resolve<Name>`), and
  `get<Name>` of a single. `_links` therefore names no target that only a hidden block links to. A
  signed-in editor visiting the site sees no hidden block either.
- **The static export.** `presetModuleConfig()` gives each delivered type `omitHiddenBlocks` in `delivery-static`, so
  a renderer that reads the document never gets a hidden block.
- **The page itself.** `KestrelBlockRenderer` skips hidden blocks outside the editor preview, and the page answer the
  server render puts into the page's payload has them stripped, also when a project's own override delivers them.
- **Never in an editor read.** The reads the editor loads from and saves back (`listAll<Name>`, `readAny<Name>`, the
  revision reads, `getAny<Name>`) keep every block, so saving never deletes a hidden one.

A slot whose children are all hidden stays in the tree as an empty array; block authors handle it like a slot an
editor never filled. Hidden means not delivered, not confidential: a file used only by a hidden block keeps its
public address, revisions keep the text for everyone who may read them, and the event handlers of a save receive the
whole body.

**Which collections.** The block collections are those `hiddenBlockFields({ collections, collectionsUi })` from
`#kestrel/pipelines` names, each with its block field `body`:

- `pages`, and every mounted collection without `schemas/<name>.body.json`: they validate against the generated
  page-body schema, which accepts `hidden: true`.
- A multi collection with its own `schemas/<name>.body.json` only when its `collectionsUi` entry sets
  `hiddenBlocks: true`. Add `"hidden": { "const": true }` to the properties of every node of that schema first:
  without it the server refuses to save a hidden block, and `definePreset()` warns with `preset/hidden-blocks-schema`.
  Until then, `checkPreset()` notes the collection as `preset/hidden-blocks-own-schema`.
- A single collection edited with `editor: "blocks"`, with or without a workflow. With its own `schemas/<name>.body.json`
  it is a block collection too; that schema needs the `hidden` property as well.

Code of your own that reads a body from another place than the public reads renders it through `KestrelBlockRenderer`,
which skips hidden blocks, or strips them first with `withoutHiddenBlocks(body)`, which the public layer imports for you.

**Whether editors may hide blocks** follows from the pipelines the server booted: the admin schema marks a collection
with `blocks.hideable: true` when it is a block collection, the read the editor loads a document from (`readAny<Name>`,
or `getAny<Name>` of a single) is booted, every public read of it that exists runs `site.omitHiddenBlocks` for its
block fields, and no read the editor loads from runs it. An override that drops the
step from a public read withdraws it, and `definePreset()` warns with `preset/hidden-blocks-delivered`; an editor read
that runs the step stops the preset (§4, "Errors and warnings"). Pipelines of your own in `pipelines/index.ts` that
read a block collection for visitors need the step too: place it right after the read step, before
`content.dropUndeclared`, `site.resolveLinks` and `authz.fields`.

**View only for part of the content.** `editorRead: true` in the admin schema says that a single has a read of its own for
the editor. An editor who may save it but not run its `getAny<Name>`, because an override asks for another right, would load
the form from the public read, which leaves out hidden blocks and what the site no longer declares, and a save would delete
both. The admin opens such a single view only and says that editing needs the right to see the full content.

**Hand-written configs.** `hiddenBlockFields()` gives a hand-written module list the same fields the preset derives:
each type's `omitHiddenBlocks` in `delivery-static` (§3), and, for a project that adds kestrel's `transfer-default`
module to its list itself, `blockFields` of a content export route, which lets an export leave hidden blocks out on
request:

```ts
const blockFields = hiddenBlockFields({ collections: contentTypes, collectionsUi });
const exports = [{ pipeline: "exportPages", read: "listAllPages", area: "content", collection: "pages", blockFields: blockFields.pages }];
```

Export through the editors' reads as above. An export that reads through a public read leaves the hidden blocks out of
every document it writes, whatever the export asks for, and marks the file; transfer-default warns at boot about such
a route, and an import of a marked file overwrites a stored document that holds hidden blocks only with the consent
`removeHiddenBlocks`.

**Your own renderers.** A collection view of your own (`useCollectionView`) gets the document without hidden blocks
on the site and in the preview tab. In the preview next to the editor it gets them with `hidden: true`
(`BlockNode.hidden`): skip or dim them, or render the body through `KestrelBlockRenderer`, which marks them there with
the site text `previewHiddenBlock`. `KestrelBlockRenderer` and the page payload leave out every node marked
`hidden: true` in any collection, so a body schema of your own must not use a node key `hidden` for anything else.

### Content the site no longer declares

A block that is taken out of the project, a field that leaves a block, or a slot that goes, stays in every entry that was
saved with it. Visitors do not get it:

- **The public reads.** `definePreset()` puts `content.dropUndeclared:<collection>` into every public read of a collection
  with a `json` field, the settings and the other single collections included. A block whose type is gone is left out as a
  whole, a field or a slot that is gone with its value, on every level. Neither the value nor its name is in the answer,
  in the page or in the page's payload.
- **The static export, the search index and `llms-full.txt`.** `delivery-static` leaves the same parts out of every page it
  renders. What it wrote before the update stays until the page is rendered again; a new build renders every page.
- **Never in an editor read.** `listAll<Name>`, `readAny<Name>`, the revision reads and `getAny<Name>` keep everything, and so
  does an export. The block or the field shows its value again once the project declares it again.

It lasts until somebody saves the entry with another body: the save asks, names the places and deletes them. An entry
nobody has saved since comes back whole when the block is declared again; one that was saved does not.

A bulk action never deletes such parts: it lists the entry as failed, with their number and a link to it. An import
leaves a stored entry that would lose some unchanged, unless you tick the option for it and confirm the numbers.

What counts is the JSON Schema of the field: the generated one for blocks, `schemas/<name>.body.json` of a collection with
its own. A `json` field without a schema declares everything. A choice that is no longer offered is still declared.

**Pipelines of your own** in `pipelines/index.ts` that read such a collection for visitors need the step too. The order is
the read step, `site.omitHiddenBlocks`, `content.dropUndeclared`, then `site.resolveLinks` and `authz.fields`:

```ts
definePipeline({ name: "latestPages", steps: ["content.list:pages", "site.omitHiddenBlocks:pages?field=body", "content.dropUndeclared:pages", "site.resolveLinks:pages"] })
```

`site.omitHiddenBlocks` comes first because it reads the stored mark `hidden: true`, and `site.resolveLinks` last so that
`_links` names no target only a left-out block links to. The server refuses to start with the first two the other way
round. A block with `hidden: true` in a collection whose own schema does not declare `hidden` is left out as a whole, never
shown without its mark.

### Link targets
A `link` field stores `{ type, label? }` plus the member of its type: `url` (external), `email`, `tel`, or
`collection`, `id` and `hash?` (internal). Any other member fails the page-body schema. A link without a text of its own
has no `label`, or `null` for one. An external `url` must
start with `http:`, `https:`, `mailto:` or `tel:` (any letter case) or be relative to the site (`/…`, `#…`,
`?…`); the server answers `400` for anything else, `javascript:` and `data:` included, and so does
`PUT /settings` for an external navigation link. The same holds for a collection's `json` field that
`collectionsUi` shows as a link (`fieldOverrides.<field>.type: "link"`): the preset checks it with
`validate.check:<collection>.<field>` on every write, and `presetModuleConfig()` registers its schema. A
hand-written module list passes the same `collectionsUi` to `presetSchemas()`. A `link` field in the rows of a
collection's repeater, at any depth, is checked in the same way, by the schema of the repeater. The server refuses to start
while such a field's write pipeline lacks the check (the map did not reach `definePreset()`), and the boot
fails with `no schema configured` while the schema is missing. The admin shows the same rule on the field before saving.
A `dateRange` field follows the same pattern: the server refuses to start while its schema checks another mode than
the served `collectionsUi` gives it (`kestrel check`: `date-range-schema`; §5, "Date ranges").

`useLinkHref()` (and `linkHrefOf()`) applies the rule again when rendering, after dropping leading and
trailing spaces and control characters and removing tabs and line breaks the way a browser reads an `href`:
a target outside the rule, such as one stored before the rule existed, gives `null`, so a block that renders
`<a v-if="href" :href="href">` renders no link. An internal link whose resolved `path` does not start with `/`
gives `null` as well. The admin's `linkHref()` follows the same rule for external targets. Render link fields
through `useLinkHref()` rather than reading `url` yourself.

For an e-mail address or a phone number in a template of your own, use `mailtoHref(address)` and `telHref(number)`,
both auto-imported; `useLinkHref()` uses them too. `mailtoHref` percent-encodes the local part, writes a domain with
non-ASCII characters as punycode, takes several addresses separated by commas and keeps what follows the first `?`
(`?subject=Hello`) as written, with each recipient trimmed. `telHref` leaves out the white space, keeps what is already
percent-encoded and encodes the rest. Neither lets a quote through, so the result can be put into an attribute, and
neither throws.

`kestrel upgrade data` reports stored link values outside the rule (`data/link-target`), per collection and
field, with the documents and locales that hold them. Replace those targets in the admin; the document
cannot be saved until then.

### Stored HTML
The server sanitizes rich text when it is saved, wherever it stands: in the blocks of an entry, of a single collection and of the
settings, in a field of a collection, of a single
collection and of the settings, and in the rows of a repeater in any of them, at every depth. This holds for a `richtext`
field, for a text or `json` field that `collectionsUi` shows as `richtext`, and for a declared field type that is stored as
`richtext` or whose schema marks a position `format: "html"`. Creating, changing and translating an entry, saving and
applying a working copy, restoring a version or an entry from the trash and importing all run the same steps. The
position has to be a text, a link a link value and a repeater a list: a value of another form is refused with 400,
because the sanitizer and the link rule could not judge it.

A field stored as `richtext` is sanitized as a whole. Showing it as another type can add rules and never takes this away. A
declared type with `storage: "richtext"` is HTML as a whole too, in a field, a block and a row, whatever its schema says about
a text, and it takes nothing but a text. A plain text changes there: `a <b and c` is stored as `a `, and `R&D` as `R&amp;D`. Declare a type that holds plain text
with `storage: "text"`; the stored values stay.

In the schema of a declared type the server finds `format: "html"` below `properties`, `patternProperties`,
`additionalProperties`, `items`, `prefixItems`, a `$ref`, every member of `allOf` and every branch of `anyOf` and `oneOf` that
the value can match, also for a value that lacks the `type` such branches are told apart by. Under any other keyword, such as
`then`, it stops the start and names the place: mark the HTML beside the condition. Where one branch takes a text as HTML and
another takes the same text as plain text, the text is sanitized, and the start warns about the union
(`html-or-plain-text`). In a `oneOf` whose branches all have a constant as their `type`, a value without one of these constants
is refused with 400.

A field that the content model declares with a type of your own is checked with the schema of that type. Where `collectionsUi`
shows it as another type (`fieldOverrides.<field>.type`) that bounds its values (a `text` with `minLength` or `maxLength`, a
`number`, a `repeater` with `min`, `max` or bounded fields in its rows) or that holds HTML, a link, files or entries, a value
has to meet both schemas, and the server sanitizes and restricts what either of them marks. A choice and a type that holds
HTML, a link, files or entries stop the start, naming the field, when the schema of your type holds a `$ref`: write the
part in place of the `$ref`, or declare the field as `json` in the content model. Bounds alone leave the rows of a
repeater open to the members that the form does not show, and a `$ref` in your schema works with them. The required cells of such
a repeater are asked for in live content (see "Required fields of live content").

A save changes only the fields it carries, so text stored before a field was declared as rich text stays as it is until
then. `kestrel upgrade data` names it as `data/unclean-html`, with the markup the next save removes. `<KestrelRichtext>`
sanitizes when it renders and shows none of it; a view that puts stored text into `v-html` shows it as stored.

The same holds for a `body` that was stored before the server protected the blocks in it, such as the one of a single
collection, of the settings or of a collection with a body schema of its own: it stays as it is until its next save. Until then
a visitor gets clean text and no link to an unsafe address from a block that renders through `<KestrelRichtext>` and
`useLinkHref()`, and the stored value from a block that does not, and from the API. `kestrel upgrade data` lists such a body, by
what it holds, as `data/unclean-html`, `data/link-target` or `data/block-body`.

A plain text prop is not HTML and not a link, whatever its name: one named `href` or `url` keeps `javascript:alert(1)`. Use a
`linkField` for an address, or check it in the component before you bind it. HTML a block has to keep as it is belongs in such a
prop or in one of a declared type without `format: "html"`; whoever may write the entry then decides what runs on the page.

### Field bounds and media types
Who checks which bound:

| bound | field | checked by |
|---|---|---|
| `minLength`, `maxLength` | `textField`, a text field of a collection | the server, and the admin |
| `min`, `max`, whole numbers | `numberField`, a number field of a collection | the server, and the admin |
| `decimals` | `numberField`, a number field of a collection | the server, and the admin |
| `min`, `max` | `repeaterField`, `mediaField({ multiple: true })`, `choiceField({ multiple: true })`, `relationField({ many: true })`, a collection `json` field the admin shows as a repeater, as several files or as a multiple choice | the server, and the admin |
| `rules` | `textField`, `richtextField`, a text or rich text field of a collection | the server, and the admin |
| `choices` | `choiceField`, a collection `text` or `json` field the admin shows as a choice | the server, and the admin |
| `accept` | `mediaField`, a collection `ref` to the media target, a collection `json` field shown as a media field (with `multiple` every file of the list), a media field in the rows of a collection field shown as `repeater` | the server, and the admin (`"any"` and a single string other than `"image"` stay unchecked) |
| `required`, non-blank | any | the admin, and the server when content goes live (see "Required fields of live content") |

A `slug`, `json`, `enum`, `date` or `richtext` field that `collectionsUi` shows as `text` takes `minLength` and
`maxLength` as well. Rich text shown so is counted as the admin counts it in the text field: the stored HTML, tags
included.

An empty text and an empty list pass `minLength` and `min`: whether the field may stay empty is the matter of `required`.

The admin checks a field of the entry, a prop of a block and every field in their rows before it sends them, and only what
the save sends: a stored value outside a bound does not hold up a change to another field. When such an entry opens, a
notice above the editor names each of these places with a link to it, and its field says what is wrong. A value below its
minimum counts as wrong only once the editor has left the field, so nobody is told about a missing second row while filling
in the first. A field outside a bound is marked amber, and red once a save was refused for it; one the save did not send
stays amber. The notice about a refused save and the red marks stay until the last refused place is corrected. A field a
condition hides is checked as well, since the server checks it, and is named together with the field that hides it.
Characters are counted as the server counts them, an emoji as one.

A row of a collection field shown as `repeater` is judged like a row in a block, at any depth: each field takes only values
of its type and within its bounds, and a member that no field declares is refused. After a field was renamed or removed,
rename or drop the member in the stored rows with a [migration](migrations.md).

Block fields carry their bounds in the generated page-body schema (`maxLength`, `minimum`, `maximum`, `maxItems`,
`type: "integer"` or `x-kestrel-decimals`, `minLength` and `minItems` under an `if` that spares the empty value, and
`x-kestrel-accept` next to `x-kestrel-ref` on a media id). A collection field carries them in the schema
`presetSchemas({ features, collections, collectionsUi, fieldTypes })` builds under `<collection>.<field>`, which the
preset's write pipelines and the restore of a version check with `validate.check:<collection>.<field>`; an import runs
the same check. A restore from the trash runs it as `validate.check:<collection>.<field>?origin=trash`, without
the bounds and the rules of `x-kestrel-rules`, and not at all for a `text` or `json` field shown as a choice, whose
`choices` may have changed since.
`referenceAccept({ collections, collectionsUi })` (from `#kestrel/pipelines`) gives the `accept` map of
`kestrel-references-default`, which refuses a file of another type with `MEDIA_TYPE_NOT_ACCEPTED`, naming the field.
`presetModuleConfig()` sets both; a hand-written module list passes the same `collectionsUi` to `presetSchemas()` and sets
`accept: referenceAccept({ collections, collectionsUi })` on the references entry. `definePreset()` reports a validator
without a derived schema as `preset/field-bounds-schema` (every number field, every field stored as `richtext` and every field
shown as a repeater or, stored as `text` or `json`, as a choice has one),
and warns under the same code about one that gives the field another schema, inline or as the path of a file. Not compared are
the file of a page body (`schemas/<name>.body.json`) and the schemas of `settings.navigation` and `redirects.rules`, which get
the bounds when the server runs. It reports a references entry with other media types than
`collectionsUi` accepts as `preset/references-needs-accept`.

A `json` field that `collectionsUi` shows as `media`, with one file or with `multiple`, holds its files like a `ref` to the
media target. The rows of a repeater hold files and entries as the rows in a block do: `media` and `relation` fields in them.
The positions the schema of a declared field type marks with `x-kestrel-ref` count in a field of that type, in a `json` field
shown as the type and in a row; a field shown as such a type takes only what its schema allows, or `null`. All of them are in the reference index, so the question before a delete names the entry that uses it, and "Used in" does too. The index rebuilds at the start after such a field is added, changed or removed, so
stored content counts without being saved again.

The index reads `ref` and `json` columns only. A field of another storage type, such as `text`, that is shown as `media` or
as a type that marks references, or that has such a type itself, is not in it: its file or entry counts as
unused and is deleted without a warning, and the server does not check the type of its file. The start warns with `preset/reference-not-indexed`,
naming the field. Declare a `text` field as a `ref` to the media target, which keeps the stored ids. For a type that marks
references, declare a new `json` field and move the values in a content migration (`docs/migrations.md`).

`settings.navigation` and `redirects.rules` keep the schema of the layer, or the file of your own (§3). The bounds that
`collectionsUi` declares for them, also for the fields of their rows, are checked beside that schema when the server runs, so
the stricter of the two holds: `redirects.rules` never takes more than its 1,000 rows. Under `nuxt dev`, restart after you change
such a schema file while bounds are declared.

A declared type cannot hold a `$ref` where a row uses it, nor one that marks HTML where `collectionsUi` shows a text or `json`
field as the type, nor one that marks references where it shows a `json` field as the type, because its schema becomes a part
of the schema of that field. The start stops then and names the field;
write the part in place of the `$ref`. The type may hold one where the content model gives a field that type. An `$id` in it
has no effect in a row. A block that uses such a type stops
the start as well, with the message of the schema compiler: `can't resolve
reference #/$defs/… from id pages.body`.

Content may name a file or an entry that does not exist, for example one deleted before a field was declared. In a row, in a
block and in a `json` field the id stays as it is and does not stop a save. A `ref` field of the entry itself keeps the id it
holds in the same language as well; a write that puts such an id there anew is refused with `DANGLING_REF`. The editor lists each such place above the form, on pages too, with a link that
leads there and marks it. A field that a condition hides is listed as well; its link leads to the field the condition
depends on, in the same row or block. A field that `editorOwned` keeps out of the form has no place to lead to: the notice
names it and offers to empty a field that holds one file or entry, and to take out of a list or of the rows of a repeater
those that do not exist, or whose type the field does not take; the others stay. It names each field and cause once, with
the number of files, entries and rows, and at most four of them; the others follow when these are settled. The content can be given back until the next
save. Nothing is offered where a required value would go with them, for a list that is too long, and for a member of an
object of a declared type: take the field out of `editorOwned`, so that the form shows it. The list leaves out a file in the trash, which the field itself names as such; an entry in the trash is on it. The editor searches the 1,000 files trashed last; in a longer trash a file it does not find may be an older one, so it
is not listed. `kestrel upgrade data` lists these places in the stored content of every document as
`data/missing-reference`. Neither lists a link to an entry that does not exist, in a link field or in rich text, although
the reference index holds links too. In a declared type neither can read a name under `patternProperties` whose pattern only RE2
knows, such as `(?i)^file_`: a missing file there is not listed, while the server still counts the file as used and
checks its media type.

`kestrel upgrade data` lists stored content that breaks a bound: `data/field-bounds` for a collection field, and a field in its
rows, that a save would refuse, with what is broken and the documents, `data/media-type` for a file of another type than a collection field, a field in its rows, a declared field type or a block prop accepts, and `data/block-body`
for block props outside their bounds. Run it before you deploy a new or tighter bound, and before an update that adds one, and
correct those documents first, in the admin or with a migration; a migration that writes such a value stops the start, one that writes only other fields of the document passes. Stored
content outside a bound stays readable and is delivered; a write that carries the field must meet the bound,
and restoring a version of such a document or importing it is refused, naming the field. An entry in the trash comes back as it was stored, also outside a bound its fields have since, and is stored
content like any other afterwards. One bound still holds there: an entry whose slug is longer than 255 characters stays in
the trash. Everything else is checked as in a save: its media types and references, the address of a link, in a row too, and
the form of each value, except in a `text` or `json` field shown as a choice, which comes back with whatever it held. An entry with a refused one stays in the trash, and the admin names the field. Nothing in the trash can
be edited, so the way out is to create the entry again with an allowed value. Before you restrict a field, restore and
correct the entries in the trash you still need.

#### Rules on the input of a text

`rules` says which input a text or rich text field allows. Without it nothing changes.

```ts
defineProps({
  contact: textField({ rules: ['noEmptyContent', 'email'] }),
  code: textField({ maxLength: 6, rules: [{ pattern: '^[A-Z]{2}\\d{4}$', description: { en: 'Two capital letters and four digits', de: 'Zwei Großbuchstaben und vier Ziffern' } }] }),
  intro: richtextField({ rules: ['noEmptyContent'] }),
})
```

A collection field takes the same list in `collectionsUi` `fieldOverrides.<field>.options.rules`, a repeater row in
the options of its field.

| rule | allows |
|---|---|
| `noEmptyContent` | at least one character that is not white space; in rich text, that or an image. `&nbsp;` and other references to white space count as white space, zero-width characters count as content |
| `email` | exactly one address as the HTML standard defines a valid e-mail address, checked for spelling only; spaces around it and umlauts make it invalid |
| `url` | an absolute `http://` or `https://` address without white space or control characters. For a link to a page use a link field |
| `{ pattern, description }` | a text that holds a match of `pattern` |

An empty field breaks no rule; whether it may stay empty is the matter of `required`. No rule changes the value. The
rules are checked in every write that carries the field. The admin names the first broken rule in list order, on leaving
the field and on save; the server names every one.

`description` says what is allowed, in one language or per language; the admin shows it as help at the field and in the
message. The build and the start refuse a rule they cannot use, naming the field: an unknown rule, a rule on a field
that does not know it, `email` or `url` beside `multiline`, a rule named twice, and a pattern without `description`,
without `maxLength` or not in RE2 syntax. A value longer than `maxLength` is not matched.

A pattern is written in RE2 syntax and matches in time linear in the text, on the server and in the admin. It differs
from a JavaScript pattern:

- no look-ahead, look-behind or back-reference;
- `\s` matches ASCII white space only;
- `.` matches every character but the newline;
- write the character itself instead of `\u…`;
- at most 1000 repetitions.

The admin loads the pattern engine only for a form that has a pattern. Where it fails to load, the admin does not judge
a pattern rule and the server checks it.

After you set a rule on a field that holds content already, run `kestrel upgrade data`: it lists the stored values that
break it. Such a value stays readable and is delivered, a change of status passes, and a write that carries the field is
refused.

### Emptied texts

A text an editor empties is stored as `null`, like one that was never entered. This goes for every `text` and `richtext`
field of a collection, and inside a `json` field for each text its schema lets be `null`: the props of a block, the fields
of a repeater row, the text of a link (`label`), and `title` and `description` of `seo`. A text that holds only spaces
stays as it was entered, and so does an empty list. Code of yours that reads a text takes `null`, for example
`text ?? ""` before `.length`, `.trim()` or a concatenation, and a schema you write by hand declares
`"type": ["string", "null"]` where an emptied text is to become `null`.

In two cases the field of a collection keeps `""`, because `null` says something else there:

- In a language other than the default one, an emptied localized text stays `""` in every collection, while a text never
  entered is `null`. A page, an entry of a mounted collection and a single entry such as the settings show nothing for
  both. The two differ only where a site asks for the default language's content: in a data file with `fallback: true`
  (§8.5), in a single entry that `definePreset()`'s `singlesWithFallback` names (§4, "Options"), and in a read of your own
  with `fallback=true`, which a page and an entry of a mounted collection allow behind `authn.requireUser` only. There `null` shows the default language's text and `""` nothing, and a program that wants the
  default language's text back sends `null`.
  Where a public read and the data files of a collection differ, the line the admin shows under an empty field
  describes the output that takes the default language's content: the read if it has a fallback, otherwise the data
  files, for the fields they list. On a page there is none.
- In the default language, `""` stays in the localized required texts, which decide whether an entry exists in it, and in
  a text a declared condition such as `liveWhen` reads and answers differently for `""` than for `null`.

The admin sends an emptied text as `""` and leaves the decision to the server. A field nobody touched goes back as it was
read, `null` as `null`, also where a save sends every field: a working copy, a single entry, an entry created again. So
saving another field never replaces the default language's text by nothing. A working copy and a version bring their own
`null` or `""` into the form. Creating a translation writes every localized text, the empty ones as `""`, also when it is
copied from the default language.

A block receives `null` for an empty field, and a prop declared with a field factory such as `textField()` takes it
without a warning by Vue, a required one too, since a draft can leave it empty.

`kestrel upgrade data` counts the stored empty texts per field before an update (`data/empty-texts`).

### Required fields of live content

A required field of a collection, a required block prop and a required field of a repeater row may be empty in a draft
and never in live content. Publishing and approving, a planned publish, applying a working copy, saving a live entry,
saving a single entry or the redirects, restoring a version and importing all check the document as it would stand
live, at every depth; hidden blocks are skipped. A refusal names the places in `details.gaps`. Saving a draft or a
working copy, planning, unpublishing, deleting and removing a translation are not refused for an empty required field;
an emptied field of a draft is saved as `null`, a text as described in "Emptied texts". A required field of a collection
stays required while a `condition` in `collectionsUi` hides it; the preset warns about that as `preset/field-condition-required`, and the way out is to make
the field optional or to drop the condition. Two things still need a value: a new entry needs every required field of
its collection (not the required places inside a block or repeater row), and a field without languages that another
language shows live cannot be emptied from a draft, because it would empty that live page.

An entry restored from the trash is never refused for an empty required field, and the answer names its empty places as
`_incomplete`. It comes back unpublished where its collection has a state that is not live. A restored translation of a
collection whose languages share one state comes back with that state, so it can stand live with its gap.

Content that is live today stays live and is never withdrawn. Without working copies, a live page with an empty
required field can be saved again only once the field is filled, the row removed or the block hidden. Run
`kestrel upgrade data` against a copy of the database before you update: it lists every such entry as the warning
`data/required-gaps` and writes nothing.

`definePreset()` puts `content.complete` before every content write of its own pipelines. An override that writes a
document keeps that step, directly before the write and in its atomic group, or the preset reports
`preset/live-write-not-judged`. A pipeline of your own that writes a document, for example in place of an excluded
one, needs the step too: `content.complete:<collection>?<field>=<live>&initial=<draft>` directly before the write, in
its atomic group (`&origin=new` before a `content.create`, state names URL-encoded). Without it the server starts and
warns with the same code, naming the step. A required repeater row field with a `condition` the schema cannot state now
stops the start: use a condition it can state, or make the field optional. A schema you write by hand, such as `schemas/<name>.body.json` or the one of your own
field type, names what live content needs with `x-kestrel-filled` beside `required`. A `required` member that can hold
nothing (`null`, `""`, `[]`) and is not named there is not checked, and the preset warns with
`preset/required-not-judged`:

```json
{ "type": "object", "required": ["title"], "x-kestrel-filled": ["title"] }
```

The preset sets `rejectNullRequired: false` for `content-default`, so a draft takes `null` in a required field without
languages. A module list written by hand sets it on that entry too; without the key `content-default` answers 400, and
the preset warns with `preset/content-null-required`. `rejectNullRequired: true` keeps the refusal without a warning.

A content migration is held to the same rule: the preset gives `migrations-default` a `liveWhen` with the live state of
every collection (`true` for a single and a collection without a state), so a migration that would leave a required
place of live content empty stops the start and names it. A module list written by hand sets `liveWhen` on the
`migrations-default` entry. The preset warns with `preset/migrations-live-when` and names the value to add when the key
is missing, and when a hand-written `liveWhen` leaves collections out. `false` for a collection says that it is never
live on purpose: no migration is checked against it and the warning leaves it out. `liveWhen: {}` switches the check and
the warning off for all of them.

### The generated page-body schema
The same scan writes `.nuxt/kestrel/pages.body.json` (JSON Schema 2020-12) on every build, `nuxt prepare`
and block change — inside the Nuxt build dir, so it needs no `.gitignore` entry and nothing to check in.
**Do not edit it by hand**: it is what the backend validates every page body against, and it regenerates
from your `app/blocks/*.vue` files on every build that must run before a production boot.

`presetSchemas({ features, collections, collectionsUi, fieldTypes })` (from `#kestrel/pipelines`, see §3) builds the whole
`validate-jsonschema` config: `"<name>.body"` for every collection in `collections` that has a `body`
field (`collections` defaults to just `pages`), for a single collection and the settings only when their
`collectionsUi` entry sets `editor: "blocks"`, `"settings.navigation"` always, plus `"redirects.rules"`
when the `redirects` feature is on. `pages.body` is the generated file. So is the `<name>.body` of a mounted
collection (`mount: true`) and of a single one with the block editor, unless the project has its own `schemas/<name>.body.json`: that file takes the place
of the generated block schema, and a block added later is missing from it (see "A body schema of your own"). A `body` of a single collection whose form has no block editor is a `json` field
like any other and is stored unchecked. A multi collection that is not mounted needs
that hand-written JSON Schema file at that path, because the block-scanning module only generates
`pages.body.json`. `redirects.rules` and the default `settings.navigation` ship with kestrel-web, so you keep no
file for them. At build time `layers/core` inlines all of these schemas into the server bundle
(`#kestrel/schemas`) and swaps them into the `validate-jsonschema` config before boot: a built `.output`
carries its schemas and can be copied to another machine. In dev the module points the config at the
real files instead, so edits are picked up (`watch`). The remaining runtime input is
`KESTREL_APP_ROOT` (default: the process cwd) for `data/export` and your own `here()` paths:

```ts
{ use: "@michaelthielemann/kestrel-validate-jsonschema",
  config: { schemas: presetSchemas({ features, collections: contentTypes, collectionsUi, fieldTypes }), watch: process.env.NODE_ENV !== "production" } }
```

Pass the `collectionsUi` and `fieldTypes` you give `definePreset()`: the schemas of link fields and of the mode of a
date range field come from `collectionsUi`, those of your own field types from `fieldTypes`.

`watch` makes the validator pick up the regenerated `pages.body` schema while you edit block SFCs; leave
it off in production.

**A body schema of your own.** `schemas/<name>.body.json` says which blocks and values a body takes. The body has to be a list of
blocks, as the generated schema has it. The file needs no marks: when it starts, the server adds to it what it protects in the
blocks of your project, in slots and rows at every depth. Rich text is sanitized, a link takes no unsafe address, and the file or
entry a block uses cannot be deleted, whatever the file says about these places; it cannot switch any of this off. That holds for
each name under which Vue passes a value to the prop, so for `body-text` as for `bodyText`. Nothing else is added: apart from an
unsafe link address, and rich text nested too deep to be sanitized, the server refuses nothing your file takes. A list or an
object where the block has a rich text is stored if your file takes it, with the texts in it sanitized.

What the server cannot know, it does not protect:

- A place only your file knows needs a mark of its own: without `format: "html"` or `x-kestrel-ref` there, a text is stored as
  sent and what it names can be deleted. That is a prop the component does not declare, and also one it declares without a
  field factory, such as `teaser: String`: it is neither sanitized nor checked.
- A block of a type without a component, and one whose `type` is no text, is stored as sent and not rendered.
- A body that is no list, such as `{ "blocks": […] }`, gets no protection at all, only the marks your file has.
  `kestrel upgrade check` names such a file.
- Only the `body` field is covered, not another `json` field that holds blocks.

A `$ref` in the file may name its part by a JSON Pointer, an `$id`, an address or an anchor, as long as the part is in the same
file. A `$dynamicRef` works where one part alone declares its `$dynamicAnchor` and holds the reference. With any other reference
the server does not start: the message names the file, the reference with its place and the cause. Refer to the part with `$ref`
and a JSON Pointer instead, such as `#/$defs/block`.

Where one part of the file describes blocks of several types, give a rich text there `format: "html"`. Said as plain text, it is
sanitized all the same, and the start logs `html-or-plain-text` with the place, since it may be plain text in one of the types.

Under `nuxt dev` the server restarts when such a file is added, changed or removed, and in a project that has one also when a
block's fields change.

Documents stored before a block change can break the schema of the next build: a renamed or deleted block
leaves nodes of an unknown type, the value of a removed prop, row field or slot stays on its nodes until a save of the
body, before which the admin asks (see "Stored values without a field" above). `kestrel upgrade data`
validates the stored body of `pages`, of every mounted collection without its own
`schemas/<name>.body.json` and of every single collection with the block editor (against its own file when it has one), and the
link addresses in the blocks of every body with such a file, in every locale, against the schema the project's own `app/blocks/*.vue` and
`shared/field-types.ts` build, and reports each mismatch as the warning `data/block-body`, per collection,
block type and prop, with the documents and locales and the migration helper to use (`renameBlock`,
`renameProp`, `omit`; see `docs/migrations.md`). Blocks that only a further layer of your project ships are
not known to this check and show as unknown types. When the schema cannot be built, a single
`data/block-body` warning says why the bodies were not checked. After every start the server checks the stored
body of every collection its validator has a `<collection>.body` schema for, in every locale, with that
validator and its limits, without delaying the start, and logs one warning with the number of documents that do
not match.

To catch a block change that breaks stored pages at build time, add the optional lock file
`schemas/pages.body.lock.json`: with it, `nuxt build` stops when a block or prop is removed, a field type changes,
a prop becomes required without a default, a required prop loses its default or the default changes of a prop that the
condition of a required prop reads, unless a new migration file answers the change or you release it with
`KESTREL_BLOCKS_LOCK=release nuxt build`, which rewrites the lock and prints the diff. Without the file nothing is
compared. `kestrel check` reports a violation as `block-lock`. See "Lock the block schema" in `docs/migrations.md`.

### Layouts and the editor preview

The admin renders the page inside an iframe on `/_preview/<key>?embed=1`, which uses your layout
(header, navigation, footer) and adds `class="kestrel-embed"` to `<html>`. With height "auto" the
iframe fills the preview pane and the page scrolls inside it, so a layout may keep its usual
`min-height: 100vh`; the embed class only neutralises the default body margin. The admin scales the iframe down on narrow panes and
sets `--kestrel-preview-zoom` (the scale, between 0 and 1) on `<html>`; CSS of your own that draws thin frames in
the preview can divide its width by it.

### Announcing and focusing a client-side navigation

After every client-side navigation to another path of the public site, a screen reader hears the new page and keyboard
focus starts at its content. The layer's `app/app.vue` renders `<NuxtRouteAnnouncer />`, a live region that announces
`document.title` once the new page is rendered, and a client plugin moves the focus to `#site-main` without scrolling.
No focus moves on the first load, on a navigation that only changes the query, on a navigation to a hash that names an
element of the page (also from another path, such as `/a` to `/b#team`), under `/admin`, or when the page has no
`#site-main`. A hash that names no element, such as a search link, counts as none. With a page transition the plugin
decides once the transition has ended.

Scrolling is the router's. Where its `scrollBehavior` answers a navigation to another path with `{ el: to.hash }` and
no element of the page has that id, the layer starts at the top instead; every other answer, a saved position of going
back included, stays as it is. This holds with
`kestrelRouteFocus: false` too. The error page focuses its own `main` when it replaces a page after a client-side navigation.

A project with its own `app/app.vue` replaces the layer's and needs `<NuxtRouteAnnouncer />` in it, outside
`<NuxtLayout>`; a `<NuxtRouteAnnouncer />` rendered anywhere else, such as in a layout, must be removed, or every
navigation is announced twice. A project with its own layout needs `<main id="site-main" tabindex="-1">` in it; the skip link
targets the same element. The default layout hides the focus ring of `#site-main` (`#site-main:focus { outline: none }`
in `site.css`); keep that rule or an equivalent when you replace the stylesheet.

### The site's own frame texts

The default layout, the error page and the preview carry a few texts of their own: the skip link and the labels
of the navigation and the language switch, the error page's headings, hint and buttons, and the preview's banner
and notices. They exist in German and English. For any other language, a project sets them in an optional file
`shared/site-i18n.ts`; `#kestrel/consumer-site-i18n` resolves to it when it exists and to an empty map when it does
not, like `shared/admin-i18n.ts` does for the admin:

```ts
// shared/site-i18n.ts
import { defineSiteI18n } from "#kestrel/collections-ui";

export default defineSiteI18n({
  fr: {
    skipLink: "Aller au contenu",
    navigationLabel: "Navigation principale",
    languageLabel: "Langue",
    notFound: "Page introuvable",
    home: "Retour à l'accueil",
  },
});
```

The keys are `skipLink`, `navigationLabel`, `languageLabel`, `notFound`, `forbidden`, `unavailable`, `error`, `home`,
`retryHint`, `reload`, `reference`, `previewBanner`, `previewMissingTitle`, `previewMissingBody`,
`previewUnknownBlock` (`{type}` stands for the block type), `previewBlockError` (in front of the cause),
`previewBlockCause` and `previewBlockSource` (the causes: an error in the block, a data source that is not reachable),
`previewLayoutError` and
`previewLayoutFix` (shown in place of a preview whose layout fails), `previewHiddenBlock` (the label of a
hidden block in the editor's preview), `previewHiddenBlocks` and `previewHiddenBlocksOne` (each with `{count}`, the
note of the preview tab about the hidden blocks it leaves out; the second for exactly one), `previewMissingImage` (the
text of the placeholder for a deleted image), and those of the search block ("Site search", §8.5): `searchLabel`,
`searchMore`, `searchLoading`, `searchEmpty` (with `{query}`), `searchEmptyCollection` (with `{query}` and
`{collection}`), `searchResults` and `searchResultsOne` (each with `{count}` and `{query}`), `searchPartial`, `searchIncomplete`,
`searchHint`, `searchError`, `searchRetry`, `searchUnavailable`, `searchNoScript`, `searchFilter` and `searchAll`; a key
that does not exist is a type error. The preview shows its texts (`previewBanner` to `previewMissingImage`) in the language of the editor's
admin, all others are in the page's. Each text is looked up on its own: the project's text for that language, then the built-in text
of that language, then the same for the default language and finally for English. A language you set only a few
texts for therefore shows those and the default language's text for the rest. A text that comes from another
language than the page's carries that language as its `lang` attribute, so a screen reader pronounces it right; the
error page's `<html lang>` is the language of its heading. Without the file, a site whose default language is
neither German nor English shows the English texts, and a page in a language with no texts of its own shows the
default language's. A project that replaces `layouts/default.vue` or `error.vue` keeps its own texts.

### Reading the current page from a layout or block

Layouts and components can read the currently rendered page via `useSitePage()`
(`layers/public/app/composables/useSite.ts`) — a `useState<PublicPageDocument | null>('site:page', ...)`, the
same pattern as `useSiteLocaleLinks()`. `[...slug].vue` and `_preview/[key].vue` both write it
reactively as the page resolves, so a header that needs a per-page value (a page-specific call-to-action
label and link, say) reads it the same way in both the live site and the editor's iframe preview:

```ts
const page = useSitePage()
const cta = computed(() => (page.value?.ctaLabel && page.value?.ctaLink ? { label: page.value.ctaLabel, link: page.value.ctaLink } : null))
```

`PublicPageDocument` carries an index signature (`[field: string]: unknown`), so a custom field like
`ctaLabel` is available without extending the type — cast it to your own field's type when reading it.
It is the page a visitor without a session receives, for every viewer: it has no `createdAt` or
`updatedAt`. Show a date on a page through a field of your content model.
In the editor preview, every renderable model field (everything not `editorOwned`) is live in the
preview iframe as you type, before the page is saved.

## 6. Declare image sizes and render them

`layers/public` ships `<KestrelImage>`, a component (not a block — you own your block library) that
renders `srcset`/`sizes` from the backend's generated WebP variants. Wrap it in your own block, the same
way `playground/app/blocks/Image.vue` does:

```vue
<!-- app/blocks/Image.vue -->
<script setup lang="ts">
defineProps({
  image: mediaField({ accept: "image", required: true }),
  alt: textField({}),
})
defineBlock({ label: "Image", imageSizes: [{ name: "content", width: 1200 }] })
</script>

<template>
  <KestrelImage v-if="image" :media="image" size="content" sizes="(min-width: 60rem) 60rem, 100vw" :alt="alt?.trim() || null" />
</template>
```

`alt` left out or `null` renders the alt text the image has in the media library; `""` renders `alt=""`, which marks
the image as decorative. An emptied text field is `null` (§5, "Emptied texts"), and the block passes
`alt?.trim() || null`, so an empty field and one that holds only spaces both mean "the library's alt text". An image is
decorative wherever it is used once its alt text in the media library stays empty; for a per-use switch, see
`KestrelImage` in `docs/architecture.md`.

A size belongs to the field whose picture it shows:

```ts
image: mediaField({ accept: "image", imageSizes: [{ name: "hero", width: 1920, height: 840, fit: "cover" }] }),
```

The admin then points out a chosen picture that is too small for it (see "Image sizes at the field" in
[`field-types.md`](field-types.md)). `defineBlock({ imageSizes: [...] })` declares sizes for the block as a whole, as
for a block that shows pictures of other entries. Both follow the same static-literal rule as
`defineProps`/`defineBlock` itself (no imported constants, no computed values).
For sizes needed outside a block's own template (a teaser list, a hero driven by other data), declare
them in `app/image-sizes.ts` instead:

```ts
// app/image-sizes.ts
export default defineImageSizes([
  { name: "teaser", width: 480, height: 320, fit: "cover", label: { en: "Teaser card", de: "Teaser-Karte" } },
  { name: "avatar", width: 96, height: 96, fit: "cover", quality: 90 },
])
```

Names follow `^[a-z][a-z0-9-]*$`; `fit: "cover"` requires a `height`; `quality` defaults to 82,
`fit` defaults to `"inside"`. Declaring the same name twice with a different spec, anywhere in the
app, fails the build. Both sources are scanned the same way `app/blocks/*.vue` is, and generate
`.nuxt/kestrel/image-sizes.json` — generated, **never hand-edited**, same rule as
`.nuxt/kestrel/pages.body.json`.

In the preview of a stored version of a page, `<KestrelImage>` shows `KestrelMissingImage` for an image the media
library no longer has; the published page, the static export and the editor's preview leave it out. The placeholder
takes the box of a size with `fit: "cover"`, and the attributes you give `<KestrelImage>`. To replace it, add your own
`app/components/KestrelMissingImage.vue`; it receives `width` and `height` where the size fixes them.

The optional `label` (a `Localized`, see [Admin language and labels](admin-i18n.md)) says what a size is
used for. The admin's crop editor shows it under the ratio of each crop tile, next to the labels of the
blocks that declare a size of that ratio, so an editor reads "Hero, Teaser card" under "3:2" rather than a bare
ratio, and the side column of the chosen tile repeats it in full under "Ratio 3:2". A size without a label that
no block declares, including one only kestrel knows, shows its name.
The label is for `app/image-sizes.ts` only; on a size in `defineBlock({ imageSizes })` it fails the build,
because the admin names that size after the block. It never reaches the backend: `imageSizes` and
`.nuxt/kestrel/image-sizes.json` stay as they are, and the labels are a separate export, `imageSizeLabels`,
of `#kestrel/blocks`. When two layers label the same size differently, the first layer's label is used
and the build prints a warning naming both files.

**Wiring the images module** is already done for you: `presetModuleConfig()` (§3) sets `publicPath:
"/media"` on both `media-default` and `images-default` as soon as the `images` feature is on, and, with
`delivery`, adds `publicCopy: { prefix: "site/" }` to both instead of a `media` option on
`delivery-static` (which the module no longer accepts). `/media` is served directly by kestrel-web's Node
server, next to the `/api` mount, not under it. Hand-written `modules` lists need it spelled out:

```ts
{ use: "@michaelthielemann/kestrel-media-default", config: { publicPath: "/media", publicCopy: { prefix: "site/" } } },
{ use: "@michaelthielemann/kestrel-images-default", config: { publicPath: "/media", publicCopy: { prefix: "site/" } } },
{ use: "@michaelthielemann/kestrel-delivery-static", config: { types: { pages: { omitHiddenBlocks: ["body"] } }, prefix: "site/", reservedPaths: ["/api", "/admin", "/media"] } }
```

A mismatch here — a wrong `publicPath`, a missing `publicCopy`, a trigger table that doesn't reach
`media.serve`/`images.serve` at `/media`, or `reservedPaths` missing one of `/api`, `/admin`, `/media` —
fails the boot outright, naming the problem.

**Register and sync**: a declared size lands in `.nuxt/kestrel/image-sizes.json` and in `#kestrel/blocks`'
`imageSizes`, and the Nitro plugin registers the declared set with the embedded backend at every boot. When
the set differs from the one the backend has from its configuration, which is the case after every restart
that declares sizes, the backend compares the variants it holds with the images it knows and starts a
background job that renders the missing ones, so a deployment that adds a size needs no manual step. That job
renders the new or changed size for every existing image and can run for a while on a large library. The "Synchronize" button on **System → Images** remains the manual way: it sends
the declared set to `PUT /admin/images/sizes` and starts the job again, both as one action
(`imagesRegisterAndSync`), gated by the `images.write` and `images.manage` permissions; use it, for
instance, after a job failed. Images uploaded later get every declared size on upload. Until a variant exists,
`KestrelImage` keeps serving the original file for that size; nothing breaks, the tab just shows the size as
not yet rendered.

**Plan the image sizes.** kestrel renders one variant per declared size for every image, and the five default
sizes (`thumb`, `small`, `medium`, `large`, `xl`) come on top of what the site declares, unless the `sizes` option
of `images-default` replaces them, in which case that list takes the place of the five. An image therefore has
`5 + n` variants for `n` declared sizes (a declared size named like a default one replaces it), and every upload
renders all of them. A new or changed size
renders that size for every existing image. A site with 50 formats of 4 widths each declares 200 sizes and
renders 205 variants per upload.

Declare one ladder of widths per aspect ratio and let the blocks share it. A `srcset` combines every size of
one ratio and one cut anyway, so a block that shows a 16:9 picture at 480 px and another that shows it at
1440 px both draw from the same four 16:9 sizes; a size of its own per block only adds variants the browser
never needs. For photographic content at about 0.15 bytes per pixel (measure your own images), a 3:2 original
costs:

| Declared sizes | Variants per image | Storage per image |
|---|---|---|
| none (the five defaults) | 5 | about 1 MB |
| three ratios (16:9, 4:3, 1:1), each with the widths 480, 960, 1440 and 1920 | 17 | about 3.4 MB |
| twelve ratios, one per block, with the same four widths | 53 | about 12 MB |

With 2,000 images that is about 2 GB, 7 GB and 25 GB, and the same number of files to render and to keep in a
replica or a backup. Fewer, shared ratios also keep the crop editor short, since it shows one tile per ratio.
Use `inside` sizes where a block does not need a fixed box: they keep the original's ratio and add no tile.

**Every media URL comes from the API as data.** A media item's `path`, and each of its `variants[].path`,
is the file's one public URL — build none of it from an id yourself. `pickImageSources` links whichever
variant a size names, in any state, since a listed path always resolves; there is nothing to rewrite for
a static export, so `delivery-static` stores rendered output byte for byte. Reference an item in content
only once its `available` is not `false` (an unavailable item has no variant paths yet, so a page would
link only the original). Reading a media item anonymously is by id only — `GET /api/media/:id` or
`GET /api/media?ids=…` — listing the library or its folders needs a signed-in caller holding
`media.list` (`media.*` grants it, and `presetModuleConfig()` adds it to every role that grants `media.read`) and answers `401` to a public request, `403` to an account without it.

**Focus and crop.** An editor can mark an image's focus and, per ratio of the `cover` sizes, a crop of its
own; kestrel's images-default renders every `cover` variant from it ("Focus and crop" in its README) and
`setMediaFraming` (`PUT /api/media/:id/framing`) stores it. `inside` sizes are never re-cut, so register a
`cover` size (`fit: "cover"` with a `height`, in `defineBlock({ imageSizes })` or `app/image-sizes.ts` as
above) wherever a box has a fixed ratio. A re-cut variant keeps its path and its `variants[].path` gets a
new `?v=` query once the new render is there; the query is opaque, so use the path as the API returns it.
The pages that show the image are published again.
`KestrelImage` sets `object-position` from the centre of `focus`, which visitors receive with the variants,
on the original and on every variant, so a box that crops them keeps the focus in view, and so does the
original that a `cover` variant's path serves until kestrel has cut it. A rendered `cover` variant fills a
box of its own aspect, where the position changes nothing.

**Art direction.** One image can be cut differently for different screens, say a landscape cut on wide
screens and a portrait cut on narrow ones. Pass `art`, a list of `{ media, size, sizes? }` entries, to
`<KestrelImage>`; `size` is the cut that applies when no entry matches:

```vue
<KestrelImage
  :media="image"
  size="hero-tall"
  :art="[{ media: '(min-width: 48rem)', size: 'hero-wide' }]"
  sizes="100vw"
  alt=""
/>
```

The component renders a `<picture>` with one `<source media>` per entry, in the order given (the browser takes
the first one that matches), and the `<img>` of `size` as the fallback. Every source takes `srcset`, `width` and
`height` from the variants of its own size by the rules below, so each `srcset` holds one aspect ratio and one cut
and the browser picks a width inside it only. An entry's `sizes` is the `sizes` attribute of its source; without
one the component's `sizes` applies. All sources come from the same media item, so they share its focus and its
crops: the `cover` sizes that the entries name decide the cut, which is why the ratios need `cover` sizes (see
"Focus and crop"). Without `art`, or with an empty list, the component renders a single `<img>`, with no
`<picture>` around it.

`class`, `style` and the other attributes go to the `<img>`, not to the `<picture>`. Give the image
`height: auto` in your CSS. With `art` the component does not set one inline `aspect-ratio`, which could not be
right for two sources; it adds a stylesheet rule to the page head that gives the image the aspect ratio of the
source the browser selects, and one for the fallback. The box therefore keeps its planned ratio while a variant
is still being rendered and its path serves the original, and does not jump when the variant arrives. The rule
also sets `display: block`, so the `<picture>` is as high as the image and leaves no gap below it. It has no
specificity, so an `aspect-ratio` or `display` in your own CSS wins over it. The `<picture>` is the element that
takes part in the layout of the parent; `grid-column`, `margin` or `flex` on the image's class do not reach it.
Your CSS reaches the `<img>`, including `<style scoped>` blocks of the component that uses `<KestrelImage>` and
of the components around it whose root it is. A `:slotted()` rule of a scoped component that holds the image in its
slot reaches the `<picture>` only.

A `srcset` lists only variants that show the same picture: those with the named variant's aspect ratio and
an equal `crop`, the part of the oriented original a variant's bytes show (`null` for the whole image or the
centred cut of its ratio). Two ratios are equal when the ranges their whole-pixel `width` and `height` round
from overlap, two crops when both are `null` or every edge lies within a pixel. A `cover` size whose cut stays
centred therefore shares the `inside` widths of its ratio: a 480×320 `teaser` on a large 3:2 original is
offered at 320, 480, 640, 1024, 1600 and 2400 pixels wide until a manual crop or the focus moves its cut, and
then its variants form a `srcset` of their own. Without a variant of the named size the original is the
reference. Its box is `framing.width` and `framing.height`, the original's dimensions after its EXIF
orientation. Without them (kestrel has not planned the item yet, or a grant leaves them out) it is the item's
`width` and `height`, turned when the uncut variants of the declared `inside` sizes show only the swapped
aspect. Without such a variant the declared `cover` sizes stay out of its `srcset` unless the original is
nearly square, while the variants of sizes the build does not declare stay in: for a photo with an EXIF
rotation, an undeclared `cover` size of its stored ratio (an orphaned size before `images.prune`, or one only
in images-default's own `sizes` config) enters that `srcset` with its cut, so declare an `inside` size the
site renders. When kestrel's listing and the bytes at a path can differ is described under "Which variants
show the same picture" in images-default's README. Without `variants[].crop` (a grant of your own),
`KestrelImage` groups by the declared sizes instead: a `cover` size's `srcset` lists the `cover` variants of
its exact ratio key, and other sizes leave declared `cover` variants out, so declare every `cover` size the
site renders here, not only in images-default's own `sizes` config. A call to
`pickImageSources(item, size, only)` from your own component reads the same declared sizes
(`#kestrel/image-sizes`) unless you pass them as the fourth argument.

The admin's crop editor opens from the media viewer ("Crop") and from the crop button on an image
chosen in a media field. It shows a focus tile and one tile per ratio of the `cover` sizes, each crop automatic
until it is set by hand; the chosen tile decides whether the stage draws the focus or moves the crop of that
ratio, with the fields in a column beside it. Opened from a media field in a block, it starts on the ratio of
the first image size the block declares that has one, so a block that lists `16:9` before `3:4` opens on `16:9`.
When the focus does not fit a ratio, the tile says so in a few words and the editor says why and what to do: draw
the focus flatter or narrower, or move, zoom out or reset a manual crop that hides it. That advice and the reset
stay in view at the end of the side column. Its help sits behind an info button and stays open or closed per
browser. Ratios are exact, so `1000x562` and `1600x900` get two tiles, and `KestrelImage` puts their variants
into one `srcset` only while both show the same crop. A crop narrower or lower than a size of its ratio delivers
that variant smaller, which the editor points out for every size kestrel renders (from
`GET /admin/images/sizes` when the role may read it, else the sizes the build declares). An original browsers
cannot display (TIFF) is shown from its largest finished variant that keeps the whole image, an `inside`
variant with the aspect of the oriented original, and the editor is offered once there is one. A WebP original
is shown from that variant as well and never itself, because browsers ignore its orientation tag while kestrel
applies it, and a mirrored or upside-down WebP keeps its width and height, so a rectangle set on the original
would land on the wrong part of the image. A variant whose `crop` is set shows a cut, not the whole image, and
is passed over. The editor is offered for a WebP original only once that variant is finished, so a build
without an `inside` size offers it for no WebP. While that variant renders again, the editor keeps showing the
one it opened with; with no such variant at all, it shows no picture and keeps the focus and the crops locked.
kestrel reports the oriented dimensions of an image (`framing.width`/`height`) once it plans its variants, so an
image whose variants were rendered before kestrel recorded them reports none until it is planned again (when a
size of it is added or its spec or format changes) or a framing is saved for it. For such an image of a type
browsers display, the editor loads the original and takes its displayed dimensions, which carry the
orientation, and keeps the focus and the crops locked until it has them. A WebP, TIFF or HEIC original of that
kind gets no editor until kestrel reports its dimensions. Without a `cover` size the editor offers
the focus alone and says why. Every action works with the pointer, touch or the keyboard, and the focus
and the crop take numbers too. While an editor drags, pinches or zooms with the wheel, the frame snaps to the
middle of the image and puts the focus on the middle or a third of the frame when it comes within 8 screen
pixels, and shows the guide it snapped to with a label (image centre, focus centre, focus on a third); holding
Alt places it freely, and the "Snap to guides" switch turns snapping off for that browser. The wheel zooms
finely, with Shift in large steps, and a trackpad pinch zooms in Chrome and Firefox (Ctrl with the wheel) as
in Safari (gesture events). The keys, the slider and the number fields never snap. The editor computes every cut
with `@michaelthielemann/kestrel-images-default/framing`, the functions the server renders with. A framing
belongs to the media item, so it applies wherever the image is used; the editor names how many records
use it. The media field's crop button is described in [`field-types.md`](field-types.md).

The editor saves for the `framing.updatedAt` it loaded. When the framing was stored elsewhere meanwhile, the focus and
each ratio count on their own: changes of different places are saved together, and where both changed the same place
the editor shows both versions as pictures and asks which one is saved. After the original was replaced, every change
made on the old picture is asked about that way, if the new picture has other dimensions or another file size (a
replacement with both unchanged goes unnoticed). A crop
chosen there is fitted to the new picture as the server fits a stored one, and the admin names the crops it limited or
removed.

See `docs/architecture.md#image-variants` for the validation rules, the discovery/registration split and
the `<KestrelImage>` prop and fallback rules in full.

**Rendering a non-image file** (video, audio, PDF — anything a `mediaField({ accept: ["video/*"] })` or
`mediaField({ accept: "any" })` holds):
there is no size or variant to pick, so read the item itself with `useMediaItem()` and use its `path`
directly, during server rendering:

```vue
<script setup lang="ts">
const props = defineProps({ video: mediaField({ accept: ["video/*"] }) });
const { data: videoItem } = await useMediaItem(() => props.video, useSiteLocale());
</script>

<template>
  <video v-if="videoItem" :src="videoItem.path" controls />
</template>
```

`videoItem` is `null` while no id is set and when the item does not exist (`404`). Any other failure of the read
sets `error` (`const { data, error } = …`), keeps `data` `null` and, during the server render, counts the page as one
with a render problem: the response header `x-kestrel-render-problems` carries it, and the static export refuses the
page (see "When a block cannot render"). A page rendered on request still answers `200` and renders without the item.

Never build the URL from the id yourself (`` `/api/media/${id}/file` ``, say): production serves no `/api`
route once the page is exported, so the file 404s.

## 7. Run it

```
pnpm install
pnpm dev
```
`layers/core`'s Nitro plugin boots the embedded Kestrel backend as the server starts and serves it
under `/api`; the admin UI is at `/admin`.

**First login**: `kestrel.config.ts`'s `authn-multi` module config carries a `bootstrap` user (see
`playground/kestrel.config.ts` — `admin` / `change-me` in the example). Log in with that, then create
further users from **System → Users** and change the bootstrap password.

**Where data lives**: SQLite database and blobstore under the app's `./data/` (git-ignored) — set by the
`persistence-sqlite` and `blobstore-*` module `config` in `kestrel.config.ts`.

**Building and deploying**: `nuxt build` produces a self-contained `.output`, started with
`node .output/server/index.mjs`. The JSON Schemas are inlined into the server bundle and no path of the
build machine is baked in, so the folder can be copied to another machine. Set `KESTREL_APP_ROOT` to
the directory that holds `data/` on the target (default: the process cwd); `here()` in
`kestrel.config.ts` and the `data/export` default resolve against it. Production also needs
`KESTREL_ADMIN_PASSWORD_HASH` and, for an S3 blobstore, the `KESTREL_S3_*` variables (§3) — a missing
one throws while the config loads, naming it. Set `NUXT_PUBLIC_SITE_URL` to the site's public URL so
the editor's preview links, every page's canonical link and `og:url`, `sitemap.xml` and `llms.txt` are
absolute, and set `KESTREL_ROBOTS_POLICY` (or `robots.policy`) to say what `robots.txt` allows (§8, "Index
files"). Static delivery (§8) requires
this production build; it cannot run against `nuxt dev`. The full operator's view — every environment
variable, what has to survive a redeploy, a systemd unit, a Containerfile, reverse-proxy settings,
backups and why there is no rolling restart — is [`docs/deployment.md`](deployment.md).

**Restricting access by IP**: two allowlists, empty by default (= open), read from the runtime config
`kestrel.access` — `NUXT_KESTREL_ACCESS_ADMIN` and `NUXT_KESTREL_ACCESS_SITE`, each a comma-separated list of
IPv4/IPv6 addresses or CIDR ranges (`203.0.113.0/24,2001:db8::/32,10.0.0.5`). `admin` guards `/admin/*`,
`/api/admin/*`, login/logout/me/users, the signed-in reads of the media library (`GET /api/media/folders`,
`GET /api/media/trash` and `GET /api/media` without `ids`) and every request under `/api` that is not a `GET`,
`HEAD` or `OPTIONS`; `site` guards everything else (public pages, anonymous reads, `GET /api/media?ids=…` and
`GET /api/media/:id`, `/api/health`; the hashed `/_nuxt/*` build assets are served before the check and stay
reachable). A blocked request gets a bare 403. The rule for writes covers a trigger of your own and a Nitro route in
`server/api/` alike, and it judges the path and the method alone: with `NUXT_KESTREL_ACCESS_ADMIN` set, a `POST`,
`PUT`, `PATCH` or `DELETE` under `/api/` from an address outside the list gets 403 in production, whoever the caller
is and however the pipeline authorizes it. Emptying the list is no way out, since it opens the sign-in and the admin
API to every address. Other reads under `/api/`, such as a search, stay in `site`; `/api/me`, `/api/users`,
`/api/admin/*` and the media folders, trash and list are admin reads. `ids` counts as given when any `ids` value
holds a non-empty entry between commas; with `anonymousList: "all"` in the `media-default` entry,
`GET /api/media` without `ids` stays in `site`.
A session is accepted only where the `admin` list admits it: while the list is set, a request the `site` list admits
from an address outside the `admin` list reaches its handler without `Authorization` and without the session cookie
(the other cookies stay), so a public read answers it as anonymous, without drafts or collections closed to
anonymous readers. Nitro's in-process requests keep both. `NUXT_KESTREL_ACCESS_SITE_CREDENTIALS=all`
(`kestrel.access.siteCredentials`, default `admin`) keeps them on every admitted request, so a valid session or
token is answered with the signed-in view from every address `site` admits.
An empty `admin` list leaves `/admin` and the sign-in open to every address; a production start logs one warning
for it, which adds that no second factor is active when the config has no `mfa-totp` entry, one with
`enforce: "none"`, or a `login` pipeline without `mfa.check`. The list stays empty by default and `nuxt dev` does not warn.
A path is judged after dot segments are resolved and each segment is decoded, so `/api/x/../users` counts as
`/api/users`; the API answers 400 to such a path in any case.
The client address is the socket peer. Behind a proxy you control, set `NUXT_KESTREL_ACCESS_TRUST_PROXY=true`
and `NUXT_KESTREL_ACCESS_PROXY_HOPS=<n>` (default 1) — the address is then the n-th `X-Forwarded-For` entry
counted from the right, i.e. the one your outermost trusted proxy appended; the left end is client-supplied
and never used. If your edge sets a dedicated header instead (`NUXT_KESTREL_ACCESS_TRUSTED_HEADER=cf-connecting-ip`,
or `x-real-ip` when your proxy sets it to the peer, as the nginx example in `docs/deployment.md` does), that
header wins; the edge must overwrite it on every request. Forwarding headers count only from a peer in
`NUXT_KESTREL_ACCESS_TRUSTED_PROXIES` (addresses or CIDR ranges, default loopback; a Unix socket counts as
loopback): a caller that bypasses the edge and reaches the port directly is judged by its own address, and
the server logs `forwarding header from <peer> ignored` once per peer and hour. A request from a trusted
proxy without the trusted header is refused with 403, with or without allowlists; only `GET /api/health`
and `GET /api/ready` are answered then, judged by the peer address against the `site` list and cut to
`{ ok }` or `{ ready }`, so health probes keep working. Under `_TRUST_PROXY` alone the same holds for a probe
that carries no `X-Forwarded-For` at all while the `site` list is set. `NUXT_KESTREL_ACCESS_PROBES=minimal`
answers a probe from outside the `site` list with `{ ok }` or `{ ready }` instead of 403. Nitro's in-process requests during SSR pass the
lists; the headers they pass on are believed for `ctx.ip`. The
same policy is handed to the embedded API handler, so `ctx.ip` (rate limiting) resolves to the same client
address as the allowlist check. An invalid entry stops the server at start. `nuxt dev` does not enforce the
lists; test them on a production build, which enforces them over TCP and over a Unix socket
(`NITRO_UNIX_SOCKET`) alike. Closing both lists
makes a deployment private (a static site served from nginx/S3 is outside this server and is restricted
there: nginx `allow`/`deny`, an S3 bucket policy with `aws:SourceIp`); closing only `admin` keeps the
website public.

**Health and readiness**: two probes come with the layer, no configuration needed.

| Endpoint | Meaning | 200 | Not 200 |
| --- | --- | --- | --- |
| `GET /api/health` | liveness — the process is up and no module reports it needs a restart | `{ ok: true, uptimeSeconds }` | `503 { ok: false, error, uptimeSeconds }` once a module's `health()` says the process cannot recover on its own |
| `GET /api/ready` | readiness — the backend booted and every module reports healthy | `{ ready: true, uptimeSeconds }` | `503 { ready: false, state, error? }` |

By default `error`, `state` and `uptimeSeconds` reach only a signed-in user with `system.manage` from inside the
`admin` list; every other caller gets `{ ok }` or `{ ready }`, a 503 of `/api/ready` with `code`
(`docs/deployment.md` §8). `NUXT_KESTREL_ACCESS_PROBE_DETAILS=all` answers every caller in full.

One more route comes with the layer, for the admin rather than for an operator:

| `GET /api/admin/schema` | the content model, UI hints, workflow and features in one answer | `{ locales, collections, features }` | `401` (and any other backend status) in the usual Kestrel error body, `503 { state, error? }` while the backend is booting or failed |

It needs a signed-in session; the admin sends the session cookie with its same-origin requests. It runs the preset pipeline `adminSchemaModel`
(`authn.requireUser`, `content.describeModel`) with the request headers and the client IP (resolved under
the same `NUXT_KESTREL_ACCESS_TRUST_PROXY`/`_PROXY_HOPS`/`_TRUSTED_HEADER`/`_TRUSTED_PROXIES` policy as every other backend
route, see above), so the session is checked by the backend, not by the Nitro layer. `collections` is the
array `serializeCollections()` produces, in the order of your `contentTypes`, each entry carrying
`editorOwned` and, where one is resolved, `workflow`. The 200 carries the same `cache-control: no-store`,
`x-content-type-options: nosniff` and `x-kestrel-run-id` headers as any backend answer. The response type
is `AdminSchema` from `#kestrel-admin/types/api`. You configure nothing for it.

`state` is `booting` (boot still running), `failed` (boot rejected) or `degraded` (booted, but
`kestrel.health()` reports a module unhealthy — a synchronous check with no I/O, never a database read).
Point a restart policy (Kubernetes `livenessProbe`, systemd, a process manager) at `/api/health` and
traffic routing (`readinessProbe`, load-balancer health check) at `/api/ready` — `/api/health` keeps
answering 200 while merely `degraded`, so that a failure a restart cannot fix does not turn into a restart
loop; it only turns 503 once a module's `health()` reports `restartRequired`.

A boot failure is logged on stderr as a JSON line (`"kestrel failed to boot"` with the failing module
and the reason), followed in every mode by a multi-line banner with a hint (`docs/architecture.md`), and,
outside `nuxt dev`, ends the process with exit code 1. In `nuxt dev` the server stays up and `/api/*` answers
503; fix the config and restart `nuxt dev`, because a failed boot is kept until the process is restarted.

### Checking a project without starting it

`@michaelthielemann/kestrel-cli` provides the `kestrel` command. Add it as a dev dependency at the same
range as `@michaelthielemann/kestrel` (the production server is the Nitro output and does not need it):

```
pnpm add -D @michaelthielemann/kestrel-cli
pnpm exec kestrel check
pnpm exec kestrel explain updatePage
```

The CLI finds this layer's plugin through the `kestrel` field of the layer's `package.json`, as long as
the layer is a direct dependency, and loads the project the way the server does: it copies the project
into a scratch directory, runs `nuxt prepare` there, resolves the layer's `#kestrel/*` aliases, applies the
schemas the build bundles, and boots the result without starting a trigger. Storage modules write into
the copy; the project itself is never written. Every command prints `plugins: @michaelthielemann/kestrel-web
<version>` so you can see which loader ran.

- `kestrel check` reports every boot problem at once, then what this layer's server refuses to start with
  beyond kestrel's own checks: a preset composition problem (the `preset/*` codes of `checkPreset()`),
  `site-model` (`site-default` disagrees with `shared/model`), `site-data` (`shared/data.ts` names a collection without
  data files; the other way round a warning), `admin-bootstrap` (login, logout or me not
  at its fixed route), `status-filter` (a public read that does not filter on the declared workflow; for a pipeline of your own a warning),
  `link-check` (a field the collection UI shows as a link whose write pipeline lacks the check), `date-range-schema`
  (a date range field checked with a schema for another mode than `shared/collections-ui` gives it) and
  `media-paths` (media routes this server cannot answer). A `field-grant-hint` warning names the fix for a
  field grant no pipeline cuts, a `pipeline-entry-hint` warning says that pipelines of your own belong in
  `pipelines/index.ts` when a trigger names a pipeline the project did not load, and a `preset/*` warning (the `warnings` of `checkPreset()`, which the server
  logs at start) names the fix for a configuration the server still starts with. It exits 1 on an error, which makes it a CI gate before `nuxt build`.
- `kestrel explain <pipeline>` shows a pipeline's steps with their atomic group, its triggers, the events
  it emits and the pipelines listening to them, with the queue lane each delivery runs on; `--json` and
  `--mermaid` are for tools and docs, and `--event <name>` starts from an event instead.
- `kestrel manifest` prints what the booted project describes: modules, contracts, pipelines, triggers.
- `kestrel openapi --mount /api` prints the project's HTTP API as an OpenAPI 3.1 document, every path under the `/api`
  mount the layer serves it at; `--out <file>` writes it to a file. Without `--mount` the paths start at the trigger's
  own path.

Two things the CLI does not check: the image sizes the server registers at start, and whether a static
export matches the running build; both need the running server. A project whose `nuxt.config.ts` extends
the layer through a relative path outside the project (the repository's own playground extends `..`)
cannot be loaded from a scratch copy.

## 7.5 Importing content

Between two kestrel-web sites, content, settings, media and users move with the `transfer` feature (§3, Features):
export the file from System → Import/Export on one site and import it on the other. The rest of this section is
for content from another source.

kestrel-web has no import tool for other sources. Moving the content of an older site into a new one is a script
that does what an editor's session does: it signs in, uploads files, saves pages and writes the settings through the HTTP API under
`/api`. [`examples/import-content.ts`](https://github.com/MichaelThielemann/kestrel-web/blob/main/examples/import-content.ts) in the kestrel-web repository is such a script, small
enough to copy and rewrite. It imports a made-up handbook (two images, a page with a subpage, an English
translation of the parent, a link from the subpage back to the parent, a navigation entry) into the playground
or into a project scaffolded with `create-kestrel`, and it can be run again without creating anything twice. The
file is not part of the npm package; run it from a checkout of the repository.

```
KESTREL_IMPORT_URL=http://localhost:3000 \
KESTREL_IMPORT_USERNAME=admin KESTREL_IMPORT_PASSWORD=change-me \
node examples/import-content.ts
```

Node 22.18 or newer runs the file as it is. The same file exports `importContent({ baseUrl, username, password, code? })`
for a test. Replace `LEGACY_IMAGES` and `LEGACY_PAGES` with your own source, and adjust `LOCALES` and the block types
to your model.

### Signing in

`POST /api/login` with `{ username, password }` answers `{ token, identity }`; every later request sends
`Authorization: Bearer <token>`. A session lasts 24 hours unless `sessionTtlSeconds` says otherwise (§3, option
`session`), and the script signs in once and does not sign in again, so an import that runs longer than the session fails with 401. For an account with a second factor
the login body also carries `code`, a current one-time code or a recovery code. A code is accepted once, so a second
run in the same 30-second step needs the next code. The login limit (§3, option `ratelimit`) counts every request to
`POST /api/login`; a script that signs in once stays far below it. The account needs the write permissions of the
collections it fills and `media.write`; the `admin` role has them. Answers 429 and 503 carry `Retry-After`, and the
script waits and repeats the request.

### Order

1. **Media.** `POST /api/media` takes `multipart/form-data` with a `file` and an optional `folder`; the answer holds
   the new `id`. The default limits are 5 MiB per file, `image/*` and `application/pdf`, and 20 files per request
   (the script sends one). With the `images` feature the variants are made after the upload: wait until
   `GET /api/media/:id` lists `variants` before the pages that show the image are published. A page rendered
   earlier is rendered again when the variants arrive, so waiting saves renders and does not change the outcome.
2. **Pages, parents before children.** `POST /api/pages` with `locale` set to the default language creates the page in
   that language. `parent` and `shareImage` take the id of an existing target. Create the parent first.
3. **Translations.** `PATCH /api/pages/:id` with `locale` and the localized fields (`slug`, `title`, `body`, `status`)
   of that language adds or changes only that language. `status` is per language, so each translation is published on
   its own.
4. **Links, second pass.** Write the bodies that contain links once every target has its id (see "Links and
   references").
5. **Settings.** Add the navigation entries once the pages exist.
6. **Publish.** With the `delivery` feature, `POST /api/admin/publish-all/pages` answers `{ marked }` and renders in
   the background; `GET /api/admin/publish-status/pages` reports `stale`, `rendering` and `failed`, and the script waits
   until `stale` and `rendering` stay at 0. When a page of the import fails to render, it stops and names the page, its language and the
   error, which `GET /api/admin/publish-status/pages/:id` reports per language. Without `delivery` the route does not exist and a page is live once its `status` is `published`.

### What the system assigns

`id`, `createdAt` and `updatedAt` are set by the system. A body that carries any of them is refused with 400. An
old id has to be kept as a field of its own in the content model if you still need it, and so does an old creation
date. The script keeps a map from old ids to new ones while it runs.

### Links and references

Four kinds of reference occur in imported content, and they behave differently on save.

| Reference | Written as | On save |
|---|---|---|
| a `ref` field such as `parent` or `shareImage` | the id of the target | an id that does not exist is refused with 400 `DANGLING_REF`, so targets come first |
| a media id inside a block, such as `{ "image": "<id>" }` | the media id | not checked: an unknown id is stored and shows as a missing image |
| a link inside rich text | `<a href="kestrel:pages:<id>">` | not checked: an unknown id is stored and is served as `href="#" data-kestrel-broken="pages:<id>"` |
| a link field, in a block or in the settings navigation | `{ "type": "internal", "collection": "pages", "id": "<id>" }` | resolved to a `path` when read |

An id of the old system can therefore sit in a body without any error. A link written with another scheme, say
`legacy:page:7`, is worse: the sanitizer allows only `http`, `https`, `mailto`, `tel` and `kestrel` in `href` and
drops the attribute, which leaves the link text without a link. That is why the script writes each body twice. The
first save replaces every legacy link by its text, so no body can carry an old id, and the second save writes the
body with `kestrel:pages:<id>` links once all targets exist. After the import, read a page with such a link from
`GET /api/site/<path>` and check that no `data-kestrel-broken` is left; the e2e spec for the example does this.

### Resuming after an interruption

The public path of a page is unique per language, so a script can look a page up before it creates it. `GET
/api/admin/pages/tree` lists every page with its parent and its paths per language. The script computes the path of
each source page (`/` + parent's slug + `/` + own slug), reuses the id found there and creates only what is missing.
A `POST` for a path that is taken answers 409 and names the page that holds it, so a script that skips the lookup
stops instead of duplicating. A translation is missing when `_translations` of `GET /api/admin/pages/:id` says so,
and a body is rewritten only if it differs from what the script would write. An interruption leaves at most pages
without their final bodies, which the second pass writes on the next run. A page that already sits at a computed
path is taken over, not duplicated, and the script replaces its body only when that body is one the script wrote
itself; any other body stops the import, unless `overwriteExisting` is set.

Media needs no lookup: uploading the same file again, with the same name and bytes into the same folder, answers the
item that exists with its original `id`. The same name with other bytes answers 409. The cost is that every file is
sent again.

There is no query by slug. The lists take `locale`, `limit`, `offset` and `sort` (`limit` is at most 200). For a collection other than `pages`, read `GET /api/admin/<name>` page by page and compare
the slugs in the script.

### Settings

`PUT /api/settings` replaces the whole document of one language. An import into a site that already has settings
reads them with `GET /api/settings?locale=<locale>`, adds its entries and writes everything back, as the script does for
the navigation. Three details come with that. The read resolves internal links and adds a `path` (and `broken`) to
them, which the schema refuses on write, so the script removes both. `expectedUpdatedAt=<updatedAt as read>` makes the
write fail with 409 when someone saved in between. And `title` is required, as is `mounts` when the model mounts a
collection (§3, "What the builder derives"). The script supplies a title for settings that were never saved but cannot
know what to mount, so a site with a mounted collection has its settings saved once in the admin before the import.

### Redirects from the old addresses

With the `redirects` feature, `PUT /api/redirects` replaces the list of rules, so read it first and append. A list holds
at most 1000 rules, and a rule matches the path only, never the query string. One wildcard rule for a whole section
(`/old/**` to `/new/$1`, §9) goes much further than one rule per page. The redirects the system creates itself when a
page's path changes do not count towards the 1000.

The editor warns on a rule whose source (a wildcard too) matches a live page: that address is then redirected, and
changes to the page no longer appear there. The warning sits at the rule, is tied to its From field and is announced once after a pause. The slug
field of a page names the stored rule that covers the address it would get, with a link to System > Redirects. Both
ask `matchRedirects`, so they reflect the reserved paths and the skipped rules of the server; without the pipeline or
the permission they show nothing.

### Time and volume

A save also updates the path index and, with `redirects`, the exported redirects, and that work grows with the
number of pages already there. In a measurement on a development machine, creating published
pages one after the other took about 2.4 seconds per 100 pages when the site held 800 pages and about 2.9 seconds
when it held 1,500. A large import takes longer than its size alone suggests, runs best as one sequential script, and
should be tried on a copy first. With `revisions`, each page also records one revision per save, two for a page
written twice.

## 8. Optional: static delivery

Add `@michaelthielemann/kestrel-delivery-static` (renders published pages to the blobstore on save) and
`packages/renderer-nuxt` (the `renderer@2` implementation it needs) if you want the public site rendered
to static HTML rather than served live. See `docs/architecture.md#static-delivery--renderer-contract`.

What a publish writes under the `delivery-static` `prefix` (default `site/`): the page HTML
(`<path>/index.html`), `redirects.json` (§9) and the complete Nuxt build assets directory (`_nuxt/…`,
respecting `app.baseURL`/`app.buildAssetsDir`), so a plain static server can deliver the site with
styles, scripts and hydration. Media is not part of a page publish: with the `delivery` feature,
`media-default` and `images-default` each keep their own public copy under the same prefix
(`publicCopy: { prefix: "site/" }`, §6) as soon as a file is stored or a variant is placed, independently
of any page referencing it. Rules that follow from that:

- **Publish from a production build only** (`nuxt build`, then `node .output/server/index.mjs`). A publish
  from `nuxt dev` fails with `renderer/nuxt: publishing requires a production build …` — the editor's
  live traffic light turns red with that message on every save in dev; that is expected.
- After a new build, the first start of a production server re-renders every page in the background, so
  the pages reference the new hashes; the assets of the new build are synced with the first render of the
  process.
- `app.cdnURL` set → the markup points at the CDN and no `_nuxt/` is written; `renderer-nuxt` config
  `assets: false` skips the sync when you serve `.output/public/_nuxt` yourself.
- Files from your `public/` directory (favicon, fonts) are not exported — serve `.output/public` next to
  `site/`, or put such files in the media library. `robots.txt` and `sitemap.xml` are written by the export
  (below) and replace a file of that name under the prefix; a `robots.txt` of your own needs `robots: false`,
  a `sitemap.xml` of your own `sitemap: false`, both set before the first start. The Node server answers a
  `public/robots.txt` or `public/sitemap.xml` before the exported one (below, "Served by the Node server").

Minimal nginx location for a filesystem blobstore (`root` = `<blobstore root>/site`):

```nginx
gzip on;
gzip_vary on;
gzip_types text/css text/javascript application/javascript image/svg+xml text/plain text/xml application/xml application/json;
gzip_static on;
location /_nuxt/ { expires 1y; add_header Cache-Control "public, immutable"; }
location ~ \.(meta\.json|kestrel-tmp)$ { return 404; }
location /media/ {
    root <blobstore root>/site;
    add_header X-Content-Type-Options nosniff always;
    add_header Content-Security-Policy "default-src 'none'; sandbox" always;
    add_header Cache-Control "public, max-age=31536000, immutable" always;
    location ~ \.(meta\.json|kestrel-tmp)$ { return 404; }
    location ~ ^/media/[^/]+/variants/ {
        root <blobstore root>/site;
        add_header X-Content-Type-Options nosniff always;
        add_header Content-Security-Policy "default-src 'none'; sandbox" always;
        add_header Cache-Control "no-cache" always;
    }
}
location / { charset utf-8; add_header Cache-Control "no-cache"; try_files $uri $uri/index.html =404; }
```

`charset utf-8` sends the charset the export writes in: without it, nginx serves `llms.txt` and
`llms-full.txt` as a bare `text/plain`, and a client that follows the HTTP default reads their UTF-8 titles as
Latin-1.

The three `gzip` lines compress page HTML, the build's CSS and JavaScript, SVG files and the index files as
they are served, about a quarter of their size for a typical page. nginx repeats that work on every request
(about 0.3 ms of CPU per page on one workstation at the default level). With `precompress: true` on the
`delivery-static` entry (`overrides: { "@michaelthielemann/kestrel-delivery-static": { precompress: true } }`) the
export also holds a `<file>.gz` next to every text file, and `gzip_static on;` in the same block serves it as it is
(about 0.02 ms). Set the option and `gzip_static` together, and only for a filesystem blobstore: a store behind
another service, such as S3, serves no copies. Without the option the export holds no precompressed copies and
`gzip_static` has nothing to serve. `application/json` compresses the search index; a
location that proxies the API keeps `gzip off`. `docs/deployment.md` §7.5 has the whole server block, including the proxied admin, and the
variant for an S3 blobstore.

Without more, an unknown path shows nginx's own English 404 page. `docs/deployment.md` §7.5 ("Serve the static
export") shows how to answer 404 with a `404.html` of the project instead.

Page HTML revalidates on every request (`no-cache`; the host answers 304 from its ETag), so a republished
page is seen at once, while `/_nuxt/` is hashed and immutable. Objects written by `delivery-static` carry no
cache header of their own; the host sets them. Answer an unknown path with 404, never with another page's
HTML: an SPA fallback such as `try_files $uri /index.html` breaks client navigation (see "What an exported
page requests" below).

The two security headers on `/media/` are mandatory whenever it shares an origin with `/admin`. Every
file an anonymous visitor may read — SVGs included — is served there, and a file opened directly runs any
script it holds on the site origin, where the admin's session cookie is readable by script. With
`delivery`, the preset builds only when `sanitizeSvg` strips an SVG's scripts before it is stored or SVG
uploads are denied (see the note below the feature table in §4); a hand-written module list must ensure
the same, and `media-default` refuses to boot otherwise. `nosniff` stops a file from being taken for another type, and
the CSP `sandbox` stops any script it holds from running. The Node server sends both on every
file at `/media/**` already; this block matches that when serving the export from a filesystem blobstore
instead. An original's URL never changes content once written and may be cached for a year; a variant
path holds the original's bytes until its render replaces them at the same URL, so it must revalidate
(`no-cache`) rather than being cached long. Deleting a file does not reach a cache that already holds it
— purge a CDN in front of the host when a file must disappear at once. `.kestrel-tmp` is the filesystem
blobstore's temporary-file suffix during an atomic replace; it is never a real key and must never be
served. The rule for both suffixes stands inside `/media/` too, because nginx tries the regex locations nested
in a matched prefix before the top-level ones; the variants location would otherwise serve them.

With `media.replaceOriginals`, an editor may replace an original's bytes at its URL, and the Node server then
answers an original `no-cache` with an `ETag` instead of `immutable`. The host must agree: one `Cache-Control`
for everything under `/media/`, with no nested variants location.

```nginx
location /media/ {
    root <blobstore root>/site;
    add_header X-Content-Type-Options nosniff always;
    add_header Content-Security-Policy "default-src 'none'; sandbox" always;
    add_header Cache-Control "no-cache" always;
    location ~ \.(meta\.json|kestrel-tmp)$ { return 404; }
}
```

Set it before the option is turned on: a browser or CDN that loaded an original as `immutable` keeps that copy for up
to a year, and a replaced file keeps showing its old version there until the entry expires or is purged. The host
costs only a conditional request per original; `docs/deployment.md` §7.5 gives the same change for the full server
block and for an S3 blobstore.

**What a failed publish or unpublish means.** Publishing and unpublishing are event pipelines now
(`publishPage`, `unpublishPage`), delivered by `events.relay` before the response — see the `delivery`
feature note above. A failed *publish* leaves the saved document as it was: the previous rendered output
stays live (or absent, for a new page) until a retry succeeds, and the editor's live status shows the
stale state with the error in its tooltip. A failed *unpublish* is the sharper case: `DELETE
/admin/pages/:id` still removes the document, its revisions and its indexes — the delete itself is not
rolled back — but the rendered page **stays reachable** until the retry runs. The admin says so
explicitly ("The page was deleted, but it is still online.") and points at System → Events with the
queue, or at System → Delivery without it. **`publishAllPages` does not repair this case**: it re-renders
every page that still exists and never removes an artefact whose document is already gone, so reach for the
queue's retry (or, without the queue, re-run the delivery module's own removal) instead of Publish All.

### Index files

Next to the pages, `delivery-static` writes up to these files under its `prefix`, all from published content only:

| file | holds | written from |
|---|---|---|
| `sitemap.xml` | one `<url>` per page and language: `<loc>`, `<lastmod>` from the document's `updatedAt`, and `hreflang` alternates (with `x-default` for the default locale) for a page in several languages | the database |
| `robots.txt` | `Allow: /` or `Disallow: /` by the robots policy, the `extra` lines, and `Sitemap: <siteUrl>/sitemap.xml` when a sitemap is written | the config |
| `llms.txt` | the index of https://llmstxt.org: H1 = `settings.title`, blockquote = `settings.description` (§3.5), then one section per delivered type with each page's `seo.title`/`title`, URL and `seo.description` | the database |
| `llms-full.txt` | with `llms.full`, every page's `<main>` content as Markdown; a page whose lists, quotes or formatted texts are inside each other too deep is listed without its text, which System → Delivery names | the rendered HTML |
| `_search/<locale>.json` | with `search`, every page's address, title, description, headings and `<main>` text, per language (§8.5, "Site search") | the rendered HTML |
| `_data/<collection>/<locale>.json` | with `data`, the public entries of a collection with the fields you name, per language (§8.5, "Collections as data files") | the database |

A page is listed while it serves a file: it has a path and its last render succeeded, or failed and still
serves the previous output (after a failed blob write, a format written before the failure can already hold the new render). Drafts and pages whose `seo.noindex` is set are left out. A site with nothing
to list gets no `sitemap.xml` and a `robots.txt` without the `Sitemap:` line. While published pages have no
rendered output yet (before the first render, or when every render failed), the lists stay as they are and
the export is recorded as skipped; `robots.txt` is still written.

**These files name or contain every delivered page.** A folder that only the web server protects (basic auth, an
address list) is open in them, `llms-full.txt` with its whole text. Put every such folder in `unlistedPaths` of
`presetModuleConfig()`: `unlistedPaths: ["/intern"]` leaves `/intern` and everything below it, not `/internet`, out of
`sitemap.xml`, `llms.txt`, `llms-full.txt`, the search index and the data files. An entry is compared with the delivered path, locale
prefix included; a changed list takes effect after a start.

**When they are written.** Never inside a save: every change that alters what they list asks for an
export (§4, the `delivery` notes), and the export runs on its own.

- With `eventsQueue` (create-kestrel's default), `sitemap.xml`, `robots.txt` and `llms.txt` are written about
  one second after a save: `refreshIndexes` waits 1000 ms after the first request, so a burst of saves
  gives one export, and runs in the `indexes` lane, so a site-wide re-render never delays it.
  `llms-full.txt` and the search index wait 3000 ms and run in the `pages` lane after the re-renders queued before
  them, since they read their HTML. The data files wait 1000 ms and run in a lane of their own. A page that was withdrawn leaves the search index with the index export, ahead of
  those re-renders.
- Without the queue, delivery-static's background loop writes `sitemap.xml`, `robots.txt` and `llms.txt` one
  second after the first request, before its next batch of renders, and `llms-full.txt` once no render is
  due. A failed export is retried after a backoff while the renders go on.
- Every start exports them once (`deliveryBuildCheck`), so a changed robots policy or a changed site URL is
  written at the next start. A changed site URL also re-renders every page.
- `resumeStalePages` (every five minutes) asks for an index export each run and writes only what changed,
  and asks for `llms-full.txt` again while its last export failed. It repairs a file whose export was lost,
  for example after a deleted page's export failed every attempt.

A failed export never fails a save and never stops a render; the queue retries it, and its outcome (time,
entries, error, skipped) is shown under System → Delivery.

**Served by the Node server.** The Node server answers `GET` and `HEAD` on `/sitemap.xml`, `/robots.txt`,
`/llms.txt` and `/llms-full.txt` with the file the last export wrote under the prefix, so a site started with
`nuxt dev` or with `node .output/server/index.mjs` serves what the static host serves: the same bytes, the
content type the export writes them with (`application/xml; charset=utf-8` for `sitemap.xml`,
`text/plain; charset=utf-8` for the others), shown inline, with an `ETag` (the file's SHA-256) and
`Cache-Control: no-cache`. A file the export has not written answers 404: `sitemap.xml` without a site URL
or with `sitemap: false`, `llms-full.txt` without `llms.full`, any of them before the first export. While the
blob store cannot be reached, the answer is 503. A request whose `If-None-Match` names the current `ETag` (one tag,
a list, a weak tag or `*`) gets an empty 304 to GET and to HEAD, with the `ETag` and `Cache-Control` kept; another tag
or a missing tag gets the 200 and the body. This needs `kestrel-h3` 7, which the layer requires. The files carry the CSP `sandbox` like every
inline file, so Chrome shows a served `sitemap.xml` as plain text without its XML tree; the bytes are the same,
and `view-source:` shows them. The site allowlist (`NUXT_KESTREL_ACCESS_SITE`) applies
to the exported files as to every page. A file of the same name in your `public/` directory is served first:
Nuxt answers its public files before any server route and before the allowlist, so a `public/robots.txt` of
your own is what the Node server sends, to every address, while the export still writes its own `robots.txt`
under the prefix unless `robots: false`. The Node server answers the four paths only while `app.baseURL` is
`/`; below another base URL they answer 404.
With `search`, the Node server answers `/_search/<locale>.json` the same way, through `serveSearchIndex`, and with
`data` `/_data/<collection>/<locale>.json` through `serveData`, both below `app.baseURL` where that is not `/`.
The preset's pipelines behind the four paths are `serveSitemapXml`, `serveRobotsTxt`, `serveLlmsTxt` and
`serveLlmsFullTxt`, each `delivery.readIndexFile:<file>`; they exist only with `delivery`, and without it the
four paths answer 404. Under `nuxt dev` no page is rendered, so `sitemap.xml` and `llms.txt` are there only
when a production start on the same data directory exported them; `robots.txt` is written after the first
save. Behind a static host that serves the export at the root, the host answers these paths itself and the
Node server never sees them.

**Dropped types and locales.** The recovery pass records the delivered types and the site's locales. When a type
leaves the delivered set or a locale leaves `locales`, the next pass takes the outputs of that type or locale
offline: their status rows become unpublish records and the files are removed at least `claimTtlSeconds` later,
except at a path that a delivered output serves by then. Adding the type or locale back and running **Publish all**
delivers the pages again. The pass waits while a delivered output is marked, rendering or not rendered yet (it logs that once per process), so a site that has just changed its locales or types takes nothing offline before its remaining pages exist; **Publish all** or a start with a new build renders the missing ones, and the next pass goes on. The first pass on a database that has no such record, such as the first one after the
upgrade to Kestrel 7, also takes offline the outputs of every type and locale that was dropped earlier; `kestrel
upgrade data` lists them (rule `data/undelivered-outputs`) before the upgrade.

**Leftover page files.** On a database from an earlier version, `resumeStalePages` removes once the page files
under `site/` that no page owns: every `index.<ext>` at a path that no published page has, such as the files an
older version left behind after a failed render followed by a slug change. It starts only after
`deliveryBuildCheck` ran in the process, while no page waits for a render or renders, and while every published
page has rendered output; one run records the paths and a run at least `claimTtlSeconds` later removes those
still unowned, logging each file. A new database never runs it. Afterwards a scan runs every `orphanScanSeconds`
(default 86400; `null` turns it off) that lists the same files and only reports them, as `orphans` of
`pagesStaleStatus` and in one warning in the log; it deletes nothing. The root `index.<ext>`, every file that is not
a page file (media copies, `robots.txt`, `sitemap.xml`, the llms files, `redirects.json`, `_nuxt/`), paths
under `reservedPaths` and directories that hold a `robots.txt`, `sitemap.xml` or `llms.txt` of their own stay.
Pages you placed under `site/` yourself, such as an uploaded microsite or an older export, are removed unless
their path is reserved. The preset reserves `/api`, `/admin` and `/media`, and an override replaces that list
instead of adding to it, so name all three with your own:
`overrides: { "@michaelthielemann/kestrel-delivery-static": { reservedPaths: ["/api", "/admin", "/media", "/microsite"] } }`.

**Site URL.** `NUXT_PUBLIC_SITE_URL` is the public site's absolute `http` or `https` URL, with a base path when
the site lives below the host's root (`https://example.org/site`), and the only place the site URL is set.
The pages read it as the runtime config `public.siteUrl` for their canonical link, `og:url` and `og:image`;
with `delivery`, `presetModuleConfig()` reads it while the config loads and passes it to `delivery-static` as
`siteUrl` for `sitemap.xml`, the `Sitemap:` line of `robots.txt` and `llms.txt`. The home page's URL is the
site URL plus `/`, every other page's is the site URL plus its path, without a trailing slash; `<loc>`,
`<link rel="canonical">` and `og:url` are built the same way, from `normalizeSiteUrl` and `pageUrl` of
`@michaelthielemann/kestrel-delivery-static/site-url`, so they always match. With `prefixPrimary = true` in
`shared/model`, the canonical link, `<loc>`, the exported path and every internal link carry the default locale's
prefix too (`/de/about`, the home page `/de`), and nothing is exported at `/`: the first render of each page
after the switch writes it under the prefix and removes the files at its old path, the root page
`<prefix>index.html` among them (the first start after the deploy re-renders every page in the background; until
that run has finished, old and new files exist side by side). A static host needs redirects from `/` to the default locale's home page and
from the old unprefixed paths to the prefixed ones. An override of a public read (`resolvePage`, `getSettings`,
`resolve<Name>`) needs `&prefixPrimary=true` in its `site.resolveLinks` rules, which `definePreset()` adds only
to its own steps; without it, internal links keep the unprefixed form. The Node server still answers a
default-locale path without the prefix, under the prefixed canonical link. With `delivery`, a value that is
not such a URL (no scheme, credentials, a query or a fragment) stops the config from loading. Without a site
URL no `sitemap.xml` is written, `llms.txt` lists paths instead of URLs, pages carry no canonical link or
`og:url`, and the server warns at start. Under `nuxt dev`, an empty `NUXT_PUBLIC_SITE_URL` stands for the
dev server's own origin: the protocol, host and port it listens on, with `app.baseURL` as the base path
(`http://localhost:3000`, `https://localhost:3000` with `--https`, `localhost` when it listens on every
interface, a bracketed address such as `http://[::1]:3000` for an IPv6 host). The pages' canonical link and
`og:url`, the admin's preview links and the site URL `delivery-static` builds the index files from all take
it, and the dev log names it once. A value you set always wins, and a production build never derives one.
When a hand-written `delivery-static` entry, or an override of its
`siteUrl`, holds another URL than the variable, the server warns at start, naming both. Every page also
carries `og:site_name`, the site settings title. The page sets its canonical link, `og:url` and `og:site_name`
with `tagPriority: "high"`, so they replace tags of the same key set in `app.vue`, a layout, a block or
`app.head`; to keep one of yours, give it the critical priority, for example
`useHead({ link: [{ rel: "canonical", href, tagPriority: "critical" }] })`.

**Robots policy.** `robots.policy` decides what `robots.txt` says: `allow` lets crawlers in, `disallow`
keeps them out. Without one, `presetModuleConfig()` takes the policy from `KESTREL_ROBOTS_POLICY` (`allow` or
`disallow`; any other value stops the config from loading, with or without `robots.policy`, and a value that
`robots.policy` or `robots: false` overrides is ignored with a warning at boot); with that unset too, it allows crawlers in a
production build and keeps them out under `nuxt dev`, and the server warns at start. A production build counts
as production whatever `NODE_ENV` the started process has: `nuxt build` fixes the value inside the server bundle,
so `node .output/server/index.mjs` without `NODE_ENV` allows crawlers too. A hand-written `delivery-static` entry
reads `KESTREL_ROBOTS_POLICY` only when its `robots.policy` comes from `envRobots()` (§3, "What the builder
expands to"); without `robots.policy` it takes its default from the running process's `NODE_ENV` instead and
keeps crawlers out without it, so give it `robots.policy` or set `NODE_ENV=production`. Set `disallow` explicitly on a staging
server that runs a production build.
`robots: false` leaves `robots.txt` to you, and `sitemap: false` `sitemap.xml`; set them before the first start,
which overwrites a file of that name under the prefix. `robots: false` leaves a `robots.txt` the export already
wrote in place: delete `<prefix>robots.txt` by hand. Crawlers read `robots.txt` only at the root of a host: with a
base path in the site URL, serve one at the host's root yourself. The Node server answers the four index files
from the export ("Served by the Node server" above), so a deployment that proxies the site to it needs nothing
more; a host in front of it may serve them itself (`docs/deployment.md` §7, "Index files"), and a static host for
the whole export serves them already.

Configure the llms files under `llms`: `full: true` writes `llms-full.txt`, `headings` maps a type to its
section heading (default: the type name). The editor's "SEO & GEO" section explains the double use to editors.

### What an exported page requests

An exported page loads its HTML, `/_nuxt/**` and `/media/**` and nothing else of the layer's; it never
calls `/api`. `<html>` carries `data-kestrel-delivery="static"`, and on such a page following a link fetches
the target page's exported HTML and takes the page's data from it — the same data a full load of that page
hydrates from. When the target cannot be used (missing, redirected, rendered by another build) the browser
loads it as a document and your host answers: the page, a redirect from your edge, or its 404. The design
is in `docs/architecture.md`, "Client navigation on a static page".

Each exported page is a snapshot of its last render, including the settings, navigation and language
links it embeds. Within one visit the header stays the one of the page the visitor entered on. A settings
change re-renders every page in the background; until the last of them is done, a visit can show pages of
different ages.

The layer guarantees, for your own code as well as its own: every `useAsyncData`/`useFetch` whose key the
server rendered for a page is found again on client navigation, and every read through `useApi()` that the
page's data does not cover fails locally — a 404 `ApiError` with code `STATIC_DELIVERY` and a console
warning naming the path — without sending a request. It cannot guarantee anything your code requests by
other means. Code that runs on exported pages follows these rules:

1. **Deterministic keys.** Derive a key from its inputs, and include the locale when the value depends on
   it. Never `useId()`, a random value or the time. A `watch` on the locale does not replace the locale in
   the key: inside a page the route is fixed for that page's instance, so the watch never fires.
2. **Fetch during server rendering.** `server: false`, `lazy` fetches after mount, `callOnce` and a manual
   `refresh()` are not in the page's data; on a static page they need a route your host serves.
3. **Read Kestrel through `useApi()`.** A raw `$fetch('/api/…')` bypasses the refusal above and reaches the
   host; use it only for a path the host forwards to the origin (§8.5, "Forwarding paths to the origin"). For media, use the file
   URLs an item carries (`path`, `variants[].path`); they resolve everywhere.
   Read the item itself with `useMediaItem()` or your own `useAsyncData` keyed by ids and locale, during
   server rendering, or pass inline `MediaItem`s. An item read only in the browser (a lightbox loading
   another item on click) is refused on a static page and yields `null`.
4. **Return a value.** Return `null` rather than `undefined`, and turn expected errors into values: a key
   whose handler failed on the server is `undefined` in the page's data and is fetched again in the browser.
5. **A custom `getCachedData` reads `nuxtApp.static.data`** outside hydration, as Nuxt's default does.
6. **Do not render by target.** `isStaticDelivery()` is for event handlers and `onMounted`, never for
   markup; the server renders every page as a live page.
7. **No route caching and no server components on exported pages.** An `isr` or `cache` route rule makes
   the publish fail with `RENDER_FAILED`; an island in a page's data would fetch `/__nuxt_island/…`.
8. **Nuxt pages that are not page documents are not exported.** Model them as pages, or route them to the
   origin.
9. **Runtime integrations exist only on the origin.** A proxy route rule or a form endpoint must be routed
   by the static host itself.
10. **Only public data in a page's data.** Everything a page's `useAsyncData` returns is exported with the
    page. Store the public shape (a `transform`), never whole API records with internal fields, and keep
    editor-only data out of the page model. The layer does so for its own keys: a media item keeps only the
    fields `toPublicMedia()` returns, a page those `toPublicPage()` returns. The server cuts the layer's
    reads for an anonymous render already; with the derived grants the transforms keep a signed-in editor's
    page data on the Node site equal to a visitor's (§4, "What a visitor without a session receives").
11. **Following a link transfers data, not state.** On a static page a navigation applies the target
    page's `useAsyncData`/`useFetch` results only. `useState` values the server set for the target page are
    not transferred; their initializers run again in the browser, as on the live site. Derive such state
    from `useAsyncData` results (a `computed`, or a `watchEffect` as `[...slug].vue` does for
    `useSiteLocaleLinks()` and `useSitePage()`); an initializer that fetches, reads the request or depends on
    server-only values produces a different value after a navigation than after a full load.

### Pages that show other content

A page shows more than its own document: the settings, the entries its blocks reference, lists, the paths
of the pages it links to, media. `delivery-static` records what each render read, per page and language,
and a change to any of it renders that page again, without the page being saved:

- A block that shows an entry of another collection (a lineup that lists speakers, a teaser of another page)
  is re-rendered when that entry changes, and so is a page that reads an entry through another one: a page
  whose lineup block reads the lineup and then its speakers depends on all of them. A draft entry the render
  read becomes visible in the export as soon as it is published.
- A change to the settings re-renders every page that reads them, which with the layer's site layout is
  every page. A media item's change (alt text, title, deletion, new variants) re-renders the pages that
  show it. A page whose path changes re-renders the pages that link to it.
- A page renders once per change, also when pages show each other; drafts are never rendered.

The rule for your own code: **what a page reads through `useApi()` during server rendering is what it
depends on.** Reads of your own backend's data made in another way are not tracked: a request to another
server, a cache you keep across requests (`defineCachedFunction`, `useStorage` and the like), or `$fetch`
with an absolute URL. Such a page is re-rendered only on its own save, a change to something else it reads,
or a deploy, or, at the latest, after `dependencies.maxAgeSeconds`: `presetModuleConfig()` sets one day, and
the five-minute recovery job re-renders every page last published longer ago. A list bounded by time
("upcoming events", `date >= now`) changes without any write; lower `maxAgeSeconds` through the complete
`dependencies` object in `overrides` of `presetModuleConfig()` to refresh such pages more often.

A consumer override that lets anonymous callers write a collection also lets them start re-renders of the
pages that show it; with the default inline event delivery, the marking runs inside their request.

The admin shows the state: System → Delivery counts the pages that wait for a re-render, those whose
re-render failed every attempt (with **Retry failed re-renders**) and those rendered before their
dependencies were recorded (a page from before this release, until its next render). The page editor's
delivery line says when its page waits or failed, and the dashboard links to System → Delivery when
re-renders failed.

Features that need data or a service after the page has loaded, such as a search or a form, are in §8.5.

### Redirects at the edge

With the `redirects` feature (§9), `redirects.json` lies next to the pages: written when a rule is saved or an
automatic redirect removed, before the answer, at the end of a publish-all, and after a moved page. With `eventsQueue`
that last write is a job of its own, once for all pages moved within a second: about a second later in an idle queue,
up to five minutes later behind a backlog (`docs/deployment.md` §10, "How long a moved page can answer 404").

With `delivery`, the file and the answer of `GET /redirects.json` redirect a moved page only to an address it is
delivered at. While its render is waiting or fails, the static host goes on showing the previous version where it lies,
and redirects the addresses the page had before that one to it. The preset sets `waitForDelivery: true` for
`redirects-default`, and `delivery.deliveredPaths` asks what is delivered in front of `redirects.export`,
`redirects.skipCurrent`, `redirects.render` and `redirects.listAuto`; Kestrel refuses to start when a pipeline with one
of them lacks it, naming the pipeline. The rules an editor writes do not wait, and the Node server redirects as soon as
the page has moved, since it renders the new address from the content. The admin says at which address the previous
version stays only while the redirects wait and no rule of an editor covers that address.

The redirects screen of the admin lists every automatic redirect and says at the ones the file does not lead to their
target why: a redirect that waits for its page, one that still leads to an earlier address of it, and one that a rule of
an editor or its own old address keeps out of the file.

The file is an array of
`{ from, pattern, target, status, maxAge? }`: `from` the rule's wildcard path (`*` one segment, `**` one or
more), `pattern` the same rule as an anchored regex, and `target` its replacement with `$1`, `$2`, … for
the wildcards. `maxAge` stands on the redirects of moved pages only: whatever answers one sends it as
`Cache-Control: private, max-age=<maxAge>` (§9, "How long a browser keeps a redirect"). A static host serves files; nothing there reads this list unless
something in front of it does. Three ways to do that, in the order to prefer them:

**Default: an edge handler.**
[`examples/nginx-njs`](https://github.com/MichaelThielemann/kestrel/tree/main/examples/nginx-njs) in the
backend repository is a reference nginx configuration for exactly this case: two `js_periodic` handlers
(nginx njs ≥ 0.8.1) fetch `redirects.json` on an interval and keep the last good list in a
`js_shared_dict_zone` shared across worker processes; a cold-start burst polls every two seconds until
the first successful fetch, then falls back to the steady interval. Every request is matched against
the list before it reaches the static host at all — a hit returns the 30x directly with `Location` set
from the wildcards of `from`, a miss falls through to the host unchanged. It matches `from` with the
same algorithm as the Node origin, in time proportional to the path, so no request path can make a
rule expensive. Point its `REDIRECTS_URL`
at the exported `<prefix>redirects.json` and `ORIGIN_UPSTREAM` at your static host; the example's own
README has the rest of the configuration and a smoke test. It needs an nginx build carrying the njs
module (`nginx-module-njs` on Alpine/Debian) at version 0.8.1 or newer — `njs -v` inside the image
reports it.

**Without njs: a generated `map`.** `pattern` and `target` are close to nginx's own `map` syntax, and the layer ships a
script that turns `redirects.json` into a configuration file with three of them: the status, the target and the
`Cache-Control` header of the first rule that matches.

```sh
node node_modules/@michaelthielemann/kestrel-web/cli/redirects-to-nginx-map.mjs redirects.json /etc/nginx/conf.d/redirects.conf
nginx -t && nginx -s reload
```

It needs Node and nothing else, so the file can be copied to the machine of the static host. It escapes what an editor
may write in a rule and nginx would read as its own syntax, such as `"`, `$` or a backslash of the pattern; do not
write the values into a configuration file unescaped. It writes the target percent-encoded, as the Node server sends
it: `/media/<id>/фото.jpg` as `/media/<id>/%D1%84%D0%BE%D1%82%D0%BE.jpg`. What a wildcard stands for goes into the
target the way nginx decoded it: a letter of another script leaves nginx as UTF-8, and a `%`, `?` or `#` there leads to
another address. A rule nginx could not hold, for example with a target over 4000
bytes, is left out and named on the error output with the cause.

Run it after every deploy (or whenever redirects change). The output belongs in the `http` context, where the files of
`/etc/nginx/conf.d/` are included. The `server` block that serves the static host gets these lines, ahead of
`location /`:

```nginx
  add_header Cache-Control $redirect_cache_control;
  if ($redirect_status = 301) { return 301 $redirect_target; }
  if ($redirect_status = 302) { return 302 $redirect_target; }
  if ($redirect_status = 307) { return 307 $redirect_target; }
  if ($redirect_status = 308) { return 308 $redirect_target; }
```

There is one line per status because `return` needs a literal status code, not a variable, and nginx sends no
header whose value is empty. A regex engine can take time that grows steeply with the path length for a rule
with several wildcards in one segment (`/p/*-*-*`) on a path that almost matches; keep nginx's request line limit
(`large_client_header_buffers`) small, or prefer the njs handler.

**Last resort: HTML stubs.** Where no edge configuration is reachable at all, write one HTML file per
*fixed* redirect at deploy time — `<from>/index.html` with `<meta http-equiv="refresh" content="0;
url=<to>">` and a visible link, `<to>` escaped for HTML in both. The host answers these `200`, not `30x`: a stub is a page that redirects
on load, not a redirect response, so it carries no `Location` header and most crawlers treat it as a much
weaker signal for transferring a moved URL's ranking than a real 301. It also only covers the literal
paths stubbed — a wildcard rule has no fixed set of paths to generate. Use it only where neither option
above is possible.

None of this is needed on the Node origin: its site pipeline answers a redirect before a page is even
resolved (below) — this section is only for a plain static host serving the exported `site/` directory
on its own.

A host answers a new rule at a different time: the Node origin at once, the njs handler after its next poll, a
generated `map` or HTML stubs after the next deploy, a plain static host never. A page whose address a rule covers is
recorded as redirected and left out of `sitemap.xml` and the llms files. Its file stays at the address as last
rendered unless you set `redirectedFiles: "remove"` (§3), which is meant for hosts that answer rules at once
(`docs/deployment.md`, "Redirects on a static host").

## 8.5 Dynamic features on delivered pages

A site delivered as static files has no server behind its pages. What a page can do after it has loaded is limited to
the data it came with, the files of the export, and the paths the static host forwards. The Node app stays
editorial: it takes no visitor data. This chapter covers what a page can still do, in the order to try it.

### Reading published data

**Data for visitors: the export first, the origin where chosen.** What visitors see comes from the export by
default: each page's HTML and data, the index files (§8, "Index files") and the public media files. A feature of your
own that needs data after load reads it from there. Reading from the origin's API instead is the second way, for data
the export does not hold.

On an exported page a read through `useApi()` is answered from the page's own data; one it does not hold is refused
locally with a 404 `ApiError` (code `STATIC_DELIVERY`) and sends no request (§8, "What an exported page requests").
The static host serves the export and nothing else, so a request to `/api/…` from such a page reaches the origin only
if the host forwards that path.

### Collections as data files

A collection without pages of its own (a team, opening hours, a price list) can be published as JSON files, which the
static site reads, lists and searches without the origin. `shared/data.ts` names the collections, and per collection
the fields everyone may read:

```ts
// shared/data.ts
import { defineCollectionData } from "#kestrel/collections-ui";
import { contentTypes } from "./model";

export default defineCollectionData(contentTypes, {
  team: {
    fields: ["name", "role", "bio", "photo", "department.name"],
    sort: ["name"],
    fallback: true,
  },
  departments: { fields: ["name"], sort: ["name"], fallback: true },
});
```

```ts
// kestrel.config.ts
import data from "./shared/data";

const modules = presetModuleConfig({ …, data });
export const preset = definePreset({ modules, …, data });
```

Pass it to both functions: the first writes the files, the second checks what they make public. The option needs the
`delivery` feature. The export then writes `_data/team/de.json` and one file per further language beside the pages; the
Node server answers the same address, and System → Delivery shows the last export as "Data files of the collections". The names are checked
against the content types while you type them, and a field that is not named is in no file.

| Option | |
|---|---|
| `fields` | required: a field by its name; `department.name` for a field of a referenced entry, whose collection must be published too; `openingHours[].day` for a member of a `json` field; `{ whole: "openingHours" }` for everything in it, also what is added later. A media field gives the object of the file, with address, size, alternative text and the variants |
| `sort` | the order, `-date` for descending |
| `where` | field values an entry needs besides its live state, such as `{ active: true }` |
| `itemsPerFile` | splits a large collection into `de.json`, `de.2.json` and so on |
| `fallback` | fills an empty field from the default language, while the entry is public there too |
| `search` | offers the entries to the site search as hits; without it the file is only published |
| `confirmPublic` | confirms what the files publish beyond the rights of a visitor, see below |

The third argument sets `warnBytes`, the size of a file above which an export logs a warning.

**Which entries are public.** With a workflow, those in its live state. A collection without a workflow has no such
state, so every stored entry is in the file; name a yes/no field in `where` to hold one back. An entry with a page of
its own is left out while its page is not delivered or lies under `unlistedPaths`; one whose page is `noindex` stays in
the file, but is no hit of the site search. A collection whose content is blocks cannot publish them.

**What the check compares.** The files are open to everyone. `definePreset()` compares them with what a visitor may read
through the API (§4, "What a visitor without a session receives") and stops the start for anything beyond it:

- a collection visitors have no `<name>.read` of: set `confirmPublic: true` on it. That opens the named fields in the
  files only. Granting `<name>.read` instead opens every field of the collection through the API, also the internal
  phone number, unless `roles.anonymousFields.<name>` limits them;
- a field your grant leaves out: name it, `confirmPublic: ["phone"]`, take it out of `fields`, or grant it;
- a media field, when your `roles.anonymousFields.media` leaves out something the file object has: the same, by the name of
  the field.

What you confirm is logged at every start and listed by `kestrel upgrade check`, so it can be reviewed in one place; a
confirmation nothing needs is a warning.

A hand-written module list carries the collections itself, in `data.collections` and `search.collections` of
`delivery-static`. The check stops the start when a `liveWhen` there leaves out the live state of the workflow
(`preset/data-live-differs`) or a condition of `where` (`preset/data-where-differs`), since entries you hold back would be
public, and warns when the site search does not name a collection with `search` (`preset/data-search-not-configured`) or
is off (`preset/data-search-off`).

The rest of the wiring is compared too. The start stops when `exclude` of `definePreset()` names `serveData`, which answers
the data files (`preset/data-route-excluded`; a pipeline of your own for that route belongs in `overrides`), and when `shared/data.ts` names a collection `delivery-static` writes no data
files of: a page that lists it would have no entries. It warns the other way round, when data files are written of a
collection `definePreset()` does not get (`preset/data-not-passed`) or `shared/data.ts` does not name. `kestrel check`
reports the comparison with `shared/data.ts` as `site-data`.

### Listing and searching a collection

`useCollectionData()` reads the data files in a block or a page. It is auto-imported, needs no `await`, and knows the names
of `shared/data.ts` and the type of every field:

```ts
const { items } = useCollectionData('team')                                                       // all entries
const { items } = useCollectionData('team', { filter: (m) => !role.value || m.role === role.value }) // follows the ref `role`
const { items, query } = useCollectionData('team', { search: ['name', 'role'], limit: 20 })       // a search over one collection
const { item } = useCollectionData('hours')                                                       // the entry of a `single`
```

A block that lists, filters and searches, to copy:

```vue
<!-- app/blocks/Team.vue -->
<script setup lang="ts">
defineBlock({ label: { en: 'Team', de: 'Team' }, icon: 'users', imageSizes: [{ name: 'portrait', width: 320, height: 320, fit: 'cover' }] })

const id = useId()
const input = useTemplateRef<HTMLInputElement>('input')
const list = useTemplateRef<HTMLUListElement>('list')

const department = ref('')
const { items: departments } = useCollectionData('departments')
const { items, total, status, query, marked, markedHtml, anchorOf, refresh, showMore } = useCollectionData('team', {
  filter: (member) => !department.value || member.department?.id === department.value,
  clearFilter: () => { department.value = '' },
  search: ['name', 'role', 'bio'],
  limit: 12,
  anchor: 'team-{id}',
})
const failed = computed(() => status.value === 'error' || status.value === 'unavailable')
const nobody = computed(() => status.value === 'ready' && total.value === 0 && !department.value && query.value.trim() === '')

function typed(event: Event) {
  if (event.target instanceof HTMLInputElement) query.value = event.target.value
}

async function more() {
  if (status.value === 'loading') return
  const first = items.value.length
  if (first === 0) input.value?.focus()
  const focused = document.activeElement
  await (failed.value ? refresh() : showMore())
  await nextTick()
  if (first === 0 || (document.activeElement !== focused && document.activeElement !== document.body)) return
  const next = list.value?.children[first] ?? (failed.value ? null : input.value)
  if (next instanceof HTMLElement) next.focus()
}
</script>

<template>
  <section class="team">
    <h2 :id="`${id}-heading`">Team</h2>
    <form v-if="!nobody" role="search" :aria-labelledby="`${id}-heading`" @submit.prevent>
      <label>Search <input ref="input" :value="query" type="search" autocomplete="off" @input="typed"></label>
      <label>Department
        <select v-model="department">
          <option value="">All</option>
          <option v-for="entry in departments" :key="entry.id" :value="entry.id" :lang="entry._lang?.name">{{ entry.name }}</option>
        </select>
      </label>
    </form>
    <p role="status" data-kestrel-search="off">
      <template v-if="status === 'loading'">Loading …</template>
      <template v-else-if="!failed">{{ total }} people</template>
    </p>
    <ul v-if="items.length" ref="list">
      <li v-for="member in items" :id="anchorOf(member)" :key="member.id" tabindex="-1">
        <KestrelImage v-if="member.photo" :media="member.photo" size="portrait" />
        <h3>
          <template v-for="(part, index) in marked(member, 'name')" :key="index"><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template>
        </h3>
        <KestrelRichtext v-if="member.bio" :lang="member._lang?.bio" :html="markedHtml(member, 'bio')" />
      </li>
    </ul>
    <p v-if="failed" role="alert">{{ items.length ? 'The list could not be loaded completely.' : 'The list could not be loaded.' }}</p>
    <button v-if="failed || items.length < total" type="button" :aria-disabled="status === 'loading' || undefined" @click="more">
      {{ status === 'loading' ? 'Loading …' : failed ? 'Try again' : 'Show more' }}
    </button>
    <noscript v-if="items.length < total">Without JavaScript the list shows only the first entries.</noscript>
  </section>
</template>

<style>
@media (scripting: none) {
  .team form,
  .team button { display: none; }
}
</style>
```

One button loads more and tries again, below the list: it keeps the focus while it loads and when that fails, and the
first new entry gets it afterwards. After a failed search the field gets it, since nobody is listed then. The number carries
`data-kestrel-search="off"`, so the site search does not find the page by it.

`playground/app/blocks/TeamList.vue` is the same block with styles and texts in two languages; its button and fields are
`SiteButton.vue` and `SiteField.vue` in `playground/app/components`, which the search block uses, too.

| Returned | |
|---|---|
| `items`, `item`, `total` | the listed entries, the first of them, and how many `filter` and `query` leave |
| `status` | `loading`, `ready`, `unavailable` (the site serves no data file of the collection; during the server render the export also refuses the page) or `error`. `items` keeps what is listed while more loads and when loading fails; for a query or a filter whose entries could not be loaded it is empty, so nobody looks like an answer to it. A file the list only wanted in the background fails without a word |
| `error` | why loading failed; of a failure during the server render, a production build tells the page only the status and its standard text |
| `refresh()` | reads the files again: after an error, or to follow a change while the page is open. When that fails, `status` is `error` and the list stays |
| `showMore()` | lists the next `limit` entries. The promise of both resolves once the entries are listed, or once loading them failed |
| `reveal(id)` | shows the list up to an entry and loads what that needs; resolves to `false` when the list has no such entry, also because `filter` or `query` leaves it out |
| `query` | the words to look up in the texts `search` names, from two characters; matching and ranking are those of the site search, the first text counts most |
| `marked(item, 'name')` | a text in segments `{ text, match }`, for `<mark>`; a rich text comes without its markup |
| `markedHtml(item, 'bio')` | a rich text with its markup and what `query` found in `<mark>`, for `<KestrelRichtext>` |
| `anchorOf(item)` | the `id` for the element of an entry, with the option `anchor` |

| Option | |
|---|---|
| `filter` | `(item) => boolean`; a change of a ref it reads lists again from the first entries |
| `clearFilter` | empties what `filter` reads; called when a link leads to an entry the filter leaves out |
| `sort` | a field, `'-field'` for descending, a ref to one of these, or `(a, b) => number`; without it, or with `''`, the order of `shared/data.ts` |
| `limit` | entries listed at first and added by `showMore()`; without it all |
| `search` | the text and rich text fields for `query`; `'department.name'` for one of a referenced entry |
| `anchor` | the id of an entry's element, such as `'team-{id}'`: the list then follows links to its entries, see below |
| `locale` | the language, the one of the page by default |

With `fallback` in `shared/data.ts`, `_lang` of an entry names the language of each field the default language filled, such
as `{ bio: 'de' }`; put it into the `lang` attribute, as above. The type of an entry is `CollectionDataItem<'team'>`, for a prop of a component of yours.

**What a page loads.** The entries are in the HTML the server renders, so the list works without JavaScript and is there
for search engines, and a page that lists entries is exported again when one of them changes. With `limit: 12` the HTML
carries twelve entries, and the browser loads the data file only when a visitor asks for more. `showMore()` reads a
split collection part by part; a query or another order reads all of it once. A `filter` or a compare function needs every
entry, so the browser loads the files once the page is shown; for a fixed selection such as "only active people", `where` in
`shared/data.ts` spares that. Without `limit` all entries are in the HTML; above a hundred the server log warns with the
name of the page: set one there. The words of a
query are not sent anywhere, and MiniSearch, the matching library, is loaded with the first of them.

**A link to an entry.** An address such as `/team#team-3f2a…`, the one a hit of the site search opens with `anchor`, names an
element that exists only while the entry is listed. With the option `anchor: 'team-{id}'`, the same as in `search.anchor` of
`shared/data.ts`, and `:id="anchorOf(member)"` on the element, the list follows such an address: on load, when it
changes, and when the same link is followed again. It lists the entry, scrolls to it and moves the focus there; style `:focus`
of the element to show which one is meant. A query or a filter that leaves the entry out is emptied, the filter by your
`clearFilter`. Where a page has two lists of the collection, only the first one names its elements and follows, so that no id
is there twice. Without JavaScript only the entries in the HTML can be reached that way.

A header that stays at the top while the page scrolls would cover the entry. Tell the browser its height:

```css
html { scroll-padding-top: 5rem; }
```

### Forwarding paths to the origin

**Hybrid: forwarding paths of the API to the origin.** A static host may forward the paths of the features of your
own that need the origin after load, and nothing else of `/api/`:

```nginx
location = /api/search {
  limit_req zone=api burst=40 nodelay;
  limit_req_status 429;
  proxy_pass https://origin.example.com;
  proxy_ssl_server_name on;
  proxy_ssl_verify on;
  proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;
  proxy_set_header Host origin.example.com;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

What crosses this hop runs over TLS with the origin's certificate verified. Plain `http://` is only acceptable when
the origin listens on the same machine (loopback). The origin sees the static host as its peer: configure it to trust
exactly that one proxy hop (`NUXT_KESTREL_ACCESS_TRUST_PROXY=true`, `NUXT_KESTREL_ACCESS_PROXY_HOPS=1`, see
[`deployment.md`](deployment.md)), or every visitor shares the proxy's address in the per-address limits and the
access lists.

Use it for features of your own that need the API after load (a search that reads live data). It changes nothing in the
exported app: navigation still reads the target pages' HTML, and `useApi()` reads stay refused on static
pages, forwarded paths included. Call a forwarded path with `$fetch` from an event handler or `onMounted`, not through
`useApi()`. It is not a replacement for static navigation: the public site would again depend on the origin
being up, every visitor could reach the forwarded paths, so the access list becomes the public boundary of those
paths, and one visit would mix the published snapshot with live data. Forward the paths one by one: a rule for the
whole of `/api/` would also pass the sign-in and the admin API of the origin to every visitor. A write under `/api/`
counts as admin (§7): with an `admin` list set, a visitor's `POST` through the host gets 403 at the origin, and
emptying that list to let it pass opens the sign-in and the admin API instead. The admin needs its own routing and
access list either way (`runtimeConfig.kestrel.access.admin`).

Each forwarded path is open to every visitor, so the host limits it. The `limit_req` lines count requests per
address in the zone `api` that [`deployment.md`](deployment.md) §7 defines and explains; define that zone, with its
`geo` and `map` blocks, on the static host as well. The zone counts only `GET` and `HEAD`, the reads; a request
with another method passes uncounted. A cache at the host takes repeated reads off the origin, but the
origin answers every request with `Cache-Control: no-store`: nginx's `proxy_cache` stores such an answer only with
`proxy_ignore_headers Cache-Control` and a `proxy_cache_valid` of its own, and only an answer that is the same for
every visitor belongs in it.

### Forms, search and third-party services

**Forms and search.** The layer ships no form, search or mail building block, and `anonymous` in `authz-roles` cannot be
granted a write permission. On a static site, a form posts to a service built for it, such as a form or mail service:
straight from the browser, or through a rule of the static host that forwards that one path to the service and not to
the origin. The Node app stays editorial and stores no visitor data. A route of your own in `server/api/` runs on the
origin and makes it a public write endpoint: visitors depend on it again, and it takes their data, so the warning above
applies in full. For a search of the site's own pages, see "Site search"; a search can also run at an external service
that reads the exported pages or the index files of the export (§8, "Index files"). Neither needs the origin.

Which of the two to take depends on who may see the address of the service. A form that posts straight from the
browser to the service needs nothing at the static host; the service's address is in the page. When the address
should stay out of the page, or the service wants a request from the site's own domain, the static host forwards
one path to it:

```nginx
limit_req_zone $binary_remote_addr zone=contact:1m rate=6r/m;

location = /contact {
  limit_req zone=contact burst=3 nodelay;
  limit_req_status 429;
  proxy_pass https://forms.example.net/f/your-form-id;
  proxy_ssl_server_name on;
  proxy_ssl_verify on;
  proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;
  proxy_set_header Host forms.example.net;
}
```

`limit_req_zone` goes in the `http` block. The zone `api` of [`deployment.md`](deployment.md) §7 counts only reads, so a
path that takes `POST` needs a zone of its own, as above; behind a CDN or load balancer, key it on the real client
address (`$binary_remote_addr` is the peer's). The origin is not involved: the request goes from the static host to the
service, and the service's own account holds the submissions. The same rule serves any other third-party service a
page calls after load, such as an embedded map's API or a newsletter sign-up: forward the one path, verify the
certificate, limit it at the host.

A route of your own on the origin that writes is not reached from the static host while the `admin` list is set: the
request counts as an admin access (see "Forwarding paths to the origin").

### Site search

`useSiteSearch()` searches the pages of a site in the visitor's browser, and the entries of collections without pages
that `shared/data.ts` offers with `search`. It reads one JSON file per language from the
site itself, `/_search/<locale>.json` below `app.baseURL`, the file `kestrel-delivery-static` writes with its `search`
option:

```json
{ "version": 1, "locale": "de", "entries": [{ "url": "/leistungen", "title": "…", "description": "…", "headings": ["…"], "text": "…" }] }
```

`search: true` in `presetModuleConfig()` turns it on: the export writes the files, the Node server answers
`GET`/`HEAD /_search/:file` with them, and System → Delivery shows the last export as "Search index". It needs the
`delivery` feature; `search: { maxTextChars, warnBytes }` cuts the text per page and sets the size a warning is logged
at. With hits from more than one collection the file carries a name for each, which visitors read: the plural in
`shared/collections-ui.ts`, or your own in `search: { labels: { blog: { de: "Neuigkeiten", en: "News" } } }`. A name is needed
in every language of the site; the start stops for one that has none. A collection without pages is named in
`search.label` of `shared/data.ts`. `create-kestrel` sets it in a project with `delivery`. A page of the site opts out with `seo.noindex`, which also
takes it out of search engines; a block that repeats other pages' teasers carries `data-kestrel-search="off"`.

**Entries without a page.** With `search` in `shared/data.ts` ("Collections as data files"), the index file names the data
files of the collection, and the search reads them after it: their texts are not written twice. A hit opens the page the
entry has of its own (`pageField`), else the page that lists the entries (`page`), at the element `anchor` names. An entry
is no hit without a title, and none while the page it would open is not in the index file, because it is not published
or set to `noindex`. When the list starts with a part of its entries, give it the option `anchor` ("A link to an
entry"), or the hit opens the top of the page. A page that lists an entry holds its words too; it is left out of the hits
when the entries it lists hold all that was found on it, unless a word is in its title or description. Among the hits of
its own collection it stays, so the numbers of the collections can add up to more than `totalOfAll`.

The file is fetched on the first search or on `warm()`, kept for the tab and asked for again after five minutes. The
matching library, MiniSearch, is loaded with it: a site that does not use the composable ships none of it. The only
requests are those for the files, the same for every visitor; the term is not sent, stored, logged or written into the
address (unless `fragment` asks for it, below). The static host should answer the file with `Cache-Control: no-cache`, so that a withdrawn page does not live
on in caches. The strict `script-src 'self'` and `connect-src 'self'` are enough.

Under `nuxt dev` no page is rendered, so no index is written: the search answers from the files a production start on
the same data directory exported, and is `unavailable` where there are none.

```ts
const { query, status, total, totalOfAll, hits, collections, collection, searched, partial, incomplete, tooShort, showMore, submit, warm, retry, clear } = useSiteSearch()
```

- `query` is shared by every user of the composable and survives a client-side navigation.
- `status` is `idle` (no search, and always on the server), `loading`, `ready`, `unavailable` (no file, or one of
  another version) or `error` (the file could not be fetched; `retry()` asks again).
- `hits` holds `{ key, url, collection, title, excerpt, lang, score }`, best first, `limit` at a time; `showMore()` adds as many
  again and `total` counts all of them. Use `key` as the `:key` of a list. `title` and `excerpt` are lists of `{ text, match }`: render each `text` as text, with
  `<mark>` around a match. Do not render them as HTML. `lang.title` and `lang.excerpt` name the language of an entry's texts
  that the default language filled, for the `lang` attribute.
- `collections` holds `{ name, label, count }` for every collection the file names, `count` being its hits; `collection`
  on a hit is its `{ name, label }`, or `null` where the file names none. Set `collection.value = 'blog'` to narrow `hits`
  and `total` to one, and `null` for all of them. The counts and `totalOfAll` do not follow the choice, so a filter can
  show them beside each other. A choice stays for the next query and is not shared with other searches.
- `searched` is the query `hits` and `total` answer; name it beside them, not `query`, which runs ahead until the next
  search. `partial` says that no hit holds every word, so each holds only some. `incomplete` says that a data file is
  missing or could not be fetched, so entries may be absent from the hits; `retry()` fetches it again. `tooShort` says that `query` holds
  something, but too little to search.
- `submit()` searches without waiting. How many hits `showMore()` had revealed for a query is kept in memory, so
  going back shows as many again.
- A field bound with `v-model` gets no text while a phone keyboard is composing a word: bind `:value` and `@input`.

| Option | Default | |
|---|---|---|
| `locale` | the page's | a string, ref or getter |
| `limit` | 10 | hits per step |
| `minLength` | 2 | characters before a query searches |
| `debounceMs` | 150 | wait after the last change of the query |
| `excerptLength` | 180 | characters |
| `prefix` | `true` | a word matches as the start of a longer one |
| `fuzzy` | 0.2 | share of a word's length that may be misspelt, from 4 characters; `false` turns it off |
| `infix` | `true` | a word matches inside a longer one, from 4 characters |
| `boost` | `{ title: 4, headings: 2, description: 1.5, text: 1 }` | field weights |
| `normalize` | lower case, `ß` as `ss`, German umlauts written out, accents dropped | `(token, locale) => string`, replaces it |
| `collection` | `null` | the name of the collection to narrow the hits to, such as `'blog'` for a search in the blog alone, or a ref of yours that holds the choice |
| `fragment` | `false` | a name such as `'suche'`: the term is kept in the address as `#suche=…` |

**A link to a search.** With `useSiteSearch({ fragment: 'suche' })`, `/suche#suche=Anfahrt` opens the page with that
term in the field and its hits. While a visitor types, the address follows after `debounceMs`, without a history entry
per keystroke; an empty field removes the part. Other parts of the fragment and anchors of the page stay, so a term
typed on `/suche#kontakt` gives `/suche#kontakt&suche=Anfahrt`; opening such an address does not jump to the anchor.
Back, forward and a changed fragment are followed; a jump to an anchor keeps the search, and the address without a
fragment empties the field. A link carries at most 200 characters, so a longer term comes back cut. In the search
block of `create-kestrel`, pass the option to its `useSiteSearch()` call.

The address is rewritten without the router, so `route.hash` and `route.fullPath` lag behind it until the next
navigation. A navigation of your own that changes only the query, `router.push({ query, hash: route.hash })` included,
takes the term out of the address and empties the field.

A browser sends the fragment neither to a server nor in a `Referer` header, and Kestrel's insights record server runs
only. The term is then part of the address all the same: it is in the visitor's history and bookmarks, vue-router
keeps the address, fragment included, in `sessionStorage` with the scroll position it remembers on navigating, the
reload after a deploy can keep it there too, and a script on the page that reads `location.href`, such as web
analytics, sees it. Where such a script records addresses, have it drop the fragment, or leave the option off.

A page or an entry has to hold every word of the query, or any word when none holds all. A page that holds the words as they are
or as word starts ranks above one that holds them only inside a word or misspelt. Where no page holds every word, the
score decides, behind which come the pages that hold none of the words as they are.

Limits: there is no stemming; a long compound does not find its parts ("Baugenehmigung" does not find "Genehmigung
für den Bau"); "mull" is not the start of "Müll", which is compared as "muell" in German; inside a word at most 50
different words are looked up. A page set to `noindex` is not in the file, so it is not in the search either.

**The search block.** `create-kestrel` writes `app/blocks/Search.vue` into a project with `delivery`: a labelled search
field, the number of hits, the hits as a list of links (with the path where two have the same title) and a button for
more; the number is also announced to screen readers. Where the hits come from several collections, each says from which
one, and radio buttons above the list narrow them: "All (12)", "Pages (8)", "Blog (4)". An editor can turn them off in the
block. Its button and its field are components of their own, `app/components/SiteButton.vue` and `SiteField.vue`. All three are
files of your project, so a later change to the starter's block does not reach them. Its texts are
site texts ("The site's own frame texts", §5). While `incomplete`, it says so beside the number and offers to try again.

### A rate limit of your own

A pipeline of your own can carry a limit like the layer's pipelines: a bucket in the config of
`kestrel-ratelimit-memory` and the step `ratelimit.check:<bucket>` in the pipeline. Every preset carries the module;
add the bucket through `overrides`:

```ts
// kestrel.config.ts
const modules = presetModuleConfig({
  // …
  features,
  overrides: {
    "@michaelthielemann/kestrel-ratelimit-memory": {
      buckets: {
        login: { limit: 20, windowSeconds: 60 },
        loginAccount: { limit: 10, windowSeconds: 300, maxBlockSeconds: 900, key: "username", field: "username", counts: "failures", knownDevices: { limit: 10, windowSeconds: 300, maxBlockSeconds: 900 } },
        passwordCheck: { limit: 5, windowSeconds: 300, maxBlockSeconds: 900, key: "identity", counts: "failures" },
        greet: { limit: 30, windowSeconds: 60 },
      },
    },
  },
});

// pipelines/index.ts: the pipeline of "Adding an endpoint of your own" (§4), limited per client address
const greetPipeline = definePipeline({
  name: "greet",
  steps: ["ratelimit.check:greet", "authn.requireUser", "authz.requireRole", "authz.require:settings.read", "greet.say"],
});
```

The override replaces `buckets` as a whole. What `ratelimit` in `presetModuleConfig()` sets for `login`,
`loginAccount` and `passwordCheck` then no longer applies, and a layer bucket the override leaves out comes back with
the layer's default limits. That is why the example writes the three out in full, with the defaults; `field` is the
same field as `session.identifier` (`username` unless authn-multi logs in by another one); change their
numbers there, or leave the option and the override's copy in step. `key` and `counts` belong to the definition of a
bucket and are never filled in: a `passwordCheck` with only limits would count every request per address and no longer
guard the current password, and a `loginAccount` with only limits fails to boot. A bucket without `key` counts per
client address; `key: "username"` and `"identity"` are for sign-in and signed-in checks (see the module's README).

The bucket's name is checked at start: a pipeline that names a bucket the config does not define stops the server
with `unknown bucket`. The in-memory counters belong to one process; with several processes each counts on its own.

## 9. Optional: redirects

Add `redirects: { kind: "single", fields: { rules: { type: "json" } } }` to your content model and
enable the `redirects` feature (§4) to let editors manage SEO redirects. `presetModuleConfig()` (§3)
then adds `@michaelthielemann/kestrel-redirects-default` with the `site/` prefix, and the preset wires
the pipelines, triggers and `redirects.rules` schema; you only own the content type. A hand-written
`modules` list has to carry the module itself (see the long form in §3). Rules are edited under **System → Redirects** as a repeater (`from` / `to` /
`status`); a matching request to `GET /site/*path` is answered with `{ redirect: { to, status, maxAge? } }` instead
of a page, and `[...slug].vue` turns that into a real 30x via `navigateTo`. See
`docs/architecture.md#redirects`.

This is the Node origin's own resolution and needs nothing further. With static delivery (§8), the same
rules are also exported as `redirects.json` for a plain static host to apply — see "Redirects at the
edge" in §8.

**How long a browser keeps a redirect.** A browser may keep a 301 or 308 without a `Cache-Control` header for good;
Chromium keeps it across a restart. A page that is moved and later moved back would then send it to and fro between the
kept redirect and the new one. The redirect of a moved page therefore carries `maxAge`, and the Node origin sends it as
`Cache-Control: private, max-age=3600`, so that this ends after an hour at the latest. Change the seconds with
`overrides: { "@michaelthielemann/kestrel-redirects-default": { autoMaxAge: 600 } }`, let a browser keep nothing with
`0`, or leave the header out with `false`. `private` keeps the redirect out of a shared cache in front of the server,
which would answer every visitor with it for that long (`docs/deployment.md` §7.5). The rules of an editor are sent
without the header: for an address that may get a page again, choose the status 302 or 307, which a browser asks for
each time.

**Reserved sources.** An edge handler (§8) answers every request through `redirects.json` before the static host or the
Node server sees it, so a rule that took over a path the server serves itself would redirect the site's own
requests. The preset therefore hands redirects-default the list in "What the builder derives" (§3) as
`reservedPaths`. System → Redirects refuses a `from` that equals one of them, lies below one or can match
one through a wildcard (`/admin/x`, `/*/login`, `/**`) with the message of its row; `/administration` stays
allowed. A site that moves the build assets with `app.buildAssetsDir` or `app.baseURL`, in `nuxt.config.ts` or through
`NUXT_APP_BUILD_ASSETS_DIR` and `NUXT_APP_BASE_URL` at build time, sets `buildAssetsPath` (§3) to the same path
or sets the variables at start too, because a path the site serves as `/assets/…` is not protected by the
default `/_nuxt`.

A rule already stored under a reserved path is neither applied by the Node origin nor exported to
`redirects.json`; the server logs each skipped row. `kestrel upgrade data` does not report these rows in a
kestrel-web project, so check the rules under System → Redirects against the list before upgrading. A wildcard in the first segment (`/*/old-page`) always can match a reserved
path, so write such a rule once per prefix (`/de/old-page`, `/en/old-page`).

## 9.5 Internal links in `settings`

A custom `schemas/settings.navigation.json` in your app root wins over the layer default (§3), and
`presetSchemas()` gives you no warning when the two have drifted apart: a schema that does not accept
the `{ label, link, target?, children? }` entries the admin UI emits makes every `PUT /settings` write
fail with a 400. Delete the file to fall back to the preset default, or keep it in step with
`layers/core/schemas/settings.navigation.json`.

`site.resolveLinks` doesn't only resolve `link`-typed values — it also rewrites any `kestrel:<type>:<id>`
string it finds inside a document's other fields (plain strings, richtext HTML hrefs, and JSON blobs
alike), replacing it with the resolved path or `null`. The admin loads the settings from `getAnySettings`, which
resolves nothing, so the form holds the stored reference and a save keeps it. A `getAnySettings` of your own must not
run `site.resolveLinks` either: `stripLinkResolution` (`layers/admin/app/utils/edit-form.ts`) strips only
`path`/`broken` off `link`-typed values, and a string field would be saved with the resolved path.

## 10. Optional: schema evolution / migrations

The full guide is `docs/migrations.md`; this section is the short version.

When a block's props or a collection's fields change shape, existing documents still carry the old
shape — the editor drops unknown block props on save rather than rejecting the whole document, so an
un-migrated change loses data quietly instead of blocking the save. A migration file rewrites every
affected document, once, on boot (or on demand from the admin).

Enable the `migrations` feature and pass the list of your migration files, and optionally the run mode, to
`presetModuleConfig()`:

```ts
// kestrel.config.ts
import { migrations } from "#kestrel/migrations";

const modules = presetModuleConfig({
  // …
  migrations: {
    migrations,
    mode: process.env.KESTREL_MIGRATIONS ?? (process.env.NODE_ENV === "production" ? "check" : "apply"),
  },
});
```

A config that writes its module entries by hand lists `@michaelthielemann/kestrel-migrations-default` in
`kestrel.config.ts`/`kestrel.modules.ts` itself, which still works; see §3 (your own responsibility):

```ts
// kestrel.config.ts
import { migrations } from "#kestrel/migrations";

{
  use: "@michaelthielemann/kestrel-migrations-default",
  config: {
    migrations,
    mode: process.env.KESTREL_MIGRATIONS ?? (process.env.NODE_ENV === "production" ? "check" : "apply"),
    chunk: 50,
  },
}
```

An entry whose list is empty while `migrations/` holds files would run none of them; the start refuses to boot in that case.

`mode` must be exactly `"apply"`, `"check"` or `"off"` (the config is strict — any other value refuses to boot); `chunk` (1–500, default 50) is the page size used while walking a collection. `"apply"` applies
every pending migration on boot; `"check"` refuses to boot with the list of pending migrations instead;
`"off"` skips migrations entirely. The module's own default, when `mode` is left out of its config
altogether, is `"apply"` in every environment — it has no built-in `NODE_ENV` awareness. Safety in
production comes from wiring `mode` explicitly, as the example above does
(`process.env.NODE_ENV === "production" ? "check" : "apply"`); with that wiring, a production deploy has
to set `KESTREL_MIGRATIONS=apply` deliberately to apply pending migrations rather than just failing to
boot with a report of what's pending. A database that holds no document yet boots either way.

Drop one `.ts` file per migration in `migrations/` at the app root (configurable via
`kestrel: { migrationsDir: "..." }` in `nuxt.config.ts`, like `blockImagesDir`) — `layers/core` collects
them, sorted by filename, into `#kestrel/migrations` (only `kestrel.config.ts` imports that alias; migration files import their helpers from `@michaelthielemann/kestrel-migrations-default/helpers`). A migration is a pure function from document to
document (or `null` for "unchanged"), run once per document and per saved locale:

```ts
// migrations/2026-09-02-apartment-images.ts
import { defineMigration, mapBlocks, omit } from "@michaelthielemann/kestrel-migrations-default/helpers";

export default defineMigration({
  id: "2026-09-02-apartment-images",
  collection: "pages",
  up: ({ document }) =>
    mapBlocks(document, "serviced-apartments", (block) => {
      const props = block.props ?? {};
      const images = Array.isArray(props.images) ? props.images : [];
      const [first, ...rest] = Array.isArray(props.categories) ? (props.categories as Record<string, unknown>[]) : [];
      return { ...block, props: { ...omit(props, "images"), categories: first ? [{ ...first, images }, ...rest] : [] } };
    }),
});
```

Renaming a block type is `renameBlock(document, from, to)`; renaming a prop within a block is
`renameProp(block, from, to)`, typically inside `mapBlocks`. There is no `down` — roll back through
replication/point-in-time restore, not a migration.

**System → Migrations** (admin-only, hidden unless the feature is on) lists the ledger (id, applied-at,
document count, duration) and the pending migrations, with a dry run (counts documents that would change,
writes nothing) and an apply button (confirm, then run, then refresh) — see
`docs/architecture.md#content-migrations`.

## 11. Upgrading

kestrel-web and the Kestrel backend move together: a kestrel-web release depends on one Kestrel major
line (currently `^7.0.0`, which any 7.x from 7.0.0 on satisfies), so bump `@michaelthielemann/kestrel` — and any
`@michaelthielemann/kestrel-*` package you list yourself, such as `kestrel-insights` — in the same step as
`@michaelthielemann/kestrel-web`. The Kestrel packages are released together, but the ranges do not force
them onto one version: a partial update, such as the core alone, boots without a message as long as no step
or contract is missing. Only a missing step or contract fails the boot, naming it; a 6.x module package under
a 7.x core fails that way, so update across the major boundary all together. `kestrel check` reports the
partial update before it ships: a `mixed-versions` warning names each backend package whose installed version
differs from the core's, with both versions, and `--fail-on warning` turns it into a failing exit. In a
kestrel-web project it compares the copy that sits below the `kestrel-web` package, which is the one that
loads. Update the packages together (`pnpm update` without a package name does) and install with
`--frozen-lockfile`.

1. Read `CHANGELOG.md` from your current version upwards. It is the only place that records behaviour
   changes; everything in `docs/` describes the current version only. `### Breaking` entries name what a
   consumer has to change.
2. Update the dependencies, then `pnpm install`.
3. `nuxt typecheck`. Renamed steps, features and preset options are typed, so most breakage surfaces
   here rather than at runtime — a step name that no longer exists fails in `overrides`, and a feature
   name that no longer exists fails in `features`.
4. `nuxt build`, then boot it once. The preset validates its own composition at boot: a feature without
   its module, a declared workflow that never reached `definePreset`, and a misconfigured `publicPath`
   are all reported with the collection or option named.
5. Run the migrations (§10) a changed content shape needs, and click **Synchronize** under
   **System → Images** if the release changed your image sizes (§6).

`@michaelthielemann/kestrel-renderer-nuxt` is versioned separately but released together with the layer;
it is an ordinary dependency and needs no attention unless you pinned it yourself.

`kestrel upgrade check --from-host <version>` names the layer version the project comes from. Every rule of the
layer declares the layer version in which the change it reports arrived, and a run leaves out the rules that
version has already passed: with `--from-host 3.0.1`, only what arrived after 3.0.1 is reported. A rule that
compares the project with the installed layer (`preset/problem`, `preset/override-drift`) has no such version
and always runs. Without `--from-host` every rule runs. The flag needs
`@michaelthielemann/kestrel-cli` 6.1 or later; layer 4 needs `@michaelthielemann/kestrel-cli` 7, which loads its
plugin.

### 3.x → 4.0

`kestrel upgrade`, the command of `@michaelthielemann/kestrel-cli`, runs this layer's rules through the plugin the
layer registers in its `package.json` (the `kestrel` field), so the layer has to be installed first:

1. `pnpm add @michaelthielemann/kestrel-web@^4` in a branch, together with the Kestrel packages the layer asks for;
   `@michaelthielemann/kestrel-cli` moves to `^7` with them, since version 6 of the command refuses the layer's plugin.
2. `pnpm exec kestrel upgrade check --from <kestrel version> --from-host <layer version>` (for example
   `--from 6.0.1 --from-host 3.0.1`) reports what arrived after the versions you name, in the layer and in Kestrel.
   Without the two flags every rule runs. `fix --write` applies what it can with a preview; the rest is yours.
3. `nuxt typecheck`, `nuxt build`, boot it once, log in.

The layer's rules for this step are `preset/delivery-dependencies`, `preset/robots-policy`, `preset/restore-checksum`, `preset/audit-retention`, `preset/authn-storage-migrations`, `deps/workspace-entries`,
`deps/nuxt-floor`, `deps/workspace-review`, `site/raw-html`, `admin/field-registry`, `migrations/wiring`, `preset/renderer-fetch-timeout`, `server/status-filter-failure`, `runtime/access-defaults`, `preset/translation-delete-permission`, `preset/own-body-schema` and `preset/write-precondition`, and the rule `contracts/persistence-v2` of Kestrel, which lists a module of your own that requires or optionally uses `persistence@1` (error, manual); `preset/problem`, `preset/override-drift`, `preset/data-public-beyond-grants` and `preset/relation-settings-unused` compare the
project with the installed layer and run for every starting version. The `### Breaking` entries of `CHANGELOG.md` name
what else a consumer changes by hand.

**A page shows only the values of its own language.** In 3.x an empty field of a published translation took the value of
the default language: on the page, in the static export, in the search files, the sitemap and `llms.txt`. In 4.0 it stays
empty ("Untranslated pages", §2). This includes the SEO details: a translation without SEO details of its own, whose
default language is hidden from search engines, was hidden with it and is open to them after the update. Before the
update, run `pnpm exec kestrel upgrade data` on a copy of the database. It names these translations
(`data/inherited-noindex`) and those with other fields that only the default language fills (`data/inherited-values`).
Switch on "Hide from search engines" in each translation that is to stay hidden, fill the fields that are to be on
the page, and save both before the update. `fallback=true` in `site.resolve`, `site.resolveLinks`,
`site.route`, `content.get` or `content.list` of a page or a mounted collection, where visitors reach it, in an override,
a patch or a pipeline of your own, and `fallback: true` of a `delivery-static` entry,
stop the start with `preset/page-fallback`; take the option out. A new build renders every page again, so the static
files follow with the first start.

Two admin strings of 3.x are gone: `seo.descriptionPlaceholder` and `richtext.linkUrl`. A text of your own for one
of them in your `shared/admin-i18n.ts` overrides is not shown any more and `nuxt typecheck` rejects the key; delete it. The
visible label of the link address is `richtext.linkTarget`.

The first start after the update rebuilds the reference index, because the rows of the collections' repeaters are in it now.
The start waits one second at most; a longer rebuild runs beside the requests, so the process is ready, pages are delivered
and editors save. Until it is done, whatever a reference could forbid answers 503 with
`details.reason: "reference-index-building"`: deleting entries, media and folders, the usage lists, emptying the media trash
and the report of missing targets. The admin says so in those places, locks what would delete something that might be in
use, shows the progress under **System** and lifts the lock by itself; moving a file to the media trash and deleting one
translation stay open. `/api/health` and `/api/ready` carry `progress` (the work, its percentage and
whether the last attempt failed). A script that deletes right after a deployment repeats the request after the
`Retry-After` of that answer. How long the rebuild takes grows with the stored references: a synthetic run with 80
references per entry took in the order of 3 s for 2,000 entries and 20 s for 10,000 on an idle desktop machine, and 17 s
for 2,000 on a loaded one. Every later start skips it.

While a migration is not applied, the same requests answer 503 with `details.reason:
"reference-index-migration-pending"`, the ids in `details.migrations` and `retryable: false`. Apply the migration (§10);
waiting does not help.

Where the stored page addresses have to be rebuilt (a first start, a changed route or a restore), saving, deleting and
mounting entries that have a route answer 503 with `details.reason: "site-paths-building"` and a `Retry-After` until it is
done. The health answer lists it in `progress` as `path index`.

Four checks that warned in 3.x stop the start in 4.0. `pnpm exec kestrel check` reports each of them as an error
before the first boot: `collection-layout` for a collection `fieldLayout` (or a repeater layout) that leaves out a
declared field or names one twice, `preset/unchecked-field-schema` for a field schema no write pipeline runs,
`status-filter` for a pipeline of your own that an HTTP trigger reaches and that reads a collection with a workflow
without its filter, and `preset/replica-site-id-unset` for a `replication` feature without a `siteId` (below). A block whose `fieldLayout` leaves out a field fails `nuxt build`, naming the block file, and
`kestrel check` reports it as `block-layout`.

`preset/problem` carries three refusals that 3.x let through: an override that drops a guard step
(`preset/override-drops-guard`) or a write companion (`preset/override-drops-write-companion`), and a hand-written
module list without `kestrel-ratelimit-memory` (`preset/missing-ratelimit`), which every preset needs since the rate
limits are part of the base (§4, "Features"). It also reports an override whose content write does not require the
stored version (`preset/write-without-precondition`): every content write of the preset refuses a request without
`?expectedUpdatedAt=` since 4.0, as does a write of the texts of a file or of the focus and crops of an image, and `preset/write-precondition` names
the pipelines. It reports the relation settings of a `fieldOverrides` entry that never worked as well
(`preset/relation-many`, `preset/relation-without-reference`, `preset/relation-without-target`, §4, "Errors and
warnings"), bounds that exclude each other (`preset/field-bounds-conflict`), and `preset/relation-settings-unused` warns about those without effect. A project that set `unlimitedLogin: true` passes it to
`presetModuleConfig()` as well, through one `PresetPipelineChanges` object, or Kestrel refuses to boot `login`.

New database files and their copies are readable by their owner only since 4.0, and so are the replica and the transfer
files of a filesystem blobstore. No rule reports it: check which other user reads them, such as a backup program, and
follow "Who can read the files" in `docs/deployment.md` §3, which also closes the files that exist. A
`backup-blobstore` entry of your own names its `key` in `privatePrefixes` of the blobstore.

A project with the `replication` feature has to name each environment's replica: `replication-sqlite` 7 refuses to start
without a `siteId`, and `preset/problem` reports `preset/replica-site-id-unset` for an entry without one, with the
`replication` feature on and `KESTREL_REPLICA_SITE_ID` unset or empty, or with a hand-written entry that leaves it
out. Pass `replication: envReplication()` to `presetModuleConfig()` and set `KESTREL_REPLICA_SITE_ID` in every
environment to a value of its own, read from a setting that is not part of the blobstore's credentials, as
`create-kestrel` does. The first start of an environment writes it into the replica as `replica.json` and takes over
a replica that has none, so the environment that owns an existing replica starts first. `kestrel-ops` 7 records that
name in each backup and refuses to place a backup under a replica of another site; a 6.x backup records none and is
placed with a warning line. `docs/deployment.md` §9 has the rest.

`pathsMovedRedirects` asks for `redirects.json` with `redirects.requestRefresh`, and the new pipeline `refreshRedirects`
(`redirects.skipCurrent`, `events.emit:redirects.autoRecorded` with `delivery`, `redirects.export`) writes it. What
a project changed around the export moves along:

- An override `pathsMovedRedirects: ["redirects.recordMoves", "redirects.export", …]` still starts without `delivery` and
  writes the file once per moved page, which an import of many pages feels. With `delivery` Kestrel refuses to start, as
  the list below says. For the bundled export, end it with
  `"redirects.requestRefresh"`, and move steps that followed `redirects.export` into an override of `refreshRedirects`.
  Keep `events.emit:redirects.autoRecorded` before `redirects.export` there.
- A `patches` entry with `pipeline: "pathsMovedRedirects"` and the anchor `"redirects.export"` stops the start with
  `preset/patch`; it takes `pipeline: "refreshRedirects"`. Its steps run once for many moves, and `ctx.payload.moves`
  is not there.
- A `delayMs` written by hand takes `refreshRedirects: 1000`, or spreads `delaysFor(features)`.
- Code that reads `redirects.json` right after a page moved has to wait for the write: about a second in an idle queue,
  up to five minutes behind a backlog. The Node server answers the redirect from the database as soon as the move is
  recorded.

With `redirects` and `delivery`, the redirect of a moved page is published once the page is delivered at its new address
(§8, "Redirects at the edge"). `presetModuleConfig()` switches that on, and the pipelines the preset composes carry the
step it needs. Kestrel refuses to start a project with a pipeline of its own that lists the redirects without
`delivery.deliveredPaths`, with a message that names the pipeline. Look for these places:

- An override of `setRedirects`, `listAutoRedirects`, `removeAutoRedirect`, `renderRedirects`, `refreshRedirects` or
  `publishAllPages`, or of `pathsMovedRedirects` that still ends with `redirects.export`: put
  `"delivery.deliveredPaths"` directly in front of the first of `redirects.skipCurrent`, `redirects.export`,
  `redirects.render` and `redirects.listAuto`.
- A pipeline of your own, or a `patches` entry that adds one of the four steps to another pipeline: the same.
- A module list written by hand: give the `kestrel-redirects-default` entry `waitForDelivery: true`. Without it the
  preset leaves the step out, the redirect is published at the move, and the start warns with
  `redirects-before-delivery`.
- Triggers written by hand: add `{ event: "delivery.pathsChanged", pipeline: "refreshRedirects" }`. Kestrel refuses to
  start without it.

A module of your own that requires or optionally uses `persistence@1` fails the start, with a message that names the
`persistence@2` provider: rebuild it against `@michaelthielemann/kestrel-contracts` 7 and import
`PERSISTENCE` from `@michaelthielemann/kestrel-contracts/persistence2`. `findMany` counts only with
`withTotal: true` now, so a read of `total` passes the option and a call that passed `withTotal: false` drops it. The
stored data does not change; the indexes a model declares (§2) are built once, at the first start.

A 2.x project upgrades to 3.x first, with `@michaelthielemann/kestrel-web@^3` and
`npx @michaelthielemann/kestrel-cli@6 upgrade`: the rules for that step are not part of this version, and the 3.0.0
entries of `CHANGELOG.md` list its changes.

A `dependencies` object on `kestrel-delivery-static` that you write yourself, in `kestrel.config.ts` or as an
`overrides` entry of `presetModuleConfig()`, replaces the one the preset builds. Since the preset sets
`maxAgeSeconds: 86400` (§4, "`delivery` and the pages that show a change"), such an object has no safety net
unless it names the key. `kestrel upgrade check` reports it as `preset/delivery-dependencies`; `fix` adds
`maxAgeSeconds: 86400` to an entry written in `kestrel.config.ts`, and an entry built through `overrides` gets the
key by hand. Writing `maxAgeSeconds: null` keeps the net off and is not reported. A hand-written entry without
any `dependencies` config and without a queue is not reported either.

A `kestrel-delivery-static` entry that writes `robots.txt` but carries no `robots.policy` decides by the `NODE_ENV` of the
running process (`allow` in production, `disallow` otherwise) and never reads `KESTREL_ROBOTS_POLICY`. That holds for
an entry you write yourself and for one `presetModuleConfig()` builds with an `overrides` entry that replaces `robots`
without a `policy`. A staging server run from a production build then lets crawlers in. `kestrel upgrade check`
reports the entry as `preset/robots-policy` (`warning`, manual): give it
`robots: { policy: envRobots().policy ?? "allow" }`, so `KESTREL_ROBOTS_POLICY` decides per server. An entry with `robots: false`, one with a policy, and
the entry `presetModuleConfig()` builds without that override are not reported. System → Delivery shows the policy
`robots.txt` carries and where it comes from, and warns when nobody set one and crawlers are let in.

#### Entries a new project has in pnpm-workspace.yaml

A project that `create-kestrel` writes for kestrel-web 3.0.1 or later has these entries in `pnpm-workspace.yaml`, and
a project created for 2.x does not:

```yaml
auditConfig:
  ignoreGhsas:
    - GHSA-gcqx-w48m-w2h4

overrides:
  'glob@13': ^14.0.2
  'minimatch@10': ^11.0.1
  '@mapbox/node-pre-gyp>tar': ^8.0.2
```

- Nuxt's Nitro server pulls in `glob` 13 through `@vercel/nft`, and `minimatch` 10 through that `glob` and
  through `archiver` > `readdir-glob`. Every glob 13 release is affected by GHSA-3g3m-2fjr-6pw4 and every
  minimatch 10 release by GHSA-g3hv-75wg-m249. The first releases without them are glob 14.0.2 and
  minimatch 11.0.1, so the two overrides move both packages to the next major. The packages that depend on
  them work with the new majors unchanged: `readdir-glob` 4.0.0 differs from 3.0.0 only in its `minimatch`
  range and its Node floor, and a new project builds and exports its site with both overrides in place.
  Without them, `pnpm audit` reports each advisory while the lockfile resolves glob 13 or minimatch 10.
  The overrides cover the Nitro that `nuxt` ^4.7.1 resolves (`nitropack` 2.14, with `archiver` 8). A `nuxt` before 4.6.4
  keeps `archiver` 7, which pulls in glob 10 and minimatch 9, also affected and not covered,
  so raise `nuxt` to ^4.7.1, the lowest release the layer runs on, in the same step.
- `@vercel/nft` reaches `tar` 7 through `@mapbox/node-pre-gyp`, which asks for `^7.4.0`; every `tar` 7 release
  carries published advisories, and `tar` 8.0.2 is the first major-8 release without any. Nitro's trace does
  not extract archives, so the override moves it to `tar` 8 without a visible change. It names that one
  dependency edge, so a `tar` 7 that your project or another package asks for is left alone. Remove it once
  `@mapbox/node-pre-gyp` depends on `tar` 8 or later; `kestrel upgrade` does not track this one.
- The `auditConfig` entry ignores GHSA-gcqx-w48m-w2h4 in `deepmerge`, which only Nuxt's build toolchain
  pulls in (`nitropack` > `@rollup/plugin-node-resolve`) and which a production build does not contain.
  `nuxt` is a dependency, so `pnpm audit --prod` lists it too. Review the entry no later than 2027-02-13,
  and remove it once a fixed `deepmerge` release resolves or Nuxt no longer pulls `deepmerge` in.
- A project that lints with `@nuxt/eslint` and whose lockfile pins `eslint-plugin-import-x` below 4.18.0,
  the first release that loads with minimatch 11, runs `pnpm update --depth Infinity eslint-plugin-import-x`
  (with `-r` in a workspace) after the install. `pnpm install` keeps the pinned release.
- Remove the `glob` override once the `@vercel/nft` that Nitro resolves depends on glob 14 (1.11.2 and later
  do), and the `minimatch` override once `archiver` resolves `readdir-glob` 4.

`kestrel upgrade` carries the entries into a pnpm project and keeps an eye on them:

- `deps/workspace-entries` (`warning`, `fix`) reports the entries a project's `pnpm-workspace.yaml` lacks
  and `fix --write` adds them: it merges them into a block-style `overrides:` or `auditConfig:` key the file
  already has (pnpm rejects a file that has the same key twice), appends a key the file lacks, and creates
  the file when the project's root holds only `pnpm-lock.yaml`. A value the project already set for one of
  the overrides is kept. A key in flow style (`overrides: { ... }`) is left to you (`manual`). Run
  `pnpm install` afterwards. A project whose root holds neither `pnpm-lock.yaml` nor `pnpm-workspace.yaml`
  but names pnpm in `packageManager` sits inside a workspace whose root lies above it; the rule only lists
  (`info`) the entries that root's `pnpm-workspace.yaml` needs and writes nothing. Projects on npm, yarn or
  bun get no finding. An override the lockfile has outgrown (see the last point above) is not asked for.
  The rule writes the file with `@michaelthielemann/kestrel-upgrade` 6.1 or later; an older one reports the
  same finding and leaves it `manual`.
- `deps/nuxt-floor` (`warning`, `manual`) reports a project whose `nuxt` range starts below 4.7.1, for
  `^x.y.z`, `~x.y.z` and exact ranges; raise it to `^4.7.1` by hand. The finding stays until the range is
  raised, also after `fix` has written the entries.
- `deps/workspace-review` reports, for a project whose root holds `pnpm-workspace.yaml`, an audit exception
  it lists once the exception's review date has passed (`warning`), and an override it carries once every
  version of the package the override waits on, as `pnpm-lock.yaml` resolves it, has reached the release
  named above (`info`). It never edits; a later kestrel-web release carries a new review date when an
  exception has to stay.

The other settings in that file (`minimumReleaseAge`, `trustPolicy`, `blockExoticSubdeps`) are described in
[create-kestrel's README](../packages/create-kestrel/README.md#supply-chain-settings); a project can adopt
them in the same step. The same section says how a project checks a release before it installs it, and what it
does when no release comes.

### 1.x → 2.0

- A collection name has to match `^[a-z][a-z0-9_]*$`; a camelCase name such as `blogPosts` is rejected
  at config time with a message that names it. Rename it to `blog_posts` — this is a rename of the
  content type, so existing records need a data migration.
- `DELETE /users/:id` deletes the user for good; deactivating one is `POST /users/:id/deactivate`. A
  `kestrel.config.ts` with its own `triggers`, `overrides` or `exclude` list naming `deactivateUser`
  behind `DELETE` keeps its own mapping and has to move it to the new route itself. This needs
  `@michaelthielemann/kestrel-authn-multi` 5.5.0 or newer.
- The admin no longer imports `shared/model.ts` and `shared/collections-ui.ts` as consumer TypeScript;
  it reads them from the new `GET /api/admin/schema` route instead. Both files stay backend
  configuration and need no changes, but code importing admin internals directly is affected: the
  static exports of `layers/admin/app/utils/collections.ts` are now functions over the schema
  (`collections(schema)`, `findCollection(schema, name)`, `editorOwnedFields(schema, name)`,
  `contentLocales(schema)`), `useFeatures().features` is a `ComputedRef` rather than an array, and
  `useContentLocales()` answers `{ locales, primary, prefixPrimary }` as `ComputedRef`s. `EditFormPort`/
  `EditorExpose` carry `workflow: Workflow | undefined` in place of `hasStatus: boolean`, and
  `bulkSetStatus` takes `{ workflow, live }` in place of `status: 'published' | 'draft'`.

### Upgrade rule reference

A finding of `kestrel upgrade check` links to a section of this guide; the rules below have a subsection of their
own, the others are described where their finding links to. "Auto" means `fix` can write the
change, "manual" means you make it, and "information" means the finding is a note that never edits anything.

#### Rules of the 3.x upgrade plugin

The upgrade plugin of kestrel-web 3 runs rules that this version no longer carries: the rules for the 2.x to 3.0
step, which a project on 2.x runs with kestrel-web 3 before it installs 4.0. The findings of that plugin link to
this guide by section name, and the sections they name are described in the guide of that release:
[`docs/consuming-kestrel-web.md` at v3.0.1](https://github.com/MichaelThielemann/kestrel-web/blob/v3.0.1/docs/consuming-kestrel-web.md).

<a id="2x--30"></a>
<a id="consumer-slug-url"></a>
<a id="deps-layer-range"></a>
<a id="model-page-like-mount"></a>
<a id="model-parent-offer"></a>
<a id="ops-device-key"></a>
<a id="ops-publish-all"></a>
<a id="ops-trusted-proxies"></a>
<a id="pipelines-public-override-field-step"></a>
<a id="preset-field-grants"></a>
<a id="preset-llms-site-url"></a>
<a id="preset-media-focus-grant"></a>
<a id="preset-missing-sanitize-svg"></a>
<a id="preset-override-delivery"></a>
<a id="preset-override-emit"></a>
<a id="preset-override-group"></a>
<a id="preset-override-path-steps"></a>
<a id="preset-override-relay"></a>
<a id="preset-own-pipeline-delivery"></a>
<a id="preset-queue-lanes"></a>
<a id="preset-ratelimit-buckets"></a>
<a id="preset-relay-scope"></a>
<a id="preset-schemas-collections-ui"></a>
<a id="preset-settings-llms"></a>
<a id="preset-site-model-options"></a>
<a id="responses-delivery-async"></a>
<a id="runtime-media-event-ids"></a>
<a id="runtime-media-trash-deletes"></a>
<a id="scripts-that-call-kestrel-web-upgrade"></a>
<a id="site-media-paths"></a>
<a id="site-media-url-from-id"></a>
<a id="site-private-fields"></a>
<a id="site-settings-key"></a>
<a id="static-route-cache"></a>
<a id="static-server-cache"></a>
<a id="static-unstable-key"></a>
<a id="within-3x"></a>

#### admin-field-registry

`admin/field-registry` (warning, manual) reports project code under `app/` that reads `fieldComponents` or calls
`resolveFieldComponent`. Both hold only the components registered with `registerFieldComponent`; the built-in field
components are imported by the admin's field renderer alone, so they stay out of the public bundle. A lookup of a
built-in type such as `resolveFieldComponent("text")` returns `undefined`. Render a field through
`<KestrelFieldRenderer>`, which resolves a registered component first and the built-in one second, or use the
component of a built-in type directly (`KestrelFieldText` and its siblings).

#### model-builtin-field-type-name

`model/builtin-field-type-name` (error, manual) reports a type declared in `shared/field-types.ts` under the name
of a field type kestrel-web now builds in: `dateRange`, `time` or `timeZone`. `defineFieldTypes()` refuses such a name, so
the build stops. Rename your type in `shared/field-types.ts` and in every collection field and block prop that names it,
or move those fields to the built-in type (`dateRange`: §5, "Date ranges"; `time` and `timeZone`: §5, "Time of day" and
"Time zone of a date") and convert their stored values to its shape.

#### model-datetime-time-precision

`model/datetime-time-precision` (error, auto for blocks, manual for collection fields) reports a date field declared
with the `precision` `"time"`, which kestrel-web 4.0 removed: the build of a block and the start of the server
refuse it. A block's `datetimeField({ precision: "time" })` is rewritten to `timeField()`, which stores the time of
day as the text `HH:mm`; the rewrite keeps the other options (`label`, `required`, `default`), but a default must
become an `HH:mm` text by hand, and a template that formats the prop with `formatFieldDate(value, locale,
"time")` must call `formatFieldTime(value, locale)`. A collection field whose `fieldOverrides` option sets
`precision: "time"` is a manual step: declare a field of type `time` in `shared/model.ts`, copy the stored value into
it with a content migration (the old column holds milliseconds on 1970-01-01 in the site time zone), drop the old
field and its override.

Values already stored in a block are converted by a content migration of the layer, `kestrel-web.block-time-of-day-<collection>`
for each collection whose block body holds a `time` prop (see "Content migrations of the layer" in `docs/migrations.md`):
it reads each number in a `time` prop, also inside a repeater row or a nested block, as milliseconds in the site time
zone and writes the `HH:mm` text; a text stays, so it runs again without a change. Without a site time zone the
migration fails on the first number and names `public.kestrelTimeZone`. `kestrel upgrade data` reports each such prop
as the notice `data/block-body:<field>:time-of-day:<block>:<prop>`, which says that the migration converts it; it asks
for no change. A restored older revision that still holds milliseconds is converted when it is restored, and an
import of a 3.x export file is not converted: its check reports the entry as invalid.

#### config-cron-time-zone

`config/cron-time-zone` (warning, manual) lists the cron triggers of your own, in `kestrel.config.ts` or through the
`schedules` option of `definePreset()`, unless the config names `cron.timezone`. With a site time zone they are read in
it, where 3.x read them in the time zone of the server (§5, "Schedules and the site time zone"). On a server in UTC and
with `Europe/Berlin` as the site zone, `0 3 * * *` runs at 02:00 UTC in winter and 01:00 UTC in summer. Move a time
that falls into the clock change of your zone, in `Europe/Berlin` between 02:00 and 03:00, or keep UTC with
`cron: { timezone: "UTC" }`. A schedule whose hour and day fields are all `*` is listed only where the site zone stands
apart from whole hours and its minutes therefore move, such as `0 * * * *` in `Asia/Kolkata`. The daily runs of the
preset moved to the hour from 04:00 (§5), so that no zone skips or repeats them; a job of your own that expects one of
them to have run needs a later time.

#### config-site-time-zone

`config/site-time-zone` (warning, manual) reports a project whose `shared/model.ts`, `shared/field-types.ts` or
blocks declare date fields while neither `nuxt.config.ts` nor an `.env` file names a site time zone. The server
refuses to start without one (§5, "Dates and the site time zone"). A block's `dateRangeField({ mode: "time" })` needs
no zone and is not reported, as long as the options object holds `mode: "time"` itself; an option nested two
levels deep before it, or options passed through a variable, hide the mode, and the block is reported. A collection field `{ type: "dateRange" }` is reported even when
`collectionsUi.<collection>.fieldOverrides.<field>.options.mode` is `"time"`, since the rule does not read the
collection UI; such a project starts without a zone and can leave the warning be. Set `runtimeConfig.public.kestrelTimeZone` in
`nuxt.config.ts` to the zone your editors enter dates in, or `NUXT_PUBLIC_KESTREL_TIME_ZONE` in every environment.
Before 4.0 the admin read and wrote these values in each editor's browser zone; pick the zone they used, or values
entered there shift by the difference.

#### admin-theme-tokens

`admin/theme-tokens` (warning, manual) reports a stylesheet under `app/` that sets or reads one of the admin's 3.x
custom properties, such as `--color-primary`, `--color-text-muted` or `--space-2`, if it styles the admin root
(`.admin` or `.admin-portal`) or belongs to a component the project registers with `registerFieldComponent` (a
static import or `defineAsyncComponent(() => import(…))` with a relative, `~/` or `@/` path). A component the admin
renders by other means, or one registered through a variable the rule cannot follow, is not checked. The admin declares and reads only its `--k-*` tokens in 4.0
(`docs/admin-tokens.md`): an override has no effect any more, and a read, for example in a field component, gets
the public stylesheet's value of that name from `:root`, or nothing. The finding names the `--k-*` token that took
each property's place, or says that a name has none for project components; use that token on the same selector.

#### migrations-wiring

`migrations/wiring` (error, manual) reports a project whose migrations directory (`migrations/`, or
`kestrel.migrationsDir` in `nuxt.config.ts`) holds files while the `kestrel-migrations-default` entry of
`kestrel.config.ts` lists no migration, for example `migrations: { migrations: [] }`. None of those files would run,
and the start refuses to boot in that case. Pass the list from `#kestrel/migrations` to the entry (§10), or remove
the files the project does not run.

#### server-status-filter-failure

`server/status-filter-failure` (error, manual) reports project code under `server/` that calls
`projectStatusFilterFailure` or `statusFilterWarning`, which Nitro auto-imported from the layer's `server/utils` in 3.x
and which 4.0 removes. `statusFilterWarning` has no successor: the reads of your own pipelines it worded are part of
the boot error now, which `statusFilterFailure` words.
Call `projectStatusFilter()` with the names of the pipelines an HTTP trigger reaches instead: its `failure` covers the
preset's read pipelines and those of your own, and its `warning` names `unfilteredPipelines` entries no trigger
reaches.

#### preset-authn-storage-migrations

`preset/authn-storage-migrations` (warning, manual) reports a `kestrel-authn-multi` entry written in
`kestrel.config.ts` without `storageMigrations` while the file reads `KESTREL_STORAGE_MIGRATIONS` through
`envStorageMigrations()` for other entries, or sets `storageMigrations: "apply"` on them. Kestrel 7 gives `authn-multi` the storage migration
`authn-multi:username-key`, and without the option the module stays on `check`: a server whose variable says `apply`
still refuses to start on accounts stored by Kestrel 6 until `kestrel upgrade migrate` or `kestrel update` has run it.
Add `storageMigrations: envStorageMigrations()` to the entry's config, or the same literal value as on the other
entries. `presetModuleConfig()` passes the variable to
its own `authn-multi` entry.

#### preset-delivery-dependencies

`preset/delivery-dependencies` covers the `dependencies` config of `kestrel-delivery-static`, which tells the
module what a page's render read. A `dependencies` object without `maxAgeSeconds` is a warning, because
`presetModuleConfig()` sets that key and an object of your own replaces the preset's as a whole; `fix` adds
`maxAgeSeconds: 86400` to a literal entry in `kestrel.config.ts`, and an entry built through the `overrides` of
`presetModuleConfig()` gets the key by hand. `maxAgeSeconds: null` keeps the safety net off and is not reported.
An entry without any `dependencies` config, and without a queue, is not reported either.

#### preset-audit-retention

`preset/audit-retention` (warning, manual) reports a pipeline of your own that runs `audit.prune` while the
`audit-persistence` entry `presetModuleConfig()` builds sets no `retentionDays`. Kestrel 7 prunes such an entry after
90 days, where Kestrel 6 answered `400`; the preset's own `pruneAudit` runs only once `audit: { retentionDays }` is set,
so without a pipeline of your own nothing is pruned and nothing is reported. Set `audit: { retentionDays }` to the
period your policy names. An entry written in `kestrel.config.ts` itself is Kestrel's `audit/retention-days`.

#### preset-media-text-origin-grant

`preset/media-text-origin-grant` (warning, manual) reports a `roles.anonymousFields.media` grant of your own that keeps
`alt`, `title` or `description` for visitors but not `textOrigin.<text>.kind`. The origin records, per text and locale,
that a tool suggested the text and an editor accepted it (`ai`) or changed it afterwards (`mixed`), with the tool and model. The
derived grant keeps the kind; a grant that replaces the derived one without it leaves visitors unable to tell such a text
from one an editor wrote. Nothing is changed: add `"textOrigin.alt.kind"`, `"textOrigin.title.kind"` and
`"textOrigin.description.kind"` for the texts it keeps.

#### preset-migrate-on-restore

`preset/migrate-on-restore` (information) reports a revision restore pipeline (`restore<Collection>Revision`) that
runs `migrations.upgrade` while `definePreset()` leaves `migrateOnRestore` unset. The option is on by default, so a
revision recorded before a migration is stored in the migrated shape, and a migration whose `up` throws on the old
shape fails the restore with `MIGRATION_FAILED`. Nothing is changed: check that the migrations of the project run on an
older revision, or set `migrateOnRestore: false` to keep the earlier behaviour (see `docs/migrations.md`).

#### preset-renderer-fetch-timeout

`preset/renderer-fetch-timeout` (warning, manual) reports a `kestrel-delivery-static` entry whose
`dependencies.renderTimeoutSeconds` is 65 or more while the `kestrel-renderer-nuxt` entry sets no `fetchTimeoutMs`.
The renderer gives up on a page or build asset fetch after 65000 ms by default, so a render `delivery-static` still
waits for would end with `TRANSIENT`. Set `fetchTimeoutMs` on the renderer to about `renderTimeoutSeconds * 1000 + 5000`,
through `overrides: { "@michaelthielemann/kestrel-renderer-nuxt": { fetchTimeoutMs } }` of `presetModuleConfig()` when
that call builds the entry.

#### preset-override-drift

`preset/override-drift` (information) lists steps that the preset's own pipeline runs and your override of it
lacks. It never changes anything: review whether the override should run them too. Path steps are listed: an
override of a page list or read without `site.attachPaths:pages` answers without `_paths`, and neither the
composition check nor boot reports it. Guard steps and write companions are left out, because the preset's own
composition check reports those. A field step is left out when the override ends with none (boot refuses that
for a read anonymous callers reach); an override that ends with the field step of another resource is listed.

#### blocks-condition

`blocks/condition` (error, manual) reports each block prop whose `condition` the build refuses: one that is not of
the condition shape or has a `regexp` that is not valid with the `u` flag, on any prop, and a condition of a
required prop that the block schema cannot state, such as a `regexp` with look-around or a back-reference. It reads the block files of the project and of every layer its
`nuxt.config.ts` extends and runs the build's own check, so it reports them even when `nuxt prepare` fails on them,
in which case the load and boot checks do not run. A block file it cannot read as a block is reported on its own,
and the other blocks are still checked. It also reports a required row field of a repeater in `shared/collections-ui.ts`
whose condition the start refuses. Rewrite the pattern so it is valid with the `u` flag (`\-` outside a
character class becomes `-`), write the condition in the condition shape, write the pattern of a required prop
without look-around and back-references (`^(?!x)` becomes `{ not: { field, op: { regexp: "^x" } } }`), or give the
required prop a condition the block schema can state, then run `check` again. The same rule reports a `datetimeField` or `dateRangeField` whose
`zoneField` the build refuses, under the same rule, with the code of the problem in the finding id
(`zone-field-missing`, `zone-field-type`, `zone-field-localized-mismatch`, `zone-field-mode`): name a `timeZoneField` prop of the same block, or
of the same repeater row, in `zoneField`.

#### preset-data-public-beyond-grants

`preset/data-public-beyond-grants` (information) lists, per collection, what the data files publish although a visitor
may not read it through the API, and what `confirmPublic` in `shared/data.ts` therefore confirms (§8.5, "Collections as
data files"). Nothing is changed: read the list when you review what the site makes public.

#### preset-own-body-schema

`preset/own-body-schema` (information) names each `schemas/<name>.body.json` of the project with the places in the blocks the
server protects from 4.0 on, whatever that file says about them, each as `<block>.<prop>`: rich text is sanitized, an unsafe link
address refused, a file or an entry kept from being deleted while it is used. Up to 3.x only the marks of the file counted. Run
`kestrel upgrade data` for the stored values this concerns: `data/unclean-html` names each text the next save changes and how many
there are, `data/link-target` and `data/block-body` the link addresses that stop it. For HTML a block has to keep as it is, see
"Stored HTML" in §5. Of a file whose body is no list of blocks it says that the server protects nothing there but what the file
marks.

As an error, by hand, it names a file with a reference the server cannot follow, since the server does not start with it: refer
to the part with `$ref` and a JSON Pointer, see "A body schema of your own".

#### preset-problem

`preset/problem` (error, manual) forwards a problem that the preset's own composition check reports, using the
problem's code as the rule name and its message verbatim. Resolve the
override or configuration the message names, then run `check` again.

#### preset-relation-settings-unused

`preset/relation-settings-unused` (warning, manual) names a collection field whose `fieldOverrides` entry sets
`relation` although the field is no `ref` to a collection and is not shown as a relation, so the settings have no
effect. Remove `relation` from the override.

#### runtime-access-defaults

`runtime/access-defaults` (information) names each runtime setting of the access hardening whose default is new in
4.0, unless the project's `nuxt.config.ts` sets the key itself. A value set in the server's environment is invisible
to the rule, so it reports the setting all the same; nothing is changed.

| Setting | Default in 4.0 | To keep the 3.x behaviour |
| --- | --- | --- |
| `kestrel.access.probeDetails` | `admin`: `error`, `state` and `uptimeSeconds` of `/api/health` and `/api/ready` reach only a signed-in user with `system.manage` from inside the `admin` list (`docs/deployment.md` §8) | `NUXT_KESTREL_ACCESS_PROBE_DETAILS=all` |
| `kestrel.access.siteCredentials` | `admin`: while an `admin` list is set, a `site` request from outside it loses `Authorization` and the session cookie and is answered as anonymous (§7) | `NUXT_KESTREL_ACCESS_SITE_CREDENTIALS=all` |
| `kestrel.hstsMaxAge` | unset: `Strict-Transport-Security: max-age=31536000` on every answer of the production server while the session cookie is marked `Secure`; a proxy that sets HSTS itself hides the process's header (`docs/deployment.md` §7) | `NUXT_KESTREL_HSTS_MAX_AGE=0` |

#### preset-restore-checksum

`preset/restore-checksum` (warning) reports the `replication-sqlite` entry the `replication` feature adds, and a
`backup-blobstore` entry that is not written as a literal in `kestrel.config.ts`, when the project may come from before
Kestrel 6.1.0. Those releases uploaded snapshots, WAL segments and backups without a checksum, and Kestrel 7 restores
none without one, so a start on an empty disk fails to boot. With `kestrel-ops` the update rebuilds the replica;
without it, call `replication.snapshot` and `backup.run` once after the switch, and move a project on a disk that is
empty at every start to 6.1 first. A run with `--from 6.1.0` or later reports nothing. A literal entry in
`kestrel.config.ts` is Kestrel's `storage/restore-checksum`.

#### preset-robots-policy

`preset/robots-policy` (warning, manual) reports a `kestrel-delivery-static` entry that writes `robots.txt`
without a `robots.policy`. It then decides by the `NODE_ENV` of the running process and never reads
`KESTREL_ROBOTS_POLICY`, so a staging server started in production mode lets crawlers in. Set `robots: { policy:
envRobots().policy ?? "allow" }` on the entry; the details are under "3.x → 4.0" above.

#### preset-translation-delete-permission

`preset/translation-delete-permission` (warning, never fixed automatically) names each role of the `kestrel-authz-roles` entry that grants
`<collection>.write` but not `<collection>.delete` for a collection whose `delete<Name>Translation` requires
`<collection>.delete`. Removing a translation deletes that language's content and its version history for good, so it
needs the same permission as deleting the entry; such a role still saves, but the admin no longer offers it to remove a
translation, and the server answers 403. Grant `<collection>.delete` to a role whose accounts should keep removing
translations, knowing that it also lets them delete whole entries; otherwise nothing is to be done. A role written as
`<collection>.*` or `*` already holds the permission and is not named.

#### preset-write-precondition

`preset/write-precondition` (information, never fixed automatically) names the pipelines whose content write refuses
a request without `expectedUpdatedAt`. Since 4.0 the preset writes `content.set:`, `content.update:` and
`content.removeTranslation:` of every pipeline served over HTTP as `<step>?expectedUpdatedAt=required`, and a request
without the parameter is answered `400 VALIDATION` naming `$.expectedUpdatedAt`. The admin sends it. A script or
service of your own that writes content sends the `updatedAt` of the document as it read it, `0` for a single document
never stored; a `409 CONFLICT` with `reason: "stale"` means someone saved in between. Where the last write may silently
win, list the collection in `lastWriteWins` of `definePreset()`; an override written by hand wraps its write in
`requirePrecondition()`, or `definePreset()` reports `preset/write-without-precondition`. A pipeline of your own that
an HTTP trigger reaches and that writes content without requiring the parameter is a warning of the same rule: the
preset cannot tell whether the last write may win there, so write its step with `requirePrecondition()` unless it may.

The rule names `updateMedia` as well: a `PATCH /media/:id` that carries `alt`, `title` or `description` is answered
`400 VALIDATION` without `?expectedUpdatedAt=` and `409 CONFLICT` with a stale one. A script or service of your own that
writes these texts sends the `updatedAt` of the file as it read it; a request that only renames or moves the file, or
stores its origin, stays as it is. Where the last write may win, list `media` in `lastWriteWins`. A pipeline of your own
that runs `media.update` behind an HTTP trigger puts `media.expectTexts` before it, or the rule warns. An import
keeps a text that somebody typed for an uploaded file before the import wrote its own, and names it in the report.

It names `setMediaFraming` too: a `PUT /media/:id/framing` is answered `400 VALIDATION` without `?expectedUpdatedAt=`
and `409 CONFLICT` with a stale one. A script or service of your own that sets a focus or crop sends the
`framing.updatedAt` of the file as it read it, `0` where nothing is stored. Where the last write may win, list `media`
in `lastWriteWins`. A pipeline of your own that runs `images.setFraming` behind an HTTP trigger puts
`images.expectFraming` before it, or the rule warns. An import keeps a focus or crop that is already stored and names
it in the report.

## Keeping your styles out of the admin

The admin and your site share one document: Nuxt merges every layer's and your app's `css: []` into one
stylesheet for all routes, so your global CSS is loaded on `/admin` too. `layers/admin` defends itself —
every rule is bound to `.admin`/`.admin-portal`, the design tokens sit on that root rather than `:root`,
and the inherited base (font, size, weight, style, line height, letter spacing, colour, text transform,
white space, list style, cursor, caret, accent colour, …) is pinned there at specificity (0,1,0), which
outranks any `body` or element selector of yours. The admin also owns its `::selection`, `::placeholder`
and `::marker`, resets `outline-offset` and `text-decoration-thickness`, and neutralises
`scroll-behavior` and the `rem` basis on admin routes. `scope.test.ts` fails the test run if a rule
escapes that scope.

Five things a consumer can still do that the admin cannot defend against. Treat them as rules:

- **No `!important` on bare element selectors.** `p { color: red !important }` beats every non-important
  declaration whatever its specificity. The admin cannot win without an `!important` war of its own.
- **No `content` on a global pseudo-element rule.** `*::before { content: "▸" }` reaches every admin
  element that carries a class. The admin resets `content` for elements it leaves unclassed, but a rule
  that also matches its own classed elements can only be beaten by tying on specificity, which would make
  the result depend on stylesheet order and would break the kit's own `::before` decorations.
- **Element selectors still reach classed admin elements for properties the kit does not declare.** A
  consumer's `div { color: … }` wins over an *inherited* colour on an admin element whose class does not
  set `color`. The admin closes this where it is visible; the general case cannot be closed without a
  blanket rule that would tie with the kit's own class rules.
- **A class named like an admin class still reaches every property the admin rule leaves undeclared.**
  A global `.list { display: grid }` loses to the admin's `.list` rule where both set `display`, because
  the rules of the admin's views and components weigh (0,2,0) or more and yours (0,1,0); a property the admin
  rule for `.list` does not set, such as `gap`, is still yours. The base rules of `KestrelUiButton` (0,1,0) and
  the element defaults (`:where()`, 0) weigh less, so a project rule can win there by specificity or by stylesheet
  order. Name your classes with a prefix of your own.
- **Do not name a component `Kestrel*`.** The admin registers its kit under that prefix with an elevated
  priority, so a same-named app component no longer replaces it, but the namespace is reserved.
- **Do not give a composable or util of your project, or one a module registers, the name of a helper this guide offers.**
  Nuxt's auto-import prefers an export of the project or of a module over one of the layers, so your own calls of such
  a helper would run your function instead. The layers import their helpers explicitly and keep calling their own.
  `useSitePage` in your `app/composables` would take over your calls of `useSitePage()`, for example. The build warns
  once per name with both sources; it does not stop. Reported are the helpers this guide offers for your own calls:
  `useApi`, `useCapabilities`, `useSitePage`, `useSiteLocale`, `useSiteLocaleLinks`, `useLinkHref`, `linkHrefOf`, `mailtoHref`, `telHref`,
  `useSanitizedHtml`, `useMediaItem`, `useCollectionData`, `useSiteSearch`, `resolveRichtextLinks`, `stripBrokenPageLinks`, `formatFieldDate`,
  `formatFieldDateRange`, `formatFieldTime`, `untranslatedPagesOf`, `previewBannerOf`, `defineBlock`, `textField`, `richtextField`,
  `slugField`, `numberField`, `booleanField`, `datetimeField`, `dateRangeField`, `timeField`, `timeZoneField`, `choiceField`, `linkField`, `mediaField`, `relationField`, `jsonField` and
  `repeaterField`.

The reliable way to opt out of all of this is to put your own reset in a named cascade layer:

```scss
@layer reset {
  * { margin: 0; padding: 0; }
  body { font-family: …; letter-spacing: …; }
}
```

An unlayered declaration beats every layered one regardless of specificity, so the admin's rules (which
carry no `@layer`) then win unconditionally — including against the cases listed above.

## Your own server routes

Static files go into the project's `public/` directory; Nitro serves them before any middleware. Dynamic routes
fit under `/api/`, where `server/api/` puts them, and under `/.well-known/`.

A route of your own that answers a path ending in a file extension (`server/routes/feed.xml.ts` for `/feed.xml`,
`/calendar.ics`) needs one more step. The layer's `asset-404` middleware answers every path with an extension other
than `.html` with an empty 404 before the router runs, so scanner requests such as `/wp-login.php` or `/.env` never
reach the renderer. It lets through `/api`, `/media`, the build assets, `/__nuxt`, `/__nuxt_island`, `/_ipx`,
`/.well-known`, the four index files of §7 and the search index files `/_search/<locale>.json` and data files `/_data/<collection>/<locale>.json` below `app.baseURL`; below a non-root `app.baseURL`, the build assets, `/__nuxt`, `/__nuxt_island` and `/_ipx` sit under that base URL, while `/api`, `/media` and `/.well-known` stay at the origin root. Name your own paths in the runtime key `kestrel.serverRoutePrefixes`,
a comma or whitespace separated list with a leading slash on every entry, relative to `app.baseURL` (`/feed.xml` frees `/site/feed.xml` below `/site/`):

```ts
export default defineNuxtConfig({
  runtimeConfig: { kestrel: { serverRoutePrefixes: "/feed.xml, /calendar.ics, /feeds" } },
});
```

An entry matches the path itself and everything below it: `/feeds` lets `/feeds/all.xml` through but not
`/feeds-old.xml`. A trailing slash is dropped, and a lone `/` frees nothing. `NUXT_KESTREL_SERVER_ROUTE_PREFIXES`
sets the same list at start. Paths without an extension never meet the middleware.

## What a consumer cannot extend

The admin's UI actions (`layers/admin/app/actions/`, see
`docs/architecture.md#ui-actions`) are internal to `layers/admin`. There is no registry for them, so a
consumer cannot add its own action or replace a step of an existing one; the extension points a consumer
does have are its content model, its Kestrel modules and pipelines, and its block library. The same holds
for the pipeline preset (§4): `overrides` and `exclude` let you change or drop a preset pipeline's steps
by name, but not the HTTP routes themselves — those are `layers/admin`'s contract, documented in
`docs/api.md` in the backend repository (https://github.com/MichaelThielemann/kestrel/blob/main/docs/api.md).
