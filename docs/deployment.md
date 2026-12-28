# Deploying

A kestrel-web app is one Nuxt build and one process: `nuxt build` produces an `.output` that carries
the public site, the admin UI and the embedded Kestrel backend, and `node .output/server/index.mjs`
runs all three. There is no separate CMS process, no database server and no build step on the target.
This page is what an operator needs on top of [`consuming-kestrel-web.md`](consuming-kestrel-web.md) §7.

## 1. Build and ship

```bash
pnpm install
pnpm exec kestrel check       # gate: boot problems without starting anything
pnpm exec nuxt build          # writes .output/
```

`kestrel check` comes from `@michaelthielemann/kestrel-cli`, a dev dependency (consuming guide §7). It
exits 1 on a problem the server would refuse to start with, so the build stops before `nuxt build`. A
project created with `create-kestrel` runs both in its `build` script (`kestrel check && nuxt build`); an older
project adds the check to its own script. The server itself does not use it: `.output` runs without it.

Run the build, and with it the check, without `NODE_ENV=production` and without the runtime secrets
(`KESTREL_ADMIN_PASSWORD_HASH`, `KESTREL_BLOBSTORE`, the `KESTREL_S3_*` variables): `nuxt build` fixes
`NODE_ENV` to `production` inside the bundle by itself. The check loads the project the way the server does, in a
scratch copy: it boots the modules from `kestrel.config.ts` with the variables of the build environment, so it
verifies the configuration and the modules' own settings; the variables a production start requires show up only
when the server starts.

The install needs the dev dependencies, or the `kestrel` command is missing. A CI system or platform builder that
exports `NODE_ENV=production` for the whole job does both wrong at once: the package manager skips the dev
dependencies, so the build stops with `kestrel: command not found`, and where the dev dependencies are present,
the check demands the production secrets. Unset `NODE_ENV` for the install and build steps, or set it only in the
runtime environment (the `ENV` line of the final image in §6, not the build stage). Where the builder cannot do
that, install with the dev dependencies explicitly (`pnpm install --prod=false`, `npm ci --include=dev`) and run
the build as `NODE_ENV=development pnpm build`; `nuxt build` still produces a production bundle.

Ship `.output` only. It has no dependency on `node_modules`, the sources or the working directory:
the JSON Schemas (`pages.body`, `settings.navigation`, `redirects.rules`) are inlined into the server
bundle at build time, and no build-machine path is baked in.

Copy it with a tool that keeps symlinks — `cp -a`, `rsync -a`, `tar`, an OCI image layer.
`.output/server/node_modules/@michaelthielemann/*` are symlinks into
`.output/server/node_modules/.nitro/`; a `cp -r` dereferences them and can leave a partial package
behind, which surfaces as a 500 on the first route that imports it.

The target needs Node 22.18 or newer, the minimum the packages declare. The backend stores content through
`node:sqlite`, which older Node versions do not have. Node prints one `ExperimentalWarning: SQLite is an experimental feature`
line at startup; `--disable-warning=ExperimentalWarning` silences it.

A production boot always needs a build that ran against the **current** block library: `pages.body`
is generated from `app/blocks/*.vue` (§5 of the consuming guide). Deploy build output, never sources.

### Third-party native code

`.output` carries the image library sharp (Apache-2.0) and two packages for the platform of the build machine:
`@img/sharp-<platform>`, sharp's native addon (Apache-2.0), and `@img/sharp-libvips-<platform>`, the prebuilt libvips
(LGPL-3.0-or-later; for example `linux-x64` for glibc, `linuxmusl-x64` for the Alpine image in §6). Where a platform
has no separate libvips package (for example Windows or WebAssembly), `@img/sharp-<platform>` bundles libvips; its own
`package.json` states the licence. The libraries are shared objects that the server loads at run time.

The libraries inside, with the terms they are used under:

| Libraries | Licence |
|---|---|
| libvips, glib, pango, librsvg, libheif, libexif, fribidi, proxy-libintl | LGPLv3, through the "any later version" clause of the LGPLv2 or LGPLv2.1 |
| cairo | Mozilla Public License 1.1 |
| aom | BSD 2-Clause plus the Alliance for Open Media Patent License 1.0 |
| the rest | MIT, BSD or BSD-like, zlib, IJG, libpng licence |

The `README.md` of the `@img/sharp-libvips-<platform>` package lists every library with its licence and is the
authoritative list; it changes with the libvips version. When a built `.output`, or an image made from it, is passed
on to others, the terms of these licences apply to the libraries in it.

### Third-party notices

The build writes `third-party-notices.txt` into `.output/public/` with the licence texts the layer has to ship along
with the admin's icons (Lucide, ISC; the icons derived from Feather under MIT). The server answers it at
`/third-party-notices.txt`, like any other file of `public/`. A file of that name in your own `public/` is kept: the
layer's text follows it after a separator line, so the one file carries both. The file does not depend on your
minifier's licence comment handling. A setup that serves only the delivery export and not `.output/public` has to
serve the file next to the export.

## 2. Environment

Nitro's own variables:

| variable | effect |
|---|---|
| `PORT` / `NITRO_PORT` | listen port (default 3000) |
| `HOST` / `NITRO_HOST` | listen address (default all interfaces) |
| `NODE_ENV=production` | `nuxt build` fixes `NODE_ENV` to `production` inside the server bundle, so a built server applies `#kestrel/config`'s production rules (missing secrets are hard errors, below), keeps the JSON-Schema validator off `watch` and makes `presetModuleConfig()` allow crawlers in `robots.txt` when neither its `robots.policy` nor `KESTREL_ROBOTS_POLICY` names a policy (or when `kestrel.config.ts` computes `robots.policy` from `NODE_ENV`), whether the variable is set or not; `KESTREL_ROBOTS_POLICY=disallow` in the environment keeps crawlers out of a production build. A hand-written `kestrel-delivery-static` entry without `robots.policy` takes its default from the running process's `NODE_ENV` and writes `Disallow: /` without it, so give it `robots.policy` or set `NODE_ENV=production`. Set it anyway: the packages outside the bundle (`.output/server/node_modules`), Vue among them, read it from the running process and load their development builds without it |

kestrel-web's own, all read while `kestrel.config.ts` loads:

| variable | required | effect |
|---|---|---|
| `KESTREL_APP_ROOT` | no | the directory `data/` and `data/export` resolve against; defaults to the process cwd |
| `KESTREL_DATA_DIR` | no | overrides that: `kestrelDataDir()` returns it verbatim, and the SQLite file and blobs go under it |
| `KESTREL_DEVICE_KEY` | in production without `mfa` | the key that signs the device cookies of known devices (64 hex digits); `deviceKeys()` uses the `mfa` feature's keys without it, and otherwise a random key per process, with a boot warning under `NODE_ENV=production`, so a restart forgets every known device until its next sign-in |
| `KESTREL_MFA_KEY` | in production, with the `mfa` feature | the key that seals the second factors' secrets (64 hex digits); `mfaKey()` throws without it under `NODE_ENV=production` and otherwise falls back to a development key with a boot warning |
| `KESTREL_ADMIN_PASSWORD_HASH` | in production | the bootstrap user's password hash; `adminPasswordHash()` throws without it under `NODE_ENV=production` and otherwise falls back to the hash of `change-me` with a boot warning |
| `KESTREL_RECOVERY_USERNAME`, `KESTREL_RECOVERY_PASSWORD_HASH` | no, both or neither | emergency access for a locked-out account: read by `envRecovery()` and given by `presetModuleConfig()` to authn-multi and, with the `mfa` feature, to mfa-totp; the next start sets the hash as the account's password, ends its sessions and removes its second factor, once per pair, with a warning at every start while they are set. Set them only for the recovery and remove them right after (§7, "Locked-out administrator") |
| `KESTREL_BLOBSTORE` | in production | `s3` or `filesystem`; `envBlobstore()` throws in production when it is neither |
| `KESTREL_S3_BUCKET`, `KESTREL_S3_ENDPOINT`, `KESTREL_S3_REGION`, `KESTREL_S3_ACCESS_KEY_ID`, `KESTREL_S3_SECRET_ACCESS_KEY` | with `KESTREL_BLOBSTORE=s3` | the S3 blobstore, `forcePathStyle: true`; each missing one throws naming itself |
| `KESTREL_S3_ALLOW_INSECURE_ENDPOINT` | no | `true` lets `KESTREL_S3_ENDPOINT` be plain `http://` outside loopback (`localhost`, `127.0.0.0/8`, `[::1]`), with a warning at every boot; otherwise such an endpoint stops the boot, since credentials, objects and replica snapshots would cross the network unencrypted |
| `KESTREL_REPLICA_SITE_ID` | with `replication` | the name of the site the replica belongs to, one value per environment, read by `envReplication()` into `presetModuleConfig`'s `replication.siteId`; a start whose replica names another site stops at boot (§9). Unset or empty with the `replication` feature: except in a local start (§9), the server does not start, and `definePreset()` names the missing `siteId` (`preset/replica-site-id-unset`) |
| `NUXT_PUBLIC_SITE_URL` | no, but expected with `delivery` | the public site's absolute URL, with a base path when the site lives below the host's root; the editor's preview links, every exported page's `<link rel="canonical">` and `og:url`, `sitemap.xml`, the `Sitemap:` line of `robots.txt` and the URLs in `llms.txt` are built from it. Empty in a production build: no canonical link, no `sitemap.xml`, paths in `llms.txt`, and a warning at boot; empty under `nuxt dev`: the dev server's own origin, such as `http://localhost:3000`. A change re-renders every page at the next start. The Node server answers `/sitemap.xml` from the export, and so does a host that serves the export's `site/` prefix (§7, "Index files") |
| `NUXT_PUBLIC_KESTREL_TIME_ZONE` | with date fields | the site time zone (`runtimeConfig.public.kestrelTimeZone`), an IANA name such as `Europe/Berlin`, in which editors enter dates and `formatFieldDate` renders them, and in which the cron triggers run, so setting or changing it moves the schedules (`cron.timezone` in `kestrel.config.ts` wins); usually set in `nuxt.config.ts` instead. Empty (default) is allowed only without date fields; with them, as with a name the server does not know, the start stops |
| `NUXT_PUBLIC_KESTREL_ROUTE_FOCUS` | no | `false` switches off the public layer's focus move to `#site-main` after a client-side navigation (`runtimeConfig.public.kestrelRouteFocus`), for a project that manages focus itself. Default `true` |
| `NUXT_PUBLIC_KESTREL_MAIN_LINKS` | no | `true` gives the links in the default layout's main content the accent colour and an underline (`runtimeConfig.public.kestrelMainLinks`); links with `role="button"`, `.button` or `.btn` and links a block styles itself stay as they are. Default `false`: the layer sets no style on links in the main content |
| `KESTREL_ROBOTS_POLICY` | no | `allow` or `disallow` for `robots.txt`, read by `presetModuleConfig()` when its `robots` option has no `policy` (a `robots.policy` that differs, or `robots: false`, wins with a warning at boot, and a value other than these two stops the config from loading either way); unset means `allow` in a production build, whatever `NODE_ENV` the process has, and `disallow` under `nuxt dev`, with a warning at boot. Set `disallow` on a staging server: System → Delivery shows the policy `robots.txt` carries and where it comes from (the configuration, this variable, or the default), and warns when the default lets crawlers in. A change is written at the next start. The Node server answers `/robots.txt` with the exported file, unless the app has a `public/robots.txt` of its own (§7, "Index files") |
| `NUXT_KESTREL_ACCESS_ADMIN` / `_SITE` | no | the two IP allowlists (§7 of the consuming guide); empty means open. A production start with an empty `ADMIN` list logs one warning, which adds that no second factor is active when the config has no `mfa-totp` entry, one with `enforce: "none"`, or a `login` pipeline without `mfa.check`; `nuxt dev` never warns |
| `NUXT_KESTREL_ACCESS_TRUST_PROXY`, `_PROXY_HOPS`, `_TRUSTED_HEADER` | no | how the client address is taken behind a proxy |
| `NUXT_KESTREL_ACCESS_TRUSTED_PROXIES` | no | the proxies whose forwarding headers count, addresses or CIDR ranges; empty means loopback |
| `NUXT_KESTREL_ACCESS_PROBES` | no | `listed` (default): a probe from outside the `site` list gets 403; `minimal`: it gets `{ ok }` or `{ ready }` alone (§7) |
| `NUXT_KESTREL_ACCESS_PROBE_DETAILS` | no | `admin` (default): the probes and the boot-failure answer carry `error`, `state` and `uptimeSeconds` only for a signed-in user with `system.manage` from inside the `admin` list (§8); `all`: for every caller |
| `NUXT_KESTREL_ACCESS_SITE_CREDENTIALS` | no | `admin` (default): while the `admin` list is set, a request the `site` list admits from an address outside the `admin` list loses `Authorization` and the session cookie before its handler, so it is answered as anonymous; `all`: every admitted request keeps them (consuming guide §7) |
| `NUXT_KESTREL_SERVER_ROUTE_PREFIXES` | no | comma or whitespace separated paths of your own server routes that end in a file extension (`/feed.xml, /calendar.ics`); an entry matches the path itself and everything below it. Without an entry, the `asset-404` middleware answers such a path with an empty 404 before the route runs (consuming guide, "Your own server routes") |
| `NUXT_KESTREL_HSTS_MAX_AGE` | no | seconds for `Strict-Transport-Security: max-age=<n>` on every answer of the process, without `includeSubDomains` or `preload`; `0` sends no header. Unset, the production server sends `max-age=31536000` (one year) while the session cookie is marked `Secure` (`session.secureCookie`, on by default) and nothing when it is not; `nuxt dev` sends none unless the variable is set. Set `0` where the site is also reached over plain HTTP, where the TLS endpoint sets HSTS itself, or where another service on the same host name answers over plain HTTP on another port: a browser applies HSTS to every port of the host, so that service stops loading; a value that is not a whole number of seconds stops the start. A route rule's `headers` or a server middleware of the app that sets the header replaces this one. A statically exported site served by another host never sees it: set HSTS at that host (§7, "Response headers") |
| `NUXT_KESTREL_ADMIN_CSP_DIRECTIVES` | no | directives of your own the admin's `Content-Security-Policy` carries after the layer's, such as `default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`; empty (default) adds none, so the admin loads styles, fonts, images and requests from any origin. Only `/admin` gets them (§7, "Response headers") |
| `NUXT_KESTREL_LIMITS_MAX_JSON_BODY_BYTES` | no | the largest request body that is not `multipart/form-data`, in bytes, answered with 413 above it before any pipeline runs; `0` or empty (default) keeps Kestrel's default of 1 MiB, and it never exceeds the body limit derived from `media.maxBytes` (§7, "Body size"). A value that is not a whole number stops the start. `0` is not "unlimited": to restore the 3.x behaviour set a large value |
| `NUXT_KESTREL_LIMITS_JSON_BODY_READ_TIMEOUT_MS` | no | how long a request body that is not `multipart/form-data` may take to arrive, in milliseconds, answered with 408 after it; `0` or empty (default) keeps Kestrel's default of 30 s. A multipart upload has no deadline of its own here. A value that is not a whole number stops the start. `0` is not "unlimited": to restore the 3.x behaviour set a large value |
| `NUXT_KESTREL_LIMITS_MAX_BUFFERED_BODY_BYTES` | no | the most bytes of request bodies the process holds at the same time, uploads and JSON together; a body that does not fit is answered with 503 and `Retry-After: 5` before any pipeline runs, and the admin repeats an upload by itself. `0` or empty (default) keeps 8 times the upload body limit plus 4 times the JSON body limit, 52 MiB with the defaults. The smallest valid value is one upload plus 4 JSON bodies of the largest size, 10 MiB (`10485760`) with the defaults; a smaller one, or one that is not a whole number, stops the start. How to size it: §7, "Memory for request bodies" |
| `NUXT_KESTREL_SITE_CSP_REPORT_ONLY` | no | a Content Security Policy the site's pages rendered by the process and the editor's preview under `/_preview` send as `Content-Security-Policy-Report-Only`; empty (default) sends no header, and `/admin` never gets it. The browser blocks nothing and reports what the policy would block, to the `report-uri` or `report-to` endpoint the policy names, which you provide; without one the reports only show in the browser's console. A value with a line break or a character beyond Latin-1 (such as a typographic quote) stops the start. A `Content-Security-Policy-Report-Only` the app sets itself (route rule `headers`) wins. A statically exported site served by another host never sees it (§7, "Response headers") |
| `KESTREL_STEP_LOG` | no | which pipeline steps write a `step` log line (§11): `all` (unset or empty means `all`), `errors` for the steps whose outcome is not `ok`, or `off`; read by `envStepLog()` (from `#kestrel/config`), so it applies only where `kestrel.config.ts` passes `stepLog: envStepLog()` to `defineConfig`, and there any other value stops the config from loading. Without that call every step writes its line. The `error` lines, the `http` lines, Insights and the audit log are the same in every mode. `errors` or `off` saves one synchronous log write per step under load; keep `all` while debugging |
| `KESTREL_STORAGE_MIGRATIONS` | no | `check` or `apply` for the `storageMigrations` of `media-default`, `images-default` and `authn-multi`, read by `envStorageMigrations()`. Unset or empty means `check`: a start on data in an older storage shape refuses to boot and names the migration, and any other value stops the config from loading. `apply` runs at start only the migrations that write no blobs: `authn-multi:username-key`, and `images-default:variant-slots` once the migration of `media-default` is done. `media-default:id-key-layout` writes blobs and never runs at start, only through `kestrel update` or `kestrel upgrade migrate`. It is independent of `KESTREL_MIGRATIONS` (`docs/migrations.md`) |
| `KESTREL_MIGRATIONS` | no | the switch for content migrations, only if your `kestrel.config.ts` wires it to the migrations module's `mode` (`docs/migrations.md`). The preset passes no mode of its own, so a project that neither reads the variable nor sets `migrations.mode`, such as one from the starter template, applies pending content migrations at every start (the module's default `apply`), and `kestrel update` reports no content switch for it. The migrations of the layer itself read the variable in a project without the `migrations` feature: unset, they are checked in production (a pending one stops the start) and applied under `nuxt dev` |

The `KESTREL_*` rows only apply where `kestrel.config.ts` actually calls the `#kestrel/config` helpers.
`playground/kestrel.config.ts` hard-codes a filesystem blobstore and the development hash so `nuxt build`
and `nuxt preview` need no environment at all. A deployed app is expected to use `kestrelDataDir()`,
`adminPasswordHash()` and `envBlobstore()` so a missing variable fails while the config loads, naming the
variable, rather than at the first request. `envStepLog()` is optional: the generated app's
`kestrel.config.ts` does not call it, so add `stepLog: envStepLog()` to its `defineConfig` call to switch the
step log from the environment.

The `NUXT_*` rows are Nuxt runtime config and always apply. They are read at **process start**, not at
build time — the same `.output` runs with different allowlists or a different site URL.

## 3. Persistent state

Three things survive a redeploy, and nothing in `.output` does:

| path | holds | needed when |
|---|---|---|
| `<dataDir>/kestrel.db` (+ `-wal`, `-shm`) | every document, user, revision, reference and media row | always |
| `<dataDir>/blobs/` | uploaded media, generated image variants, and the static-delivery export under `site/` | filesystem blobstore |
| `<KESTREL_APP_ROOT>/data/export/` | what **System → Delivery**'s media export writes | only if editors use the export |

`<dataDir>` is `KESTREL_DATA_DIR`, else `<KESTREL_APP_ROOT>/data`. The export directory is
`definePreset`'s `exportDir` option, defaulting to `<KESTREL_APP_ROOT>/data/export`.

With `KESTREL_BLOBSTORE=s3` the second row moves into the bucket and only the database file stays on
disk. The `site/` prefix a publish writes (page HTML, `_nuxt/`, exported media, `redirects.json`,
`sitemap.xml`, `robots.txt`, `llms.txt`, `llms-full.txt`) lives in the blobstore either way — see §8 of the
consuming guide.

