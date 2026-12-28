# Content migrations

When a consumer changes the shape of its content — renames a block, moves a prop into a repeater,
adds a required field to a collection — the documents already stored still carry the old shape. A value
whose field is gone stays stored until the blocks or the rows that hold it are saved. The admin names it with its
place and asks before a save removes it; a block whose type is gone has to be deleted by hand before the blocks can
be saved. A migration rewrites the stored documents once, in a traceable way, before anyone edits them, so
nobody has to copy a value over.

To rename a field of a block or of a row, or to replace it with another:

1. Run `kestrel upgrade data` against a copy of the database (below) to see which documents hold the old value.
2. Add a migration that moves it: `renameProp(block, from, to)` inside `mapBlocks`, or your own function for a
   field of a row, a slot or a value that changes its shape.
3. Deploy the changed block and the migration together.

## Enable it

1. Add `"migrations"` to `features` in `shared/model.ts`.
2. Pass the list to `presetModuleConfig()` in `kestrel.config.ts`:

```ts
import { migrations } from "#kestrel/migrations";

const modules = presetModuleConfig({
  // …
  migrations: { migrations },
});
```

`migrations: { migrations, mode: "check" }` sets the run mode as well; without `mode` the module applies pending
migrations at every start. A project scaffolded with the `migrations` feature has these lines already.

A config that writes its module entries by hand lists the module itself, which still works; see consumer guide §3 (your own responsibility):

```ts
import { migrations } from "#kestrel/migrations";

const modules = [
  // …
  {
    use: "@michaelthielemann/kestrel-migrations-default",
    config: {
      migrations,
      mode: process.env.KESTREL_MIGRATIONS ?? (process.env.NODE_ENV === "production" ? "check" : "apply"),
      chunk: 50,
    },
  },
  // …
];
```

`#kestrel/migrations` is the list of your migration files, collected by `layers/core` from
`<rootDir>/migrations/*.ts` (sorted by filename; `.d.ts` and `.test.ts` are ignored). Only
`kestrel.config.ts` imports that alias. The directory can be moved with
`kestrel: { migrationsDir: "app/migrations" }` in `nuxt.config.ts`. In dev the directory is watched.

An entry that lists no migration while `migrations/` holds files, for example `migrations: { migrations: [] }`, would
never run any of them. The start refuses to boot in that case and names the number of files; `kestrel upgrade check`
reports it as `migrations/wiring`.

## Write a migration

One file per change, named so that filenames sort chronologically:

```ts
// migrations/2026-09-03-rename-apartments.ts
import { defineMigration, renameBlock } from "@michaelthielemann/kestrel-migrations-default/helpers";

export default defineMigration({
  id: "2026-09-03-rename-apartments",
  collection: "pages",
  up: ({ document }) => renameBlock(document, "serviced-apartments", "apartments"),
});
```

Migration files import their helpers from `@michaelthielemann/kestrel-migrations-default/helpers` —
never from `#kestrel/migrations`. Nitro loads the files natively and does not know the alias.

`up` receives `{ document, locale }` and returns the changed document (a partial is fine — only the
difference is written), or `null` to leave it alone. It runs once per document and per locale the
document has its own localized data for, so localized fields of other locales stay untouched.

`up` must be idempotent: on a document it already rewrote it returns `null` or the same document.
A run that fails leaves the documents it already rewrote as they are and records nothing, so the next
run applies the same migration to them again. `renameBlock` and `renameProp` are idempotent; a
migration that appends, counts or moves a value has to check first whether it already did.

Helpers:

| helper | purpose |
|---|---|
| `renameBlock(document, from, to, blocksField = "body")` | rename a block type everywhere in the body, slots included |
| `mapBlocks(document, type, fn, blocksField = "body")` | transform every block of a type (depth-first, slots first); `fn` returning `null` removes the node |
| `renameProp(block, from, to)` | rename a prop on one block |
| `omit(obj, keys)` | drop keys from an object |

Moving a prop into a repeater row:

```ts
import { defineMigration, mapBlocks, omit } from "@michaelthielemann/kestrel-migrations-default/helpers";

export default defineMigration({
  id: "2026-09-02-apartment-images",
  collection: "pages",
  up: ({ document }) =>
    mapBlocks(document, "apartments", (block) => {
      const props = block.props ?? {};
      const images = Array.isArray(props.images) ? props.images : [];
      const [first, ...rest] = Array.isArray(props.categories) ? (props.categories as Record<string, unknown>[]) : [];
      return { ...block, props: { ...omit(props, "images"), categories: first ? [{ ...first, images }, ...rest] : [] } };
    }),
});
```

