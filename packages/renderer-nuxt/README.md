# renderer/nuxt

`renderer@2` for kestrel-web: `delivery-static` renders a page by asking the Nuxt app that embeds
Kestrel for it. Format: `html`.

`render({ path })` calls Nitro's `localFetch(path)` — the same process, no socket — and returns the
markup. It then syncs the whole build assets directory the host registered (`target.buildAssets`) and
returns every file as `assets`, so `delivery-static` writes a hydrating page with styles and chunks
intact, including the ones a regex walk of the markup would miss (`__vite__mapDeps` lazy-chunk CSS,
Nuxt's app manifest). The sync runs once per `NuxtTarget` and is cached in memory; a failed sync is
retried on the next render.

**The exported page carries a marker.** `render()` inserts `data-kestrel-delivery="static"` into the
first `<html>` tag of the fetched markup and returns everything else byte for byte. No page served by
the running app ever carries the attribute, so the browser can tell an exported page from a live one:
kestrel-web's public layer reads it to navigate between exported pages without calling `/api`. The
constants live in the side-effect-free subpath `@michaelthielemann/kestrel-renderer-nuxt/static-marker`
(`DELIVERY_ATTRIBUTE`, `STATIC_DELIVERY`, and `BUILD_ATTRIBUTE` for the `data-kestrel-build` attribute
the app itself renders on every public page), so browser code imports them without the module.

**The payload must be embedded.** A page is refused with `RENDER_FAILED` naming the cause when its
markup has no `<html>` element, no `<script id="__NUXT_DATA__">` payload, a payload marked
`data-ssr="false"` (the route is not rendered on the server) or a payload with `data-src` (the route
keeps its payload in a separate `_payload.json`, as an `isr` or `cache` route rule does). Such a page
could not hydrate on a static host; `delivery-static` keeps the previous output.

**The render is anonymous.** `NuxtTarget.fetch` takes the path and, for a page, a function that is told what the
render leaves out, and the renderer passes no request data — no cookie, no `Authorization`, no forwarded header — whatever request
triggered the publish. The page is rendered exactly as an anonymous visitor would see it, so the
exported HTML and its payload hold only what the public may read.

`render()` returns `Result<RenderOutcome, RendererError>`: a page is `{ kind: "rendered", ... }`. A page that answers with a
redirect and a `Location` header is not followed; it is `{ kind: "withheld", reason: "redirected", target }` with that header
as the target, whatever sent it. A page that answers 410 is `{ kind: "withheld", reason: "gone" }`. Neither is a failure, and
no build assets are fetched for it.

A `localFetch` rejection or a 502/503/504
response is `Err(failure("TRANSIENT", …))`; every other failure — including publishing from a dev
server, leftover Vite dev-server source URLs in the markup, any other non-2xx page response (404, or a redirect without a
`Location`), or an empty build assets manifest — is `Err(renderFailed(…))`.
Only an unsupported `format` still throws.

**Publishing requires a production build.** `render()` fails if `target.dev === true`, and again as a
safety net if the fetched markup still contains Vite dev-server source URLs — a dev server serves
unbundled sources with no stable static paths, so a statically delivered page would 404 on every asset.

Nitro does not exist when the module list is loaded, so the app is registered at runtime instead of
through the config:

```ts
import { setNuxtRenderer } from "@michaelthielemann/kestrel-renderer-nuxt";
import buildAssets from "#kestrel/build-assets";

export default defineNitroPlugin((nitro) => {
  setNuxtRenderer({
    fetch: (path, onProblem) => nitro.localFetch(path, { context: { onProblem } }),
    dev: import.meta.dev,
    baseURL: "/",
    buildAssets: { dir: "/_nuxt/", paths: buildAssets },
  });
  // ... boot()
});
```

`baseURL` is Nuxt's `app.baseURL`: pages and assets are fetched under it, while the returned asset
paths stay site-relative (`_nuxt/…`) like the page paths `delivery-static` writes. `buildAssets.dir` is
`app.buildAssetsDir`; `buildAssets.paths` are POSIX-relative paths under it, generated at build time
(see `layers/core/modules/build-assets`); an empty list is an error, not "no assets". Leave `buildAssets`
unset when the host does not know its own build assets (e.g. a CDN already serves them). Assets are
fetched 16 at a time and stay in memory for the life of the process.

**Parts a page leaves out.** kestrel-web's public layer sets the response header
`x-kestrel-render-problems` (`RENDER_PROBLEMS_HEADER` in `static-marker`) on a page whose server render left
parts out: a block that threw while rendering, a stored block type without a component in `app/blocks/`, or data
that failed to load (a media item, a collection's data file or the site settings answering with an error other than
404, or a data file the site does not have), or a text in HTML over the limits a write is held to. Its value is the number of such parts and nothing else; the server log names each one and the page path.

The renderer answers such a page with `RENDER_FAILED`, so `delivery-static` keeps the previous export, records the
error and repeats the render by its own rules. What failed reaches the renderer through the second argument of
`NuxtTarget.fetch`: the app calls it with a `RenderProblem` for each part it leaves out, and with one of kind `page`
when a part outside the blocks failed, whose `part` names the layout or the head where that is known. The message then has one line for each of the first ten problems, with the
block type, its place and the `code` of the problem: a system code, `HTTP` with a status or the name of the error class
(`renderProblemsReason()`). A `code` of another form is left out, and the error message has no field, because it can
carry internal addresses: the app writes it to its own log. A problem of kind `text` names the JSON Pointer to the text as `field`
and, as `code`, the `details.reason` a write with it is refused with, such as `markup-too-deep`; only the text is missing on the page. A problem with `cause: "source"` reads as a data source that did not answer. A target that ignores the argument is refused by the header alone, and the message names only
the number. `renderFailureOf()` in `static-marker` reads both back from a stored status, a failed request with what it
asked for, its name and its code, and a text with its field and its code, in `texts` for one outside the blocks; the codes in `MISSING_DATA_CODES` say that the site does not have this data, which rendering
again does not change, as it changes nothing about a text. The example above passes the
function as `onProblem` in the `localFetch` context, which stays in the process. kestrel-web's layer reads it under that
key from `event.node.req.__unenv__`; an app without the layer does the same.

**How long a fetch may take.** `fetchTimeoutMs` (a positive integer, `65000` by default) limits the wait for the
page and for each build asset, response and body together: one that has not arrived after that many milliseconds
ends the render with `TRANSIENT`, so the render can be repeated for the same path. The server render keeps running, since the fetch
takes no abort signal. `delivery-static` already gives up on a render after `dependencies.renderTimeoutSeconds`
(default 60) and counts it as `abandoned` while the call goes on; the default sits just above that, so it changes no
outcome there and only lets the abandoned call end. A project that raises `renderTimeoutSeconds` raises
`fetchTimeoutMs` with it, to about `renderTimeoutSeconds * 1000 + 5000`; a value below `renderTimeoutSeconds * 1000`
fails renders `delivery-static` would still wait for.

Config: `assets` (default `true`), `fetchTimeoutMs` (default `65000`).
