# __PROJECT_NAME__

A Kestrel site: a Nuxt 4 app that extends the `@michaelthielemann/kestrel-web` layer and embeds a
Kestrel backend in its own Nitro server. The admin UI is at `/admin`, the public site at `/`.

## First steps

```bash
__INSTALL_COMMAND__
__DEV_COMMAND__
```

Open <http://localhost:3000/admin> and log in with the admin user and the password you chose while
scaffolding. The hash of that password is in `.env` as `KESTREL_ADMIN_PASSWORD_HASH`; `.env` is
git-ignored and never leaves the machine. Create further users under **System → Users**, and give a second
person the `admin` role before the site goes live: the only administrator who loses a password or a second-factor
device blocks user management, System and Restore, and only a second administrator (or an edit of the database, described in the deployment guide,
[`deployment.md`](node_modules/@michaelthielemann/kestrel-web/docs/deployment.md)) gets them back.

The public site at `/` answers `404 Page not found` until you create and publish a page with the slug `home` under
**Pages**. That is how a new project starts, not a setup error.

`__BUILD_COMMAND__` runs `kestrel check` first and stops there when the configuration has a problem; then it
produces a self-contained `.output`. `.env` is a development convenience — on a
server, set `KESTREL_ADMIN_PASSWORD_HASH`, `KESTREL_BLOBSTORE` and the `KESTREL_S3_*` variables in the
process environment instead. See `.env.example` for the full list.

## Site URL and robots.txt

With the `delivery` feature, every published page is written as static HTML under `data/blobs/site/` (or the
`site/` prefix of the S3 bucket), together with `sitemap.xml`, `robots.txt`, `llms.txt`, `llms-full.txt` and the search index `_search/<locale>.json`,
and the data files `_data/<collection>/<locale>.json` once `shared/data.ts` names a collection.
These files name or contain every delivered page: list a folder that only your web server protects in `unlistedPaths`
of `presetModuleConfig()` in `kestrel.config.ts`.

- `NUXT_PUBLIC_SITE_URL` is the public site's absolute URL, such as `https://example.org` or, for a site
  below the host's root, `https://example.org/site`. Every page's canonical link and `og:url`, the
  sitemap's URLs, the `Sitemap:` line in `robots.txt` and the links in the llms files are built from it.
  Without it a production build writes no `sitemap.xml`, its pages carry no canonical link and the server
  warns at start; under `__DEV_COMMAND__` an empty value stands for the dev server's own address, such as
  `http://localhost:3000`. Changing it re-renders every published page at the next start.
- `KESTREL_ROBOTS_POLICY` decides what `robots.txt` says: `allow` lets crawlers in, `disallow` keeps them
  out. Left unset, a production build (`__BUILD_COMMAND__`, started with `node .output/server/index.mjs`) allows
  crawlers whatever `NODE_ENV` the process has, `__DEV_COMMAND__` keeps them out, and the server warns at start.
  Set `disallow` on a staging server that runs a production build. A changed policy is written at the next
  start.

On a server with glibc, start the production build with `MALLOC_MMAP_THRESHOLD_=131072` in the environment of the
process (`MALLOC_MMAP_THRESHOLD_=131072 node .output/server/index.mjs`, or `Environment=` in a systemd unit). It makes
glibc hand back the native memory that rendering image variants leaves behind. glibc reads it at process start, so
a line in `.env` has no effect; musl (Alpine images) has no such setting.

The Node server answers `/robots.txt`, `/sitemap.xml`, `/llms.txt` and `/llms-full.txt` with the files the
last export wrote, the same bytes a host serving the export sends, and 404 for one it has not written
(`sitemap.xml` without a site URL, any of them before the first export). A file of the same name in your
`public/` directory is served instead. A host in front may serve the four paths from the export itself, next
to the proxy to the Node server, for example with nginx and the filesystem blobstore, where `<data dir>` is
`KESTREL_DATA_DIR` or `data/` under the app root:

```nginx
location ~ ^/(robots\.txt|sitemap\.xml|llms\.txt|llms-full\.txt|_search/[A-Za-z0-9_-]+\.json|_data/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+(\.[0-9]+)?\.json)$ {
  root <data dir>/blobs/site;
  charset utf-8;
  expires -1;
}
```

`charset utf-8` keeps the files readable as UTF-8, and `expires -1` marks them `no-cache` without an
`add_header`, which would drop the server block's own headers, such as `Strict-Transport-Security`, from
these responses. nginx answers the four paths itself, so `NUXT_KESTREL_ACCESS_SITE` does not cover them: with
a site allowlist set, give the location the same addresses as `allow` lines followed by `deny all;`, or leave
the location out and let the Node server answer. With an S3 blobstore, proxy each path to its object under `site/` instead; those objects
must allow anonymous reads, or the proxy must sign its requests, since a crawler takes a 403 `robots.txt` as
allowing everything. Check that `/robots.txt` answers 200. With `robots: false` or `sitemap: false` in
`kestrel.config.ts`, the file at that path is your own: take `robots\.txt` or `sitemap\.xml` out of the
location, or nginx answers 404 for it (or keeps serving the one an earlier start exported) instead of passing
the request on to the Node server, which serves your `public/robots.txt` or `public/sitemap.xml`. §7 of the
deployment guide, [`deployment.md`](node_modules/@michaelthielemann/kestrel-web/docs/deployment.md), has the
details, including a site below the host's root.