`site/` is the only part of the blobstore that may be public. `media/` holds every original, including
items never published, `media-variants/` the private variants, and `replica/` (with the `replication`
feature) snapshots of the whole database with sessions and password hashes. A bucket served straight to
visitors grants anonymous `s3:GetObject` on `site/*` alone, never on the bucket, and no anonymous
`s3:ListBucket` (the rights of the app's own key are in "The app's key for the bucket", §7.6):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Principal": "*", "Action": "s3:GetObject", "Resource": "arn:aws:s3:::example-bucket/site/*" }
  ]
}
```

The preset refuses to boot when the replica prefix, a `backup-blobstore` key, the transfer prefix or a name in
`privatePrefixes` overlaps a public prefix (`site/`, or the `prefix` of `delivery-static` and `redirects-default`, or
the `publicCopy.prefix` of `media-default` and `images-default`) or the `prefix` of `media-default` or `images-default`:
`preset: … overlaps the public prefix …` or `… the media prefix …`.

Next to the database file the running process keeps its instance lock, the sidecar `<dataDir>/kestrel.db.instance-lock`
with its holder record `<dataDir>/kestrel.db.instance-lock.info` (§10). The lock is held by the operating system, so it
needs a local disk. It is local to the machine and is never part of a replica, a snapshot or a backup: leave every
`kestrel.db.instance*` file out of copies and backup jobs. With the process stopped it may be deleted; the next start
creates it again.

`.wal` and `.shm` belong to the database file. A file-level copy of `kestrel.db` alone, taken while
the process runs, is not a consistent backup.

### Who can read the files

The database holds the password hashes of the accounts, and so do its copies in the blobstore. Kestrel creates every
new database file and copy for its owner only (`0600`). With a filesystem blobstore the preset names the prefixes of
the replica and the transfer files in the `privatePrefixes` of that store (by default `replica/` and `transfer/`), whose
new files and directories are for the owner only too (`0600`, `0700`). Pages, media and their variants follow the user
mask as before. The preset adds its prefixes to the ones you name in `privatePrefixes` of the blobstore entry; an empty
list removes none. A private prefix may not overlap the public tree, the media files or their variants:
`definePreset()` refuses it with `preset/private-prefix-public` or `preset/private-prefix-media`. An S3 blobstore gets
no such setting. A `backup-blobstore` entry you add yourself comes after the preset, so name its `key`
there, or `definePreset()` warns with `preset/private-prefix-readable`:

```ts
const store = envBlobstore(dataDir);
const blobstore = store.use.endsWith("blobstore-filesystem") ? { use: store.use, config: { ...store.config, privatePrefixes: ["backups/"] } } : store;
```

Where a directory lets its group write, the group gets the new files in it too, and a user you add to that group can
read them. `UMask=0007` of §5 creates such directories, so set the two data directories yourself, once. Do it before the
first start with the unit of §5, which does not start without its data directory.

Run as root, with the user and group of the service for `mysite` (the command creates a directory that is missing and
sets owner and mode of one that exists):

- Nothing but Kestrel reads below the data directory: `install -d -o mysite -g mysite -m 700 <dataDir>`.
- nginx reads the published pages from `<dataDir>/blobs/site` (§7): add its user to the group of the service and run
  `install -d -o mysite -g mysite -m 750 <dataDir> <dataDir>/blobs`. Without group write on the two, the database and
  the private prefixes stay with the service.

Files that exist are never changed. Close them once, with the prefixes of your configuration:

```sh
chmod 600 <dataDir>/kestrel.db*
chmod -R go-rwx <dataDir>/blobs/replica <dataDir>/blobs/transfer
```

Leave out a directory you do not have. Close a snapshot the same way (`chmod 600 <file>`) when its name does not start
with `kestrel.db`, such as the `source` file of a `backup-blobstore` entry: a file that replaces another keeps its group
rights, so an open one stays open. A second process or a backup program that runs as another user can no longer read
the new files: run it as the user of the service, or see "Permissions of the database files" in the operations guide of
Kestrel. A start warns with `database-readable-by-others` while other users of the machine reach a database file.
Windows has no such permissions.

## 4. A worked run

```bash
export NODE_ENV=production
export PORT=8080
export KESTREL_APP_ROOT=/srv/mysite
export KESTREL_BLOBSTORE=filesystem
export KESTREL_ADMIN_PASSWORD_HASH='scrypt$…'
export NUXT_PUBLIC_SITE_URL=https://example.com
node /srv/mysite/output/server/index.mjs
```

```
$ curl -s localhost:8080/api/health
{"ok":true,"uptimeSeconds":3}
$ curl -s localhost:8080/api/ready
{"ready":true,"uptimeSeconds":3}
$ curl -s localhost:8080/api/limits
{"maxUploadBytes":5242880,"maxUploadPixels":52000000,"minPasswordLength":12}
```

`maxUploadPixels` is the `maxPixels` of `media-default` (`null` when it sets none), the most pixels an image may have
for the admin to send it; the admin reads the size from the file header and skips a larger image in the browser.
`minPasswordLength` is the `minPasswordLength` of the account module (`session.minPasswordLength` in
`presetModuleConfig()`, default 12); the admin reads it to check a new password before it sends it. The route needs no
sign-in, and the value is a setting, not a secret.

The Nitro plugin boots the backend as the process starts — before the first request — creating
`<dataDir>/kestrel.db` and the bootstrap user. From then on it logs one JSON line per pipeline step to
stdout, unless `KESTREL_STEP_LOG` narrows that (§2; it takes effect where the config passes `envStepLog()`).

## 5. systemd

```ini
# /etc/systemd/system/mysite.service
[Unit]
Description=mysite
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=mysite
WorkingDirectory=/srv/mysite
Environment=NODE_ENV=production
Environment=PORT=8080
Environment=HOST=127.0.0.1
Environment=NUXT_KESTREL_ACCESS_TRUSTED_HEADER=x-real-ip
Environment=KESTREL_APP_ROOT=/srv/mysite
Environment=KESTREL_BLOBSTORE=filesystem
Environment=NUXT_PUBLIC_SITE_URL=https://example.com
Environment=MALLOC_MMAP_THRESHOLD_=131072
EnvironmentFile=/etc/mysite/secrets.env
ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning /srv/mysite/output/server/index.mjs
Restart=on-failure
RestartSec=15s
TimeoutStopSec=90s
StateDirectory=mysite
ReadWritePaths=/srv/mysite/data

[Install]
WantedBy=multi-user.target
```

`KESTREL_ADMIN_PASSWORD_HASH` and the `KESTREL_S3_*` values go in `EnvironmentFile`, not in the unit.
The database and its copies are for the service's user alone; "Who can read the files" (§3) says what to set on the
data directories for this unit. The directory in `ReadWritePaths=` has to exist before the first start, or the unit fails
with `status=226/NAMESPACE`. "Hardening" (§7.6) has a drop-in that limits what the service can reach on the machine.

`Restart=on-failure` is the right policy: a boot failure exits with code 1 after a JSON line on stderr naming
the failing module and the reason, followed by a multi-line banner with a hint (§11), so the unit retries
rather than sitting in a broken state.

`RestartSec=15s` keeps a crash loop slow enough not to reach `StartLimitBurst`. The instance lock (§10) needs no
waiting: a clean stop, a crash, `kill -9`, a power loss and a hard reset leave nothing to wait for, so the next start
takes the lock at once. It is refused with `instance-locked` only while a process still runs on the database.

`TimeoutStopSec=90s` is set explicitly because the default depends on the distribution (90 s or 45 s), and a stop
can take up to 60 s (§10).

`Restart=on-failure` reacts only to the process ending. A process that lost its instance lock (§8) keeps
running, so a second unit polls `/api/health` and restarts the service when it answers 503:

```ini
# /etc/systemd/system/mysite-health.service
[Unit]
Description=Restart mysite when it asks to be replaced

[Service]
Type=oneshot
ExecStart=/bin/sh -c 'curl -s -o /dev/null -m 5 -w "%%{http_code}" http://127.0.0.1:8080/api/health | grep -qx 503 && systemctl restart mysite || true'
```

```ini
# /etc/systemd/system/mysite-health.timer
[Unit]
Description=Poll the health of mysite

[Timer]
OnBootSec=2min
OnUnitActiveSec=30s

[Install]
WantedBy=timers.target
```

Enable it with `systemctl enable --now mysite-health.timer`. Only an answer of 503 triggers the restart: a
refused connection, which is what a restart in progress or the wait for the lock looks like, answers `000`, and
the unit's own `RestartSec` stays in charge there. Over a Unix socket (below) add `--unix-socket` with the
socket path to the `curl` call and `-H 'X-Real-IP: 127.0.0.1'`, because a socket connection has no peer address.

The probe carries no client header, so the layer judges it by its peer address against the `site` allowlist (§7).
With `NUXT_KESTREL_ACCESS_SITE` set, `127.0.0.1` has to be in the list: otherwise the call answers 403 and the
timer never restarts anything. The same holds for every other liveness probe that reaches `/api/health` from the
machine itself, and the header of the socket call only helps while `NUXT_KESTREL_ACCESS_TRUSTED_HEADER` is
`x-real-ip`, as in the unit above. Under `NUXT_KESTREL_ACCESS_TRUST_PROXY` alone, a socket call without a header
has no address at all and gets 403 while the list is set; send `-H 'X-Forwarded-For: 127.0.0.1'` instead.

`NUXT_KESTREL_ACCESS_TRUSTED_HEADER=x-real-ip` matches the `X-Real-IP $remote_addr` line of the proxy in
§7. Without it every request reaches the server from the proxy's address, and the IP allowlists, the
per-address login limit and the client address in every audit entry see the proxy instead of the visitor
("Client address" in §7).

To reach the process over a Unix socket instead of loopback, drop `PORT` and `HOST` from the unit, point every
`proxy_pass` at `http://unix:/run/mysite/kestrel.sock` ("Unix socket" in §7) and add:

```ini
Environment=NITRO_UNIX_SOCKET=/run/mysite/kestrel.sock
RuntimeDirectory=mysite
RuntimeDirectoryMode=0750
UMask=0007
```

The proxy's header then decides the client address, so `NUXT_KESTREL_ACCESS_TRUSTED_HEADER` or
`NUXT_KESTREL_ACCESS_TRUST_PROXY` has to be set, as above. The process does not remove a socket file it leaves
behind when it is killed or crashes, and a start that finds the file fails with `listen EADDRINUSE`.
`RuntimeDirectory=` rules that out: systemd removes `/run/mysite` with the socket in it at every stop, the
restart after a failure included. A socket path outside a runtime directory, or `RuntimeDirectoryPreserve=`
set to `restart` or `yes`, needs `ExecStartPre=/usr/bin/rm -f <socket>` for the same reason: only the default
`no` removes the directory on the restart that follows a crash.
nginx needs write permission on the socket, or it answers 502 and logs `connect() … failed (13: Permission
denied)`: put the user nginx runs as into the service's group (`usermod -aG mysite www-data`, then restart
nginx) and keep `UMask=0007`, which gives the socket mode 0770. The mask applies to every file the process
creates, so the blobs are group-writable and closed to everyone else; the database, its copies and the replica get
only what "Who can read the files" (§3) says. `UMask=0000` would open the blobs to every local user.

### Rendering images in a process of its own

With the `images` feature, `images-default` decodes and renders in the server process. To render in child processes
instead, set the option through `overrides`:

```ts
overrides: {
  "@michaelthielemann/kestrel-images-default": { isolation: { process: true, memoryLimitMb: 400 } },
},
```

A process that crashes, runs out of memory or exceeds `renderTimeoutMs` then ends alone: the variant records the
failure (`render-crashed`, `render-over-memory` or `render-timeout`, shown under **System → Images**) and the server
goes on. Use it when originals come from people you do not choose, or when a render has taken the server down.

It does not save memory. With 18 sizes of one 24-megapixel progressive JPEG, rendered through `images-default` in a
process without a server and with `MALLOC_MMAP_THRESHOLD_=131072`, the calling process and its child together took
267–273 MB instead of 199–212 MB, about 60 MB more. Count the child processes into the memory limit of the service or
container.