Renaming a block means two edits: rename the SFC under `app/blocks/` (the type is derived from the file
name) and add the `renameBlock` migration. Migrations are not limited to blocks — `up` sees the whole
document, so a settings or model field can be rewritten the same way with a different `collection`.

### Renaming a model field

Renaming a field in the content model is not a rename of the stored data: the new name gets a new, empty
column and the values stay in the old one, so every document shows the new field empty. Do it in two
releases:

1. Add the new field next to the old one and a migration whose `up` copies the old value to the new field.
   Deploy it and let it apply to every stored document.
2. Remove the old field from the model.

With kestrel 6.1 or later, the start logs a warning for the old column after the second release, naming the
collection, the column and the number of values it still holds. The values are kept on purpose, so that the
previous release can still boot against the database and be rolled back to. With kestrel 7, the content model is
stored as well, and the removed field is also reported as a warning that `kestrel check --db <copy>` and
`kestrel update` count as an error. In the second release, acknowledge the change in `contentModel`:
`renames: { pages: { summary: "teaser" } }` when `summary` replaces `teaser`, which also checks that the types match
and that `summary` holds values, or `dropped: { pages: ["teaser"] }` when the values are given up on purpose;
`droppedLocales: ["fr"]` does the same for a locale, and `dropped: { notes: true }` for a collection that is no
longer declared. The preset hands the three keys to `content-default` unchanged, and the keys may stay in the
model. Without an acknowledgement the warning repeats at every start, and it also ends when the field is declared
again or when you empty the column directly on the database (with the instance stopped and a backup taken), which
gives up the rollback copy of those values.

A field whose type changed in the model is reported the same way, with the stored and the declared type, and
keeps its old column type: change a type the same way, with a new field and a migration that moves the
values. A change between a text-like field and a `json` or blocks field is not reported, because both are
stored as `TEXT`.

## Check the stored content before a deploy

Which documents a block change breaks is a question for the data of the target environment. Pull a copy of
its database (`kestrel restore --to local <dir> --latest` through the `ops` access) and run
`kestrel upgrade data --db <dir>/kestrel.db --root <project>` against the project with the changed blocks. Its
`data/block-body` warnings name every stored body that no longer matches the block schema, per collection,
block type and prop, with the documents and locales: a type no block declares (write a `renameBlock`
migration), a prop the block no longer declares (`renameProp` or `omit`), a field its rows no longer declare or a slot
that is gone, and any other mismatch, which an editor corrects in the admin. Rows of a collection's own repeater are in
the `data/field-bounds` warnings. Blocks that only a further layer of the project ships are not known to the
check and show as unknown types. The warnings leave the exit code at `0`; the check reads only the copy.

## Lock the block schema

A project can opt in to a lock file for its blocks, so that a change which breaks stored pages is caught at
build time instead of after the deploy. Without the file nothing is compared and nothing changes.

The lock is `schemas/pages.body.lock.json`. Create it once, on purpose:

```sh
KESTREL_BLOCKS_LOCK=release pnpm exec nuxt build
```

It records each block's props with their field type, whether they are required and whether they have a default,
and the name of the newest file in `migrations/` at that moment. For a prop that the `condition` of a required prop
reads it records the default itself. Check it in with the project. From then on the layer
compares the blocks of every layer with it:

- a block or prop that is gone, a prop whose field type changed, and a prop that is required without a default
  where the lock had none, an optional one or one with a default are violations. A new block, a new optional prop, a
  new required prop with a default and a relaxed prop pass: a stored page that lacks a required prop with a default
  stays valid. A default that is empty (`null`, `''`, `[]`, or a date range without both ends) counts as none.
- another default of a prop that the `condition` of a required prop reads is a violation too. A stored page without the
  prop is judged by the default, so the change can show a required prop there that has no value. The lock does not
  compare the conditions themselves.
- `nuxt build` stops on a violation. The message names each changed block and prop. `nuxt prepare`, which runs on
  every `pnpm install`, and the dev server only log it as a warning, and `kestrel check` reports it as
  `block-lock`.
- A new file in `migrations/` whose name sorts after the newest one the lock records lifts the stop: the migration is
  the answer to the change (`renameBlock`, `renameProp`, `omit`). A file named before it does not. The build logs
  that the lock is behind, and `kestrel check` warns as `block-lock`; the lock is never rewritten on its own, so
  release it once the migration is in place, or later changes would pass under the same migration.