## Updating a deployed site

`kestrel update prepare` and `kestrel update deploy` start the built site on a copy of the data, so every environment in
`kestrel.environments.json` needs this block, next to the target, storage and backup settings, and both commands refuse
without it:

```json
"update": {
  "release": { "dir": ".output" },
  "localBoot": {
    "command": ["node", "server/index.mjs"],
    "dir": ".",
    "env": {
      "KESTREL_DATABASE_FILE": "{database}",
      "KESTREL_BLOBS_DIR": "{blobs}",
      "PORT": "{port}",
      "NITRO_PORT": "{port}",
      "NUXT_APP_BUILD_ID": "{build}"
    },
    "readyPath": "/api/ready"
  }
}
```

The deployment guide, [`deployment.md`](node_modules/@michaelthielemann/kestrel-web/docs/deployment.md) §9, explains each entry.

A deploy whose verification fails goes back on its own only when the new release saved no content. The layer names the
tables of its modules that hold no content. A table of a module of your own that the app rebuilds by itself belongs in
`kestrel.config.ts` or `shared/model.ts`, as `export const instanceStateTables = ["shop_cache"];`.
Name no table in which even one row is there because a person entered or decided something.

`kestrel backup` holds the database, the public site, the uploaded files a media entry refers to and every other file your
modules store in the bucket. It leaves out uploads no media entry refers to, the files of running imports and exports,
and files the app writes again by itself, such as image variants. Name files of that last kind that a module of your own
writes in the same place, as `export const blobAreas = [{ prefix: "price-lists/", role: "derived" }];`.

## Before you commit

Run both checks:

```bash
__CHECK_COMMAND__
__TYPECHECK_COMMAND__
```

`check` runs `kestrel check`: it loads the project the way the server does, in a scratch copy, and reports every
boot problem (a broken pipeline, a module config the schema refuses, a preset override the layer rejects)
without starting anything. It runs `nuxt prepare` in that copy first, so it takes a few seconds.
`typecheck` runs `nuxt typecheck` over the app and the shared files.

A block under `app/blocks/` declares its props with the runtime form of `defineProps`, with a field
factory per prop (`defineProps({ heading: textField({ … }) })`). The type form `defineProps<{ … }>()` carries
no schema, and the build refuses it.

`__KESTREL_COMMAND__ explain <pipeline>` shows the steps, triggers and event listeners of one pipeline,
and `__KESTREL_COMMAND__ manifest` prints what the booted project describes. Run `kestrel` only through
the installed `@michaelthielemann/kestrel-cli` like this, never by its bare name through `npx`: the
unscoped name belongs to an unrelated npm package that `npx` would download and run when the local one
is missing.

## Where to change what

| File | Holds |
| --- | --- |
| `shared/model.ts` | locales, collections and their fields, the enabled features |
| `shared/collections-ui.ts` | how each collection looks in the admin: labels, icons, field layout |
| `kestrel.config.ts` | modules, roles and permissions, the bootstrap admin user |
| `app/blocks/*.vue` | the page-builder blocks; the `defineProps` of a block is its schema |
| `nuxt.config.ts` | Nuxt itself; the layer is pulled in through `extends` |
| `.env` / `.env.example` | admin password hash, blobstore choice, S3 credentials |

Adding a block is one new `.vue` file under `app/blocks/`; adding a collection is one entry in
`contentTypes` plus its entry in `shared/collections-ui.ts`. Data (SQLite database and blobs) lives
under `./data/`, which is git-ignored.

New database files are readable by their owner only. On a server, set who reaches `data/` as "Who can read the files"
in [`deployment.md`](node_modules/@michaelthielemann/kestrel-web/docs/deployment.md) says, above all when nginx reads
the pages from `data/blobs/site`.

## Documentation

- Consuming the layer, end to end: [`consuming-kestrel-web.md`](node_modules/@michaelthielemann/kestrel-web/docs/consuming-kestrel-web.md)
- What a layout of your own and your blocks owe the visitor, such as the skip link, one `main` and one `h1` per page: [Accessibility](node_modules/@michaelthielemann/kestrel-web/docs/consuming-kestrel-web.md#accessibility)
- Architecture of the layer: [`architecture.md`](node_modules/@michaelthielemann/kestrel-web/docs/architecture.md)
- The Kestrel backend: <https://github.com/MichaelThielemann/kestrel>

The `docs/` folder of the installed layer matches the version you run. The same files are online at
`https://github.com/MichaelThielemann/kestrel-web/tree/v<version>/docs`, where `<version>` is the
`@michaelthielemann/kestrel-web` version in your lockfile.