`memoryLimitMb` (at least 128) is the most resident memory one process may use; without it a process has no limit of
its own. Set it so that the server and `renderConcurrency` + 1 processes of that size fit into the limit of the
service together, and leave about 60 MB per process for what it takes between two checks. The
[README of images-default](https://www.npmjs.com/package/@michaelthielemann/kestrel-images-default) has the figures.

Under systemd, add this line to the unit:

```ini
[Service]
OOMPolicy=continue
```

With the default, `OOMPolicy=stop`, systemd stops the whole unit as soon as the kernel ends a child process for lack
of memory, the server included. The line does not protect the server from the kernel in every case, `memoryLimitMb`
does more. How Cloud Foundry and Kubernetes react when the kernel ends a child process in a container is not
measured; either may stop the whole container.

## 6. Container

```dockerfile
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS build
WORKDIR /app
RUN corepack enable
COPY pnpm-lock.yaml package.json ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm exec kestrel check
RUN pnpm exec nuxt build

FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a
WORKDIR /app
ENV NODE_ENV=production NITRO_HOST=0.0.0.0 PORT=3000 KESTREL_DATA_DIR=/data
COPY --from=build /app/.output ./.output
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
CMD ["node", "--disable-warning=ExperimentalWarning", ".output/server/index.mjs"]
```

The digest pins the image index, so a build always starts from the same base; the tag in front of it only
says what the digest is. `docker buildx imagetools inspect node:22-alpine` prints the current one. Move it on a schedule rather than
by accident: Dependabot's `docker` ecosystem and Renovate both open a pull request for a new digest.

The process runs as `node`, not as root, and can write nothing but `/data`; `.output` stays owned by root.
The `mkdir` and `chown` come before `VOLUME`, so a new named volume starts out owned by `node`; a directory
bind-mounted at `/data` must be writable by uid 1000 as well.

`COPY --from=build` keeps the symlinks inside `.output/server/node_modules`, so the copy caveat of §1
does not apply here. Mount `/data` — without a volume the database is lost with the container.
`NITRO_HOST=0.0.0.0` is needed for the port to be reachable from outside the container.
The example sets no `MALLOC_MMAP_THRESHOLD_` (see the media memory note in §7) because `node:22-alpine` uses musl,
which has no such setting. On an image with glibc, such as `node:22-slim`, add `MALLOC_MMAP_THRESHOLD_=131072` to
the `ENV` line.
A reverse proxy in front of the container does not connect over loopback, so list its address (or the container
network's gateway range) in `NUXT_KESTREL_ACCESS_TRUSTED_PROXIES`; until then its forwarding headers are
ignored and every request counts as coming from the proxy.

For a health check, use `/api/ready`: it answers 503 while the backend is still booting or its
database is unreachable, and 200 once it can serve. `/api/health` and `/api/ready` answer `HEAD` with
the status of the `GET` and no body, so a checker that sends `HEAD` sees the same result.

Run the container with `--restart unless-stopped` (or `always`). After a kill without a clean exit (`docker kill`, an
out-of-memory kill) the restart takes the instance lock at once (§10) as long as the data directory is a local volume;
a lock on a network file system is not reliable, and a restart can be refused there with `instance-locked`.

## 7. Reverse proxy

The examples expect the proxy on the machine of the app. For a proxy on another machine, see "TLS between the proxy and
the server" (§7.6).

The read limit for `/api/` (below) needs three definitions in the `http` context; a file in `/etc/nginx/conf.d/` is
included there. The `geo` block lists the addresses that are exempt, such as an editorial team behind one address:

```nginx
geo $kestrel_known_address {
  default 0;
  203.0.113.0/24 1;
}

map "$request_method:$kestrel_known_address" $kestrel_api_key {
  default "";
  "~^(GET|HEAD):0$" $binary_remote_addr;
}

limit_req_zone $kestrel_api_key zone=api:10m rate=5r/s;
```

The server blocks:

```nginx
server {
  listen 80;
  server_name example.com;
  return 301 https://$host$request_uri;
}

server {
  listen 443 ssl;
  server_name example.com;

  add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
  add_header X-Content-Type-Options nosniff always;
  add_header Referrer-Policy same-origin always;
  add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()" always;

  client_max_body_size 6m;

  location ~ ^/(robots\.txt|sitemap\.xml|llms\.txt|llms-full\.txt|_search/[A-Za-z0-9_-]+\.json|_data/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+(\.[0-9]+)?\.json)$ {
    root /srv/mysite/data/blobs/site;
    charset utf-8;
    expires -1;
  }

  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 300s;

    proxy_hide_header X-Content-Type-Options;
    proxy_hide_header Referrer-Policy;
    proxy_hide_header Permissions-Policy;
    proxy_hide_header Strict-Transport-Security;

    gzip on;
    gzip_vary on;
    gzip_types text/css text/javascript application/javascript image/svg+xml text/plain text/xml application/xml application/json;

    location ^~ /api/ {
      gzip off;
      limit_req zone=api burst=40 nodelay;
      limit_req_status 429;
      proxy_pass http://127.0.0.1:8080;
    }

    location ~ ^/(admin|_preview)(/|$) {
      gzip off;
      proxy_pass http://127.0.0.1:8080;
    }
  }
}
```

Points that matter:

- **Request headers.** The proxy passes the admin's request headers `x-kestrel-account`, `x-kestrel-background` and
  `x-request-id` to the server, as nginx does by default. One that forwards only a list of headers needs all three:
  without `x-kestrel-account` the server no longer refuses a request from a page of another account. The value of `x-kestrel-account` is the id of the account; with `authn-single` that
  id is the login name, so a proxy that logs request headers records it.
- **Response headers.** The admin layer sends `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: same-origin`,
  `X-Content-Type-Options: nosniff` and a `Permissions-Policy` that turns off camera, microphone, geolocation,
  payment and USB on every route under `/admin`; the public site is left to you. The server also sends
  `X-Content-Type-Options: nosniff` on everything it answers, `/_nuxt` and `/api/ready` included, and never sends
  `X-Powered-By`. The three `add_header` lines after HSTS stay needed for what nginx or a CDN serves without the
  process, such as a static export, `/_nuxt` from disk or `/media`, and give the whole site the same values, and `proxy_hide_header` keeps the answer from carrying each
  of them twice on `/admin`. The framing header stays with the layer because only `/admin` must not be
  embedded: the editor's preview frames the public site from the same origin, and whether other sites may
  frame your pages is your decision. The process itself sends `Strict-Transport-Security: max-age=31536000` on every
  answer while the session cookie is marked `Secure` (`session.secureCookie`, the default), so a deployment whose
  TLS endpoint adds none still gets HSTS; `NUXT_KESTREL_HSTS_MAX_AGE` (§2) sets another `max-age`, `0` turns it off,
  and it never sets `includeSubDomains`. HSTS covers every port of the host name, so a service of your own that
  answers over plain HTTP on another port of the same host stops loading in a browser that saw the header; set `0`
  for such a host. A `Strict-Transport-Security` the app sets itself, in a route
  rule's `headers` or a server middleware, replaces the layer's on the answers it covers. The pages and files nginx
  or a bucket serves from the static export (§7.5) never pass the process, so the variable does not reach them; their
  host sets HSTS, as the `add_header` lines here do. Behind this nginx keep HSTS in the proxy, where it can carry
  `includeSubDomains`: `proxy_hide_header Strict-Transport-Security` drops the process's header, because nginx sends
  its own after the process's and a browser reads only the first. A proxy of your own that sets HSTS needs the same
  line, or `NUXT_KESTREL_HSTS_MAX_AGE=0`.
  The admin layer also sends a `Content-Security-Policy` on every route
  under `/admin`, under `nuxt dev` as well: `script-src 'nonce-…' 'strict-dynamic' 'self'; object-src 'none';
  base-uri 'self'; frame-ancestors 'self'`, with a new nonce per answer that the layer writes onto every
  `<script>` and `<link rel="modulepreload">` of the admin page, scripts from your `app.head` included. Inline
  event handlers (`onclick="…"`), `javascript:` URLs and `eval()` do not run there. The policy names no
  `style-src` and no `default-src`, so stylesheets, fonts, images, maps and requests to other origins load as before.
  `NUXT_KESTREL_ADMIN_CSP_DIRECTIVES` (`runtimeConfig.kestrel.adminCspDirectives`, empty by default) adds directives
  of your own after the layer's, separated by `;`, for a project that wants the admin to load from listed origins
  only. The admin shell runs under
  `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; frame-src 'self'; connect-src 'self'; worker-src 'self' blob:`
  (`'unsafe-inline'` because the rich-text editor and the components set inline styles); add the origins of every
  external service your `app.head` or your admin code uses to the matching directive, such as
  `https://fonts.googleapis.com` to `style-src` and `https://fonts.gstatic.com` to `font-src` for Google Fonts, or the
  map provider's script, tile and API hosts. A service whose origin is missing stops loading in the admin. The
  setting may not name `script-src`, `script-src-elem`, `script-src-attr`, `object-src`, `base-uri` or
  `frame-ancestors`, which the layer sets, nor a directive twice; either, or a line break, stops the start. It reaches
  only `/admin`, never the public pages or the preview.
  A policy the app sets for `/admin` itself, through route rule `headers` or a server middleware, stays: the layer
  sends its own as a second `Content-Security-Policy`. A browser enforces every policy it receives, so a policy of
  the app's or one a proxy adds must not limit scripts further; one with a `script-src` but without the nonce
  blocks the admin. While a policy is sent, the admin page answers with `Cache-Control: no-store`, so no cache keeps
  a page whose nonce is known. `NUXT_KESTREL_ADMIN_CSP` (`runtimeConfig.kestrel.adminCsp`) sets the mode: `enforce`
  (the default) as described, `report-only` sends the same policy as `Content-Security-Policy-Report-Only` so the
  browser only reports what it would block (violations show in the browser's developer console; the layer's policy
  has no report endpoint), and `off` sends no policy. Any other value is read as `enforce`, and the server
  warns at the start when the mode is not `enforce`. Use `report-only` or `off` when a script of your own that sits
  in the admin page, such as an inline script from `useHead({ script: [{ innerHTML }] })` in `app.vue` or a plugin,
  has to run there. The policy limits script injected into the admin page itself; the
  preview under `/_preview` and the public pages share the admin's origin and carry no enforced policy from the
  layer. `NUXT_KESTREL_SITE_CSP_REPORT_ONLY` (§2) sends a policy of yours as `Content-Security-Policy-Report-Only` on
  those pages and the preview, so you learn what an enforced one would block before you set it: the inline `style`
  attributes and the `<style>` element of the image block, Nuxt's inline styles, your blocks' scripts and the
  external APIs, embeds and media they load. Every page reports Nuxt's inline import map and the inline script
  that sets `window.__NUXT__` and its config against a `script-src` without `'unsafe-inline'`: an enforced
  `script-src` for the site needs `'unsafe-inline'` or hashes of these scripts per deployment, since the layer gives
  the site no nonce. Without a `report-uri` or `report-to` directive the reports only show in the browser's console;
  with one, the browser posts them to that endpoint, which you provide, for example
  `NUXT_KESTREL_SITE_CSP_REPORT_ONLY="default-src 'self'; img-src 'self' data:; report-uri https://reports.example.com/csp"`.
  A `Content-Security-Policy-Report-Only` the app sets itself in a route rule's `headers` wins over the variable on
  the pages it covers. Pages nginx or a bucket serves from the static export (§7.5) never pass the process and carry
  no such header.
  The files at `/media/` carry their own (§8 of the consuming guide).
  `add_header` in a `location` replaces every `add_header` the `server` block set: a location that sets one
  repeats the lines it still wants, HSTS first.
- **Compression.** `gzip on` in `location /` compresses the HTML, CSS, JavaScript and SVG that the Node
  process sends as they are (an example page of 23 KB goes out as about 6 KB). The nested locations for
  `/api`, `/admin` and `/_preview` turn it off again and inherit the rest of the proxy settings, so those
  answers travel as the process sends them. The API answers hold tokens and per-user data, and compressing a
  secret next to text a request can choose is how BREACH reads it. `application/json` is in the list for the
  search index files, which hold published text only; that is why the `/api` location must say `gzip off`, since its
  answers are JSON too. nginx compresses at its default level, per response; a
  static export holds precompressed copies only when `delivery-static` writes them (`precompress`, §7.5), and
  without them `gzip_static` has nothing to serve. The Node process does not
  compress at all: without a proxy or CDN in front, every page travels several times larger.
- **Read limit for `/api/`.** A list of 200 pages (the default `maxLimit`) is about 4 MB and holds the single
  JavaScript thread for some 65 ms, a rough figure that grows with the size of the documents. Nothing in front of
  the process limits how often one address asks, so a script that repeats `GET /api/pages?limit=200` slows every save
  and every render of the editors. The `/api/` location counts requests per address in the zone `api`, at 5 requests
  a second with a burst of 40, and answers the rest with 429 (`limit_req_status 429`; nginx's default is 503).
  Choose the rate so that it times the most expensive answer stays well below one second of computing per second and
  address: 5 times 65 ms is about a third of the thread. The values are a starting point, not behaviour of the
  product. What it does and does not cover:
  - Only `GET` and `HEAD` are counted, so saving never ends in 429, and neither does the sign-in, which has its own
    limit (the preset's sign-in limit, "Client address" below). A team behind one address shares one budget: list that
    address in the `geo` block, which leaves it uncounted, rather than raising the rate for everyone. A session
    cookie cannot serve as the exemption, since nginx cannot check it.
  - The address is `$binary_remote_addr`, the one nginx sees. Behind a CDN or another proxy it is theirs, and every
    visitor would share one budget: restore the client address first (`set_real_ip_from` for the proxy and
    `real_ip_header`), or leave the limit out.
  - A limit per address does not bound a flood from many addresses.
  - Rendering and the export call the API inside the process, not through nginx, so they are not counted. A site
    that the Node process serves loads the data of the next page from `/api/site/…` in the browser, which the burst
    has to carry; a static export (§7.5) takes that load off.
  - `limit_req` stands in its own location because `/admin` and `/_preview` must not be counted. The zone is
    defined once, in the first block of this section; the examples of §7.5 refer to it by name.
  - To cap the size of a list instead, pass `overrides: { "@michaelthielemann/kestrel-content-default": { maxLimit } }`
    to `presetModuleConfig()`; `defaultLimit` follows it unless set. The value applies to every list of every
    collection, the editors' included, and a request with a larger `limit` is answered 400. A `maxLimit` below 200
    therefore breaks the admin calls that ask for 200: the reference picker and the page assignment of mounted
    collections. The page sizes of the collection lists, the media library and the media trash follow the value
    (25, 50, 100, 200, 250 and 500, those up to `maxLimit`).

- **What the collected files hold.** `sitemap.xml`, `llms.txt`, `llms-full.txt` and, with the `search` option, the
  search index files `_search/<locale>.json` name or contain every delivered page: addresses and titles in the first
  two, the whole text in the last two. A folder that only the web server protects (basic auth, an address list) is
  public in them. List every such folder in `unlistedPaths` of `presetModuleConfig()`, such as
  `unlistedPaths: ["/intern", "/en/staff"]`: its pages are delivered as before and left out of all of them. Where the
  whole site is protected, protect `/_search/`, `/_data/` and the other files as strictly as the pages.
- **The search index.** With `search: true`, `/_search/<locale>.json` is written beside the index files and served the
  same way, by the Node server or by the location above. `application/json` belongs in `gzip_types` for it: an index
  of 2,000 long pages is 7.7 MB, and 2.7 MB compressed. The `/api/` location keeps `gzip off`.
- **The data files.** With the `data` option, `/_data/<collection>/<locale>.json` is written and served the same way. A
  host with a rule of its own for `/_search/` needs one for `/_data/` too. The files hold public content, but
  are no pages: a host that wants them out of search results answers `/_data/` and `/_search/` with
  `X-Robots-Tag: noindex`. Do not block them in `robots.txt`, since a crawler that runs the page's scripts then sees an
  empty list.
- **Index files.** With `delivery`, `robots.txt`, `sitemap.xml`, `llms.txt` and `llms-full.txt` are written to
  the blobstore under `site/` (`<dataDir>/blobs/site/` with the filesystem blobstore of §5). The Node server
  answers `/robots.txt`, `/sitemap.xml`, `/llms.txt` and `/llms-full.txt` from there: the bytes of the last
  export, with the content type the export writes them with, `Cache-Control: no-cache` and an `ETag`, and 404
  for a file the export has not written (`sitemap.xml` without a site URL, `llms-full.txt` without
  `llms.full`). The site allowlist (`NUXT_KESTREL_ACCESS_SITE`) covers the exported files like every page. A
  file of the same name in the app's `public/` directory is served instead, before the allowlist runs, so with `robots: false` or `sitemap: false`
  in `presetModuleConfig()` a `public/robots.txt` or `public/sitemap.xml` of your own is what crawlers get.
  The regex location above is optional: nginx answers the four paths first, from the same files, and the
  request never reaches the Node server. The bytes are the same either way. nginx's user needs read access to
  that directory ("Who can read the files", §3). `charset utf-8` sends the charset the files are written in (without it nginx sends a bare
  `text/plain`, and a client that follows the HTTP default reads the UTF-8 titles as Latin-1). `expires -1`
  sends `Cache-Control: no-cache`; an `add_header` there instead would drop the server's
  `Strict-Transport-Security` header from these four responses, since nginx inherits `add_header` only into a
  block that sets none. Since nginx answers these paths itself, the server's site allowlist never sees them:
  with one set, give the location the same addresses as `allow` lines followed by `deny all;`, or leave the
  location out. With an S3 blobstore, proxy each path to its object instead: the S3 block of §7.5 ("Serve the static
  export from an S3 bucket") does that for the four paths together with the pages and `/media/`. The four
  objects must allow anonymous `s3:GetObject`, as the bucket policy of §3 does, or the proxy must
  sign its requests: a private bucket answers 403, and a crawler takes a 4xx `robots.txt` as allowing
  everything. Check that `curl -I https://example.com/robots.txt` answers 200. On a CDN, route the four paths
  to the `site/` prefix of the same origin, or let them through to the Node server. With a base path in
  `NUXT_PUBLIC_SITE_URL`, `robots.txt` stays at the host's root and the other three move below the base path
  (`location = /site/sitemap.xml { alias /srv/mysite/data/blobs/site/sitemap.xml; charset utf-8; expires -1; }`).
  The search index and the data files are asked for below the app's base URL (`NUXT_APP_BASE_URL`). With one set, nginx answers them from
  the same files with `location ~ ^/site/(_search/[A-Za-z0-9_-]+\.json|_data/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+(\.[0-9]+)?\.json)$ { alias /srv/mysite/data/blobs/site/$1; charset utf-8; expires -1; }`,
  and a static host or CDN maps `/site/_search/` and `/site/_data/` to `site/_search/` and `site/_data/` of the export.
  With `robots: false` or `sitemap: false` and the location kept, take `robots\.txt` or `sitemap\.xml` out of
  the regex: otherwise nginx answers 404 there, or keeps serving the file an earlier start exported, and the
  request never reaches the Node server and your `public/` file.
  A static host that serves the whole export (§8 of the consuming guide) serves them already.

- **HTTPS only.** The login sets the session in the `__Host-kestrel_token` cookie with `HttpOnly`,
  `Secure`, `SameSite=Strict` and `Path=/`; admin script never reads or writes it, and the `__Host-` prefix
  keeps another origin of the same site from planting its own. A cookie named `kestrel_token` is no longer
  read, so everyone signs in once more after the upgrade. The cookie must never travel unencrypted: port
  80 only redirects and `Strict-Transport-Security` keeps the browser on HTTPS. Chrome and Firefox accept
  the `Secure` cookie on `http://localhost` and `http://127.0.0.1`, so local development needs nothing; a
  development setup reached over plain HTTP from another host (or a browser that refuses it) sets
  `session: { secureCookie: false }` in `presetModuleConfig()`, which drops `Secure` and the prefix.
- **Cookies.** The layer and Kestrel set eight cookies, nothing else:

  | Cookie | Set by | Purpose | Attributes |
  |---|---|---|---|
  | `__Host-kestrel_token` (`kestrel_token` with `secureCookie: false`) | server | session | `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/` |
  | `__Host-kestrel_device` (`kestrel_device` with `secureCookie: false`) | server | known device, `ratelimit` feature | `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, 30 days |
  | `kestrel-admin-theme` | admin, in the browser | light or dark theme | `SameSite=Strict`, `Path=/`, `Secure` on HTTPS |
  | `kestrel-admin-lang` | admin, in the browser | admin language | `SameSite=Strict`, `Path=/`, `Secure` on HTTPS |
  | `kestrel-list-per-page` | admin, in the browser | page size of the record lists | `SameSite=Strict`, `Path=/`, `Secure` on HTTPS |
  | `kestrel-rail-collapsed` | admin, in the browser | navigation rail collapsed or open | `SameSite=Strict`, `Path=/`, `Secure` on HTTPS |
  | `kestrel-rail-width` | admin, in the browser | width of the navigation rail | `SameSite=Strict`, `Path=/`, `Secure` on HTTPS |
  | `kestrel-preview-viewport` | admin, in the browser | size of the preview pane | `SameSite=Strict`, `Path=/`, `Secure` on HTTPS |

  Each of the six preference cookies is set only when somebody chooses the setting. Without the cookie, or with a value
  of no use in it, the admin shows the default and writes nothing; only a stored language without a catalog shows the
  English texts instead of the browser's language. The six cannot be `HttpOnly`: the admin reads and
  writes them in the browser, and the server reads them only to render the same state on the first response. They hold
  a display setting each and no secret, no identity and nothing the server trusts. They carry `Secure` whenever the page
  is served over HTTPS and stay without it over plain `http://` development. The session and device cookies are never
  readable by script.
- **Second factor.** With the `mfa` feature every account sets up an authenticator app at its next sign-in
  and enters a code at each one after that. `KESTREL_MFA_KEY` (64 hex digits, `openssl rand -hex 32`) seals
  the stored secrets: keep it out of the database and its backups. To change it, set the new key and pass
  the old one in `mfa: { previousSecretKeys: [...] }`; each factor moves to the new key at its owner's next
  sign-in. A key that opens no stored factor does not stop sign-ins, but every code for such a factor is
  wrong until an administrator resets it. A user who lost the device signs in with a
  recovery code; an administrator resets the factor under **System → Users** and hands the owner the
  one-time enrollment code the reset shows, which setting up the new factor requires. The code is shown only
  once, next to a button that copies it. A press beside the dialog does not close it, and Escape, the close button and **Done** first ask whether to go back to the code or close without it, until the code has been copied; when it is lost or mistyped, **Issue enrollment code** in the same row menu (offered while the account
  has no factor set up) replaces it, and the earlier code stops working. Ten wrong codes in a
  row lock the factor for 15 minutes, each further lock twice as long. When the only administrator is
  locked out, see "Locked-out administrator" below.
- **Administrator accounts.** Keep at least two accounts that hold the `users.manage` permission, which
  the `admin` role of a scaffolded site carries. An administrator who loses the device and the recovery codes, or forgets the
  password, is reset by the other one under **System → Users**; with a single administrator, user
  management, System and Restore stay blocked until the account is recovered at a restart, as described below.
  Editors keep working and publishing meanwhile. Create the second account right after the first sign-in.
- **Known devices.** Ten wrong passwords for an account within five minutes
  block it for every browser that has not signed in to it before, for up to 15 minutes at a time. A browser
  that has keeps the `__Host-kestrel_device` cookie from its last successful sign-in (`HttpOnly`, `Secure`,
  `SameSite=Strict`, valid for 30 days, bound to the exact name of that one account) and signs in within a
  budget of its own,
  so the owner is not locked out by someone else's guesses. The same holds for wrong second-factor codes:
  from a known device they neither count towards nor wait for the factor's lock. With the `mfa` feature the
  cookies are signed with a key derived from `KESTREL_MFA_KEY` and its previous keys, so its rotation covers
  them too. Without it, `KESTREL_DEVICE_KEY` (64 hex digits, `openssl rand -hex 32`) signs them, and it also
  takes precedence when both are set; keep it out of the database and its backups. To change it, set the new
  key and pass the old one in `ratelimit: { deviceCookies: { previousSecretKeys: [...] } }`; cookies signed
  under it stay valid until they expire. Signing out, a new password or a reset factor leave a device
  cookie valid; it only ever grants a sign-in budget, never a session. A browser holds one device cookie, for
  the account that signed in last there. The budgets live in the server's memory: a restart clears every
  block, and the cookies stay valid across it as long as the key does.
- **Same origin.** A `POST`, `PUT`, `PATCH` or `DELETE` authenticated by the cookie is accepted only
  from the same origin (`Sec-Fetch-Site: same-origin`, or an `Origin` whose host is the request's
  `Host`); keep `proxy_set_header Host $host` so the two agree. Scripts and other clients send the
  token from `POST /api/login` as `Authorization: Bearer` instead, and request bodies go out as
  `content-type: application/json` — any other body type is answered 415.

- **Body size.** Every request body that is not multipart (the admin's page and settings saves, sign-in) is limited to 1 MiB and must arrive within 30 s; a larger or slower one is answered 413 or 408 before a pipeline runs. A page document with very many blocks can reach the limit, and `kestrel upgrade data` lists stored documents above it. The layer sets no larger value of its own; raise it with `NUXT_KESTREL_LIMITS_MAX_JSON_BODY_BYTES` and `NUXT_KESTREL_LIMITS_JSON_BODY_READ_TIMEOUT_MS` (§2), and keep a proxy's `client_max_body_size` at or above it.
- **Upload size.** Media uploads go through `POST /api/media` as multipart. The limit is the
  `media.maxBytes` of your module config (default 5 MiB) plus 1 MiB of multipart overhead, and the
  admin reads the effective value from `GET /api/limits` to reject an oversized file in the browser.
  A proxy limit below that turns into a 413 from the proxy, which the admin can only report as refused
  in front of the server (§11). Keep `client_max_body_size` at or above `maxBytes + 1m`.
  The media module holds every file in memory whole, on upload and when `/media/` is served from the Node
  server, and answers no `Range` requests, so a browser cannot seek in a video. Above 32 MiB it logs a
  warning at start. Each concurrent upload holds roughly two to three times the file size (request body, parsed
  file, metadata-free copy) and each `/media/` request served by Node holds one copy, so size the process memory
  accordingly; "Memory for request bodies" below limits the uploads that run at the same time. Before raising `maxBytes` that far, put large files and video on an external service or
  ship them as build assets; with the `delivery` feature visitors get the media from the static host or
  object storage, which handle `Range` themselves.
  Rendering image variants leaves native memory behind that glibc's allocator does not return to the
  system, so the process stays well above what the images need. On a server with glibc, set
  `MALLOC_MMAP_THRESHOLD_=131072` in the environment of the process: allocations of 128 KiB and more are then
  mapped on their own and handed back when freed, without a measurable loss of speed. glibc reads the variable
  when the process starts, so it has to be in the environment before Node runs: the unit's `Environment=`
  (§5), the manifest's `env:` (§10) or the container's `ENV`. A value in a `.env` file does not work, because
  the application reads that file after the process has started. Alpine's musl has no such setting.
  Two settings of `kestrel-images-default` decide how high rendering goes, both set through
  `overrides: { "@michaelthielemann/kestrel-images-default": { … } }` of `presetModuleConfig()`. `renderConcurrency`
  (default 1) is how many pictures one process renders at a time; further renders wait. A saved crop renders in the
  request when a slot is free, and otherwise answers at once with its sizes still `pending`. Uploads need no slot and
  hold their original in memory on top of what the limit allows, which counts in 512 MB. Each further picture adds
  its own memory: measured for the module alone in 512 MB with 2 cores, a 49-megapixel progressive JPEG took 281 MB at 1 and 448 to 475 MB at 2, and
  one that is also turned by its EXIF orientation 376 to 377 MB at 1 and ran out of memory at 2.
- **Memory for request bodies.** The process holds only so many bytes of request bodies at the same time,
  `NUXT_KESTREL_LIMITS_MAX_BUFFERED_BODY_BYTES` (§2), in two parts that give each other no room:

  | Part | What counts in it | Size with the defaults | Memory of the process it can take |
  |---|---|---|---|
  | JSON | JSON bodies and the text fields of uploads | always 4 times the JSON body limit, 4 MiB | 240 MiB, 200 MiB of it on the heap |
  | Files | uploads, without their text fields | the rest, 8 uploads of 6 MiB, 48 MiB | 3 times its size, 144 MiB |

  So signing in and saving go on while uploads use up their part. Both parts full at once took 360 to 400 MiB with the
  defaults, on top of what the application needs; rendering pictures comes on top of that. JSON weighs far more than its
  bytes, because parsing makes an object of every value: the costliest content found took 50 times its bytes on the heap.

  For a small container, lower `NUXT_KESTREL_LIMITS_MAX_JSON_BODY_BYTES` first, as far as the largest page document
  allows (`kestrel upgrade data` lists the stored documents above the limit). The part for JSON is 4 times its value, and
  up to 50 times that part ends up on the heap:

  | `NUXT_KESTREL_LIMITS_MAX_JSON_BODY_BYTES` | Part for JSON (4 ×) | On the heap (50 ×) | Memory of the process, measured |
  |---|---|---|---|
  | `1048576`, 1 MiB (default) | 4 MiB | 200 MiB | 240 MiB |
  | `524288`, 512 KiB | 2 MiB | 100 MiB | 135 MiB |
  | `262144`, 256 KiB | 1 MiB | 50 MiB | 80 MiB |

  Then limit the uploads with `NUXT_KESTREL_LIMITS_MAX_BUFFERED_BODY_BYTES`. Example: with 512 KiB for JSON and room for two
  uploads of 6 MiB, set `NUXT_KESTREL_LIMITS_MAX_JSON_BODY_BYTES=524288` and
  `NUXT_KESTREL_LIMITS_MAX_BUFFERED_BODY_BYTES=14680064` (2 × 6 MiB + 4 × 512 KiB). Full, that takes up to 135 MiB for JSON
  and 36 MiB for uploads.

  A request without room is answered 503 with `Retry-After: 5` before anything runs, so nothing of it is stored. The admin
  says that the server is busy and repeats the upload by itself, up to five times, each time after 5 to 7 seconds; this
  goes for the media library, a media field, replacing a file and the parts of an import. After that it shows the
  failure, and the upload can be started again; an import goes on with the part that is missing, as long as the server
  keeps the upload (`uploadTtlSeconds` of `transfer-default`, a day by default). Saving is not repeated by itself. A script that uploads has to wait and
  repeat too.

  A body keeps its room until it has arrived and its run has ended. A JSON body has 30 s to arrive
  (`NUXT_KESTREL_LIMITS_JSON_BODY_READ_TIMEOUT_MS`). An upload has no deadline of its own, only the 300 s Node gives a whole
  request, checked every 30 s: eight uploads that stall keep the part for files for about five minutes, and other uploads
  answer 503 for that long. A body is read before the caller is known, so this needs no account. A reverse proxy
  that buffers requests, as nginx does by default (`proxy_request_buffering on`), passes a request on once its body has
  arrived and so keeps stalled bodies away from Node; limit there what one address may send (`client_body_timeout`,
  `limit_conn`). A proxy or platform router that streams requests passes a stalled body through.
  `decodeOnceMaxBytes` (in bytes, default 160000000) caps the pixels kept decoded so that all sizes of a picture are
  rendered from one decode; `0` turns that off and reads the original for every size, which is slower for progressive files.
  In a container of 512 MB keep `renderConcurrency` at 1 and set `decodeOnceMaxBytes: 0`, or about `80000000`, until
  you have measured there, with the server and your own originals.
- **Client address.** The layer takes the socket peer by default, so behind a proxy every request
  looks like it comes from the proxy — which breaks the IP allowlists and the per-IP attempt limit on
  `login` (20 requests per address and minute by default, in every preset unless `unlimitedLogin: true` leaves the
  limit to the edge). Set `NUXT_KESTREL_ACCESS_TRUSTED_HEADER=x-real-ip` with the `X-Real-IP $remote_addr` line
  above (or the header your edge documents, such as `cf-connecting-ip`), or
  `NUXT_KESTREL_ACCESS_TRUST_PROXY=true` and `NUXT_KESTREL_ACCESS_PROXY_HOPS=<n>` (default 1, counted from
  the right of `X-Forwarded-For`). The edge must set or overwrite the trusted header on every request;
  passing on a value the client sent would let the client choose its address. Either header counts only
  from a peer in `NUXT_KESTREL_ACCESS_TRUSTED_PROXIES` (default loopback, which covers the nginx above);
  a caller that reaches the port directly is judged by its own address whatever it sends, and the server
  logs `forwarding header from <peer> ignored` once per peer and hour — the sign of a proxy missing from
  the list. With neither `_TRUST_PROXY` nor `_TRUSTED_HEADER` set, no header is read at all: a request that
  carries `X-Forwarded-For` is judged by its peer, every user behind the proxy shares one `login` budget, and the
  server logs the same line, naming `NUXT_KESTREL_ACCESS_TRUST_PROXY` and `NUXT_KESTREL_ACCESS_TRUSTED_HEADER`
  instead of the list. A trusted proxy's request without the trusted header is refused with 403, with or without
  allowlists, except a `GET` of `/api/health` or `/api/ready`: a load balancer's or the platform's probe
  rarely carries the header, so it is judged by its peer address against the `site` list and answered
  with `{ "ok": … }` or `{ "ready": … }` alone. With `_TRUST_PROXY` and no `_TRUSTED_HEADER`, a request
  from a trusted proxy without `X-Forwarded-For` has no client address: it passes while the list of its
  scope is empty and gets 403 once it is set. A probe without any `X-Forwarded-For` is the exception again:
  with the `site` list set it is judged by its peer address and answered with `ok` or `ready` alone, without
  the list it is answered in full. A probe whose `X-Forwarded-For` holds fewer entries than `_PROXY_HOPS`
  stays refused, and so does one over a Unix socket, which has no peer address. An invalid
  allowlist or proxy entry stops the server at start (`ip allowlist: invalid entry "…"`), it is not
  skipped.
- **Unix socket.** Nitro listens on a Unix socket when `NITRO_UNIX_SOCKET` is set. A connection there has
  no peer address and counts as loopback, so the proxy's header decides: set `_TRUSTED_HEADER` or
  `_TRUST_PROXY` as above. Without either, no request has a client address: every request is refused
  once an allowlist is set, and rate limits put all clients under one key. The server logs a warning at
  start in that case.
- **Paths.** Everything is one origin: `/` is the site, `/admin` the editorial UI, `/api` the backend,
  `/media/…` every media file's one public URL (an original or an image variant, served directly, not
  under `/api`), `/_nuxt/…` the hashed build assets. `api`, `admin` and `media` are reserved: a page slug
  or a locale of one of those names is rejected. Do not split these across upstreams; the admin talks to
  `/api` relative to its own origin.
- **Timeouts.** A media export walks the whole library in the request; a 60 s proxy timeout is too short
  for a library of any size. **Publish all** only queues the pages and answers at once.
- **Almost nothing to cache by default.** Backend answers carry `cache-control: no-store`, except
  `/media/…`: an original is `public, max-age=31536000, immutable` (its bytes never change at that URL), or
  `no-cache` with an `ETag` when `media.replaceOriginals` lets an editor replace it; a variant path is `no-store`
  on Node, since a placeholder there is replaced by the render at the same URL — see
  `docs/consuming-kestrel-web.md` §8 for the equivalent static-host headers. Cache `/_nuxt/`
  (hashed, immutable) and leave the rest to the origin, or take the load off it as §7.5 describes.

`/api/health` and `/api/ready` are in the `site` allowlist scope, not the `admin` one, so a
deployment with a closed `NUXT_KESTREL_ACCESS_ADMIN` still answers its probes. A probe from outside the
`site` list gets 403 like every other request. With `NUXT_KESTREL_ACCESS_PROBES=minimal` it gets
`{ "ok": … }` or `{ "ready": … }` alone instead, with the probe's own status code: a platform check whose
address you do not know keeps working, and anyone who reaches the server learns that it exists and whether it
is up, nothing more.

### Locked-out administrator

When the only administrator has forgotten the password, or lost the device and the recovery codes of the second
factor, nobody can help through the admin: a reset refuses the caller's own account, and the bootstrap user from
`KESTREL_ADMIN_PASSWORD_HASH` is created only while the user table is empty. Two variables give the account back at
the next start, without a route and without touching the database:

| variable | value |
|---|---|
| `KESTREL_RECOVERY_USERNAME` | the account's name, exactly as stored (letter case included) |
| `KESTREL_RECOVERY_PASSWORD_HASH` | the hash of its new password |

With both set, the start gives the account the new password, ends all its sessions and, with the `mfa` feature,
removes its second factor together with its wrong-code locks and its known devices, so it sets up a new one at its
next sign-in. Its roles stay as they are and no account
is created: a name no account has changes nothing. Each pair applies once; a restart with the same pair leaves a
password or a second factor set since alone, so a forgotten variable does not undo the new factor. While the variables
are set, every start reports the boot warning `recovery-set`, listed with the other boot warnings and logged. The start that applies them logs a warning per change that names the
account and its id. With the `audit` feature each change is also an entry under the identity `recovery` (§11, "Security
events"), and with `inbox` the account finds a message about it after signing in. The entry is written once the server
has started; without `eventsQueue` a process that ends before that leaves only the log line. One variable without the other stops the config from loading, naming the
missing one; a hash that is not a password hash stops the start with the module's config error `recovery.passwordHash: invalid_format`.

Make the hash on your own machine, so the password never reaches the server. It must meet `minPasswordLength`
(default 12); the hash does not carry the length, so nothing checks it later. In a Bash shell, `read` takes the
password without echo and `printf` is built in, so it appears in no process list or shell history:

`read -rs PW && printf '%s' "$PW" | node -e 'const c = require("node:crypto"); const s = c.randomBytes(16); console.log("scrypt$" + s.toString("hex") + "$" + c.scryptSync(require("node:fs").readFileSync(0, "utf8"), s, 64).toString("hex"))'; unset PW`

The hash is not the password, but keep it as private as the database.

**A role nobody can give.** Only an account with all rights of a role gives it, and `kestrel check` reports a declared
role that no active account can give as `role-not-grantable`, for example after a role got a new permission. The two
variables set no roles. Pass `recovery` to `presetModuleConfig` with `roles` instead:
`recovery: { username: "admin", passwordHash, roles: ["admin"] }`. The next start gives that account these roles in
place of its own, with the password and everything described above, once per value. Remove the option afterwards.

**On Cloud Foundry**, with the app `mysite` and the account `admin`:

1. Make the hash as above.
2. Set both variables. The single quotes keep the shell from reading the `$` signs of the hash:

   ```sh
   cf set-env mysite KESTREL_RECOVERY_USERNAME admin
   cf set-env mysite KESTREL_RECOVERY_PASSWORD_HASH 'scrypt$…'
   ```

3. Restart the app: `cf restart mysite`. A restage is not needed; the variables are read when the server starts.
   With the `replication` feature the start rebuilds the database from the replica first and ships the change
   like any other write.
4. Check the log: `cf logs mysite --recent | grep recovery` shows `recovery set a new password for account "admin"`
   and, with the `mfa` feature, `recovery removed the second factor of account "admin"`. `recovery names no
   account` means the name does not match a stored account; correct `KESTREL_RECOVERY_USERNAME` and restart.
5. Sign in under `/admin` with the new password, set up the new second factor and keep its recovery codes.
6. Remove both variables:

   ```sh
   cf unset-env mysite KESTREL_RECOVERY_USERNAME
   cf unset-env mysite KESTREL_RECOVERY_PASSWORD_HASH
   ```

7. Restart again, `cf restart mysite`, and check that the log no longer shows `recovery is set`.

**Risks.** Anyone who can change the app's environment (`cf set-env`, the manifest, the space's developer role) can
take over any account this way, administrators included, so give that access only to those who may administer
the site. Set both variables, never a password-free variant: the second factor is only removed together with a
new password, and a factor removed alone would leave the old password valid on its own. Until the account has set
up its new second factor, anyone who knows the new password can set one up without an enrollment code, so sign in
right after the restart (step 5) and remove the variables (step 6) at once.

Do not put the variables into the manifest: `kestrel update` and the next `cf push` would apply them to every later
start, and the warning would never go away. Never stop the app to edit the database instead: the file lives on the
container's disk and goes with it.

On a host with a fixed disk the steps are the same: set the two variables where the server's environment lives
(the `EnvironmentFile` of §5, the container's environment of §6), restart, sign in, remove them, restart.

There, with the server stopped, two commands from the project root do the same without the variables:
`kestrel user set-password <name>` sets a password and leaves the second factor as it is, and
`kestrel user reset-mfa <name>` (with the `mfa` feature) removes the second factor and prints a new enrollment code
where `requireEnrollmentCode` is set. Both end the account's sessions, are refused while a server holds the database
file, and with the `audit` feature write an entry under the identity `cli` (§11, "Security events"). With the
`replication` feature, start the server next, so that it ships the change. See the `kestrel` command reference for
their output and exit codes.

These steps have run against a local start. They have not run on Cloud Foundry yet.

Keep at least two administrator accounts so that none of this is needed (§7, "Administrator accounts").

## 7.5 Scaling public traffic

One Node process runs the public site, the admin and the API on a single JavaScript thread. As an order of
magnitude it renders about a hundred pages per second and takes about ten saves per second, where a save
holds the one SQLite connection for its atomic group (§8). Both numbers move with the size of a page, the
speed of one CPU core and what else the process is doing. Visitors and editors share that thread: a process
busy with visitors answers every save and every background render more slowly, and beyond a few dozen
simultaneous connections the slowest answers take seconds. A static file server answers tens of times more
requests per worker.

More processes are not the way out. A second process on the same `<dataDir>` is not a supported setup (§10),
so capacity comes from taking visitors off the process: serve the static export, or cache what the process
renders.

### Serve the static export

With `delivery` (§8 of the consuming guide) every published page is rendered to the blobstore, and nginx
answers visitors from those files. The Node process then serves the editors and the API only: `/admin`,
`/api` and `/_preview`. This is the recommended setup for public traffic, and it keeps the public site up
while the process restarts (§10). The block below serves the export from a directory; with an S3 blobstore,
the block in "Serve the static export from an S3 bucket" does the same from the bucket.

```nginx
server {
  listen 443 ssl;
  server_name example.com;

  add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
  add_header X-Content-Type-Options nosniff always;
  add_header Referrer-Policy same-origin always;
  add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()" always;

  client_max_body_size 6m;
  root /srv/mysite/data/blobs/site;

  error_page 404 /404.html;

  location = /404.html {
    root /srv/mysite/output/public;
    internal;
  }

  gzip on;
  gzip_vary on;
  gzip_types text/css text/javascript application/javascript image/svg+xml text/plain text/xml application/xml application/json;
  gzip_static on;

  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_read_timeout 300s;

  proxy_hide_header X-Content-Type-Options;
  proxy_hide_header Referrer-Policy;
  proxy_hide_header Permissions-Policy;
  proxy_hide_header Strict-Transport-Security;

  location ^~ /api/ {
    gzip off;
    limit_req zone=api burst=40 nodelay;
    limit_req_status 429;
    proxy_pass http://127.0.0.1:8080;
  }

  location ~ ^/(admin|_preview)(/|$) {
    gzip off;
    proxy_pass http://127.0.0.1:8080;
  }

  location /_nuxt/ {
    expires 1y;
    try_files $uri @nuxt_build;
  }

  location @nuxt_build {
    root /srv/mysite/output/public;
    expires 1y;
    try_files $uri =404;
  }

  location /media/ {
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Content-Security-Policy "default-src 'none'; sandbox" always;
    add_header Cache-Control "public, max-age=31536000, immutable" always;

    location ~ \.(meta\.json|kestrel-tmp)$ { return 404; }

    location ~ ^/media/[^/]+/variants/ {
      add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
      add_header X-Content-Type-Options nosniff always;
      add_header Content-Security-Policy "default-src 'none'; sandbox" always;
      add_header Cache-Control "no-cache" always;
    }
  }

  location ~ \.(meta\.json|kestrel-tmp)$ { return 404; }

  location / {
    charset utf-8;
    expires -1;
    try_files $uri $uri/index.html @build;
  }

  location @build {
    root /srv/mysite/output/public;
    try_files $uri =404;
  }
}
```

The `/api/` location counts reads per address in the zone `api` that §7 defines in the `http` context, so
the `limit_req_zone` of §7 belongs to this server as well; `/admin` and `/_preview` stay out of the count, and
`^~` keeps the suffix rule below from applying to the process's own answers. The proxy settings stand in the
`server` block, where both locations inherit them. The `/media/` locations repeat the lines they need because an
`add_header` there replaces the server's; the two security headers are mandatory while `/media/` shares an origin
with `/admin` (§8 of the consuming guide). The rule for `.meta.json` and `.kestrel-tmp` files stands inside `/media/` as well: nginx tries the
regex locations nested in the matched prefix before the top-level ones, so the variants location would
otherwise serve a `.kestrel-tmp` file below `variants/`, and with `^~` on `/media/` the top-level rule would
never apply below it. An original never changes its bytes at its URL and is cached for a year. A variant path
holds the original's bytes until its render replaces them at the same URL, so the nested location makes
browsers and CDNs revalidate it (`no-cache`); a year of `immutable` there would keep the placeholder.

With `media.replaceOriginals`, an editor may replace an original's bytes at its URL, so an original must revalidate
as well, as the Node server makes it (`no-cache` with an `ETag`). Make the `/media/` location answer `no-cache` for
everything under it, which also makes the nested variants location unnecessary:

```nginx
  location /media/ {
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Content-Security-Policy "default-src 'none'; sandbox" always;
    add_header Cache-Control "no-cache" always;

    location ~ \.(meta\.json|kestrel-tmp)$ { return 404; }
  }
```

Do this before the option is turned on: a browser or CDN that loaded an original as `immutable` keeps that copy for
up to a year, so a replaced file keeps showing its old version there until the entry expires or is purged.
`expires -1` sends `Cache-Control: no-cache` for a page, so a republished page shows at once, and an unknown
path answers 404, never another page's HTML. The index files of §7 are already under `root`. The site
allowlist (`NUXT_KESTREL_ACCESS_SITE`) never sees a request nginx answers from a file; restrict the public
site in nginx if it needs restricting.

**Precompressed copies.** `gzip on` compresses a file again for every request. On one workstation that cost nginx
about 0.3 ms of CPU per page at the default level, and `gzip_static on` with a precompressed copy about 0.02 ms, some
94 % less, so one worker serves many times more pages before the CPU is the limit. The export holds such copies when
the module writes them: set `precompress: true` on the `delivery-static` entry
(`overrides: { "@michaelthielemann/kestrel-delivery-static": { precompress: true } }`, §3 of the consuming guide).
It writes `<file>.gz` next to every text file of the export (pages, the build's CSS and JavaScript, `robots.txt`,
`sitemap.xml`, the index files; no images or PDFs). The module removes a copy before it writes its file and writes the
new copy afterwards, so the copy nginx finds is never older than its file. Set the option and `gzip_static on;`
together: a copy that nothing keeps current must not stay on disk under `gzip_static`, and turning the option off
makes the module remove its copies. `gzip on;` stays for the files without a copy. `gzip_static` reads files from
the file system, so the S3 setup below keeps compressing in the proxy and leaves `precompress` off. The module writes
gzip only; `brotli_static` needs a third-party nginx module and is not part of this setup.

**The page for an unknown path.** `error_page 404 /404.html` answers every 404 that nginx itself
answers with a page of your own instead of nginx's English default, which has no language, no navigation and no way
back. The page is a file of the project, `public/404.html`, which Nuxt copies to `.output/public`, and the internal location serves it from
there. The status stays 404. It has one language, the site's main one; a site in several languages names that one
and links the others, or serves one file per language prefix from its own location.

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Page not found</title>
</head>
<body>
  <main>
    <h1>Page not found</h1>
    <p>This page does not exist or has moved.</p>
    <p><a href="/">Back to the home page</a></p>
  </main>
</body>
</html>
```

`internal` keeps `/404.html` from being requested directly. The file never goes through the Node process, so a
scanner's request for a path that does not exist costs nginx a file read and the process nothing.

The export under `root` holds the pages, `/media/` and the index files, and the build's `/_nuxt/` files only
once a page has been rendered. The admin and the preview are rendered by the process from the build's own
files, so a fresh install without a published page, the first request after a deploy and an `assets: false`
setting would leave them without script. The `@nuxt_build` and `@build` locations answer from
`/srv/mysite/output/public`, the `.output/public` of the unit in §5, whenever the export has no such file;
that is also where the `public/` files of your project (favicon, fonts) are served from. Check the setup
with `nginx -t`, then `curl -skI https://example.com/admin/login` and a `/_nuxt/` file the admin page
names (200), `curl -skI https://example.com/media/<id>/variants/<file>` (`no-cache`) and the original
(`immutable`, or `no-cache` with `media.replaceOriginals`), and `curl -sk -w '%{http_code}\n' https://example.com/no-such-page` (the text of your
`404.html` and 404).

### Serve the static export from an S3 bucket

With `KESTREL_BLOBSTORE=s3` the export lives in the bucket under `site/`, and there is no directory for nginx to
read. nginx then sits in front of the bucket: it fetches the object each request names and answers with the headers
of the previous example. The bucket policy of §3 allows anonymous `s3:GetObject` on `site/*` alone, and the proxy
sends no credentials. A private bucket needs a proxy that signs its requests, which this block does not do. The site allowlist
(`NUXT_KESTREL_ACCESS_SITE`) never sees a page or a file that nginx fetches from the bucket, so a closed list
does not protect them: a private site needs a private bucket, a proxy that signs, and `allow` and `deny` lines
in nginx. The three `map` blocks belong in the `http` context, like the ones of the next section and the `geo`,
`map` and `limit_req_zone` of §7 that the `/api/` location refers to; the `server` block replaces the one above.

```nginx
map $request_uri $kestrel_file {
  "~*^(?<file>/(?:_nuxt|media)(?:/(?!\.{1,2}(?:[/?]|$))(?:[a-z0-9._~-]|%(?!2[ef]|5c|7f|c[01])[2-9a-f][0-9a-f])+)+)(?:\?|$)"  /site$file;
  default  "";
}

map $uri $kestrel_object {
  ~^/(?:_nuxt|media)/                                        $kestrel_file;
  ~^/(?:robots\.txt|sitemap\.xml|llms\.txt|llms-full\.txt)$  /site$uri;
  ~^/_search/[A-Za-z0-9_-]+\.json$                           /site$uri;
  ~^/_data/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+(?:\.[0-9]+)?\.json$  /site$uri;
  /                                                          /site/index.html;
  ~^/(?<page>[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*)/?$          /site/$page/index.html;
  default                                                    "";
}

map $uri $kestrel_media_cache {
  ~^/media/[^/]+/variants/  "no-cache";
  default                   "public, max-age=31536000, immutable";
}

server {
  listen 443 ssl;
  server_name example.com;
  ssl_certificate /etc/nginx/tls/example.com.crt;
  ssl_certificate_key /etc/nginx/tls/example.com.key;

  resolver 10.0.0.2 valid=30s ipv6=off;
  set $kestrel_bucket https://s3.example.net/example-bucket;
  proxy_ssl_server_name on;
  proxy_ssl_verify on;
  proxy_ssl_verify_depth 3;
  proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;

  add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
  add_header X-Content-Type-Options nosniff always;
  add_header Referrer-Policy same-origin always;
  add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()" always;

  client_max_body_size 6m;

  gzip on;
  gzip_vary on;
  gzip_types text/css text/javascript application/javascript image/svg+xml text/plain text/xml application/xml application/json;

  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_read_timeout 300s;

  proxy_hide_header X-Content-Type-Options;
  proxy_hide_header Referrer-Policy;
  proxy_hide_header Permissions-Policy;
  proxy_hide_header Strict-Transport-Security;

  error_page 403 404 =404 /404.html;

  location = /404.html {
    root /srv/mysite/errors;
    internal;
  }

  location @app {
    proxy_pass http://127.0.0.1:8080;
  }

  location ^~ /api/ {
    gzip off;
    limit_req zone=api burst=40 nodelay;
    limit_req_status 429;
    proxy_pass http://127.0.0.1:8080;
  }

  location ~ ^/(admin|_preview)(/|$) {
    gzip off;
    proxy_pass http://127.0.0.1:8080;
  }

  location ~ ^/(favicon\.ico|fonts/) {
    proxy_pass http://127.0.0.1:8080;
  }

  location ~ \.(meta\.json|kestrel-tmp)$ { return 404; }

  location /_nuxt/ {
    limit_except GET HEAD { deny all; }
    if ($kestrel_object = "") { return 404; }
    proxy_pass $kestrel_bucket$kestrel_object;
    proxy_set_header Host $proxy_host;
    proxy_set_header Cookie "";
    proxy_set_header Authorization "";
    proxy_intercept_errors on;
    error_page 403 404 = @app;
    expires 1y;
  }

  location /media/ {
    limit_except GET HEAD { deny all; }
    if ($kestrel_object = "") { return 404; }
    proxy_pass $kestrel_bucket$kestrel_object;
    proxy_set_header Host $proxy_host;
    proxy_set_header Cookie "";
    proxy_set_header Authorization "";
    proxy_intercept_errors on;
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Content-Security-Policy "default-src 'none'; sandbox" always;
    add_header Cache-Control $kestrel_media_cache;
  }

  location / {
    limit_except GET HEAD { deny all; }
    if ($kestrel_object = "") { return 404; }
    proxy_pass $kestrel_bucket$kestrel_object;
    proxy_set_header Host $proxy_host;
    proxy_set_header Cookie "";
    proxy_set_header Authorization "";
    proxy_intercept_errors on;
    charset utf-8;
    expires -1;
  }
}
```

What the block does, and why:

- **Which object.** `$kestrel_object` turns a path into a key: `/` into `site/index.html`, `/about` and `/about/` into
  `site/about/index.html`, and `/media/…`, `/_nuxt/…` and the four index files of §7 into the same path below `site/`.
  Only the characters that page slugs, locales and file names consist of get through, so no request can reach
  another prefix of the bucket (`media/` holds every original, `replica/` the database), and any other path is
  answered 404 without a request to the bucket. `try_files` does not work behind `proxy_pass`; the map takes its
  place. `$kestrel_bucket` holds the endpoint and the bucket in path style, as `KESTREL_S3_ENDPOINT` and
  `KESTREL_S3_BUCKET` do; for virtual-hosted addressing it is `https://example-bucket.s3.example.net`.
- **File names in every script.** A media name holds letters of any script, and its address holds them percent-encoded:
  `фото.jpg` is `/media/<id>/%D1%84%D0%BE%D1%82%D0%BE.jpg`. nginx decodes `$uri` and sends a variable in `proxy_pass` as
  it is, so a path from `$uri` would reach the bucket with raw letters and spaces. `$kestrel_file` therefore takes the
  path of a file from `$request_uri`, as the visitor sent it, and the bucket decodes it once. It takes ASCII letters and
  digits, `.`, `_`, `~`, `-` and percent-encoded characters, and leaves out the query string. A path with a part `.` or
  `..`, an empty part, or an encoded dot, slash, backslash or control character is answered 404, also where
  nginx itself would normalise it.
- **Missing objects.** A bucket without `s3:ListBucket` answers 403 for a key that does not exist, one with it 404,
  each with an XML error document. `proxy_intercept_errors` and `error_page 403 404 =404 /404.html` turn both into
  the 404 page of the previous example, which nginx reads from `root /srv/mysite/errors` (copy `404.html` from
  `.output/public` there; it is never exported to the bucket). An unknown path answers 404, never another page's HTML.
- **Build files and `public/`.** The bucket holds a build's `/_nuxt/` files only after the first page of that build
  was rendered, and never the `public/` files of your project. `/_nuxt/` asks the bucket first and, on 403 or 404,
  the Node process through `@app`, which serves the files of its own build; without that fallback the admin and the
  preview would load without script after every deploy, on a fresh install and with `assets: false`. The favicon
  and the fonts go to the process through the location that names them (`^/(favicon\.ico|fonts/)` here; list the
  paths of your `public/` directory). Unknown paths do not fall back to the process: it would render every request
  a scanner sends.
- **Requests to the bucket.** nginx passes the request headers on, and the browser sends the admin's session cookie
  with every request to the site's origin, so each bucket location blanks `Cookie` and `Authorization` and sends the
  bucket's own `Host` (`$proxy_host`) instead of the site's. The path comes from the map alone; the client's query
  string never reaches the bucket. `proxy_ssl_server_name on` names the bucket in the TLS handshake, which providers
  that share an address between buckets need, and `proxy_ssl_verify on` checks its certificate against the CA bundle
  of the machine (the path differs between systems). `proxy_hide_header Strict-Transport-Security` keeps a provider's
  own header from doubling the one nginx adds. `limit_except GET HEAD` lets nothing but reads reach the bucket: any other
  method gets the 404 page, and on `/_nuxt/` it goes to the process like a missing file does, which
  answers it itself.
- **`resolver`.** `proxy_pass` with variables resolves the bucket's name when a request arrives; a literal name
  resolves once at start and keeps an address the provider may since have moved. Name the DNS server of your host or
  platform (the `nameserver` line of `/etc/resolv.conf`); `valid=30s` bounds how long an answer is kept.
- **Cache headers.** Pages and index files get `Cache-Control: no-cache` from `expires -1`, `/_nuxt/` a year, and
  `$kestrel_media_cache` gives an original a year and a variant `no-cache`, as in the previous example. The objects
  carry no cache header of their own. `add_header Cache-Control` has no `always`, so a 5xx of the bucket is never
  marked immutable. With `media.replaceOriginals`, replace the map by `add_header Cache-Control "no-cache";` in the
  `/media/` location: an original then revalidates like a variant, as in the previous example, and the map is no
  longer needed.
- **`.meta.json` and `.kestrel-tmp`.** An S3 blobstore writes neither suffix. The location keeps a bucket that was
  filled from a filesystem blobstore from serving them, and answers 404 as the previous example does.

With `media.replaceOriginals`, the `/media/` location of this server stands as follows, and the
`$kestrel_media_cache` map is dropped. An original then revalidates against the bucket's own `ETag`, which the
bucket changes with the bytes, so a replaced file shows at once once the entry is revalidated:

```nginx
  location /media/ {
    limit_except GET HEAD { deny all; }
    if ($kestrel_object = "") { return 404; }
    proxy_pass $kestrel_bucket$kestrel_object;
    proxy_set_header Host $proxy_host;
    proxy_set_header Cookie "";
    proxy_set_header Authorization "";
    proxy_intercept_errors on;
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Content-Security-Policy "default-src 'none'; sandbox" always;
    add_header Cache-Control "no-cache";
  }
```

Do this before the option is turned on: a browser or CDN that loaded an original as `immutable` keeps that copy for
up to a year.

Check the setup with `nginx -t`, then `curl -skI https://example.com/` and a page of the site (`text/html; charset=utf-8`,
`no-cache`), an original under `/media/` (`immutable`, or `no-cache` with `media.replaceOriginals`), a variant (`no-cache`), a `.meta.json` next to an original
(404), a `/_nuxt/` file the admin page names that the bucket does not hold (200, from the process) and an unknown path
(404). Where the bucket is private, pages and `/media/` files answer 404, and the process serves every `/_nuxt/` request.

### Cache the rendered site

Where an export does not fit, for example because a feature of your own renders pages from live data,
`proxy_cache` in front of the process serves the same page to every visitor for a few seconds, so a page
opened as a document reaches the process about once per interval, whatever the traffic. Following a link
inside the site is not covered (see below). The pieces go in the `http` context (a
file in `/etc/nginx/conf.d/` is included there):

```nginx
proxy_cache_path /var/cache/nginx/mysite levels=1:2 keys_zone=mysite:10m max_size=200m inactive=10m use_temp_path=off;

map $uri $kestrel_origin_path {
  default 0;
  ~^/(api|admin|media|_preview)(/|$) 1;
}

map $http_cookie $kestrel_session_cookie {
  default 0;
  ~__Host-kestrel_token= 1;
}

map "$kestrel_origin_path:$kestrel_session_cookie:$http_authorization" $kestrel_skip_cache {
  default 1;
  "0:0:" 0;
}
```

and the `server` block of §7 gains one `add_header` line and the cache directives in `location /`, which the
nested locations inherit:

```nginx
  add_header X-Cache-Status $upstream_cache_status always;

  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 300s;

    proxy_hide_header X-Content-Type-Options;
    proxy_hide_header Referrer-Policy;
    proxy_hide_header Permissions-Policy;
    proxy_hide_header Strict-Transport-Security;

    gzip on;
    gzip_vary on;
    gzip_types text/css text/javascript application/javascript image/svg+xml text/plain text/xml application/xml application/json;

    proxy_cache mysite;
    proxy_cache_key $host$uri;
    proxy_cache_valid 200 301 302 10s;
    proxy_cache_bypass $kestrel_skip_cache;
    proxy_no_cache $kestrel_skip_cache $upstream_http_x_kestrel_render_problems;
    proxy_cache_lock on;
    proxy_cache_use_stale error timeout updating http_502 http_503 http_504;

    location ^~ /api/ {
      gzip off;
      limit_req zone=api burst=40 nodelay;
      limit_req_status 429;
      proxy_pass http://127.0.0.1:8080;
    }

    location ~ ^/(admin|_preview)(/|$) {
      gzip off;
      proxy_pass http://127.0.0.1:8080;
    }
  }
```

A request is cached only when its path is outside `/api`, `/admin`, `/media` and `/_preview`, it carries no
session cookie and it has no `Authorization` header; every other request goes to the process and is not
stored. `X-Cache-Status` shows what happened: `curl -skI https://example.com/` twice answers `MISS` and then
`HIT`, `/api/ready` and `/admin` answer `BYPASS`, and so does a page requested with
`-H 'Cookie: __Host-kestrel_token=x'`.

What to know before relying on it:

- **A change shows late.** A visitor sees a saved or published change up to `proxy_cache_valid` seconds
  after it, and 10 s is the value to start from. A page that was unpublished or deleted answers 404 to the
  first request after that time has passed; a request that arrives while that one is still being answered
  receives the old copy. A signed-in editor bypasses the cache and sees it at once.
- **An incomplete page is not stored.** A page whose render left out a block or data answers `200` with the header
  `x-kestrel-render-problems`, and `proxy_no_cache` names that header, so such an answer never takes the place of a
  complete copy.
- **Only pages that look the same to everyone belong in it.** The pages of this layer do not depend on the
  session: a request with a valid session cookie or bearer token gets byte for byte the HTML an anonymous one
  gets, a draft is a 404 for both, and the layer sets no cookie on a page. The bypass for the session
  cookie therefore serves freshness, not protection. A page of your own that renders per visitor needs a
  bypass of its own, or must stay out of the location.
- **The key ignores the query string**, so `?x=1`, `?x=2` and so on cannot each reach the process and defeat
  the cache. Put `$is_args$args` back after `$uri` if a page of yours renders differently per query.
- **Only 200, 301 and 302 are stored.** The process answers a 404 with `Cache-Control: no-cache`, which
  nginx never stores, and the cache follows that header over `proxy_cache_valid`, so an unknown path, a draft
  and an unpublished page always reach the process, and so does a 5xx. Do not add
  `proxy_cache_background_update on`: it answers the expired request with the old copy and refreshes in the
  background, and because the 404 that the refresh receives is never stored, an unpublished page would keep
  being served for as long as visitors keep asking. The key holds the path, so a scan of unknown paths still
  costs a render each.
- **The redirect of a moved page is not stored.** The process sends it with `Cache-Control: private, max-age=3600`: the
  visitor's browser keeps it for an hour, nginx not at all. It would follow a `max-age` without `private` over
  `proxy_cache_valid`, and a page moved back to its old address would stay unreachable there for an hour, for every
  visitor. The redirect of a rule has no such header and is stored like a page.
- **Following a link inside the site is not cached.** The cache holds pages opened as documents: a first
  visit, a reload, a crawler. A visitor who clicks on to the next page loads that page's data from
  `/api/site/…` in the browser, and `/api` stays outside the cache, so every click reaches the process. The
  cache takes the load of arrivals, not of browsing; the static export above is what takes the browsing off,
  because its pages read the next page from the exported files.
- **A deploy leaves old HTML behind.** Pages cached before a new build point at the previous build's
  `/_nuxt/` files. Empty the cache directory in the deploy step (`find /var/cache/nginx/mysite -type f
  -delete`).
- **Stale answers during an outage.** `proxy_cache_use_stale` serves the last good copy while the process
  restarts or is down, so a release no longer shows visitors a 502 for a cached page. It also keeps an
  unpublished page visible while the process is down, for up to `inactive`. Remove `error timeout http_502
  http_503 http_504` to see errors instead.
- **The site allowlist does not apply to a hit**, and neither do the process's per-address limits: nginx
  answers from its cache without asking.
- **`/_nuxt/` answers are stored as sent.** They carry `cache-control: public, max-age=31536000, immutable`,
  which `proxy_cache` follows over `proxy_cache_valid`.
- **Size.** `keys_zone=mysite:10m` holds about 80,000 keys, one per page and language; `max_size` bounds the
  files on disk.

## 7.6 Hardening

The settings in this section are optional. They limit what an attacker can do from inside the server process, on the
network between the proxy and the server, or with the app's key for the bucket. They were tried on Debian 13 with systemd 257,
Node 22 and nginx 1.26, and with MinIO as the S3-compatible store. On another distribution or with another provider, try
them on a test system first.

### Limit the service

First choose the value of `UMask=`. It depends on how nginx reaches the server and its files:

| Setup | `UMask=` |
|---|---|
| nginx reads no files of the data directory and reaches Node over a port | `0077` |
| nginx reads the index files (§7) or the whole export (§7.5) from `<dataDir>/blobs/site` and reaches Node over a port | `0027`, with nginx's user in the group of the service |
| nginx reaches Node over a Unix socket (§5) | `0007`, with nginx's user in the group of the service |

A mask that is too strict takes the site down. With `0077` in the second setup, nginx answers 404 for a page and 403 for
`/robots.txt` and `/sitemap.xml`. With `0077` or `0027` in the third, it cannot open the socket and answers 502. Its
error log says `Permission denied` in both cases.

Then put these lines into `/etc/systemd/system/mysite.service.d/hardening.conf`, next to the unit of §5, with your value in
the last one. It replaces the `UMask=` of the unit:

```ini
[Service]
NoNewPrivileges=yes
CapabilityBoundingSet=
AmbientCapabilities=
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
PrivateUsers=yes
ProtectProc=invisible
ProcSubset=pid
ProtectHostname=yes
ProtectClock=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
RemoveIPC=yes
SystemCallArchitectures=native
SystemCallFilter=@system-service
SystemCallErrorNumber=EPERM
UMask=0077
```

Run `systemctl daemon-reload` and `systemctl restart mysite`. `systemd-analyze security mysite` rates the unit of
§5 at 9.2 (`UNSAFE`), and at 1.3 (`OK`) with these lines. Signing in, uploading, rendering, publishing, the replica and a
restart work as before, also when images render in a process of their own (§5).

- **Directories.** The service can write only to the directories in `ReadWritePaths=` and `StateDirectory=`, and to a
  `/tmp` of its own. Name the data directory in `ReadWritePaths=`, and what lies elsewhere: the export directory (§3), the
  directory in `KESTREL_BLOBS_DIR` and the one that holds the file in `KESTREL_DATABASE_FILE`.
- **`/home`.** It is empty for the service, so an app installed there does not start (`status=200/CHDIR`). Move the app,
  for example to `/srv`, or leave out `ProtectHome=yes`.
- **`MemoryDenyWriteExecute=yes`** is not in the list because Node aborts at the start with it: it compiles JavaScript
  to machine code while it runs.
- **Modules of your own.** Kestrel needs nothing that these lines take away, but a package you add may. With
  `ProcSubset=pid`, `os.cpus()` returns an empty list. Without `AF_NETLINK` in `RestrictAddressFamilies=`,
  `os.networkInterfaces()` throws.

For `0027` and `0007`, set up the data directories as "Who can read the files" (§3) describes, and restart nginx after
adding its user to the group. The group can then read everything in `blobs/` except the private prefixes, and that
includes the originals in `media/`, also of files that were never published. nginx needs only `site/`, so close the
other two as root, with the prefixes of your configuration:

```sh
install -d -o mysite -g mysite -m 700 <dataDir>/blobs/media <dataDir>/blobs/media-variants
```

Kestrel keeps the two directories and their permissions, also when the last file in them is deleted. That holds for the
directories directly below `blobs/`: with a prefix of several parts, such as `private/media/`, close the first one.

The mask counts for new files and directories only. When you change it from `0077` later, open the existing files
once with `chmod -R g+rX <dataDir>/blobs/site`. Publishing the pages again is not enough, because their directories stay
closed.

### TLS between the proxy and the server

A proxy on the same machine talks to the server over loopback or a Unix socket and needs no TLS. When the two run on
different machines, passwords and session tokens cross the network between them, so encrypt that connection. There are
two ways. In both, the server presents a certificate for the name the proxy connects to. The examples use the name
`app.internal`, a certificate from a CA of your own, `10.0.0.10` for the machine of the app and `10.0.0.5` for the proxy.

**A second nginx on the machine of the app.** The unit of §5 stays as it is, with Node on `127.0.0.1:8080`, and nginx on
the same machine takes the TLS connection:

```nginx
server {
  listen 10.0.0.10:8443 ssl;
  server_name app.internal;
  ssl_certificate /etc/mysite/tls/app.crt;
  ssl_certificate_key /etc/mysite/tls/app.key;

  allow 10.0.0.5;
  deny all;

  client_max_body_size 6m;

  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $http_x_real_ip;
    proxy_set_header X-Forwarded-For $http_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $http_x_forwarded_proto;
    proxy_read_timeout 300s;
  }
}
```

It passes on the client address that the proxy sends. That is safe only with the `allow` and `deny` lines, which keep
everyone else out. When you raise `media.maxBytes`, raise `client_max_body_size` here as well as on the proxy (§7). A
renewed certificate takes effect with `systemctl reload nginx`, and the app keeps running.

**TLS in Node.** The server speaks TLS itself when `NITRO_SSL_CERT` and `NITRO_SSL_KEY` are set. Both hold the text of
the PEM file, not its path: with a path, the start fails with `PEM routines::no start line`. This drop-in lets systemd
read the files, so the key can belong to root with mode `0600`:

```ini
# /etc/systemd/system/mysite.service.d/tls.conf
[Service]
Environment=HOST=10.0.0.10
Environment=PORT=8443
Environment=NUXT_KESTREL_ACCESS_TRUSTED_PROXIES=10.0.0.5
LoadCredential=tls.crt:/etc/mysite/tls/app.crt
LoadCredential=tls.key:/etc/mysite/tls/app.key
ExecStart=
ExecStart=/bin/sh -c 'export NITRO_SSL_CERT NITRO_SSL_KEY; NITRO_SSL_CERT="$$(cat "$$CREDENTIALS_DIRECTORY/tls.crt")" && NITRO_SSL_KEY="$$(cat "$$CREDENTIALS_DIRECTORY/tls.key")" && exec /usr/bin/node --disable-warning=ExperimentalWarning /srv/mysite/output/server/index.mjs'
```

- **Renewal.** The server reads the certificate only at the start. It keeps the old one until `systemctl restart mysite`,
  and a restart is a short outage (§10).
- **Both variables or none.** When one of them is missing or empty, the server speaks plain HTTP on the same port and
  logs no warning. With this drop-in, a missing file stops the start instead (`status=243/CREDENTIALS`).
- **Trusted proxy.** The server ignores the client address the proxy sends until the proxy is in
  `NUXT_KESTREL_ACCESS_TRUSTED_PROXIES` ("Client address" in §7).
- **Health timer.** The `curl` call of §5 has to ask `https://app.internal:8443/api/health` with `--cacert` and the
  certificate of your CA, and the machine has to resolve that name. It then comes from `10.0.0.10`, so with
  `NUXT_KESTREL_ACCESS_SITE` set, that address has to be in the list instead of `127.0.0.1`.

**On the proxy**, the change is the same for both ways. Point every `proxy_pass` of §7 at the new address and add three
lines to the `server` block. Leave out the `location` blocks that read files of the data directory, since the files are
on the other machine; Node serves them too.

```nginx
  proxy_ssl_verify on;
  proxy_ssl_trusted_certificate /etc/nginx/tls/internal-ca.crt;
  proxy_ssl_server_name on;

  location / {
    proxy_pass https://app.internal:8443;
    # … the other lines of §7
  }
```

Without `proxy_ssl_verify on`, nginx accepts any certificate. With it, a certificate for another name or from another CA
ends in a 502, and nginx logs `upstream SSL certificate does not match "app.internal"` or `upstream SSL certificate
verify error`.

When your CA signs through intermediate CAs, `app.crt` holds the certificate of the server and after it the intermediate
ones, and `internal-ca.crt` holds the root. One intermediate CA needs nothing else. For two, add
`proxy_ssl_verify_depth 2;`, since the default of 1 ends in the same `verify error`.

TLS does not stop other machines from connecting. Let only the proxy reach the port, for example with nftables on the
machine of the app:

```
table inet mysite {
  chain input {
    type filter hook input priority filter; policy accept;
    iifname "lo" accept
    tcp dport 8443 ip saddr != 10.0.0.5 drop
    tcp dport 8443 meta nfproto ipv6 drop
  }
}
```

The `lo` line lets the machine reach its own port. Without it the health timer gets no answer and never restarts anything.

Client certificates, with which the server would check the proxy in turn (mutual TLS), are not covered here.

### The app's key for the bucket

With `KESTREL_BLOBSTORE=s3`, give the key in `KESTREL_S3_ACCESS_KEY_ID` rights on the prefixes the app uses and on
nothing else. With the default prefixes, this policy is enough:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::example-bucket" },
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": [
        "arn:aws:s3:::example-bucket/media/*",
        "arn:aws:s3:::example-bucket/media-variants/*",
        "arn:aws:s3:::example-bucket/site/*",
        "arn:aws:s3:::example-bucket/replica/*",
        "arn:aws:s3:::example-bucket/transfer/*"
      ]
    }
  ]
}
```

`replica/` belongs to the `replication` feature and `transfer/` to the `transfer` feature. When a right is missing, these
functions fail, and the log names the call and the object:

| Prefix | Without `s3:PutObject` | Without `s3:GetObject` | Without `s3:DeleteObject` |
|---|---|---|---|
| `media/` | uploading, replacing and importing files | downloading an original, rendering its sizes, `/media/…` on the Node server, replacing a file, restoring it from the trash, exporting it | deleting a file for good |
| `media-variants/` | rendering sizes | image sizes on the Node server, rendering a size again, restoring a file from the trash | deleting a file for good, removing a size or changing its format |
| `site/` | publishing, redirects, uploading, rendering sizes, restoring a file from the trash | writing the index files, and reading them on the Node server (`/robots.txt`); replacing a file; the regular check of the redirects | taking a page offline (it stays public), moving a file to the trash or deleting it for good |
| `replica/` | the first start, the replica, manual snapshots, preparing a restore | every start, preparing a restore | removing old generations |
| `transfer/` | exports and imports | downloading an export, exports with media, imports | imports, removing expired exports |

Without `s3:ListBucket`, these fail: the replica, the first start and one on an empty disk, exports and imports, the data
files of collections, moving a file to the trash or deleting it for good, and the checks under **System → Images**. Grant
it for the whole bucket, without a condition on the prefix: when a key may not list the bucket, Amazon S3 answers a read
of a missing object with 403 instead of 404, and Kestrel takes that for a refused access.

- **One key for the whole app.** All modules share one storage access, so media and the replica, for example, cannot have
  separate keys.
- **A key of its own for the `kestrel` command.** It needs other rights than the app, among them those on the backup
  location, where the app's key should have none (§9). "Permissions of the tool's credentials" in Kestrel's
  [operations guide](https://github.com/MichaelThielemann/kestrel/blob/main/docs/operations.md) lists them.
- **Not covered.** The policy was not tried on Amazon S3 itself. A `backup-blobstore` entry you add yourself needs rights
  on its `key` as well, which were not tried either. If your provider has no rights per prefix, give every environment a
  bucket and a key of its own.

### Connections the server opens

A firewall that filters outgoing connections has to let these through:

- DNS.
- The S3 endpoint, with `KESTREL_BLOBSTORE=s3`.
- With the `links` feature, any public web server: the `checkLinks` job requests the external links in the content. It
  refuses private addresses by itself. Leave the feature out when the server must not reach the web.
- Whatever your own modules, pipelines and server routes call.

Kestrel has no setting for a list of allowed hosts and none for an outgoing proxy. Set such a limit in the firewall or in
a transparent proxy.

## 8. Health, readiness and restarts

| endpoint | meaning | 200 | not 200 |
|---|---|---|---|
| `GET /api/health` | liveness: the process can keep serving, or needs to be restarted | `{ ok: true, uptimeSeconds }` | `503 { ok: false, error, uptimeSeconds }` |
| `GET /api/ready` | readiness: route traffic here, or don't | `{ ready: true, uptimeSeconds }` | `503 { ready: false, state, error? }` |

`uptimeSeconds` is the same on both: whole seconds since the server process started.

`error` names the module and its reason, which can hold a file path, such as the lock file of `persistence-sqlite`.
By default (`NUXT_KESTREL_ACCESS_PROBE_DETAILS=admin`) that is kept from callers who are not operators: `error`, `state`
and `uptimeSeconds` reach only a caller from inside the `admin` list (every caller while that list is empty) whose
request carries the session of a user with `system.manage`. The layer checks that with the preset pipeline
`probeDetails` (`authn.requireUser`, `authz.requireRole`, `authz.require:system.manage`), which no route exposes; a
project changes who passes through the preset as for any other pipeline. Every other caller gets `{ ok }` or
`{ ready }`, a 503 of `/api/ready` with `code` (`booting`, `failed` or `degraded`), under the same status codes; a
monitor that reads only the status code or `ok` and `ready` sees no difference. The 503 that every other route
answers after a failed boot carries `{ state }` alone then. Under `nuxt dev` both stay
complete, as the access lists are not enforced there. `NUXT_KESTREL_ACCESS_PROBE_DETAILS=all` answers every caller in
full, for a monitor that reads `error`, `state` or `uptimeSeconds` without signing in.

Point whatever restarts the process at `/api/health` (a liveness probe, or the timer of §5) and traffic routing at `/api/ready` — they now answer two
different questions and can disagree. A restart policy watching `/api/ready` instead would restart the
process for a condition a restart cannot fix (a misconfigured collection, a missing permission), and a
load balancer watching `/api/health` instead would keep sending traffic to an instance that has already
taken itself out of rotation.

Both read the booted `Kestrel` instance's `health()` — a synchronous aggregate of every module's own
`health(instance)` hook, with no I/O and no dependency on an in-flight call, so neither probe can flap
under write contention the way probing a call's outcome would. A module reports `{ ok: false, reason,
restartRequired }`; `persistence-sqlite` is the shipped example, reporting the store unusable (and
`restartRequired: true`) once an atomic scope's rollback itself failed — never ordinary lock contention.

- **`/api/ready`** answers `503 { ready: false, state: "degraded", error: "<module>: <reason>", code:
  "degraded" }` whenever `health().ok` is false, whatever `restartRequired` says: a store that reports
  itself unhealthy should not receive new writes even if the process could in principle keep running.
  It also answers 503 while the backend is still booting or failed to boot (`state: "booting" |
  "failed"`); outside `nuxt dev` a boot failure additionally ends the process with exit code 1, so this
  path is normally short-lived.
- **`/api/health`** stays `200` through booting and through a recoverable boot failure — a bad config
  does not become a restart loop — and only answers `503 { ok: false, error: "<module>: <reason>" }`
  once `health().restartRequired` is true: the process cannot recover on its own and needs to be
  replaced, which is exactly what a restart policy should act on.

A rebuild of the reference index, as the first start after some updates runs one, does not hold the start back for more
than a second: both probes answer 200 while it runs and carry `progress`, a list of `{ what, percent, failed? }`, also for
callers who see nothing else. Deletes, usage lists and the report of missing targets answer 503 with
`details.reason: "reference-index-building"` until it is done; a monitor that has to wait for them waits until `progress`
is gone.

The instance lock of `persistence-sqlite` (§10) reports through the same hook: a check every 5 seconds finds a lock file
that was deleted or replaced, and a holder record that is missing or names another process, and then the module reports
`restartRequired: true` and `/api/health` answers 503. A check that cannot be made (a read-only mount, an unreadable
data directory) changes nothing visible: both probes, `/api/health` and `/api/ready`, stay at 200, carry no hint,
and nothing is logged. With the `replication` feature, the hint of the lock reaches the dashboard and System →
Replication (see below). Monitor the free space and the write access of the data directory yourself; a lock file
that is deleted by a cleanup job or a copy lets a second process take the lock. The 503 is a signal for
whatever polls it: the process itself keeps serving and writing beside the new holder until something replaces
it. `Restart=on-failure` in the unit of §5 reacts only to the process exiting and does not see the 503, which is
why that section adds a timer that restarts the unit on it. An orchestrator's liveness probe or a platform
health check on `/api/health` does the same.

A full disk, an I/O error, a corrupt database file and a read-only database are not part of this either: the
save that hits one fails with a 500, and both probes stay at 200. With kestrel 6.1 or later,
`persistence-sqlite` can report them: set `reportStorageFaults: true` on its entry
(`overrides["@michaelthielemann/kestrel-persistence-sqlite"]`, §3 of the consuming guide). `presetModuleConfig()`
leaves it unset, so nothing changes until you do. With it, the first such fault makes `/api/ready` answer
`503 { ready: false, state: "degraded", error: "<module>: persistence/sqlite: storage fault FULL: …", code: "degraded" }` (the class is `FULL`,
`IOERR`, `CORRUPT`, `NOTADB` or `READONLY`), while `/api/health` stays at 200, because a restart does not cure
a full disk. The report holds until the process restarts: after you have fixed the cause, restart the instance by
hand. While it holds, the whole traffic of that instance leaves the rotation, not only the saves. Keep a restart
policy on `/api/health` and route traffic by `/api/ready`, as above; a restart policy on `/api/ready` would restart
the instance over and over for a cause the restart does not remove. Without the option, monitor the free space of
the data directory yourself.

`replication-sqlite` reports three conditions the same way, as a hint with health staying `ok`: no sync has succeeded
for several sync intervals, another process writes to the same replica, and a restore is prepared. The probes carry
none of them, because a platform that restarts an instance on a failing probe would throw away what the replica
does not hold yet. With kestrel 6.1 or later, the dashboard shows a warning that links to System → Replication
whenever the hint is set, and that tab shows its text; both are visible to users who may manage the system. The
server also logs one warning when the syncs fall behind and one line when a sync succeeds again; alert on the
warning `replication/sqlite: no sync has succeeded for several sync intervals`. With an older kestrel the status
carries no hint and nothing shows.

A write that touches an atomic group (creating, updating or deleting a page, deleting a user) holds
SQLite's single connection for the group's duration; a second such request arriving while it is open
waits, up to `persistence-sqlite`'s `acquireTimeoutMs` (left unset by `presetModuleConfig()`, so the
module derives it as `busyTimeoutMs` plus a 10 second margin — `15000` with every default in place),
before it is answered `503 { retryable: true }` with a `Retry-After` header on the request itself — the
same shape as any other transient failure. Neither probe reflects this: it is ordinary contention, not a
health condition, and both `/api/health` and `/api/ready` keep answering normally while it happens.

## 9. Backups

- **Replication.** The `replication` feature adds `@michaelthielemann/kestrel-replication-sqlite`, a
  `replicate` pipeline on a one-minute cron that streams the database into the blobstore, and
  **System → Replication** with the restore points, a manual snapshot and a restore, either to the time of a
  listed point or to a time you enter, each after a confirmation; the restored database takes effect on the next
  start of the same disk. On an ephemeral disk, where a new instance never sees the staged file, restore with
  `kestrel restore --at <time>` instead (below). A sync that keeps failing, a second writer on the replica or a prepared restore appears as a warning on the dashboard and on that
  tab (§8), and as a log line for the failing sync, so a replica that has stopped following is noticed before an
  unplanned restart on a fresh disk restores it. Its prefix,
  `restoreOnStart` and `retentionSeconds` are set through
  `overrides["@michaelthielemann/kestrel-replication-sqlite"]` (§3 of the consuming guide); the prefix
  defaults to `replica/` and must stay outside `site/` (§3). With an S3 blobstore this puts database and
  blobs in the same off-host place, which is why that bucket must never be readable beyond `site/*`.
  A manual snapshot becomes the newest generation, the one a start on an empty disk restores. When the replica holds a
  newer one than this server's, from another server or from a restore that waits, "Snapshot now" asks first, and the
  server refuses the snapshot and the page asks again when a newer one came in the meantime. Until this process has
  written its first generation it does not ask, since its first sync takes that place anyway.
- **Replica site name.** Give every environment its own `replication.siteId` (`KESTREL_REPLICA_SITE_ID` with
  `envReplication()`, set by `create-kestrel`). The first start writes it into the replica as `replica.json`, next to
  `gen/`; a later start whose replica names another site stops at boot with an error that names the file and the
  expected value, instead of restoring or overwriting the other site's data. A replica without the file takes the name
  of the first process that starts on it, so set the value before an environment first runs; for a replica that
  already holds data, the environment that owns it must start first. The name is not derived from
  `NUXT_PUBLIC_SITE_URL`: a changed site address would otherwise stop every start. After a deliberate move to another
  name, replace `replica.json` with `{ "siteId": "<new name>" }`. The value is required with the `replication` feature:
  without a `siteId` the server does not start, and `definePreset()` reports `preset/replica-site-id-unset`. There is no
  default, so an environment wired to another one's storage credentials by mistake cannot take over its replica
  without a message. `kestrel backup create` (`@michaelthielemann/kestrel-ops` 7) records the `siteId` of the replica's
  `replica.json` in the backup, and `kestrel restore` and `kestrel update rollback` refuse, before they stop the app, to
  place a backup under a `replica.json` that names another site or holds no readable name; a replica without the file
  and a backup that records no site proceed with a line saying so. `kestrel-ops` never writes the file, and it cannot
  tell an environment that points at the wrong replica as a whole, since an update backs up and places the same replica.
- **Restore-on-start ordering.** `replication-sqlite` and `backup-blobstore` declare a `before` edge on
  `persistence@2`, so the backend sets either one up before `persistence-sqlite` opens the database file
  — regardless of the order modules are listed in. A custom blobstore module you write yourself must not
  `require` `persistence@2`: doing so creates a dependency cycle with the restore module's `before` edge
  and boot fails with a `KestrelBootError` naming the cycle, rather than silently starting with an empty
  database.
- **File-level.** Back up `<dataDir>` as a whole, with the process stopped, or through a tool that
  understands SQLite WAL. `kestrel.db` on its own, copied from a running server, is not restorable.
- **Blobs.** Filesystem blobs are an ordinary directory. With S3 blobs and the `replication` feature,
  `kestrel backup` (below) takes the originals together with the database; bucket versioning or replication of
  the bucket is an addition, not a replacement, since it knows nothing about which database state a blob
  belongs to.
- **What a copy contains.** A replica, a snapshot or a file-level backup holds the whole database:
  content, drafts, the audit log and every user's scrypt password hash. Sessions are stored only as a
  digest of their token, so a copy does not sign anyone in, but the password hashes can be attacked
  offline. Give the bucket or backup target the same access control as the server itself: a private
  bucket, credentials only the server and the operator hold, encryption at rest where the provider
  offers it.
- **Copying for an offline task.** To run a tool against a copy of the data directory of a stopped process,
  for example a conversion or a check of a new release against production data, copy `<dataDir>` without the
  `kestrel.db.instance*` files, or delete them from the copy. The copy takes a lock of its own and
  leaves the original untouched. Stop the production process first, then copy: a file-level copy of a running
  process is not a consistent backup (above).
- **`kestrel backup` and `kestrel restore`.** For an app that keeps its database in a `replication-sqlite`
  replica and its media in an S3-compatible bucket, with exactly one instance, `@michaelthielemann/kestrel-ops`
  writes verified backups of the database, every original the media rows reference, the public output and every other
  stored file into a backup location, and restores them (below).
- **Restoring** replaces the database file and the blobstore together. They reference each other:
  media rows point at blobs, and **System → Images**' reconcile reports the rows and blobs that no
  longer match after a partial restore (`blobsWithoutRow` / `rowsWithoutBlob`).

### Backups, restore and updates with `kestrel`

`@michaelthielemann/kestrel-cli`'s `kestrel` command works on the deployed environments that
`kestrel.environments.json` in the project root describes, through `@michaelthielemann/kestrel-ops` and, for
an app on a platform, a target package such as `@michaelthielemann/kestrel-target-cloudfoundry`:

```bash
pnpm add -D @michaelthielemann/kestrel-ops@7 @michaelthielemann/kestrel-target-cloudfoundry@7
kestrel status --env prod
kestrel backup create --env prod
kestrel backup list --env prod
kestrel restore --backup <id> --env prod
```

The file holds no secret values, only where they come from. Its `backups.prefix` is the backup location; it
must lie outside every prefix the app writes and outside anything served publicly, because a backup holds the
whole database, password hashes included, and the app's own credentials should be denied deletes there.
`kestrel status` reports whether they are when the environment names the app's credentials (`app.credentials`). Kestrel's
[operations guide](https://github.com/MichaelThielemann/kestrel/blob/main/docs/operations.md) and the
kestrel-ops README document the file, every option and the questions the commands ask.

An update moves an environment to a new release in three steps:

1. **From the project or in the deploy job**, `kestrel update prepare --env prod`, or from the bundle `node
   .kestrel-ops/run.mjs update prepare --env prod --answers deploy-answers.json`, checks the environment without
   changing it, plans the update on a copy of the newest replica generation, rehearses the migrations on that copy
   and writes a receipt into the backup location. A deploy needs it as soon as package versions change, so a pipeline
   runs it as a stage of its own before the deploy; for production, put a manual approval between the two stages:
   the approval lets someone read the plan and the rehearsal of the receipt before the deploy touches the app.
2. **In the deploy job**, `kestrel update bundle` in the build stage writes `.kestrel-ops/`, and the deploy
   stage runs `node .kestrel-ops/run.mjs deploy --env prod --answers deploy-answers.json` with nothing but Node
   and the platform's command-line client. The deploy stages the release while the app serves, stops the app,
   takes a verified cutover backup, migrates a copy of the database, promotes it, starts the new release and
   verifies it; after a hard failure after the stop it rolls back on its own when the new release saved no stored content, and otherwise holds the run. A deploy job has no terminal, so every
   question needs an answer in `--answers`; the first is `{ "update-stop": "accept" }`. The deploy from a release before 6 also needs `"unsealed-stop": "accept"`, since that release leaves no seal. Give that one deploy an answers file of its own with both answers, `{ "update-stop": "accept", "unsealed-stop": "accept" }`, and remove it after the deploy: a standing answer would also accept a later stop of a 6.x release that went without its teardown. `--yes` answers `update-stop` but never `unsealed-stop`. Kestrel's operations guide describes both questions.
3. **On a workstation**, `kestrel update accept --env prod` closes the run, or the next deploy accepts it; `kestrel update rollback
   --env prod` brings back the cutover state instead.

The update is the deployment's stop, swap, start of §10 with a verified backup before it and a check after it,
so the app is down between its stop and its first ready answer.

`kestrel status`, `backup create`, `backup prune`, `restore` and `kestrel update bundle`, `prepare`, `deploy`, `verify`
and `resume` ask this layer's upgrade plugin for the facts of the project through kestrel's `ops` hook; the other
commands load no plugin. The hook answers:

- the environment of a local start of the release, with `NODE_ENV=production`, loopback as host, the
  filesystem blob store, `KESTREL_STORAGE_MIGRATIONS=check`, `KESTREL_MIGRATIONS=apply`, `KESTREL_ROBOTS_POLICY=disallow`
  and public development stand-ins for `KESTREL_ADMIN_PASSWORD_HASH` and `KESTREL_MFA_KEY`, so the start needs
  none of the deployment's secrets;
- the variables that hold secrets;
- `KESTREL_REPLICA_SITE_ID` as a variable the release does not start without, for a project that replicates and reads
  it through `envReplication()` (below);
- the ids of the files in `migrations/` (or the directory `kestrel.migrationsDir` names) as the release's content
  migrations when the `features` include `migrations` or cannot be read statically (a value that is no array literal,
  or an element that is neither a string literal nor a spread of an array declared in the same file; a spread of
  the `features` export of `shared/model` counts as read); the hook fails with the file's name for a migration
  without a literal `id` and for a `migrationsDir` that is no string literal;
- the ids of the content migrations the layer itself brings, such as `kestrel-web.block-time-of-day-pages`, whether or
  not the `features` include `migrations` (`docs/migrations.md`);
- `instanceStateTables`, the tables that hold only instance state: those of every module the layer ships and those
  the project names (`docs/consuming-kestrel-web.md`). The automatic rollback discards them without a question; it
  goes back only when the new release saved no stored content, and the first update to a release that adds and fills
  a table at its first start is held when its verification fails, also when the table is named;
- `blobAreas`, the parts of the blob store the project's modules write to, each with what its files are to a backup:
  the replica, the originals, the public site, files the app writes again such as image variants, and the files of
  running transfers, which a backup leaves out. The hook reads `kestrel.config.ts` on the machine that runs the command
  and asks every module it lists; the project adds the areas of its own modules (`docs/consuming-kestrel-web.md`). When
  the configuration does not load there, for example because it needs a variable only the server has, the hook answers
  the reason instead, and the prefixes of `kestrel.environments.json` apply. A listed module neither the project nor the
  layer finds a file for is named as a reason beside the areas of the others.

It also answers a readiness route, an export check and the migration switches, which `kestrel update` does not
read.

The bucket and the target come from `kestrel.environments.json`, not from the hook. A prefix there is only needed when
the hook cannot name it; one that contradicts the modules ends every command that writes with exit 2 and names the line
to remove. Files that neither names are backed up as well, and `kestrel status` lists them. When another application
writes into the same bucket, name its prefixes in `app.foreignPrefixes`, or its files end up in every backup.
`node .kestrel-ops/run.mjs deploy` and `node .kestrel-ops/run.mjs update prepare` load no plugin: they use the
facts that `bundle.json` stored when the bundle was written.

Two migration kinds run in an update, each on the copy of the database before it is promoted. The **storage
migrations** of the release's module packages, such as the media layout that 6.0 changes, run first, by the update itself
and whatever `KESTREL_STORAGE_MIGRATIONS` says; the switch only decides what a start does, and the local start sets it to
`check`, since they have run on the copy by then. The **content migrations** of
`migrations/` and of the layer run through a local start of the release on the copy, so the ledger of the promoted database
already holds them when the production start comes, also where `KESTREL_MIGRATIONS` is `check` in production
(`docs/migrations.md`). A production start that finds a layer migration pending on stored content refuses to run and names
the migration and both ways out: `kestrel update`, or one start with `KESTREL_MIGRATIONS=apply`. A database without
a document, as at the first start of a new project, starts.

`update prepare` and `update deploy` need the `update.localBoot` block of the environment, and refuse with exit 2
without it. It starts the `.output` server the way the build wrote it, on a copy of the database, to apply pending
content migrations and, on a throw-away copy, to check what is stored against what the release declares:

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

`{database}` is the copy, `{blobs}` an empty local directory that stands in for the blob store, `{port}` a free
port on 127.0.0.1 and `{build}` a build identity of the local start's own. `NUXT_APP_BUILD_ID` replaces the
build id the server compares at start-up. Without it the local start stores the release's own build id, and the
production start of the same release with the same site URL sees no new build and renders no page again, so the
public export keeps what the pages showed before the content migrations. The start gets no variable beyond the
hook's `localBootEnv` and these, and `KESTREL_BOOT_REPORT`, which `kestrel update` sets for the check of the stored data:
the server writes the warnings of its boot, and whether it was a local start, into the file that variable names before it
answers `/api/ready`, so the check needs no setting of its own. The update also sets `KESTREL_LOCAL_START=1` for every local start. The server reads
it and passes `localStart` to `boot()`: no scheduler and no event consumer start on the copy, so no queue worker drains
its queue and no cron or event-triggered pipeline runs, the database is neither restored from the replica nor replicated
into it, and no backup is read or written. The server logs a warning that says so. A local start that replicates or backs
up and finds no database file stops at boot (`local-start-without-database`). A production manifest that sets the
variable by mistake therefore does not start on an empty disk, and on a disk that holds the database it shows the
warning at every start and the replication page shows the note `local-start`.

In a local start with the `replication` feature and no `siteId`, `presetModuleConfig()` takes the stand-in
`local-start`, so `update prepare` needs no value and does not prove the one of the platform: set
`KESTREL_REPLICA_SITE_ID` there before the deploy. A `replication-sqlite` entry written by hand, without the preset,
takes no stand-in; give its value in `localBoot.env`.

When the project replicates and `kestrel.config.ts` calls `envReplication()`, set
`KESTREL_REPLICA_SITE_ID` before the deploy, on the app of each environment or in the configuration of the release.
When neither holds a value, `update prepare` warns, and `update deploy` asks `missing-env` before it stops the app;
`--yes` does not answer it. When the app gets the value another way, such as from a variable group of the platform or
a bound service, answer `"missing-env": "accept"` in the file for `--answers`. The answer names no variable, so in a
file that is kept it also accepts one that a later release starts to need: remove it after this update. Not checked is
a site name read in another way, such as `envReplication()` given a map of its own or a call in another file than
`kestrel.config.ts`. A `siteId` written directly at the spread `...envReplication()`, or after `envReplication().siteId ??`,
counts as a fallback; another fallback is not seen, and the update then asks although the app starts.

## 10. Zero downtime, and why there is none

One process owns the SQLite file, and the layer has no leader election. `persistence-sqlite`,
`replication-sqlite` and `backup-blobstore` enforce it: each takes an instance lock on the database file as the
first thing its setup does, before it opens the file or applies a restore. A second process on the same file
fails to boot with `instance-locked`, naming the host, PID and start time of the process that holds it, and
leaves the database, its `-wal` and `-shm` as they were. The lock is an exclusive SQLite transaction on the sidecar
`kestrel.db.instance-lock`, with the holder's host, PID and start time in `kestrel.db.instance-lock.info` (§3). A
second `node .output/server/index.mjs` beside the service, an overlapping deploy, a second unit and a
`nuxt preview` on the same `<dataDir>` are refused this way.

The operating system holds the lock, so it ends with the process, however the process ends:

- a clean stop releases the lock at once, and the next start takes it without waiting;
- after a crash, `kill -9`, an out-of-memory kill, a power loss or a hard reset, nothing holds the lock any more and the
  next start takes it at once, also in a new container on a persistent volume;
- a start that finds a lock still held by a running process is refused with `instance-locked`, however long that
  process has run.

The lock needs a local disk: on a network file system the exclusive transaction is not reliable. A check every 5
seconds finds a lock file that was deleted or replaced, and a holder record that is missing or names another process;
the process then reports itself as needing a restart (§8). A `kestrel.db.instance` file of Kestrel 6 with a heartbeat
that is still running refuses the start as well, because a 6.x process does not see this lock: stop it first.

To run several processes on one file on purpose, set `allowConcurrentProcesses: true` on every module that
names the file (§3 of the consuming guide). The setting has to match: one module with it and another
without fails the boot with `invalid-module-config`. The opt-out removes only the refusal. Everything below
still applies, and the only configuration in which a second process makes sense is the one with `eventsQueue`.

Two processes against the same `<dataDir>`, with the opt-out:

- both run the whole cron set (`replicate` every minute, `checkLinks`, `scanReferences`,
  `reconcileMedia`, `resumeImages`, `pruneRevisions`, `purgeEvents`, `sweepRateLimits`,
  `cleanupSessions`, `refreshRedirects`, with `bulk` `advanceBulkJobs` every minute), so scheduled work runs twice;
- with `events-direct` (the default delivery module) each process delivers inline, so a publish in one
  is invisible to the other's listeners. The `eventsQueue` feature swaps it for `events-queue`, which
  moves delivery into the database and is the only configuration where a second consumer is meaningful;
  only the consumer pipelines named in `relayPipelines` (derived by the preset, not every event-triggered
  pipeline) have the request's own process attempt to deliver their rows itself, within `relayMs` (default
  5000), before answering — a pipeline left out of `relayPipelines` is queued straight for the worker with
  no inline attempt; the worker picks up whatever is left `pending`, either way, from either process;
- both write the same database file.

So the deployment model is stop, swap, start — a short outage on every release, and a second process is no
way to get more capacity either (§7.5). What removes the outage is
static delivery (§8 of the consuming guide): with `delivery`/`renderer-nuxt` on, published pages are
rendered to the blobstore and a plain static server delivers the public site, which then stays up
across the admin process's restart. Editing is unavailable while the process is down either way.

With `eventsQueue`, a stop starts no new job once kestrel's `stop()` begins: from that moment the queue's main
loop, its lanes and the relay claim no further row. On `SIGTERM` the server first stops accepting connections and
waits for its open requests, up to `NITRO_SHUTDOWN_TIMEOUT` (milliseconds, 30000 by default); only then does the layer call
`stop()`. A publish that is still running when the signal arrives therefore completes and its listener pipelines
start as usual, and `stop()` waits for the jobs that run. A job that already runs finishes; every row left
pending is delivered after the next start, or by another process on the same store.

`stop()` has up to `shutdownTimeoutMs` (milliseconds, 30000 by default) for those jobs, and the server cuts the close
hook off after its own `NITRO_SHUTDOWN_TIMEOUT`, together with kestrel's teardown. Unless `kestrel.config.ts` sets
`shutdownTimeoutMs`, the layer derives the deadline from the server's window and calls `stop()` with half of it,
rounded down, so the teardown runs inside that window: half of `NITRO_SHUTDOWN_TIMEOUT` when the variable is a number
above 0, otherwise half of the server's 30000 ms default, 15000 ms. An empty variable, `0`, a negative value and a
value that is not a number count as not set for this derivation. Nitro still uses a negative value, so its timer
fires at once. A `shutdownTimeoutMs` in the config takes precedence over both; keep it well below the server's window,
or a drain that uses all of it leaves the teardown no time.

`stop()` does not abort a run that is still working when its deadline passes. The server drains its connections
first, for up to its whole window, and only then calls the close hook, so by the time `stop()` starts every request
has been answered or has lost its connection. The runs that can still be active are cron, event (queue) and
background runs, or a run whose client already saw a failure. After the deadline `stop()` tears down with those runs
still active: what they write after the replication seal is not in the replica, so it is lost on an ephemeral disk,
and their next write fails on the closed database. Cron and the queue repeat that work after the next start. Raise
`NITRO_SHUTDOWN_TIMEOUT` (and with it the derived deadline) when such runs need more than 15 s to finish.

A deadline equal to the whole window, which 3.x used without the variable, skips the teardown whenever the drain
uses the window: the last replica frames are not shipped, the generation is not sealed and the instance lock is not
released. On an ephemeral disk that loses saves an editor already saw confirmed, which is why the layer halves the
window and a `shutdownTimeoutMs` of your own has to stay well below it.

Call the server's window W: `NITRO_SHUTDOWN_TIMEOUT` when it is a number above 0, otherwise 30000 ms. A stop takes
up to W for the open requests and then up to W for the close hook, which the server cuts off after its own window:
at most 2 × W, 60 s without the variable. With the derived deadline, `stop()` ends after W / 2, so a stop usually
takes about 1.5 × W, 45 s without the variable. The unit's `TimeoutStopSec` and the platform's stop timeout have to exceed that (systemd's default is 90 s on
some distributions and 45 s on others, so the unit of §5 sets it). A process that is killed before its teardown loses
the replica frames written since the last `replication.sync`, which the next start does not get back.

After a new build, the first start re-renders every page in the background, so the exported pages
reference the new asset hashes; a page of the old build is loaded as a document instead of by client
navigation until its turn comes.

### Cloud Foundry

Run exactly one instance (`cf scale <app> -i 1`). The disk of an instance is ephemeral, so with the
`replication` feature and its `restoreOnStart` (the default) every start rebuilds `kestrel.db` from the replica
in the blobstore, and a start after a crash begins on a fresh disk with no lock file. The lock never enters the
replica, so a new container does not inherit the old one's.

For the same reason the lock cannot see a second instance: each container has a disk of its own, and both would
write into the same replica prefix. A second instance, a deployment strategy that runs the old and the new
container side by side, and a local start with the production credentials are therefore not caught at boot. Scale
to one instance, use a push that stops the old container before the new one starts, and keep the production
credentials off other machines.

Platform maintenance overlaps two instances even with one instance configured. When a cell is evacuated, the
platform starts the replacement, waits until it is healthy and only then stops the old instance, so both run
side by side for about a minute. The new instance restores the newest replica generation, which the old one has
not sealed yet, and its first sync starts a snapshot that sorts after everything listed. What the old instance
ships and seals from then on lies in an older generation that no restore picks, so writes that editors saw
confirmed in that minute are missing after the next restore. The data is not corrupted.

Both instances log the warning `replication/sqlite: another process writes to this replica; only one process may
replicate a database to a prefix` once. Alert on that line in the log pipeline: it is the signal of an overlap. With
kestrel 6.1 or later the same condition also shows as the replication hint on the dashboard and under System →
Replication (§8); the probes carry nothing. The replica keeps the older generation for `retentionSeconds` (48 hours
by default), so the shipped data stays in the bucket. On a persistent disk, `replication.prepareRestore` with the
older `generation` stages a restore that the next start applies. The generation id is the `generation` field of the
warning above, or a restore point listed under System → Replication. That restore drops every write the new
instance made since the overlap. On an ephemeral disk that restore has no effect, since a new instance never sees
the staged file. There `kestrel restore --generation <name> --env <env>` rebuilds the app from that generation
and `kestrel restore --at <time> --env <env>` from the point the replica held at a time; `kestrel restore --backup <id>`
restores a backup (§9).

Point the platform's health check at `/api/health`, which restarts an instance that must be replaced and stays
`200` while it boots or is merely degraded (§8). Never at `/api/ready`: it answers 503 through the whole boot,
the restore from the replica included, and the platform restarts the instance before it is ready, again and
again. In the manifest:

```yaml
applications:
  - name: mysite
    instances: 1
    health-check-type: http
    health-check-http-endpoint: /api/health
    health-check-invocation-timeout: 10
```

Set `health-check-invocation-timeout` (seconds) explicitly, and try it under the load of a large publish before
relying on it: `node:sqlite` runs synchronously, so a long write holds every request, the check included, and a
check that runs out of time restarts the instance. Every restart rebuilds `kestrel.db` from the replica, and a
stop that runs into `SIGKILL` loses what the replica does not hold yet (below). The check comes without
`X-Forwarded-For`; with `NUXT_KESTREL_ACCESS_SITE` set, the address it connects from has to be in that list, or
set `NUXT_KESTREL_ACCESS_PROBES=minimal` (§7), or it gets 403 and the instance never counts as healthy. Without
the site list the check passes as it is. Keep the backup location of `kestrel.environments.json` in a
bucket or under a prefix that the app's own credentials cannot delete from, so that a compromised or faulty app
cannot delete or overwrite its backups.

Every request reaches the app through the platform's router, so until the client address is configured the
server sees the router's address on every request: the IP allowlists judge that address, and all users share one
`login` budget of 20 requests a minute (§7, "Client address"). While `NUXT_KESTREL_ACCESS_TRUST_PROXY` and
`NUXT_KESTREL_ACCESS_TRUSTED_HEADER` are unset, the server logs `forwarding header from <peer> ignored`, naming
both, once per peer and hour. The router adds the address it received the request
from to `X-Forwarded-For`. Set three variables:

- `NUXT_KESTREL_ACCESS_TRUST_PROXY=true`, so the address is taken from `X-Forwarded-For`.
- `NUXT_KESTREL_ACCESS_PROXY_HOPS`, the number of proxies that add an entry to that header: `1` when the
  browsers connect to the router directly, one more for each load balancer in front of it that adds one.
- `NUXT_KESTREL_ACCESS_TRUSTED_PROXIES`, the addresses or CIDR range the router connects to the app from. Your
  platform operator knows them; until they are listed, the server ignores the header and logs
  `forwarding header from <peer> ignored` once per peer and hour, naming the address it sees.

Then sign in once and find the `http` line of that request (§11) in `cf logs <app> --recent`. Its `ip` must be
the public address of your own connection. The router's address, a load balancer's or a private one means
`_PROXY_HOPS` or `_TRUSTED_PROXIES` does not match the platform.

Cloud Foundry sends `SIGKILL` 10 s after `SIGTERM` by default, which is shorter than the 60 s a stop can take (§10
above). A kill before the teardown loses the replica frames written since the last sync, up to a minute of edits and
of pending queue rows, and the next start rebuilds `kestrel.db` from the replica without them. Fit the windows into
the 10 s: set `NITRO_SHUTDOWN_TIMEOUT=4000` in the environment (milliseconds). The layer then gives `stop()` 2000 ms,
so a stop takes about 6 s, and at most twice the variable, 8 s. That `shutdownTimeoutMs` is derived; a `shutdownTimeoutMs` set in `kestrel.config.ts`
replaces it, and has to stay below the variable.

The files below are starting points. What a platform accepts is its operator's call, so try each of them in a
development space first.

One manifest holds the app and, when nginx stands in front of it (below), that app too. `kestrel.environments.json`
names the file in `target.manifest`; an update applies the entry of `target.app` while the app is stopped and leaves
the other entries alone.

```yaml
applications:
  - name: mysite
    path: .output
    instances: 1
    buildpacks:
      - nodejs_buildpack
    command: node server/index.mjs
    health-check-type: http
    health-check-http-endpoint: /api/health
    health-check-invocation-timeout: 10
    env:
      NODE_ENV: production
      MALLOC_MMAP_THRESHOLD_: "131072"
      NITRO_SHUTDOWN_TIMEOUT: 4000
      NUXT_PUBLIC_SITE_URL: https://example.com
      KESTREL_BLOBSTORE: s3
      KESTREL_S3_BUCKET: example-bucket
      KESTREL_S3_ENDPOINT: https://s3.example.net
      KESTREL_S3_REGION: eu-central-1
      KESTREL_S3_ACCESS_KEY_ID: ((s3_access_key_id))
      KESTREL_S3_SECRET_ACCESS_KEY: ((s3_secret_access_key))
      KESTREL_ADMIN_PASSWORD_HASH: ((admin_password_hash))
      NUXT_KESTREL_ACCESS_TRUST_PROXY: true
      NUXT_KESTREL_ACCESS_PROXY_HOPS: 1
      NUXT_KESTREL_ACCESS_TRUSTED_PROXIES: ((trusted_proxies))
```

- **Secrets stay out of the file.** A `((name))` placeholder is filled from `target.vars` of
  `kestrel.environments.json` when `kestrel update` applies the manifest; the first `cf push` takes the values from
  `--var` or `--vars-file`. `KESTREL_DEVICE_KEY` and `KESTREL_MFA_KEY` (§2) follow the same way when the features
  need them.
- **Pushed directory.** `.output` is what `nuxt build` writes (§1). The Node.js buildpack stages a directory with a
  `package.json`, so add a minimal one next to `server/` that sets `engines.node` to `>=22.18.0`.
- **No start script.** `command` starts Node itself, so `SIGTERM` reaches the process and the teardown of §10 runs.
  A wrapper script has to end in `exec node server/index.mjs`: a shell that stays in between ends on `SIGTERM`
  without passing it on, and the process is killed without its teardown.
- **Health check.** `/api/health` with the timeout set, as above. With `NUXT_KESTREL_ACCESS_SITE` set, add the
  address the check comes from or `NUXT_KESTREL_ACCESS_PROBES=minimal` (§7).
- **Client address.** `NUXT_KESTREL_ACCESS_TRUSTED_PROXIES` holds the addresses your platform operator names for
  the router. The three variables are the ones described above.

`kestrel.environments.json` for the same app. Where the app keeps its files comes from its modules. The [target's
README](https://github.com/MichaelThielemann/kestrel/blob/main/packages/target-cloudfoundry/README.md) and the
[operations guide](https://github.com/MichaelThielemann/kestrel/blob/main/docs/operations.md) document every key.

```json
{
  "environments": {
    "prod": {
      "target": {
        "adapter": "@michaelthielemann/kestrel-target-cloudfoundry",
        "app": "mysite",
        "org": "example-org",
        "space": "production",
        "readyUrl": "https://example.com/api/ready",
        "manifest": "deploy/manifest.yml",
        "vars": {
          "s3_access_key_id": { "env": "APP_S3_ACCESS_KEY_ID" },
          "s3_secret_access_key": { "env": "APP_S3_SECRET_ACCESS_KEY" },
          "admin_password_hash": { "env": "ADMIN_PASSWORD_HASH" },
          "trusted_proxies": { "env": "TRUSTED_PROXIES" }
        }
      },
      "storage": {
        "bucket": "example-bucket",
        "endpoint": "https://s3.example.net",
        "region": "eu-central-1",
        "credentials": {
          "accessKeyId": { "env": "OPS_S3_ACCESS_KEY_ID" },
          "secretAccessKey": { "env": "OPS_S3_SECRET_ACCESS_KEY" }
        }
      },
      "app": {
        "credentials": {
          "accessKeyId": { "env": "APP_S3_ACCESS_KEY_ID" },
          "secretAccessKey": { "env": "APP_S3_SECRET_ACCESS_KEY" }
        }
      },
      "backups": { "prefix": "kestrel-backups/", "maxAgeHours": 25 },
      "update": { "release": { "dir": ".output" } }
    }
  }
}
```

The tool's own credentials (`storage.credentials`) differ from the app's (`app.credentials`), and the app's get an
explicit deny on `backups.prefix` (§9).

**An nginx app in front.** With an S3 blobstore, a second app can serve the public site from the bucket with the
block of §7.5, so visitors keep their pages while the Node app restarts. It takes no state, so it can run on more
than one instance; the Node app stays at one. The entry joins the manifest above, and its `nginx.conf` sits in
`web/`:

```yaml
  - name: mysite-web
    path: web
    instances: 2
    buildpacks:
      - nginx_buildpack
    routes:
      - route: example.com
```

`example.com` now reaches the nginx app. The entry of `mysite` takes the internal route in place of its public one,
so nothing reaches the Node app except through nginx and the platform's own health check:

```yaml
    routes:
      - route: mysite-app.apps.internal
```

```nginx
worker_processes 1;
daemon off;
error_log stderr;
events { worker_connections 1024; }

http {
  access_log /dev/stdout;
  default_type application/octet-stream;
  include mime.types;
  port_in_redirect off;

  # the geo, map and limit_req_zone of §7, and the three map blocks of §7.5

  server {
    # the server block of §7.5, changed in the six places below
  }
}
```

`include mime.types;` relies on the nginx buildpack providing that file; if your buildpack version does not, put a
`mime.types` into `web/` next to `nginx.conf`.

The server block of §7.5 changes in six places. `listen {{port}};` replaces `listen 443 ssl;`, and the two
`ssl_certificate` lines go, because the router ends TLS. `resolver {{nameservers}} valid=30s ipv6=off;` takes the
platform's DNS server from the buildpack. `set $kestrel_app http://mysite-app.apps.internal:8080;` joins the `set` of
`$kestrel_bucket`, and the four `proxy_pass http://127.0.0.1:8080;` lines become `proxy_pass $kestrel_app;`, so the
name is resolved when a request arrives and not once at start. `root /home/vcap/app;` replaces the `root` of
`location = /404.html`: put the `404.html` of the project into `web/` next to `nginx.conf`. The path assumes that the
nginx buildpack runs the app from `/home/vcap/app`; a push to a development space confirms it. The Node app needs the internal route `mysite-app.apps.internal` and a network policy that lets `mysite-web` reach port
8080 (`cf map-route`, `cf add-network-policy`).

The read limit of §7 counts `$binary_remote_addr`, which behind the router is the router's address, so every visitor
would share one budget. Restore the client address first, with `real_ip_header X-Forwarded-For;`,
`real_ip_recursive on;` and a `set_real_ip_from` line for the router's range that your platform operator names, or
leave `limit_req` out of the nginx app.

The Node app then sees the nginx app as its peer, whose address changes with every start of an instance. Put the range
of the platform's container (overlay) network, as a CIDR, into `NUXT_KESTREL_ACCESS_TRUSTED_PROXIES`, not single
addresses; your platform operator names it. `X-Forwarded-For` carries one entry more than with the router alone: the
address nginx appends (the router's, or with `real_ip` the client's restored one). Set
`NUXT_KESTREL_ACCESS_PROXY_HOPS` to `2` and check it as described above. The platform's health check still asks the
Node app directly. While that app restarts, the nginx app answers `/admin` and `/api` with 502 and keeps serving
the pages.

### Re-rendering in the background

With static delivery, a page is rendered again whenever content it shows changes: settings, an entry a
block references, a linked page's path, a media item. The renders start at once and never inside the save
request:

- **Without `eventsQueue`**, the process that saved the change renders the affected pages in a background
  loop of its own, one at a time. It writes `sitemap.xml`, `robots.txt` and `llms.txt` one second after a
  save, before its next batch of renders, and `llms-full.txt` once nothing is left to render.
- **With `eventsQueue`**, every affected page and language is one queue job in the queue's `pages` lane;
  `llms-full.txt` is written by a job in the same lane after the renders queued before it. `sitemap.xml`,
  `robots.txt` and `llms.txt` are written by a job in the `indexes` lane about one second after a save,
  also during a site-wide re-render. Image variants render in the `variants` lane and everything else (an
  upload's placeholders, relayed publishes, the login audit, marking) in the main lane. With `bulk`, the entries of a job run in
  the `bulk` lane, one after the other, each with the render of its own page, as a single save has it. A lane's loop never runs another lane's jobs, so a site-wide re-render
  does not delay any of them; the lanes share the process's CPU, and each lane runs one job per process at
  a time.
- **Every deploy re-renders the site.** At start, a production server compares the running build and the
  site URL with the ones it rendered last and, on a change, marks every page before it reports ready (a
  database restored at start counts as a change too); the pages then render in
  the background as above. A page takes roughly 30 to 200 ms, the lower end on a process without visitors
  and the upper end while it also serves them, so a site of 1000 pages takes from half a minute to a few
  minutes per language, during which a visit can show pages of both builds.
- **A save's own page render** is a different path. The preset leaves `publishPage` and `unpublishPage` in the
  relay of the `eventsQueue` module, so the request that saves and publishes a page renders that page before it
  answers. `eventsQueue: { publishInLane: true }` in `presetModuleConfig()` (default `false`, needs the
  `eventsQueue` and `delivery` features) moves `publishPage` into a lane of its own, `publish`, and out of
  `relayPipelines`, so the save answers before the page is rendered and the response reports the delivery as
  pending. The lane is not the `pages` lane: a save does not wait behind a site-wide re-render. `unpublishPage`
  stays in the relay, so a deleted page is gone before the response. Withdrawing a page by a status change or by
  removing a translation is `publishPage` as well and takes effect only when the lane has run; until then
  `_events` reports `pending`. The admin then shows one info toast that the page goes live in a few seconds
  and the amber "Delivery pending" lamp in place of "Live", and reloads the delivery status until the page differs from
  before the save; a later failure of the render ends in the error toast and the red lamp.

  The trade-off: a save no longer waits for its render, but the render is not cheaper. A burst of saves keeps the
  lane rendering behind the response, and visitors share that process's CPU. In the load test (2000 pages, ten
  reading connections) a writer saving twice a second took 78 ms per save with the lane against 565 ms without, and
  the readers' p95 stayed where it was (196 against 190 ms); a writer saving as fast as it could got six times as many
  saves through, and the readers' p95 rose from 192 to 727 ms. Where visitors load the origin, serve the static
  export or put a `proxy_cache` in front of it (§7.5) instead of relying on the
  lane. The switch is not passed to the `events-queue` module. To wire the lane by hand (your own responsibility, consumer guide §3), build your own
  `events-queue` entry in `kestrel.config.ts` from `lanesFor(features, { publishInLane: true })` and
  `relayPipelinesFor(features, { publishInLane: true })`, keep `delayMs: delaysFor(features)`, and leave
  `publishPage` out of `relayPipelines`, since a pipeline in a lane cannot also be relayed. What the lane
  changes and what it leaves as it is, such as the CPU time the render still takes and the order of renders, is
  described in kestrel's
  [pipeline docs](https://github.com/MichaelThielemann/kestrel/blob/main/docs/pipelines.md) under
  `events.relay`. Without `eventsQueue`, `events-direct` always delivers inline.
- A render that leaves out a block or data the page needs counts as failed (see "When a block cannot render" in the
  consuming guide). A render that fails keeps the page's previous output and is retried, except after a failed blob write: the formats written before it, and a page whose gzip copy could not be written, can already hold the new render while the status reports the error (`delivery-static` README); after the last attempt it counts as
  failed under System → Delivery, which offers **Retry failed re-renders**. A render that hangs is given up
  after `dependencies.renderTimeoutSeconds` (60 s); `renderer-nuxt` ends its fetch after `fetchTimeoutMs`
  (65 s), so raise both together.
- `resumeStalePages` runs every five minutes, picks up what a stopped process left marked, exports the
  index files again where they changed and repeats the removal of page files that the blobstore refused to
  delete when a page went back to a draft or moved, so an unreachable object store does not leave a withdrawn
  page online. System → Delivery shows the last index export and the last `llms-full.txt` export, with the error
  when one failed.

The static host needs no `/api`: an exported page navigates by reading the target page's HTML. Serve page
HTML with `Cache-Control: no-cache` and `/_nuxt/` as immutable, and answer an unknown path with 404, never
with another page's HTML (no SPA fallback). §8 of the consuming guide has the nginx block. Crawlers read
`robots.txt` only at the root of a host: when the site lives below the host's root (a base path in
`NUXT_PUBLIC_SITE_URL`), the exported `robots.txt` is not where they look, so serve one at the host's root. Forward
single paths to the origin, not the whole of `/api/`, and only for features of your own that need it after load
(consumer guide §8.5, "Forwarding paths to the origin"); those features then depend on the origin again, and the API's access list becomes the public boundary of
those paths. A write under `/api/` counts as admin: with `NUXT_KESTREL_ACCESS_ADMIN` set, a visitor's `POST` through
the static host gets 403 at the origin, and emptying that list opens the sign-in and the admin API instead (§7 of the
consuming guide).

### Redirects on a static host

`redirects.json` is exported next to the pages, but a plain static host reads files, not JSON — nothing
evaluates it unless something in front of the host does. The default is an edge handler:
[`examples/nginx-njs`](https://github.com/MichaelThielemann/kestrel/tree/main/examples/nginx-njs) in the
backend repository, an nginx configuration that polls `redirects.json` and answers matching requests
with a real 30x before the static host is asked at all. It needs nginx built with the njs module at
version 0.8.1 or newer. Without njs, a `map` generated from `redirects.json` at deploy time, or HTML
stub files for a handful of fixed paths as a last resort, cover the same rules with less machinery and
more limitations — §8/§9 of the consuming guide lay out all three with their tradeoffs.

None of this applies to the Node origin: its site pipeline already answers a redirect before a page is
resolved (§9 of the consuming guide), so a deployment that serves traffic from the Node process directly
needs no edge handler.

**Which host answers a rule, and when.**

| host | answers a new rule |
|---|---|
| the Node origin | at once |
| nginx with the njs handler | after its next poll of `redirects.json`, which holds a saved rule at once and the redirect of a moved page once the page is delivered at its new address (below) |
| nginx with a `map` generated at deploy time, or HTML stubs | after the next deploy |
| a plain static host or an object storage website | never |

**What a moved page answers until it is delivered again.** The old address keeps the previous version until the page is
rendered at its new address. As long as that render waits or fails, `redirects.json` leaves the redirect out, and leads
the addresses the page had before that one to it, so no visitor is sent to an address without a page. The Node origin renders the new address from the content, and redirects
to it as soon as `pathsMovedRedirects` has recorded the move.

**How long the old file of a moved page stays.** The render that stores the page at its new address leaves the file at
the old one for two more minutes, so an edge that has not read the redirect yet still answers with the previous version.
Then the process removes it; with `eventsQueue` the next run of `resumeStalePages` does, up to five minutes later. The time
is `movedFilesSeconds` of delivery-static, 120 by default. With an edge that polls less often than once a minute, raise it
above the interval: `overrides: { "@michaelthielemann/kestrel-delivery-static": { movedFilesSeconds: 300 } }`.

**How long a moved page can answer 404.** The edge answers the redirect once it has read it in `redirects.json`. With
`eventsQueue` two waits add up:

1. `refreshRedirects` writes the file once the page is delivered and `pathsMovedRedirects` has recorded the redirect, both
   jobs of the queue. In an idle queue this is about a second later; behind a backlog it waits its turn in the main lane,
   but at most five minutes after both, because the pipeline also runs every five minutes outside the queue.
2. The edge reads the file with its next poll, 60 s apart by default (`REDIRECTS_INTERVAL_MS` of the njs example).

While both together take less than the old file stays, the old address never answers 404. Behind a backlog they can take
up to five minutes plus one poll, and longer while `pathsMovedRedirects` waits behind other jobs or the blob store cannot
be reached; from the removal of the file until then the old address answers 404.

**What happens to the static page of a redirected address.** When a redirect rule covers the address of a delivered
page, static delivery records the page as redirected instead of failed: it is not retried, `sitemap.xml`, `llms.txt`
and `llms-full.txt` leave it out, and System → Delivery and the page editor say so. By default its file stays as last
rendered, so nothing changes at the address on the static host until something there answers the rule. With
`presetModuleConfig({ redirectedFiles: "remove" })` the file is removed instead. Use `"remove"` only with a host that
answers rules at once: behind njs the address answers 404 until the next poll, behind a deploy-time `map` until the
next deploy, and on a plain static host for as long as the rule exists. A changed setting reaches a page with its next
render.

A saved, changed or removed rule re-renders the pages it newly covers and every redirected page, so a page no rule
covers any more is delivered again. A page that was already recorded as failed because a rule covered it settles with
one run of **Retry failed re-renders**. After going back to Kestrel 6, save each page that was redirected: **Re-render
all pages** does not bring it back.

## 11. Reading the logs

The process writes JSON lines to stdout and stderr; under systemd they are in `journalctl -u mysite`, in
a container in its log driver. These lines matter when something failed:

- **One `http` line per request kestrel answers**, on `/api/…` and on `/media/…`, refusals included:

  ```json
  {"time":"2026-11-13T10:42:07.118+01:00","level":"info","message":"http","runId":"5b1e0f3a-6c0d-4e57-9a51-2f8d3c1b7e44","requestId":"3f9a2c7b1e04","method":"POST","path":"/api/media","pipeline":"uploadMedia","status":413,"ms":812.4,"ip":"203.0.113.7","reason":"body exceeds 6291456 bytes","declaredBytes":7340032}
  ```

  The level is `info` for status below 500 and `error` from 500 on (the example is a 413); `error` lines go to
  stderr, `info` lines to stdout.
  `requestId` is the request's `X-Request-Id`, `runId` its `X-Kestrel-Run-Id`. A request kestrel refused
  before its pipeline ran (no route, a body too large or not readable, a content type the route does not
  accept) has a `reason` and starts no run, so it is not counted in Insights; this line is its only record.
  The full list of reasons is in kestrel's `docs/configuration.md`, "Logging". A line never holds a body, a
  cookie or the query string. The only values taken from request headers are the request id, the declared
  `Content-Length` (`declaredBytes`, on a 413, a 408 or a closed connection) and the client address `ip`,
  which may come from `X-Forwarded-For` or the trusted client header. `ip` is the whole address on `/api/…` and
  is cut to its network on `/media/…` and the index files (`/sitemap.xml`, `/robots.txt`, `/llms.txt`,
  `/llms-full.txt`): `203.0.113.0/24` for an IPv4 address, `2001:db8:1:2::/64` for an IPv6 address. How long the
  lines are kept, and on what basis, is decided by the log drain or the operator; a router or proxy in front of
  the process logs the address on its own.
  The warning `forwarding header from <peer> ignored`, written once per peer and hour, still names the full peer address.
- **A boot failure** writes a JSON line with the message `kestrel failed to boot` and the failing `module` and
  `reason` to stderr, then a banner of its own on stderr, one JSON line per banner line: `KESTREL FAILED TO BOOT`,
  the module, the reason and a hint, between two rows of `=`. This holds in every mode, `nuxt dev` included. Outside
  `nuxt dev` the process then exits with code 1; under `nuxt dev` it stays up, and the routes of kestrel and `/api/ready` answer 503 while `/api/health` stays 200 (§8).
- **One `step` line per pipeline step** while `KESTREL_STEP_LOG` (§2) is `all`, with the same `runId`: what the run did and where it failed. With `errors` only the steps whose outcome is not `ok` write one, with `off` none; a step that threw writes its `error` line in every mode.

The layer's own routes write no `http` line: `/api/health`, `/api/ready`, `/api/limits`,
`/api/admin/schema`, and a request the IP allowlist refuses before kestrel sees it.

### Lines worth an alert

Match on `level` and on the fixed part of `message`; the details of a line are further fields next to it.

| Match | Level | Meaning |
|---|---|---|
| `message` is `http` and `status` is 500 or higher | `error` | a request ended in a server error; `runId` finds the `step` and `error` lines of the same run |
| `message` is `kestrel failed to boot` | `error` | the process did not start; `module` and `reason` name the cause, and outside `nuxt dev` it exits with code 1 |
| `message` starts with `events/queue: event moved to dead-letter` | `error` | an event ran out of attempts and waits in the dead-letter list of System → Events; `event`, `pipeline` and `error` say which |
| `message` starts with `cron "` and ends with `ended with <status>` or `threw` | `error` | a scheduled run failed; this also shows a failed replication sync and a failed recovery pass such as `resumeStalePages` |
| `message` starts with `cron "` and contains `has been running for` | `error` | a scheduled run was skipped because its previous run is still going after a long time |
| `message` starts with `replication/sqlite: failed to ship pending WAL frames` | `error` | the stop could not ship the last changes to the replica; the replica lacks them until the next start takes a new snapshot |
| `message` starts with `replication/sqlite: no sync has succeeded` | `warn` | the replica is behind; `replication/sqlite: syncs succeed again` (`info`) follows when it has caught up |
| `message` ends with `the store is now unusable` | `error` | a failed rollback left the database unusable; every database call fails until the process restarts |
| `message` is `pipeline "<name>" step "<step>" threw` | `error` | a step threw; `message` and `stack` of the exception are fields of the line, and the request ends with 500 |
| `message` is `atomic group failed to commit`, `atomic group failed to roll back` or `atomic group timed out` | `error` | the database work of a pipeline's atomic group did not complete; `pipeline`, `step` and `runId` say where. |
| `message` is `pipeline "<name>" step "<step>" failed with a cause` | `error` for a status of 500 or higher, `warn` below | a step failed with an underlying exception whose stack the line holds; a refusal such as a unique-value conflict (409) is a `warn` |

A request that is answered with 500 or higher without an exception behind it (a step that returns an internal
error on purpose) writes no line besides its `http` line and, while `KESTREL_STEP_LOG` is `all` or `errors`, its
`step` line, so alert on the `http` line first. Which of these lines exist depends on the features in use: the
replication lines need `replication`, the dead-letter line needs `eventsQueue`.

### Security events

With the `audit` feature the sign-in and access outcomes a security team asks for are entries of the
`audit_entries` collection in the database, not lines of the log, and every entry carries the client address as
the layer resolves it (§7, "Client address"):

| entry | written when |
|---|---|
| `auth.loggedIn`, `auth.loggedOut` | a sign-in succeeded, a user signed out (a session that expires or is ended by a deactivation or a second-factor reset leaves no `auth.loggedOut`) |
| `auth.failed` | a sign-in or a password or second-factor check failed, with the attempted username, cut to 256 characters with control characters replaced by spaces, where the failing step reports one (a sign-in does, a password confirmation does not) |
| `auth.secondFactorRequested` (with `mfa`) | a sign-in with the right password stopped to ask for the second-factor code, for setting one up or for an enrollment code the request did not carry, with the attempted username as for `auth.failed`; a sign-in with a second factor leaves this entry and no `auth.failed` |
| `access.denied`, `access.rateLimited` | a 403 or 429 kestrel answered, with pipeline, step and code; a request the layer's IP allowlist refused never reaches kestrel and leaves no entry |
| `user.created`, `user.updated`, `user.deactivated`, `user.activated`, `user.passwordSet`, `user.passwordChanged`, `user.secondFactorReset` (with `mfa`) | an account changed, with the acting identity and the account it concerns |
| `user.passwordSet`, `user.secondFactorReset` (with `mfa`) under the identity `recovery` | a start applied `KESTREL_RECOVERY_USERNAME` and `KESTREL_RECOVERY_PASSWORD_HASH` to an account (§7, "Locked-out administrator"), with the account's id in `params.id` and no client address |
| `user.passwordSet`, `user.secondFactorReset` (with `mfa`) under the identity `cli` | `kestrel user set-password` or `kestrel user reset-mfa` changed an account with the server stopped (§7, "Locked-out administrator"), with the account's id in `params.id` and no client address. A command that cannot write the entry still changes the account and says so on standard error |
| `user.auditAnonymizeRetried`, `user.revisionsReassignRetried` (with `revisions`) | a caller with `users.manage` re-ran the audit anonymisation or the revision author reassignment of a deleted user (§4 of the consuming guide), with the acting identity but neither the deleted user's id nor any other param |

With `audit: { recordChanges: true }` in `definePreset()` (only there) the log also records which
account deleted or changed what. The option is off by default; without it the log holds exactly the entries above:

| entry | written when |
|---|---|
| `<event>.deleted`, `<event>.translationRemoved` of every multi collection (`page.deleted`, `page.translationRemoved`, …) | a document or one of its translations was deleted, with the acting identity and the document's id; pipeline `auditContentDeletions` |
| `media.deleted`, `media.trashed` (with a media trash) | media were deleted for good or moved to the trash, with the acting identity and the item's id; deleting a folder, purging or emptying the trash names the items in `ids`. The nightly purge of expired trash (`purgeExpiredMedia`) writes `media.deleted` without an identity; pipeline `auditMediaDeletions` |
| `settings.updated` | the settings were saved, with the acting identity; pipeline `auditSettings` |
| `redirects.updated`, `redirects.autoRemoved` (with `redirects`) | the redirect rules were saved or an automatic redirect was removed, with the acting identity; pipeline `auditRedirects` |
| `replication.restorePrepared` (with `replication`) | a caller with `system.manage` prepared a restore, with the acting identity; pipeline `auditRestore` |
| `migrations.applied` (with `migrations`) | migrations ran, with no identity: the event comes from the migrations module, which does not name who started the run; pipeline `auditMigrations` |
| `user.updated` | as above, and the entry now also names the roles the account got |

These entries tie an account to what it did, so switching the option on changes what the log says about the people
who edit the site. In an organisation with employee representation, clear the recording with that body before the
option is switched on. The entries follow the same paths as the changes themselves: a settings, redirect or account
change made by an import (`transfer` feature) is recorded with the account that started the import, and every item of
a bulk deletion in the admin is one entry; an import never deletes, so it writes no deletion entry. Of a saved
document, setting or redirect rule an entry names who acted and when, never what changed. Each kind has a pipeline of
its own, so a project leaves one out with `exclude` (for example `exclude: ["auditSettings"]`), which drops its
triggers too.

Every entry the module stores is also written to the process output as an `info` line with the message `audit`
(`category`, `event`, `at`, `eventId`, `identityId`, `ip`, `params`). Neither the anonymisation of a deleted user nor
`retentionDays` reaches these lines; how long they stay is up to whoever collects the process output. With
`recordChanges` on, the lines carry the acting account, the ids of what was deleted and the roles an account got. A
prepared restore replaces the database at the next start with an older state, so the `replication.restorePrepared`
entry is gone from `audit_entries` after the restart and survives only in the log line.

`access.denied` and `access.rateLimited` are written at most once a minute per address, identity, pipeline and
step, and the next entry says in `params.suppressed` how many it left out, so a scan does not fill the table.
An entry holds ids, never a password, a token or a body, with one exception: the attempted username of a failed
sign-in is stored as typed, so a password put into the username field stays in the database, the replica and the backups
until `retentionDays` has passed. The name helps trace password spraying; set `audit: { recordAttemptedUsername: false }`
to keep pipeline, step, code, address and time without it (default `true`). Without `recordChanges` content changes are not audit entries. Deleting a user writes
no entry of its own and removes the user from all their entries: `identityId` becomes null and every param that holds
their id is dropped, while the event, the time and the client address `ip` stay. A SIEM that needs the attribution has to collect the entries
before the deletion. The `step` log
lines (above) are not a security record either: with `KESTREL_STEP_LOG=off` they are gone, and a request refused
before its pipeline ran leaves only its `http` line.

Keep the entries for as long as your policy asks by setting `audit: { retentionDays }`. The module's default is 90 days,
but the preset runs `pruneAudit` only once `audit: { retentionDays }` is set, so without it nothing is pruned (a
project's own `audit.prune` pipeline would prune after 90 days, see `preset/audit-retention`). Deleting a user also drops the attempted username of the `auth.failed` and `auth.secondFactorRequested`
entries that hold that user's login name exactly. Another spelling, a name the user had before a rename and a name
of nobody stay, as does the client address of the entries the user caused; only `retentionDays` removes such a
username and the address, once the entries are old enough. The database is the only store of these entries: a SIEM that wants them reads the
database through a replica or backup (§9), which holds the whole table.

### Finding the line behind an error in the admin

Every request of the admin carries a fresh `X-Request-Id` of twelve hex digits, and the message of every
unexpected failure names that id, in a toast, an inline error, an upload row or a row of the media removal
dialog alike (an error inside the admin itself, with no request behind it, names an id of the same form that the
browser console logs the error under), for example `The user could not be saved (error ID 3f9a2c7b1e04)`; the HTTP status and the English
text of a 5xx answer are not shown. A request the server answered with a 4xx status is an expected refusal: it reads
as the message of the refusal alone, such as `That username is already taken`, without status and id.
A failed upload and a failed row of the removal dialog offer to copy the id, and an error toast that names it
stays until it is dismissed.
Search the log for it:

```sh
journalctl -u mysite | grep 3f9a2c7b1e04
```

- **A line with that `requestId`** means kestrel answered: its `status` and `reason` explain the failure. The
  `step` lines of its `runId` show what the run did before, while `KESTREL_STEP_LOG` is `all` (with `errors` only
  the failed step, with `off` none); a step that threw also has its `error` line.
- **No line, and the admin says that the server did not answer, is not available at the moment, or that the request
  was refused before it reached the server**: no answer with an `X-Kestrel-Run-Id`, a kestrel error body or an error of
  the host server arrived. Either nothing came back at all (connection lost, or the browser stopped waiting), or the
  proxy or a gateway in front of the app answered, also one that writes its errors as JSON. A `HTTP 200` here is a page
  such as an auth proxy's sign-in page, answered instead of JSON or after a redirect. Accounts that may manage the
  system see the status as "Answer from a proxy: HTTP …". Look the id up in the proxy's access log.
- **No line, and the admin says it is unknown whether a change was made**: the request was a write and got no answer
  (status 0, a 5xx from in front of the server, or a `HTTP 504`). kestrel may still finish the request and log it
  under the same id later; search again, then look in the proxy's access log.
- **The admin says the server did not receive the request completely** (`HTTP 408`): the upload did not arrive in
  time. When the process's own request timeout ended it, kestrel wrote a line with the reason
  `body not received: request timeout`. Without a line, the proxy ended it (`client_body_timeout` in nginx); look the
  id up in its access log.
- **A line with `status` 503 and the reason `body-budget`**: the bodies of other requests used up the memory set aside
  for them, and nothing ran. `pot` names the part without room (`files` or `json`), `bufferedBytes` and
  `bufferLimitBytes` say how full it was, and `hint` names the setting. Many such lines in ordinary use mean that
  the limit is too small for the uploads of your editors (§7, "Memory for request bodies").
- **No line, and the admin shows the message with the status as usual** (for example `HTTP 403` or
  `HTTP 503`): the layer refused the request before kestrel saw it. That is the IP allowlist, the boot
  status while kestrel failed to start, or one of the layer's own routes listed above; none of them writes
  an `http` line.

### What the proxy should log

Pass the admin's id on, or set one for requests that come without it, and write it to the access log next
to the upstream status and the time the request took:

```nginx
map $http_x_request_id $kestrel_request_id {
  default $http_x_request_id;
  ""      $request_id;
}

log_format kestrel '$remote_addr [$time_local] "$request" $status $body_bytes_sent '
                   'request_id=$kestrel_request_id upstream_status=$upstream_status '
                   'upstream_run=$upstream_http_x_kestrel_run_id '
                   'request_time=$request_time upstream_header_time=$upstream_header_time '
                   'upstream_time=$upstream_response_time';

server {
  # … as in §7
  access_log /var/log/nginx/mysite.access.log kestrel;
  client_max_body_size 6m;

  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header X-Request-Id $kestrel_request_id;
    # … the other proxy_set_header lines of §7
  }
}
```

`upstream_status` does not tell who wrote the answer: nginx records its own 502 and 504 there too.
`upstream_run`, the `X-Kestrel-Run-Id` of the answer, does: kestrel sets it on every answer, refusals
included. Reading a proxy line:

- `upstream_run` holds a run id: kestrel answered, and its `http` line has the details.
- `upstream_status=-` with `status=413`: the proxy refused the body itself. `client_max_body_size` must
  be at least the upload limit plus 1 MiB of multipart overhead (`media.maxBytes` + 1 MiB, see §7).
- `status=502`, `upstream_status=502`, `upstream_header_time=-` and no `upstream_run`: the process was
  not reachable (stopped, restarting, wrong port); nothing came back from it.
- `status=504`, `upstream_status=504` and a `request_time` near `proxy_read_timeout`: the proxy gave up
  waiting; kestrel may still have finished the request and logged it under the same id.
- `status=408`: the request body did not arrive in time. With `upstream_status=-` the proxy stopped
  waiting for it; with `upstream_status=408` the process did, and kestrel's `http` line for the id names
  the reason.
- A 4xx or 5xx with an `upstream_header_time` but no `upstream_run`: the host server answered without
  kestrel, for example the IP allowlist or one of the layer's own routes.

kestrel accepts an id of 1 to 200 printable ASCII characters and echoes it in the response; `$request_id`
(32 hex digits) qualifies. An id outside that format is neither echoed nor logged.