- To accept a change without a migration, for example when no stored page uses the block, release it:
  `KESTREL_BLOCKS_LOCK=release pnpm exec nuxt build`. The lock is rewritten to the current
  blocks and newest migration file, and the diff of what changed is printed. Check the rewritten file in. A lock that is
  not valid JSON stops the build too, until it is released or deleted.

The lock compares field types, not their options: a changed choice list or bound is not a violation. Deleting the
file switches the check off.

## How it runs

- **Boot** (after persistence, before HTTP): `mode: "apply"` runs every pending migration in file order;
  `"check"` refuses to boot on a database with documents and lists the pending ids, so a production deploy has to set `apply`
  deliberately; `"off"` does nothing. `mode` must be exactly one of these three.
- The ledger collection `content_migrations` records `{ id, appliedAt, documents, durationMs }`; an id is
  never applied twice.
- Every result is validated against the current schema when `validate@1` is registered (the
  `validate-jsonschema` module). A failing migration aborts with the migration id, document id and
  locale; nothing of it is recorded.
- No `page.updated` events are emitted per document (no publish storm); one `migrations.applied` event
  follows a run. On it, `rebuildPathsAfterMigrations` recomputes the page paths (with a `pages`
  collection) and `rebuildIndexesAfterMigrations` rebuilds the indexes a migration may have made stale:
  `references.rebuild` and `references.scan` with the `references` feature, `links.rebuild` with
  `links`. The pipeline is composed only when one of the two features is on.
- Whether the event of a boot-time apply reaches these pipelines depends on the event module. With the
  `eventsQueue` feature it is stored and delivered on the queue worker's first tick. With the default
  `kestrel-events-direct` it fires before the event triggers are subscribed and runs no pipeline; after
  such a boot, run the rebuilds from their routes (`POST /admin/paths/rebuild`,
  `POST /admin/references/rebuild`, `POST /admin/links/rebuild`; each asks for `system.manage`). An apply from **System → Migrations**
  reaches them with either module. With `eventsQueue`, a rebuild that runs longer than the queue's
  `lockTtlSeconds` (300 by default) loses its lock: the row is claimed again and the rebuild may run a
  second time alongside the first. Raise `lockTtlSeconds` (`eventsQueue` option of `presetModuleConfig()`) when a rebuild of
  your content takes longer.
- While the index rebuilds run, and until the next check: `links.rebuild` writes every link unchecked,
  so **Broken links** is empty until the next `checkLinks` (daily at 04:00). `references.scan` restores
  **Broken references** right after `references.rebuild`. The rebuild replaces each document's entries
  in place, so the delete guards of pages and media keep seeing the references while it runs.
- **System → Migrations** (admins, visible only with the feature on) shows the ledger and the pending
  list, runs a **dry run** (counts documents per migration without writing) and **Apply**.
- There is no `down`. Roll back through replication / point-in-time restore.

## Restoring an older revision

A revision keeps the document as it was saved. Restoring one that was recorded before a migration puts the old
shape back, which then fails validation or stores a shape no renderer knows. With the `migrations` and `revisions`
features, every `restore<C>Revision` pipeline runs
`migrations.upgrade:<c>` right after `revisions.restore:<c>`: the restored body passes through every migration of
that collection whose ledger entry was applied at or after the revision was recorded, in config order, before it is
validated and saved. A migration that throws ends the restore with `MIGRATION_FAILED`, naming the migration, the
document and the locale, and nothing is written. `migrateOnRestore: false` in `definePreset()` leaves the step out.

What the step cannot repair:

- It only carries changes inside fields that still exist (blocks, their props). A field the model renamed or
  removed since the revision is left out by `revisions.restore` before the step runs and stays in the restore
  report.
- A revision recorded while an apply was running may already carry the change of a migration that is still applied
  to it again; such a migration needs an idempotent `up`.
- The ledger's `appliedAt` and the revision's `createdAt` come from different writers; with clock skew between them a
  revision recorded just before a migration can skip it, and its restore then fails at validation.

## Content and storage migrations

Two kinds of migration run in a kestrel-web app, with a switch each:

| | content migrations | storage migrations |
|---|---|---|
| what changes | your documents: blocks, props, fields | the stored form of a module's data, such as the media layout of `media-default` and `images-default` or the account names of `authn-multi` |
| written by | you, in `migrations/` (above) | the module packages, in their `./storage` export |
| switch | `KESTREL_MIGRATIONS`, only if your `kestrel.config.ts` reads it into the migrations module's `mode`, as above | `KESTREL_STORAGE_MIGRATIONS`, read by `envStorageMigrations()` and passed to both media modules and `authn-multi` as `storageMigrations` |
| values | `apply`, `check`, `off` | `check`, `apply`; unset or empty means `check`, anything else stops the config from loading |
| at start | `apply` applies what is pending, `check` refuses to boot and lists it | `check` refuses to boot on data in an older shape and names the migration; `apply` runs only migrations that write no blobs: at start that is `authn-multi:username-key`, and `images-default:variant-slots` once the migration of `media-default` is done |

`KESTREL_MIGRATIONS` is yours to wire for your own migrations; only the layer's migrations (below) read it themselves. The preset passes no content migrations mode of its own: a project
whose `kestrel.config.ts` does not read the variable, such as one from the starter template, and does not set
`migrations.mode` has the migrations module apply pending content migrations at every start (its default `apply`), and `kestrel update` reports
no content switch for it. `KESTREL_STORAGE_MIGRATIONS` needs no wiring in a project that uses
`presetModuleConfig()`; a hand-written media, images or authn-multi entry (consumer guide §3) reads it only through `envStorageMigrations()`
from `#kestrel/config`. Neither variable affects the other.

Which one runs when:

- **A plain start** runs content migrations according to `mode` and converts stored data only under `apply`, and then only
  migrations without blob writes; a pending storage migration stops the boot under `check`.
- **`kestrel update`** runs both on a copy of the database before the update promotes it. The storage
  migrations of the release's module packages run first, then the content migrations through a local start of
  the release on the copy, which the host's start environment gives `KESTREL_MIGRATIONS=apply` and
  `KESTREL_STORAGE_MIGRATIONS=check`. The production start then finds the content ledger complete and nothing
  pending, also where `mode` is `check` in production. `docs/deployment.md` describes the update.
- **`kestrel upgrade migrate`** runs the storage migrations offline on a copy of the database and of the blob
  store as a local directory (`--blobs-dir`); it is the offline path for the one-time conversion when moving from
  5.x to 6.0, for an app without `kestrel-ops`.

## Content migrations of the layer

A release of kestrel-web can bring content migrations of its own, with an id of the form `kestrel-web.<name>`. They run
through the same module and ledger as yours, but only for a project whose model and blocks call for them, so a
project without such a case sees no entry and no change. The first one is `kestrel-web.block-time-of-day-<collection>`,
for each collection whose block body holds a `time` prop: it converts the milliseconds that the removed date precision
`"time"` of 3.x stored there into the text `HH:mm`, in the site time zone (`public.kestrelTimeZone`), and leaves
every text as it is. Without a site time zone it fails on the first number and names the setting.
The prefix `kestrel-web.` is reserved: a migration of your own under an id that starts with it stops the start.
Another `migrations@1` provider than `migrations-default` is not detected yet.

The mode follows the project:

- A project with the `migrations` feature keeps the mode of its own migrations module; the layer's migrations are
  added to its list, after yours.
- Any other project gets the migrations module with the layer's migrations only. Its mode is `KESTREL_MIGRATIONS` when
  set (`apply`, `check` or `off`), else `check` in a production build and `apply` under `nuxt dev`.

In `check` mode a production start with a pending migration refuses to run and names the migration and both ways
out: `kestrel update` applies it to a copy of the database before it promotes it, or one start with
`KESTREL_MIGRATIONS=apply` applies it in place. A database that holds no document yet, such as the one of a new project at its first production
start, has nothing to convert: the migrations are entered as applied and the start goes on.

Where a layer migration is wired, the restore pipeline of its collection runs `migrations.upgrade:<collection>`
after `revisions.restore:<collection>` also without the `migrations` feature, so an older revision that still
holds milliseconds is converted when it is restored. An import does not convert: the check of an export file from
3.x reports an entry with milliseconds in a `time` prop as invalid. `kestrel update` reads the ids from the ops hook
of the layer, with or without the feature.

## Routes

| method | path | pipeline | permission |
|---|---|---|---|
| GET | `/admin/migrations` | `listMigrations` | `migrations.manage` |
| POST | `/admin/migrations/apply` (`{ dry?: boolean }`) | `applyMigrations` | `migrations.manage` |

The admin role of the playground is `["*"]`; a narrower role needs `migrations.manage` in the
`authz-roles` config.
