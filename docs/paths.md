# Public paths

Every page has one public path per locale, and no two documents share one. kestrel's `site-default` owns
these paths: it keeps an index of every routed document's path, rejects a save that would take a path
another document holds, and records a move whenever a path changes. The preset wires that index into
every page write and read; this page describes what a site built on kestrel-web sees of it.

## What is unique

The public path is unique per locale, not the slug. Two pages may carry the same slug as long as their
paths differ (see [Subpages](#subpages)). `pages.slug` therefore must not declare `unique: true`: a unique
slug would reject the same slug in two places without naming the page that holds it. With a parent field
the preset refuses such a model (`preset/routed-slug-unique`), and `site-default` refuses it at boot.
Without one, `site-default` logs a warning.

A save that would take a path held by another document answers `409 CONFLICT`. The message names the
path, its locale and the document that holds it; the admin shows it in the admin language under the field
that caused the collision, naming the page when the signed-in user may read it and the path alone otherwise. Drafts hold their paths too, so two drafts cannot share one either.

A path is also rejected when it equals or lies under a path the server uses itself (`/api`, `/admin`,
`/media`), or when its first segment is a locale code. Both are field errors on the slug; the slug field
names a top-level slug that is a reserved segment or one of the site's locale codes while it is typed, and
the admin shows the server's refusal of a locale code in the admin language.

## Subpages

Give `pages` a parent field and a page can sit below another:

```ts
pages: {
  kind: "multi",
  fields: {
    // …
    parent: { type: "ref", to: "pages" },
  },
},
```

The field must be called `parent`, reference `pages` and not be localized. Its path then starts with its
parent's, in every locale: `/ueber-uns/team`, `/en/about-us/team`. Every segment of a path comes from a
slug of the path's own locale; no slug of another locale ever appears in a URL. A subpage can be published
in a locale only when every page above it has a slug there: saving it as published otherwise answers `400`
with the error on the parent field, naming that page. Clearing a page's slug in a locale, or removing its
translation, while subpages are published below it there answers `400` on the slug field naming them. A
mounted collection's documents follow the same rule for the page they live under, and moving the
collection to a page without a slug in a locale where its documents are published is refused on the
mounts field. `kestrel upgrade data` reports stored documents published below a page without a slug in
their locale (`data/translation-slug`).

- A slug belongs to its locale. A translation is reachable only through a slug of its own: without one it
  answers `404`, gets no `_paths` entry, no static page and no automatic redirect, and a link to it in that
  locale is broken. Saving a translation as published without a slug of its own answers `400` with the
  error on the slug field, through the admin and through the API alike. `kestrel upgrade data` reports
  stored translations in that state (`data/translation-slug`).

- A page is reachable on its own terms: a published subpage of an unpublished parent is served at its full
  path, with the parent's slug as a segment, while the parent itself answers `404`. Nothing else of the
  parent reaches a visitor; the parent field is never granted to anonymous callers. The admin warns when a
  page's address shows the slug of a parent that is not published in that locale.
- Renaming or moving a page moves every page below it, each with an automatic redirect. A save that would
  move more than `paths.maxCascade` paths is rejected on the field that triggered it.
- A parent that is the page itself or one of its subpages, a chain deeper than 16 levels, and the home page
  as a parent are field errors on `parent`. A page with subpages cannot be deleted until they move.
- The admin's pages list opens as a tree (`GET /api/admin/pages/tree`, permission `pages.manage`), and the
  parent picker offers neither the page itself nor its subpages. In a locale other than the primary one the
  tree shows each page's title in that locale, read from the pages list; a page without one shows its
  primary locale's title marked with that locale's code, as the list view does.

## Mounted collections

A multi collection that declares `mount: true` gets public paths in the pages' path space:

```ts
blog: {
  kind: "multi",
  mount: true,
  fields: {
    slug: { type: "slug", required: true, localized: true },
    title: { type: "text", required: true, localized: true },
    body: { type: "json", localized: true },
    status: { type: "enum", options: ["draft", "finished", "published"], required: true, localized: true },
  },
},
```

It needs `slug`, `title` and `status`, and a `settings` collection: the preset adds the reserved field
`settings.mounts`, where the admin's settings assign each mounted collection to a page. A post then lives at
`/<page path>/<slug>` (`/blog/hallo`, `/en/blog/hello`); without an assigned page it lives at the top level,
next to the pages. `settings.mounts` is one value for the whole site and required: every `PUT /api/settings`,
in any locale, restates it, and a save without it is refused rather than resetting every collection to the
top level. Changing the assignment moves every document of the collection, with a redirect from
each old path, and is rejected above `paths.maxCascade`. A page that holds a collection cannot be deleted,
and posts under an unpublished page stay reachable, like subpages.

What the preset composes for a mounted collection `blog`:

- the collection's usual pipelines, with the path index in its writes and `_paths` in its reads;
- `resolveBlog` on `GET /api/routes/blog/*path` and `previewBlogPath` on
  `POST /api/admin/blog/path-preview`;
- with `delivery`: `publishBlog`, `unpublishBlog`, `blogPublishStatus`, `publishAllBlog`
  (`POST /api/admin/publish-all/blog`, which the admin's "Re-render all" runs next to the pages'), `rerenderBlog`
  (`POST /api/admin/rerender/blog/:id`, which renders one entry again), and an `llms.txt` heading named
  after the collection; with `references`: `blogReferrers` and `blogReferrersMany`, which also answer what `deleteBlog` would refuse over (links, child
  pages, a mounted collection), and the reference and link index on its writes.

`resolvePage` answers a path that belongs to a mounted collection with `{ route: { type: "blog" } }`, and the
public layer fetches the document from `GET /api/routes/blog/<path>`. The document renders with the page
template; a globally registered component named after the collection (`app/components/global/Blog.vue`)
renders it instead, with the props `document` and `collection`. Its `body` is checked against
`schemas/blog.body.json` when the app has one, and against the pages' block schema otherwise.

When anonymous callers may read pages, they must be able to read every mounted collection too
(`blog.read`), since a page path can hand them on to it. `routes` is a reserved collection name.

## Moves and redirects

Every change of a reachable path is a move: a renamed slug, a changed parent, a page published or
unpublished in a locale. After the save commits, `site-default` raises `site.pathsMoved`, and two event
pipelines handle it:

- `pathsMovedRedirects` (feature `redirects`) records an automatic `301` from each old path to the
  document's current one. An old path always points at the current path, never along a chain, and a path
  another document has taken since answers that document instead. Editor rules take precedence.
  It then asks for `redirects.json`, the file an edge handler reads, and `refreshRedirects` writes it when the list
  changed. With `delivery` a redirect is in the list once the page is delivered at its new path; until then a static
  host shows the previous version at the old one. The write runs without the `eventsQueue` feature at once, with it once for all pages moved within a second, about a second
  later in an idle queue and up to five minutes later behind a backlog (`docs/deployment.md` §10). The Node server
  reads the database and needs no file. With `delivery`, `refreshRedirects` also emits `redirects.autoRecorded`, and
  `requeueRedirectCoverage` re-renders the pages a redirect rule covers and those withheld as redirected. The pipeline
  also runs every five minutes, which makes up for a write that failed.
- `pathsMovedDelivery` (feature `delivery`) re-renders the moved pages and every page linking to one of
  them; each re-render removes the old export files.

With the `eventsQueue` feature both run in the worker, so an old URL answers `404` for the moment until the
worker has delivered the event. The admin lists the automatic redirects on the redirects screen, says at
the ones that are not published why, and can remove each one; a removed redirect stays removed even when the
move that created it is delivered again.

## Reading paths

Every page answer carries `_paths`: locale → public path.

- `GET /api/site/*path` and the public `GET /api/pages`, `GET /api/pages/:id` carry the reachable paths
  only, and `null` for a locale in which a visitor cannot reach the page. Anonymous callers keep `_paths`.
- The admin's `GET /api/admin/pages` and `GET /api/admin/pages/:id` carry every valid path, drafts
  included.

Build links from `_paths` (or from a link's resolved `_links` entry), never from a slug:
`` `/${page.slug}` `` is wrong for a subpage and for every locale but the default one.

The public layer's language switcher links each locale the page is translated to at its `_paths` entry,
and the untranslated-page redirect goes to the default locale's `_paths` entry.

## The admin

- The slug field shows the full path the page would get, asked from `POST /api/admin/pages/path-preview`
  while you type. It names a page that already holds the path. For a page whose status makes it live,
  it names a problem with the path itself in the admin language: a first segment that is a language
  code, a path under one the server uses, or a page above it without a slug in that language. The
  preview reports only these path problems; for a page that is not stored live it answers
  `reachable: false` with no reason, and the field adds no note.
- The pages list shows each page's path in the list's locale instead of its slug.
- System → Paths rebuilds the index from the stored content (`POST /api/admin/paths/rebuild`, permission
  `system.manage`) and reports every path claimed twice or unusable. A page that lost its path in a
  rebuild cannot be saved until its slug changes. With the `migrations` feature, the index is rebuilt
  after every migration run.

## Configuration

`presetModuleConfig()` configures `site-default` from the model:

| option | default | meaning |
|---|---|---|
| `homeSlug` | `"home"` | the slug served at a locale's root; `definePreset()` takes it from `site-default` |
| `prefixPrimary` | `false` | pass `shared/model`'s `prefixPrimary`, so `_paths` match the site's URLs; `delivery-static` gets the same value, and `definePreset()` resolves internal links in that form |
| `paths.maxCascade` | `1000` | the most paths (documents × locales) one save may move; a larger save is rejected, and while one runs every other request waits |

A page is reachable in a locale when it satisfies its workflow's live status there (`status: "published"`
in the default workflow). `resumePaths` runs every minute and announces any move a crash left unannounced.

## Overrides

An override of a page write must keep `site.indexPath:pages` as the last step of its atomic group and
`site.announcePaths` right after the group; boot rejects it otherwise. An override of a page list or read
keeps `site.attachPaths:pages` (`?reachable` on the public ones) after the content read.
Add a missing path step at the preset's position by hand; `kestrel upgrade check` lists a path step an override
lacks under `preset/override-drift`.
