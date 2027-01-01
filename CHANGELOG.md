# Changelog

## Unreleased

### Breaking

- `POST /admin/references/rebuild` and `POST /admin/links/rebuild` ask for `system.manage`, where `pages.manage` was enough, and
  the admin offers the two rebuilds only to a role that has it. The reports of broken references and links stay with
  `pages.manage`. Fix: give `system.manage` to a role that has to rebuild. Upgrade rule: none, by hand.
- The layer depends on TypeScript 6.0 instead of 5.9, and a site gets it with the layer. A project made by
  `create-kestrel` asks for `~6.0.3`. In a site of your own, set its `typescript` to `~6.0.3`, run `nuxt typecheck` and
  change what TypeScript 6 reports. Upgrade rule: none, by hand.
- The layer needs Nuxt 4.7.1 or later, where it ran on 4.6.4, and `devalue` 6 comes with it. Fix: set `nuxt` to `^4.7.1`
  in the `package.json` of the site and run `pnpm install`; it needs `vue` ^3.5.46 and `vue-router` ^5.5.3,
  which `npx nuxt upgrade --dedupe` raises along with it. What changes for a site:
  - An error thrown in a handler of `useAsyncData()` that carries a `status` or `statusCode` without coming from `createError()`,
    `$fetch` or `useApi()` arrives in `error.value` as 500, and its message and code are missing from the server log and from the
    reason a delivery stores. Fix: throw `createError({ statusCode, cause: error })`, which keeps both.
  - Nuxt DevTools are no longer installed with Nuxt. A site that uses them adds `@nuxt/devtools` to its `devDependencies`.

  Upgrade rule: `deps/nuxt-floor` reports a lower range; the rest by hand.
- `ApiError` is an `H3Error`: the `error` of a `useAsyncData()` that reads through `useApi()` is the `ApiError` itself, no longer
  an error with it as `cause`. Its `statusCode` is the one from before, 500 for a request without an answer, whose `status` is 0.
  In a server build that holds in the browser only: a page rendered on the server has the reduced error with the status alone.
  Fix: read `error.value` in place of `error.value.cause`, and decide from `statusCode`. Upgrade rule: none, by hand.
- Every answer under `/admin` carries a `Content-Security-Policy` (`script-src 'nonce-…' 'strict-dynamic' 'self'`, `object-src`,
  `base-uri` and `frame-ancestors`), where 3.x sent none. In the admin page inline event handlers, `javascript:` URLs, `eval()`
  and inline scripts of the project, such as `useHead({ script: [{ innerHTML }] })` in `app.vue`, no longer run, and a policy
  of your own or of a proxy with a `script-src` blocks the admin, since it does not know the nonce. Scripts in `app.head`,
  styles, fonts, images and requests to other origins work as before. Fix: move inline scripts into a plugin or a component,
  replace `eval()` and inline handlers, and take the `script-src` out of your own policy for `/admin`; until that is done, set `NUXT_KESTREL_ADMIN_CSP=report-only`. See
  `docs/deployment.md` §7. Upgrade rule: none, by hand.
- A field component of your own writes only by assigning a new value to its model. The editors hand it a read-only view, so a
  write into the object or array it received is ignored, with a "target is readonly" warning in development; 3.x took it.
  Fix: `model.value = [...model.value, x]` in place of `model.value.push(x)`, and `model.value = { ...model.value, key: next }`
  in place of `model.value.key = next`. Upgrade rule: none, by hand.
- The error page shows a text per status (not found, access denied, site unavailable for 5xx, a general one otherwise) instead
  of the `statusMessage` and the message of the error, which stay visible in development. A text given to `createError()` no
  longer reaches visitors, and the status code with its element `.site-error__code` is gone. Fix: provide your own
  `app/error.vue`, and remove a rule for that class. Upgrade rule: none, by hand.
- With `NUXT_KESTREL_ACCESS_ADMIN` set, `GET /api/media/folders`, `GET /api/media/trash` and `GET /api/media` without `ids`
  answer 403 to an address outside the `admin` list, also with a valid session, where the `site` list was enough before.
  `GET /api/media?ids=…` and `GET /api/media/:id` stay as they were, and so does the list with `anonymousList: "all"` in the
  `media-default` entry. Fix: add the address of the client to the `admin` list, or read with `ids`. Upgrade rule: none, by hand.
- A `richtext` field, and a field of a type stored as `richtext` or marked with `format: "html"`, is sanitized when it is
  saved. Before, it stored the HTML it was sent. The next save of an entry drops markup outside
  the allowlist of the rich text in blocks. An override of `create<Name>`, `update<Name>`, `set<Name>`, `setSettings` or
  `setRedirects` for such a field needs `validate.sanitizeHtml:<field>` or `validate.sanitize:<collection>.<field>`, or the start
  stops with `preset/override-drops-guard`. Fix: add the step the message names. Upgrade rules: `preset/problem` for the
  override, `data/unclean-html` (Kestrel) for the stored values.
- Every answer of the server carries `X-Content-Type-Options: nosniff`. A browser then blocks a script or a stylesheet from a
  server route of your own that has no matching `Content-Type`. Fix: set the `Content-Type` in the route. Upgrade rule: none,
  by hand.
- `presetModuleConfig()` sets `dependencies.maxAgeSeconds: 86400` for `kestrel-delivery-static`: every live page is rendered
  again once a day in the background, which a large site feels as load. Fix, where the server cannot carry it: set
  `dependencies: { …, maxAgeSeconds: null }` in the `overrides`, which replaces the whole object. Upgrade rule:
  `preset/delivery-dependencies` reports a `dependencies` object without the key.
- The `http` log lines of `/media/**`, `/sitemap.xml`, `/robots.txt`, `/llms.txt` and `/llms-full.txt` carry the client address
  `ip` cut to its network (`203.0.113.0/24`, `2001:db8:1:2::/64`). A rule that blocks or counts single addresses by these
  lines hits the whole network. Fix: take the address from the log of the proxy; the lines of `/api/…` keep it whole. Upgrade
  rule: none, by hand.
- A content migration of your own whose id starts with `kestrel-web.` stops the start: the prefix belongs to the migrations of
  the layer. Fix: rename it. Kestrel knows an applied migration by its id and runs it once more under the new one, so its
  `up` has to leave documents that are converted already as they are. Upgrade rule: none, by hand.
- `KestrelUiButton`: `variant="danger"` is outlined, the filled look is `danger-primary`; an icon button without `size` is 26 px
  instead of 24 px. While it loads, the button carries `aria-disabled="true"` instead of `disabled`. Fix: use `danger-primary`
  for the button that confirms, and select `[aria-busy="true"]` in place of `:disabled` for a loading button. Upgrade rule:
  none, by hand.
- Classes of the admin kit are gone or moved: the title, description and action of `KestrelUiEmptyState` lie in
  `.ui-empty__body` instead of directly in `.ui-empty`, `.ui-field__aside` is `.ui-field__counter`, and `.ui-popover__arrow`,
  `.ui-datepicker__arrow`, `.ui-datepicker__sep`, `.ui-combobox__input`, `.ui-combobox__viewport`,
  `.ui-combobox__chip--over`, `.ui-bulkbar__kbd` and `.ui-rt-toolbar__group` have no successor. Fix: adapt your own rules and
  tests. Upgrade rule: none, by hand.
- These auto-imported helpers are gone. In the admin: `useAnnouncer()`, which is `useLiveAnnouncer()` now, `referencedBy()`,
  `parseReferencedBy()`, `parseBodyErrors()`, `parseSchemaRowErrors()`, `fieldFromErrorMessage()`, `homeSlugOf()`,
  `DEFAULT_HOME_SLUG`, `pruneBlockProps()`, `findTrashed()`, `hasExtras()`, `apiErrorText()` and the type `PipelineName`. On the
  public site: `isFallbackDocument()`, `blockMarkerAttrs()` and `cachedSanitizedHtml()`. On the server: `moduleIndexForStep()` and
  `previewPipelines()`. `#kestrel-admin/composables/useApi` is `#kestrel-core/app/composables/useApi`; the auto-import
  `useApi()` stays. Fix: rename the call or the import; a helper without a successor has to live in your project. Upgrade rule:
  none, by hand.
- The admin marks a refused field, block or row only by the details of the answer, no longer by its English text: a field by
  `details.fields`, a block or a row by `details.problems` with the `step` `validate.check:<collection>.<field>`. Without them the
  message stands in the notice above the form. Fix: a validation step of your own sends these details. Upgrade rule: none, by
  hand.
- `range` in the options of a datetime field is gone and fails the typecheck; it had no effect. The admin strings
  `field.datetime.range_start` and `field.datetime.range_end` went with it. Fix: remove it, and use a `dateRange` field for a
  period. Upgrade rule: none, by hand.
- `blocks.allowed` of `SerializedCollection` and `blocksAllowed` of `useEditorFormContext()` are gone; both were always
  `undefined`. Fix: delete the read. Upgrade rule: none, by hand.
- The admin strings for a request without an answer are other ones: `error.lateAnswer`, `error.noAnswer`,
  `media.upload.network`, `media.upload.notReceived`, `media.upload.unavailable` and `media.upload.unreached` are gone.
  `error.unreached`, `error.unavailable`, `error.refusedInFront`, `error.notReceived`, `error.outcomeUnknown` and `outcome.*`
  hold the texts; `error.unreached` and `error.notReceived` take no `{reference}` any more. Fix: move an override to the
  new key, and take the placeholder out. Upgrade rule: none, by hand.
- The nightly runs delete everything whose time in the trash is over, **also files that are in use**. Until 3.x a used file stayed in the
  trash. The time is `media.trashRetentionDays` for files and `trash.retentionDays` for entries, 30 days each by default. Before
  the update, `kestrel upgrade data` lists the used files that would go in the first night; restore those that are still needed.
  Upgrade rule: `data/expired-used-files`.
- What is in use can be deleted after a question that names where it is used. The referrer routes answer `total` and `hidden` beside
  `referrers`, which holds only the entries the account may read, and a refusal has `consent` where the request can agree to it with
  `?breakReferences=<n>` or `?breakAddresses=<n>`. A client that decides from `referrers` or `refusals` alone whether something is used reads
  `total` instead. A file in the trash counts as missing in the report of broken references. See `docs/consuming-kestrel-web.md` § Deleting what is used. Upgrade rule: none, by hand.
- Overrides of these pipelines need the steps of the new handling of what is in use (feature `references`):
  - Each that trashes, restores or deletes files (`trashMedia`, `trashMediaFolder`, `restoreMedia`, `purgeMedia`, `purgeMediaItem`,
    `emptyMediaTrash`, `purgeExpiredMedia`, `deleteMedia`, `deleteMediaFolder`): `references.recheck:media` behind the `images.*` step.
    Without it the start stops with `preset/override-drops-write-companion`.
  - `restorePageRevision` and `restore<Name>Revision`: `references.check:<name>?origin=revision` and, for a collection with addresses,
    `site.indexPath:<name>?origin=revision`. With the bare `references.check:<name>` the start stops with
    `preset/override-drops-guard`, which names the argument.
  - `purgeExpiredMedia`: without `references.dropReferenced:media`. An override that keeps the step starts, and used files stay in the
    trash past `media.trashRetentionDays`. Nothing reports it.

  Upgrade rule: `preset/problem` reports what the start would stop with; the rest by hand.
- Data files (`/_data`) hold the text of a link in rich text whose target is not published, instead of
  `<a href="#" data-kestrel-broken="…">`. `<KestrelRichtext>` does the same with every text, so a block no longer calls `stripBrokenPageLinks()`,
  which stays. Upgrade rule: none, by hand.

- **A page shows only the values of its own language.** A field without a value in a published translation stays empty on
  its page, in the static export, the search files, the sitemap and `llms.txt`, where 3.x showed the value of the default
  language; the entries of mounted collections alike. **A translation without SEO details of its own, whose default
  language is hidden from search engines, was hidden with it and is open to them after the update:** switch on "Hide from
  search engines" in the translation before. No option brings the old behaviour back for pages: `fallback=true` in
  `site.resolve`, `site.resolveLinks`, `site.route`, `content.get` or `content.list` of a page or a mounted collection,
  where visitors reach it, in an override, a patch or a pipeline of your own,
  and `fallback: true` of a `delivery-static` entry stop the start with `preset/page-fallback`. Fix: remove it. Links, the
  language switcher and `untranslatedPages` work as before, and so do `fallback` of a data file and `singlesWithFallback`.
  See "3.x → 4.0" in `docs/consuming-kestrel-web.md`.
  Upgrade rule: `kestrel upgrade data` names the translations (`data/inherited-noindex`, `data/inherited-values`), and
  `preset/problem` the steps.
- The admin matches `regexp` conditions with the engine the server checks with, which reads a `u` pattern as the
  language standard defines it, not as the browser's engine does. A form with such a condition shows its fields only once
  that engine is loaded. Upgrade rule: none.
- A block component receives only the stored values named exactly like one of its props. A site whose blocks relied on
  other keys falling through to the root element or `$attrs` (possible with a content schema of its own that leaves
  `props` open) no longer gets them. Fix: declare each such value as a prop of the block, for example `title: String`.
  A stored key in the hyphenated spelling of a prop no longer fills it: on 3.0.1 `body-text` filled the prop
  `bodyText`. Fix: rename the stored key to the name of the prop, in a migration. `kestrel upgrade data` does not find
  such a key in a content schema that leaves `props` open.
  Upgrade rule: none.
- The admin list of a collection (`listAll<Name>`) reads with `content.list:<name>?filter=id`, so that it answers the
  entries of given ids (`GET /admin/<name>?id[in]=a,b`). A `patches` entry that is anchored on `content.list:<name>` in
  this pipeline stops the start with `preset/patch`. Fix: name `content.list:<name>?filter=id` as its anchor. An
  override of `listAll<Name>` keeps working; without `?filter=id` in it, the admin leaves such an entry unnamed and does
  not say that it was not found. Fix: add `?filter=id` to its `content.list` step. A request of your own to
  `GET /admin/<name>` that carries `?id=` was answered with every entry before; it is now filtered by it, or answered
  400 for a value that is no list of ids.
  Upgrade rule: none.
- Control characters in a text, such as U+0007, are stored as typed, in media texts too, which refused them before.
  U+0000 and a surrogate without its partner are removed from every text, and the answer names each in `_corrected`.
  A media text may now hold a character such as U+0007, which XML does not allow: a feed or sitemap of your own that
  writes these texts passes them through `withoutControlCharacters` from
  `@michaelthielemann/kestrel-contracts/helpers/text-characters`.
  Upgrade rule: `kestrel upgrade data` lists the stored ones as `data/unstorable-characters`; a text cut at U+0000 can be
  restored by hand from that list before the first save.
- A restore brings back what the blocks and fields of the site no longer declare: a restore from the trash and the restore
  of a version keep these parts, and the answer names them. The preset runs the schema steps of a revision restore with
  `?origin=revision`; an override of `restore<Name>Revision` that writes them without it is refused for such a version and
  named at the start (`undeclared-in-version`). Fix: add `?origin=revision` to its `validate.check` and
  `validate.sanitize` steps.
  Upgrade rule: none.
- Every single collection and the settings have two reads, `get<Name>` for visitors and the new `getAny<Name>`
  (`GET /admin/<name>`, `getAnySettings` on `GET /admin/settings`), which the admin and an export load the stored document
  from. Before, only a single with a workflow had it, and it asked for `<name>.manage`. What changes for a site:
  - `getAny<Name>` asks for `<name>.write`. A role with `<name>.write` on a single with a workflow therefore reads and edits
    its unpublished state without `<name>.manage`. A role with `<name>.manage` and without `<name>.write` gets the public
    version, view only, and nothing while it is not published. Fix: grant `<name>.write` to a role that has to see it.
  - `getAny<Name>` ends with `authz.fields:<name>?shape=item`, so a field grant of a role cuts it too.
  - `get<Name>` of a single edited as blocks without a workflow leaves hidden blocks out like every other public read, and
    its editors can hide blocks. The note `preset/hidden-blocks-shared-read` is gone.
  - An override of `getSettings` or `get<Name>` no longer changes what the editor loads. One that adds a step of its own
    without an override of `getAny<Name>` is named at the start (`preset/editor-read-not-overridden`). Fix: override
    `getAny<Name>` as well, without the step when it is meant for visitors only.
  - A pipeline, a route or a collection of your own may not take the names `getAny<Name>` and `GET /admin/<name>`.
  Upgrade rule: none, by hand.
- A field grant of a role (`roles.fields`) holds for writing and for every answer an editor gets. Before, it cut the public
  reads only: a role could change a field it does not see, saving a single collection emptied such a field, and a save, a
  version or the trash showed it. Sites without `roles.fields` have the new steps in their pipelines and no other change.
  What changes for the others:
  - Every pipeline of the preset that changes or shows an entry, a file or an account runs `authz.keepFields:<resource>`
    behind `authz.require:…`, and one that answers it ends with `authz.fields:<resource>?shape=…`. A field the role does not
    see keeps its stored value, and a request that names one, even with `null`, is answered 400 with the reason `kept-field`.
  - The server does not start when such a role reaches an override or a pipeline of your own that lacks a step it needs. Fix:
    add the step the message names.
  - A grant also cuts what the server says about an entry. Fix: name `updatedAt`, without which the role cannot save, the
    status field, `_translations`, `_locales`, `_corrected` and the others listed in "What a role sees and changes" (§4 in
    `docs/consuming-kestrel-web.md`), and for `media` at least `contentType` and `folder`.
  - A role sees what visitors see. Fix for a field it must not see: leave it out of `anonymousFields.<resource>` too.
  - The role creates no entry with a required field it does not see, publishes nothing without the status field, and exports
    no collection it sees in part (`withheld-fields`).
  - `GET /api/admin/schema` leaves out what the caller does not see and marks such a collection with `partial: true`; `mediaFields`
    and `userFields` name what it sees of a file and an account.
  - `bytes` of `RevisionSummary` and `Revision` in `#kestrel-admin/types/api` is optional: a version seen in part has none.
  - `definePreset()` starts with a grant for a collection whose reads are excluded in it alone, since its other pipelines cut the
    collection as well. The grant has no effect there.
  Upgrade rule: none, by hand.
- Visitors no longer get what the blocks and fields of the site no longer declare: a block whose type is gone, and the value of
  a field or a slot that is gone, in every public read, on the page, in its payload, in the static export, in the search index
  and in `llms-full.txt`. Before, the value of a removed prop reached the page as an attribute of its block, and a block of a
  removed type as an empty element with its name. The editor, versions and exports keep the parts. What changes for a site:
  - `definePreset()` puts `content.dropUndeclared:<collection>` into the public reads of every collection with a `json` field,
    the settings included. It warns with `preset/undeclared-content-delivered` about a public read an override leaves without
    it, and throws `preset/undeclared-content-editor-read` for a read the editor loads from that runs it.
  - A pipeline of your own that reads such a collection for visitors delivers these parts until it has the step. Fix: add it
    behind `site.omitHiddenBlocks` and before `site.resolveLinks`.
  - A frontend that reads a prop its block does not declare no longer gets it. Fix: declare the prop.
  - Declare the block or the field again and the content is back, in an entry nobody has saved since. A save with another body
    asks and then deletes these parts.
  - Pages exported before the update hold the parts until they are rendered again, which a new build does for every page.
  Upgrade rule: none, by hand.
- `GET /api/admin/schema` no longer has the top-level `homeSlug`. Each collection with a start page has
  `startPage: { field, slug }`, read from its `site-default` route. In every other collection, and below a parent page,
  an empty address is no longer saved as `home`: it is an empty field, which a stored draft may leave out and which
  the admin asks for when the entry is created and before it goes live, where the content model requires it.
  Upgrade rule: none; an entry outside the pages that was saved without an address has the address `home`, which the
  editor now shows as such.
- A page is shown without a stored text in HTML that has more than 512 elements inside each other, more than 1,000 `<iframe>`
  elements and pieces of text directly in them, or formatting around so many paragraphs that more than 20,000 elements of it are
  open at their starts, added up. Before, the text was shown. The rest of its block and of the page stays, the static export
  refuses the page and keeps its previous file, and the editor and System → Delivery name the block, the field, the
  cause and the fix. A write has refused such a text since kestrel 7, so only an entry stored before can hold one. Fix: change each
  text before the update; rendering the page again does not help. Upgrade rule: `kestrel upgrade data` lists the texts as
  `data/deep-html`. See "When a block cannot render" in `docs/consuming-kestrel-web.md`.
- The build refuses a `regexp` condition on a required block prop or repeater row field that the server's engine, RE2,
  cannot check, and the server does not start with one on a required row field of a repeater in `collectionsUi`
  `fieldOverrides`: look-ahead, look-behind, a back-reference, more than 1000 repetitions, half of a surrogate pair, or a
  `\p{…}` name other than a general category, `Script=…` with the long name, `Any` and `ASCII`. The message names the
  block, the field and the cause. Every other pattern keeps its meaning, and conditions of optional fields are not
  affected. Fix: write the condition without the construct (a negative look-ahead becomes `not`), or make the field
  optional. Upgrade rule: `blocks/condition`, by hand.
- The server checks the lower bounds, whole numbers and decimal places a field declares, in blocks and in collections. Before,
  the admin alone checked `minLength` and whole numbers, so a write through the API could store anything. Nothing checked
  `decimals` or the `min` of a repeater, so an entry saved in the admin can be outside them as well. What changes for a site:
  - A number field takes whole numbers only, unless it declares `integer: false` or `decimals`. This also goes for a
    `number` field of the model without any options. Fix: `decimals: 2`, or `integer: false`, in `numberField()` or in
    `fieldOverrides.<field>.options`.
  - `decimals` limits the decimal places. A number with more is refused, never rounded. The preset serves it as
    `x-kestrel-decimals`, which needs kestrel 7.
  - `minLength` of a text and `min` of a repeater, a media field, a multiple choice and a relation with `many` are
    refused below the bound. An empty text or list passes; `required` decides about it.
  - A field of a type of your own that `collectionsUi` shows as `text`, `number` or `repeater`, and a `slug`, `json`,
    `enum`, `date` or `richtext` field shown as `text`, is held to the bounds given there, and a field of a type of your own
    to the schema of its type as before. Rich text shown as `text` is counted as the admin counts it there: the stored
    HTML, tags included.
  - A required cell of a repeater that shows a `json` field of a type of your own has to be filled in live content, as in
    every other repeater; rows stay open for members the form does not show. `kestrel upgrade data` lists the entries as
    `data/required-gaps`.
  - Options that exclude each other stop the start (`preset/field-bounds-conflict`) or the build of the block: `min` above
    `max`, `minLength` above `maxLength`, `integer: true` with `decimals` above 0, `decimals` that is no whole number from 0
    to 100. Fix: correct the option the message names.
  - An entry of `kestrel-validate-jsonschema` written by hand needs the derived schema of every number field, of every field
    stored as `richtext` and of every field shown as a repeater, or the start stops with `preset/field-bounds-schema`. Fix:
    take the schemas from `presetSchemas()`.
  - An override of a pipeline that writes entries, such as `createPage` or `updatePage`, needs the new step
    `validate.check:<collection>.<field>` for every number field, every field stored as `richtext`, every field shown as a
    repeater, every field with a lower bound and every `slug`, `json`, `enum` or `date` field shown as `text` with
    `minLength` or `maxLength`, or the start stops with `preset/override-drops-guard`. Fix: add each step
    the message names, as in the list `kestrel explain <pipeline>` prints without the override.
  A save, a restore of a version, a working copy, an import and a copy are refused naming the field; the trash gives an entry
  back as it was stored. Upgrade rule: `kestrel upgrade data` lists the stored values as `data/field-bounds` and
  `data/block-body`. Run it and correct them before the update: a migration that writes such a value stops the start, one that writes
  only other fields of the document passes.
- The server takes only the `choices` of a choice in a collection, a `text` or `json` field `collectionsUi` shows as `choice`,
  with or without `multiple`, `min` and `max`, as it does in a block and a row; `null` stands for none, and an empty text is
  no choice. Before, any text, number or removed choice was stored. A field of a declared type shown as `choice` is held to the
  choices and to the schema of its type, which must not hold a `$ref` there. A save, an import and the restore of a version that carry
  another value are refused naming the field. The trash gives an entry back with a removed choice, also in a block or a row,
  and the answer names each in `_unoffered`, from which the admin names the fields. An API call is judged by the fields it
  carries, so one with the title alone passes; a `PUT` of a single collection clears a field it leaves out. In the
  admin the save of a working copy and of a single collection carries every field and is refused until such a value is taken
  out. An override of a pipeline that writes entries needs the new step `validate.check:<collection>.<field>` for each such
  field, or the start stops with `preset/override-drops-guard`, and an entry of `kestrel-validate-jsonschema` written by hand
  needs the derived schema (`preset/field-bounds-schema`). Fix: add the step the message names, take the schemas from
  `presetSchemas()`. Upgrade rule: `kestrel upgrade data` lists the stored values as `data/field-bounds`; correct them before
  the update.
- A row of a collection's repeater, a `json` field the admin shows as `repeater`, is judged like a row in a block, at any
  depth: each field takes only values of its type and within its bounds, and a member that no field declares is refused.
  Before, the server checked only the files and entries in it, and the bounds of its fields stayed with the admin. A field of
  a declared type is held to the schema of the type, which must not hold a `$ref` there, also when it marks no references. A
  `zoneField` in a row that names no time zone field of the row stops the start. Fix: rename or drop the member in the stored
  rows with a migration, write the part in place of the `$ref`. Upgrade rule: `kestrel upgrade data` lists the rows as
  `data/field-bounds`, per field, with what is broken.
- Rich text in such a row is sanitized when it is saved, and a link there takes only an address that starts with `http:`,
  `https:`, `mailto:`, `tel:`, `/`, `#` or `?`, also when a version or an entry from the trash is restored. An override of a
  write pipeline is refused with `preset/override-drops-guard` until it runs the new `validate.sanitize:<collection>.<field>`
  step. Fix: add the step the message names. Upgrade rules: `kestrel upgrade data` lists rows with a refused address as
  `data/link-target`, and texts whose markup the next save removes as `data/unclean-html`.
- The bounds `collectionsUi` declares for `settings.navigation` and `redirects.rules`, also for the fields of their rows, reach the
  server, which checks them beside the schema of the layer or the file of your own. Before, only the admin did. Upgrade rule:
  `kestrel upgrade data` lists stored lists outside them as `data/field-bounds`.
- With the `references` feature a save of the settings or of a single collection of your own, and the import of a transfer
  file, check the `ref` fields as a save of an entry does: a value that is the id of no document is refused with
  `DANGLING_REF`, and a media file of a type the field does not accept with `MEDIA_TYPE_NOT_ACCEPTED`, also in a list, a
  row or a `json` field shown as media, each naming the field. Before, any text was stored there. A value the field
  holds already is kept, also when its target was deleted meanwhile. The editor lists the place above the form
  with a link that leads there; for a field that `editorOwned` keeps out of the form it says so and offers to take the
  file or entry out. An override of `setSettings` or `set<Name>` needs the new step
  `references.check:settings` or `references.check:<name>` where the content is written, or the start stops with
  `preset/override-drops-guard`. Fix: add the step the message names. Upgrade rule: `kestrel upgrade data` lists stored
  values that are no id as `data/not-a-reference`, files and entries that do not exist as `data/missing-reference` and
  files of another type as `data/media-type`.
- The preset refuses at start `fieldOverrides` settings of a collection field that never worked: `relation.many: true`
  on a `ref` to a collection (`preset/relation-many`, a collection field stores one id), and `type: "relation"` on a
  field that is no such `ref` (`preset/relation-without-reference`; `preset/relation-without-target` for a `ref` without
  `to`). `relation` settings on a field that is no such `ref` and not shown as a relation have no effect, and the preset
  warns with `preset/relation-settings-unused`. The type of `fieldOverrides` allows
  `relation.many: false` only. A thrown preset error that has a fix names it on a `hint:` line. Fix: remove `many`;
  declare the field as a `ref` to the target, or remove `type` and `relation` from the override. Lists stay possible
  in block props and repeater rows. Upgrade rule: none, by hand.
- 138 admin strings that the admin no longer showed anywhere are removed: `combobox.toggle_options`, `common.help`,
  `dash.mode.collection`, `deadRefs.blockBadge`, `deadRefs.fieldNote`, `deadRefs.listWarning`, `editor.editRecord`,
  `editor.fixBlockContent`, `editor.publishDraft`, `editor.publishFailed`, `editor.publishNotGenerated`,
  `editor.quarantined.desc`, `editor.quarantined.title`, `editorStatus.live.liveS3`, `editorStatus.live.notBuilt`,
  `editorStatus.live.notPublished`, `editorStatus.live.outdated`, `editorStatus.live.pending`,
  `editorStatus.word.generating`, `editorStatus.word.notBuilt`, `editorStatus.word.notPublished`,
  `editorStatus.word.outdated`, `field.linkPicker.loadError`, `field.media.move_earlier`, `field.media.move_later`,
  `field.media.moved`, `field.media.replace`, `field.media.select`, `filter.bool.false`, `filter.bool.true`,
  `filter.op.contains`, `filter.op.eq`, `filter.op.gt`, `filter.op.gte`, `filter.op.lt`, `filter.op.lte`,
  `filter.op.ne`, `filter.op.notContains`, `filter.opDate.gt`, `filter.opDate.gte`, `filter.opDate.lt`,
  `filter.opDate.lte`, `filter.operator`, `gallery.lede.after`, `gallery.lede.before`, `gallery.title`,
  `history.label`, `insights.configFilterPlaceholder`, `insights.secretBadge`, `list.actionConfirm`,
  `list.actionDone`, `list.col.createdAt`, `list.col.id`, `list.columns`, `list.columnsReset`, `list.createLocale`,
  `list.deadRefs`, `list.editLocale`, `list.filterPlaceholder`, `list.noFilters`, `list.noMatch.desc`,
  `list.noMatch.title`, `list.opFailed`, `list.quarantined`, `list.refCheckFailed`, `list.removeFilter`,
  `list.translations`, `localeBar.copyInto`, `media.clear`, `media.clipboardCopied`, `media.clipboardCut`,
  `media.clipboardItem`, `media.clipboardItems`, `media.conflictFileExists`, `media.conflictFolderExists`,
  `media.conflictTitleCopy`, `media.conflictTitleMove`, `media.conflicts.applyAll`, `media.conflicts.newName`,
  `media.conflicts.overwrite`, `media.conflicts.overwriteAll`, `media.conflicts.rename`, `media.conflicts.renameAll`,
  `media.conflicts.skip`, `media.conflicts.skipAll`, `media.conflicts.title`, `media.error.load`,
  `media.error.relocate`, `media.error.relocateConflict`, `media.keepBoth`, `media.loadMore`, `media.menu.copy`,
  `media.menu.cut`, `media.menu.paste`, `media.menu.pasteInto`, `media.pasteHere`, `media.skip`, `media.truncated`,
  `media.upload.signInNewTab`, `media.usageWarning`, `mediaViewer.aiNote`, `mediaViewer.aiNoteHint`,
  `mediaViewer.aiSourceType.algorithmicallyEnhanced`, `mediaViewer.aiSourceType.compositeWithTrainedAlgorithmicMedia`,
  `mediaViewer.aiSourceType.trainedAlgorithmicMedia`, `mediaViewer.aiSourceTypeHint`, `mediaViewer.aiSourceTypeLabel`,
  `pageSettings.slugAuto`, `pageSettings.slugHint`, `pageSettings.slugLabel`, `pageSettings.statusDraft`,
  `pageSettings.statusHint`, `pageSettings.statusLabel`, `pageSettings.statusPublished`, `preview.label`,
  `refs.colReason`, `refs.conflictAfterPrecheck`, `refs.lede`, `refs.reason.missing`, `refs.reason.unpublished`,
  `richtext.alignCenter`, `richtext.alignLeft`, `richtext.alignRight`, `richtext.justify`, `richtext.redo`,
  `richtext.undo`, `seo.author`, `seo.authorHint`, `seo.keywords`, `seo.keywordsHint`, `seo.publishedDate`,
  `seo.publishedDateHint`, `seo.socialImage`, `seo.socialImageHint`, `tree.empty`, `users.changePassword`,
  `users.roleAdd` and `users.roleName`. A text of your own for one of them is not used any more. Upgrade rule: none,
  by hand; delete the override.
- The admin strings `error.withHint` and `media.upload.sessionExpiredHelp` are removed, and the step that follows a
  failure is a string of its own, shown after "Fix:": `editor.fixPageFields.fix`, `editor.retryable.fix`,
  `login.tooMany.fix`, `users.reassignUnusable.fix`, `error.sessionExpired.fix` and the other keys ending in `.fix`.
  `editor.retryable` now names only that the service is unavailable, and `editor.retryableIn` is only the step. A text
  of your own for a removed key is not shown any more, and one for a key that lost its instruction shows it twice.
  Upgrade rule: none, by hand; delete or shorten the override.
- Menus of `KestrelUiMenu` and `KestrelUiActionMenu` show entries with `danger` last, behind one rule, also the menus a
  site adds itself. Upgrade rule: none, by hand.
- The admin string `editor.translationOf` is removed: the editor's heading names the language of a borrowed title with a
  badge instead of the note "Translation of …". Upgrade rule: none, by hand; delete the override.
- The admin strings `seo.descriptionPlaceholder` and `richtext.linkUrl` are removed: the empty meta description shows
  the website description or nothing, and the address field of a rich text link carries the visible label
  `richtext.linkTarget`. A text of your own for a removed key is not shown any more. Upgrade rule: none, by hand;
  delete the override.
- The number beside "System" in the rail counts something else: in how many areas of the system page something has to
  be done (events, static delivery, images, replication, content migrations), not how many events failed. The tooltip
  and the screen reader text name the areas, and the affected tab carries a mark. The admin strings
  `nav.systemDead_one` and `nav.systemDead_other` are removed; `nav.systemAttention` (`{areas}`),
  `system.tabAttention`, `migrations.dashPending_one` and `migrations.dashPending_other` are new. The overview also
  names pending content migrations. `useDeadLetterCount` and `clearDeadLetterCount` are replaced by
  `useSystemAttention` and `clearSystemAttention`; a tab of `KestrelUiTabList` takes an optional `mark` and `markTone`, a counter `KestrelUiBadge` the tone `warning`. `poll` of `useSystemAttention` defaults to `false`, unlike that of `useDeadLetterCount`. Upgrade rule:
  none, by hand.
- With a filesystem blobstore the preset names the prefixes of the replica and the transfer files in the
  `privatePrefixes` of the store, so their new files and directories are for the owner only (`0600`, `0700`; the group
  too where the directory above lets it write), and the backend creates new database files the same way. Pages, media
  and variants are unchanged, existing files too. A program of another user that reads them has to run as the user of
  the service. `definePreset()` warns with `preset/private-prefix-readable` for a private prefix the store does not
  name, such as the `key` of a `backup-blobstore` entry you add yourself. A private prefix that overlaps the public
  tree, the media files or their variants now refuses the start (`preset/private-prefix-public`,
  `preset/private-prefix-media`). See `docs/deployment.md` § Who can read the
  files, also for the command that closes existing files. Upgrade rule: none, by hand.
- The cron triggers are read in the site time zone (`public.kestrelTimeZone`) where one is set, no longer in the time
  zone of the server: on a server in UTC the nightly runs and your own schedules move by the difference. A time in the
  hour that zone skips for daylight saving time does not run that day, a time in the repeated hour runs twice. A
  `cron: { timezone }` in `kestrel.config.ts` wins. All daily runs of the preset lie between 04:00 and 04:59, an hour
  no time zone skips or repeats (several change their clocks at 03:00): `checkLinks` 04:00, `scanReferences` 04:05,
  `pruneRevisions` 04:15, `pruneInbox` 04:20, `reconcileMedia` 04:30, `syncPublicMedia` and `pruneAudit` 04:45,
  `purgeExpiredMedia` 04:50, `purgeExpiredTrash` 04:55, `purgeEvents` 04:58. The triggers view of the system area names the zone (text keys `insights.cronZone`,
  `insights.cronServerZone`). Upgrade rule: `config/cron-time-zone`
- Insights → Live has no table of rate-limit buckets any more: the insights module of kestrel does not report them. The
  type `InsightsRatelimitBucket`, `InsightsStats.ratelimit` and the text keys `insights.rateLimitTitle`,
  `insights.noRateLimitBuckets`, `insights.colKey`, `insights.colRemaining` and `insights.colResetAt` are removed.
  Upgrade rule: none, by hand; delete an override of one of the keys and every import of the type.
- The admin strings `editor.discardConfirm`, `editor.copyOverwriteConfirm`,
  `mediaCrop.discardConfirm`, `mediaDetail.dirtyLeave`, `transfer.upload.leave` and
  `secondFactor.recoveryLeaveConfirm` are removed: each of these questions now has the keys `title`, `text` and
  `confirm` under `ask.changes`, `ask.input`, `ask.duplicate`, `ask.copy`, `ask.crop`, `ask.file`, `ask.upload`, `ask.replace`, `ask.importUpload` or
  `ask.codes`. A text of your own for a removed key is not shown any more. Upgrade rule: none, by hand.
  The question about a changed file and the one about a changed record take their title from
  `ask.changes.titleNamed`.
- The admin strings `users.delete` is removed: closing the dialog with an uncopied enrollment
  code asks the question of `ask.enrollmentCode`, as leaving the page does. A text of your own for a removed key is not
  shown any more. Upgrade rule: none, by hand.
- The admin string `media.trash.expiresNext` is now `trash.expiresNext`; both trashes use it. Fix: move an override to the new key.
  Upgrade rule: none, by hand.
- The admin string `editorStatus.live.unknown` is now `editorStatus.delivery.checking`. Fix: move an override to the new
  key. Upgrade rule: none, by hand.
- The admin strings `media.trash.trashFailed`, `media.trash.purgeFailed` and `media.trash.emptyFailed` are removed:
  the dialog says above its rows that something failed, and each row names the cause, as a delete without a trash does.
  A text of your own for one of them is not shown any more. Upgrade rule: none, by hand; delete the override.
- Insights: the text keys `insights.set` and `insights.notSet` are removed; the configuration of one module shows the
  same status marks as the configuration of all modules, with the keys `insights.config.statusOk`,
  `insights.config.statusDefault`, `insights.config.statusMissing` and `insights.config.statusEmpty`. Upgrade rule:
  none, by hand.
- The admin strings that count chosen entries have one key family: `selection.count`, `selection.countPlural`,
  `selection.countHere` and `selection.countHerePlural` replace `list.selected`, `media.selection.count`,
  `media.selection.countPlural`, `media.selection.countHere`, `media.selection.countHerePlural`, `media.pick.count`,
  `media.pick.countPlural` and `combobox.selected_count`, and every list and picker reads "{n} selected". A text of
  your own for one of the old keys is not shown any more; give it under the new key. An override of
  `combobox.selected_count` took the number as `{count}`; the new keys take it as `{n}`. Upgrade rule: none, by hand.
- `KestrelUiActionMenu` has no `triggerClass` prop and no default slot any more: a button of your own around the three
  dots goes into the `trigger` slot, with its own `class`, `aria-label` and content. With that slot the menu's
  `disabled` and `triggerTabindex` have no effect: set them on your own button. Without the slot the menu draws its own
  button, sized by `size`. Upgrade rule: none, by hand.
- A required field may be empty in a draft and never in live content, at every depth: the fields of a collection, block
  props and the fields of repeater rows. Publishing, saving a live entry, saving a single entry, applying a working
  copy, restoring a version and importing refuse or hold back what has an empty required field; content that is live
  today stays live. A restore from the trash is never refused and answers `_incomplete`; a restored translation whose
  languages share one state keeps that state, its gap included. Emptying a field without languages that another language
  shows live is refused, from a draft too. A new entry still needs every required field of its collection. The preset
  sets `rejectNullRequired: false` for `content-default`, so a draft takes `null` in a required field without languages.
  A client that expected 400 for that now gets the save, and whoever reads drafts can meet `null` in such a field; to
  keep the refusal, set `config: { rejectNullRequired: true }` on the `content-default` entry. A module list written by
  hand sets `rejectNullRequired: false` there itself, which the preset otherwise reports as
  `preset/content-null-required`. The preset also gives `migrations-default` the `liveWhen` of every collection, so a
  content migration that would leave a required place of live content empty fails; a list written by hand adds it, or
  the preset reports `preset/migrations-live-when` with the value. The generated page-body schema
  no longer refuses a missing or `null` required prop, so a draft with one is saved and a block in the preview of a
  draft can get an empty required prop. Upgrade rule: `data/required-gaps`.
- A pipeline override that writes a document needs `content.complete` before the write; the preset reports
  `preset/live-write-not-judged` without it. `setRedirects` writes inside an atomic group, which an override keeps.
  A module list written by hand needs the row schema of every repeater with a required row field, which the preset
  otherwise reports as `preset/field-bounds-schema`. A pipeline of your own that writes a document, for example in place
  of an excluded one, needs the step too: add `content.complete:<collection>?<field>=<live>&initial=<draft>` directly
  before the write, in its atomic group; without it the server warns at boot. A required repeater row field with a
  `condition` the schema cannot state now stops the start: use a condition it can state, or make the field optional.
  Upgrade rule: `preset/problem`.
- The static export refuses a page whose server render left something out: a block that threw, a block type without a
  component in `app/blocks/`, a media item, the data file of a collection or the site settings that could not be
  loaded, data of a collection the site does not publish, or a hook of the head (`entries:*`, `tags:*`, `ssr:*`), one
  of your own included, that threw. The exported file stays as it was, a page never exported is not written, the delivery status turns to failed and the render is repeated by the rules of
  `delivery-static`; a deployment that repairs the block renders every such page again. Before, the page went live with
  a gap over the previous file and its status said live. There is no switch. The way out for a hook of the head is to
  catch the error inside the hook. The ways out for a block are to fix it, to hide or remove it on the page, to let it
  handle its own error in `setup` or through the `error` of `useFetch()` (`errorComponent`, `<NuxtErrorBoundary>` and
  `onErrorCaptured()` do not help, see "When a block cannot render" in `docs/consuming-kestrel-web.md`), and for a
  block type the site gives up to keep its component with `defineBlock({ offered: false })` or to remove the stored blocks
  by a migration. `offered` only takes the type out of the "Add block" dialog of the admin; the server keeps accepting it.
  A page rendered on request still answers `200` without the part. Upgrade rule: none, by hand.
- In a production build a page learns only the status of an error and its standard text. The `error` of
  `useFetch()` and `useAsyncData()` has no `data`, no `cause`, no `message` and no `statusMessage` of its own, during
  the server render and after hydration, and an error a page render ends in reaches the error page (`error.vue`), the
  status line and a JSON answer in the same form, whether a page, a layout, a getter of `useHead()` or a `render:*` hook
  throws it, a hook a server plugin of the project registered included; `data.requestId` stays there. Before, the exported page, the page data, the search index and
  `llms-full.txt` could hold the message with the address asked, its query and `data`. The server log has the whole
  error. The way out for a text that depends on more than the status: decide it inside the read, in a `try`/`catch` of
  the `useAsyncData()` handler, and hand it over in the data or in `useState()`, see "What the browser learns of an
  error" in `docs/consuming-kestrel-web.md`. Upgrade rule: none, by hand.
- A visitor receives of a media item's `provenance` only `origin`, and of its `textOrigin` only the `kind` of each
  text. The tool and the model behind a file or a text no longer reach the media routes for visitors, the page data or
  the exported pages; signed-in editors see them as before. A project that wants them public names them in
  `roles.anonymousFields.media` (`provenance`, `textOrigin`), which concerns the media routes only: `toPublicMedia()`
  and the data files keep `origin` and `kind`. `PublicMediaItem` is typed accordingly. A grant of your own that names
  `textOrigin` whole keeps working. Upgrade rule: none, the grant comes from the preset; **Publish all** writes the
  exported pages again.
- The Node server answers `/_data/` itself, like `/_search/`, so no page and no route of your own can be served there.
  Pages and redirects are refused below `/_data` once `shared/data.ts` names a collection. Upgrade rule: none, by hand.
- The referrer routes (`GET /api/admin/references/to/<collection>` and `.../:id`, for `pages`, `media` and every
  generic multi collection) answer `{ referrers, refusals? }` instead of the list or the map by id itself, and each
  referrer has `fields`, a list, instead of `field`. The `details.referrers` of a refused delete carry `fields` too. A
  client of these routes reads `referrers` and `fields`, and a step of your own that reads the referrer step's
  `ctx.result` as the list or the map by id reads `ctx.result.referrers`. An override of a referrer pipeline stays as
  written: without `?deletedBy=` on its referrer step, and `site.refusals` after it for `pages` and mounted
  collections, its answer carries no `refusals` and the delete dialog no longer blocks. Upgrade rule: none, by hand.
- With the `delivery` feature, `definePreset()` refuses a hand-written `delivery-static` type
  (`preset/delivery-live-differs`) or `site-default` route (`preset/route-live-state-differs`) of a collection without a
  workflow definition that takes another state as live than `collectionsUi` declares. A route without `liveWhen` counts
  where the declared state is not `published` of `status`. Upgrade rule: `preset/problem`.
- `kestrel-renderer-nuxt` provides `renderer@2` of Kestrel 7 instead of `renderer@1`: a page that answers with a
  redirect or with 410 is reported as not shown at its address, not as a failed render. A renderer of your own needs a
  release of its own. Upgrade rule: `contracts/renderer-v2` (Kestrel).
- With the `redirects` and `delivery` features, `setRedirects` and `removeAutoRedirect` emit an
  event and end with `events.relay`, with or without `audit`. An override of one of them adds
  `events.emit:redirects.updated` or `events.emit:redirects.autoRemoved`
  followed by `events.relay`; `definePreset()` refuses one that drops either (`preset/override-drops-watched-emit`,
  which names the event, and `preset/override-drops-relay`). Upgrade rule:
  `preset/problem`.
- `pathsMovedRedirects` no longer writes `redirects.json`: it is `redirects.recordMoves`, `redirects.requestRefresh`, and
  the new pipeline `refreshRedirects` writes the file, on the event `redirects.stale` and every five minutes. With
  `eventsQueue` one write follows all pages moved within a second, about a second later in an idle queue and up to five
  minutes later behind a backlog; a rule saved in the admin and a removed automatic redirect are in the file when the
  save is answered. Without `delivery`, an override of `pathsMovedRedirects` with `redirects.export` goes on writing the
  file once per moved page; take the new steps for the bundled export. With `delivery` it stops the start, see the next
  entry. A `patches` entry for `pathsMovedRedirects` with the anchor
  `redirects.export` stops the start with `preset/patch`: give it `pipeline: "refreshRedirects"`. A `delayMs` written by
  hand needs `refreshRedirects: 1000`, as `delaysFor(features)` answers it (`preset/index-export-delays`). See
  `docs/consuming-kestrel-web.md` §11.
  Upgrade rule: `preset/problem` for the anchor and the delay, `preset/override-drift` for the override.
- With `redirects` and `delivery`, a pipeline of your own that lists the redirects needs `delivery.deliveredPaths` in front
  of `redirects.export`, `redirects.skipCurrent`, `redirects.render` and `redirects.listAuto`, or Kestrel refuses to
  start and names the pipeline: an override of `setRedirects`, `listAutoRedirects`, `removeAutoRedirect`,
  `renderRedirects`, `publishAllPages` or `pathsMovedRedirects` that has one of these steps, a `patches` entry that
  adds one, and a pipeline of the project.
  `presetModuleConfig()` sets `waitForDelivery: true` for `redirects-default`, so that the redirect of a moved page is
  published once the page is delivered at its new address. A module list written by hand sets it too, or the redirect is
  published at the move as before, with the warning `redirects-before-delivery` at the start. Triggers written by hand
  need `{ event: "delivery.pathsChanged", pipeline: "refreshRedirects" }`, or Kestrel refuses to start. See
  `docs/consuming-kestrel-web.md` §11. Upgrade rule: `preset/override-drift` for the overrides,
  `redirects/before-delivery` (Kestrel) for the module list.
- `update.localBoot` of the environment is required for `kestrel update prepare` and `kestrel update deploy`, since
  Kestrel 7: both start the built site through it on a throw-away copy of the data to check what is stored against what
  the release declares, and refuse with exit 2 naming the setting without it. The server writes the warnings of its boot
  into the file the variable `KESTREL_BOOT_REPORT` names, which the update sets itself. Add the block shown in
  `docs/deployment.md` to every environment of `kestrel.environments.json` that has none; the project from
  `create-kestrel` mentions it in its README. Upgrade rule: none, by hand.
- In a local start (`KESTREL_LOCAL_START`) the layer's server passes `localStart` to `boot()`, so the modules leave
  stores shared with the deployed app alone: the database is neither restored from the replica nor replicated into it,
  no backup is read or written, and the replication page shows the note `local-start`. A local start that replicates or
  backs up and finds no database file stops with `local-start-without-database`. Upgrade rule: none.
- The replication page words the note `superseded-generation` of Kestrel 7, with the other generation, how long it is
  kept and how to restore it, and says what the note `other-writer` means for the stored data. For the note
  `restore-elsewhere` it says which server to stop. "Snapshot now" asks before it writes when the backup holds a newer
  generation than this server's, from another server or a restore that waits, names its time, and asks again when the
  server refuses the snapshot because a newer one came (`NEWER_GENERATION`). Upgrade rule: none.
- A collection cannot be named `content_model` since Kestrel 7: `content-default` stores the declared content model in
  the persistence collection of that name and fails the start for a type that takes it. Rename the collection, and move
  its stored documents to the new one, before the update. Upgrade rule: none, by hand.
- The layer follows `persistence@2` of Kestrel 7: `persistence@1` is gone, its contract file is
  `@michaelthielemann/kestrel-contracts/persistence2` (the export is still `PERSISTENCE`), and `findMany` counts only
  with `withTotal: true`, so a page has no `total` otherwise. A module of your own that requires or optionally uses
  `persistence@1` fails the start with a message that names the `persistence@2` provider; rebuild it against
  `@michaelthielemann/kestrel-contracts` 7, change its import to `persistence2` and pass `withTotal: true` where it
  reads `total`. The stored data is unchanged and the new indexes are built once, at the first start. Upgrade rule:
  `contracts/persistence-v2` (Kestrel, error, manual) for a module of your own whose `use` is a path or a package.
- The instance lock of the database file is held by the operating system, since Kestrel 7: `kestrel.db.instance-lock`
  with its holder record `kestrel.db.instance-lock.info` replaces the heartbeat file `kestrel.db.instance`. A crash,
  a power loss, a hard reset and a container restarted on a persistent volume leave nothing to wait for, so the next
  start takes the lock at once; the 60 s wait after such a stop, and with it the advice to retry the restart for longer
  than the lock's TTL, is gone. The lock needs a local disk. The boot banner of `instance-locked` says what each refusal
  asks for, including a heartbeat lock file of a Kestrel 6 process that still runs. The replication note code
  `lock-heartbeat-failed` of `GET /admin/replication/status` is `lock-check-failed`, with the admin strings
  `replication.notes.lock-check-failed`. Copy and backup scripts that leave `kestrel.db.instance*` out of a copy keep
  working. Upgrade rule: none, by hand.
- A `replication` feature without a `siteId` stops the start: `definePreset()` reports `preset/replica-site-id-unset`
  as an error, where it only warned, because `kestrel-replication-sqlite` 7 requires the key and has no default. The
  preset takes the value from `replication: { siteId }`, which `envReplication()` reads from `KESTREL_REPLICA_SITE_ID`;
  it is still never derived from the site URL. `create-kestrel` sets `KESTREL_REPLICA_SITE_ID=<project name>-local` in `.env`
  and lists the variable empty in `.env.example`, with a note that it is required. Give every environment its own value, set before its first
  start; the first start writes it into the replica as `replica.json` and takes over a replica that has none. `kestrel-ops` 7 records the
  value in each backup and refuses `kestrel restore` and `kestrel update rollback` into a replica whose `replica.json`
  names another site, so the commands of `docs/deployment.md` install `kestrel-ops@7`. Upgrade rule: `preset/problem`,
  which reports the missing value as `preset/replica-site-id-unset`, and Kestrel's `replication/site-id` for a
  `replication-sqlite` entry of `kestrel.config.*` that you write by hand. In a local start (`KESTREL_LOCAL_START`), as
  `kestrel update prepare` and `kestrel update deploy` run one, `presetModuleConfig()` takes the stand-in `local-start`
  where no `siteId` is passed. That start does not prove the value of the platform: set `KESTREL_REPLICA_SITE_ID` there
  before the deploy. An entry written by hand gets no stand-in; give its value in `update.localBoot.env`.
- The layer requires Kestrel 7: every `@michaelthielemann/kestrel*` dependency is `^7.0.0`, the `kestrel` field declares
  `engine: "^7.0.0"` and plugin API 9. `presetModules()` returns a record keyed by the `use` of each `config.modules`
  entry instead of a list in the order of the entries, and `layerBootInput()`, `boot()` and the upgrade plugin's
  `LoadedProject.input.modules` take that record; `config.modules` alone decides which modules run, a record key no
  entry lists is ignored, and a `use` without a key stops the start with `module-not-loaded`, naming it. A
  `kestrel.modules.ts` that calls `presetModules()` is unaffected; one that exports a list written by hand exports
  `{ "<use>": module }` instead, and a list fails the start with `module-not-loaded`. The check that the module list and
  the config entries are "in the same order" is gone with the order. Upgrade rule: none, by hand.
- The precision `"time"` of `datetimeField()` and of a collection field's `fieldOverrides` option is removed; use
  the new `time` field type (`timeField()`), which stores a time of day as the text `HH:mm` and is independent of
  any zone. The build of a block and the start of the server refuse the removed precision and name the field. A
  block prop is rewritten by the upgrade rule `model/datetime-time-precision`; values already stored in a block are
  converted by the content migration `kestrel-web.block-time-of-day-<collection>` of the layer, in the site time zone
  (see "Content migrations of the layer" in `docs/migrations.md`), which `kestrel upgrade data` reports as a notice
  `data/block-body:<field>:time-of-day:<block>:<prop>`. A collection field needs a new `time` field and a content
  migration by hand.
- `time` and `timeZone` are built-in field type names now, next to `dateRange`: `defineFieldTypes()` refuses a type of
  your own under either name, so the build stops. Upgrade rule: `model/builtin-field-type-name` reports the declaration;
  rename your type, or move its fields to the built-in one.
- `formatFieldDate()` no longer takes the precision `"time"`: its `precision` is `"date"` or `"datetime"`, and a time of
  day is written by the new `formatFieldTime(value, locale, options?)` from the `HH:mm` text of a `timeField`. Upgrade
  rule: none, by hand; a call `formatFieldDate(value, locale, "time")` on a point in time becomes
  `formatFieldDate(value, locale, "datetime", { hour: "2-digit", minute: "2-digit" })`.
- Every content write of the preset requires the stored version. `content.set:`, `content.update:` and
  `content.removeTranslation:` of each pipeline served over HTTP (`update<Name>`, `set<Name>`, `restore<Name>Revision`,
  `delete<Name>Translation`, `setSettings`, `setRedirects`) run as `<step>?expectedUpdatedAt=required`: a request
  without `?expectedUpdatedAt=` is answered `400 VALIDATION` naming `$.expectedUpdatedAt`, one with a stale value
  `409 CONFLICT`. Two editors who open a single document never stored no longer overwrite each other: the admin sends
  `expectedUpdatedAt=0` for it, so the second save meets the conflict path. A bulk publish or take-back sends the
  `updatedAt` each entry was listed with, found by a search on another page too, and an entry saved elsewhere
  meanwhile is named with `list.statusStale` ("Saved elsewhere meanwhile.") and what to do; a
  toast that names one such entry offers "Open entry" (`list.openEntry`) on a row below the message, as every toast
  action now sits. An entry whose listed `updatedAt` is
  unknown is not sent and is named with `list.statusVersionUnknown`. New `definePreset()` option
  `lastWriteWins`, the collections whose writes may go without it; new helper `requirePrecondition()` and constant
  `PRECONDITION_REQUIRED` in `#kestrel/pipelines`; an override that writes without it for a collection not listed
  throws `preset/write-without-precondition`, a name in `lastWriteWins` no pipeline writes `preset/last-write-wins-unknown`.
  New upgrade rule `preset/write-precondition`; `preset/translation-delete-permission` reads the collection of a
  step by the part before `?`. The admin action `bulkSetStatus` gains the required input `updatedAtOf` and the
  input `open`; `apiEach` the option `refuse`, `ToastPort` the optional `warningWithAction`.
- A change of the alternative text, title or description of a file requires the stored version, as a content write
  does. The preset runs `media.expectTexts` before `media.update` in `updateMedia`: `PATCH /media/:id` with one of these
  texts is answered `400 VALIDATION` without `?expectedUpdatedAt=` and `409 CONFLICT` with a stale value. A request
  that only renames or moves the file, or stores its origin, needs none. A script or service of your own sends the
  `updatedAt` of the file as it read it; where the last write may win, list `media` in `lastWriteWins`. An override of
  `updateMedia` without the step throws `preset/write-without-precondition`. A role whose `authz.fields:media` grant
  leaves out `updatedAt` cannot change these texts in the admin any more: the fields are locked and say why; grant the
  field. The admin action `setMediaMeta` gains the required input `expectedUpdatedAt`, `useMediaDetail()` and
  `useMediaViewerState()` the required option `texts`, the latter `opErrorTone` too, and the `save` event of
  `KestrelMediaViewer` the required member `meta.base`. An import keeps a text that somebody typed for an uploaded file
  before the import wrote its own. Upgrade rule: `preset/write-precondition`.
- A change of the focus or a crop of an image requires the stored version, as a change of the texts of a file does. The
  preset runs `images.expectFraming` before `images.setFraming` in `setMediaFraming`: `PUT /media/:id/framing` is
  answered `400 VALIDATION` without `?expectedUpdatedAt=` and `409 CONFLICT` with a stale value. A script or service of
  your own sends the `framing.updatedAt` of the file as it read it, `0` where nothing is stored; where the last write
  may win, list `media` in `lastWriteWins`. An override of `setMediaFraming` without the step throws
  `preset/write-without-precondition`. With `media.replaceOriginals`, `replaceMedia` also runs `images.reframe`, so the
  answer of a replacement carries `framingRefit` where a stored crop no longer fits the new picture, and the admin
  names those crops. A project with its own `replaceMedia` has to add `images.reframe` behind `media.replace`. In the
  crop editor, the focus and each ratio count on their own: what two people changed in different places is saved
  together, the same place is compared picture by picture. `setMediaFraming` (the admin
  action) gains the required input `expectedUpdatedAt`. An import keeps a
  focus or crop that is already stored. The admin loads an original with the version of its file, so a replaced picture
  is not shown from the cache. Upgrade rule: `preset/write-precondition`.
- The broken-links and broken-references reports list only the rows of collections the caller may manage. The preset
  gives `kestrel-links-default` and `kestrel-references-default` `reportVerb: "manage"`, so a role that grants
  `pages.manage` but not `blog.manage` no longer sees the broken links and references of `blog`; a role with `*`, or
  with `<collection>.manage` for each collection, sees them all as before. The pipelines `pageReferrers`,
  `mediaReferrers` and their `Many` variants are not filtered. `definePreset()` warns with `preset/report-verb-unset`
  about a hand-written links or references entry without `reportVerb`. Fix: grant `<collection>.manage` to a
  role that is to see another collection's rows, or set `reportVerb` to another verb through `overrides`; add
  `reportVerb: "manage"` to a hand-written entry. `GET /admin/schema` carries `reports: { links?: true, references?: true }`
  for each report whose module drops rows for the caller: the server asks `authz@1` whether the caller holds the
  module's `reportVerb` on every collection, singles included; a report whose answer is missing counts as scoped. System → Defekte Verweise then says per report in its
  status chip and empty text that the list covers the caller's areas (new admin strings with the suffix `.scoped`).
  Upgrade rule: none; `kestrel check` reports the hand-written entry.
- `migrateOnRestore` of `definePreset()` is on by default. With the `migrations` and `revisions` features, restoring a
  revision runs `migrations.upgrade:<collection>` right after `revisions.restore:<collection>`, so a revision recorded
  before a migration is stored in the migrated shape. A `up` that throws on the old shape now fails a restore that
  used to succeed, with `MIGRATION_FAILED` naming the migration, the document and the locale; nothing is written and
  the stored page stays as it was. An `up` that corrects data also changes the restored content, and one that
  already rewrote a revision saved during a running apply must be repeatable (see `docs/migrations.md`). Upgrade rule:
  `preset/migrate-on-restore` (information) names the restore pipelines that now run a migration; set
  `migrateOnRestore: false` in `definePreset()` to keep the old behaviour.
- `has()` and `route()` of `useCapabilities()` and of the capability resolver take only a preset pipeline name
  (`StaticPipelineName`); a pipeline of your own, or a misspelled name, is a type error. `hasPipeline()` and
  `pipelineRoute()` resolve any name and are now members of `CapabilityResolver` as well, so a hand-written
  `CapabilityResolver` has to implement them. Upgrade rule: none, by hand; switch calls such as
  `capabilities.route('myPipeline')` to `capabilities.pipelineRoute('myPipeline')` and `has('myPipeline')` to
  `hasPipeline('myPipeline')`.
- The admin refuses to save a datetime field whose value is not a finite number: a string (`'2026-03-04'`, `'10:30'`)
  or an object (`{ start, end }`) is reported as "The stored value cannot be shown here", with the stored value in the
  text, and blocks saving; a "Remove the stored value" button under the field clears it (new admin string
  `field.datetime.clearStored`; `field.datetime.unreadable` now carries the value and is shown as the error). A datetime
  field of every `precision` stores milliseconds since the epoch and the block schema accepts nothing else, so a record
  written through the admin is not affected; a record written through the API or an import with a string in such a
  field can no longer be saved in the editor until the value is fixed. Upgrade rule: `kestrel upgrade data` reports
  such a stored block value as a `data/block-body` warning (the block schema never accepted it); a string in the
  `date` column of a collection is not reported by any rule, because `data/column-type` compares the declared column
  type, not the stored values. Store a point in time as a number, and use a `dateRange` field for a period.
- The admin refuses to save a `repeaterField` that holds at least one row but fewer than its `min`
  ("Add at least n items"). Before, `min` was declared and not checked, so a stored list under its `min` saved; now it
  needs rows added first. An empty list is still left to `required`. The server refuses it as well (see above). Upgrade
  rule: `kestrel upgrade data` lists the lists that are under it; lower `min` or add rows.
- The admin refuses to add a row to a `repeaterField` that already holds its `max`: the add button names the reason and
  does nothing, and the insert and duplicate controls are hidden. Before, `max` was declared and not checked. A list
  stored above its `max` stays loadable and saveable and shows a note that names the excess. Upgrade rule: none, by
  hand; raise `max` or remove rows from the lists that are over it.
- `KestrelUiButton` with `aria-disabled="true"` looks disabled and swallows `click`, so Enter and Space reach no
  listener either; before, the attribute only reached the DOM. The button stays focusable. A project that sets
  `aria-disabled` on a `KestrelUiButton` and still wants the click to arrive handles the state itself. Upgrade rule:
  none, by hand.
- A `.vue` file under `app/blocks/`, `app/layouts/` or `app/components/global/` that renders HTML itself (`v-html`, a
  binding of `innerHTML`, an assignment to `innerHTML`, …) fails `nuxt build` with its path, the form and the line; it
  was a warning. `nuxt prepare` and the dev server still start and print the same message as a warning, and
  `kestrel upgrade check` reports the file as a `site/raw-html` error with a manual fix. A project created before the
  `Prose.vue` of this layer stops building until it renders through `<KestrelRichtext :html="…" />`. There is no
  marker to exempt a file. Upgrade rule: `site/raw-html` (error, manual).
- Bulk publishing in a collection list asks first: a dialog lists every selected entry, in a list that scrolls,
  with the time each was last changed, and says that the saved version goes live with every change saved so far;
  only "Publish" in it sends the writes. Below a list longer than the dialog shows, "and N more" says how many
  entries are still to scroll to. When an entry did not go live the dialog stays open, its title states the result
  ("Publish: 2 of 3 failed"), and it lists only the entries that did not go live, each with its reason and error id,
  marked as a warning for a refusal and as an error otherwise, the refused ones under "Not possible"; it says how
  many went live ("1 published, 2 with errors"), and only the number that went live is toasted. "Retry 1" then
  sends again only the entries that were not refused, with the `updatedAt` each had when the dialog opened, so an
  entry saved elsewhere meanwhile comes back as a refusal; when only refused entries are left only "Close" is
  offered. A bulk take-back that failed for some entries toasts both counts
  and the reasons by entry ("3 unpublished, 1 with errors – "Directions": You do not have permission for
  this."), one toast instead of one per reason; one that went through for every entry toasts the count. Taking
  entries back still runs at once. The admin action `bulkSetStatus` gains
  the required input `confirmed`, a `dialog.confirm` step that stops a publish without it, the input `inline` and
  the step `toast.statusOutcome` in place of `toast.failureSummary`; the helper `toastFailureSummary` is removed and
  `itemReason` and `itemReasonDisplay` added. `useListBatchActions().setStatus(ids, true)` opens the dialog (`publishOpen`, `publishIds`,
  `publishLocale`, `publishFailures`, `publishDone`, `publishUpdatedAt`) and `confirmPublish()` runs it. New admin composable `useHiddenBelow` and
  strings `list.publishTitle`, `list.publishTitlePlural`, `list.publishIntro`, `list.publishLocale`,
  `list.publishChangedLead`, `list.publishChangedLabel`, `list.publishChangedUnknown`,
  `list.resultTitle`, `list.publishRetryCount`, `list.publishRefusedHeading`,
  `list.publishMore`, `list.publishDone`, `list.unpublishDone`, `list.publishOutcome`, `list.unpublishOutcome`,
  `list.stepOutcomeSingle`, `list.publishOutcomeSingle`, `list.unpublishOutcomeSingle`,
  `list.statusOutcome`, `list.outcomeGroup`, `list.outcomeName` and `list.outcomeMore`; `list.statusFailed`,
  `list.statusFailedMany`, `list.statusFailedUnnamed`, `toast.published` and `toast.unpublished` are removed. Upgrade rule: none, by hand; code that runs `bulkSetStatus` itself passes
  `confirmed: true` once the person agreed to publish, and an override of a removed string moves to the new ones.
- Moving files or folders by dragging goes on after one that was refused and lists what failed, each with cause and fix, in a
  dialog that can run those again; it stopped at the first failure and told it in a toast. The admin action `renameOrMove` is
  split: `renameMedia` renames one file or folder, `moveItems` of `actions/media-move.ts` moves several and returns the
  `results`, one per file or folder, and the keys of what was `left`. The admin string `media.moveFailed` is removed. Upgrade rule: none, by hand; code that runs
  `renameOrMove` itself calls the one it needs.
- `KestrelUiFieldset` renders a `div` with `role="group"` instead of a `fieldset`, and its label no `legend`. The classes
  `ui-fieldset` and `ui-fieldset__legend` stay, and `disabled` on it no longer locks the controls inside. Upgrade rule: none, by
  hand; a selector of your own for the elements uses the classes, and each control gets its own `disabled`.
- The admin repeater renders inside `KestrelUiFieldset`. Its invalid state and description are no longer on the group:
  `aria-invalid` and `aria-describedby` sit on the add button. The hint sits behind the "Help for <field>" button like
  every field hint, and the required star is hidden in view-only. The classes `ui-repeater__legend`, `ui-repeater__hint`,
  `ui-repeater__error`, `ui-repeater__required` and `ui-repeater--empty` are removed. Upgrade rule: none, by hand; a
  test or style that used one of these hooks is adjusted.
- The buttons of a media field have new accessible names. An empty field offers "Library, <field name>" and "Upload,
  <field name>" instead of "Select media, <field name>", a field with several files "Add media, <field name>", and a
  single file "Replace <file name>" instead of "Replace, <field name>". Upgrade rule: tests that find the picker button
  by its name use the new names; find the replace button of a single file by the role `button` and the name
  "Replace <file name>".
- `KestrelUiDatePicker` with `precision="datetime"` (and so a `datetime` field of that precision) shows the date and the
  time as two fields side by side, the date with its calendar button and the time with its clock list, and a "Now"
  button that fills both in the site time zone. The calendar popover has no time row any more, only the calendar and
  "Clear"; picking a day keeps the time, and moves the focus to the time field when it is empty. A date without a
  time, or a time without a date, is no longer kept in the value: the picker writes `null`, emits the new event
  `incomplete` (a typed time that is no time of day counts too), marks both fields invalid and names the missing part
  in the error tone once the focus has left the pair or the new prop `reveal` is set; the field refuses to save until
  both parts are set or both are empty. The value format and the `precision` values are unchanged; the date segments
  of the field no longer include hour and minute. New admin strings `datePicker.dateMissing` and
  `datePicker.timeMissing` (each with `.fix`); the string `datePicker.apply` is removed. Upgrade rule: enter the time in the text box "<label>: Time" or press "Now" instead of
  the time row of the calendar, and in tests drive the date field and that time box separately.
- `KestrelUiDateRangePicker` with `precision="datetime"` (and so a `dateRange` field of mode `datetime`) splits each end
  the same way: the date with its calendar button and the time with its clock list side by side, and "Now" per end.
  The calendar has no time row; picking a day keeps the time of the end, or sets 00:00 for From and 23:59 for To. An end
  with only a date or only a time writes `null` for that end, is named under the end in the error tone, and blocks
  saving the same way (event `incomplete`). The stored value format is unchanged. Upgrade rule: enter the time in the
  box "<end label>: Time" or press "Now" instead of the time row of the calendar.
- `KestrelUiSelect` opens its options in a listbox popover instead of the browser's native list: 30 px options, the
  chosen one in semibold with a check, tokens and dark mode, as wide as the field and as wide as the viewport on a
  phone, scrollable within it. It keeps the native keyboard behaviour (arrows, Home and End, typing to jump, Enter,
  Space, Escape and Tab) and its `v-model` and props. The field is a `button` with `role="combobox"` instead of a
  `<select>`. Upgrade rule: listen on `update:modelValue` (`v-model`) instead of a native `change` or `input` event,
  and in tests open the field by its role `combobox` and choose by the role `option` instead of `selectOption`.
- `KestrelUiCombobox` is a field with a search box in its popover instead of an input in the field. The popover
  highlights the matching part of each label, lists options under the heading of their new `FieldOption.group`, and
  shows the empty, loading and failed lines, with a retry. A multiple selection shows a checkbox per option and a
  footer with the count and "Clear all"; the chips stay reorderable. The input is gone: `inputId` names a button with
  `role="combobox"` (new prop `ariaLabel` names it), the search input lives in the popover, and the admin string
  `combobox.toggle_options` is removed. Upgrade rule: drive the field in tests through the role `combobox` and
  the role `option`, and fill the search in the popover.
- The editor refuses to publish, and to save content that is live, while a block has an empty required field (no
  value and no default, `null`, `''` or an empty list), the same as for the fields of the page. A draft or a working
  copy is saved with such a place, and the editor then marks it. Before, the check was only advice: the block was
  stored and the editor reported that a block has problems without marking it. A refused block is marked in the block
  tree and opened, and its field takes the focus; on a phone the editor switches to the fields, also when a page field
  holds the error. A required field of the page stays required while a condition of `collectionsUi` hides it, as on the
  server; the notice says which field hides it, and the preset warns about it as `preset/field-condition-required`. A required block prop with a `condition` is required only while its condition shows it, in the
  admin and in the block schema the server checks alike (`if`/`then`); before, the server required it even while the
  admin hid it. A required prop whose condition the block schema cannot state fails the build and names the block and
  the prop: a `field` path outside the block, `gt`/`gte`/`lt`/`lte` against a string, or a `regexp` that is not valid
  with the `u` flag. A write through the API that makes an entry live or keeps it live is judged the same way. Fix: fill the
  fields of live entries before the update, and give such a prop a condition the schema can state or make it optional.
  Upgrade rules: `data/required-gaps` for the entries, `blocks/condition` for the props.
- A `regexp` field condition is evaluated with the `u` flag in the admin, and the server's block schema matches the
  same strings, so a Unicode property such as `\p{Lu}` and a character outside the Basic Multilingual Plane match
  alike in both. A pattern that is not valid with the `u` flag, such as `\-` outside a character class, fails the build for a block
  prop and the boot for a condition in `collectionsUi` `fieldOverrides`, naming the block or collection and the
  field, whether the field is required or not; before, the admin evaluated it without the flag and showed the field.
  A block prop or `fieldOverrides` condition that is not of the condition shape (such as `{ and: "x" }`) fails the
  build or the boot the same way. `kestrel upgrade check` reports each block prop the build would refuse, in the
  project and in every layer it extends, as `blocks/condition`, also when `nuxt prepare` fails on it. Fix: write the
  pattern so that it is valid with the `u` flag, `-` in place of `\-` for example. Upgrade rule: `blocks/condition` for block
  props, by hand for `fieldOverrides`.
- The server refuses to start without a site time zone (`runtimeConfig.public.kestrelTimeZone`,
  `NUXT_PUBLIC_KESTREL_TIME_ZONE`) while a collection field or a block prop reads dates in it: a `date` storage type,
  a `datetimeField` of any precision, or a `dateRangeField` in mode `datetime` or `date`, also inside a repeater. The
  message names the key, the variable and those fields. Before, the admin read and wrote such values in each
  editor's browser zone and the site rendered them in UTC, so a date could show one day off. `formatFieldDate` still
  formats in UTC for a caller without a zone. Upgrade rule: `config/site-time-zone` reports a project with date
  fields and no zone in `nuxt.config.ts` or `.env` (manual).
- `KestrelUiDateRangePicker` is two fields, From and To, that share one calendar. Its `v-model` is
  `{ from: string | null, to: string | null }` instead of `{ start, end } | null`, always an object, each end the
  text `KestrelUiDatePicker` reads and writes; it takes `fromLabel`, `toLabel`, `fromId` and an `invalid` that names
  one end (`"from"` or `"to"`) or both (`true`). The `dateRange.chooseRange` string is gone, `dateRange.openCalendar`
  takes the label of the end.
  Upgrade rule: none; rename `start` and `end` in code that reads or writes the picker's value.
- The admin API types follow the answers a Kestrel 7 backend documents. `LoginResponse` carries `_events` and
  `recoveryCodes?`. `Identity.claims` is `{ roles: string[]; username?: string }`, the new `IdentityClaims`:
  `authn-single` sends no `username`. `MediaFolderDeleteResponse` carries `ids` and `_events`. `PublishAllReport`
  carries `redirects` (the rules the re-render compiled and the ones it skipped). `BrokenReference` carries `via`;
  in it and in `BrokenLink`, `locale` is a `string` and `checkedAt` is `number | null`, and `BrokenLink.ok` is
  `boolean | null` for a link not checked yet. `ImagesStatus.failed` is required and `ImagesStatus` carries
  `registrySeen`. `MediaReconcileReport` carries `legacyKeys`. `MediaRepairPublicReport._publicVariants` is
  required. `EventsQueueStatus` carries `lanes` and `worker.blocked`. `InsightsStats.recentFailures` is required.
  `InsightsStep.description` is never `null` and `InsightsStepDescription` carries `anonymous`, `atomicSafe`,
  `narrows` and `terminalOutput`. `RedirectsDocument` and `SettingsDocument` are the redirects and settings singles
  as `GET` answers them to a caller with every field: `id`, `createdAt` and `updatedAt` are absent while the single
  was never stored, and `RedirectsDocument.rules`, `SettingsDocument.title` and `SettingsDocument.navigation` are
  optional. `SettingsDocument` types `description` and `titleSeparator` as `string | null` and `titlePosition` as
  `'suffix' | 'prefix' | null`, carries `mounts` and `_links`, and keeps an index signature for the fields a project
  adds to its settings. The admin string `insights.descriptionDependsOnArgument` is gone.
  Upgrade rule: none, the changes are by hand (see Upgrading); `pnpm typecheck` names each place that reads a changed
  field.
- The admin takes its look from one set of tokens named `--k-*`, declared on the admin roots
  (`.admin`, `.admin-portal`) in light, dark and more contrast (`prefers-contrast: more`), with Schibsted Grotesk as
  its font, shipped with the layer under the SIL Open Font License, and the Kestrel icon set and bird mark. The 3.x
  custom properties (`--color-*`, the spacing, type and radius scale, `--rail-width`, `--control-height` and the
  rest) are gone. A project that set them on `.admin` or `.admin-portal` to restyle the admin, or read them in a
  component under the admin such as a field component, uses the `--k-*` token that replaced each one
  (`docs/admin-tokens.md`); a read of an old name now gets the public stylesheet's value from `:root`, or none. The
  `--k-*` names are public for such components from 4.0 on; their values are not. Public pages are unchanged.
  Upgrade rule: `admin/theme-tokens` reports such an override or read in a stylesheet under `app/` that styles
  `.admin` or `.admin-portal`, and in a component registered with `registerFieldComponent`, and names its replacement
  (manual). A component the admin renders by other means is not found.
- Admin string keys changed: some became `_one` / `_other` pairs, three were renamed (`list.col.status` to
  `list.col.workflow`, `images.orphaned` to `images.orphanedSummary`, `images.retryFailedDone` to
  `images.retryFailedQueued`) and the three untitled words became `common.untitled`. A project that overrides such a
  key in `shared/admin-i18n.ts` moves the override to the new key; the list is under Upgrading.
  Upgrade rule: none, by hand.
- `definePreset()` refuses an override that leaves out a guard step of the pipeline the preset composed, with
  `preset/override-drops-guard` once per step, naming the pipeline and the step; 3.x composed it without a word. Guard
  steps check the caller or the input: `authn.requireUser`, `authn.requireRecentAuth:`, `authz.require:`,
  `ratelimit.check:`, `mfa.check`, every `validate.*` and `sanitize.*` step, `references.check` and `references.guard`.
  An override of `updateUser` without `authz.require:users.manage`, for example, let every signed-in editor make
  themselves an admin. The new option `dropGuards: { <pipeline>: { <guard step>: <replacement> } }`, also part of
  `PresetPipelineChanges`, accepts a step the override replaces with a guard step it runs. `mfa.check` and
  `ratelimit.check:` cannot be replaced: turn the `mfa` feature off, or set `unlimitedLogin: true` for the sign-in
  limits. A `dropGuards` entry without effect is refused under the same code. `checkPreset()` lists these as
  `problems`.
  Upgrade rule: `preset/problem` reports each one (error, manual).
- `definePreset()` refuses an override that leaves out a step the preset put next to a content write, with
  `preset/override-drops-write-companion` once per step, naming the pipeline and the step: `revisions.record`,
  `revisions.remove`, `references.index`, `references.unindex`, `links.extract` or `links.unextract`. 3.x composed an
  override of `updateNews` without `revisions.record:news`, which then saved without a revision. Keep the step, or
  exclude the pipeline and define your own. A step of a feature that is off is never asked for.
  Upgrade rule: `preset/problem` reports each one (error, manual).
- The rate limits are part of every preset: `login` and, with `mfa`, `setupSecondFactor` start with
  `ratelimit.check:login` and `ratelimit.check:loginAccount`, `login` runs `ratelimit.rememberDevice:loginAccount`,
  `changePassword` and `confirmPassword` run `ratelimit.check:passwordCheck`, and `sweepRateLimits` sweeps every five
  minutes, whether `features` lists `ratelimit` or not; listing it changes nothing. `kestrel-ratelimit-memory` is a
  required module: `presetModuleConfig()` always adds it, and `definePreset()` refuses a module list without it with
  `preset/missing-ratelimit`. Kestrel 7's `authz-roles` refuses to boot a public write without a rate limit up front,
  so 3.x's `features` without `ratelimit` would leave `login` unbootable. `preset/mfa-needs-ratelimit` and the
  warning `preset/login-unlimited` are gone. `unlimitedLogin: true`, now part of `PresetPipelineChanges`, leaves the
  three sign-in steps out of `login` and `setupSecondFactor` for a site that limits sign-ins in front of the server,
  and `presetModuleConfig({ pipelines })` with the same value names both in the new `unlimitedPublicWrites` of
  `authz-roles`, which `presetAuthzPipelines()` returns next to `publicWrites`; the password-check limit stays. A
  project that set `unlimitedLogin: true` passes it to `presetModuleConfig()` too. Every server in production without
  `mfa` sets `KESTREL_DEVICE_KEY`, or known devices are forgotten at each restart; `create-kestrel` writes it for
  every new project, no longer offers `ratelimit` as a feature and accepts it in `--features` without listing it.
  Upgrade rule: `preset/problem` reports a module list without `kestrel-ratelimit-memory` (error, manual). An
  `unlimitedLogin: true` given to `definePreset()` alone is a change by hand: Kestrel's boot then refuses `login`
  (`authz/roles`, naming `unlimitedPublicWrites`).
- The layer's upgrade plugin no longer carries the rules for the 2.x to 3.0 step: `deps/layer-range`,
  `scripts/host-binary`, the `preset/*` rules for overrides, delivery, grants, lanes, schemas and `llms`,
  `consumer/slug-url`, `model/parent-offer`, `model/page-like-mount`, `ops/*`, `site/*` (except `site/raw-html`),
  `runtime/*`, `responses/delivery-async` and `static/*`. A project still on 2.x upgrades to 3.x first, with
  `@michaelthielemann/kestrel-web@^3` and `npx @michaelthielemann/kestrel-cli@6 upgrade`, and installs 4.0 from there.
  What the plugin keeps: `preset/problem` and `preset/override-drift`, which compare the project with the installed
  layer, and `preset/delivery-dependencies` (reduced to a `dependencies` object without `maxAgeSeconds`),
  `preset/robots-policy`, `deps/workspace-entries`, `deps/nuxt-floor`, `deps/workspace-review` and `site/raw-html`,
  which are the changes after 3.0.1. `preset/problem` now reports every problem of the preset's composition check.
  The data checks (`data/link-target`, `data/block-body`) and the hooks that feed Kestrel's own rules are unchanged.
  `docs/consuming-kestrel-web.md` §11 carries the 3.x to 4.0 path in place of the 2.x to 3.0 one. Upgrade rule: none.
- `fieldComponents` and `resolveFieldComponent()` of the admin hold only the components registered with
  `registerFieldComponent()`, no built-in one: `resolveFieldComponent("text")` returns `undefined`. Render a field through
  `<KestrelFieldRenderer>`, which takes a registered component first and the built-in one second, or use the component
  of a built-in type directly (`KestrelFieldText` and its siblings).
  Upgrade rule: `admin/field-registry` reports every read of either name in the project's `app/` code (manual).
- Without `shutdownTimeoutMs` in `kestrel.config.ts`, the layer calls kestrel's `stop()` with half of the server's
  shutdown window also when `NITRO_SHUTDOWN_TIMEOUT` is not set: 15000 ms, half of Nitro's 30000 ms default. An empty,
  `0`, negative or non-numeric variable counts as not set. 3.x passed no deadline, so `stop()` could use the whole
  window, and when the drain did, the server cut the close hook off before the teardown: the last replica frames were
  not shipped, the generation not sealed and the lock not released, which on an ephemeral disk lost saves an editor
  had seen confirmed. What is at stake now instead: the server drains its connections before it calls the close
  hook, so the runs still active when `stop()` starts are cron, event (queue) and background runs, or one whose client
  already saw a failure. After 15 s `stop()` tears down with those runs still active; their writes after the
  replication seal are not in the replica (lost on an ephemeral disk) and their next write fails on the closed
  database. Cron and the queue repeat that work after the next start. Raise `NITRO_SHUTDOWN_TIMEOUT` when such runs
  need longer. With the defaults a stop takes about 45 s, and at most 60 s (`docs/deployment.md` §10).
  Upgrade rule: none, the window lives in the process environment, which `kestrel upgrade` cannot read.
- The start refuses to boot when the migrations directory holds files and the `kestrel-migrations-default` entry of
  `kestrel.config.ts` lists no migration (for example `migrations: { migrations: [] }`); 3.x logged a warning and
  started without running any of them. Pass the list from `#kestrel/migrations` to the entry, or remove the files.
  Upgrade rule: `migrations/wiring` reports the case as an error (manual).
- `renderer-nuxt`'s `fetchTimeoutMs` defaults to `65000`, just above `delivery-static`'s default
  `dependencies.renderTimeoutSeconds` of 60: a page or build asset fetch without an answer ends the render with
  `TRANSIENT` after 65 s, where 3.x waited without a limit. A project that raised `renderTimeoutSeconds` to 65 or more
  sets `fetchTimeoutMs` with it, to about `renderTimeoutSeconds * 1000 + 5000`, or such renders fail.
  Upgrade rule: `preset/renderer-fetch-timeout` reports that case (manual).
- The public reads the preset composes for a collection with a workflow filter on the workflow's field:
  `content.list:<name>?<workflow.field>=<workflow.live>`, and the same on `content.get` of `read<Name>` and
  `get<Name>`. A workflow on a field other than `status` (`workflow: { field: "state", … }`) was filtered on `status`,
  so the anonymous list and read failed or answered nothing instead of the live entries. The status-filter check of
  the boot and of `kestrel check` expects the new argument, so an override of such a pipeline that still carries
  `?status=<live>` stops the boot.
  Upgrade rule: `kestrel check` reports each such override as a `status-filter` error with the expected step; write
  the filter under the workflow's field (manual).
- An incomplete or duplicated `fieldLayout` is an error. The server refuses to boot when a collection's `fieldLayout`,
  or the `options.fieldLayout` of a repeater (one from `fieldOverrides` included), leaves out a declared field, or
  when a collection's layout names a field twice; the build fails when a block's `fieldLayout` or the layout of a
  repeater field in a block leaves out a field. Each error names the collection or block file and the fields.
  `GET /api/admin/schema` no longer checks layouts and logs nothing for them. `editorOwned` (with the derived
  `blockAliases`), `seoFields`, `layout`, the workflow field and the preset's `settings.mounts` still need no row.
  `collectionLayoutProblems(contentTypes, collectionsUi)` in `#kestrel/collections-ui` lists the problems.
  Upgrade rule: `kestrel check` reports each collection problem as a `collection-layout` error and each block gap as
  a `block-layout` error, and `kestrel upgrade data` still checks the stored bodies of such a block; add the field to the layout, or list it in `editorOwned` when the editor handles it elsewhere (manual).
- `preset/unchecked-field-schema` is an error: `definePreset()` throws, and `checkPreset()` returns it in `problems`,
  for an inline schema `<collection>.<field>` of `validate-jsonschema` that a write pipeline of the collection never
  runs `validate.check:<collection>.<field>` for, naming the field and the pipeline. An excluded pipeline, an override
  that drops the composed step (`preset/override-drops-guard`), a schema file and a key without a field of the model
  are still skipped. `preset/module-without-feature` stays a warning.
  Upgrade rule: `preset/problem` reports it (manual); pass the same `fieldTypes` to `presetModuleConfig()` and
  `definePreset()`, or run the step in an override of the pipeline.
- A `content.list:<collection>` or `content.get:<collection>` step of a collection with a workflow, in a pipeline of
  your own that an HTTP trigger reaches, stops the start when it carries no `<workflow.field>=<workflow.live>`
  argument and runs before `authn.requireUser`; `kestrel check` reports it as a `status-filter` error. The message
  names the pipeline, the step and the step it expects, in the same error as the preset's own read pipelines.
  `unfilteredPipelines` of the collection's entry in `shared/collections-ui.ts` still exempts a pipeline that reads
  unfiltered on purpose; a name in it that no HTTP trigger reaches stays a warning. `statusFilterFailure()` formats
  both kinds of problem.
  Upgrade rule: `kestrel check` reports each such step (manual); filter in the step argument, run `authn.requireUser`
  before it, or name the pipeline in `unfilteredPipelines`.
- `projectStatusFilterFailure()` and `statusFilterWarning()`, which Nitro auto-imported from the layer's `server/utils`,
  are removed.
  Upgrade rule: `server/status-filter-failure` reports each call of either under `server/`; call `projectStatusFilter()`, whose
  `failure` covers the pipelines of your own as well (manual).
- `kestrel.access.probeDetails` (`NUXT_KESTREL_ACCESS_PROBE_DETAILS`) defaults to `admin`: `/api/health` and
  `/api/ready` answer `error`, `state` and `uptimeSeconds` only to a caller from inside the `admin` list whose session
  passes the preset pipeline `probeDetails` (`system.manage`); every other caller gets `{ ok }` or `{ ready }`, a 503 of
  `/api/ready` with `code`, under the same status codes, and the 503 every other route answers after a failed boot
  carries `{ state }` alone. `nuxt dev` still answers in full. A monitor that reads `error`, `state` or
  `uptimeSeconds` without signing in sets `NUXT_KESTREL_ACCESS_PROBE_DETAILS=all`, which answers as 3.x did.
  Upgrade rule: `runtime/access-defaults` notes the new default unless `nuxt.config.ts` sets the key (information).
- While `NUXT_KESTREL_ACCESS_ADMIN` is set, a request the `site` list admits from an address outside the `admin` list
  reaches its handler without `Authorization` and without the session cookie; the other cookies stay, and Nitro's
  in-process requests keep both. A public read then answers it as anonymous, without drafts or collections closed to
  anonymous readers, where 3.x answered a valid session or token from any such address with the signed-in view. A
  client outside the `admin` list that reads with a token or a session gets its address added to the list, or the
  project sets `NUXT_KESTREL_ACCESS_SITE_CREDENTIALS=all` (`kestrel.access.siteCredentials`), which keeps the
  credentials as before. An empty `admin` list changes nothing.
  Upgrade rule: `runtime/access-defaults` notes the new default unless `nuxt.config.ts` sets the key (information).
- `DeletePrecheck` and `PrecheckReport` of the admin layer have no `forbidden` field. A lookup the account may not make
  is reported by `checked: false`, as any other lookup that did not finish, and the delete and trash dialogs warn that
  the use of the files or entries could not be checked.
  Upgrade rule: none; `nuxt typecheck` names code of your own that reads the field.
- `dateRange` is the name of a built-in field type (see Added), so `defineFieldTypes()` refuses a type of your own
  by that name and the build stops. Rename such a type in `shared/field-types.ts` and in the fields and block props
  that name it, or move them to the built-in type.
  Upgrade rule: `model/builtin-field-type-name` reports the declaration (manual).
- `ready` and `limits` are reserved collection names: `definePreset()` refuses them with
  `preset/collection-name-reserved`, since the layer's own routes `GET /ready` and `GET /limits` answer before the
  collection's list route, so such a collection's list was never reached. Rename such a collection and move its stored
  entries.
  Upgrade rule: `preset/problem` reports the name (manual).
- The server sends `Strict-Transport-Security: max-age=31536000` on every answer by default while the session cookie
  is marked `Secure` (`session.secureCookie`, on by default), without `includeSubDomains` or `preload`; with
  `secureCookie: false`, and under `nuxt dev`, it sends none unless `NUXT_KESTREL_HSTS_MAX_AGE` is set. A proxy that
  sets HSTS itself sends its header after the process's, and a browser reads only the first, so its
  `includeSubDomains` would be lost: add `proxy_hide_header Strict-Transport-Security` (the nginx examples in
  `docs/deployment.md` have it) or set `NUXT_KESTREL_HSTS_MAX_AGE=0`. A site also reached over plain HTTP sets `0`.
  Upgrade rule: `runtime/access-defaults` notes the new default unless `nuxt.config.ts` sets `hstsMaxAge` (information).
- The fields of a block editor sit in a 288 px inspector, which is a size container (`container-type: inline-size`):
  a custom field component registered with `registerFieldComponent` renders narrower than before, and its container
  queries measure the inspector, not the window. A field row stacks its fields when the container is under 22rem. Check
  such a component at 288 px and size it with container queries (`@container`) rather than media queries.
  Upgrade rule: none; the layout of a component cannot be read from its code.
- `KestrelUiTabList` renders an outer `.ui-tabs-frame` element around its tab list, which holds the scroll chevrons. A
  `class` or `style` given to the component still lands on the inner `.ui-tabs` element, but a stylesheet that
  styles the tab list through its parent, places it in a grid or flex layout by a child selector such as
  `.toolbar > .ui-tabs`, or reads `.ui-tabs` as the first or only child, now meets `.ui-tabs-frame` there instead.
  Upgrade rule: a selector that places or styles the tab list through its parent or a child combinator targets
  `.ui-tabs-frame` instead of `.ui-tabs`.
- `KestrelUiTextInput` no longer takes `type="datetime-local"`; its `type` is one of `text`, `password`, `email`, `url`,
  `search` and `tel`. A date with a time is entered with `KestrelUiDatePicker` and `precision="datetime"`. It reads
  `YYYY-MM-DDTHH:mm` and `YYYY-MM-DDTHH:mm:ss` and gives `YYYY-MM-DDTHH:mm:ss`, so code that compares or splits the
  value of a former `datetime-local` input expects the seconds.
  Upgrade rule: none; replace such a `KestrelUiTextInput` with `KestrelUiDatePicker precision="datetime"` by hand,
  `nuxt typecheck` reports the value where it type-checks the template.
- `KestrelUiNumberInput` is a text input with the role `spinbutton`. Text that gives no number stays on screen and the
  bound value stays what it was before the edit; the component emits `reading` with the cause, and a consumer's own
  field has to hold the save and show the message itself (`useNumberField`; see
  `docs/field-types.md`), else the earlier value is saved while the typed text is on screen. The attributes `min`, `max`
  and `step` are no longer set on the input (`aria-valuemin`, `aria-valuemax`), and the mouse wheel no longer changes the
  value.
  Upgrade rule: none; add the `reading` handler to own fields by hand.
- `KestrelUiDatePicker` and `KestrelUiDateRangePicker` keep the bound date while the typed parts make none, and emit
  `incomplete` for it with `precision="date"` too, with the cause as second argument. Before, they wrote another day or
  no date. Fix: do not use the value while `incomplete` is `true`, as `field/Datetime.vue` does. Upgrade rule: none; add
  the handler to own fields by hand.
- `KestrelUiTimeInput` is a text field with a list of times instead of the browser's time control. A typed time
  (`9`, `930`, `9:30`, `09.30`) is taken as `HH:MM` when the field loses focus or on Enter, only after an edit and
  never while the field is read-only or disabled. A text that is no time of day is marked invalid with a message under
  the field and leaves the value unchanged; the component emits `invalid` with `true` then and with `false` once the
  text is a time again or the bound value is set, so a surrounding field can hold back its own error message. The
  exposed `showModel()` drops a typed text and shows the bound value again, for a parent that sets the same value. Its
  `step` prop sets the minutes between the listed times (default 30); a `step`, `min` or `max` attribute given for the
  browser's control in seconds no longer applies.
  Upgrade rule: none; a `step` given in seconds becomes a `step` in minutes by hand.
- Removing a translation (`delete<Name>Translation`, `DELETE /<name>/:id/translations/:locale`) requires
  `<name>.delete` instead of `<name>.write`: it deletes that language's content and its version history for good, the
  same as deleting the entry. A role that grants `<name>.write` without `<name>.delete` keeps saving, but the admin no
  longer offers it "Delete only the … translation" (with no delete permission at all, the editor shows no delete
  button), and the server answers 403. A role written as `<name>.*` or `*` is not affected.
  Upgrade rule: `preset/translation-delete-permission` names each such role and collection (warning, manual).
- `create-kestrel` gives the `editor` role `pages.read`, `pages.write` and `pages.manage` instead of `pages.*`, so a
  new project leaves deleting pages and removing their translations to `admin`; the role examples in
  `docs/consuming-kestrel-web.md` do the same. An existing project keeps its roles; see Upgrading.
  Upgrade rule: none.
- The `ops` hook of the layer's upgrade plugin answers the facts of Kestrel 7: it no longer returns `readyPath`,
  `exportChecks` and `migrationSwitches`, which no update step reads, and names `KESTREL_MFA_KEY` and
  `KESTREL_DEVICE_KEY` in `storedDataSecretEnvNames`, so `kestrel restore --backup` asks before it restores a backup
  taken while either key had another value. `update.localBoot.readyPath` of the environment file stays `/api/ready`.
  Upgrade rule: none; only `kestrel update` and `kestrel restore` read the hook's answer, and a project has nothing to
  change.
- The layer hands the HTTP handler no body limit of its own, so the defaults of Kestrel 7 apply: a request body that is
  not `multipart/form-data` is limited to 1 MiB (413 above it) and must arrive within 30 s (408 after it), where 3.x
  accepted up to the upload body limit and waited without a deadline. Raise them with the new
  `runtimeConfig.kestrel.limits.maxJsonBodyBytes` (`NUXT_KESTREL_LIMITS_MAX_JSON_BODY_BYTES`) and
  `runtimeConfig.kestrel.limits.jsonBodyReadTimeoutMs` (`NUXT_KESTREL_LIMITS_JSON_BODY_READ_TIMEOUT_MS`); `0` or empty
  keeps Kestrel's default, and a value that is not a whole number stops the start. `kestrel upgrade data` lists the
  stored documents above the limit. Upgrade rule: Kestrel's `data/json-body-limit` for the size limit, none for the
  30 s read deadline (by hand).
- The process holds only so many bytes of request bodies at the same time: 52 MiB with the defaults, 4 MiB of them for JSON
  and the text fields of uploads, the rest for eight uploads of the largest size. A request without room is answered
  503 `TRANSIENT` with `retryable: true`, `Retry-After: 5` and `details.reason: "body-budget"` before anything runs,
  where 3.x took any number of bodies until the memory was used up. The admin repeats an upload by itself; a script of
  your own that sends many files at once has to wait and repeat. Set the limit with the new
  `runtimeConfig.kestrel.limits.maxBufferedBodyBytes` (`NUXT_KESTREL_LIMITS_MAX_BUFFERED_BODY_BYTES`). A value below one
  upload plus four JSON bodies of the largest size stops the start with a message that names the smallest valid value.
  `docs/deployment.md` §7, "Memory for request bodies", says how to size it for a small container. Upgrade rule: none,
  by hand.
- The dev server checks every step's result against the output the pipeline's steps declare up to that step, so a
  step of your own or a pipeline override whose result differs from what it declares ends the request with a `500`
  `INTERNAL` under `nuxt dev`; 3.x checked only with `KESTREL_VALIDATE_OUTPUT=1`. `KESTREL_VALIDATE_OUTPUT=0` starts
  the dev server without the check. A production build never checks. `docs/consuming-kestrel-web.md` §4 describes
  the switch.
  Upgrade rule: none, the variable lives in the process environment, which `kestrel upgrade` cannot read.
- The layer's `package.json` declares `pluginApi: 9` in its `kestrel` field: its upgrade rules read the Kestrel version
  that `--from` names, and its data model names the stored type of each field. A kestrel-cli with an older plugin API
  refuses the plugin and asks for an update.
  Upgrade rule: none; install the kestrel-cli of Kestrel 7, which `kestrel upgrade` asks for when it finds an older one.
- With the `images` feature, `presetModuleConfig()` sets `media-default`'s `maxPixels` to the pixel limit of
  `images-default`: 52 000 000, its `limitInputPixels` default, which the preset itself leaves unset. An image with
  more pixels sent to `media.upload` is refused with `VALIDATION` before anything is stored; 3.x stored it and every
  variant then failed, so visitors received the full original. The admin shows the image's size, the limit and a
  smaller size in German or English. Uploads that name their id and the import are not checked, and neither are
  AVIF, HEIC and TIFF. Set the limit with `overrides["@michaelthielemann/kestrel-images-default"] =
  { limitInputPixels: … }`, which `maxPixels` follows, or set `maxPixels` on `media-default` to change only the upload check.
  Upgrade rule: none, the value comes from the preset.
- `presetModuleConfig()` also sets `content-default`'s `liveWhen` for `pages` and every mounted collection, the
  workflow's live status the `site-default` routes already carry, and its `unfilteredPipelines` from the
  `collectionsUi` entries. content-default refuses at boot an HTTP pipeline of your own that reads such a type with
  `content.get` or `content.list` without that condition, as the layer's own status-filter check did for it. A module
  list you write by hand gets a `checkPreset()` problem when the two `liveWhen` differ.
  Upgrade rule: none, the boot error names the pipeline and the step.
- The auto-imported admin exports `PER_PAGE_OPTIONS` and `MAX_PER_PAGE` are removed (the candidates are `PER_PAGE_CANDIDATES`,
  and `perPageOptionsFor(maxLimit)` gives the sizes a route serves), `MAX_BULK_IDS` is removed, and `clampPerPage(n)`
  without a maximum reduces to 200 instead of 500; give it the served maximum as its second argument. Upgrade rule: none,
  by hand; project code that imported one of these names adopts `perPageOptionsFor()` and `clampPerPage(n, maxLimit)`.
- The server enforces the upper bounds and the media types its fields declare. `maxLength` of a text field, `min` and
  `max` of a number field, `max` of a repeater, of a media field with `multiple` and of a choice field with `multiple`,
  and `accept` of a media field are now part of the page-body schema (`maxLength`, `minimum`, `maximum`, `maxItems`,
  `x-kestrel-accept`) and, for collection fields, of `presetSchemas()` under `<collection>.<field>`; the preset
  checks them with `validate.check:<collection>.<field>` on every write and when a version is restored, and `presetModuleConfig()` hands
  `kestrel-references-default` the new `accept` map from `referenceAccept({ collections, collectionsUi })`
  (`#kestrel/pipelines`). A write, an import or the restore of a version above a bound is refused naming the field; an
  entry from the trash comes back as it was stored, also outside a bound; a file of another
  type than a media field accepts, also in a collection list of media, is refused with `MEDIA_TYPE_NOT_ACCEPTED`, which the
  admin shows on the field or the block prop, with the type named as the media library names it. `"any"` and a single string other than `"image"` stay unchecked. A media `ref` field of a collection
  without an `accept` takes images only. `choiceField` takes `max` with `multiple`. Stored content above `max` of a repeater,
  media or choice field stays readable and is delivered; the editor names it when the entry opens (a notice above the
  form with a link to each place, a mark on the block) and refuses up front only a write that carries the field: a
  changed field of the collection, a block field once its blocks changed, any field when the entry is created or a single
  document is saved. A change to other fields and a status change go through, also with a stored text above its `maxLength` or a number beyond its `min` or `max`, and a stored file of a type its field no longer accepts is listed in the same notice and refused up front only under the same rule. A refused restore of a version or import names the block and field by the labels the editor shows, and the restore dialog disables the version that cannot be restored. A multiple choice stops offering values at `max`. New `definePreset()` problems `preset/field-bounds-schema` (a hand-written
  `validate-jsonschema` entry without or with another schema for a bounded field) and `preset/references-needs-accept`
  (a hand-written `references-default` entry that lists other media types). Upgrade rules: `kestrel upgrade data`
  lists stored content above a bound as `data/field-bounds` and a stored file of another type as `data/media-type`; page bodies
  are covered by `data/block-body`. A hand-written module list takes `presetSchemas()` with the same `collectionsUi`
  and `accept: referenceAccept({ collections, collectionsUi })`; the layer's own `isMediaTypePattern` is renamed
  `isFieldAcceptPattern`.
- The server checks the files and entries in the rows of a collection's repeater, a `json` field the admin shows as
  `repeater`, at every depth. Their row schemas carry `x-kestrel-ref` and `x-kestrel-accept` like the rows of a repeater in a
  block, so deleting a file or an entry that only such a row holds answers 409, and a write, a restore or an import with a file of a type the
  row's field does not accept is refused with `MEDIA_TYPE_NOT_ACCEPTED`, naming the row. Before, both went through. Stored
  rows count without being saved again: the reference index rebuilds at the first start. A stored file of another type stays readable
  and is delivered; only a write that carries the repeater is refused. A row that names a file or an entry which does not exist is saved
  and keeps the id, as in a block. The start now stops with
  `preset/media-accept-invalid` for an `accept` list of a media field in a row that is empty or names something other than a media
  type. A module list written by hand passes the same `collectionsUi` and `fieldTypes` to `presetSchemas()` and `referenceSchemas()`; an entry without the
  row schemas is reported as `preset/field-bounds-schema`. Upgrade rules: `kestrel upgrade data` lists the files of another type as `data/media-type` and the files and entries
  that do not exist as `data/missing-reference`.
- The server checks the file in a `json` field of a collection that the admin shows as `media` without `multiple`, as it
  does with `multiple`: the field takes the id of a file or `null`, and a write, an import or the restore of a version with a
  file of a type its `accept` does not allow is refused with `MEDIA_TYPE_NOT_ACCEPTED`, naming the field. The same type check
  holds for the files in a `json` field shown as a declared field type whose schema marks them with `x-kestrel-ref`, and such a
  field takes only what that schema allows, or `null`, as a field the content model gives the type does. Before,
  all of this went through. A stored file of another type stays readable and is delivered, and a write that does not carry the
  field goes through. A field that names a file which does not exist is saved and keeps the id; the editor names it.
  Upgrade rules: `kestrel upgrade data` lists a file of another type as `data/media-type`, a file that does not exist as
  `data/missing-reference` and any other value as `data/field-bounds`.
- The `body` of a single collection and of the settings whose `collectionsUi` entry sets `editor: "blocks"` is
  checked like the body of a page (see "Security"): against the generated block schema, or against `schemas/<name>.body.json`
  when the project has that file, which had no effect for them before. A write or an import with a block, a prop, a link address or
  a value outside the bounds the schema does not allow is refused with 400, and so is one that leaves a required field empty while the
  document is live, always without a state. Files and entries in it count as used; the reference
  index rebuilds at the first start. A stored body stays readable and is delivered as it is; the next save has to meet the schema.
  The content migration `kestrel-web.block-time-of-day-<name>` covers these bodies too. An override of the write pipeline needs
  the steps `validate.check:<name>.body` and `validate.sanitize:<name>.body`, which `preset/override-drops-guard` names, and a
  module list written by hand passes the same `collectionsUi` to `presetSchemas()`; without the schema the start stops with
  `preset/field-bounds-schema`. A `body` in a form without the block editor stays an unchecked `json` field. Upgrade rules:
  `kestrel upgrade data` lists what the check refuses as `data/block-body`, the markup the next save removes as
  `data/unclean-html`, empty required fields as `data/required-gaps`, and files and entries that do not exist or have another type as
  `data/missing-reference` and `data/media-type`.
- The start warns with `preset/reference-not-indexed` about a field that holds a file or an entry in a column the reference
  index does not read, such as a `text` field shown as `media` or as a declared field type that marks references with
  `x-kestrel-ref`: what it uses can be deleted, and the type of its file is not checked, as before. The way out is a `ref` to
  the media target, which keeps the stored ids, or a `json` field. Upgrade rules: `kestrel check` reports it, and
  `kestrel upgrade data` lists files that do not exist or are of another type in such a field as well.
- A declared field type stops the start when a row of a collection's
  repeater uses it and its schema holds a `$ref`, and so does one that marks HTML with `format: "html"` when `collectionsUi`
  shows a text or `json` field as the type, and one that marks references with `x-kestrel-ref` when it shows a `json` field as
  the type. The message names the field and the `$ref`; write the part it names in its place in `shared/field-types.ts`. A type
  the content model gives a field of the collection itself is not affected. A block that uses a type with a `$ref` stopped the start before and still does, with the message
  of the schema compiler (`can't resolve reference #/$defs/… from id pages.body`). Upgrade rule: none, `kestrel check`
  reports it.
- A field that the content model declares with a type of your own and `collectionsUi` shows as another type that holds HTML,
  a link, files or entries, for example as a `repeater` with a `link` in its rows, takes only values that both allow. Another
  value is refused with 400, naming the field; before, only the schema of your type was checked. The start stops when that
  schema holds a `$ref`; the message names the field and the `$ref`. The way out is to write the part it names in its place, or
  to declare the field as `json` in the content model. Upgrade rule: `kestrel check` reports the start,
  `kestrel upgrade data` the stored values.
- The server does not start with a `schemas/<name>.body.json` that holds a reference it cannot follow within the file, because it
  puts the protection of the blocks into that schema (see "Changed"): a `$ref` to a part that is not in the file, a
  `$recursiveRef`, and a `$dynamicRef` unless one part alone declares its `$dynamicAnchor` and holds the reference. The message
  names the file, the reference with its place and the cause. References by `$id`, by address and by anchor within the file work.
  Fix: refer to the part with `$ref` and a JSON Pointer such as `#/$defs/block`, and copy a part of another schema into the file.
  Upgrade rule: `preset/own-body-schema`, by hand.
- A declared field type with a mark the server does not read, such as `format: "html"` under `then` or `x-kestrel-ref`
  under `not`, stops the build and, where the server compiles the schema of the type, the start. Before, its HTML was
  stored as it was sent and an id there did not protect its target from deletion. The message names
  `shared/field-types.ts`, the type, the place, the cause and the fix: state the mark for the same part of the value, not
  under the condition. The build also refuses what the start takes: a type no field uses, an `x-kestrel-ref` with the
  `references` feature off, and an `x-kestrel-filled`, `x-kestrel-address` or `x-kestrel-ref` mark of a type that only a
  `json` field is shown as. Upgrade rule: `kestrel check` reports what stops the start, the build the rest.
- The preset warns with `preset/field-bounds-schema` also when a module list written by hand names a file as the schema of a
  field and the file holds another schema than the one `collectionsUi` gives the field, and when it checks a field of a
  declared type with another schema than that of the type. The way out is the schema of `presetSchemas()`, called with the
  same `collectionsUi` and `fieldTypes`. Upgrade rule: `kestrel check` reports it.
- A field component of your own gets `null` in a collection field that is stored empty, also when its type declares
  `empty` in `defineFieldTypes()`. Before, the form put the `empty` value in its place, so a component that reads a
  property of the value (`model.value.x`) never met `null`; now it fails when such an entry opens. The way out is to
  read it as empty (`model.value?.x`). `empty` still fills a new entry, a new translation and a new row of a repeater.
  Upgrade rule: none, by hand.
- A condition on a field of a collection no longer takes the value a new entry starts with for a field that is stored
  empty. The form filled that value in before: the `default`, the first choice of a required choice, "No" of a boolean,
  the `empty` value of an own field type. So `is: false`, `is: true` with `default: true`, `is: "calm"` with
  `default: "calm"` and `is: "low"` with `low` as the first choice matched such an entry; now a field shown by one of them
  is hidden in it until the value is chosen, and its stored value stays as it is. The other way round, a field with
  `op: { ne: … }` or `op: { empty: true }` shows now. The way out for a field that is to show in both cases is
  `or: [{ field: "tone", is: "calm" }, { field: "tone", op: { empty: true } }]`. Upgrade rule: none, by hand.
- A required field that is stored empty now refuses saves which went through before, because the form filled in a value
  and took the field for complete: a required choice, a required boolean, and any required field with a `default` or with
  `empty` in its own type. Refused is every save, also one that changes only another field, of a single entry, of an entry
  in a collection without a workflow and of a published entry in a collection without working copies, and the publishing of
  a draft or a working copy. The save of a draft or a working copy goes through. The API answers `null` for a field that
  was added to the collection later as well, so all entries from before are concerned. The form leads to the field; the way
  out is to choose its value once in the entry, or for many entries a content migration that stores it
  (`docs/migrations.md`). Upgrade rule: none, by hand.
- `KestrelUiRelativeTime` has no `inline` prop any more: the time itself in brackets behind "2 hours ago". Without a
  prop it shows the time on hover, focus and tap, with `stacked` on a second line. Upgrade rule: none, by hand.
- The admin texts `media.menu.trash`, `media.menu.trashN` and `media.selection.trash` are gone: the media library deletes
  under the names it has without a trash, `media.menu.delete`, `media.menu.deleteN`, `media.selection.delete` and
  `common.delete`. A text of your own for one of the old keys is not shown any more; give it under the new key. Upgrade
  rule: none, by hand.
- The admin string `field.zone.site` is removed: a time zone field shows the site time zone by its name with the new
  `field.zone.siteMark` ("Default") behind it, on one line, and its list puts that zone under the heading
  `field.zone.siteUnset` ("Site default"). A text of your own for the old key is not shown any more. Upgrade rule:
  none, by hand; delete the override.
- Deleting an entry in the admin, from its editor or from a list, sends the version it was shown with: an entry saved
  elsewhere meanwhile stays and is named with the cause. The admin action `deleteRecord` gains the required input
  `expectedUpdatedAt` (`null` when unknown) and the input `onStale`, `bulkDelete` the inputs `updatedAtOf` and `inline`.
  The dialog of a delete over several entries lists the ones that stayed with the reason of each, in place of one text for
  all of them. Upgrade rule: none, by hand; code that runs `deleteRecord` itself passes `expectedUpdatedAt`.
- The selection of a collection list stays when the list changes its page, its page size or its order, and an action then reaches
  chosen entries the page does not show; the bar and the dialog say how many. A search, another language and the filter for working
  copies clear it. An action that runs in the browser, because the project has no job route for it, takes at most as many entries
  as the largest page of the list, also after a search. Upgrade rule: none, by hand; tell your editors.
- The dialog that deletes several entries asks in its title with the number of those that can go, "Bis zu 24 Einträge löschen?" where that
  is not certain (`list.deleteTitleUpTo_one`, `list.deleteTitleUpTo_other`), and names it on its button, "Löschen (24)". `list.trashSummaryPlural`
  takes no number any more, and `list.deleteBrokenLinks`, `list.deleteRefsUndecided` and `list.deleteRefsUnverified` have the forms `_one`
  and `_other`. The text keys `list.deleteSummaryPlural`, `list.deleteSummaryUpTo`, `list.deleteSummaryUpToOne`,
  `list.deleteSummaryPart`, `list.deleteSummaryPartOne`, `list.trashSummaryUpTo`, `list.trashSummaryUpToOne`, `list.trashSummaryPart`,
  `list.trashSummaryPartOne` and `list.deleteRefsUnverifiedPlural` are removed. A browser test that presses "Delete" in that dialog needs the new
  name. Upgrade rule: none, by hand; delete the overrides.
- The internal composable `useListBatchActions` takes the facts of the list as one object, `(collection, refetch, workflow, listed,
  { open, onStarted })`, in place of single functions. Upgrade rule: none, by hand.
- More admin strings of 3.0 are gone, split by number or take other placeholders; an override of one of them in
  `shared/admin-i18n.ts` has to follow. Split into `_one` and `_other`: `editor.unknownFieldSent` (now with
  `{fields}`), `media.reconcile.blobsWithoutRow`, `media.reconcile.rowsWithoutBlob`, `media.reconcile.deleteConfirm`,
  `media.reconcile.deleteDone`, `migrations.dryRunChange`, `insights.moduleCount`, `insights.pipelineCount`,
  `insights.bootWarnings.title`, `insights.configCount`, `insights.modulesWithoutConfig`, `insights.graph.steps`,
  `insights.graph.config` and `insights.graph.errors`. Gone: `account.label`, `editorStatus.delivery.queued`,
  `field.media.itemAt`, `field.slug.reason.invalid`, `insights.graph.legendContract`, `insights.graph.legendOptional`,
  `insights.graph.legendPipeline`, `insights.graph.legendTrigger`, `media.remove.inUse`, `media.remove.notRemoved`,
  `media.folderNameInvalid`, `media.remove.title.partial`, `media.remove.title.trash`, `media.rootFolder`,
  `media.trash.rootFolder` (now `media.topLevel`), `media.trash.keptInUse`, `media.deleteRecursive`, `media.uploadUnsupported`,
  `media.upload.failedDetail`, `mediaCrop.smaller` and `mediaCrop.smallerManual` (now `mediaCrop.smaller.cause` and its
  `.fix…` keys), `refs.referencedBy`, `dash.lede`, `editorStatus.word.unsaved`, `editorStatus.word.unknown`,
  `insights.default`, `insights.defaultFromSource`, `insights.filterPlaceholder`, `insights.colRequired`, `insights.colType`,
  `insights.colValue`, `insights.colVariable`, `insights.optional`, `insights.required`, `migrations.durationMs`,
  `users.roleAdmin` and `users.roleEditor`. Other placeholders:
  `editorStatus.delivery.staleFailed` has no `{error}`; `field.repeater.moved` takes `{row}`, `{n}` and `{total}`,
  `field.repeater.removed` only `{n}`, and `field.repeater.duplicated`, `field.repeater.move_up`,
  `field.repeater.move_down`, `field.repeater.duplicate_label` and `field.repeater.remove_label` take `{row}` in place of `{n}`;
  `users.resetSecondFactorTitle` and `users.issueEnrollmentCodeTitle` take `{name}`; `images.retryFailedConfirm` has
  no `{variants}`, `list.deleteSummary` no `{n}` and `media.remove.confirm.trash` no `{what}`. Fix: delete the override of a
  key that is gone, and adapt the placeholders of the others. Upgrade rule: none, by hand.
- An emptied text is stored as `null` instead of `""`, in collections as well as in blocks, repeater rows, link texts and
  the texts for search engines (needs kestrel 7, whose first start converts the stored ones). What changes for a site:
  - Code of your own that reads a text takes `null`: `text ?? ""` before `.length`, `.trim()` or a concatenation. A filter
    for `""` looks for `null`. `PageSeo.title`, `PageSeo.description`, `PageSeo.noindex` and `label` of `LinkValue` can be
    `null` in the types too.
  - `KestrelImage` with `:alt="alt"` shows the alt text of the media library once the field is emptied. Before, the `""`
    marked the image as decorative. Fix: give the block a field for it and pass `:alt="decorative ? '' : alt"`.
  - The preset checks the field `seo` of every collection: `title` and `description` are a text or `null`, `noindex` is a
    boolean or `null`, any other member passes. A module list written by hand whose `kestrel-validate-jsonschema` entry
    has no schema for it stops the start with `preset/field-bounds-schema`; take the schemas from `presetSchemas()`. A
    schema of your own for `<collection>.seo` stays. `kestrel upgrade data` lists stored values the check refuses.
  - A schema you write by hand declares `"type": ["string", "null"]` where an emptied text is to become `null`; without it
    the text stays `""`.

  In a language other than the default one an emptied localized text stays `""`, on pages too, which show nothing for
  `""` and for `null`. See "Emptied texts" in `docs/consuming-kestrel-web.md`. Upgrade rule: `data/empty-texts` counts the stored
  texts, the rest by hand.
- Link addresses in a link field, in block props and rows, and in the default navigation are stored without control
  characters and without white space at their edges, and an anchor without its leading `#`; the answer of the write
  names each change in `_corrected`, and the admin says it at the field. An e-mail address with an umlaut domain typed
  in the admin is stored as typed, no longer as punycode; the public page encodes `mailto:` and `tel:` links, with the
  exported `mailtoHref` and `telHref` for templates of your own. Not reached: a link a site keeps in a JSON field
  without a schema, in a navigation schema of its own, or in a field type whose schema lacks the mark. Fix: mark the
  string with `"x-kestrel-address": "url"`, `"email"`, `"tel"` or `"hash"`. The
  link text is stored as typed, spaces included. `mailto:` trims each address, and `tel:` keeps what is percent-encoded
  already. Upgrade rule: none; a JSON field or schema of your own takes the mark by hand.
- Admin: a link field points out an e-mail address without `@` and a phone number without a digit, and warns where a
  link text or an anchor has no address to be saved with; such a link is not stored, and the text stays in the field
  until the form is left. Upgrade rule: none.

### Added

- Admin: after a restore of many entries that ran as a job, its result names the other languages and the used files of the
  restored entries that are still in the trash, each with the day until which it is kept, and offers to restore them. The job
  stays in the notice while there is something to offer, and its line there says so. A restore of a single entry also offers
  the languages that were removed on their own. A trash that cannot be read, or holds more than 1,000 rows, is reported as not
  checked. Needs a backend whose `bulk.job` answers `restored`.
- Admin: a file, an entry and a page with subpages can be deleted although they are in use. The question names the entries that use it, how many
  more there are that the account may not read, what visitors see there afterwards, which entries lose their address, and until when
  the trash holds it. The places are listed under "Broken references" at once, and a restore makes them whole. This holds for one entry, a selection,
  a folder, a job on the server and the trash.
- Admin: emptying the trash leaves what is in use, says how many that are and offers exactly those for deletion.
- Admin: a restore names the other languages of the entry and the files it uses that are still in the trash, with their date, and
  brings them back in the same step; what is gone for good is named with its field.
- Admin: a page whose parent page is deleted, and an entry of a collection whose page is deleted, are marked in the tree and the list, with the cause and what to do, and so is
  the choice in the settings.
- Admin: an entry that refers to something deleted can be saved. A duplicate leaves such a field empty and names it. A restored version keeps the reference,
  and may lie under a page that is gone.
- Insights: the live tab shows the number of broken references, with a link to the list.
- Admin: the check of an import names the fields of each entry that refer to nothing, relations included, and so does the report after it. The
  option to import such entries covers relations as well.
- Admin: a delete that would touch more addresses than `maxCascade` allows is named before it is sent, with both numbers and what to do.

- `definePreset({ singlesWithFallback: ['settings'] })` lets the public read of the named single collections show the
  default language's content where a further language holds `null`. Off by default; editor reads and exports are
  unaffected.

- Admin: where the website fills an empty localized field of a translation from the default language
  (`singlesWithFallback`, data files with `fallback: true`), the field says what the website shows there, also before
  the default language is published, and a button takes an emptied field back to the default language's content. No
  such line appears for an account that does not see the status.

- The default layout marks a site title and navigation labels taken from the default language with that language.

- `rules` on `textField`, `richtextField` and on text and rich text fields of a collection (`fieldOverrides`):
  `noEmptyContent`, `email`, `url` and, for text, `{ pattern, description }` in RE2 syntax with `maxLength`. The admin and
  the server check them; `kestrel upgrade data` lists stored values that break one.

- Admin: words, a fix and the place for a text in HTML the server does not read (`markup-too-deep`, `frames-too-complex`). A refused
  save marks the block, the row or the field, and names the language where the text stands in another one; the workflow says it at a
  blocked, a planned and a missed step, and a refused restore of a version or from the trash and the report of an import name it as well.
- Admin: an account that sees an entry, a file or an account in part is told where that matters: in the version history and before
  a version is restored, after a working copy is applied or an entry is duplicated, at a workflow step blocked by an empty field it does not see, and
  when a restore from the trash or an export is refused for one. The forms, lists, the upload and the media library offer what
  the account sees. An account that does not see when an entry was last saved opens it view only with this cause and the field
  to grant, and what would delete or publish it, run a workflow step or restore a version is locked with the same words, in
  the lists and the page tree too; `versionHidden` of a collection in
  `GET /admin/schema` says so. When the server cannot find out what the account sees, `GET /admin/schema` answers with
  that failure. Entries without a title it sees are named by their address. Where it does not
  see when they were saved or uploaded, entries are sorted by the first column, without the column "Updated", and files by name.
- Insights lists the boot notes of kestrel 7 apart from the warnings: findings a site gives something up for and need no fix.
- Admin: the list of automatic redirects says at a redirect that is not published why: its page waits for its new
  address to be rendered, a rule of an editor redirects the old or the new address, or the old address cannot be a
  redirect. One that still leads to an earlier address of its page names it. The list is read again when a rule is
  saved, and removing a redirect that is not published says what its old address answers then. Its headings stay in
  sight while it scrolls. `GET /admin/redirects/auto` answers `waiting`, `leadsTo`, `leftOut` and `rule`. New texts:
  `redirects.auto.waiting.*`, `redirects.auto.leadsTo`, `redirects.auto.leftOut.*`, `redirects.auto.unpublished`,
  `redirects.auto.unpublishedCount`, `redirects.auto.unpublishedSpoken`, `redirects.auto.confirmStillAnswered`,
  `redirects.auto.confirmWaiting` and `redirects.auto.confirmUnpublished`; `redirects.auto.to` reads "New address".
- Admin: an entry of the trash of which parts cannot come back, such as the value of a field the site no longer has, is restored
  after a question that names these fields and blocks with the cause. A yes sends exactly these names; when they are others by
  then, it asks again. That entries are public again stays a question of its own, asked after the one about lost parts, and a
  translation that follows its entry is asked about on its own. Where a restore replaced a state or a choice the site no longer
  has, the admin says what it was and what it is now, in the result of a job too. A field whose stored value no longer fits is
  named with this value. A status that has no name in the workflow reads the same in lists, the trash and messages.
  New texts: `trash.omit.*`, `trash.omitted.*`,
  `trash.translationName`, `trash.restoreDialog.alreadyNamed`, `trash.replaced*`, `trash.refusal.omit*`,
  `trash.problems.replaced*`, `reason.content.no-field*`, `reason.content.value-mismatch*`, `reason.content.value-taken*`,
  `reason.content.language-removed*` and `reason.bulk.omit-consent*`.
- `definePreset()` puts `validate.findUnrestorable:<collection>` in front of the question of both restores from the trash.
- Admin: a save, a publication and the restore of a version delete stored parts without a field only after a question that names
  them, and send the number of these parts (`?dropUndeclared=<number>`) only after a yes in the same save. So none goes unasked:
  not one another person stored while the form was open, not one a loaded copy or version does not hold, not one removed by hand,
  and not an empty one. Where the server counts others than the question named, it asks again and names the new ones by their
  place. Of a field too large to look into it says just that. What the same save takes out of
  texts is asked before, as a question of its own. It says apart how many hidden blocks visitors would see afterwards. A notice
  above the form names what is stored and no longer in the form, and the dialog about a change made meanwhile shows it as well.
  New texts: `ask.removal.counted*`, `ask.removal.shown*`, `ask.removal.confirmRestore`, `ask.removal.leadRestore`,
  `ask.removal.fixRestore`, `ask.removal.undo`, `ask.removal.block`, `ask.removal.more*`, `ask.removal.again`,
  `ask.removal.unread*`, `ask.removal.field`, `stray.hidden`, `stray.empty`, `stray.unknown`, `stray.missing.*` and
  `editor.conflictStrays`. The messages about an import, a bulk action and the delivery call such parts values there is no field
  for, too, instead of content without a place on the site.
- Admin: the notice about a stored value without a field and the question before a save name an entry such a value refers
  to with its kind and title, as they name a file, also an internal link or a reference deeper in a value. Of several
  references in one value the first three are named and the rest counted. The copy button copies the whole title. New
  texts: `stray.entry`, `stray.referenceMissing` and `stray.referencesMore_*`.
- Admin: after a restore from the trash, a job of restores or the restore of a version, the admin names what came back without a
  field and says that it is still stored and goes with the next save, and that files used only there are no longer protected from
  being deleted. New texts: `trash.undeclared*` and
  `trash.problems.undeclared*`.
- `kestrel upgrade data` finds what the blocks no longer declare by the rule the server refuses a write with. A member a block or a
  link does not know, and a type that is gone inside a value, have a finding of their own (`unexpected-part`) that says to move or
  drop it, instead of one that asks to correct the value.
- Admin: words, a fix and the place for a text in HTML the server does not read (`markup-too-deep`, `frames-too-complex`,
  `formatting-too-complex`). A refused save marks the block, the row or the field, and names the language where the text stands in
  another one; the workflow says it at a blocked, a planned and a missed step, and a refused restore of a version or from the
  trash and the report of an import name it as well.
  For an SVG file the upload says at the file why it is refused (`markup-too-deep`, `style-too-complex`, `copied-styles-too-large`).
  New texts: `reason.markup.*`, `reason.svg.*`, `workflow.blocked.*`, `workflow.scheduleFix.*`, `workflow.missedFix.*`,
  `transfer.unreadFix.*`, `blocks.textFailed*`, `editorStatus.failure.text`, `editorStatus.failure.fixText`, `editorStatus.failure.fixFrames`
  and `editorStatus.failure.fixFormatting`.
- Admin: System → Delivery names a block a render failed on by the label of its type, as the editor does, and not by its technical name.
- Admin: System → Delivery says at llms-full.txt how many pages it lists without their text, why and what to do, and links them.
  The badge of the index files then reads "Incomplete". New texts: `delivery.withoutText*` and `delivery.statusIncomplete`.
- Admin: a page whose failed render no other attempt can repair (a text over a limit, a block type without a component, data the site
  does not have) counts as failed and not as waiting too, no message says that it is tried again, and System → Delivery offers
  "Retry failed re-renders" only where that can help.
- Admin: a refused restore from the trash and a step that cannot be planned name the place of such a text as the editor does ("Text
  (position 2) › Body") and give the fix; why a step cannot be planned stands in a line of its own. New texts:
  `workflow.scheduleNotLive` and `trash.unreadFix.*`.
- Admin: while a page has a working copy, the texts on its failed render are about the live version, which is the one that failed: a
  block is named by its type and position without the text the copy has there, and the fix is made in the copy, which may hold it
  already, and online once the copy is published. A field of the page a render left out is a link that leads to it, as a block is.
  New texts: `editorStatus.failure.live.*`, `editorStatus.failure.copy.*`, `editorStatus.failure.step.applyCopy` and
  `editorStatus.failure.step.handOverCopy`.
- `kestrel-renderer-nuxt`: a `RenderProblem` can have the kind `text`, for a text in HTML that is left out, with `field`, the JSON
  Pointer to it, and as `code` the reason a write with it is refused with. `renderFailureOf()` reads both back, in `blocks` or, for a
  text outside the blocks, in `texts`.
- The rich text editor says where it cannot keep the numbering of a list, an item with a number of its own or a list
  that counts backwards: below a paste, and on a stored text before it is changed.
- A numbered list keeps the number it starts at and its kind of numbering (`1`, `a`, `A`, `i`, `I`): a list typed as
  `3.` or pasted as `a)` is stored and shown that way. Needs the kestrel release that keeps `start` and `type` of `ol`.
- A text field of content, a media text and the text of a link say when they hold a control character: which one and,
  outside rich text, where. The button takes them out of that field; saving and publishing work with them as well.
- A field of one line whose stored text holds a line break shows a space there and says so.
- `defineBlock({ offered: false })` keeps a block type but no longer offers it in the admin: the "Add block" dialog leaves it out, also in
  its search, its favorites and the recently used, while the blocks of it that pages hold stay editable and are delivered.
  The editor says so at such a block (`blocks.notOfferedNote`). The server accepts the type as before. See section 5 of `docs/consuming-kestrel-web.md`.
- The admin says what it or the server changes in a name or an address, and changes nothing silently. A user name, a file or
  folder name and the address of a redirect take the form the server stores as soon as the field is left, with a line under
  the field: "Spaces removed.", or the characters it cannot store. A field nobody changed keeps what it holds. A message
  after the save repeats a correction only when the form closed before the field could show it. After a write, the admin
  names what the answer lists in `_corrected`, with the first places, what was changed there and how many more there are:
  in the editor above the fields, with a way to each field, else in the message that says what was
  done, which then stays until it is dismissed. The result of a job over many entries that corrected a value links those
  entries and stays until it is closed. The address of a redirect says it itself. What cleaning took out of a text or an SVG is named by its elements and attributes.
  That covers entries, working copies, workflow steps, versions, accounts, folders, files, the start and the end
  of a job over many entries, and the report of an import. A form never sends the corrections back.
- The media library shows an uploaded file under the name it is stored under, and says so where a part of the name is
  missing or cleaning took something out of it, per file, and with the number of files. An upload refused because its
  shortened name exists says that.
- Control characters in the name of an account, which show nothing, are shown by their code: `max[U+0007]`.
- The admin says before a save that a name is too long, at the field, with the limit, a counter and what to do, and cuts
  nothing: 200 characters for a user name, for the tool and for the model of a file, 255 for the name of a file, 1024 for a
  folder with the folders above it, 64 for a sign-in code. A name that is stored already stays until it is changed. A refusal of the
  server for its length names the field and the limit as well. The button stays usable, and a click leads to the field. The
  name of a file is stored in up to 200 bytes, which is what its counter counts: a letter of a–z takes one, a letter of
  another script two or more. A longer name is cut to that when the field is left, with a line that says so and why.
- The name of a folder that is refused names the characters that are not allowed, such as a slash, and what is.
- An export the server refuses, because an import could not read an entry back or a reference field holds no reference,
  lists the entries with the cause, the fix and a link to the account, the file or the page, 50 at a time. `/admin/system?tab=users&account=<id>` opens an account. The new route
  `readTransferExportReport` (`GET /admin/transfer/exports/:id/report`, `transfer.export`) answers the report of an export.
  The report and the file of an export somebody else created say so, with what to do instead. Any other refused download
  names its cause as well.
- A media field names the sizes the site shows its picture in: `mediaField({ accept: "image", imageSizes: [...] })`,
  also in repeater rows, and by name through `fieldOverrides.<field>.options.imageSizes` of a collection. The crop
  editor opened from the field shows the ratios of those sizes first. The build fails for one size name with other
  numbers in two places and for a name nothing declares.
- The admin points out a picture that is too small for the sizes of its field, at the field and in the library opened
  from it. It refuses nothing. It also appears on existing content, for a field with sizes of its own and for the
  single picture field of a block with `imageSizes`; `sizeHint: false` switches it off for a field.
- The crop window says in the same form when a crop is too small: the pixels it has, the pixels needed, the use and
  what to do, instead of naming the size.
- Admin: a one-line text input says when line breaks of a pasted text were replaced with spaces.
- Admin: the address field counts its characters and refuses more than an address can have (255) before the save,
  with the bound and the step; a stored longer address is only warned about while the save does not send it (a live
  entry with a working copy sends it, so there it is an error). `error` and
  `warning` of `KestrelUiField` also take a message with its fix; `counterWarning` marks the counter beside an error
  too.
- `min` of a `choiceField` and a `mediaField` with `multiple`, and `min` and `max` of a `relationField` with `many`,
  checked by the server and before the save by the admin. At its `max` a relation field offers no further entry and says
  why. `min` or `max` of a relation without `many`, and `min` of a choice without `multiple`, throws in the factory. A
  field factory that refuses its options now fails the build with the file, the prop and the cause.
- While kestrel rebuilds its reference index, the server works and the admin says what waits for it. Delete dialogs, the
  media trash, usage lists, bulk results, **Broken references** and the dashboard show the cause and the step instead of an
  empty list or "not used", the buttons that delete what might still be in use are locked, **System** shows the progress,
  and the lock lifts without a reload. Moving a file to the media trash and deleting one translation stay open, as the
  server allows them. What the admin asks again on its own does not keep an idle session alive. Entries a run did not do
  for this reason are listed and counted as not run. `/api/health` and `/api/ready` carry `progress`
  (`{ what, percent, failed? }`) while such work runs, also for callers without sign-in. The new text keys start with
  `pause.`, beside `refs.progress`, `refs.progressLabel`, `refs.pillWaiting`, `refs.pillFailed`,
  `list.notRunTitle`, `list.notRunCount`, `media.remove.notRun`, `media.remove.retryFiles` and
  `media.remove.unverifiedPlural` (`media.remove.unverified` now speaks of one file); check texts of your own languages for them.
- While a migration of the database is not applied, the same places name that as the cause, without waiting or retrying;
  administrators also see the ids of the migrations.
- While kestrel rebuilds the stored page addresses, a refused save, delete or mount says so, with how far it is, and an
  entry of a run counts as not run, also one a job gave up on for it. **Paths** and **Publish all** say what to do
  where they are refused because the addresses are not ready or changed meanwhile
  (`reason.site.rebuild-outdated`, `reason.delivery.paths-*`), as a warning where the refusal passes by itself.
- New preset feature `bulk` (off by default): publishing, withdrawing, a workflow step or deleting many entries as one job
  the server runs, one entry after the other, also after the browser was closed and after a restart. Each entry runs the
  pipeline of the single action, a project's own version included, with the rights the person who started the job has at
  that moment, and with the same events and audit entries, the latter without a client address. The feature sets up `@michaelthielemann/kestrel-bulk-default`
  and adds a start route per action (`POST /admin/<collection>/bulk/<action>`, the permission of the action), the routes
  `GET /admin/bulk-jobs`, `GET /admin/bulk-jobs/:id` and `POST /admin/bulk-jobs/:id/cancel`, `/retry` and `/remove`,
  which reach only the caller's own jobs, `advanceBulkJobs` (every minute), `removeUserBulkJobs` (on `user.deleted`) and,
  with `eventsQueue`, the lane `bulk`. With `inbox`, a job that ended with failed entries or was stopped sends
  `bulk.finished` to the person who started it. `GET /admin/schema` names the start routes per collection in `bulk`, that
  of a transition in `transitions[].bulk`.
  Moving files into a folder and deleting them for good, with the media trash only those in it, run as jobs too
  (`POST /admin/media/bulk/move` and `/delete`, `mediaBulk` in `GET /admin/schema`). With the `trash` feature so does
  restoring entries with their translations, and taking a bulk delete back (`POST /admin/<collection>/bulk/restore`, the
  right to write the collection).
  `presetBulkConfig()`, `bulkQueueConfig()` and `bulkActions()` (`#kestrel/pipelines`) serve a hand-written module list,
  and the preset reports `preset/bulk-lane`, `preset/bulk-attempts`, `preset/bulk-no-routes`,
  `preset/bulk-source-missing`, `preset/bulk-source-unrouted` and `preset/bulk-not-derivable`. `create-kestrel` lists the feature; see "Actions on many entries" in
  `docs/consuming-kestrel-web.md`.
- `DELETE /media/trash/:id` (`purgeMediaItem`, `media.delete`) deletes one file from the media trash for good. It answers `409
  CONFLICT` for a file that is not in the trash (`details.reason` `not-trashed`) and for one in use without `?breakReferences=<n>`. Upgrade rule:
  none, by hand; a project that restricts `purgeMedia` with an override of its own does the same for `purgeMediaItem`.
- Admin: German and English texts for a file name the folder already holds (`reason.media.name-taken`) and a file that is no
  longer in the trash (`reason.media.not-trashed`).
- `DELETE /<collection>/:id` takes `?expectedUpdatedAt=`: an entry saved since that version is not deleted and the answer is
  `409 CONFLICT` with `details.reason` `stale`. Without the parameter it deletes as before. The preset runs
  `content.expect:<collection>?optional` first in the atomic group of every `delete<Name>`; an override of your own that leaves
  the step out ignores the parameter.
- Admin: with the feature `bulk`, publishing, withdrawing, a workflow step or deleting more than 20 entries of a list
  starts a job. A line at the foot of every admin page shows how far it is, also after the tab was closed and opened
  again, and leads to the result with every failed entry, its cause and what to do. The limit is
  `runtimeConfig.public.kestrelBulkThreshold` (`NUXT_PUBLIC_KESTREL_BULK_THRESHOLD`). Up to it, and without the feature, the
  browser sends one request per entry as before and ends in the same result. New text keys `bulkJob.*`; a line that was
  closed is back once the page is loaded again, until "Remove job" in the result takes the job off the server.
- Admin: with the feature `bulk`, the selection bar of a list offers to choose every entry of it, "Select all 480", up to `maxEntries` of
  `bulk-default`. `GET /admin/schema` names that limit as `bulkMaxEntries`; for a longer list the bar says what to do instead.
  Single entries can be taken out again on any page. See "Choosing every entry of a list" in `docs/consuming-kestrel-web.md`.
- Admin: the media library offers the same for the files of a folder, a search or a type filter, "Select all 480 files", and
  with the usage filter for the files that are or are not in use. A chosen file stays chosen on every page of the listing.
- Admin: files and folders of the media library can be moved without dragging: "Move" in the selection bar, the context menu
  and the file details asks for the target folder. A drop that takes along files the page does not show asks too. New text
  keys `media.moveTo.*`.
- Admin: without the media trash, deleting more than 20 files from the library starts a job as well. The dialog counts the
  files the page does not show, those in use, and those whose use could not be checked.
- Admin: the dialog that deletes media says first what becomes of the files. Without the media trash its title and button
  say "permanently" and name the same number. New text keys `media.remove.title.deleteUnused`, `.deleteUnusedPlural` and
  `.deleteUpTo`; `media.remove.title.trash` is gone, the title reads `media.remove.title.delete` with the trash and
  `media.remove.title.purge` without it. The context menu of the library counts files as files: `media.menu.deleteWhat`
  takes `{what}` and replaces `media.menu.deleteN`.
- Admin: the dialog that deletes media names the folders and their files where it asks whether to delete the content too, and
  says what stays without the tick. Title and button follow the tick: without it a folder that is not empty is neither
  counted nor sent, and where nothing else is chosen the button is blocked. The button waits until the contents of the
  folders are read, and they are read again on confirming: when they hold more than was counted, nothing is deleted and the
  dialog asks again; when they cannot be read, it says why. With the media trash the dialog says that the
  content of a folder goes along, and so does the message after the move. The final delete from the trash looks up the use
  of the chosen files, names and sends the unused ones alone, and offers only closing where all are in use. A file or folder
  that a final delete without the trash could not remove shows the cause and the fix that lists show for a failed entry.
  Messages of the library say files or folders, and items only for both; `media.trash.restored` now says files. New text
  keys: `media.remove.contents*`, `.someInUseTrash*`, `.someFoldersInUse*`, `.someFoldersFailed*`, `.keptFolders*`,
  `.keptItems*`, `.counting`, `.uncounted`, `.reading*`,
  `.readLate*`, `.changed*`, `.unread*`, `media.trash.movedFolders*`, `.movedInside*`,
  `media.deletedFolders_*` and `media.deletedItems_*`; `media.deleteRecursive` is gone.
- Admin: the dialogs that publish, withdraw or delete chosen entries say how many of them the page does not show, how many have a
  working copy and what happens to it, how many on the page other people have open, and what becomes of their input.
  An entry that could not be checked is counted as possibly affected. A single entry that the page does not show no longer changes
  without the dialog. A delete without a trash warns of the working copies that are lost with the entries.
- Admin: `KestrelUiBulkBar` has the slot `note` for a line under its actions. An action takes `progress`, a text shown in place
  of the label while it loads, and `beside`, which draws it beside the count.
- Admin: with the feature `bulk`, moving more than 20 files to a folder, deleting more than 20 files of the media trash for
  good and restoring more than 20 entries from the trash of a collection start a job too. Restoring asks once, with the
  number, where entries would be public again. The result leads to the files in the library, says where the outcome for a
  file is unknown, and lists the translations of a restored entry that stayed in the trash with the cause of each.
- Admin: a job that moved entries to the trash can be undone from its line and its result ("Undo", or "Undo the delete" where the
  job did not run to its end), also after the page was loaded again, until the line is closed.
- Admin: the bell words `bulk.finished`, the message about a job that did not get everything done, and opens the result of the
  job (`/admin/<collection>?job=<id>`, `/admin/media?job=<id>`). New text keys `inbox.job.*`.
- Admin: what keeps an entry in the trash (a taken address, a value that must be unique, missing entries or files) is told
  as a cause, with the fix set apart, also for a translation that stayed there when its entry came back. A taken value is named
  with its field, and leads to the entry that has it. The texts `trash.refusal.path`, `.pathUnknown`, `.unique`, `.exists`, `.confirm`,
  `.stale`, `.gone` and `.references` each gain a `.fix`; `trash.refusal.left` and `trash.refusal.uniqueField` are new. Upgrade rule: none, by hand; a project that overrides
  one of these texts moves the advice in it to the `.fix` key.
- Admin: German and English texts for every reason `@michaelthielemann/kestrel-bulk-default` gives for a refused start, a
  failed entry and a stopped job (text keys `reason.bulk.*`, `reason.bulkEntry.*` and `reason.bulkStop.*`).
- `kestrel backup`, `status`, `restore` and `update` learn from the project where the site keeps its files: the layer's `ops`
  hook answers `blobAreas`, collected from the modules `kestrel.config.ts` lists with their settings, and from
  `export const blobAreas` in `kestrel.config.ts` or `shared/model.ts` for modules of the project.
  `app.replicaPrefix`, `app.mediaPrefix`, `app.deliveryPrefix` and `app.derivedPrefixes` in `kestrel.environments.json` are
  not needed any more. When the configuration does not load on the machine that runs the command, the hook answers the
  reason in `blobAreasProblem`, and those prefixes apply. A listed module without a file the project or the layer finds is
  named there too, beside the areas of the others.
- An import whose prepared media files are gone, as after a restore, ends as failed, and the admin says so and what to do.
- The boot warnings under Insights label the module and the check of a warning, and their help text names the
  configuration of the website as a source (text keys `insights.bootWarnings.field.module` and `.check`).
- `preset/hand-written-modules`: a warning for a project whose module list does not come from `presetModuleConfig()`,
  so that derived settings and upgrade rules do not reach it. `kestrel check --fail-on warning` fails on it.
- What the preset, `presetModuleConfig()`, the config helpers and the layer's own checks have to say at start are boot
  warnings: each is logged once with the fix as `hint`, listed under Insights and in `GET /admin/insights/manifest`
  as `host-warning` with its `check`, and reported by `kestrel check`. Needs `kestrel` 7. The messages state cause and
  fix apart, and `PresetProblem` has `hint`. See `docs/consuming-kestrel-web.md` §4, "What the server says at start".
- Insights → Live answers first whether the server has a problem: a line above the figures says that no value is over
  its warning level, or lists what was wrong in the last 60 minutes, with what followed from it, a link to the pipeline,
  step or group that may be the cause and, where it is known, the fix. A call or an atomic group the database gave up on
  is reported from the first one on, for an hour. It also says when the server has stopped measuring, or when the
  counters on show are old. Below, "Server load" shows memory, CPU, event loop and database as figures with an
  explanation each, as curves of the last 60 minutes or since the start, and as a table. A minute the server could not
  measure is a marked gap, never a zero. A table of the atomic groups shows which one holds the database longest, and the
  tables of pipelines and steps have a column for the longest run. The `insights` feature adds the pipeline
  `insightsLoad` (`GET /admin/insights/load`, `insights.read`); the warning levels are in `docs/insights.md`.
- `KestrelUiTrendLine` draws a small curve with gaps, a bound, a limit and a text alternative, `KestrelUiTrendKey` explains
  its marks, and `KestrelUiStat` has a `help` slot for an explanation behind a button beside its label and a `warning`
  line below its value. A row of `KestrelUiTable` with the class `ui-table__row--marked` is the one a link led to.
- A `KestrelUiTableScroll` that only scrolls down is a named region with a tab stop too, so the keyboard reaches its rows.
- `KestrelUiRelativeTime` takes `now`, the time it counts from, for a view that goes on counting while nothing new comes.
- The deployment guide has a section "Hardening" (§7.6): a systemd drop-in that limits the service, the user mask for each
  way nginx reaches the pages, TLS between a proxy and a server on two machines, a policy for the app's S3 key per prefix,
  and the outgoing connections a firewall has to let through.
- Admin: two people who change the alternative text, title or description of the same file no longer overwrite each
  other. The second save compares both versions and asks which one to store, as for entries; a new name, folder or file
  and a change of another text go through without a question and stay. For a file deleted meanwhile the input stays to
  be copied, and nothing that needs the file is offered. Whoever leaves the media library before the answer arrives
  reads which file was not saved and why, a conflict, a deleted file, an error of the server or no connection, in a
  message that stays until it is closed and copies everything typed, a new name and origin included. This applies to the
  detail column and to the file dialog, accepted suggestions included. `KestrelMediaViewer` takes `errorTone` and
  `fileGone`, `ToastPort` the optional `errorWithAction`. An action of a toast with `done` keeps the toast open and
  confirms itself on its button.
- Admin: the report of an import names the files whose stored texts it kept, each kept text next to the one of the file
  (`transfer.reason.text-kept`, `transfer.note.textKept`).
- `kestrel update` knows that a replicating project needs `KESTREL_REPLICA_SITE_ID`: with a call of
  `envReplication()` in `kestrel.config.ts`, the layer's `ops` hook names it in `requiredEnv`. When neither the app's
  own variables nor the configuration of the release hold a value, `update prepare` warns, and `update deploy` asks
  `missing-env` before it stops the app; `"missing-env": "accept"` in the file for `--answers` answers it for an app
  that gets the value another way.
- `kestrel upgrade data` lists live entries with an empty required field as `data/required-gaps`, and the preset warns
  with `preset/required-not-judged` about a hand-written schema that names `required` without `x-kestrel-filled`.
- An update of a layer project goes back on its own without further setup: the layer's `ops` hook names the tables
  of its modules that hold only instance state in `instanceStateTables`, and `export const instanceStateTables` in
  `kestrel.config.ts` or `shared/model.ts` adds tables of the project's own. It goes back only when the new release
  saved no stored content, and the first update to a release that adds and fills a table at its first start is held
  when its verification fails, also when the table is named.
- The admin words the reason the server names for a failure: what failed, why, and a fix where one is likely right,
  in German and English. Somebody who may not manage the system reads no log and no reason name and is referred to an
  administrator.
- System → Delivery, System → Events and the recorded failures in the insights show the English text of the server
  folded under "Server message", below a cause in the admin language or, where the server names no known reason,
  below a sentence that says so. A referral to an administrator stands on the "Fix" line. A refused cascade, a stopped
  export and a save that would empty a required field of a live entry, which reads as a warning naming the fields, say
  what to do on that line too.
- System → Delivery lists failed and withheld outputs by cause, says how many failures the lists leave out, and names
  failures of content types the model no longer knows and addresses with files no page owns. Every content type has a
  `<type>TypeStatus` route (`pageTypeStatus` for pages), `GET /admin/delivery-status/<type>`, for whoever manages it.
- `presetModuleConfig({ presence: { inLists: true } })`, off by default: the page list, the tree, collection lists and the overview mark the entries someone is editing and name the person, for everyone who may write the collection, without opening them. The System page says whether it is on. See "Who is editing, in lists" in `docs/consuming-kestrel-web.md`.
- The admin UI kit has `KestrelUiRowList`, `KestrelUiFactList`, `KestrelUiLoadingText`, `KestrelUiDisclosure`,
  `KestrelUiCode` and `KestrelUiStatusDot` for custom field components and admin pages, `KestrelUiBadge` has
  `variant="outline"`, and `KestrelUiActionMenu` draws its own button when it gets no content for one
  (`docs/architecture.md` § UI kit first).
- Admin pages show code, identifiers and lists of facts in one form: the insights pages, the replication notes, the
  error reference in the editor status, the save conflict dialog and the version differences use the kit parts, and
  inline code in formatted text has the same surface as `KestrelUiCode`.
- Boot warnings in the insights start folded with their number in the heading; opened, they scroll in a box of their
  own instead of pushing the tabs out of view. A busy action menu does not open by click or key with any trigger, and
  step cards show that they fold.
- On narrow screens a long label no longer squeezes the value beside it to nothing, and the preview of an earlier
  version shows its loading text instead of an empty white area.
- After a workflow step, a restored version, an applied working copy and a change made elsewhere, the editor follows
  the delivery as after a save, so the status no longer keeps the earlier "Live" or "Not live" while a queue runs. After a change made elsewhere the
  step buttons follow the stored status too.
- A failed render with attempts left is shown in the editor as failed and tried again, both while the editor follows
  it and in a newly opened tab. A caller without `publishStatus` follows no delivery. The second click of a double click
  on a step button no longer closes its dialog.
- The admin words every failure code of the image variants and every replication note of Kestrel 7;
  `render-crashed`, `render-over-memory`, `replica-unused`, `restore-applied` and `restore-superseded` are new. A
  message states what happened, why, and what it means for stored content; the fix stands apart under its own label,
  where one is likely to help. The fix for who may change the system names the setting; others read how to replace the
  file where the fault can be in it, else that an administrator should be told. What a restore loses is said beside the
  steps, which are folded under Instructions; a restore of the backup offers the way back only when the note names the
  kept database. The new keys `fix.label`, `replication.fix.*`, `replication.effect.*` and `replication.note.*` can be
  overridden like any admin text.
- While image variants have finally failed, the overview shows their number, the most frequent cause and a link to
  System, Images to who may open it.
- `docs/deployment.md` covers `isolation.process`, `isolation.memoryLimitMb` and the systemd `OOMPolicy`.
- The delete dialog of the media library no longer says that used files cannot be deleted, which is not true without
  `references.guard:media` in the delete pipeline; it says that the delete is final, and the check names what uses the files.
- The editor waits for the render of its own save by the version the publish status names (`sourceUpdatedAt`), so
  an earlier render no longer ends the wait, and a correction saved after a failed render is not reported as failed
  while it is still queued.
- The pipelines `linksReportScope` and `referencesReportScope` answer whether a report leaves rows out for the
  caller; the admin schema asks them instead of checking the permissions itself, and a failed answer counts as
  filtered.
- A save that would make the page tree invalid (a home page with subpages or a mounted collection, a parent chain
  deeper than allowed, a page below the home page, a parent for the home page) is worded in the admin language, in
  the editor, at the mounts field of the settings and when an entry is restored from the trash.
- The delete dialog of an entry says before anything is sent whether one translation can be removed, and why not:
  it is the only one, it is live, published pages below would lose their address (up to five named by title, the rest
  counted), or the entry would be left without a valid address or parent. The referrer pipeline of one entry asks
  `content.translationRefusals`, `workflow.translationRefusals` (with a workflow) and `site.translationRefusals`
  (routed collections) about the delete pipeline of the translation. An overridden referrer pipeline is left as
  written, and then the delete alone decides.
- Site search from the static export: `presetModuleConfig({ search: true })` has delivery-static write
  `_search/<locale>.json`, serves it at `GET /_search/:file`, lists its export under System → Delivery, and
  `create-kestrel` sets it in a project with `delivery`. Off by default; an existing project is composed as before.
  `application/json` belongs in the host's `gzip_types`, and `/_search/` in its rules. A host that adds the type and
  also proxies `/api/` needs `gzip off` in that location: compressing answers that hold tokens is how BREACH reads
  them.
- Collections as data files: `shared/data.ts`, built with `defineCollectionData()` from `#kestrel/collections-ui`,
  names per collection the fields everyone may read, and the export writes them as `_data/<collection>/<locale>.json`,
  also for a collection without pages. The names are checked against the content types while you type them. Pass the
  value to `presetModuleConfig({ data })` and `definePreset({ data })`; the start stops for a field that visitors may
  not read through the API, unless `confirmPublic` names it, and for a hand-written module list whose `liveWhen` leaves out
  a condition of `where` (`preset/data-where-differs`); the upgrade rule `preset/data-public-beyond-grants`
  (information) lists what was confirmed. The Node server answers `GET /_data/:collection/:file`, and System →
  Delivery shows the export as "Data files of the collections". The start also stops when `serveData` is excluded or
  `shared/data.ts` names a collection without data files, and `kestrel check` reports the latter as `site-data`. A host
  needs a rule for `/_data/`. Off until a collection is named. See "Collections as data files" in the consumer guide.
- `useCollectionData('team')` in the public layer lists the entries of a collection from its data files, typed by
  `shared/data.ts`, without `await` and without a request to the API: `items`, `item`, `total`, `status`, `error`,
  `refresh()`, `showMore()`, `reveal()`, `query`, `marked()`, `markedHtml()` and `anchorOf()`, with the options `filter`,
  `clearFilter`, `sort`, `limit`, `search`, `anchor` and `locale`. With `anchor` the list follows links to its entries. The first entries are in the HTML; the browser loads a file only when more is needed. The server log warns when
  a list without a `limit` puts more than 100 entries into a page. `#kestrel/consumer-data` resolves to
  `shared/data.ts`. See "Listing and searching a collection" in the consumer guide.
- With `search` and hits from more than one collection, each has a name visitors read beside the hits, in every language
  of the site: the plural in `shared/collections-ui.ts`, or your own in `search: { labels }` of `presetModuleConfig()`. The
  start stops for a collection without one and names it, or the missing `collectionsUi` of `presetModuleConfig()`.
- The start stops when a hand-written `reservedPaths` of `site-default` or `redirects-default` leaves out `/_search` or
  `/_data` while the export writes them (`preset/export-path-not-reserved`): a page or a redirect could take their address.
- `unlistedPaths` in `presetModuleConfig()`. `sitemap.xml`, `llms.txt`, `llms-full.txt` and the search index files name
  or contain every delivered page, `llms-full.txt` with its whole text: a folder that only the web server protects is
  open in them unless it is listed here. This holds for existing sites with `llms-full.txt` too.
- `useSiteSearch()` in the public layer searches a site's pages in the browser, from the index file
  `/_search/<locale>.json` of the static export: ranked hits with marked words, typo tolerance, word starts and words
  inside compounds, German umlaut spellings. It renders nothing and sends no search term anywhere. With
  `useSiteSearch({ fragment: 'suche' })` a link such as `/suche#suche=Anfahrt` repeats a search; off by default. The layer depends on
  `minisearch`, which only a site that searches loads. See "Site search" in the consumer guide.
- The site search tells hits by their collection: `useSiteSearch()` returns `collections` with the number of hits of each
  one, `collection` to narrow the hits to one (also an option, for a search in one collection alone), `totalOfAll`, and on
  each hit its `collection`, a `key` and `lang`. The search block shows the collection on each hit and radio buttons with the
  numbers above the list; an editor can turn them off. New site texts: `searchFilter`, `searchAll`, `searchEmptyCollection`.
- Entries of a collection without pages are hits of the site search when `shared/data.ts` names their `search`: a hit opens
  the page of the entry or its place in the list that shows it. `incomplete` says that a data file is missing;
  `retry()` fetches it again, and the search block offers that. A page that only repeats an entry that was found is no
  hit beside it, but stays one in its own collection. New site text: `searchIncomplete`; `searchPartial` now reads "No result contains all the words."
- `create-kestrel` writes a search block, `app/blocks/Search.vue`, with its components `app/components/SiteButton.vue` and
  `SiteField.vue`, into a project with `delivery`, and the site texts
  gain `searchLabel`, `searchMore`, `searchLoading`, `searchEmpty`, `searchResults`, `searchResultsOne`,
  `searchPartial`, `searchHint`, `searchError`, `searchRetry`, `searchUnavailable` and `searchNoScript`.
- The media library shows the progress of the listed images that are still being rendered, in the grid and in the table,
  also after a reload. The crop
  editor says that the crop is saved while it waits, and its notice of a slow rendering stays until it is dismissed.
- The preview of a stored version shows a placeholder where `<KestrelImage>` has an image the media library no longer
  has. Projects replace it
  with their own `KestrelMissingImage`, and its text is the site text `previewMissingImage`.
- A start that applies `KESTREL_RECOVERY_USERNAME` and `KESTREL_RECOVERY_PASSWORD_HASH` leaves, with `audit`, an audit
  entry under the identity `recovery` and, with `inbox`, a message for the account.
- The upload dialog of the media library says when a dropped folder goes into a folder of the same name that is
  already there.
- When the media library or the media picker cannot load its files or folders, the error message offers to load again
  and keeps the error id apart, with a copy button.
- The replication card of the admin words the notes `wal-lost`, `earlier-loss`, `files-check-failed` and
  `restore-rejected` of `kestrel-replication-sqlite`; `wal-lost` shows as an error.
- `presetModuleConfig()` takes `redirectedFiles` (`"keep"` by default, `"remove"`): what static delivery does with the
  files of an address a redirect rule covers.
- With `redirects` and `delivery`, the pipeline `requeueRedirectCoverage` re-renders the pages a change of the
  redirects concerns: those a rule now covers and those that were redirected.
- An optional lock file for the block schema, `schemas/pages.body.lock.json`: when the project has it, `nuxt build` stops if a block
  or prop is removed, a field type changes, a prop becomes required without a default, a required prop loses its default or
  the default changes of a prop that the condition of a required prop reads, and names the changed blocks.
  A new file in `migrations/` named after the lock's newest one lifts the stop; `KESTREL_BLOCKS_LOCK=release nuxt build` accepts the change,
  rewrites the lock and prints the diff, and creates the file when there is none. `nuxt prepare` and the dev server only warn,
  and `kestrel check` reports `block-lock` (a warning when only a migration lifts the stop). Without the file nothing is compared. See "Lock the block schema" in `docs/migrations.md`.
- `definePreset()` takes `patches`: steps inserted into a composed pipeline with `pipeline`, `steps`, `at` and `anchor`, applied
  after the feature patches and before `overrides`, so a pipeline keeps its guard steps and atomic groups where an
  override would replace the whole list. A failing patch is `preset/patch`; one for an overridden or excluded pipeline
  is `preset/patch-replaced`, and a guard step it added that the override drops is still `preset/override-drops-guard`.
  Without the option nothing changes. See "Options" in the consuming guide.
- `contentModel` takes `renames`, `dropped` and `droppedLocales`, which `presetModuleConfig()` hands to
  `content-default` unchanged and only when set. They acknowledge a field, a collection or a locale that the model no
  longer declares, which Kestrel 7 reports at every start, in `kestrel check --db` and in `kestrel update` until then.
  See "Renaming a model field" in `docs/migrations.md`.
- Working copies for live pages: with `revisions: { workingCopy: true | [collections] }`, saving a live entry stores a
  working copy, and a person with the right to publish applies it from the editor; with four eyes the person who saved
  it cannot. The editor, the badge in the list and the page tree, the list filter, the history drawer ("load into the working copy") and the discard
  confirmation follow it. A copy whose page changed meanwhile is merged against the page in the conflict dialog before it is applied. The preset refuses a collection whose status field or live state the revisions module's one `statusField` and `liveStatuses` do not match. Without the option nothing changes. See "Working copies for live pages" in the consuming guide.
- The page history compares two versions and previews one. The details pane has a "Compare with" select (the editor or
  any other version), "Differences" opens a dialog with the changed fields and blocks, and "Preview"
  shows the stored content as the website renders it, without touching the editor. Text and richtext differ word by
  word (added text underlined, removed text struck through, both read out by screen readers), the rows of a repeater
  are compared row by row, nested repeaters included, and a long unchanged stretch is folded.
- System > Images removes the metadata of the stored images: a button asks for a confirmation (the stored originals are
  rewritten for good), walks the library page by page with a stop, and reports the cleaned, unchanged and failed images,
  the public copies still to repair and the originals that wait. The preset composes the pipeline `stripStoredMedia`
  (`POST /admin/media/strip-stored`, `media.manage`) while `media-default` strips image metadata. Admin strings
  `media.strip.*` and `media.failureReason.*`.
- A trash or restore that moves only part of the items reports the ones that failed and the public copies that could not
  be written, and offers a retry for the copies. A later undo, restore or move of the same files withdraws the retry.
  Admin strings `media.trash.copyFailedTrash`, `media.trash.copyFailedRestore`, `media.trash.copyRetry`,
  `media.trash.copyRetryAgain`, `media.trash.copyRetryStale`, `media.trash.copyDone`, `media.trash.namesMore`,
  `media.trash.copyStillOnline`, `media.trash.copyStillUnwritten`, `media.trash.unnamedFile`, `media.trash.movedItems`,
  `media.trash.movedItemsPlural`, `media.remove.title.partlyMoved`,
  `media.remove.someNotMoved`, `media.remove.someNotMovedPlural`, `media.remove.someItemsNotMoved` and
  `media.remove.someItemsNotMovedPlural`.
- An upload refused because the image's metadata cannot be removed (AVIF, HEIC, TIFF, JPEG XL, an unreadable JPEG or
  PNG) says to convert it to JPEG or PNG. Admin strings `media.upload.metadataFormat`, `media.upload.metadataDamaged`,
  `media.upload.metadataFormatTile` and `media.upload.metadataDamagedTile`.
- The redirects editor warns at a rule whose source redirects a live page, and the slug field names the rule that covers
  the page's address, with a link to System > Redirects. Both ask the new pipeline `matchRedirects`
  (`POST /admin/redirects/match`, `redirects.read`). Admin strings `redirects.rule.*`, `redirects.note.open` and
  `field.slug.redirected`.
- A live page whose delivered address a saved redirect rule covers shows "Redirected" in the editor header, in words and
  without a status code, whatever its delivery state; a draft stays "Not live". Admin strings
  `editorStatus.word.redirected` and `editorStatus.live.redirected`.
- The admin words a refused upload by `details.reason` (`metadata-format` with the sniffed `format`,
  `metadata-unreadable`) and a failed strip by the `reason` of each item, never by the server's sentence.
- The served index files answer a matching `If-None-Match` with an empty 304 to GET and HEAD; covered by tests.
- `kestrel.logger.ts` at the project root: a default-exported `Logger` replaces the console logger of the embedded
  backend. The boot, the request handlers, the boot failure report and the start-up checks of the layer write to it.
  Without the file the output is unchanged. Creating or deleting the file needs a dev restart.
- System → Events: when "Retry all" leaves failed deliveries out because their abandoned run is still going, a warning above
  the list says how many; a refused retry of one delivery names its event in the same warning, which clears on
  "Reload". The reason column shows an abandoned and a crashed delivery in the editor's language, mapped from the
  `reason` of `events.listDead`.

- The admin account menu lists the account's active sessions ("Active sessions") and ends one or all others. The preset
  routes `GET /me/sessions`, `DELETE /me/sessions/:id` and `POST /me/sessions/end-others` (`listOwnSessions`,
  `endOwnSession`, `endOtherSessions`), open to every signed-in account with a role and limited to its own sessions.
  Each session shows when it began, when it was last active (only with an idle limit) and whether it is the current
  one; ending the current one asks first and signs the account out. Needs `kestrel-authn-multi` with
  `authn.listSessions`, `authn.endSession` and `authn.endOtherSessions`. A hand-written `permissionlessPipelines`
  list of `authz-roles` needs `listOwnSessions`, `endOwnSession` and `endOtherSessions` added, or the list taken from
  `presetAuthzPipelines()`.
- A collection of `shared/model.ts` takes `indexes`, lists of field names of the collection or `createdAt` and
  `updatedAt`, as in `indexes: [["slug"], ["status", "updatedAt"]]`. `presetModuleConfig()` writes them into the
  `indexes` key of the `content-default` entry, which builds a secondary index per list; a localized field in a list is
  built once per locale. No index exists unless a collection declares it.
- With the `mfa` feature, the pipeline `secondFactorStates` (`GET /users/second-factor/states`, `users.manage`) answers the
  state of every account's second factor, and System → Users shows a factor that was set up or reset and is not
  confirmed yet as "Setup pending" (`users.secondFactorPending`) instead of "Not set up". `secondFactorUsers` stays;
  the admin falls back to it when a preset has no `secondFactorStates` or the call fails, and then shows the confirmed
  accounts and "State unknown" (`users.secondFactorUnknown`) for the others. When neither call can be read, the list drops
  the column and says so above the table (`users.secondFactorLoadFailed`). The list of users loads without either call.
- With the `eventsQueue` feature, two admin pipelines for events a crashed or stuck run left behind: `eventsRunning`
  (`GET /admin/events/running`, the events a worker claimed and has not finished, with the process that holds them) and
  `eventsAbandon` (`POST /admin/events/:id/abandon`, moves a pending or running event to the dead-letter state, where
  `eventsRetryOne` can requeue it). Both need `system.manage`, as `eventsDead` does.
- Text suggestions for media in the viewer. A project registers a provider with `registerTextSuggestionProvider()`
  from a Nuxt plugin: it names its languages and content types, receives an `AbortSignal` and reports its loading
  progress, and may state a download that the editor confirms first (`pendingDownload`). The viewer then offers
  "Suggest texts" per file and language: an empty field is filled as an unsaved edit and marked "AI text", a filled field is left
  alone until the editor takes the suggestion, and a standing note says the texts can be wrong. Loading shows the
  download with its percent and size, then the writing; refusals (`unsupported`, `storage`, `memory`) read as warnings,
  other failures as a plain sentence with an error id; focus follows each action and a polite live region announces the
  result. Replacing the file stops a running request and removes a suggestion not taken yet; a text already taken keeps
  its mark, and the viewer says that the AI texts still describe the previous file until a new suggestion answers it or
  none is left. The file-level origin select is now labelled "File origin". A suggestion saved unchanged is recorded as
  `ai`, one edited before saving or a stored `ai` text edited later as `mixed`, through the
  `textOrigin` of `updateMedia`, which the admin sends only when the served schema names it (`mediaTextOrigin` of the
  admin schema); the viewer and the library's detail column show the mark beside the text, and the detail column keeps the
  origin as `mixed` when an editor changes a marked alt text. Without a provider nothing changes. The playground registers a test provider
  with canned texts. New icon `sparkles`.
- The `kind` of each `textOrigin` is part of the derived visitor grant of `media`, so the public media item says which of
  its texts are machine-written. The upgrade rule `preset/media-text-origin-grant` (warning) reports a hand-written
  `roles.anonymousFields.media` that keeps `alt`, `title` or `description` without it.
- The admin has a search: the Search button at the top of the sidebar (in the page header on a phone), or Ctrl+K (Cmd+K on macOS), opens a dialog
  that finds entries by title or slug in every collection the role may list, media files by name, and admin
  sections, and jumps to the one picked. It is built from the kit's `Dialog` and `ComboboxList` (a combobox with a
  grouped listbox, arrow keys, Enter and Escape) and reads only what the role's capabilities allow; no new pipeline
  or step is needed. The shortcut stays out of rich text editors and over other dialogs. `ComboboxList` takes the
  optional `labels`, `stacked` (title above a status and detail line) and `activeFirst` props, an option of it the optional
  `detail` text, and the kit `Dialog` an `anchor="top"` option. The list search of a collection without a `title` field
  now matches its first text field. New keys `search.*` in both admin catalogs.
- Replacing a media file. `media: { replaceOriginals: true }` of `presetModuleConfig()` (off by default; needs
  `@michaelthielemann/kestrel-media-default` with `replaceOriginals` and, for the variants,
  `@michaelthielemann/kestrel-images-default` with `images.refresh`) composes the pipeline `replaceMedia`
  (`PUT /media/:id/file`, `media.write`, multipart `file`): the uploaded bytes replace the item's file under the same id
  and URL, name, folder and texts stay, an SVG is sanitized first, the earlier bytes are deleted, and a file of another
  published type is refused with `415` and `details.reason: "type-mismatch"`. It emits `media.replaced`, which
  re-renders the item's variants (`refreshImageVariants`, only with the `images` feature) and the pages that read it
  (`mediaDependents`, with `delivery`). Originals are then served `no-cache` with an `ETag`. The media viewer of the admin
  offers "Datei ersetzen" / "Replace file" where `replaceMedia` is reachable; its dialog first states that the current
  version is overwritten for good and what happens to the old file, the variants and the pages that use it. New
  admin strings with the prefix `mediaReplace.`, step name `replace.request`; `docs/consuming-kestrel-web.md` §4
  ("Replacing a media file"). A browser or CDN that loaded an original as `immutable` before the option was turned on
  keeps that copy for up to a year. A hand-written module list carries what `presetModuleConfig()` derives from the
  option: `anonymousFieldGrants()` has a fifth parameter, `fileEtag`, that adds `headers.etag` to the anonymous
  `mediaFile` grant, and `lanesFor()` takes `replaceOriginals` in its wiring and then puts `refreshImageVariants` in the
  lane of `generateImageVariants`. `checkPreset()` reports a grant without the header (`preset/replace-etag-grant`)
  and a lane that splits the two pipelines (`preset/replace-variants-lane`).
- The translation editor shows what a translation is based on and when it is out of date. In every language but the
  primary one, each localized field has a collapsed, read-only "Source (DE)" region beneath it with the whole text of
  the primary language and a button that writes it into the field, one undoable step; a block shows its own
  source beside it, matched by block id, and source blocks without a counterpart in the translation are listed
  below the blocks with one button that inserts them at their source position, one undoable step. A translation whose source changed
  after it was saved is marked in the language bar (icon and text, not colour alone), by a banner in the editor with
  the action "Translation is up to date" for writers, and by a "Outdated" badge in the entry list. New pipelines
  `read<Name>TranslationState` (`GET /admin/translations/of/<name>/:id`), `list<Name>TranslationStates`
  (`GET /admin/translations/of/<name>?ids=`, at most 200 ids) and `mark<Name>TranslationCurrent`
  (`POST /admin/translations/of/<name>/:id/:locale/current?expectedUpdatedAt=`, permission `<name>.write`) on every
  multi collection with a localized field, and `read<Name>TranslationState` and `mark<Name>TranslationCurrent` on
  every single collection with one; they need `@michaelthielemann/kestrel-content-default` with translation state.
  The settings single shows the source but has no marks. `content.markTranslationCurrent` joins the steps that run with
  `?expectedUpdatedAt=required` unless the collection is in `lastWriteWins`. A translation stored before the update
  counts as current until its primary language changes.
- `audit: { recordChanges: true }`, an option of `definePreset()` only (`presetModuleConfig()` refuses it) and off by default, makes
  the audit log also record which account deleted or changed what, each kind in a pipeline of its own that `exclude`
  leaves out with its triggers: `auditContentDeletions` (`<event>.deleted` and `<event>.translationRemoved` of every
  multi collection), `auditMediaDeletions` (`media.deleted`, and `media.trashed` with a media trash), `auditSettings`
  (`settings.updated`), `auditRedirects` (`redirects.updated`, `redirects.autoRemoved`), `auditRestore`
  (`replication.restorePrepared`) and `auditMigrations` (`migrations.applied`, without an identity). `setRedirects`,
  `removeAutoRedirect` and `replicationRestore` then emit their event after the write, and `updateUser` emits
  `user.updated` with the step result so the entry names the roles. An entry names who acted, when, from which address
  and the id of what was deleted, never what changed; settings, redirect and account changes made by an import are
  recorded with the account that started it. Without the option the preset composes and records what it did before.
  The option records what accounts did: where employee representation exists, clear it with that body before
  switching it on. Every stored entry is also an `audit` info line in the process output, which neither the
  anonymisation of a deleted user nor `retentionDays` reaches. Without the `audit` feature the option throws
  `preset/audit-changes-unused`, a value that is not a boolean or another key under `audit` `preset/audit-option`.
  `kestrel upgrade` treats the new pipelines as idempotent when it switches a project
  to the event queue.
- Every rich text field has a full screen button at the end of its toolbar (`richtext.fullscreen`, `aria-pressed`). The editor
  moves into a screen-sized dialog and back without a remount, so content, selection and undo history stay; Escape closes
  an open link panel first and leaves full screen with the next press, and the focus returns to the button. An open link
  panel also stops its Escape from closing a dialog around the editor. In full screen the block type select shows its
  full label (also as its accessible name once the shown one is cut off) and the text column is limited to 75 characters;
  the dialog header holds the save button of the page, so changes can be saved without leaving full screen.
  `KestrelUiDialog` has a `status` slot in its header for such a control.
- Opt-in link style for the main content of the public site. `runtimeConfig.public.kestrelMainLinks`
  (`NUXT_PUBLIC_KESTREL_MAIN_LINKS`, default `false`) marks the default layout's `<main>` with `site__main--links`, and the
  class `site-links` does the same on any wrapper of a project's own layout. Inside, links take the accent colour and an
  underline, except `role="button"`, `.button` and `.btn` links; a rule of a block with its own class wins. Without
  either, nothing changes.
- System → Events names the runs of the events queue that have gone past `runTimeoutSeconds` and hold up the main
  loop or a lane (`blocked` of the queue status): a warning panel below the counters with the queue, the event, the
  pipeline and the start time. New admin strings `events.blocked*` and `events.pillBlocked`.
- System → Events offers "Give up run" on each blocked run to an account that holds `eventsAbandon`. A confirmation names
  the event and the pipeline and says the event moves to the failed deliveries, where it can be retried once the run has
  ended (retried earlier, it is delivered twice), while the run itself keeps going. Success toasts, reloads the lists and shows a note in place of the button; a run that has ended
  meanwhile reads as a warning, a server failure as an error with its error id, and focus returns to the button after a
  cancel or a failure and moves to the note after a success. New admin strings `events.abandon*`, the action
  `eventsAbandon` and the icon `ban`.
- System → Delivery names the pages taken offline when the delivered types or languages last changed: the time, and
  per type and language the number of pages, in the editor's language and without an empty language for a site that
  has none (`status.undelivered` of `pagesStaleStatus`). New admin strings `delivery.undelivered*`.
- Content migrations of the layer, with ids `kestrel-web.<name>`, wired through `kestrel-migrations-default` for the
  collections whose model and blocks call for them, with or without the `migrations` feature. The first one,
  `kestrel-web.block-time-of-day-<collection>`, converts the milliseconds in a block's `time` props to `HH:mm` in the site
  time zone. A project with the `migrations` feature keeps the mode of its own migrations module; any other project
  runs them in the mode `KESTREL_MIGRATIONS` names, else `check` in a production build and `apply` under `nuxt dev`.
  A production start with a pending migration refuses to run and names it with both ways out (`kestrel update`, or
  one start with `KESTREL_MIGRATIONS=apply`); a database without a document starts and has them entered as applied.
  The restore pipeline of such a collection runs `migrations.upgrade:<collection>` also without the
  feature, and the `ops` hook of the upgrade plugin reports the ids, so `kestrel update` applies them on the copy. The
  id prefix `kestrel-web.` is reserved (see Breaking).
- Field types `time` and `timeZone`, with the factories `timeField({ step? })` and `timeZoneField()`, usable as a block
  prop and as a collection field (`{ type: "time" }`, `{ type: "timeZone" }`, stored as `text`). `time` holds `HH:mm`
  and is checked by a pattern; `timeZone` holds an IANA name and is checked by the `timezone` format of
  `kestrel-validate-jsonschema` (kestrel 7). New helper `formatFieldTime(value, locale, options?)`.
- The option `zoneField` of `datetimeField()` and `dateRangeField()` (and of a collection field's `fieldOverrides`
  options) names a `timeZone` field of the same collection, block or repeater row whose zone the date is read and
  written in; the date field then shows the zone picker, and a required zone field makes a site time zone
  unnecessary for it. Boot and build errors `zone-field-missing`, `zone-field-type`, `zone-field-localized-mismatch`
  and `zone-field-mode`; the block problems are also reported by the rule `blocks/condition`.
- Upgrade rule `model/datetime-time-precision` for the removed precision `"time"`, and a `kestrel upgrade data`
  notice for stored block values that names the content migration `kestrel-web.block-time-of-day-<collection>`, which
  converts them.
- `UiCombobox` takes `clearable` (default `true`).
- New preset feature `inbox` (off by default) and `presetModuleConfig` option `inbox: { retentionDays?, maxPerUser? }`:
  a bell in the admin header lists messages addressed to the signed-in user, who reads or removes them. Only changes
  made by others produce a message: a password set for the account, an account change, a reset second factor
  (`user.passwordSet`, `user.updated`, `user.secondFactorReset`, each with an actor other than the recipient), and,
  with the `transfer` feature, a finished or failed import or export for the user who started it. A person's own
  changes, including `user.passwordChanged`, make none. The feature sets up `@michaelthielemann/kestrel-inbox-default`,
  adds the pipelines `inboxMessages`, `inboxUnread`, `markInboxRead` and `removeInboxMessages` (open to every signed-in
  account, scoped to its own messages), `removeUserInbox` (on `user.deleted`) and the cron pipeline `pruneInbox`, and
  the capabilities of the same names in `GET /admin/schema`. The admin polls the unread count while the tab is
  visible. With the `workflow` feature, `workflow.missed` tells the person who planned a step that it was not run, with
  the entry, the planned time and the reason, through `inbox<Name>Missed` for each collection with a workflow and the
  step `workflow.emitMissed` in `emitDueTransitions`; an account without `<collection>.manage` gets none, and the
  message stores no title and no other person. `create-kestrel` lists the feature; see `docs/consuming-kestrel-web.md`.
- `audit: { recordTransferFailures: true }`, an option of `definePreset()` only (`presetModuleConfig()` refuses it) and
  off by default, makes the `audit` and `transfer` features also record a failed import or export as `transfer.failed`,
  like `transfer.finished`, for the user who started it. Without it a failed transfer adds no audit entry; the inbox
  message about it does not depend on the option. Without the `audit` feature the option throws
  `preset/audit-transfer-failures-unused`.
- Feature `trash`, a trash for the documents of every generic `multi` collection, off unless `"trash"` is in
  `features` and `content-default` has `trashRetentionDays` (`presetModuleConfig()` writes it, default 30 days,
  `trash: { retentionDays }`). A delete keeps the document with every language, a removed translation its language,
  in the same atomic group as the removal. Per collection: `list<Names>Trash`, `restore<Name>FromTrash`,
  `restore<Name>TranslationFromTrash`, `purge<Names>Trash`, `empty<Names>Trash`, and `purgeExpiredTrash` (cron)
  with the capability verbs `trash`, `restoreFromTrash`, `restoreTranslationFromTrash`, `purgeTrash` and `emptyTrash`.
  A restore, single, of a selection or as the undo of a bulk delete, brings an entry back as it was stored, also outside
  a bound or against a rule of `x-kestrel-rules` its fields have since (`validate.check:<c>.<field>?origin=trash`). The addresses of the links in its HTML are not corrected either: the
  restore pipelines run `validate.sanitize` and `validate.sanitizeHtml` with `?origin=trash`, which an override of
  `restore<Name>FromTrash` or `restore<Name>TranslationFromTrash` needs as well, or the start stops with
  `preset/override-drops-guard`. It writes through the import checks and keeps
  the stored status; an entry that comes back live asks for a
  confirmation first, and the server refuses it without `?confirmed=true` (`409`, `details.reason` `confirm`): a
  document with the published status, every entry of a served collection without a workflow, and a translation that
  returns onto a live document. The admin sends the restore without the confirmation and opens the dialog for exactly
  the entries the server named. It
  raises `<event>.restoredFromTrash`, which `publish<Name>` and the dependents pipelines react to; `<event>.restored`
  stays with restoring a revision. The admin shows the trash at `/admin/<collection>?trash=1`, with the stored status,
  a dialog that lists the entries before they are deleted for good or emptied, and a dialog for entries that could not
  come back, with the entry that holds a taken address. `trash: { recordActor: true }` (default `false`) records who
  deleted an entry; without it the trash stores and shows no name, and `anonymizeTrashActor` on `user.deleted`
  clears a deleted user from the entries that name them.
- New preset feature `workflow`, off unless it is listed in `features`: states change through transitions of
  `@michaelthielemann/kestrel-workflow-default` instead of a save of the status field. `presetModuleConfig()` takes a
  `workflow` option (`"default"`, `"review"` or a definition of your own per collection, `false` to leave one out) and adds
  the module; `definePreset()` composes `transition<Name><T>`, `scheduleTransition<Name><T>`,
  `unscheduleTransition<Name><T>`, `<name>Workflow`, `<name>WorkflowHistory`, `runScheduled<Name>Transition`,
  `emitDueTransitions` (cron, every minute) and `reassignWorkflowActor`. A save that sets the status field is refused,
  `revisions.record` follows each transition, and a transition run by a schedule is recorded with the author `schedule`.
  New `collectionsUi` option `workflowLabels` for the admin texts of states and transitions of your own definition, new
  compose errors `preset/workflow-module-missing`, `preset/workflow-label`, `preset/workflow-ui-mismatch`,
  `preset/workflow-complete-when`, `preset/workflow-transition-name`, `preset/workflow-delivery-differs` and
  `preset/workflow-complete-when-differs` (a hand-written delivery-static or content-default entry that disagrees with the
  workflow about what is live; `workflowLiveValues()` is exported from `#kestrel/pipelines`), and the warning
  `preset/workflow-permission-unheld`.
  A transition pipeline runs `content.expect:<collection>` before `workflow.apply`, so a request without
  `?expectedUpdatedAt=` is answered `400` and one with a stale value `409`, as for a save; a collection in
  `lastWriteWins` goes without it. A planned step that was not run stays on the entry with its reason and what to do
  about it. A schedulable transition that requires a comment stops the boot, since a scheduled
  run carries no comment. Both need the `kestrel` release that adds `content.expect`.
  With the `trash` feature, `restore<Name>FromTrash` and `restore<Name>TranslationFromTrash` run the workflow guard as
  `workflow.guard:<name>?origin=trash` before the write: an entry that was live when it was deleted comes back live only
  for a caller who holds the permission of a transition into the live state, and as a draft for any other, whatever the
  restore's `confirmed=true` says. The `when` rules of the transition are not evaluated for a restore. The combination needs
  the module `@michaelthielemann/kestrel-workflow-default` (the preset refuses the `workflow` feature without it) in the
  `kestrel` release that knows `origin=trash`. The admin's restore dialog says from the served transitions whether a
  live entry comes back live or as a draft for the caller, and offers "Restore as draft" in the second case; a restore
  ends in a toast that names the outcome, a warning when the entry came back as a draft.
- With the feature on, the admin offers the transitions of the definition instead of Publish and Take offline: a button
  for the step that makes an entry live or the first step, the others and the phone's steps in the menu, a step the
  server blocks disabled with its reason (written under the entry in the menu), a comment dialog (required where the transition requires it) and the saving
  of unsaved changes first. A schedulable transition can be planned for a date and time in the browser's time zone, with
  the zone and the result in words, a confirmation before an existing plan is replaced, "Unschedule", and a
  schedule that was not carried out shown as a warning with its reason and a "Remove" button. The bulk publish and
  take-back of the list offer every step the selection supports, with one comment for the batch where the step asks for
  one, and count only the entries the step can change. A clock marker in the list shows an entry with a planned or missed
  schedule. The version dialog gets a "Status history" tab with who took which step
  when, the comment and "Schedule" for a scheduled run, the author of a scheduled revision reads "Schedule", and the
  delete dialogs say that history and schedules go with the entry and that a live translation is taken offline first.
  New playground switches `KESTREL_PLAYGROUND_WORKFLOW=1` and, for the `review` template with a `review` status, `=review`. `create-kestrel` offers the feature and then gives the
  editor role `pages.publish`, since publishing is a permission of its own with it.

- The `audit` option of `presetModuleConfig` takes `recordAttemptedUsername` and passes it to
  `kestrel-audit-persistence`. With `false`, a failed sign-in's `auth.failed` and `auth.secondFactorRequested` entries
  carry pipeline, step, code, address and time but no `params.username`, so a password typed into the username field is
  not stored. The default stays `true`.
- `presetModuleConfig` takes `replication: { siteId }` and passes it to `kestrel-replication-sqlite`: the first start
  writes the name into the replica as `replica.json`, and a start whose replica names another site stops at boot
  instead of restoring that site's data; a replica without the file takes the name over, so a project that already
  runs does not fail. The value is never derived from `NUXT_PUBLIC_SITE_URL` and has no default; give each
  environment its own. `envReplication()` from `#kestrel/config` reads it from the new variable
  `KESTREL_REPLICA_SITE_ID`. A replication-sqlite entry without `siteId` draws the preset warning
  `preset/replica-site-id-unset`, in the boot warnings and in `kestrel check`, for the builder and a hand-written list.
  `create-kestrel` wires `replication: envReplication()` with the `replication` feature, lists `KESTREL_REPLICA_SITE_ID=` in `.env.example` and sets
  `<project name>-local` in `.env` when the feature is chosen. Upgrading: set `KESTREL_REPLICA_SITE_ID` per environment
  and pass `replication: envReplication()` (`docs/deployment.md` §9).
- The server warns when a request carries `X-Forwarded-For` while neither `NUXT_KESTREL_ACCESS_TRUST_PROXY` nor
  `NUXT_KESTREL_ACCESS_TRUSTED_HEADER` is set: the header is ignored, every user behind the proxy shares one login
  budget, and the IP allowlists judge the proxy's address. The line, one per peer and hour, names both variables
  instead of `NUXT_KESTREL_ACCESS_TRUSTED_PROXIES`.
- The new `max` of a `mediaField({ multiple: true })` is enforced in the admin, and a list with a `max`, a media field
  or a `repeaterField`, shows "n of max" (also at zero). At the limit the add button names the reason and does nothing
  (it stays focusable). A library pick that would pass the limit keeps as many of the picked files as fit, and an
  upload past it is cut the same way, each with a message that says so. Content stored above `max` stays
  loadable and saveable, with a note under the field that names the excess. The server and the block schema still do
  not check these limits, so the admin is the only place they hold. New admin strings `field.repeater.count_of_one` /
  `_other`, `field.repeater.limit_reached_one` / `_other`, `validation.overItems`, `validation.overFiles`,
  `field.media.count_of_one` / `_other`, `field.media.limit_reached_one` / `_other`, `field.media.pickCapped_one` /
  `_other`, `field.media.pickFull`, `field.media.pickReplacedUpload`, `field.media.uploadCapped_one` / `_other`,
  `field.media.uploadFull`, `field.media.uploadNoRoom_one` / `_other` and `field.media.uploadNoRoom.fix`.
- `EditFormPort` has the optional member `formErrorTone(): 'error' | 'warning'`, which the editor actions read to show a
  save notice that the editor can fix, such as a request that is too large, as a warning. A port without it reads as
  `error`.
- Admin string `media.remove.trashHintPlural`, the note of the trash dialog for several files or folders.
- `KestrelUiButtonGroup` options take an optional `count`, shown after the label in a muted, tabular figure. The
  Insights config tab uses it for the number of variables behind each status.
- The `kestrel-preview:selected` message carries an optional `label`, and `KestrelBlockPreview`,
  `KestrelBlocksPreviewPane` and `KestrelBlockRenderer` take `selectedLabel`: the preview page draws it as a tab with
  the block's type name at the top-left corner of the selection frame (`.block-marker__name`, `aria-hidden`).
  `KestrelBlockPreviewBar` is the preview toolbar. The admin strings `preview.device.free` and `preview.scaleLabel`
  name the free size and write the scale.
- The width beside the size buttons of the live preview is a button with a pencil, named by the admin strings `preview.setWidth` and
  `preview.setWidthNamed`: it chooses "Free" with the width shown and puts the focus into the width field.
  `KestrelUiButton` has the variant `quiet` for such a button inside a line of muted text. In "Free" the width and height fields stand before the scale.
- Dialogs sit on whole pixels at odd window and content sizes. A centred dialog that holds its lower edge after a
  confirmation carries `data-pinned`; it has no inline `transform` any more.
- `KestrelBlockAlias` (`alias`, `disabled`, event `update`) is the alias of a block as a section the inspector folds
  away: its closed row shows the alias, and the input opens beneath it. `KestrelBlockFieldsToolbar` takes `hidden`,
  `canHide`, `hintOnHide`, `visibilityNoteId` and `visibilityNote` and emits `update-hidden`; it draws the visibility
  toggle (an eye with `aria-pressed`, pressed while the block is hidden) between the arrows and Duplicate.
- `KestrelUiEmptyState` takes `illustration` for a page that is empty as a whole: the bird illustration, decorative
  and hidden from assistive technology, sits beside the text (below it on a narrow container) and never behind it;
  the title, description and action stay. Panels keep the dashed box. The illustration is the new
  `KestrelUiMarkIllustration`, drawn from the accent and canvas tokens in both themes.
- `MenuItem.separatorBefore` draws a rule above an item of `KestrelUiMenu` and `KestrelUiActionMenu`.
- `KestrelUiActionMenu` takes a `trigger` slot that replaces its default button, so any `KestrelUiButton` can open
  the menu.
- `route.meta.foldRail` is typed on `PageMeta`: a page that sets it folds the rail in below 1280 px.
- `KestrelUiPanel` (`title`, `flush`, `fill`, slots `help`, `status`, `actions` and the default body) is a section with
  a 38 px head: the title as a level 2 heading with the info button behind it when the `help` slot is given, a status
  pill and the actions at the end, and a 1 px divider below. `flush` carries a table to the panel edges, `fill` lets the
  panel take the height of the page. The admin strings `delivery.status*`, `refs.pill*`, `migrations.pill*`,
  `events.queueTitle` and `events.pill*`, `images.pill*`, `media.reconcile.pill*` and `replication.statusTitle`,
  `replication.restoreTitle`, `replication.pointsTitle` and `replication.pill*` are new.
- An empty media field is a dashed drop zone with the buttons "Library" and "Upload". A file dropped on the zone or
  chosen with "Upload" goes through the upload dialog (origin, size and type checks) and is stored in the library
  and in the field in one step; a failed upload stays in the field with its retry. A field that takes one file
  refuses several, and files of a type the field does not accept are named in the dialog or refused.
- `KestrelUiSortList` takes `warningLabels`, the words a warned row says (to the screen reader and in its tooltip)
  by item key, as a gallery field says "Alt text missing"; a row without an entry still says "Needs attention". The
  mark is the warning icon alone, the border of the row stays as it is. `KestrelUiSortRow` takes a `note`, a line with a
  warning under the row.
- `KestrelUiNoteLine` takes `toned`, which gives the words the colour of the tone, as a message at a field has it.
- The media library shows a detail column beside the file list from 64 rem on: preview, type, size, dimensions,
  upload date, the file name and the alt text of the default language as inputs, where the file is used, a download
  link, delete, and "All details", which opens the viewer. Below 64 rem "Details" in the selection bar opens the same
  content in a dialog. Input in the column is never dropped silently: when the selection moves, the column stays on
  the file with unsaved input and says so until it is saved or discarded, and leaving the page asks first, and the delete dialog of such a file says the input is lost, with the undo until it
  expires. With several files selected the empty column shows their count. The picker
  dialog of a media field has no column. New admin strings `mediaDetail.*` and `media.head.total`.
- `KestrelUiMenu` and `KestrelUiActionMenu` take a `selection` (`"single"` or `"multiple"`) and a `MenuItem.checked`:
  a single selection marks the chosen entry with a check on the right and the role `menuitemradio`, a multiple
  selection shows a checkbox per entry (role `menuitemcheckbox`) and stays open on a choice. Without `selection`
  the menu is unchanged.
- `KestrelUiNumberInput` takes `stepper`: a decrease and an increase button beside the field that step by `step`
  within `min` and `max`. At a limit the button is `aria-disabled` and keeps the focus; a click does nothing, and the new
  value is announced politely. The prop `label` names the field in the button names ("Offset: increase"); the number
  field type shows the buttons wherever its field has a `min` or a `max`. The wrapper element `.ui-number-steps` exists
  only with `stepper`. New admin strings `numberInput.decrease`, `numberInput.increase`, `numberInput.decreaseNamed`
  and `numberInput.increaseNamed`.
- `KestrelUiFieldHelp` (`name`, `side`, `align`) is the info button with its popover, `KestrelUiHeadingHelp` (`name`,
  slot `help`) puts one after a heading, and `KestrelUiSwitch` takes `labelHidden` to hide its label visually while it
  stays the accessible name, for a label rendered next to the switch.
- `KestrelUiCombobox` takes `loadError` (the failure text with its error id, shown with the failure line) and emits
  `retry` when the editor asks for a new load from the failure line or the open list.
- Admin strings `field.type.<type>` name each built-in field type in the block details of the block picker; a project
  that declares its own field type can add `field.type.<name>` to its admin strings, otherwise the name is shown
  in readable form.
- The preview page reads the scale the admin sends (`kestrel-preview:zoom`) into `--kestrel-preview-zoom` on `<html>`.
- A date range field: `dateRangeField()` on a block prop and `{ type: "dateRange" }` on a collection field store
  `{ from, to }`, `null` for an open end. Editors enter it as two fields, From and To. `mode: "datetime"` (default)
  stores points in time in milliseconds since the epoch, entered with one shared calendar; `mode: "date"` whole days
  (From the start, To the last millisecond of its day in the site time zone); `mode: "time"` times of day as `HH:mm`
  without a date or a zone, entered as two time fields; a span across midnight is not a value of this mode. `fromLabel` and `toLabel`
  rename the two fields. A required range needs both ends. In every mode To must not lie before From: the admin
  refuses it on the field, in a collection form and in a block, and the schema carries `x-kestrel-ascending` for a backend that checks it (kestrel 7; kestrel 6 ignores it). A collection field takes its mode
  from `collectionsUi`, so a hand-written module list passes it to `presetSchemas({ …, collectionsUi })`;
  `definePreset()` throws `preset/date-range-schema` when the schema checks another mode. The server refuses to start when that
  schema checks another mode than the `shared/collections-ui` it serves, and `kestrel check` reports it as
  `date-range-schema`. `formatFieldDateRange()` renders it in the site time zone
  (`docs/consuming-kestrel-web.md` §5, "Date ranges"; `docs/field-types.md`).
- `KestrelUiDialog` takes a `locked` prop that disables the close button and ignores Escape and a click outside,
  for a dialog whose action is running.
- `KestrelUiRelativeTime` takes a `stacked` prop that writes the absolute time as visible second line under the
  relative one, without a tab stop. The media page opens the viewer of one file for `/admin/media?file=<id>` and
  drops the parameter; a file the library no longer holds is reported in a toast, and a failed lookup in an error toast.
- `KestrelUiRelativeTime` writes a time relative to now and gives the absolute time behind it: as visible text with
  `inline`, otherwise in a tooltip on a tab stop that a tap also opens. `KestrelUiClipped` clips a label to one line and
  offers the full text the same way once it is clipped. `KestrelUiDisabledHint` names why a control is disabled, in a
  tooltip on a tab stop around it, which a disabled control cannot be itself.
- `KestrelUiBadge` takes a `dot` prop that draws the plain state dot in place of the tone icon, so a success pill
  reads as a state rather than as a confirmation, and a `wrap` prop that lets a long text wrap inside the badge.
- Feature `presence`: every editor of a record or of a single collection (pages, collection entries, single
  collections, settings and, with their feature, redirects) shows a notice above the form while somebody else has the
  same record open ("Ada Lovelace also has this entry open."), when it is opened or later. The notice can be closed,
  is announced to screen readers without interrupting, and names each person once. The delete, remove-translation and
  restore confirmations name the others too.
  Editing stays possible; nothing is locked. Turn it on by adding `"presence"` to `features` and
  `@michaelthielemann/kestrel-presence-memory` to your dependencies; `presetModuleConfig()` adds the module. The
  preset then composes `touch<Name>Presence` and `leave<Name>Presence` (`POST` and
  `DELETE /<collection>/:id/presence` for a multi collection, `/<collection>/presence` for a single one) for every
  collection with an editor, behind sign-in and `<collection>.write`, and `presence.leaveAll` in `logout`. The
  editor touches every 30 seconds while its tab is visible and there was an input or a click in it in the last five
  minutes, as a background request that does not keep an idle session alive, and stops after a 401, 403 or 404
  (signed out, no write access, presence route not served); closing the editor or the tab leaves at once, switching
  its language does not, and an entry ends 90 seconds after its last touch. Presence is per account, not per tab.
  Names live only in the memory of the server process: with several processes the list is incomplete. Without the
  feature the admin sends nothing and shows nothing. `create-kestrel` offers `presence` among the features it does
  not preselect.
- The confirmation to delete the only translation of a collection entry says that it removes the entry; it spoke of
  the page for every collection.
- `runtimeConfig.kestrel.limits.maxJsonBodyBytes` and `jsonBodyReadTimeoutMs` (see the Breaking entry on request body
  limits).
- `runtimeConfig.kestrel.limits.maxBufferedBodyBytes` (see the Breaking entry on the request bodies held at the same
  time).
- An upload the server has no room for is repeated by the admin after a few seconds, up to five times: in the
  media library, in a media field, when a file is replaced and for each part of an import. The place says that the server
  is busy and that the upload is repeated by itself. Nothing is stored twice, because the server refuses such
  a request before it runs. After the last attempt the failure and its cause are shown, and the upload can be started again.
  Before a file is replaced by such a repeat, the admin reads it again: when somebody changed it in the meantime, nothing is
  overwritten, and the dialog says so.
- A running upload in a media field has a button to cancel it.
- Uploading a file for an import can be stopped. After a stop, a lost connection, a busy server or a reload, uploading
  the same file goes on with the part that is missing instead of sending it from the beginning. The page names the file
  of the open upload, as far as this browser knows it, how much of it has arrived and until when the server keeps it
  (`uploadTtlSeconds` of `transfer-default`, a day by default). Before another file discards an upload that has partly
  arrived, a dialog asks. When an account has as many uploads open as `maxOpenUploads` allows, the page lists them, and
  each can be discarded; before, somebody who left the page during two uploads could start no other import for a day.
  The page reads the state of an upload before it discards it and leaves one alone that another window completed in the
  meantime. Going on with an upload emits `transfer.started` again, so with `audit` it writes one more record.
- A save or a sign-in the server refused because it holds too many request bodies says so and when to try again.
- `checkPreset()` reports a `media-default` `maxPixels` above the `limitInputPixels` of `images-default`
  (`preset/pixel-limit-differs`) and a `liveWhen` of `content-default` that differs from the one of its `site-default`
  route (`preset/live-when-differs`); it warns when `images-default` runs without `maxPixels`
  (`preset/pixel-limit-unset`) or a routed type has no `liveWhen` in `content-default` (`preset/live-when-unset`).
- `GET /api/limits` also answers `maxUploadPixels`, the `maxPixels` of `media-default` or `null`. The admin reads the
  pixel size of an image from its file header before it sends it and skips one above the limit like a file over the
  size limit: it is not sent, and the dialog and the panel name its size in pixels and megapixels, the limit and a
  smaller size in the number format of the admin language. An image the server refuses for its pixels, and a file it
  refuses for its size or type, count as skipped in the panel and are not offered for retry; a refusal a proxy
  wrote in front of the server stays a failure.
- `KestrelUiTooltip` takes a `touch` prop: with it, a tap on the trigger opens the tooltip and the next tap closes it.
  A clipped chip uses it, so its full text is reachable by touch as well as by keyboard and pointer.
- `KestrelSingletonEditor` takes `heading` (default `true`), which leaves the title out of its bar when the page names
  itself, and `bar` (default `true`). With `:bar="false"` it renders no bar of its own, and the page renders
  `<KestrelSingletonActions :editor="ref.editor" />` (undo, status and save) in its own admin bar, with the `editor`
  the singleton editor exposes. The editor it takes provides its form id, so the save button submits that form.
- The media library shows on every file in how many places entries use it, or that none does, in the grid and in a
  table column, read for the listed page with one bulk lookup per 200 files (`GET /admin/references/to/media`) and
  read again when the window regains focus and when a delete dialog opens. A filter keeps the used or the unused files
  of the listed page; it does not reach the other pages of a long list, and the count beside the filters says how
  many files of the listed page it keeps ("3 of 25 files on this page"). A file whose use is not known yet is marked as being checked and left out by the
  filter; when the lookup fails, a warning says so, offers to check again and disables the filter. The media viewer
  has a Usage section with the count and the entries that use the file, each linking into its editor, and offers to
  check again when the lookup fails. The delete, refusal and trash texts speak of files in use instead of pages; empty
  table cells show a dash; in the error state the search, filters, sort and view switch are disabled and the trash
  count is hidden. Without the references feature the marks, the
  column and the filter are absent.
- The media toolbar has a sort order (newest, oldest, name, size), so the grid and narrow screens sort as well.
- A `mediaField` with `multiple: true` lists its files as rows that the editor reorders by arrow buttons, by dragging
  the grip, or with Space and the arrow keys on the grip, each move announced to screen readers. The stored array of
  ids keeps the order of the rows, files that could not be loaded keep their places, and confirming the picker again
  keeps the order and adds new files at the end.
- `choiceField` takes `sortable: true` together with `multiple: true`: the admin lists the chosen values as numbered
  rows the editor reorders by arrow buttons, by dragging the grip, or with Space and the arrow keys on the grip, each
  move announced to screen readers, and adds further values from a select below. The stored array keeps the order of
  the rows; the block schema does not change. Without `multiple`, or together with `display`, `choiceField` throws.
- `KestrelUiButton` has a variant `danger-primary`: a filled destructive button for the confirming button of a dialog
  that deletes or overwrites stored content, one per dialog and never on a page. `danger` stays the page trigger.
  The `size` of an icon button also takes `xs`, a 24 px square for a button inside a chip.
- `KestrelUiBadge` has the variants `info`, `success` and `danger` next to `muted`, `warning` and `counter`, and an
  `icon` prop. A badge other than the counter now shows an icon, or a dot for `muted`, before its text; the icon is the one
  of its tone (`info`, `circle-check`, `triangle-alert`, `circle-x`) unless one is given. The text is clipped with an
  ellipsis when the badge is narrower than it, and the full text shows in a tooltip.
- `KestrelUiMark` has a `busy` prop that beats its wings (not under `prefers-reduced-motion`). The status of the editor
  head is a button that opens a popover with the detail, the time, the note and the support reference, which has a copy
  action; nothing opens by itself.
- `KestrelUiField` and `KestrelUiFieldset` take `warning`, a message in the warning colours that shows while there
  is no `error`; `KestrelUiFieldset` also `note`, a neutral message below it. The control gets the class `is-warning`
  from the slot; `KestrelUiCombobox`, `KestrelUiDatePicker`
  and `KestrelUiDateRangePicker` take a `warning` flag that draws the warning frame; the two pickers also take
  `readonly`. `KestrelUiBadge` has a `chip` variant for a value shown as a chip, and `KestrelUiSlider` a `showValue`
  flag that shows the current value (or `valueText`) next to the track.
- The admin editor no longer overwrites a record someone else saved while it was open. Every save, restore of a
  version and removal of a translation sends the record's `updatedAt` as `?expectedUpdatedAt=`. When the
  record was stored meanwhile, the editor reads it again and carries its own edits over: changes to different fields
  are saved together without a question, also for a single type whose save replaces the whole language. A field both
  sides changed opens a dialog with both values and a choice per field. Blocks are merged block by block, matched by
  block id: blocks changed on different sides are saved together without a question; a block both sides changed is
  listed in the same dialog with a choice of the whole block, never of single props; a block deleted on one side and
  edited or moved into another container on the other stays, together with the container it sits in, and is marked in
  the dialog and, after the save, in the block tree until the next save. A block's alias in the edited language and
  its hidden state count as part of the block. When a block lacks an id, an id occurs twice, a block holding slots
  changed its type, or both sides moved or added blocks at the same place, nothing is merged or saved, and the dialog
  offers to load the stored version, keeping the editor's own as a draft in the browser, or to save the own version
  after saying what it replaces and whether the version history keeps it. A record deleted meanwhile keeps the form
  and can be created again from it. When the editor's tab becomes visible again, an unchanged form with nothing to
  undo or redo loads a record stored elsewhere and says so; any other form keeps what it holds and offers to load the
  stored version.
- `<KestrelUiButtonGroup checkmark>` marks the chosen option with a check icon, for a choice that must not rest on
  colour alone. While an option is chosen the check takes the place of its own icon.
- `KestrelUiTable` takes `stack`: below 40rem each row becomes a card whose cells carry their column header as a
  label. `KestrelUiTableScroll` wraps a table that may be wider than its column; while it is wider, a visible hint
  says it scrolls sideways and the container is a labelled region the keyboard can scroll.

- `definePreset({ migrateOnRestore })` runs `migrations.upgrade:<collection>` right after
  `revisions.restore:<collection>` in every `restore<Singular>Revision` pipeline, so a revision recorded before a
  content migration is restored in the shape the migrations applied since then produce. It takes effect with the
  `migrations` and `revisions` features and is on by default; `true` set without both features makes
  `definePreset()` warn with `preset/migrate-on-restore-unused`. `docs/migrations.md` ("Restoring an older revision") names what the step
  cannot repair.
- `StaleStatus` carries `orphans` (`{ at, count } | null`): the page outputs under the export prefix that no
  status row owns, whose first 20 paths the log names, as the last orphan scan of `delivery.resumeStale` found them.
- The data model the upgrade plugin hands `kestrel upgrade data` gives each field of `shared/model.ts` the type
  `content-default` stores it as, so `data/column-type` names a field whose column holds the other kind of type, which
  `persistence-sqlite` of Kestrel 7 refuses to open.
- Upgrade rules `preset/restore-checksum` and `preset/audit-retention` cover the modules `presetModuleConfig()` adds,
  which Kestrel's own `storage/restore-checksum` and `audit/retention-days` do not see because they read only literal
  entries of `kestrel.config.ts`. The first warns about the `replication-sqlite` entry of the `replication` feature, and
  a `backup-blobstore` entry built another way, when the project may come from before Kestrel 6.1.0, whose uploads
  carry no checksum; `--from 6.1.0` or later silences it. The second warns about a pipeline of the project's own that
  runs `audit.prune` while the preset's `audit-persistence` entry sets no `retentionDays`. `docs/consuming-kestrel-web.md`
  §11 describes both.

- `runtimeConfig.kestrel.adminCspDirectives` (`NUXT_KESTREL_ADMIN_CSP_DIRECTIVES`) adds directives of the project's own
  to the admin's `Content-Security-Policy`, after the layer's, such as `default-src 'self'` and a `style-src` that lists
  the stylesheet origins the admin may load. It is empty by default, so the admin keeps loading styles, fonts, images,
  maps and requests from any origin, and it never reaches the public pages or the preview. A directive the layer sets
  (`script-src` and its `-elem`/`-attr` forms, `object-src`, `base-uri`, `frame-ancestors`), a directive named twice or
  a line break stops the start. `docs/deployment.md` §7 lists the directives the admin shell runs under.
- Docs: `deployment.md` recommends `MALLOC_MMAP_THRESHOLD_=131072` for servers with glibc, in the systemd unit, the
  Cloud Foundry manifest and the media memory note, and says why the Alpine container example leaves it out. The
  project template's README names it for starting the production build.
- The rules of the layer's upgrade plugin carry `since`, the layer version in which the change they report arrived, so
  `kestrel upgrade check --from-host <version>` (`@michaelthielemann/kestrel-cli` 6.1 or later) reports only the
  rules that version has not passed yet. `docs/consuming-kestrel-web.md` §11 describes it.
- Hidden blocks are never delivered. A block node may carry `hidden: true`, which the generated page-body schema
  accepts (`{ "const": true }`, never `false`); `BlockNode` has the optional `hidden`. The preset puts
  `site.omitHiddenBlocks:<collection>?field=body` into every public read of a block collection, right after the read
  step: `list<Name>`, `read<Name>`, `resolvePage` and the resolve pipeline of each mounted collection, and `get<Name>`
  of a single with a workflow; never into a read the editor loads from. `presetModuleConfig()` gives each delivered
  type `omitHiddenBlocks` in `delivery-static`. `KestrelBlockRenderer` skips hidden blocks outside the editor preview,
  and the page answer in the server-rendered payload has them stripped. A slot whose children are all hidden reaches
  its block empty. Hidden means not delivered, not confidential: files, revisions and event handlers keep the content.
  - `hiddenBlockFields({ collections, collectionsUi })` in `#kestrel/pipelines` names the block fields per
    collection: `pages`, each mounted collection without `schemas/<name>.body.json`, a single edited with
    `editor: "blocks"`, and a collection with its own body schema whose `collectionsUi` entry sets the new
    `hiddenBlocks: true`. A hand-written module list takes `delivery-static`'s `types.<type>.omitHiddenBlocks` and the
    `blockFields` of a `transfer-default` content export route from it.
  - The admin schema marks a collection whose editors may hide blocks with `blocks.hideable`, derived from the booted
    pipelines: every public read leaves hidden blocks out and no read the editor loads from does.
  - `definePreset()` warns with `preset/hidden-blocks-delivered` about a public read an override leaves without the
    step (kestrel-web 5 refuses it), with `preset/hidden-blocks-static` about a `delivery-static` type without
    `omitHiddenBlocks`, with `preset/hidden-blocks-schema` about an opted-in own body schema without a `hidden`
    property, and throws with `preset/hidden-blocks-editor-read` for a read the editor loads from that runs the step.
    `checkPreset()` returns the new `notes`: `preset/hidden-blocks-own-schema` for a collection with its own body
    schema that has not opted in; `definePreset()` prints them with `console.info` at start.
  - An editor who may save a single but not load it in full (`getAny<Name>`) gets it view only,
    with a note that editing needs the right to see the full content: saving from the public read would delete every
    hidden block and what the site no longer declares. The admin schema marks a single that has this read with
    `editorRead`, `definePreset()` warns with `preset/editor-read-missing` where it is excluded, and `blocks.hideable`
    requires the read the editor loads a document from to be booted.
  - `withoutHiddenBlocks(nodes)` in the public layer strips hidden blocks from a body that code of your own fetched,
    such as `GET /<single>` of a block single without a workflow, which answers the stored body as it is.
  - Editors hide and show a block with **Hide** / **Show** in the block tree's "More actions" menu or with the **Show
    on the website** switch above its fields, where the collection is `blocks.hideable` and the role may change the
    content; it is one undo step and announced to screen readers. **Show** stays available for a hidden block where
    the collection does not allow hiding, and pasting a hidden block there says it stays hidden and can be shown. The tree marks a hidden block with a grey line and
    an eye-off icon named "Hidden", and the blocks inside it with a dashed grey line; the selection line wins. The
    preview next to the editor shows a hidden block with a dashed outline, its pictures dimmed, and a "Hidden" label;
    the preview tab shows the visitor
    view and says how many hidden blocks it leaves out, independent of `previewBanner`. The new site texts are
    `previewHiddenBlock`, `previewHiddenBlocks` and `previewHiddenBlocksOne`. Duplicating or pasting a block, duplicating an entry and copying from another language
    keep blocks hidden. The revision history names blocks hidden or shown in the editor, and the restore confirmation
    lists the blocks a restore makes visible or hides. The switch notes that hidden is not confidential.
- The `transfer` feature imports and exports a whole site through `@michaelthielemann/kestrel-transfer-default`: a
  file is uploaded in parts, checked and then confirmed under `/admin/transfer/jobs/*`, and an export is built and
  downloaded in parts under `/admin/transfer/exports/*`, gated by the new `transfer.import` and `transfer.export`
  permissions, which the bootstrap user's roles are given. It needs `eventsQueue`. The import, check and export
  pipelines are derived at boot from the save and read pipelines the project ends up with, so a replaced pipeline
  is carried into the import. `presetTransferConfig()`, `transferQueueConfig()` and `withTransferRights()` in
  `#kestrel/pipelines` return the module's routes, the queue's `transfer` lane and the roles for a hand-written
  module list, and `checkPreset()` reports a queue without that lane or with too few attempts, and a save or read
  pipeline with a step that reads the request. The preset raises the queue's `maxAttempts` above the module's. An
  export and an import check take `omitHiddenBlocks` for the block fields `hiddenBlockFields()` names, or those
  `presetModuleConfig({ transfer: { blockFields } })` sets instead; `describeTransferExport`
  (`POST /admin/transfer/exports/describe`) answers for an export choice which block fields that applies to, and an
  import job carries the same once staged. With `references` the preset turns on
  `richtextLinks`. The settings export reads `getAnySettings`, the read the editor loads the settings from. The
  job routes are bound to their kind: the import routes run `transfer.readJob:import`, `transfer.cancelJob:import`,
  `transfer.readRunning:import` and `transfer.readReport:import`, the export routes `transfer.readJob:export`,
  `transfer.readRunning:export` and `transfer.cancelJob:export`, so
  an export id on an import route answers 404 and the other way round; `checkPreset()` reports an override that runs
  the unscoped step with `preset/transfer-unscoped-step`. The routes emit `transfer.started`, `transfer.confirmed`
  and `transfer.cancelled`, which the `audit` feature records, and the `auditFinishedTransfers` pipeline records
  `transfer.finished` with the user who started the job.
  - The admin's System area has an **Import/Export** tab for an account with either right. Export picks the
    collections, the media library, the users and the languages, can leave hidden blocks out where the server says the
    choice allows it, shows its progress and
    downloads the file in parts. Import uploads a file in parts with its progress, says what it holds, checks it as a
    migration (identities kept) or an import (new identities), and shows the result per area with the entries that
    need attention and why, in the admin language. Before an import that replaces stored entries, the confirmation
    names each of them, says whether the version history keeps the old content, and starts only after the editor
    ticks that it understood; the entries it names and counts are the ones the server's check says an overwrite
    replaces under the chosen options. It also says what happens to hidden blocks, broken links, dates
    and publishing states. A running import shows its step among the steps it planned; it or a check can be
    cancelled; failed entries can be retried and the full report downloaded. Every admin page tells an account with
    either right that an import or export runs or waits, and in which phase. An account with only one of the two rights
    sees the other half with a note on the missing right. New admin strings under `transfer.*` and
    `system.tabs.transfer`.
  - `create-kestrel` offers `transfer` among the features it does not preselect; choosing it brings `eventsQueue`.
- `presetModuleConfig()` sets `publicWrites` and `permissionlessPipelines` on `kestrel-authz-roles`, so the preset boots
  without a refusal of `login` or `missing-permission` warnings: `publicWrites` names `login` and, with `mfa`,
  `setupSecondFactor`; `permissionlessPipelines` names `me`, `logout`, `changePassword` and `confirmPassword`. A
  pipeline the `exclude` of the `pipelines` option removes is left out. `presetAuthzPipelines(features, changes?)` in
  `#kestrel/pipelines` returns both lists, for a hand-written `authz-roles` entry and for an entry in `overrides`
  that adds pipelines of the project's own.
- A "Fit to width" / "An Breite anpassen" button next to the device and size controls of the page editor's preview
  makes the preview fill the width of its pane again after a device or a size was picked; it shows as pressed while
  the preview fits.

- The crop editor shows the whole image around the crop window, dimmed by a mask clipped to the image, and after a
  save it says "Saving the crop…" and then "Generating variants (x of y)" next to the Save button until the variants
  are done.
- `accept` of `mediaField()` and of a collection's media field override (`fieldOverrides.<field>.options.accept`)
  takes a list of media types and `type/*` wildcards, as in the HTML `accept` attribute: `["video/*"]`,
  `["video/mp4", "video/webm"]`, `["image/png", "video/mp4"]`. The picker starts on the type filter the list falls
  under, greys out files of other types with the reason in their name, and its file dialog offers only matching
  files. A list that is empty or names something other than a media type fails the block build, naming the file and
  the field, and stops a collection override at boot, naming the collection and the field. `docs/field-types.md`
  describes it.

- The build writes `third-party-notices.txt` into `.output/public`, carrying the ISC and MIT notices of the admin icons,
  so the licence text survives a minified bundle; the server answers it at `/third-party-notices.txt`. A file of that
  name in your own `public/` is kept and the layer's text is appended after it. A setup that serves only the delivery
  export has to serve the file next to it. `docs/deployment.md` describes it.
- The rich-text link dialog refuses an address whose scheme the sanitizer would drop (anything outside `http`, `https`,
  `mailto`, `tel`, `kestrel` and addresses without a scheme) with a sentence at the field, and the notice above an
  editor lists stored links a save would drop, so an address no longer disappears without a word.
- `KESTREL_RECOVERY_USERNAME` and `KESTREL_RECOVERY_PASSWORD_HASH` give a locked-out administrator back at the next
  start: `presetModuleConfig()` passes the pair as `recovery` to `authn-multi` and, with the `mfa` feature, to
  `mfa-totp`, which set the new password, end the account's sessions and remove its second factor, once per pair.
  The option `recovery` (`{ username, passwordHash }`, or `null` to turn it off) replaces the variables, and
  `envRecovery()` from `#kestrel/config` reads them for a hand-written module list. One variable without the other
  stops the config from loading; a malformed hash stops the start with the module's config error for
  `recovery.passwordHash`. The deployment guide's "Locked-out administrator" gives the Cloud Foundry steps
  and replaces the recovery script that edited the database next to the running server.
- `defineBlock({ slotLabels })` names a block's slots for editors, per language. The block tree shows the label in the slot head,
  the add button and the block picker details; without one, a slot shows its humanized name and an unlabelled
  `default` slot reads "Content" / "Inhalt".
- `useToast()` has a `warning` tone (`warning()`, `push('warning', …)`); the toast host announces it like an error.
- The admin reads why a path was refused from the structured fields kestrel sends with a path field error
  (`reason`, `path`, `locale`, `segment`, `reservedPath`) and from the path preview's `reasonDetail`, and block and
  repeater-row problems from `details.problems` of the field's schema check; block and row problems of an answer
  without them are still read from its text. An unknown property reported by the block
  schema check (`unexpected property "…"`) is recognised like one reported by the content model check. A refused
  path reads in the save banner as the sentence at the field, without the "Save failed" lead, for a taken path and
  a locale code alike, and the note to fix the highlighted fields no longer speaks of page fields.
- `pnpm generate:error-fixtures` writes the answers of a booted kestrel to every kind of error the admin maps;
  `pnpm test` checks them first and fails when the installed backend answers differently.
- `session.idleTimeoutSeconds` in `presetModuleConfig()` ends an admin session after that many seconds without
  activity. It is passed to `authn-multi` as its own setting and has no default; it needs an `authn-multi` that
  knows it. With it the preset routes `GET /me/session` (`sessionTimes`), and the admin warns before the limit with a
  countdown, "Sign out" and "Extend session". Input in the admin counts as activity at most once a minute;
  `runtimeConfig.public.kestrelSessionActivity` set to `"requests"` counts only the requests of a person's actions.
  The sign-in page after an idle sign-out says so and leads back to the page the editor was on. A session that ends over unsaved changes keeps them on the page and offers sign-in in a new tab, also at the top of
  the page once the dialog is closed. New catalogue keys: `session.idle.*`.
- Every request the admin sends on a timer, not on a person's action, carries the header `x-kestrel-background`: the
  polls of the System tabs, the failed-events count of the rail, Insights Live, the re-render backlog, image variants
  and the publish state the editor follows after a save. A backend with an idle limit for sessions does not count
  them as activity, so an unattended admin tab no longer keeps its session alive; a backend without one ignores the
  header. `ApiRequestOptions` takes `background: true` for the same in your own admin code.
- `runtimeConfig.public.kestrelRouteFocus` (`NUXT_PUBLIC_KESTREL_ROUTE_FOCUS`, default `true`): set to `false`, the
  public layer no longer moves focus to `#site-main` after a client-side navigation, for a project with its own
  focus management. `docs/consuming-kestrel-web.md` (Accessibility) describes it.
- The admin can duplicate a record of a collection: a button on the rows of the list and of the page tree, and in
  the editor header (in the "More actions" menu on a phone), for callers who may read and create in the collection.
  The copy is made in the language being edited, as a draft with the title followed by "(copy)" / "(Kopie)", with
  the slug numbered `-2`, `-3`, … until the path is free, the same parent, new block ids and the block aliases of
  that language moved to them; unique fields other than the slug are left empty and subpages are not copied. The
  editor then opens the copy. The editor header asks first when it holds unsaved edits, because opening the copy
  leaves them behind. New catalogue keys: `editor.duplicate`, `duplicate.*`;
  `list.rowDuplicate` and `toast.duplicated` are now used.
- `KESTREL_VALIDATE_OUTPUT=1` switches on the backend's output validation in the dev server: after every step that
  writes `result`, the backend checks the result against the output the pipeline's steps declare up to that step, and
  a mismatch ends the request with a `500` `INTERNAL`. It is off by default and has no effect outside `nuxt dev`.
  `LayerBootInputSource` takes an optional `validateOutput` (default `false`), which `layerBootInput` passes on to the
  boot input. `docs/consuming-kestrel-web.md` §4 describes the switch.
- `runtimeConfig.kestrel.serverRoutePrefixes` (`NUXT_KESTREL_SERVER_ROUTE_PREFIXES`) lists the paths of your own
  server routes that end in a file extension, such as `/feed.xml`; the public layer's `asset-404` middleware lets them
  through to the router. The value is a comma or whitespace separated list, and an entry matches the path itself and
  everything below it. `docs/consuming-kestrel-web.md` has a section "Your own server routes".
- A field has a localized help text, `hint`: `textField({ hint: { en, de } })` and the other field factories take it,
  and `fieldOverrides.<field>.hint` sets it for a collection field. The admin shows it below the input and ties it to
  the input with `aria-describedby`; the slug and mounts fields show their own explanation behind it. A field
  component of your own receives it as the new optional `hint` prop of `FieldComponentProps`.
- `docs/consuming-kestrel-web.md` has a section "7.5 Importing content" for moving the pages and media of an older
  site into a kestrel-web site with a script: the order of the calls, what the system assigns, how links and
  references behave on save, resuming an interrupted run, writing the settings, the redirect limits and how the
  running time grows. `examples/import-content.ts` in the repository is a runnable script that follows it and can be
  run again without creating anything twice; `pnpm typecheck` covers it and an end-to-end spec runs it twice.
- `kestrel upgrade` carries the `overrides` and `auditConfig` entries a new project gets in `pnpm-workspace.yaml`
  into an existing pnpm project. `deps/workspace-entries` reports the missing entries and `fix --write` merges them
  into the file's block-style `overrides:` and `auditConfig:` keys, appends a missing key, or creates the file next to
  a lockfile that has none; a value the project set is kept, a flow-style key stays manual, and a project inside a
  workspace whose root lies above it is only told which entries that root needs. Writing the YAML file needs
  `@michaelthielemann/kestrel-upgrade` 6.1 or later; with an older one the finding stays manual. `deps/nuxt-floor`
  reports a project whose `nuxt` range starts below 4.7.1, the lowest release the layer runs on, and
  `deps/workspace-review` reports an audit exception past its review date and an override the lockfile has outgrown.
  See "Entries a new project has in pnpm-workspace.yaml" in the consuming guide.
- A client-side navigation on the public site is announced and moves the focus. The layer's `app/app.vue` renders
  `<NuxtRouteAnnouncer />`, which reads out the new `document.title`, and a client plugin focuses `main#site-main`
  (now `tabindex="-1"`, without a focus ring) after a navigation to another path. No focus moves on the first load, for
  a query-only change, for a target with a hash or under `/admin`. The error page focuses its `main` the same way when it
  replaces a page after a client-side navigation. A project with its own `app/app.vue` needs `<NuxtRouteAnnouncer />`
  there (and none anywhere else, or every navigation is announced twice), and a project with its own layout
  `<main id="site-main" tabindex="-1">`. See "Announcing and focusing a
  client-side navigation" in the consuming guide.
- A project can set the texts of the public site's frame for any language in `shared/site-i18n.ts`
  (`defineSiteI18n()`, resolved as `#kestrel/consumer-site-i18n`): the default layout's skip link and navigation and
  language labels, the error page's texts and the preview's banner and notices. Each text falls back on its own,
  from the page's language to the default language and to English, and a text that comes from another language than
  the page's carries its own `lang` attribute. The layout used to fall back on English alone for a language it had no
  texts for and now falls back on the default language; the error page and the preview share that rule. A
  language without a built-in text and without an entry still shows English when it is the default language. Nothing
  changes for a project with `de` and `en` only. See "The site's own frame texts" in the consuming guide.
- The README `create-kestrel` writes says that `/` answers `404 Page not found` until a page with the slug `home` is
  created and published, so a new project's first request is not mistaken for a setup error.
- `useCapabilities()` offers `hasPipeline(name)` and `pipelineRoute(name, params?)` for a consumer's own pipelines. They
  resolve exactly like `has()` and `route()`, and `pipelineRoute()` throws `MissingCapabilityError` for a capability the
  caller does not have.
- The block tree tells blocks of one type apart: under the type label each row shows the block's alias or, without one,
  the start of its first non-empty `text` or `richtext` prop (tags removed, about 40 characters). A block without text
  shows only the type label. The text is part of the accessible names of the row and of its move and more-actions buttons.
  The catalog text `blocks.more` takes a `{name}`
  placeholder next to `{n}` (an override without it keeps working), and `blocks.aliasHint` now says that the alias appears in the block tree and in
  search, never on the website.
- `KestrelUiDialog` takes `persistent`: a press outside the dialog no longer closes it, while Escape, the close button and
  the dialog's own buttons still do. The dialog that shows a second factor's one-time enrollment code uses it while the
  code is on screen, so a click next to the dialog does not lose the code, and offers a button that copies the code.
  Until the code has been copied, Escape, the close button and **Done** show a warning step in the same dialog (go back
  to the code or close without it); after a copy they close directly. New keys: `users.enrollmentCodeCopy`,
  `users.enrollmentCodeCopied` and `users.enrollmentCodeCopyFailed`.
- `richtextField` takes `headings` (the heading levels the editor offers, `[]` for the paragraph only) and `formats`
  (`bold`, `italic`, `underline`, `strike`, `code`, `highlight`, `subscript`, `superscript`, `link`, `bulletList`,
  `orderedList`, `blockquote`, `codeBlock`, `horizontalRule`). A collection field of the storage type `richtext` takes
  them through `fieldOverrides.<field>.options`. Without options the editor offers what it did before; the toolbar,
  the keyboard and pasted content keep to the set. When you limit a field that already holds content, the editor drops
  what the set does not allow the next time the field is saved, so an existing H1 becomes a paragraph. The new
  `RICHTEXT_FORMATS` list, the `RichtextFormat` type and the `RichtextFieldOptions` type describe the options; like the other field
  types they are auto-imported (`RICHTEXT_FORMATS` and `RichtextFormat` from the layer's `types/kestrel`, `RichtextFieldOptions`
  from the field factories). An unknown format or heading level stops the start (a collection
  field) or the build of the block (a block field), naming the field and the entry.
- The Prose block of a project created with `create-kestrel` offers H2 to H4, bold, italic, lists, links and quotes.
  Existing projects keep their block.

- `<KestrelRichtext :html="…" />` sanitizes an HTML string through `useSanitizedHtml()` and renders it inside one
  `<div>`, which takes the `class` you give it. The `Prose.vue` block of `create-kestrel` and of the playground
  render through it instead of a `v-html` of their own; new projects get that block from the next `create-kestrel`,
  which is released together with this kestrel-web minor.
- The build fails on every `.vue` file under `app/blocks/`, `app/layouts/` or `app/components/global/` that
  renders HTML itself: `v-html`, a template binding of `innerHTML` (`:innerHTML`, `v-bind:innerHTML`, `.innerHTML`)
  or an `innerHTML` key in a `v-bind` object, and in a `<script>` block (TSX and JSX included) an assignment to an
  element's `innerHTML` or `outerHTML`, a call of `insertAdjacentHTML`, an `innerHTML` key in the props of `h()` or
  `createVNode()` or an `innerHTML` JSX attribute. An `innerHTML` key passed to `useHead()` does not count.
  `kestrel upgrade check` reports the same files as `site/raw-html` errors.

- `runtimeConfig.kestrel.siteCspReportOnly` (`NUXT_KESTREL_SITE_CSP_REPORT_ONLY`) takes a Content Security Policy that
  the site's pages rendered by the server and the editor's preview under `/_preview` send as
  `Content-Security-Policy-Report-Only`; `/admin` keeps its own policy and never gets it. The browser blocks nothing
  and reports what the policy would block to the endpoint the policy names, or only to the console without one. The
  default, an empty string, sends no header; a policy with a line break or a character beyond Latin-1 stops the start.
  A report-only policy the app sets itself (route rule `headers`) wins. A statically exported site served by another
  host never carries it. Nuxt's inline import map and `window.__NUXT__` script report on every page against a
  `script-src` without `'unsafe-inline'`; the layer gives the site no nonce (`docs/deployment.md` §7).
- `runtimeConfig.kestrel.hstsMaxAge` (`NUXT_KESTREL_HSTS_MAX_AGE`) makes the server send
  `Strict-Transport-Security: max-age=<n>` on every answer, without `includeSubDomains` or `preload`; `0` sends no
  header, and unset it follows the session cookie (see Breaking). A value that is not a whole number of seconds stops the start. A header the app sets itself (route
  rule `headers` or a server middleware) replaces it, and a statically exported site served by another host never
  carries it: that host sets HSTS. The nginx examples in
  `docs/deployment.md` hide the process's header with `proxy_hide_header Strict-Transport-Security`, since nginx sends
  its own after it and a browser reads only the first; add that line to a proxy of your own that sets HSTS before
  setting the variable.
- `GET /admin/schema` carries `robotsPolicy`, the policy `robots.txt` carries (`allow` or `disallow`) and its `source`: `config` for a `robots.policy` in the entry's own config, `env` for one the preset took from `KESTREL_ROBOTS_POLICY` or one in the entry's config that equals the variable (a project that passes `robots: envRobots()`), `default` when none is set and the module decides by the running process's `NODE_ENV`. The field is absent when `robots.txt` is not written; `robots` is unchanged. `robotsPolicyOf(modules, env)` in `server/utils/admin-schema.ts` computes it, `envRobots()` takes an optional environment map, and System → Delivery shows the policy and its source, with a warning when nobody set one and crawlers are let in, the case of a staging server run from a production build.
- `kestrel upgrade check` reports `preset/robots-policy` (`warning`, manual) for a `kestrel-delivery-static` entry that writes `robots.txt` without a `robots.policy`: one written by hand, or built by `presetModuleConfig()` with an `overrides` entry that replaces `robots` without a policy. Such an entry decides by the running process's `NODE_ENV` and never reads `KESTREL_ROBOTS_POLICY`. `kestrel upgrade check --fail-on warning` now exits 1 for these projects.
- A trigger on a pipeline the project did not load, which stops the start with `unknown-trigger-pipeline`, now adds to the
  boot message that pipelines of your own belong in `pipelines/index.ts` and that the server needs a restart after
  creating it. `kestrel check` reports the same hint as the new warning `pipeline-entry-hint`. The message of
  `presetModules()` for a module without an implementation names `kestrel.modules.ts` as the place for `extra`. The build
  warns about a `modules.ts` or a `pipelines/<name>.ts` in a project without `pipelines/index.ts`, files the layer
  never reads. The consuming guide has a recipe for an endpoint of your own and compares the layout with the backend's.
- The admin dialog "New folder" offers a valid name when the typed one is not allowed: umlauts and `ß` spelled out, spaces turned into dashes (`Fotos Sommer` becomes `Fotos-Sommer`), as a button below the message. The message carries the new catalog key `media.folderNameSuggestion`; a consumer catalog without it falls back to English.
- With the `migrations` feature and `references` or `links`, the preset adds the event pipeline `rebuildIndexesAfterMigrations` on `migrations.applied`: `references.rebuild` and `references.scan` with `references`, `links.rebuild` with `links`. A migration that changes reference or link fields no longer leaves those indexes stale until someone rebuilds them by hand. During the rebuild **Broken links** is empty until the next `checkLinks`, and with `kestrel-references-default` 6.0.x, which empties the index before refilling it, the delete guards let a referenced page or file be deleted (`docs/migrations.md`). With `kestrel-events-direct`, the event of a boot-time apply runs no pipeline. `offer/event-queue` counts the pipeline as idempotent.
- `presetModuleConfig({ eventsQueue: { publishInLane: true } })` (`false` by default; needs the `eventsQueue` and `delivery` features) runs `publishPage` in a lane of its own, `publish`, instead of in the request: a save answers before its page is rendered and reports `_events.status: "pending"` until the lane has run. `unpublishPage` stays in the relay, so a deleted page is not served after the response. `relayPipelinesFor(features, wiring)` and `lanesFor(features, wiring)` take the switch as an optional second argument. The switch is not passed to the module. The admin shows a save whose delivery the queue still owes with one info toast and the amber "Waiting" lamp instead of "Live", reloads the delivery status with growing pauses until it changes, and ends a render that failed meanwhile in the error toast and the red lamp, taking the info toast down first. After two minutes without a change the lamp stays amber and an info toast names System → Events; the status is then checked once a minute and whenever the tab becomes visible. The info toast names no place to retry, and the toast of a failed delivery stays 10 seconds.
- `pnpm test:e2e:ci-fonts` runs the `fresh` and `flows` e2e projects in the pinned Playwright image with the DejaVu
  fonts of the CI runner, so a local run measures text like the `e2e` job does.
- The deployment guide describes how to reset the second factor or the password of the only administrator while the
  server keeps running, with a script for a second process on the SQLite file, and recommends two administrator
  accounts; the scaffolded `README.md` does too.
- The alias `#kestrel/migration-files` is a server-safe twin of `#kestrel/migrations`: its only export,
  `migrationFiles: string[]`, lists the file names under `migrations/` and imports nothing.
- `create-kestrel` lists `NUXT_KESTREL_ACCESS_TRUST_PROXY`, `NUXT_KESTREL_ACCESS_PROXY_HOPS` and
  `NUXT_KESTREL_ACCESS_TRUSTED_PROXIES` as commented example lines in `.env.example`, for a site behind a reverse
  proxy. They are not written to `.env`, and a copied line stays commented so an empty value cannot stop the start.
- `GET /admin/schema` writes an `http` log line like every other route, with the run id, status, duration and
  client address.
- A production start with an empty `NUXT_KESTREL_ACCESS_ADMIN` logs one warning that `/admin` and the sign-in are open
  to every address, and adds that no second factor is active when the config has no `mfa-totp` entry, one with
  `enforce: "none"`, or a `login` pipeline without `mfa.check`. The empty list stays open by default; `nuxt dev` and a set list log nothing.
- `create-kestrel` writes the commented line `# NUXT_KESTREL_ACCESS_ADMIN=` to `.env` and `.env.example`, and its
  feature list recommends `mfa` when the admin is reachable from the internet. `mfa` stays off unless chosen.
- `runtimeConfig.public.kestrelTimeZone` (`NUXT_PUBLIC_KESTREL_TIME_ZONE`) sets the site time zone, an IANA name
  such as `"Europe/Berlin"`. With it, the admin's date fields of every precision read and write their value in that
  zone instead of the editor's browser zone, a form with date fields names the zone once above its fields, and the new
  auto-imported `formatFieldDate(ms, locale, precision?, options?, timeZone?)` renders a date field in it, so the
  server render, a static export and the browser show the same day; `timeZone` serves a caller outside a Nuxt app
  context. The default, an empty string, keeps the browser zone in the admin, and `formatFieldDate` then formats in
  UTC; a name the server does not know stops the start. A browser that does not know the name shows a warning above
  the form, and its date fields show no value and take no input. `siteTimeZone()` reads the setting.
- `create-kestrel` asks for the site time zone (`--time-zone`, default `UTC`, also under `--yes`), refuses a name it
  does not know and writes it to the project's `nuxt.config.ts`. Its template sets the key that this kestrel-web minor
  adds, so `create-kestrel` is released from the same commit, after `scripts/create-kestrel-versions.mjs` has raised
  its `kestrelWeb` floor to it.
- A block that throws while the server renders a page, and a stored block type without a component in
  `app/blocks/`, now write one error line each to the server log with the block type and the page path, and the
  page answers with the header `x-kestrel-render-problems` holding the number of blocks it left out. Before, both
  disappeared from the published page without a word while the response stayed `200`. The page still renders
  without them, and the editor preview shows them as before.
- A failed render names what failed and the cause: the stored delivery status, and with it System → Events, reads
  `Block "quote" (position 3, id b7) failed to render: TypeError`, one line for each of the first ten problems, with a
  system code, the status of an answer or the error class as the cause. The error message, which can carry internal
  addresses, stands in the server log alone, with the page path and the block. A data source that did not answer
  reads `could not read its data source` instead, an error outside the blocks is named instead of `responded 500`,
  and a position counts hidden blocks, as the editor does. The editor status lists every failed block by its label
  and its place in the form, with the cause and the fix but without the message; a click on a block shows it in the
  structure, which marks the failed blocks too, and both give the number of failures beyond the first ten. The fix ends
  with the step the header offers: saving, or publishing the working copy. For an error in a block or in the layout an
  administrator reads that the server log has the cause. After a failed render the save status says "Saved." instead
  of "Saved and published.", and the toast names the cause and what visitors see. Once the attempts are used up the
  status offers to render the page again, except for an unknown block type or a failed layout, and
  a failure of a delivery that ran within the save is announced like one from the queue. `NuxtTarget.fetch` takes a
  second argument for it, `onProblem`. A target of your own whose function takes only the path keeps working: its
  whole pages are exported as before, and a page with a part left out is refused with the number of parts instead of
  the block names.
- A hook of the head (`entries:*`, `tags:*`, `ssr:*`) that fails during the server render is logged with the page path
  and counted in `x-kestrel-render-problems`. Before, the error ended as an unhandled rejection.
- `rerenderPage` (`POST /admin/rerender/pages/:id`) and `rerender<Name>` of each mounted collection
  (`POST /admin/rerender/<name>/:id`) render one stored page again within the request and answer its publish status. They
  belong to the `delivery` feature and need `pages.write` and `pages.manage`, or the two rights of `<name>`. "Render page
  again" in the editor calls them.
- The editor's preview speaks to the editor in the language of the admin instead of the page's: the banner, the note on
  hidden blocks, the mark of a hidden, a failed or an unknown block, a failed layout and the placeholder of a deleted
  image. A preview opened without the editor keeps the page's language.
- The editor's preview names a block that fails to render as the block structure does, by its label with its alias or
  excerpt, and gives the cause: an error in the block, a data source that is not reachable (`previewBlockCause` and
  `previewBlockSource` in `shared/site-i18n.ts`) or an unknown block type. The error message stands there only in
  development; a production build writes it to the browser's console. The notice is shown on `--color-surface` and in a size that does not shrink with the preview's
  scale. A layout that fails is reported instead of leaving the preview blank (`previewLayoutError` and
  `previewLayoutFix`).
- `renderer/nuxt` takes `fetchTimeoutMs` (a positive integer, no default): with it set, a page or build asset whose
  response and body have not arrived within that many milliseconds ends the render with `TRANSIENT`, like a fetch
  that does not respond at all. The server render itself goes on. Without it the renderer waits as before. Set it at or just above
  `dependencies.renderTimeoutSeconds * 1000` of `delivery-static`, so that a render `delivery-static` has given up on
  ends instead of running on.
- `kestrel upgrade data` validates the stored body of `pages` and of every mounted collection without its own
  `schemas/<name>.body.json`, in every locale, against the block schema the project's `app/blocks/*.vue` build, and
  reports mismatches as the warning `data/block-body`: unknown block types with the `renameBlock` helper, props a
  block no longer declares with `renameProp` and `omit`, and every other mismatch, each with the documents and
  locales. The exit code stays `0` for these warnings. After every start the server checks the stored body of every
  collection its validator has a `<collection>.body` schema for, with that validator, without delaying the start,
  and logs one warning with the number of documents that do not match.
- The build warns about every `.vue` file in a subfolder of `app/blocks/`, which the scan does not read, so a block
  moved into a subfolder no longer vanishes from the picker, the schema and the published pages without a word.

- `preset/override-drift` of `kestrel upgrade check` no longer lists the guard steps and write companions an override
  lacks: `preset/problem` reports them as `preset/override-drops-guard` and `preset/override-drops-write-companion`
  (see `### Breaking`), so they appear once.
- The dashboard shows a warning when the replication reports a hint, with a link to System → Replication, and that
  tab shows the hint as a warning above the status. The hint covers syncs that have stopped succeeding, a second
  process writing to the replica and a prepared restore; the probes `/api/ready` and `/api/health` answer as before.
- The replication notice reads each hint of kestrel 7's `notes` by its code: a prepared restore, an empty start, a
  sync that has fallen behind, a second writer, a large database file, a lock heartbeat that failed and a lost lock
  each get their own line in the admin language, one below the other, each with the server's text behind its own
  "Technical details for support". A lost lock is an error and stands in an error box of its own above the warnings;
  every other hint, an empty start included, is a warning. Each box is titled for its tone and count ("Replication
  reports an error", "Replication reports 3 notices"); the dashboard card takes the strongest tone, its title and
  icon, and lists errors first. A code the admin does not know reads as a neutral further hint, and a status with
  `note` alone as the generic line. New admin strings: `replication.notes.<code>` for the seven codes,
  `replication.notes.unknown`, `replication.errorTitle_one` and `replication.errorTitle_other`; with an error the
  status chip of the replication panel reads `replication.pillError` ("Error") instead of "Notice".
- The chips of the documents that use a file or a record name the languages of that use after the title, such as
  "About us · DE, EN", from kestrel 7's `locales` of each referrer; a use in a field that is not localized holds in every
  language and shows none. Entries of one document are merged: their languages are joined, unless one of them holds
  in every language. A chip opens the document in the current content language when the use is there, else in its
  first language the site configures, else in the editor's default. Screen readers hear the languages after
  "Languages:". `ReferenceTo` carries the optional `locales`, and a `KestrelUiReferenceList` item the optional
  `detail` shown after its label and `detailLabel` read before it. New admin string: `refs.locales`.
- System → Images names why a variant failed from kestrel 7's `code` of each failed variant: an original that cannot
  be read as an image, a render that took too long, content that does not match the image type, a render error, an
  empty result, a storage write that failed and a render that was begun too often each read as their own message in
  the admin language, with the server's text still behind "Technical details for support". `unknown`, a missing code
  and a code the admin does not know keep the generic message. New admin strings: `images.failure.<code>` for the seven
  codes.
- `NUXT_KESTREL_ACCESS_PROBES` (`kestrel.access.probes`): with `minimal`, a `GET` or `HEAD` of `/api/health` or
  `/api/ready` from outside the `site` list is answered with `{ ok }` or `{ ready }` alone instead of 403, so a
  platform check works without its address in the list. The default `listed` refuses it as before.
- `NUXT_KESTREL_ACCESS_PROBE_DETAILS` (`kestrel.access.probeDetails`): with `admin`, `/api/health` and `/api/ready`
  answer `error`, `state` and `uptimeSeconds` only to a caller from inside the `admin` list whose session passes the
  new preset pipeline `probeDetails` (`authn.requireUser`, `authz.requireRole`, `authz.require:system.manage`, no
  trigger); every other caller gets `{ ok }` or `{ ready }`, a 503 of `/api/ready` with `code`, under the same status
  codes. The 503 every other route answers after a failed boot then carries `{ state }` alone. `admin` is the
  default (see Breaking); `all` answers every caller in full, and `nuxt dev` always does. An unknown value of either
  setting stops the server at start.
- `docs/deployment.md` §7.5 has a reference nginx configuration for an S3 blobstore, "Serve the static export from an S3
  bucket": pages, `/media/`, `/_nuxt/` and the index files are fetched from the `site/` prefix with the headers of the
  filesystem example, a fallback of `/_nuxt/` and the files of `public/` to the Node process, and no cookie or
  `Authorization` header sent to the bucket. The Cloud Foundry section gains a manifest, a `kestrel.environments.json`
  and the changes that make that configuration the `nginx.conf` of an nginx app in front of the Node app.
- `docs/deployment.md` §7 and §7.5 show a read limit for `/api/` in front of the Node process: a `geo` block for exempt
  addresses, a `map` that counts only `GET` and `HEAD`, `limit_req_zone` with 5 requests a second, and a `/api/` location
  of its own with `limit_req` (burst 40) and `limit_req_status 429`, in the filesystem, the S3, the cache and the Cloud
  Foundry examples. The section also names what the limit leaves open and how `maxLimit` of `kestrel-content-default`
  caps a list, with the admin calls that a value below 200 breaks.
- A `fieldLayout` that leaves out a declared field now logs a warning. The editor shows only the fields a layout
  names, so a left-out field cannot be edited and, if it is required, still blocks saving. The warning covers a
  block's `defineBlock({ fieldLayout })` at build time (file and field names), a collection's `fieldLayout` and a
  field named twice in it, and the `fieldLayout` of repeater fields in blocks and collections, nested ones
  included (once per message and process, logged when the admin schema is served). `editorOwned`, `seoFields`,
  `layout`, the workflow field and the preset's `settings.mounts` field are not reported. Nothing is rejected that worked before; in a
  collection, list a field in `editorOwned` to hide it on purpose.
- A block whose `defineProps` has props but no field factory (`defineProps({ quote: String, author: String })`, or
  the array form) now logs one build warning naming the file and the props: the block has no editable fields, and
  values for those props sent through the API are rejected by the body schema. A block with at least one field
  next to display-only props, and a block without props, are not reported.
- The status-filter check also covers the pipelines of your own (see Breaking). `unfilteredPipelines`, an optional list of the
  collection in `shared/collections-ui.ts`, names a pipeline that reads unfiltered on purpose. The collection needs an entry
  there with `label.singular` and `label.plural`, even when its workflow is derived. The list is checked by
  `defineCollectionsUi` and not sent to the admin, and never exempts the preset's own read pipelines.
- The warning about a configured module whose feature is off carries the code `preset/module-without-feature` and
  is part of `checkPreset().warnings`, so `kestrel check` reports it; `definePreset()` logs the same text as before.
- `definePreset()` takes `homeSlug` from the `routes.pages.home` of the `site-default` entry in `modules` when the
  option is left out, as it does for `prefixPrimary`, and falls back to `"home"` without such an entry. A `homeSlug`
  that differs from the entry still throws `preset/home-slug`. `create-kestrel` and the playground pass `homeSlug` to
  `presetModuleConfig()` only.
- `#kestrel/pipelines` exports the types of `shared/model`: `NavigationItem`, `NavigationLink`, `NavigationLinkType`,
  `UntranslatedPagesPolicy`, and `ContentModelType` and `ContentModelField`, which take the names of the project's own
  field types as a parameter (`ContentModelType<keyof typeof fieldTypes>`). The public layer takes `NavigationItem` from
  there instead of from `shared/model`, and `untranslatedPages` and `previewBanner` default to `"notFound"` and `true`
  when `shared/model` leaves them out, where the build failed before. A `shared/model.ts` scaffolded by `create-kestrel`
  uses these types instead of copies of its own; an existing one keeps working unchanged. Such a project needs a
  kestrel-web with these exports, so `create-kestrel` is released from the same commit as this kestrel-web minor,
  after `scripts/create-kestrel-versions.mjs` has raised its `kestrelWeb` floor to it.
- The confirmation of a restore in the version history names what restoring does to the saved record: a draft version
  over a live language takes it offline (and removes its delivered files when the pages are delivered as files), a
  live version over a draft publishes the old content at once, a live version over a live language publishes it
  again, and a version with another address or parent says so, with the old and the new address. The redirect that
  the `redirects` feature records is promised once, only for a page that is live before and after the restore. Fields
  that are not localized, the status included, are named as applying to every language. A refused restore (a
  taken address, a version without stored content) is shown once as a notice without status code and error id, the
  consequences are withdrawn and the restore button is disabled. The comparison runs against the saved record, not the
  editor's unsaved content, and a field the record never had is not listed as changed because the editor shows a
  placeholder value for it, in the confirmation and in the version's changed fields alike. `EditorExpose.savedValues`
  gives that record, `ApiErrorDetails.bytes` is the size a restore reports for a version without stored
  content.
- The editor keeps unsaved changes in the browser (IndexedDB `kestrel-admin-drafts`) as a local backup, one per site,
  account, collection, record and language, and only the fields that differ from the saved record. When the record is
  opened again and a backup differs from it, a notice above the form says when it was saved and offers to restore or
  discard it; if the saved version changed since, the notice warns that saving the restored backup overwrites that
  change. Restoring is one undo step, discarding deletes the backup for good. A successful save removes it; leaving the
  editor, a session that ended and signing out keep it. It holds form values only and is never offered to another
  account. Without IndexedDB, or in a window that does not allow it, nothing is kept. `docs/consuming-kestrel-web.md`
  lists it under Personal data.
- `FieldComponentProps` has an optional `fieldKey`, the field's key in the record; `name` stays the resolved label. A
  custom field component declared with `defineProps<FieldComponentProps>()` receives it as a prop, one with its own
  prop list as the attribute `field-key` on its root element.

- `GET /users/roles` (pipeline `listAssignableRoles`, `users.manage`) answers `{ roles }`, the role names the project
  configures, in configuration order. `GET /api/limits` also answers `minPasswordLength`, the minimum of the account
  module (12 when its config names none). The admin's New user and Edit user dialogs offer exactly the configured roles
  and the three password dialogs check against the server's minimum. The catalogue texts `account.password.tooShort`,
  `users.passwordTooShort`, `users.passwordHint` and `users.passwordOptionalHint` take `{n}`, the new key
  `users.rolesUnavailable` (Edit user) and `users.rolesUnavailableNew` (New user) are shown when the roles cannot be
  loaded. A catalogue override that names a fixed password length such as "12" should use the placeholder `{n}` instead.
  The keys `users.rolesLoading`, `users.rolesNotConfigured`, `users.rolesNotConfiguredHint`, `users.passwordHintPending`
  and `users.passwordOptionalHintPending` are new. `KestrelUiBadge` takes `variant="warning"`, and an option of
  `KestrelUiCheckboxGroup` may carry a `badge` text; Edit user marks a role the account holds that the project no
  longer configures with it. The keys `users.roleAdmin`, `users.roleEditor`,
  `users.roleName` and `users.roleAdd` are removed: delete the override.
- The build warns when a composable or util of the project, or one that a module registers, has the name of a helper the
  guide offers for your own calls (`useSitePage`, `defineBlock`, the field factories and the others it lists): Nuxt's
  auto-import prefers it, so your own call sites would run it instead of the helper. The layers import their helpers
  explicitly and are not affected. The warning names the auto-import and both sources, once per name, and never stops
  the build.
- The error page of a server failure (status 500 and above) adds a hint to try again later and a button that reloads the
  page. When the failing request had an id, the error carries it in `data.requestId` and the page shows it small as a
  support reference.
- A field that `editorOwned` keeps out of the form and that a save is refused for, because its file or entry does not exist,
  has a type the field does not take, or its list is too long, is named above the form with a way out. A button empties a field
  that holds one file or entry; out of a list or the rows of a repeater it takes only the files and entries that are wrong or
  missing, and everything else stays. Each field and cause is named once, with the number of files, entries and rows, at most
  four at a time. The content can be given back until the next save. These checks are new for a single
  collection (see "Breaking"), and the form has no other place to correct such a field. Where a required value would go with
  them, and in a list that is too long, nothing is offered; the notice says so and whom to ask.
- `KestrelUiField` takes `note`: an info line under the field for what the admin did with a valid entry, shown beside an
  error or a warning, part of the description of the control and read out once with the label. It takes a text or a
  `DisplayText` with a fix; a field that may give one passes `null` while it has none.

### Changed

- The admin calls the settings field for the addresses of collections "Mounted collections" wherever it is named.
- The head of the record editor and the rows of a list show deleting as a red icon button; the one in the head is
  named "Delete" and has that tooltip. The kit's `Button` has the variant `icon-danger` for it. Where the head is short
  of room, versions, duplicate and delete fold together into a "…" button without text.
- Taking a block away is called "Delete" instead of "Remove", and so are the other places where content is gone for
  good afterwards: the question before stored content is lost, the version comparison, translations, hidden blocks in
  an import, orphaned image sizes, notifications, jobs and automatic redirects. "Remove" stays where only an
  assignment goes, such as a link, a file of a field, a favourite or a parent page. A test or a text of your own that
  looks for the old words has to follow.
- A dialog of the size `lg` or `xl` is as wide as its content needs, at least 32rem and at most the width of its size,
  and its sentences take the width there is instead of setting it. `KestrelUiDialog` has the property `fill`, which
  keeps the full width of the size.
- An info button stands next to the label, badge or heading it explains. The style class `ui-help-pair` sets the two
  side by side.

- A language of an entry is there once it was saved, also with every text empty. The editor, the language bar and "delete
  translation" read this from the translation state: a language with an emptied title is no longer offered to be added or
  taken over, and one that was only begun, for example without its address, can be edited and deleted. Deleting the only
  language that is there is offered as deleting the whole entry, and the dialog names the languages that are only begun,
  which go with it. The texts that move an entry to the trash speak of all its languages. An override without the
  translation state of a collection shows none of these marks, and a content module of your own whose translation state
  answers no `stored` does not offer "delete translation". A component of your own that
  renders `KestrelLocaleBar` passes `stored` where it passed `translations`. New admin strings:
  `list.deleteOnlyPresentNote` and `reason.content.lastTranslation.fix`; check your texts for `reason.content.lastTranslation`,
  `translationRefusal.lastTranslation` and its `.fix`. Upgrade rule: none.
- Admin: the list of a collection without a text field heads its first column "Name" instead of "Title", also on a site without
  field grants. Where such a collection has a slug, that column shows it, and there is no second column with the slug.
- A `schemas/<name>.body.json` needs no marks any more: the server adds to it, when it starts, what it protects in the blocks
  (see "Security"). The file still says which blocks and values the body takes, and the marks it has keep their effect, but it
  cannot take the protection away: rich text it did not mark, or marked as plain text, is sanitized at the next save, and a save
  with an unsafe link address in a block is refused with 400. Fix for HTML that has to stay as it is: a prop of another type than
  `richtext`. A place only the file knows needs its own mark, as before, and so does a body that is no list of blocks. Under
  `nuxt dev` the server restarts when such a file is added, changed or removed, and in a project that has one also when the fields
  of a block change. Upgrade rules: `kestrel upgrade check` names
  each such file and the places as `preset/own-body-schema`; `kestrel upgrade data` lists the stored values as `data/unclean-html`,
  `data/link-target` and `data/block-body`.
- A browser keeps the redirect of a moved page for an hour, not for good: the Node origin sends it with
  `Cache-Control: private, max-age=3600`, so a page moved back to its old address opens there again after an hour at the
  latest. `private` keeps the redirect out of a page cache in front of the server. The seconds are the option `autoMaxAge` of `redirects-default`, `false`
  leaves the header out; the redirects of rules are sent as before. Needs kestrel 7. A static host sends the header
  itself, from `maxAge` in `redirects.json`: take the current `examples/nginx-njs`, or generate the `map` again as
  below.
- The script that turns `redirects.json` into an nginx `map` is a file of the package,
  `cli/redirects-to-nginx-map.mjs`, with new lines for the `server` block ("Redirects at the edge" in
  `docs/consuming-kestrel-web.md` §8). Replace a copy of the script the guide printed before: nginx refuses its file inside
  a `server` block and with a wildcard rule, and it writes `"`, `;` and `$` of a rule unescaped, so a rule could change
  the nginx configuration.
- An upload whose origin is "Human-made" is sent without a tool and a model typed before. The dialog hides them and keeps
  them until it is closed, for an origin that is chosen again.
- The admin sends the texts of a file, the origin of a text, block texts, the comment of a workflow step and the name of a
  version as they were typed, with spaces at their edges. Before, it cut them silently. A comment the workflow requires has to
  hold more than spaces.
- Admin: an address derived from a title, numbered for a duplicate or copied into a translation is shortened to 255
  characters, at a hyphen in the second half where there is one. An address you type is never shortened.
- Admin: a reserved or language-code address names its step apart (`field.slug.reserved.fix`, `field.slug.locale.fix`);
  check texts of your own for `field.slug.reserved` and `field.slug.locale`.
- A failure because the service is temporarily unavailable says first what failed, and the same sentence everywhere.
  More admin texts keep their step in a `.fix` string of its own (`translationRefusal.*`, `editor.translationDeleteBelow`,
  `media.upload.tooManyPixels`, `transfer.failure.TRANSIENT`, `transfer.refused.checksum`,
  `trash.tree.homeHasNoChildren`, and the new `session.idle.endedFix`), German asks in the infinitive, and the
  delivery reference reads "Error ID". Check texts of your own for these keys.
- Admin, German and English: every failure names what failed and its cause, and the step follows apart. Dashes between
  two parts of a sentence are en dashes, and a whole sentence ends with a period.
- Admin: a publish of chosen entries and of one entry show in the same box that the change takes the page offline, and
  the error id of a start that failed stands on its own line with a button that copies it.
- Admin: the alternative text in the file view of the media library behaves as in the detail column, and Enter saves it
  in both.
- Admin: every scrolling window fades out at its lower edge while there is more below, and a field reached with the
  keyboard is scrolled clear of the fade.
- Admin: the media library, the overview and the notifications have a new layout of rows, edges and spacing, also on a
  phone.
- Record editor header: what deviates (changes not live, waiting delivery, older version) stands before the publication
  state from 1100 px and after it below, and delete is a plain destructive button.
- An empty block tree shows an empty state (`blocks.empty` lost its full stop).
- The block picker shows its actions without hover and lines up its names.
- The preview bar has the spacing and type of the other bars.
- Every dismissible notice closes with the same button.
- Admin: an unexpected server error states the same cause everywhere, with the pointer to the server log for system
  managers and "An administrator can check this." for anybody else; the "Recent failures" list of Insights words a
  failure without a reason by its code. After such an error the editor no longer advises to save or publish again, a
  bulk result shows every account the error id beside a cause it cannot name, and a failed sign-in reads "The sign-in
  failed."
- A list opens at its chosen entry, search hits start at the top, and every list and pop-up stands 6px below its
  field. Open fields look the same; record titles in lists are hyphenated, folder and file names are not.
- Multi selects count their entries and name the record to add; repeaters count their rows.
- The rich text bar shows the block type in short (H2) and its link panel has labels.
- A press below a last block that is no paragraph opens a paragraph to write in.
- The alias of a block reads like every other field.
- Switches with two buttons take the full width; the media picker and the crop dialog have a tidier layout.
- An upload row in a media field looks like a stored file and can be dismissed; media tiles are at least 9rem wide.
- An empty rich text in a read-only view shows "—".
- Admin: the dialogs that delete, refuse or confirm name what they act on in their title, also while they run, say
  in their first text that a step cannot be undone, and label their button with the verb, with the number where there
  are several.
- A failure in the admin says what failed and why in two sentences, such as "Saving failed. The entry does not exist any
  more.", where a dash joined them. Changed default: `error.detail`.
- Admin: the questions about unsaved changes (leaving a page, duplicating, taking over from another language,
  discarding a crop or the changes to a file, running uploads, recovery codes) come in the admin's own dialog with
  buttons that say what happens, not in a window of the browser. Closing or reloading the tab still asks the browser.
- Admin: browser back, a link and closing the tab ask before they drop what a dialog or the file view holds (typed
  text, a comment, a date, a crop, chosen files), before they stop a running upload or replacement, leave an export
  that was not downloaded, or lose an enrollment code that was not copied. Closing the file picker over a running
  upload asks too.
- Admin: creating, duplicating or deleting a record while a file is still uploading asks before anything is written.
- Admin: the titles of the delete, reset, load, import, maintenance and workflow dialogs and of the question about
  unsaved changes ask a question that names the object and, for several, their number.
- Admin: in a question before something is lost the focus is on the button that loses nothing.
- Admin: removing a job with entries left asks first and names its action in the title; `bulkJob.removeHelp` is the text
  of that question, no longer behind an info button, and takes no `{action}`. Where the answer to removing a job is
  lost, the message says that the outcome is unknown (`bulkJob.removeUnknown`).
- Admin: the question before files go to the trash says "Delete", says in its text that they go to the trash and, like
  the question before a final delete, names a single file in its title (`media.remove.title.named`,
  `media.remove.title.purgeNamed`). The button that deletes one file from the trash reads as the one of an entry
  (`trash.purge`). Changed defaults: `media.remove.title.partlyMoved`, `media.remove.trashHint`, `media.remove.trashHintPlural`.
- Admin: the dialog of a step that takes an entry offline says that the entry is no longer publicly reachable
  afterwards (`workflow.goesOffline`).
- Admin: a dialog with a button that destroys something opens on its field, or on Cancel where it has none, not on
  the close button.
- Admin: a file name in the title of a dialog breaks after `-`, `_`, `.`, `/` and `@` and gets no added hyphen.
  `KestrelUiDialog` takes `titleFile`, the file name its title holds.
- The admin asks for the required fields of blocks and repeater rows only when a save goes live; a draft or a working
  copy saves with them empty. A refusal names the empty places and each name leads to its field, a repeater row or block
  with a gap says at its mark which fields are missing, and on a narrow screen such a row shows its delete button beside
  the mark. A repeater reports under its list only problems of the list itself.
- Controls in one row of the admin have the same height, and what stands beside them sits on their centre line. A small
  button, a slim field, a slim select and a switch take their height from the new custom property `--ui-control-h`;
  without it they stay 26 px, the switch 28 px. The date and time field, the bars above lists, media, trash and Insights, the toolbar of the preview
  and the link row of the rich text field set it to the 30 px of a field, so a `size="sm"` button of your own inside one
  of them is 30 px high now. The new `KestrelUiControlRow` does it for a field and its buttons in a view of your own.
  The undocumented `--ui-select-slim-height` is gone.
- Every bar and every panel head of the admin is 38 px high. In the header on a phone the search button is 30 px like
  the bell, the menu of an entry 30 px instead of 32 px, and the title stands on the line of the buttons. The classes
  `history-details__live` and `presence-notice__close` are gone.
- A restore from the trash that brings back entries with empty required fields says so in a warning that stays until it is
  closed: the entries or the empty places, whether they came back as drafts, and what to do. When the restore also reports
  refused entries, the warning is part of that dialog.
- The dialog that plans a status step says at once why the step would not run today and keeps a typed date while it
  reads the places.
- An import names what it does with entries that leave required fields empty: counted by the chosen options before it
  starts, per entry in the check ("will be imported offline", "when replaced …"), and in the report under "Entries to
  check" with one line on what to do. Broken links are counted by the chosen conflict mode. After the import only
  entries that still need something are listed.
- The labels, notices and hints of the admin are shorter in German and English: a button names its object only where
  nothing next to it does ("Restore" instead of "Restore this version", "Use" instead of "Use selected"), and actions
  that delete or discard keep it ("Discard working copy"). Where the visible text got shorter than the action needs, the
  accessible name says the rest and starts with the visible text. One word stands for one thing: "Versionen" /
  "versions" for the version history, "Block" / "block" for a content block, "defekt" for a broken link, "Ausschnitt"
  for a crop, "Event" for an event, "Status" for the workflow column of a list, "Mehr anzeigen" / "Show more" for
  loading more, "Retry" and "Language" in English.
- Explanations that stood permanently in the version dialog, the restore panel, the trash, the import and export panels
  and the start-up warnings of the Insights sit behind an "i" button. What can lose content stays visible.
- The admin draws the same thing the same way everywhere. Row menus share one trigger button, the "More" menu of the
  rich text toolbar is the menu of the kit, loading lines carry the spinner beside their words, a count on an icon
  (bell, System, filters) has one size, the chips and marks of Insights, the version history, the page list and the
  "Alt text missing" mark are the kit badge. A rule of your own on the classes `list__badge`, `history-tree__badge`,
  `insights-chip`, `insights-badge`, `rail__badge`, `block-tree__btn`, `block-tree__error-dot`,
  `collection-tree__fallback`, `media-alt-missing`, `insights-config-table__required` or `media-grid__menu-trigger`
  meets a kit part now. `block-tree__btn`, `block-tree__add-btn--active` and the modifiers `insights-chip--*` and
  `insights-badge--*` are gone. The menu of a tile in the media library is 26 px instead of 28 px.
- The fill of an icon button under the pointer, and of one whose menu is open, is one step stronger than the ground it
  lies on, so it shows in a hovered and in a selected row too. A row of your own that carries icon buttons sets
  `--ui-button-hover` to the fill it wants.
- A search field has its own button to clear it, named "Clear search", in place of the browser's.
- A line that says there is nothing and a missing value in a table or fact are muted in the same way everywhere, and
  an empty table says so in its middle. The dash of a missing value is read as "no value". A line with a warning or
  success icon draws the icon in that colour and the words as text: the missing alternative text under a media field
  and on a crop, the offline and restored lines of the trash dialog, the closed note of a repeater row, the reason of
  a warned or failed row that has no status of its own, and the boot warnings. A failed save in the crop editor and a
  delivery status that could not load stand in the tinted error box, and a failure has the crossed circle instead of
  the triangle. The button that retries what a message box reports stands below its text. The media picker sets the
  number of selected files in medium weight, like the bar above a list. A rule of your own on the classes
  `insights-config__empty`, `insights-config-table__none`, `insights-graph-panel__none`, `insights-value--none`,
  `media-crop-status__icon`, `collection-publish__icon`, `collection-trash-dialog__done`,
  `collection-trash-dialog__offline`, `field-media-row__warning`, `media-crop-tiles__warn-icon`, `list__retry`,
  `collection-trash__retry`, `images__retry`, `events__retry`, `translation-copy-banner__row` or
  `translation-copy-banner__text` does not apply any more.
- Dialogs cancel with one borderless button (bordered where it is the only one), a notice is closed by one button, the
  marks of the module contracts are the same in the module list, on the module page and beside the graph, and
  "required" is drawn the same way in the configuration table and in a configuration schema.
- The dialog of a workflow step of the admin's own words asks like publishing and withdrawing do ("Approve 2
  entries?"). Closing a workflow dialog that holds a typed comment or a chosen time asks first.
- The entry list publishes or withdraws a single entry without asking. From two selected entries on, publishing and
  withdrawing each open one dialog, whose button carries the number of entries it changes.
- Deleting says what stops being publicly reachable: published entries of a collection with a workflow, every entry
  with an address of a routed collection without one, and every language concerned unless that is the shown one alone. The
  admin reads the entries for this; the pressed delete button shows it and keeps the focus meanwhile. Where one translation can be deleted on its own,
  the dialog says for it too when that language goes offline.
- A navigation on the public site to another path with a hash that names no element of the page now starts at the top,
  where it kept the old scroll position, and moves the focus to `#site-main`, as one without a hash does. With
  `kestrelRouteFocus: false` no focus moves; the start at the top still applies. With a page transition the focus is
  moved once the transition has ended.
- The head of the record editor shows "Save" and "Publish" also for a live entry. The buttons are named "Save: to the
  working copy" and "Publish: working copy", their tooltips and the menu entry that discards the copy keep the full
  wording.
- While a live entry has a working copy, or unsaved input that a save would put into one, the header shows "Changes not
  live" in an amber badge. The status details say what saving a live entry does and
  what the copy is; the permanent notes about that above the editor are gone. In the phone menu, the entry that
  publishes the copy reads "Publish". The notes about changes of somebody else, four eyes, a leftover copy and a loaded
  copy that is not saved stay.
- Admin texts, for a project that overrides them: `workingCopy.notice.live` and `workingCopy.notice.own` are gone;
  `workingCopy.info.live`, `workingCopy.info.copy`, `workingCopy.saveName` and `workingCopy.applyName` are new;
  `workingCopy.word.saved` now reads "Changes not live".
- Notes in the admin (alerts, bands, toasts, the undo notice of the file picker and the notices of the overview) have no
  coloured strip at their edge any more. The tone shows in the icon and the text, on the tinted notes also in the
  surface. The undo notice has the icon of its tone and is tinted like the other notes.
- The editors of records, of single collections and of the settings, the footer of the media viewer and the full screen
  text editor have one save button that carries the state: "Save" while there is something to save, "Saving…" while it
  runs, and "Saved" with a check mark, inactive, when there is nothing to save; a new entry without input shows "Save",
  inactive. It keeps its width and the focus, and an inactive button stays reachable by keyboard. Input that cannot be
  stored yet, such as broken JSON or an invalid time, counts as a change: the click names the field, and leaving asks.
- The words "Unsaved" and "Saved" beside that button are gone (`editorStatus.word.unsaved` is removed). The head has one
  badge for the workflow state, like the lists; "Live" or "Not live" stands beside it only when it says something the
  badge does not, such as a published page that is not delivered or a draft that is still online. One information button,
  "Status details" (`editorStatus.details`), opens the time of the last save, what is live and the working copy; a new
  entry has none. The time of the last save is also in the tooltip of the button.
- Below 1100 px the head of an editor shows the buttons before the status, and the disabled "Publish" of a live entry
  shows at every width, so the first save moves no button. From 1000 to 1099 px the head of a live entry has its
  actions on a row of their own. On a narrow or low screen the message of a
  refused save or publish scrolls with the form. A theme or a test that looked for the status words or for the time beside the button has to read the
  button or open the status details.
- In the bar of System and Insights the sections move to a row of their own before the menu that holds them gets too
  narrow to show the name of the open section.
- In the phone menu of the record editor, "Publish" stands first while publishing is possible.
- Below 40rem the "Open page" link beside the live status shows its icon only; its name stays for assistive technology.
- The bar of a selected row is a straight stripe over the full height of the row, whose two left corners are square; the
  block tree, the folder tree and the version history keep it in forced colours, and a selected version keeps its tint
  under the pointer. The SCSS mixins `selected-mark`, `selected-accent` and `selected-row` draw the stripe as a
  background image: a rule of your own on such a row sets `background-color`, because the shorthand `background` removes
  the stripe. In the block tree the bar starts at the edge of the row, the focus ring surrounds the whole row, as on the
  page row, and a block that is nested too deeply for its excerpt shows its name alone and its excerpt in the tooltip.
  Up to 342 px the excerpt has a line of its own.
- The option lists of select and combobox have no shadow at their edges any more. A list with more options than fit
  ends in the middle of a line, also when names wrap, which shows that it goes on; an option reached with the arrow keys
  leaves half of the next one in sight.
- The offset of a time zone stands as muted text, on the field behind the name of the zone and in the list in a column at
  the end of the rows, and is no badge any more. The `detail` of a chosen `FieldOption` shows on the field of every single choice.
- The version history marks a version with the status pills of the lists, states its status once in the details, and the
  section heads of the differences are smaller than the title of the dialog. On a phone the branch stands beside the
  author, which leaves the line of the date to the pills. An `info` badge on a selected row has a border in the accent
  colour, because its tint is the ground of the row; `--ui-badge-edge` sets it.
- A field whose time zone stands elsewhere in the layout, and a hidden field, leave no empty row behind: the distance
  between two fields is 8 px everywhere, also among the search engine fields and under the kind of a link. The language
  buttons of the inspector have the corners of the other controls and the label of a field.
- The add buttons of repeater, gallery and sortable choice are 30 px high, and so are "Media library" and "Upload" of a
  media field. The rows of a repeater and of a gallery stand 4 px under the label, 4 px apart and 4 px over the add
  button. The title of an open repeater row stays semibold on one line in a narrow list; a closed row still wraps to two.
- The buttons that move a block in the inspector have the arrows of every other row, the entries of the "More" menu of
  the record editor have the icons of the buttons they replace, and from 1100 px on the separators in its header stand
  8 px from the buttons beside them.
- "Unpublish" has a crossed globe as its icon, on its button, in the "More" menu, in the selection bar and in its dialog,
  so that it no longer looks like "Undo". A workflow step that neither publishes nor unpublishes has a check mark.
- The "+" of a slot and the "+" of a block with one slot stand in one column of the block tree, and the marks for a
  problem or an empty required field in one column before it, also the dot of a parent, with or without a "+" in the row.
  In a deeply nested row without a "+" the room of that column goes to the name, and icon and mark keep their size.
- In a narrow block tree, as on a wide screen beside the preview, the levels from the third on step in by 8 px and those
  from the fifth on have no block icon, so that a name stays readable beside a mark and the buttons. The line that shows
  where a dragged block lands starts at the level of its list.
- The buttons under the media picker stand under each other at full width on a phone, as in every dialog; the SCSS mixin
  `dialog-actions` lays out both. The side panels of the crop dialog have the same padding left and right, and the detail
  of a `KestrelUiProgressRow`, the size of a file in the upload dialog, stands at the end of its line.
- The link panels of the rich text field have 10 px of room inside the frame, the field over the whole width of the
  inspector and "Apply" at the end of a line of its own, with "Remove link" at its start. Where that line is too short
  for both, each has the full width.
- A horizontal list of tiles scrolls by itself, so its arrows stand at the edge they lead to; the crop dialog on a phone
  showed them at the wrong one.
- The head of the record editor has buttons of 30 px, also for undo and redo, and one line below it. The block tree
  has a head of its own, "Structure", with the add button and an i button that says how adding, moving and "Off" work
  (`blocks.structureTitle`, `blocks.structureHelp`), and "Off" keeps its distance to the edge of the row. The device
  buttons of the preview bar have icons, and the size beside them is small muted text. A narrow preview bar sets these
  buttons closer together and, at its narrowest, shows their labels alone, so they stay in one row. The editor no
  longer scrolls by a few pixels behind its columns, the focus ring of the last control of a column stays in view, and
  a row of the block tree that takes focus is scrolled clear of the tree's head. Medium icon buttons of the kit have 18 px icons.
- In the preview, the frame of the selected block, its name tab and the outline of a hovered block have the accent of
  the admin in place of the `--color-primary` of the site. A light line runs inside the frame and inside the outline.
  The name tab of a block less than three tab heights high sits on top of the frame instead of inside it, or below it
  at the top of the page, and the "Hidden" note of a selected hidden block stands beside the tab.
- On a phone narrower than 380 px, "Cancel" shows its icon only, so the actions of the record head stay in one row.
- In the block tree the page root is selected like a block: tint and bar cover the whole row including its icon, which
  stands in the column of the drag handles. In the folder tree of the media library the selected folder has a bar over
  the whole height of its row and an icon in the accent colour.
- Collection lists, the trash, System and Insights views sit on the white surface, flush with header and rail, with a
  filter row closed by a line. `--ui-table-sticky-top`, `--ui-table-end-line` and the SCSS mixins `list-body` and
  `list-bar` describe that layout. Table heads and sticky columns take the colour of the table, and panels draw a line
  under their head.
- Controls follow one set of sizes: field labels are secondary text in a 24px row, open menus, selects and date
  popovers have the strong border, the combobox is 30px high, buttons keep 8px between icon and text, button switches
  and the page search draw 16px icons, tabs in the header are medium weight without gaps, and empty states are smaller.
- Side lines in comparisons are 1px, and italics and uppercase headings are gone.
- The automatic redirects are a panel with its explanation behind the info button (`redirects-auto__head`,
  `redirects-auto__title` and `redirects-auto__desc` are gone).
- A selected row of a collection list and of the trash has a tint and the same stripe (SCSS mixin `selected-row`, class
  `is-selected` on the row). The SCSS mixins `selected-mark`, `selected-accent` and `accent-slot` give both to other
  elements. An empty trash has no action bar. The media
  table and the media trash use the same mixin.
- Collection lists and the trash share one selection bar at the bottom above the pager, so ticking a row moves nothing.
  `KestrelUiBulkBar` carries its own position, spacing and shadow, takes `count` and a list of `actions` (secondary and
  danger buttons), and words the count and the clear button itself; `label` and `clearLabel` still override the words. A
  view must not style it. The bar takes at most two lines, with the count and the clear button in the first; where the
  actions do not fit, those between the first and the destructive ones move into a "More actions" menu, and on the
  narrowest screens the buttons drop their icons before the first label is cut.
  A label that is cut shows whole in a tooltip, a running action keeps the width of the bar, and focus stays on an
  action or goes to "More actions" when the bar folds. After an action or clearing the selection, the collection list
  and both trashes put focus on the row ticked last, else the next row, else the heading. `KestrelUiActionMenu` emits
  `closeAutoFocus` and exposes `isOpen()` and `close()`.
  The page tree does the same after a delete. After several rows were ticked at once, focus goes to the select-all box
  and the list does not scroll. Escape clears the selection of the collection list and both trashes, also with focus
  on nothing in particular while no overlay is open, and no longer from the title bar. The clear button reads "Clear
  selection", and every selection is counted as "2 selected", in the multi-file picker as "2 selected here".
- While the pressed button of a `KestrelUiDialog` is disabled the dialog holds the focus, so Tab stays in it, and the
  button gets it back when an action leaves the dialog open. After the question about a conflicting save is closed,
  focus returns to the field or button the save came from.
- `KestrelUiTable` centres the cells of a row vertically, its head included. With `folds="sm"` or `folds="md"` rows
  below 40rem or 48rem keep their checkbox and row actions on the first line, as the collection list, the trash and the
  media table do. In a folded row of a collection list the state chip stands on the line of the path and the date.
- The trash table scrolls sideways like the other tables, folds below 48rem like the collection list, and keeps the
  deletion date on one line.
- System → Users and System → Images scroll their table sideways when it is wider than its panel, and a cut user or size
  name shows in full on hover and focus.
- Toolbar and menu separators come from one primitive (`KestrelUiSeparator`, SCSS mixin `separator-line`): 20px high in
  page heads and 18px in block toolbars, with the same space on both sides, hidden where nothing stands before or after
  them. With content in its default slot it keeps that content together as a group whose line is cut off where the
  group starts a wrapped row, as in the toolbar of the media picker.
- On a phone, long tables no longer let focus or `scrollIntoView` scroll the whole admin page away. Visually hidden
  admin content uses the `sr-only` SCSS mixin only.
- Repeater rows in the admin collapse to a header with their title: the text of the row's first text field that holds
  any, else a choice label, number, date or file name, else "Item n", followed by what the row says next. A list of
  more than three rows opens collapsed and offers "Expand all" and "Collapse all"; a row that is added, inserted or
  duplicated opens and takes the focus, a row with an error opens when a save is refused, and rows opened by hand stay
  open while the record is edited. A closed row says under its header, across the whole row, what its warning says.
  The column with the row number is gone; the number stays in the row's name for screen readers and in "Item n". The
  header is the sortable list's row (`KestrelUiSortRow`): a grip that drags and that Space lifts, arrows, duplicate
  and delete; in a list 320px or narrower, whatever the window's width, duplicate and delete sit in a "…" menu, the
  buttons otherwise name themselves in a tooltip, undoing a duplicate puts the focus on the row it was made from, and
  a dragged row shows a line where it will land. Deleting a row shows a toast that names it and offers "Undo" while
  the list has room and until the value is replaced from outside. Group, buttons and announcements carry the row's
  number and title, so the text keys `field.repeater.move_up`, `.move_down`, `.duplicate_label`, `.remove_label`,
  `.moved`, `.duplicated`, `.first_row`, `.last_row` receive `{row}`, and `.removed` now words the toast. New text
  keys: `field.repeater.expand_all`, `.collapse_all`, `.row_error`, `.row_name`, `.removed_named`, `.duplicate`,
  `.row_more`. A theme or a test that addressed `.ui-repeater__index`, `.ui-repeater__head`,
  `.ui-repeater__gutter`, `.ui-repeater__move` or counted on every row being open needs an update; the fields of a row are in
  `.ui-repeater__body` behind `.ui-repeater__toggle`.
- The line with the button that inserts a row is one component, `KestrelUiInsertDivider`, and looks the same with a
  mouse and on touch: 8px free above and below the button. With a mouse it opens when the pointer rests on the gap or
  the button gets the keyboard focus, one gap at a time, and stays open while the pointer is in the area that scrolls
  around it, so no row moves under the pointer; a closed gap takes no click. On touch it is always open. `.ui-repeater__insert` and
  `__insert-zone` are gone.
- The actions of a repeater row are visible at all times, at 26 px, not only on hover or focus.
- A chosen file in a media field shows its name in semibold, and the empty drop zone has more room around its content.
- The rich text toolbar is 31 px high: the block type is a flat button without a border, a line separates it from the
  format buttons, and their icons are in the secondary text colour.
- The language chips of the page editor that can be activated carry the border of a control (`--k-border-strong`).
- In the page editor the "SEO & GEO" heading stands at the start of its section in semibold, and the noindex checkbox sits
  on the first line of its text.
- The dashboard no longer prints a sentence beside its title. The admin string `dash.lede` is gone.
- The Insights graph switches its families of connections in one segmented control (`ui-btngroup` without
  `ui-btngroup--pills`) that shows the line of each family (`insights-graph-toolbar__line`, with `data-kind`). The
  legend under the graph is gone, with its classes `insights-graph__legend*` and the admin strings
  `insights.graph.legend`, `legendContract`, `legendOptional`, `legendEvent`, `legendPipeline` and `legendTrigger`.
  Event connections are drawn in the visited link colour, pipeline connections dash-dot, the nodes have larger names,
  optional contracts are long-dashed, and the details panel is 288 px wide.
- In Insights a default in force reads "Default active" on a module's page as in the configuration table (the admin
  strings `insights.default` and `insights.defaultFromSource` are gone), is marked in neutral grey instead of blue,
  configuration values are set in 14 px, and a link that stands alone in a table cell is underlined only on hover and
  focus.
- The count on System in the collapsed rail and on a phone sits above its icon inside the rail instead of being cut at
  the rail's edge, and reads `99+` above 99.
- Page heads behave alike at every width: title, the page's buttons, then search, bell and account stay in the first
  row. Buttons that do not fit move to a second row that starts under the title, primary button first; the header
  carries `data-wrapped` there. The document follows the order shown, so focus and screen readers go the same way as
  the eye. In the editor head the separators stand 4 px apart from their neighbours and the line before the header
  tools 8 px after the last button. Where the head of a record is tight, the way back to the list gives up its text
  before an action folds away; the arrow keeps the text as its accessible name.
- On a phone the header tabs use the full width of the bar. The selected tab is scrolled fully into view also after
  the row or a name changes its size, and a name wider than the row is cut with an ellipsis (names sit in
  `ui-tabs__text`).
- The buttons in the head of a list, of a singleton and of System ("New page", "Save", "New user") are 30 px tall like
  the other buttons of the design.
- Between 641 and 768 px the page tree shows path and state under the title, as the list does, so no row action is cut
  off.
- With reduced motion asked for, the record head no longer jumps between one and two rows at some window widths.
- The admin rail can be resized from 176 to 320 px with a handle at its right edge: drag it, or focus it and use the
  arrow keys (16 px steps), Home and End; a click without dragging goes to the next of 208, 264, 320 and 176 px. The
  width is remembered in the cookie `kestrel-rail-width`, and a narrow window shows at most a third of itself without
  changing it. A collapsed rail and a phone have no handle. The search entry's key stands at the right edge. New admin
  strings `a11y.railResize` and `a11y.railResizeHint`.
- In the admin rail the icon of the active entry takes the text colour, and the line above the lower entries stops
  6 px short of both edges.
- The notification bell in the admin header is 30 by 30 px, its unread count overhangs its corner instead of widening
  the button. Where a page has buttons in its head, a `KestrelUiSeparator` (class `admin-bar__divider`, not on a phone)
  sets the header tools off.
- The media library is a white surface with one toolbar row over the listing: path, count, search, filters and view
  switch. Where the column is too narrow for them, type, usage and sorting sit in a "Filter" menu that counts the
  active filters. The view switch shows icons only. `MediaFilterControls.vue` is new, the path bar sits inside
  `.media-toolbar`, and `ButtonGroup.vue` has a prop `iconOnly`.
- The media trash sits flush like the other trash views, the table view of the media library has no padding around it,
  and the open folder list of the path bar has the strong border.
- The table of a media trash with many files scrolls inside itself, so the way back, the actions, the column head and
  the pager stay in view. An empty media trash has no action bar.
- The count of a media listing under a type filter names the type ("37 images"), so a picker for an image field says
  that only images are listed (`mediaToolbar.imageCount*`, `videoCount*`, `otherCount*` and `countInAllFolders` are
  new).
- A long folder name in the media table no longer widens the table past a phone's screen.
- The media library, its trash and the multi-file picker use `KestrelUiBulkBar` at the bottom above the pager, so
  ticking a file moves nothing. It no longer takes the place of the toolbar, or of the path and count in the picker, and
  "Empty trash" stays above the list. Its buttons are labelled at every width, and their tooltips show the key only.
  "Details" comes first, so a narrow bar keeps it and moves "Select all" into its menu.
- A media listing that a type or use filter empties says which filter did it and offers "Reset filters"
  (`MediaNoResults.vue`; `media.filterReset`, `media.typeEmpty.*`, `media.typeSearchEmpty.*`,
  `media.usage.filterEmptyUsed`, `media.usage.filterEmptyUnused` and `media.usage.filterUnknown` are new,
  `media.usage.filterEmpty` is gone).
- The media toolbar wraps at fixed points: the length of the file count no longer moves the search. A count line that
  does not fit is cut off and shows in full on hover and focus.
- The media path bar of a folder three or more levels deep shows the top level and the current folder, with the levels
  between in a menu (`mediaPath.middleAriaLabel` is new).
- A media folder or file name that is cut off shows in full on focus too: the folder rows and the detail head use
  `ui/Clipped.vue` (`MediaFolderName.vue` is gone).
- A button whose label is hidden at narrow widths keeps its icon centred: mark the label with `ui-button__hideable`.
- The sort order of the media library stays in the toolbar beside the filter menu, as an icon button that names the
  chosen order where the toolbar is phone-wide, and the menu clears the filters with "Clear all filters".
  `ui/ActionMenu.vue` takes a `tooltip`; the icon `arrow-up-down` is new.
- The detail panel of a file has a head with a small name, a tool row closed by a line and the usage list as rows.
  `ReferenceList.vue` and `ReferrerList.vue` have `variant="rows"` for that, and `RowList.vue` takes `plain` for rows
  without lines between them. The delete button sits at the end of the tool row with its label, and shrinks to its icon
  where the label does not fit. A wrapped usage row has room above and below, and its language stays with its title.
- The media table follows the width of its column, not the width of the screen: dimensions move out first, then the
  other columns into the name cell, and at the narrowest the size too. The marks of a file stand in one row below its
  name. A folder name breaks between words or at a hyphen, else it ends in an ellipsis and shows in full on hover, in
  the table and on the tiles. `ui/Clipped.vue` takes `wrap` and `focusable`.
- The replace and crop buttons over the viewer's preview wrap instead of covering each other.
- A narrow selection bar says "Select all" and keeps the label of the delete button whole (`BulkAction.short`;
  `media.selection.selectAllShort` and `selectAllShortName` are new). An action that leaves a selection bar after it has
  run passes focus to the next one that is not destructive, else to "Clear selection", and a held Enter presses a button
  of the bar only once.
- The tooltips of a two-line selection bar open below it, with the label and the key apart.
- A type or use filter that empties a media listing says so above the folders, and the loading lines of the listing are
  `KestrelUiLoadingText`.
- German says "Alternativtext" everywhere in the media area.
- The media search is 170px wide on a desktop, and the filter button and the sort select are as high as it.
- The media search field reads "Search files", and its accessible name is "Search files in all folders".
- The number of set media filters sits on the corner of the filter button, so setting a filter moves nothing.
- An upload refused for its type names the file ending (".exe files are not allowed") instead of the content type, and
  says so when the content does not match the ending. `media.upload.endingRefused` and `media.upload.contentRefused` are
  new, `media.uploadUnsupported` and `media.upload.unsupportedTile` are gone.
- The media area is called "Mediathek" in German and "Media library" in English, and the German button that creates a
  folder reads "Ordner anlegen": `media.title`, `media.trash.back`, `media.newFolder`, `mediaToolbar.newFolder`,
  `transfer.area.media`.
- Media tiles are at least 8.75rem wide with a medium file name and a 22px missing-alt-text pill, and the bar of a
  selected media table row is 4px.
- A published page at a redirected address is recorded as redirected instead of failed: it is not retried, the index
  files leave it out, and System → Delivery and the page editor say so in words. By default its static file stays as
  last rendered. `docs/deployment.md` says which host answers a rule and when.
- The delete dialog of a collection refuses up front when the server would refuse every chosen entry for a reason nobody can agree to, and
  offers only Close. When only some entries are refused, it sends the delete for the others and leaves those. Admin
  strings `list.deleteBlockedTitle` and
  `list.deleteBlockedAll` are new,
  `list.deleteReferrersWarn` and `list.deleteReferrersWarnOne` say that the refused entries stay,
  `refs.referencedBy_one` and `refs.referencedBy_other` are gone.
- The restore dialog and the editor word a path conflict from the structured values of the answer (`details.conflicts`
  and the `reason` of a field error, on any field), never from the backend's message text; the title of the holder shows
  only to a caller who may read its collection.
- The admin recognises "a field the backend does not know was sent" from `details.unknownProperties` of a
  `VALIDATION` answer, which `kestrel` lists for `validate.check` and for a step's declared input, and no longer from
  the wording of the problem text. `ApiErrorDetails` gains `unknownProperties`.
- The server no longer rewrites the text of a path conflict answer. `kestrel-site-default` names no document title
  in its messages, so hiding the title of a document the caller cannot read now only empties `label` in
  `details.conflicts` and in the path preview's `conflict`, `shadows` and `exposesParentSlug`.
- The deployment guide and the static-delivery section of the consuming guide serve precompressed copies of the
  export: `gzip_static on;` joins the nginx examples for a filesystem blobstore, and the guides explain the
  `precompress` option of `kestrel-delivery-static` that writes the `.gz` copies, with the measured CPU cost per page
  (about 0.3 ms with `gzip on`, about 0.02 ms with a copy). The S3 setup keeps compressing in the proxy.
- With the `trash` feature, the delete dialog of a collection says that the entry moves to the trash with its
  translations and version history, and the toast after a delete or after removing a translation says so
  (`toast.movedToTrash`, `toast.translationMovedToTrash`, `list.trashSummary`, `list.trashSummaryPlural`,
  `list.trashTranslationIntro`). The list page shows "Trash (n)" beside the actions of the list.
- System → Replication names both ways a staged restore takes effect. The confirmation, the hint beside "Restore to
  time" and the text after a staged restore say that a restart applies it on the same disk, and that on an ephemeral
  disk (Cloud Foundry and other container platforms) a restart does not, so `kestrel restore --at <time>` is the way
  there. The text after a restore shows the command with the restored instant in the format `--at` takes, the
  generation and the file name as code, and the hint adds that a restore from the command line leaves originals and
  the delivery prefix as they are. The command stands on its own line and never breaks inside the time; the
  generation in the status strip and the restore points table is shown as code. A restore point picked in the list is
  shown and passed to the command exactly, with milliseconds when it has them. The admin strings `replication.restoreHint`,
  `replication.restoreHintCommand`, `replication.restoreDone`, `replication.pendingRestore` and
  `replication.confirmRestoreHint` have new wording; `replication.restoreHintScope` and
  `replication.restoreCommandTime` are new. `KestrelUiStat` takes `mono` to set its value in the monospace font.
- The hint of a repeater sits behind the "Help for <field>" button, like the hint of every other field.
- The Insights graph arranges modules in columns by dependency depth ("Level N" with an explanation behind an info
  button) and draws 148 by 40 px cards with curved edges on a dot grid. Event connections run from the module a sending
  pipeline starts with (or that lists the event in `emits`) to the pipelines its events start. The toolbar gains a module search, a Graph/List switch (the list replaces the text
  alternative and is grouped by level), zoom, fit and fullscreen; a 320 px panel shows a selected module's uses,
  users, events, contracts and configuration state, and a card shows how many required values are missing. Wiring is
  shown by default; events, pipelines and triggers are switched on in the toolbar, also on a phone, where the list
  shows them.
- The Insights config tab is one table over all modules with the columns module (a link to its page), key (with a
  "Required" mark and the type), default, set value and status. A segment filters by status (all, not OK, default
  active, OK), each with its count within the current search and module; a search matches module, key and value, and a
  module select narrows to one module (`/admin/insights?tab=config&module=<name>` opens it preselected). A missing
  required value tints its row and counts in a badge on the tab. A default that applies shows "not set" as the set
  value, and a value a preset supplies counts as the default in effect, not as set. Values stay on one line and expand on request; redacted values, the copy buttons, the link to the module
  page and the modules without config stay. The explanation of the statuses sits behind an info button; the status
  hints that were a tooltip on the status are gone, the source of a default stays in the status ("Default active ·
  Preset"). The admin strings `insights.config.*`, `insights.expandValue` and `insights.collapseValue` are new,
  `insights.configFilterPlaceholder` is removed. The module page keeps its table.
- The preview toolbar switches the size with a text switch, Desktop, Tablet, Mobile and Free, and writes the shown
  width and the scale beside it ("1280 px · 54 %"; Free writes the scale only, its fields show the size). Desktop is
  always 1280 px, so a stored size of 1440 px without the fit now opens as Free; while the preview fits the pane, no
  size is pressed and only the fit button is. The width and height fields appear only for Free, which stays chosen
  when its size equals a preset. Fit to width, reload and open in a new tab are icon buttons at the right; the word
  "Preview" no longer heads the bar (the region keeps its name, and `preview.label` is removed: delete the override). The bar is
  now `KestrelBlockPreviewBar` with `.block-preview-bar__*` classes in place of the former `.block-preview__*` bar
  classes. The block name tab sits inside the top left corner of the selection frame, and outside of it where the
  block is too low to hold it.
- The inspector of a block opens with a tile that shows the icon of the block type beside its name, and names a
  hidden block with the word "Hidden" in that row. The switch "Show on the website" is gone from the field list: the
  toolbar carries the visibility as an eye toggle with the note "Hidden does not mean confidential" behind its info
  button; where blocks cannot be hidden, the toolbar offers the toggle for a block that is hidden anyway and prints
  that it cannot be hidden again. A reader who may not write still sees the visibility as text. The alias is a folded
  section whose input is named by the toggle and which opens by itself when the server refuses the alias. The admin string
  `blocks.inspectorHide` names the toggle. The classes `.block-fields__switch*` and `.block-fields__visibility` are
  gone. While a block is dragged in the tree, its copy is offset below the pointer, so the drop line shows.
- The info button after a field label stays on the line of the label's last word instead of wrapping alone,
  and long German label words hyphenate only when they have ten characters or more.
- While a block row is dragged in the block tree, no drop line is drawn at its own place, where it ran through the text
  of the moving row.
- The record editor folds the admin rail to icons by itself below 1280 px; nothing is stored, the toggle widens it
  until you leave the page, and wider windows follow the stored setting again. The block editor keeps its three
  columns (structure, preview, inspector) down to 1000 px and the header stays on one line: title, a labelled
  "More" menu, undo and redo, status, Save and Publish. Below 1400 px "More" holds version history, duplicate,
  Cancel (Close on a read-only record) and, behind a rule, Delete. The German text of `editor.moreActions` is now
  "Mehr Aktionen" and `editor.moreShort` is the visible "More".
- A running upload shows the bird mark with beating wings in the upload panel, its rows and the upload tiles in place
  of the spinner (still under `prefers-reduced-motion`). An empty media library and an empty collection show the
  illustrated empty page; an empty folder, a search without a hit and a picker keep the plain line.
- The empty page tree names the collection and offers its create action like an empty list; the empty media library
  shows its Upload and New folder buttons on the page itself, both secondary, and the count line goes. The primary
  button stays in the header, in the media library as in the lists.
- The sections of the system page are panels: every section has a 38 px head with its title, the info button for its
  explanation, a status pill where the section has a state (delivery, index files, broken references and links,
  pending migrations, event queue and failed deliveries, image variants and failed variants, storage check,
  replication) and its main action as the primary button with an icon. The panels lie flush against each other,
  separated by 1 px lines, and tables run to the panel edges. The delivery page lists the index files as a panel of its
  own, replication is split into status, restore and restore points, the event queue shows its counts as a stat strip
  with the explanation of the delivery guarantee behind the info button, and the storage check of the images page is
  the component `KestrelSystemMediaReconcile`. A system action that rewrites data keeps its one-sentence effect
  printed in the panel; the longer explanation stays behind the info button. Applying migrations and rebuilding the
  public paths ask first, the apply button of the dialog is a danger button, and the paths report lists conflicts as
  stacked rows. The pills of the image variants are derived from the sync job, differing declarations, orphaned sizes and
  pending variants; the sync and prune buttons stay disabled while a job runs, and a failed job no longer prints the
  library's error text. Empty tables inside panels show the empty state. The string `events.inlineNote` no longer holds
  the sentence that a failed delivery is not retried, which is the new, printed `events.inlineLoss`; `events.pillRunning`
  and `events.pillStopped` name the worker of this process. New strings: `migrations.applyEffect`,
  `replication.restoreEffect`, `paths.rebuildLoss`, `paths.confirmRebuild`, `delivery.publishAllEffect`,
  `delivery.repairPanelTitle`, `images.jobFailedHint`, `images.pillJobFailed`, `images.pillConflict` and
  `images.pillPending`. A system tab that is still loading shows a loading line (`system.loading`) in its panel instead
  of leaving the page blank.
- A media field shows a chosen file as one row: 32 px preview, file name, size and dimensions (or type), and icon
  buttons for the crop, for replacing it by another file from the library, and for removing it. An image without
  alt text in the library gets the line "Alt text missing" below its row, and a row of a list the
  warning icon of that name, whatever other fields the block holds. A field with several files shows its count in the label row
  and adds files with "+ Add media". A read-only field shows its files without crop, replace or remove buttons. A
  refused file (wrong type, several files for a single field) is a warning, not an error. A file uploaded into a
  single field replaces the value only if the field still holds what it held when the upload started; otherwise the
  choice stays and the field says so.
- A click on a file in the media library selects only that file from 64 rem on, so the detail column follows it;
  Ctrl or Cmd, Shift and the checkboxes still extend the selection, and below 64 rem a click toggles as before. While
  the column shows the one selected file, the filter bar stays where it is instead of giving way to the selection
  bar. From 64 rem on the title bar shows the number of files in the library.
- Popovers no longer draw a tip: `KestrelUiPopover` and the calendar of `KestrelUiDatePicker` open as a plain panel
  below or beside their trigger. The classes `.ui-popover__arrow` and `.ui-datepicker__arrow` are gone.
- `KestrelUiTable` has no outer frame; the head row (12 px, semibold, muted) and the row lines carry the structure.
  The stacked cards of the phone layout keep their frame.
- Every admin view names its browser tab: "Dashboard · Kestrel", the record's title in the editor, the tab and
  "System" on the system page. The admin tab shows the Kestrel mark as its icon; the public site is unchanged. The
  wordmark in the rail and on the sign-in page reads "Kestrel", the rail's collapse toggle shows double chevrons,
  Insights shows a bar chart, and the failed-delivery counter at System uses the danger tint instead of the inverse
  colours.
- The dashboard shows its collections, media and users as one flush strip of figures with 1 px dividers instead of
  separate tiles. A cell links to its list and carries a chevron; a single-entry collection still reads "Single
  entry". The page no longer waits for the counts: each cell shows a skeleton until its count arrives, the strip
  announces "Loading figures …" and then "Figures loaded" once (`dash.loading`, `dash.loaded`), and a dash means the
  count is unknown. A failed count shows the short `dash.countError` in its cell; the full messages with their error
  ids stand once, together, in an error band at the top of the notices. The notices (broken references, failed
  deliveries, pages that could not be re-rendered, replication) are bands across the full width above the strip. On
  the Insights Live tab the counters use the same strip, with skeletons while the first answer is pending, and the
  notes are full-width bands; refresh stays. Only numbers are set in tabular figures. The counter at System in the
  collapsed rail sits beside the icon, 16 px high. `KestrelUiAlert` takes `band`, `KestrelUiStatStrip`
  (`label`, `busy`, `busyLabel`, `doneLabel`) and `KestrelUiStat` (`label`, `value`, `to`, `hint`, `error`, `plain`,
  `loading`) are new. Changed defaults: `dash.deliveryStaleFailedOne`, `dash.deliveryStaleFailed`, `events.dashDead_one`,
  `events.dashDead_other`, `events.dashFailedInline_one` and `events.dashFailedInline_other` use one dash ("—") and end
  in "review" ("prüfen"); a project that overrides them keeps its text.
- The media library's filter row sits above the grid: the type segment (all, images, videos, others), the search with a
  magnifier, the sort and the grid/table switch. A file tile shows its name on one line (the full name as a tooltip when
  it is cut), the dimensions and size below it in a muted line, and the checkbox only while the tile is hovered,
  focused, selected or a selection is under way (always on touch devices). An image without an alternative text carries
  the warning "Alternative text missing".
- The media library has a folder column on the left: "All media" and the folders as a tree with the number of files in
  each folder and below it, the open folder highlighted, and a plus button for a new folder. Dropping files or tiles on
  a row of the tree moves or uploads them into that folder. The picker dialog of a field has the same column. On a
  phone the column opens from a button above the grid.
- The link field shows the link type (page, URL, email, phone) as a segmented control above the value instead of in
  the settings popover, which keeps the anchor and the link text.
- The block tree is one line per block: a drag handle, a chevron that folds the block's children (kept in the browser
  only), the block's icon (`defineBlock({ icon })`, else a grid), the name, and the alias or the start of its text as
  a muted, truncated rest of the line. The selected row takes a tint and a bar and carries no inline buttons; a
  hidden block shows a struck-through eye and the word "Off". A block with exactly one slot has no slot row: its
  children hang directly below it and its add button sits on its row; a block with several slots shows a row per slot
  with its label and an add button. The add button for the top level moved from below the list to the structure
  header. The move arrows left the row: "Move up" and "Move down" are entries of the row menu, so a block moves
  without dragging, also on a phone. Up and Down move the focus between the rows, Left and Right fold and unfold.
- The editor header shows a record's status as a neutral pill (Draft, Published, Finished) and, next to it, how long
  ago the record was saved in muted text ("Saved 2 min. ago"). The check mark shows only for a few seconds after a
  save, and a plain save no longer raises a "Saved" toast, since the header says it; a save that merged changes made
  elsewhere, or that created the record again, still raises its toast. The Save button carries a disk icon instead of
  a check mark. `KestrelEditorStatus` takes a `savedAt` time and a `compact` flag that shows only "Saved" on a phone; `KestrelCollectionEditor` takes `statusShown`, which a page
  sets when its own header shows the state; without it the editor keeps the "Saved" toast.
- The help text of a field, a field group, a section or a System action sits behind an info button (24 px, named
  "Help for <name>") that opens it in a popover on click and closes with Escape, including a help text a project
  writes with `hint`. The text stays the field's accessible description (`aria-describedby`) while the popover is
  closed. Errors, warnings and what a valid value needs, such as the minimum length of a password, stay printed under
  the field; `KestrelUiField` and `KestrelUiFieldset` take `hintVisible` for the latter. A figure such as "17 / 60" or
  "0 to 10" sits right-aligned in the label row: `counter` prop or `counter` slot (the `aside` slot of
  `KestrelUiField` is the same place), in the colour of the warning with `counterWarning`. Text fields with a maximum
  length, number fields with a range and multiple choices ("2 of 3") show one. The class `.ui-field__aside` is renamed to `.ui-field__counter`. The key `common.help` is removed: delete the
  override. A hint without a label is still printed. The date fields
  show a notice about an unusable time zone or an unreadable stored value as a warning under the field instead of
  appending it to the hint. The block visibility switch keeps its confidentiality note behind the info button; the
  note on a block that cannot be hidden again stays printed.
- The rich-text toolbar is one row, also in the narrow inspector: the block type, bold, italic, link, bullet list and
  ordered list stay in view, and every other format, with its shortcut, moves into a "More" menu at the end of the
  row; its entries show which formats are active. The internal link button is in that menu while the row is narrow.
  The field shows the number of words above the toolbar.
- The top bar of System and Insights is one 44 px row on a wide screen: the title, the tabs, then the status word
  and the primary action of the open tab ("Save", "New user") and the account at the end. The tabs are laid out first
  and keep their place whichever tab is open; the bar reserves a fixed space for the status and the primary action,
  which never leave the row. Secondary actions (undo, redo) move into a "More" menu when the row is too narrow, and a
  menu is only built for two or more entries. Tabs that still do not fit move into a menu at the end of the row; its
  entry shows the name of the open tab when it is one of them, and the menu ticks it. `KestrelUiTabList` takes
  `overflow="menu"` for this and `KestrelAdminBar` takes `tabbed` and the `secondary` slot; a phone keeps the tab row
  on its own line and scrolls it. The "New user" button moved from the Users panel into the bar.
- The account is a round avatar at the end of the top bar on every admin page, with the menu (language, theme,
  password, account entries, sign out) opening below it, instead of an entry in the lower group of the rail. The
  rail's lower group keeps Insights, System and the collapse toggle. On a phone the avatar stays in the top bar next
  to the page actions; its name is `Account: <name>` and the name shows as a tooltip.
- "Empty" means one thing everywhere in the admin: no value, `null`, `''` or an empty list. A required field that holds
  an empty list (several media, a relation to many, a repeater) is refused like a missing value, on the page and in a
  block; before, only a multiple choice refused it. The `empty` operator of a field condition and the revision diff use
  the same meaning.
- A save, publish or other write whose atomic group ran out of time (`details.reason` `scope-timeout`) reads in the
  admin as "The change took too long and was rolled back.", in the editor, in a toast, in a dialog and in the media
  library alike; after what failed, such as "Re-rendering failed.", it follows as a sentence of its own. The next step
  follows: after a save that the entries are kept and can be saved again later, after any other action to try again
  later, each with the request to report the error id when there is one. A technical line below names the pipeline,
  the step that ran and the error id, each kept whole on a line, with a button that copies the error id. The admin
  never repeats such a write by itself. New admin strings: `error.reason.scopeTimeout`,
  `error.scopeTimeoutPipeline`, `error.scopeTimeoutStep`, `error.scopeTimeoutSaveFix`, `error.scopeTimeoutSaveFixNoId`,
  `error.scopeTimeoutFix`, `error.scopeTimeoutFixNoId` and `error.idSegment`. `KestrelUiMessageLines` shows a
  failure, plain or with its technical line; the toast, inline error and progress row ports take either.
- The editor's notice of a save that failed on the server, or got no answer, shows the error id once, on the technical
  line below the message with its copy button, instead of in brackets after "Save failed". Toasts, dialogs, forms,
  upload rows and tiles, progress rows and the notices of the media library show the error id of a failed request the
  same way.
- System, Images, "Delete orphaned permanently" warns in its confirmation that published pages showing images in
  those sizes lose those image versions: Kestrel 7 deletes their public files together with the variants, and such a
  page can show a broken image in their place. The dialog names every size it removes, stays open while
  the removal runs, and shows a failure in the dialog only, without a toast beside it.
- The insights tables no longer make every step chip and every relative time a tab stop. A chip carries its module
  as visually hidden text, a "Show modules" switch above the pipeline tables prints the module under each chip, and
  the times of the live and failure tables show the absolute time as visible second line.
- System, Images, "Failed variants" shows the file name (linked to the file in the library) in place of the media id,
  a translated message in place of the backend text, and the backend text behind "Technical details" with a copy
  button. A file whose name cannot be resolved shows a placeholder while the lookup runs and "File not found" (or a
  neutral "File" without the permission to list media) afterwards, with the id behind "Technical details".
- No admin template sets a native `title` attribute any more, as a hover-only hint is out of reach by touch and
  keyboard. What a `title` carried is now visible text (a trigger's kind beside its name, the staged restore file,
  the absolute time of an inline status), a wrapped label in place of a clipped one (file names and folders in the media
  library, block names in the restore confirmation, reference chips), or a `KestrelUiTooltip` with `touch` on a tab
  stop (the module of a step, the absolute time in a table, the reason a save is disabled, the hint of an icon-only
  button). `pnpm test` fails on a `title` attribute in an admin template.
- The avatar of the signed-in account shows the first two characters of the login name by character, not by UTF-16
  unit, so an emoji or an accented letter is no longer cut in half.
- Every action button on a page, in a section or in a toolbar carries an icon beside its label: the re-run and
  rebuild actions of the System tabs (`rotate-cw`), the bulk publish, withdraw and delete of a list, the upload and
  new-folder buttons of the media library, the draft, stored-change and translation banners, the retry buttons of
  failed loads and the add button of a repeater. Buttons in the foot of a dialog or popover and filter and segment
  buttons keep their text. A failed upload is retried with `rotate-cw` in the panel, row and tile.
- A status column shows its state as a pill in every row, the normal state included: the active column of the user
  list (active, inactive; second factor set up, not set up), the status of a configuration variable in Insights (set,
  default, not set), whether an image size is in use and the problem of a broken link in the System tab for
  references. `users.secondFactorOff` reads "Not set up" in place of a dash, and the automatic redirects section
  names its reload button with the new `redirects.auto.reload`. A restore action carries `rotate-ccw` everywhere:
  the draft, the restore points and the version history.
- The calendar of `KestrelUiDatePicker` and `KestrelUiDateRangePicker` closes with a footer. For a date it holds
  Today and Clear. For a date with a time it holds a time field with Now, then Clear and Apply: a chosen day, the time
  and Now change the value only on Apply, and closing the calendar otherwise keeps the value. Apply waits for a day
  and a time and is refused while the typed time is no time of day; Clear acts at once. A read-only picker shows the
  calendar without the footer. Both pickers take a `timeZone` prop (IANA name, default the browser's zone) that Today
  and Now read; the datetime field passes the site's zone. With a day but no time, Apply is described by a short
  "Time missing" note in the time row. While the time of a time-only datetime field is no time of day, the field
  shows only that message, not its own error. Today on a range sets a range of one day; with times it keeps the range's
  times, or spans 00:00 to 23:59, written as `YYYY-MM-DDTHH:mm:ss` like a typed value. Day and month show two digits
  (`01.12.2026`), the weekday headers their short names (Mo, Di, …), and the calendar button sits at the right edge of
  the field.
- The media page head names the page and holds Upload, New folder and the trash entry; the trash page head holds the
  way back. The path bar, the viewer's folder row, the trash and the upload dialog name the top level All media and
  a folder by its names instead of a slash path; the way back from the trash is labelled Media. The parent folder is
  labelled Parent folder with its own icon in grid and table and shows in an empty folder too, and the Other type
  filter is labelled Other. The picker puts Use selection after Cancel. A focused table row draws its ring around the
  checkbox cell as well. A media delete refused because every file is in use is
  titled Not deleted and offers only Close. On narrow screens the media table shows the upload date and the use under
  the name and keeps sizes on one line. The trash table does the same on narrow screens: the folder and the expiry move under the
  name, the date column is hidden, and restore and delete stay in each row without sideways scrolling.
- The record editor follows the new design. Its head is an admin bar with the back link, the title and the actions;
  between 641 and 1399 px the version history, duplicate and delete move into a "More actions" menu while cancel stays
  a button. While a record with a workflow is unpublished, Publish is the primary button and Save the secondary one.
  A block editor shows structure, preview and a 288 px inspector side by side; the inspector names the selected block
  and offers to move, duplicate and remove it. Up to 1100 px the preview sits below structure and fields, and on a
  phone a switch shows either the structure or the fields. A singleton's head is an admin bar as well. An unknown collection or
  record shows a not-found notice inside the admin with a link back, instead of the site's error page.
- A failed save keeps its reason, with any error id, in the error notice above the form, and the notice scrolls into
  view when no field is to blame. A failure with no field or block to mark adds an error toast that points to that
  notice instead of repeating it; a refusal the form marks at a field or block adds none.
- The expired-session notice is a warning notice with a button that opens the sign-in page in a new tab, and the
  editor's "Session expired" toast uses the warning tone.
- On a phone the record head shows the title, then cancel, save and the "More actions" menu in one row, then the
  status; delete moves into that menu. Delete and the language switch are disabled while a record saves.
- Read-only values share one look: a single choice shows as read-only text like the other read-only values, several
  choices as chips in a read-only box, collection addresses as
  read-only text, an empty repeater as "None", and a block's visibility, an empty media field and the noindex setting
  as read-only text; the length counters of the meta fields are hidden. On a phone the fields view
  of a reader who may not write is labelled "Fields". The slug field has its own read-only and disabled looks.
- The rich text toolbar wraps whole button groups, without separator lines, and its buttons keep their size.
- A failed save the server answers with an error adds the next step to the notice: save again, and, when the notice
  shows an error id, give it to support if the error stays.
- While an entry loads, its head names the list and the body says it is loading. A missing entry or area shows an
  empty state with a button back. Restoring or discarding a browser draft is disabled while the entry saves.
- `KestrelUiCombobox` offers its clear button only while a single value is chosen and the field is enabled.
- The rich text toolbar's link field starts at 8rem instead of 12rem, so its apply button stays beside the address in
  a narrow container.
- The admin frame follows the new design. The rail is 208 px wide and 56 px collapsed, with 36 px entries, the brand
  in a 44 px row and Insights, System, the account and the collapse toggle in its lower group; the toggle shows a
  word ("Collapse", "Expand") beside its icon. A collapsed entry names itself in a tooltip on hover and keyboard focus
  instead of the browser's `title`. The account menu opens at the rail's width above its trigger, or beside the
  collapsed rail, and sets the chosen language in semibold next to its check. A skip link leads past the rail to the
  main region. The login, the notice for an account without a role and the start failure sit centred in a card. The
  page builder's structure column takes `--k-w-structure` (248 px).
- The dashboard, the collection lists, Insights with its module pages and System open with the admin bar: the title,
  a line of context, the tabs of Insights and System, and the page's actions, such as "New page" on a collection
  list. Below 40rem the tabs take a row of their own. The dashboard shows its notices in the alert look and each
  area as a tile with its count. The replication notice on the dashboard and in System › Replication is one warning with
  the same title and a line on what to do; the server's own text sits behind "Technical details for support" with a
  copy action. The insights tables, the broken references and links, users, images, dead letters and migrations
  stack into cards at narrow widths, and the remaining wide tables say when they scroll sideways. Chips,
  configuration values and event errors wrap instead of being cut off, and identifiers in Insights may break at
  camelCase boundaries. Collection lists and the page tree show the status as the same badge with the actions on
  the right; the list's language switch is the bordered button group; selecting rows brings up the bulk actions at
  the bottom of the list without moving the table; pagination is hidden while a list is empty. Image sizes name their source and fit in the
  admin language; every table writes dates in the one admin format; empty values read "—"; section actions in
  System move under their heading below 40rem; the tab strip's clipped edge fades visibly in both themes. The page
  tree names each page's status with the list's word, takes its row actions into a "…" menu on a phone like the
  list, and indents a wrapped title under its first line. Every admin page shows a thin progress bar while a slow
  navigation loads. Failed event deliveries carry that one name everywhere, with real plurals. A dialog gives
  focus back to what opened it when it closes, to the menu's trigger when it was opened from a menu item. An empty repeater
  says so; the singleton editors in System have a section heading and no empty space below their rules. Insights
  step descriptions and the export path in System › Delivery show `backticked` names as inline code, and the index
  file names there are code while the words between them are not; step and
  trigger chips in Insights break only at `.`, `/`, `:` and camelCase boundaries. Image sizes say in words whether
  they are in use and count ready, pending, retrying and failed variants in columns of their own. A delete dialog
  for one entry names it. Clicking the selected tree or list view of a collection again keeps that view.
- A `mediaField` with `multiple: true` shows its files as rows with a small preview, the file name and the row's
  controls; before, it showed 80 px tiles.
- Confirming the media picker again on a `mediaField` with `multiple: true` keeps the order the files already have
  and adds newly picked files at the end; before, the field stored the files in the picker's order.
- `KestrelUiButton` follows the new button states (see Breaking for `danger` and the sizes): a busy button keeps its full
  colours with a spinner instead of fading to 60 % opacity, hover styles apply only on devices that hover, and the focus
  ring sits outside the button, so a container with `overflow: hidden` can clip it.
- `KestrelUiTabList` draws its default variant as underlined tabs instead of a segmented control; the `tiles` variant
  marks the selected tile with a two-pixel `accent` border. Menu items of `KestrelUiMenu` and `KestrelUiActionMenu`
  are 30 px high with a tinted highlight, `KestrelUiKbd` uses the mono font, and admin links show visited, hover and
  pressed colours.
- `KestrelUiSwitch` shows its state as a word ("On", "Off") next to the track, in addition to the track itself. A
  `KestrelUiButtonGroup` with `multiple` marks each chosen option with a check, which replaces the option's own
  `icon` while it is chosen. The error message of `KestrelUiField` and `KestrelUiFieldset` carries a circle-x icon,
  the warning message a triangle icon. A number input hides the browser's spin buttons; the arrow keys still step.
  `KestrelUiSlider` puts its label above the track so the tracks of several sliders line up, and the segments of
  the date fields are laid out as running text, so a date reads "17.12.2026".
- The admin's five preference cookies (`kestrel-admin-theme`, `kestrel-admin-lang`, `kestrel-list-per-page`,
  `kestrel-rail-collapsed`, `kestrel-preview-viewport`) are set with `SameSite=Strict`, and with `Secure` when the
  page is served over HTTPS; over `http://` they stay without it. Names, values and path are unchanged.
  `docs/deployment.md` lists every cookie the layer and Kestrel set, with purpose and attributes.
- `create-kestrel` writes the admin's password hash to `.env` in the `scrypt2` format
  (`scrypt2$16384$8$5$<salt>$<hash>`), which Kestrel 7 writes by default, instead of the three-part `scrypt$<salt>$<hash>`.
  Kestrel before 6.1.0 cannot read it.
- `presetModuleConfig()` passes `KESTREL_STORAGE_MIGRATIONS` (through `envStorageMigrations()`) to `authn-multi` as
  `storageMigrations`, as it does for `media-default` and `images-default`, so `apply` also runs Kestrel 7's
  `authn-multi:username-key` at start. A hand-written `authn-multi` entry adds `storageMigrations: envStorageMigrations()`
  itself; `kestrel upgrade check` reports one without it as `preset/authn-storage-migrations` (warning, manual) when
  the config reads the variable for another entry or sets `storageMigrations: "apply"` on one.
- The `docs` link of an upgrade finding is the absolute URL of the guide in the layer's own release
  (`https://github.com/MichaelThielemann/kestrel-web/blob/v<version>/docs/consuming-kestrel-web.md#<anchor>`) instead
  of the relative path `docs/consuming-kestrel-web.md#<anchor>`, in the human report and in `--json`.
- `preset/override-drift` of `kestrel upgrade check` lists the path steps an override lacks (`site.attachPaths:*`,
  `site.route:*`, `site.announcePaths`), and the field step of another resource when an override ends with one. A read
  that loses `site.attachPaths` answers without `_paths`, and neither the composition check nor boot reports it.
- A workflow status value a project gave no label of its own is shown with the words of the editor's status chip
  ("Draft", "Finished", "Published") in the form, the list, the history and the record hints, instead of the raw
  value.
- `KestrelBlockRenderer` outside the editor preview and the page answer in the server-rendered payload leave out every
  block node with `hidden: true`, in every collection, with the blocks inside it. A project whose own body schema used
  a node key `hidden` for something else no longer shows those blocks on the site; rename that key.
- The editors show one undo/redo pair, in the header; the rich-text toolbar has no undo or redo buttons. Ctrl+Z,
  Ctrl+Y and Shift+Ctrl+Z (Cmd on macOS) undo inside a text field that has been typed in and inside rich text, and
  undo the whole record while the focus is on a button or on the page, in every record and singleton editor, with or
  without blocks, but not while the record saves or a dialog is open. In a text field that has not been typed in they
  take back a step of the record only when it changed the open panel, the selected block or the page's own fields, such
  as a row just added; otherwise they do nothing there. A rich-text field forgets its own undo steps whenever its content is set from
  outside (loading, switching the language, undo or redo in the header, restoring a version or a draft, saving), so
  Ctrl+Z in it can no longer take back the loaded content.
  The header buttons name their shortcut in a tooltip ("Undo Ctrl/⌘ Z") and in `aria-keyshortcuts`, and a singleton
  editor on a phone moves them into a "More actions" menu, as the record editor does. The keys `history.keyUndo` and
  `history.keyRedo` are new; `richtext.undo` and `richtext.redo` are removed: delete the override.
  A custom field that changes its content by code and has an undo of its own calls `preventDefault()` on the keys it
  handles; `docs/field-types.md` describes it.
- Typing in the page editor costs about the same on a page of 200 blocks as on one of 20, and the undo history of a
  large page takes a bounded amount of memory, keeping shared parts of consecutive steps only once.
- The page editor's preview fills the width of its pane by default instead of showing the desktop size. A pane wider
  than the desktop width (1440 px) shows the page at the pane's own width instead of a centred 1440 px column; a
  narrower pane shows the desktop width scaled down, as before. A preview size stored as the desktop default
  (1440 × auto) counts as filling the pane, so editors who never picked a size get the new default too.
- After a save, the crop editor stays open until the variants are rendered and then reports how it ended in a toast:
  success, a warning when some variants failed (with the retry under System → Images, or the hint to ask an
  administrator), or a warning when the wait stalls. Save carries `aria-disabled` and `aria-busy` while the editor
  waits instead of being `disabled`, so it keeps keyboard focus. The live region announces only the phases, not the
  counter.
- `KestrelUiCropFrame` pans from the whole stage, not only from the frame, and the frame takes 86 % of the stage
  (90 % below 48rem), so more of the image shows around it. While the frame is `disabled`, the stage leaves touch
  gestures to the browser, so a swipe scrolls.
- `usePanZoom()` takes an optional `surface` element a drag may start on, and `usePointerDrag()` an optional
  `measure` handler naming the element the pointer positions are measured against.
- A picker for an `accept: "image"` field uploads only images: of the files picked or dropped there, it leaves out
  the others and names them in a warning above the list, which a dismiss button, a folder change or a filter change
  closes. Before, an image picker uploaded every file it was given.
- A single-string `accept` other than `"any"` and `"image"`, such as `accept: "video"`, keeps working as `"any"` and
  now logs a warning that names the field and the list to write instead: the block build for a `mediaField()`,
  `definePreset()` for a collection override.

- The admin's `Content-Security-Policy` (see Breaking) holds under `nuxt dev` as well. The nonce is new for every answer, and
  the server plugin `layers/admin/server/plugins/admin-csp.ts` writes it onto every `<script>` and
  `<link rel="modulepreload">` of the admin page, scripts from the project's `app.head` included. The policy has no
  `style-src` and no `default-src`. A policy the app sets for `/admin` itself (route rule `headers` or a server middleware) is
  kept, and the layer's is sent as a second one; a browser enforces both. The admin page also answers with
  `Cache-Control: no-store`. The editor's preview and the public pages share the admin's origin and carry no policy.
  `runtimeConfig.kestrel.adminCsp` (`NUXT_KESTREL_ADMIN_CSP`) sets the mode: `enforce` (the default), `report-only` (the same
  policy as `Content-Security-Policy-Report-Only`) or `off` (no policy). An unknown value is read as `enforce`, and the
  server warns at the start when the mode is not `enforce`.
- A folder dragged into the media library whose own name leaves no usable character (for example `日本`) is now listed
  under the localized name "Ordner" / "folder" (catalog key `media.folderFallbackName`) instead of always "folder", and
  a name ending in `-` or `.` loses it (`Fotos-alt-` becomes `Fotos-alt`).
- On a phone (640 px and narrower) the page editor starts with the preview collapsed behind a "Show preview" / "Vorschau anzeigen" button between the block tree and the fields. The button carries `aria-expanded`, and the choice is remembered in this browser under `kestrel.pageEditor.preview`. Wider viewports show the preview as before.
- The server no longer sends `X-Powered-By: Nuxt`. The plugin `layers/core/server/plugins/response-headers.ts` removes it and
  sets `X-Content-Type-Options` (see Breaking).
- `settings.mounts` is indexed as a reference to the mounted pages: `presetSchemas()` marks every mounted collection's
  entry with `x-kestrel-ref: "pages"`. The question before deleting a page a collection is mounted under names the mount. With the `references`
  feature, `definePreset()` warns with `preset/mounts-unmarked` when a hand-written `settings.mounts` schema in the
  validate-jsonschema or references-default entry lacks the mark; the server logs it and still starts, `kestrel check`
  reports it as a warning and `checkPreset()` returns it in `warnings`. kestrel-web 5 turns the warning
  into an error. On a site with mounted collections, the first start after the update rebuilds the reference index
  before the module is ready, which takes longer on a large site.
- A loading `KestrelUiButton` keeps the focus and swallows the click, Enter, Space and the submission of its form. The focus
  return after loading is gone, and the busy look dims the content, not the button, so the focus ring stays at full
  strength. An action defined with `exclusive: true` is discarded by `runAction` while the `ops.busy()` of its input is true.

- The block tree names an unlabelled `default` slot "Content" / "Inhalt" instead of "Default", and the German add button
  inside a block reads "Block hinzufügen: {slot}" instead of "Zu {slot} hinzufügen".
- `useApi()` and the request error helpers live in the core layer, so the public layer can use them.
- The layers import the composables and utils they use from a layer explicitly instead of relying on Nuxt's auto-import, so a
  project composable with the same name no longer replaces the one a layer calls, whatever its name. The preview snapshot helpers
  (`previewKey`, `publishPreview`, `buildPreviewDocument`, `parsePreviewMessage` and their siblings) moved from the public
  to the core layer; their auto-imports are unchanged.
- `User`, `MediaFolder`, `MediaFolderRenameResponse`, `RebuildReport`, `RetryStaleReport`, `MediaExportReport`,
  `ImagesPruneResult`, `ImagesRetryFailedResult` and the `Insights` trigger and statistics types are derived from the
  generated API types instead of written by hand. Their shape is unchanged; a type test per type compares it with the
  shape it had.
- The slug field reads the path preview reason `taken` that `kestrel-site-default` gives without the holder's type and
  title, as well as the older `taken by <type> "<title>"`; both show the same sentence. The server still removes a
  holder's title from older backends' messages for callers who may not read that collection.
- `docs/consuming-kestrel-web.md` documents `presetModuleConfig()` with `overrides` as the one way to configure the
  backend's modules. A module list written out by hand still works and stays your own responsibility; §3 says what
  that means, and the other guides point there where they mention such a list.
- The status choice of a redirect rule in the redirect editor reads "301 – permanent", "302 – temporary",
  "307 – temporary, with form data" and "308 – permanent, with form data" (German: dauerhaft, vorübergehend, mit
  Formulardaten) instead of the bare code, with one hint above the rules that browsers remember permanent redirects. The status column is as wide
  as the other two. The stored values and the default 301 are unchanged; labels, hint and column widths are part of the
  schema the admin receives.
- The German admin addresses every editor with Sie, calls collections "Sammlungen" and shows "Einzeleintrag" instead
  of "Singleton" on the overview; the English overview shows "Single entry". Every text stays overridable per project
  with `defineAdminI18n()`.
- A request the server answered with a 400, 409 or 422 shows its message without the HTTP status and the error id.
  Failures of every other kind keep the reference, as does a refusal whose answer carries no message.
- The README of a new project points to the new "Accessibility" section of the consuming guide, which says what a layout
  of your own and your blocks have to provide: skip link, one `main`, labelled navigation and one `h1` per page.
- The `build` script of a new project is `kestrel check && nuxt build`: a configuration the server would refuse to
  start with stops the build. An existing project sets the script itself. The deployment guide runs the check as a
  standard step, in the container build too, and says which environment it needs.
- The README of a new project links the guides in `node_modules/@michaelthielemann/kestrel-web/docs/` instead of the main
  branch, names the online location of the version in the lockfile, and has a section "Before you commit" that runs
  `check` and `typecheck` and states how a block declares its props.
- The README's status note recommends committing the lockfile and installing with `--frozen-lockfile` instead of
  pinning exact versions: the layer depends on the engine with `^` ranges, so only the lockfile holds both fixed.
- The styles of every admin component, page and layout are bound to the admin root (`.admin`/`.admin-portal`), as the
  kit's already were, so a global class of your project such as `.list` or `.record` no longer outranks the admin rule
  of the same name by stylesheet order. The admin's rules weigh one class more than before. The development server no
  longer disables your stylesheets under `/admin`: the admin looks there as it does in a production build.
  `scope.test.ts` checks every global style block.
- The search of a collection list finds entries on every page. When the collection has more entries than the page
  shows, the admin reads all of them once in batches of 100 with the list's sort and locale, and the table shows every
  match, by title, the primary locale's title of an untranslated entry, or slug. While it reads, a line under the table
  counts the entries searched so far; afterwards it counts the matches, the pager is hidden and **Select all** selects
  every match. Clearing the search stops the reading, and the next search reads the pages again. When a batch cannot be
  loaded, the search stays on the current page and a warning says so. The search no longer switches the page tree to
  the table: the tree shows the matching pages with their parent pages opened and muted, by title or by the last
  segment of their path, counts the matches under the tree, and branches opened or closed during a search leave the
  branches the tree remembers untouched. Screen readers hear the count once the input has settled. A path in the page
  tree wraps after a slash. New keys: `list.noSearchMatch.anyPage`, `list.searchLoading`, `list.searchResult`, `list.searchPageOnly`, `tree.noSearchMatch.desc`, `tree.searchResult` and
  `tree.searchResults`; `list.noSearchMatch.desc` keeps its wording and appears only
  when one page was searched. `usePageTree()` takes an optional filter and returns `openIds`, `filtering`, `matchCount` and
  `matchIds`; `useListSearch()`, `useSettledText()`, `matchesWithAncestors()`, `normalizeSearch()` and
  `searchMatches()` are new auto-imports.
- Opening the block picker no longer reads the system clipboard, so the browser no longer shows a paste bubble or asks
  for clipboard permission each time. The picker's "Paste from clipboard" entry now appears when this browser has copied
  blocks; clicking it reads the system clipboard, falls back to the copy of this browser and pastes. Blocks copied in
  another browser are still pasted with Ctrl/Cmd+V or the "Paste after" row action.
- The media library's table and the viewer show the type of a file as its extension in capitals (`DOCX`, `PDF`) instead of
  the media type (`application/vnd.openxmlformats-officedocument.wordprocessingml.document`), which is no longer shown
  anywhere, not even as a tooltip. A name without a usable extension shows the short name of its media type (`DOCX`,
  `XLSX`, `SVG`, `JPG`, …) or, for a type without one such as `application/octet-stream`, the word "File". The grid badge
  of a file without a preview and the label of the viewer's preview follow the same rule, and the badge shortens with an
  ellipsis instead of leaving the tile. The viewer shows the folder as a path ("Top level" for the root), as the list does
  during a search, and its preview link has an accessible name that says it opens the file in a new tab. New keys:
  `media.typeFile` and `mediaViewer.openPreview`.
- The media library's search looks through every folder, not only the open one, and says so: the field's placeholder
  and label, the result count ("3 files, all folders") and the empty answer name all folders. While a search is
  active, each hit shows the folder it is in as a path (a column in the table that moves under the name on narrow
  screens, a second line under the name in the grid; the top level reads "Top level"), the subfolder tiles and the
  parent row are left out from the moment the search starts, and an empty result says that no file in any folder
  matches instead of calling the folder empty. Without a search the folder view is unchanged, except that the table drops its Type and
  Dimensions columns below 40rem so that it fits the screen and a focused row no longer scrolls it sideways. The media
  picker of a field behaves the same. The result count is hidden while the list loads and after a load error. New keys: `media.colFolder`, `media.loading`, `media.topLevel` (replaces `media.trash.rootFolder`, which the trash table used for the same label), `mediaToolbar.resultCountSearch` and
  `mediaToolbar.resultCountSearchPlural`; `media.searchEmpty`, `mediaToolbar.searchPlaceholder` and
  `mediaToolbar.searchAriaLabel` changed.
- `presetModuleConfig()` sets `dependencies.maxAgeSeconds: 86400` on `kestrel-delivery-static`, with and without
  `eventsQueue`: the five-minute recovery job re-renders every live page last published a day ago or longer, so a page
  that shows something the dependency tracking does not see (a cache kept across requests, another server) is at most
  a day out of date.
  `preset/delivery-dependencies` now warns about such a `dependencies` object, adds `maxAgeSeconds: 86400` to a literal
  entry with `fix` and asks for the key in the `overrides` of an entry built by `presetModuleConfig()`; an explicit
  value, `null` included, is not reported.
- `NITRO_SHUTDOWN_TIMEOUT` alone sets how long a stop takes: the layer stops kestrel with half of it (see Breaking). Set
  `shutdownTimeoutMs` in `kestrel.config.ts` to keep a fixed value. `docs/deployment.md` and the `create-kestrel` README
  describe the Cloud Foundry setup with `NITRO_SHUTDOWN_TIMEOUT=4000` alone.
- Every field other than `body` that holds HTML is sanitized when it is saved, with the allowlist block richtext uses:
  a `richtext` field, or one of a custom type stored as `richtext`, gets `validate.sanitizeHtml:<field>` in
  `create<Name>`, `update<Name>`, `set<Name>`, `setSettings` and `setRedirects`, and a field of a custom type whose schema marks a
  position `format: "html"` gets `validate.sanitize:<collection>.<field>` between two checks. What the admin's
  editor writes is kept (see Breaking).
- The consuming guide's `createPage` override example is the list the preset composes, with its validation and path
  steps, and its own-pipeline example `myJob` runs `authz.requireRole` and an `authz.require:` step, without which
  `authz-roles` refuses to boot it or any signed-in account with a role could run it.
- The deployment guide's Cloud Foundry section describes the overlap of two instances during platform maintenance: what
  is lost, the log line to alert on, and which restore routes exist on an ephemeral and on a persistent disk.
- The media delete dialog shows the pages that use a file as link chips on the file's own row, with a thumbnail and the
  file name on one line, and the collection delete dialog shows them as the same chips, in place of a bare bulleted
  list of links. A refusal because more entries use the file by then shows as kept
  with its pages, in a warning tone and without the HTTP status and error id, which stay with real errors. The result
  title counts what was deleted ("2 of 3 deleted", "Nothing deleted") in place of "Not everything was removed", and
  its "Close" button is the default one. A folder is one row with its icon and file count. A run that is stopped names the files it left undeleted, and a run
  under way shows "1 of 3". The pages are listed in the same order everywhere, sorted by title. A record the server
  refuses to delete because of pages that refer to it turns the collection delete dialog into a result that names each
  refused record with its pages, in place of an error toast with internal keys. A file kept in the trash dialogs
  because a page uses it shows "In use" with those pages, and the toasts and notices of the media dialogs say "file"
  and "deleted" throughout. The new `KestrelUiReferenceList` kit component renders the
  chips, and `KestrelUiProgressRow` gains a `details` slot and a `truncate` prop.
- The guides state that a request under `/api/` that is not a `GET`, `HEAD` or `OPTIONS` counts as admin for the IP
  allowlist, a trigger of your own and a Nitro route alike: with `NUXT_KESTREL_ACCESS_ADMIN` set it gets 403 from an
  address outside the list, and emptying the list opens the sign-in and the admin API instead. The hybrid example of
  the consuming guide forwards a single path (`location = /api/search`) in place of the whole of `/api/`.
- The boot check of the public read pipelines (`statusFilterProblems`) compares the `content.list` step of a generic collection without its `sortable` argument, so a project override such as `content.list:news?status=live&sortable=title` boots. The status filter is still compared as before, and on a collection with a field named `sortable` the argument counts as the filter it is there.
- `create-kestrel` writes a third `overrides` entry into a new project's `pnpm-workspace.yaml`, `'@mapbox/node-pre-gyp>tar': ^8.0.2`,
  and `kestrel upgrade fix` adds it to an existing pnpm project: Nuxt's Nitro server reaches `tar` 7 through
  `@vercel/nft` > `@mapbox/node-pre-gyp`, which asks for `^7.4.0`, and every release of `tar` 7 carries published
  advisories that only `tar` 8.0.2 and later are free of. The entry is scoped to that one dependency edge, so a
  `tar` 7 that a project or another package asks for stays as it is. Nitro does not call `tar` when it traces a
  build, so the new major changes nothing a project can see. `pnpm audit` without the entry lists them for a project on Nuxt
  ^4.7.1, in `--prod` too.
- The collection addresses field reads top to bottom: what the choice does, the page to choose, an example address
  ("Addresses like /projects/entry-title") and how many addresses a change moves ("A change moves 24 addresses.").
  The limit of one save appears only as a warning once a change comes close to it.
- Every date in the admin uses the one admin format, including the media table and viewer, the trash, the editor's
  status line and the version history; the head of a version in the history no longer spells out the weekday and
  the full month.
- A tab list with more tabs than fit shows a chevron button on each clipped edge that scrolls the tabs along, and the
  selected tab scrolls into view within the list when the list appears or the selection changes; the page itself
  does not move.
- In the System › Events view, only "Insights → Live" in the sentence under the counts is the link.
- A value in Insights › Configuration that wraps over several lines keeps its copy button beside the first line.
- Insights › Pipelines explains the dashed frame around an atomic group beside its count, and that count and the
  modules count name what they count ("12 of 142 pipelines").
- Table heads in the admin stay at the top while their page scrolls; a table scrolls sideways in a region of its own
  only when it is wider than the page.
- Toasts on a phone keep clear of the collapsed rail. The media trash and the Insights module pages head back to
  their list like a record does.
- The page sizes the admin lists offer (25, 50, 100, 200, 250, 500) are limited to the `limit` maximum the list route
  serves, which the admin schema reports as `maxLimit` on the capability: the default 200 of the content and media
  modules offers 25 to 200, a raised `maxLimit` more and a lowered one fewer, and a stored size above the maximum reads
  as the largest offered size, in the list URL too. A maximum below 25 leaves one size, which the pager shows as text instead of a one-entry select. Before, 250 and 500 were always offered and answered 400 under the default.
- The consuming guide and the deployment guide describe what `resumeStalePages` does beyond the render path: it repeats
  the removal of page files that the blobstore refused to delete, takes the outputs of dropped types and locales
  offline, scans for page files no status row owns, and `pagesStaleStatus` answers `undelivered` and `orphans` besides
  the fields it had.
- The deployment guide's "Reading the logs" names the level and stream of the `http` line (`error` on stderr from status
  500, `info` on stdout below) and lists the lines worth an alert with their fixed texts: server errors, boot failure,
  dead-letter, failed scheduled runs, replication teardown and backlog, an unusable store, and a step failure with
  a cause.
- The consuming guide describes the `mixed-versions` warning of `kestrel check` for a partial update of the Kestrel
  packages and states that the layer's ranges allow any release of the major line.
- The media viewer shows the status "Unsaved" with its explanation in the footer while the texts or the origin of the file have unsaved changes, and "Saving…" while the save runs, like the editors do.
- The path bar of the media library offers its folder suggestions as a combobox: the arrow keys move through them, Enter takes the active one or the typed path, Escape still closes the editor, shows the typed part of each suggestion, says "No folder found" when nothing matches, and a screen reader hears the number of suggestions and the active one.
- The media library searches the alt text, title and description of the files as well as their names, with the `texts` parameter of Kestrel 7. A role whose field grant for media does not cover a text field gets the search by file name only, without an error; a note then says that only file names were searched. A hit by a text says which text matched under the file, or that a text in another language matched.
- Insights: the sections of "Live", "Triggers" and a module's page have the panel head of System, 14/600 over a line,
  and all their texts and tables start at one edge, that of the page title. "Reload" and the time of the last update
  of "Live" stand in the head of its figures. The classes `.insights-live__bar`, `__content`, `__section` and
  `__title`, `.insights-triggers__section` and `__title` and `.insights-module__section` and `__section-title` are
  gone; the parts are those of `KestrelUiPanel`.
- Admin: the icon of a notice across the page starts at the edge of the page title, a badge at the edge of its column,
  the line above a trash and its button too. The icon of a notice stood 2 px further in, in a box 1 px.
- Admin tables: a number column is right-aligned in figures of one width, its head too; the rule is `data-numeric` on
  `th` and `td` of `KestrelUiTable`, and the classes `.insights-num`, `.images__num` and `.transfer-summary__count` are gone. A row of plain text
  is as high as one with a status pill, 31 px with its line instead of 29. Runs, failures and snapshots show how long
  ago they were on one line, with the time itself on hover, focus and tap; "Live" and the failed renditions of System,
  "Images" took two lines for it. The last row of the user list has its closing line.
- Insights: the bars over "Modules" and "Pipelines" are the one of "Config": one row, a search 288 px wide that says
  what it looks for, and the count at the end. All three are one component, so the classes `.insights-modules__bar`,
  `__filter` and `__count`, `.insights-pipelines__bar`, `__filter`, `__count` and `__switch` and
  `.insights-config-tab__bar`, `__filter` and `__count` are gone; it has `.insights-bar`, `.insights-bar__search` and
  `.insights-bar__count`. The text `insights.filterPlaceholder` is replaced by `insights.modulesSearchPlaceholder` and
  `insights.pipelinesSearchPlaceholder`.
- Admin: the line before the bell stands in every page head, also without actions before it, and always 8 px before
  the bell; in the editor it was 2 px. The line under an open tab in "More areas" of System is as much wider than its
  text as under every other tab.
- Insights and the search of the admin show the dashed empty state where nothing matches or nothing exists, like the
  other views: "Modules", "Pipelines", "Triggers", "Live" and the page of a module had a line of text.
  `KestrelUiComboboxList` has a slot `empty` for it. The classes `.insights-modules__empty`,
  `.insights-pipelines__empty`, `.insights-triggers__empty`, `.insights-live__empty`, `.insights-step-list__empty` and
  `.insights-module__muted` are gone.
- Admin: `KestrelUiSwitch` is as wide as its text and its track; in a column its track stood at the far edge, in
  "Import/Export" about 900 px from the text. `KestrelUiCheckbox` takes a `label` and then stands beside its text, as
  the lines of `KestrelUiCheckboxGroup` do; "Account active" of the user dialog uses it. The success badge has a bare
  check instead of a circled one.
- Admin: a session list and a sign-in page that could not load offer "Retry" in the notice itself, which is as wide as
  the others.
- Insights, "Module graph": a card is 164 px wide instead of 148, so that the name of a module stays on one line; a
  longer one ends in an ellipsis and is shown in full on hover. The side panel is a `KestrelUiPanel` with its head
  line, and the arrow of a linked module stands at the right edge. The class `.insights-graph-panel__title` is gone.
- Admin: `KestrelUiSeparator` takes `always` for a line that stands also with nothing before it in its own row.
- System, "Import/Export": what a chosen import file holds is a list of areas, each with its number of entries beside
  it, instead of a table with the numbers at the far edge. The text keys `transfer.staged.entries_one` and
  `transfer.staged.entries_other` replace `transfer.status.entries` and `transfer.staged.summary`.
- Insights: on a phone the search over a list and the search of the module graph take the whole row; the count over a
  list starts below it at the left.
- Admin: on a phone the search of a list of entries takes the whole row too. The trash of the list stands ahead of it,
  in the row of the language and of "Tree" and "List", as an icon like in the media library. The bar over the entries is
  the new component `KestrelCollectionListBar`; its classes `list-bar__search` and `list-bar__trash` replace
  `list__search` and `list__trash`, and `list__bar` and `list__locales` are gone.
- Admin: a list of entries, a singleton and the insights, opened by their address, show the rail, their title and a
  loading line until the first answer, instead of an empty window. New string: `common.loading`.
- Admin: the empty detail column of the media library is the dashed box with an icon, as beside the module graph, and
  the texts of both have one form.
- System, "Users": user names are set in medium weight and the dates are muted, as in the lists of entries. The new
  class `ui-table__cell--meta` of `KestrelUiTable` mutes a cell.
- The menus of a block in the tree and of a repeater row draw an icon before each entry, as the other menus do.
- A date field starts its text where the time field beside it does, with digits of the same width and a muted
  placeholder throughout. "Clear" stands at the end of the calendar.
- A form that has a field for the time zone names the site time zone in the help of the dates that read it, not in a
  line at its top. A form without such a field keeps the line.
- The alias of a block, the blocks another language has and the other sections that fold open look the same:
  `KestrelUiDisclosure` starts its chevron at the edge of the text around it and takes `v-model:open`. The classes
  `block-alias__toggle` and `block-alias__panel` are gone.
- A repeater without rows holds its add button in the box that says so.
- The options of a link have visible labels, "Anchor" and "Link text"; `field.link.hash_placeholder` and
  `field.link.label_placeholder` are only the example in the empty field now, so an override of them no longer names
  it.
- The warnings below an address have the icon and the size of the other warnings below a field.
- In the list of a picker the found letters are marked by the highlight colour instead of bold type, the badges of the
  entries stand in one column at the end, and the focus ring of the search field lies inside the list.
- In a field of several files the picture of a row opens the crop editor, marked by a small icon, instead of a button
  of its own, which leaves the file name more room. The size of a file no longer breaks before its unit.
- On a phone the fields of the editor start at the same edge as its header, its notices and the block tree.
- The header of the editor on a phone keeps no empty row for "Changes not live": the badge stands on the line of the
  state, which is its mark alone while the badge shows.

### Deprecated

- `options.hint` of a field made with a factory or `field()` is deprecated in favour of the top-level `hint`, which
  carries the same value. The copy in `options` is removed in kestrel-web 5.
- `installAdminClient()` and `isProtectedStyle()`, auto-imported from the admin layer's utilities, are deprecated and are
  removed in kestrel-web 5. The first does nothing now; the admin no longer calls either.
- The exports of the admin layer's `utils/kestrel/filter-ops` (`FilterOp`, `FilterKind`, `OPS_BY_KIND`, `DEFAULT_OP`,
  `isFilterOp`, `opAllowed`, `FILTER_RE`, `fieldFilterKind` and `META_FILTER_KIND`), auto-imported from the layer's
  utilities, are deprecated and are removed in kestrel-web 5. The admin does not use them.
- `useToolbarPanel()`, auto-imported from the admin layer's composables, is deprecated and is removed in kestrel-web 5. The
  admin does not call it.

### Removed

- What 3.x offered and this release removes stands under Breaking, each with its fix.

### Security

- Admin: whoever manages users is offered only what the server takes from them. An account with rights your own lacks
  can be viewed, with the reason, but not edited, deactivated or deleted, and its second factor not reset. The new-user
  and edit-user dialogs offer only the roles you may give; a role an account already holds and you cannot give is marked
  and kept unless you untick it. The refusals of the server over account rights read in the admin's words, with what to
  do.
  A project with a field grant of its own on `users` (`roles.fields`) names `_changeable` in it beside `id` and
  `username`; without it the admin offers actions that the server refuses.
- The `recovery` option of `presetModuleConfig` takes `roles`, which the next start gives the account, for a declared
  role that no active account can give.
- A role with a field grant (`roles.fields`) no longer gets or changes the fields the grant leaves out. Before, the reads of
  the admin, the answer to a save and the versions of an entry held them, and a request that named one stored the value. Affected are 3.0.0 and
  3.0.1 in projects that set `roles.fields`; the preset itself sets none. See "Breaking" for what a grant has to name now.
- A stored text with many HTML elements inside each other no longer keeps the server busy at each render of its page. In 1.0.0
  to 3.0.1 cleaning 256 KiB of `<b>` inside each other took 1.5 seconds on the server, 1 MiB about 33 seconds, and anybody who may write
  such a text could store one. `useSanitizedHtml()` holds what it reads on the server to the limits of a write: 512 elements inside each other, and 1,000
  `<iframe>` elements and pieces of text directly in them. A text over them is left out, the rest of its block and of the page stays, and
  the static export keeps the previous file. The server log and the editor name the block, the field, the cause and the fix;
  `kestrel upgrade data` lists such texts before the upgrade. See "When a block cannot render" in `docs/consuming-kestrel-web.md`.
  In the browser, after a click on a link of the site and in a preview, `useSanitizedHtml()` leaves the text out as well: there
  256 KiB stopped the tab for 5 seconds, 1 MiB for almost a minute. The reader for that is loaded only for a text with more than 256
  start tags.
- A stored text with formatting around many paragraphs no longer stops the browser of a visitor. In 1.0.0 to 3.0.1 72 KiB of it
  made the browser build 4 million elements at each visit of the page, which took it 28 seconds, and anybody who may write a text could
  store one. `useSanitizedHtml()` leaves such a text out on the server and in the browser (`formatting-too-complex`), and kestrel 7
  refuses it at a save.
- `stripBrokenPageLinks()` reads a text in the time its length takes. In 1.0.0 to 3.0.1 32 KiB of `<a data-kestrel-broken=""` that is
  not closed kept the server busy for 15 seconds at each render of the page, in a block that calls it before the text is cleaned, as
  the generated `Prose.vue` does. An account that may write a text that is stored as it was sent could store one; a cleaned text
  holds none.
- A link address with many spaces inside no longer keeps the server busy: in 3.0.0 and 3.0.1 `safeLinkUrl()` took 4 seconds for
  64 KiB of them.
- The public site, the static export and the preview passed every stored value of a block to its component, declared or
  not, so that Vue set the others on the root element: an `onclick` became an attribute that runs script, `.innerHTML`
  replaced the content, and `body-text` reached the declared `bodyText` past the sanitizer. This needed a content schema
  of the site that leaves `props` open and write access to the API; the schema the preset derives refuses unknown
  values. A value left over from a removed field reached the element as well. Affected: every version up to and
  including 3.0.1.
- Dependency range: `sanitize-html` ^2.19.0 (was ^2.18.1), which fixes a published advisory on `<noscript>` inside an element that
  cleaning takes out.
- New dependency: `htmlparser2` ^12.0.0, the parser of `sanitize-html`, which was installed with it before.
- A request path with many slashes no longer keeps the server busy: in 3.0.0 and 3.0.1 16,000 of them took the server a quarter
  of a second at each request for a page, which any visitor may send.
- The server sanitizes the rich text and restricts the links in the rows of a collection's repeater, a `json` field the
  admin shows as `repeater`, as it does in a block: in a collection, a single collection and the settings, and in a row of
  a row. Before, it stored both as they were sent, so an account with the right to write such a collection could store
  event handlers, `<script>` and `javascript:` addresses over the API. Affected are all published versions, 1.0.0 to
  3.0.1, in projects that declare a repeater with a `richtext` or `link` field in `collectionsUi`. A page that renders the
  text through `useSanitizedHtml()` shows none of it, and from 3.0.0 on `useLinkHref()` returns no such address. In the same
  versions a `richtext` field of a collection itself is stored as it was sent (see "Changed").
- The blocks in the `body` of a single collection and of the settings edited with `editor: "blocks"` are checked and
  sanitized when they are saved or imported, as those of a page are. Before, the server stored the body as it was sent, so an
  account with the right to write such a document could store unknown blocks, `<script>`, event handlers and `javascript:`
  addresses over the API, and a file or an entry that only such a body uses could be deleted. Affected are all published
  versions, 1.0.0 to 3.0.1, in projects that set `editor: "blocks"` for such a collection. The public layer renders no such body
  by itself, only a page or component of the project does. The Prose block `create-kestrel` puts into a new project since 2.0.0
  sanitizes its text when it renders, and from 3.0.0 on `useLinkHref()` returns no such address. Exposed is what a block of the
  project writes with `v-html`, and code that reads `GET /<name>` and outputs its texts itself. Look at what `kestrel upgrade data` lists
  before the update: stored bodies stay as they are until they are saved.
- The blocks in a body with a schema of the project, `schemas/<name>.body.json`, are sanitized and checked as those of a page
  are, whatever that file says about them. Before, the server took from the file alone what to protect. Where it takes a rich text
  without `format: "html"` or a link address without the `pattern` of the generated block schema, an account with the right to
  write the collection could store `<script>`, event handlers and `javascript:` addresses over the API; where a file or an entry
  has no `x-kestrel-ref`, it could be deleted while only such a body uses it. The same goes for a value under another name Vue
  passes to the prop, such as `body-text` for `bodyText`, which a file without `additionalProperties: false` takes. Affected are all published versions, 1.0.0 to 3.0.1,
  in projects with such a file for a collection that is not single (for a single one see the entry above). `<KestrelRichtext>`
  shows none of it, and from 3.0.0 on `useLinkHref()` returns no such address. Exposed is what a block of the project writes with
  `v-html`, a link it binds without `useLinkHref()`, and code that reads the API and outputs the texts itself. Stored bodies stay
  as they are until they are saved; `kestrel upgrade data` lists them.
- A declared field type stored as `richtext` is sanitized in a block and in a row as well, and one whose schema marks
  `format: "html"` in `allOf`, `patternProperties`, `prefixItems` or a branch of `anyOf` or `oneOf` too, for every value the
  schema takes. Before, a block, a field and a row stored such HTML as it was sent. Affected are 2.0.0 to 3.0.1. A type stored
  as `richtext` is HTML as a whole, in a block and a row too, so a plain text in it changes when it is saved: `a <b and c`
  becomes `a `, and `R&D` becomes `R&amp;D`. Fix for a type that holds plain text: declare it with `storage: "text"`; the stored
  values stay.
- A field of a declared type that `collectionsUi` shows as `richtext`, `link` or `repeater` is sanitized and restricted as the
  type it is shown as. Before, only the schema of the declared type was checked. Affected are 2.0.0 to 3.0.1.
- A text or `json` field that `collectionsUi` shows as `richtext`, or as a declared type that holds HTML, and the `body` of a
  single collection stored as `richtext` are sanitized when they are saved. A `body` stored as `richtext` in any other
  collection, where the guide asks for `json`, is sanitized as a whole. Before, only what `schemas/<name>.body.json` marks
  with `format: "html"` was, so a schema that takes a text without that mark let `<script>` through. Affected are 1.0.0 to
  3.0.1.
- A field stored as `richtext` takes a text only, also in a working copy. A list or an object is refused with 400 that names
  the field.

### Fixed

- Signing out from the account menu asks before unsaved changes are lost, and sends the sign-out only after the answer.
  Before, the session ended and the form was gone without a question.
- Back and Forward between two languages of a settings page in the system area show the form of the language in the
  address, and a save goes into that language. Before, the form kept the other language, and a confirmed discard left the
  input in it.
- A page keeps the data of `useSanitizedHtml()` and `<KestrelRichtext>` only for the texts it shows. Before, every text
  stayed in the Nuxt data until the page was reloaded: in the live preview one copy of the text for each pause while
  typing, on the public site the texts of every visited page. A filtered or sorted list of `useCollectionData()` left one
  entry per visit. A `data` of `useSanitizedHtml()` held outside its component reads `''` once no component shows that
  text any more.
- Insights, "Module graph": switching "Contracts" or "Pipelines" on or off keeps the pan and zoom you set. Before, every
  such switch moved the graph back to its start; now that happens only when cards or columns are added or removed.
- The editor no longer shows the green "Published" badge for a page whose delivery status it has not read. When reading it
  fails, the head says "Delivery unknown" with the cause and a button to retry, shows no link to the page and asks again
  by itself, without counting as activity of the person. A render failure read before stays shown. A refused read names
  the right that is missing. Before, a failed first read looked like a delivered page until the next save.
- "Mounted collections" in the settings no longer shows a collection as unassigned, with a wrong example address, while
  the pages are loading or after reading them failed. The choice is locked until the pages are there, the field says that
  they are loading or why they are missing, with a retry, and a save meanwhile keeps the stored assignment. A role that
  may not see the pages is told so.
- A media field no longer calls a file "File not found" while the list of files is not answered yet. It says that the file
  is loading.
- The comparison of two versions (a save conflict, the working copy, an older version) names what a link and the SEO area
  hold, instead of "Changed content": the target of a link by its title or address with link text and anchor, each changed
  SEO part under the label of the form, a file by its name and the entry of a relation by its title instead of the id. A
  compared list of blocks, rows or files shows each differing entry, one field per line.
- The media library shows no upload date to a role whose field grant for media leaves out `createdAt`. In 3.0.1 its table
  said "Invalid Date" for every file.
- `renderer-nuxt`: the check that an exported page can hydrate takes the time of its length. Before, 256 KiB of `<script` without an
  end, as a block may put out from a field that keeps raw HTML, kept the server busy for 8 seconds at each export of the page.
- Saving another field no longer changes a text that was never entered in a language. A working copy, a single entry and
  an entry created again send every field, and the form sent `""` for a text stored as `null`. A page then showed nothing
  in place of the default language's text; the settings, which are read without that fallback, showed nothing before as
  well. An unchanged field now goes back as it was stored. The same goes for a working copy applied to a page that changed
  meanwhile or loaded beside a draft, and for a version loaded into the form: `null` and `""` stay what they are there.
- A text typed and deleted again in a block, a repeater row, a link or the texts for search engines leaves the form
  unchanged, as one in a field of the entry does. Before, the form asked for a save.
- An entry whose title is empty in the chosen language is told apart from one that is not translated. List, page tree and
  the editor's heading show the title of the primary language with a badge naming that language, and its tooltip gives
  the cause. Before, list and tree called such an entry untranslated, and the heading showed the other title unmarked.
  The heading of an entry that is not translated has the badge in place of the note "Translation of …".
- The list and the page tree say the same of an untranslated entry: "no path", and a dash for the status. The list called
  the entry a draft, and the tree said its status was not loaded. Below an entry without a title in any language both
  say in words that it has no translation, in the primary language too.
- The admin no longer misses entries where a list it reads in several requests changes meanwhile, such as the files of a
  folder in the warning before a delete. It reads the list again, and where the files of a folder keep changing, the
  warning says that they could not be read.
- `<KestrelRichtext>`, `useLinkHref()` and `KestrelBlockRenderer` show nothing for a stored value that is no text, such as a list in
  place of a rich text, of a link address or of the type of a block. Before, the first two failed, so the block was left out with an
  error, and a type in a list of its own was taken for the type.
- An export that stops because entries kept changing while it read them, or because media files are missing from the
  file storage, says so with what to do; the media items concerned are listed below the message.
- A page that got a new address no longer becomes unreachable on a static host while its render there waits or fails.
  In 3.0.0 and 3.0.1 `redirects.json` redirected the old address as soon as the page was saved, to one without a page,
  although the previous version still lay at the old one.
- A choice field shows a stored value that is not one of its `choices` as a chosen one with a warning triangle, in a select,
  buttons and checkboxes and in the read-only view, and says below the field what is wrong and what to do, before a save too.
  Before, it was not shown, while the save was refused with "Invalid selection." The same goes for a value of another form,
  such as a single text where `multiple` asks for a list. The notice above the form and the refusals of a restore and an import
  name the same cause, in place of `validation.allowedValue`. `validation.invalidSelection` has a new text; new are
  `validation.invalidSelection.fix`, `validation.invalidSelections`, `validation.invalidSelections.fix`,
  `field.choice.unavailable` and `field.choice.unreadable`. The options of `KestrelUiButtonGroup`, `KestrelUiCheckboxGroup`
  and `KestrelUiSelect` take a `mark`, the spoken text of such a triangle (`KestrelUiWarningMark`).
- A choice without any `choices` in a block or a row no longer stops the start: it takes no value but the empty one.
- A single collection with its own view stands without a frame, like the editor of a page: its head is at the height of
  every other view, and its notices stand under the head with the same room. The System tabs do the same: settings,
  redirects and a tab with the block editor, also beside the line about who is shown in lists. In a low window, or at a
  high zoom, the last field stays within reach.
- A save of a single collection, of the settings or of the redirects whose references cannot be indexed, for example on a
  full disk, stores nothing. Before, it answered 500 and had stored the document all the same, while the index kept the
  references from before: a file in use could be deleted, and the next save answered `DANGLING_REF`.
  `references.index:<collection>` runs inside the atomic group of `set<Name>`, `setSettings` and `setRedirects` now, as in
  every other collection. An override of one of them keeps its own order: move the step into the group, behind
  `content.set:<collection>`.
- `kestrel upgrade data` lists stored addresses longer than 255 characters for a project on this layer, and reads every field
  stored as `richtext` for `data/unclean-html`, a `body` as well.
- A text field with `maxLength` no longer cuts a text that is too long. The whole text stays in the field, the counter and
  the field say how far it is over, and a save that sends the field is refused until it fits. The name of a version works
  the same way, the texts of a file above 2,000 characters are named before the save, and the name of a block takes any
  length, as the server does. Characters are counted as the server counts them, an emoji as one. A stored text above
  the limit locks no save that leaves it as it is.
- Admin: the fields in the rows of a repeater are checked before the save like those of a block. Before, the server refused
  them.
- Admin: a number with more decimal places than `decimals` allows is refused at the field, also in a block. A fraction the
  server refuses in a whole-number field is no longer called a missing value.
- Admin: a stored value outside any bound of its field is named when the entry opens, above the editor with a link and at
  the field, in rows too. Before, only lists above their `max` were. It no longer holds up a change to another field.
- Admin: a value outside a bound of its field is a warning until a save is refused for it, and an error from then on. A
  value below its minimum is named once the editor leaves the field, and not while entering it.
- Admin: a value of a field its condition hides is checked before the save, as the server checks it, and named with the
  fields that hide it.
- Admin: a stored choice whose option no longer exists holds up only a save that sends the field.
- Admin: a save refused for a text or a list that is too long names each place with its cause in the notice above the form,
  like every other refused save, instead of in a message at the edge of the window.
- Admin: after a refused save, correcting one field, deleting a row, undo and redo leave the notice above the form and the
  marks of the other fields as they are. Before, the first change took the notice away, and the marks of the other fields
  of the same block with it.
- Admin: an address, an email address or a phone number pasted with line breaks into a link says that they were replaced
  with spaces.
- Admin: the button that saves the name of a version or the text of a file says why it is locked.
- An empty slug field that is not required no longer refuses the save of a block or a row: the server takes the empty text the
  admin writes for it. A required one is a gap, like every other required field.
- What the server refuses in a row is marked in the repeater its answer names, not in the first one of the form: in page
  settings, entries, single collections and settings, also for a row inside a row. A refused part of a link or another
  composed value marks its field, in a block's rows too. Two things wrong at one place are both said, also about a list and
  about its rows. The notice above the form lists the refused places with a link to each, and says beside a place what is
  wrong there where the server does. The link to a list that is refused itself leads to that list, not to a field in its
  rows. Where the form has no field for the place, nothing is marked and the notice names the way to it as far as the form
  knows it; accounts that may manage the system find the path in the server message. `EditFormPort.repeaterField` is
  removed; the actions read the repeaters from `gapSchema` and the marked places from `markedPlaces`.
- A notice above the form that lists places lists them in the order of the form: its fields as arranged, each with its rows, then
  the blocks. It names three and counts the others, also where fields, rows and blocks are refused together, and names a
  fourth instead of counting it. A refused save takes the focus to the first place listed, and every place says what is
  wrong there. A refused publish says "Not published." before them. The notice about content that breaks the rules of its field
  leaves out the places the refusal below it names or counts. The notices about limits and about files and entries that do not exist
  keep the same order, before a save and after it, and the count is that of the places listed.
- Where the server found more errors in an entry than it lists, the notice says how many are not marked in the form,
  and its fix says to correct the marked fields and try again. New texts: `editor.invalidFields.fixAgain*`.
- The question before a page with unsaved changes is taken offline lists the places that stop the save as the notice does, each
  with its cause, and names the way out: in the order of the form, the row and the block included, and also a number that
  cannot be read. Any other reason for a refused save is said there in the words and the colour of the notice, such as a server
  that is not ready yet.
- An address that is taken, lies under a path of the system or starts with a language code is listed like every other refused
  place, with what to do about it: also at the parent page, and for another language, which the list names and opens. The field
  says so of every language that shares the address.
- A refused restore names the entry that has the address or the value, with its link, before what to do about it, in the trash
  and in the result of a job. A translation that stayed in the trash over a taken address says so in the same words and links
  to the entry in the language of the address. Restored entries with empty required fields or with values that are no longer
  available are linked in the same place when another entry was refused.
- A job that restores entries says how many came back with empty required fields, and that these are drafts now where the languages
  do not share the status, and how many with values that are no longer available. The line of the job says it, also beside refused
  entries, and stays until it is closed; before, a restore that brought every entry back ended in a message that all was restored.
  The result links each of them, below the entries that did not come back, and what the restore corrected in the same form. A long
  list scrolls by itself, so what to do about it stays in view. The dialog of a restore from the trash uses the same words and the
  same order; it also links the entries that came back as drafts for want of the right to publish, and then asks nobody to publish.
- The question before a delete on the page of an entry says that the entry has a working copy, as the one in the list does: it comes
  back when the entry is restored, or is deleted too where there is no trash. In an entry with several languages this stands beside
  the button it belongs to, also for a copy of a language that is not shown.
- The question before a delete names the entry where several were chosen and only one of them can go.
- The question before a delete that is refused says how many entries refer to the entry and how many subpages it has, and lists
  them before what to do about them. A screen reader announces the sentence with the number, not the whole list. A delete
  the server refuses after the question lists them in the same place.
- An entry that uses a record is a link only where the account may open it: one that the server refuses or no longer has, and one
  of a collection the account may not read, is named without a link. This holds for every list of uses, also of a file, and in
  each of them, in the question as in the result, "+N more" opens the rest as links; the entries named so far stay in front
  while the names of the rest are read.
- A place that a condition hides, in any field, is named with the fields that hide it, and its link and a refused save lead to
  the one of them that is on screen. Before, only a file or an entry was; for any other field the focus went nowhere. Where none
  can be reached, both go on to the next place listed. The field a refused save leads to instead is highlighted until the focus
  leaves it.
- A field that holds something is framed like every other field in red for an error and in amber for a warning: a media field with a
  file, a choice shown as buttons, pills or checkboxes, yes/no, and the selects of the collection addresses. A field of a type
  this admin does not have is framed as well and shows its error. In a list of files and in a choice that can be sorted the
  frame is around the entry the message is about; the button or the select that adds one has it for a message about the list.
- A field that shows an error or a warning says what to do about it on a line of its own ("Fix:"), as a notice does. A field that
  misses a file and an entry names both.
- A refused redirect rule is listed like every other refused place, with a link to its row and what to do about it. The list of
  rules is read from the answer of the server and from the fields of the redirects instead of being taken as `rules`. The field
  itself says what to do about every reason, under a new key `redirects.reason.*.fix` for each.
- The focus ring of a control as wide as the form, such as the button that adds a row, is no longer cut off at the sides in
  the settings and in the redirects.
- A tooltip opens on a focus the browser shows, such as that of the Tab key, and no longer when a script moves the focus after a
  click, for example to the field a refused save names.
- A block property the server refuses and the type of the block does not have is named as one the form lacks. Before, the
  block was marked, with the advice to correct a field it does not show.
- A refused restore, of a version or from the trash, names the row and the field of a file of a type its field does not take.
- The notice of a write refused for empty required fields lists the fields instead of naming them in one sentence
  (`gaps.emptyList_one` / `gaps.emptyList`), and an empty part of a link or another composed value marks its field in a row too.
- A refused restore of a version names the way into a row by the labels of its fields.
- An entry the trash cannot restore because of a value, a block or a type of file its fields do not take any more says how
  to get it back (`trash.refusal.rules.fix`, `trash.refusal.rules.adminFix`), and a file of a type its field does not take is
  no longer answered with the advice to choose another one there (`trash.refusal.mediaType`).
- A save refused for fields of the page no longer says only that the marked field is invalid: the notice says that nothing
  was saved and lists the fields with a link to each and the text the field shows, in one list with refused rows and blocks,
  also where the editor refuses the save itself (`editor.invalidFields_one` / `_other`).
- A save refused because a file or an entry does not exist any more is an expected refusal, as every other one: the notice
  lists the fields with a link to each and says the same as the field, with one way out. While it stands, the notice about
  missing files and entries leaves these places to it.
- A page whose address is too long for the storage says so in the delivery status, the message after publishing and the system view, instead of the server's raw error text: with the address that failed, the address where static delivery keeps the previous version while no redirect rule covers it, and a button to the address field. A file of the page with a too long name is named as such, not as the address.
- A link address the server refuses in a row is named as that: the sentence says that the address is not allowed and, on a line
  of its own, which ones are, at the link field of the row and at every other link field. The trash says to create an entry
  with such an address again (`trash.refusal.link.fix`), since nobody can loosen that rule.
- A file that only a `json` field shown as `media` without `multiple` holds, and a file or an entry that only a `json` field
  shown as a declared field type holds where the type marks it with `x-kestrel-ref`, can no longer be deleted unnoticed: the
  question before the delete and "Used in" name the entry, for one item and in the bulk action. Stored content counts
  without being saved again: the reference index rebuilds at the first start.
- A field written by its type name alone, `cover: "json"` or `card: "card"` instead of `{ type: "json" }`, counts like
  the object. Before, its schema was missing from the reference index without a warning, so a file only it used could be
  deleted and did not show under missing references; the admin schema failed for such a `body` or `title` field, and
  `kestrel upgrade data` passed over such fields. The index is rebuilt by itself at the first start. It does not restore
  what was deleted meanwhile: `kestrel upgrade data` lists what still points to it as `data/missing-reference` at once,
  the admin's report after the nightly `scanReferences`.
- A file or an entry that only a row of a collection's repeater holds can no longer be deleted unnoticed: the question before the
  delete names the entry as for a field of the entry itself, for one item and in the bulk action, and "Used in" does too.
- The notice about stored content outside the rules of its field counts every place, names the fields whose changes wait
  and how to correct them. It and the refusal of a file of another type lead to the row and the file, not to the whole repeater.
- The editor lists the files and entries an entry or a page names although they do not exist, in its fields, rows and
  blocks, also where a condition hides the field. A link above the form leads to each and marks it. The media field and the
  relation field say so too, and the mark on a file in a list names its cause. A save refused for such a field words a file
  as a file, not as an entry, and names what to do in the field and in the notice.
- A refusal for an empty required field that a condition hides in a block or repeater row names the fields that hide
  it, as it does for a field of the page.
- After a save that kept a working copy or a discard that was refused, the editor no longer says the copy has the same
  content as long as it has not read the stored copy again, also when that read fails.
- In the page builder's preview every button that selects a block has an accessible name: the block's type, its alias
  and its place in the structure ("Gallery, position 2"), in the admin's language. A block without text of its own,
  such as a gallery without alt texts or an empty column layout, had none. The content of a block is no longer read
  as its button's name. The button lies over the block instead of containing it, so the content of the block, with the
  blocks nested in it, stays readable and no button holds another one. The public page is unchanged.
- In the preview a hidden block fades its pictures and videos only; its faded text fell below the contrast of
  WCAG 2.2 AA.
- Number inputs of the admin read the notation of the admin language: `1.234,5` in a German admin is 1234.5, not
  1.2345. After leaving the field it shows the value read, without thousands separators, and a note says how it was
  read where that differs from what was typed. Text that is no number stays in the field with cause and fix and the
  entry cannot be saved; it is no longer dropped. A number that would be stored with other digits is refused instead
  of rounded, also in a JSON field. The focus and crop fields of a media file say where they adjusted a typed number,
  and the range and bounds of a number field are written in the same notation. New admin strings
  `numberInput.unreadable`, `numberInput.tooLarge`, `numberInput.tooPrecise` (each with `.fix`), `numberInput.readAs`,
  `numberInput.rounded`, `numberInput.limited`, `numberInput.limitedRange`, `validation.jsonRounded` and
  `validation.jsonRounded.fix`.
- A JSON field refuses a text that holds the same key twice in one object and names the key, where it used to store
  the last value and drop the others without a word. New texts: `validation.jsonRepeated*`.
- Date fields of the admin keep the day as typed: `29.02.2028` is stored as 29 February, no longer as the 28th, in whatever
  order the parts are typed, and in an English admin a day typed after the month no longer loses its first digit. A date
  that does not exist (`29.02.2027`, `32.01.2028`, `15.13.2028`) or lacks a part stays on screen with cause and fix until
  it is corrected, and the entry cannot be saved, instead of being stored as another day or as none. The year takes four
  digits; `28` is no longer the year 28. A single digit no longer moves on to the next part; a second one, a point, a slash,
  a hyphen, a comma or a space does. A copied date can be pasted; of any other text nothing is taken, and the field says so.
  The same goes for dates with a time, both ends of a period, planned publishing and the restore of a point in time. In a
  date with a time, one that is typed or pasted behind the date goes into the time field. A refused save, and the link to a
  refused date in its notice, put the focus on what is wrong: the first part of the date, or the time. New admin strings
  `datePicker.noSuchDay`, `datePicker.noSuchMonth`, `datePicker.noSuchYear`, `datePicker.longYear`, `datePicker.notPasted`,
  `datePicker.partial` (each with `.fix`), `datePicker.noSuchDay.fixDay`, `datePicker.notPasted.fixTimed` and
  `datePicker.placeholder_day`, `_month`, `_year`.
- A missing or unreadable time is named with cause and fix, in the notice of a refused save with the same statement as at
  the field. New admin strings `timeInput.invalid` (`{text}` is what was typed) and `timeInput.invalid.fix`.
- Rich text stores what was typed: repeated, leading and trailing spaces stay after reopening, and a field that holds
  only empty lines, a space or a line break is no longer stored empty.
- Text pasted into rich text gives the same document as the same text typed: empty lines stay, in a list every line
  becomes an entry. The shortcuts for typing no longer change what is pasted: `**word**` stays as it is. A pasted table
  becomes one paragraph per row with ` | ` between the cells instead of running the words together, and keeps bold,
  italic, underline and strikethrough of its cells. The field says in a note what a paste or a drop lost and why: a
  picture, embedded content, a table or a format it does not offer, such as a heading; the note goes away with the next
  change. A picture pasted alone no longer deletes the selected text. Text copied from the editor as plain text has one
  line per paragraph, without an empty line between them. New text keys `richtext.paste.*`.
- Opening and changing stored rich text no longer removes a table, a picture or other content the editor cannot keep
  without a word. The field says what would go and how much of it, a table opens as one paragraph per row instead of one
  run of words, and the first save or publication that removes such content asks once, also for formats the field does
  not offer, links with a refused address and copies of a block or row that was deleted since. Undoing the change to the
  text brings the stored text back as it was, so the entry counts as unchanged again. The version history keeps the
  cells of a table apart and names the pictures, tables, anchors and formats that went. The admin schema names how many
  versions the server keeps (`revisionsKept`), so that the question promises no version the save removes. New text keys
  `richtext.loss.*`, `ask.removal.*`, `revisions.diffGone` and `revisions.diffCome`.
- An entry whose stored rich text holds something the website does not allow in texts, such as a script or an embedded
  frame, says so when it is opened: above the form with the place, and at the field with what goes. The first save or
  publication that sends such a text asks once, also when only another block or row was changed. A stored alignment, which
  went without a question, is asked for as well; pasted text comes without its alignment. The notice after a save, an import or a restore names what cleaning took
  out of a text in the same words, such as "1 script", and no longer by its tags; for an uploaded file the tags stay. New
  text keys `cleaned.*`, `removal.*` and `corrections.content*`; `richtext.loss.*` and `ask.removal.cause.*` have new ones.
- Where a website no longer has a field of a block or of a row, a slot or a member of a field type, a save asks before
  it removes what is stored there. The entry names every such value with its place above the form, the block, the row or
  the field shows it as text to copy it, with a button that removes it, and every save or publication that deletes one
  asks first. This also goes for values in rows and in slots and for members a link, a date range or the block itself
  does not know, which the server refused with an error before. A block whose type is gone says that a save that sends
  the blocks is not possible while it is there and carries a mark in the structure. In that question, and in the one
  about rich text, more than eight rows that lose the same share one line. A pasted block keeps such values until the
  save asks, a copy of an entry leaves them out and names them, and the comparison of versions does not count them as a
  change. `kestrel upgrade data` names row fields and slots by block and name (`data/block-body`). In `GET
  /api/admin/schema` a collection field stored as `json` carries the JSON Schema the server checks it with (`schema`).
  New text keys `stray.*`, `hint.*`, `copyBox.*`, `duplicate.leftOut` and `ask.removal.cause.*`.
- The notices above the form of an entry keep their list of places low on a phone too: it scrolls, and a fade says that more
  follows.
- Rich text keeps code inside a link, bold and other formats of words, and the code button no longer removes them.
- A workflow step that saves the form first shows no error when the person decides in a question before the save to go
  on editing. `EditorExpose` has `saveBeforeStep`, which tells that answer from a refused save.
- Error, warning and note at a field, a group of fields, a date or time input and the link panel of rich text are the
  same line, with the icon at the same height. The refused address in the link panel has the icon too.
- While an entry saves, the controls of its fields stay in place, locked; only the read-only view hides them.
- A block drag begun before a save no longer changes the content while the save runs.
- The publication state no longer moves when the delivery badge appears after publishing.
- Head and toolbar of the block inspector stay in place while its fields scroll.
- A new entry offers its other languages as missing, and a save changes no size in the language bar.
- A faulty block keeps the error colour in the tree.
- On a phone the preview band is even and focus stays below the standing inspector head.
- In the preview, the note of a hidden block is readable.
- Rich text gets no empty paragraph at the end when it takes focus or a paragraph is opened and left empty.
- The chevron of a multi select stays beside its last entry instead of taking a row of its own.
- The hint for a missing meta description is shown in full.
- System and Insights: every box keeps the same room from the edge, a view an account may not open is the same box
  with a lock everywhere, technical names stand fixed-width without a box, empty cells show a dash, and long ids and
  messages wrap between words or scroll the table sideways. The configuration of a module uses the table of the
  configuration tab; the text connections of the module graph are grouped by contract. The new component
  `KestrelBlockedView` replaces the classes `.record-missing__body` and the plain text of `.system__missing`,
  `.media-page__missing`, `.insights__missing` and `.insights-module__missing`. The classes `insights-config__path`,
  `__nowrap`, `__status` and `__value--wrap` of the module configuration are now those of `insights-config-table`, and
  `events__mono` and `events__run` are gone. Removed text keys: `insights.colVariable`, `insights.colValue`,
  `insights.colType`, `insights.colRequired`, `insights.required`, `insights.optional`, `migrations.durationMs`,
  `users.roleAdmin`, `users.roleEditor`.
- A framed box that stands on a page keeps 8 from the sides and the head. Facts joined by "·" no longer start or end
  a line with it (the new `KestrelUiDotList`); an unknown collection shows the same box as an unknown record.

- Admin: what is typed while the editor reads an entry back, such as after a workflow step or after a version was
  restored, stays in the form as unsaved. It was replaced by the stored values without a word. The question about a
  status that changed meanwhile no longer says that this happened elsewhere, as it may have been the reader's own step.
- Admin: a request the server did not answer reads the same everywhere, as one cause and one fix. For a request that
  changes something, the text says that it is unknown whether the change was saved, and what to look at; accounts that
  may manage the system also see that a proxy answered, and with which status. Such a write is not called failed: the
  text names the object and where to look before trying again, and an upload without an answer is marked "No answer"
  instead of "Upload failed". A refusal by a proxy (403, 429 and any other status below 500) reads as a refusal, a 502
  or 503 as a server that is not available. Requests that change nothing, such as a preview or a check, never say
  that something may have been changed. Where a publish of a working copy or a workflow step had arrived although its
  answer was lost, repeating it says that it is already done. The address field of the example site and of the
  `create-kestrel` template is labelled "Address" instead of "Slug". `ApiError` carries `write`.
- Admin: where loading the saved version from the notice about an entry saved meanwhile fails, the notice stays, names
  the cause and what to do and offers the load again. It vanished without a word before. New texts:
  `editor.storedChangeFailed` and `editor.storedChangeFailed.fix`. Where the entry was deleted meanwhile, the dialog for a deleted entry opens instead.
- Admin: an upload into a media field goes on when another block is chosen or its field leaves the screen, and writes
  the file into the field it was started in, as one undo step. It was aborted without a word before. The block or row
  shows the running or failed upload when it is shown again; where the block or row is deleted meanwhile, a message says
  that the file is in the media library. New text: `field.media.uploadGone.fix`.
- Admin: an upload into a media field that fails or is refused while its field is not on screen is said at once, with the
  file, the field, the cause as the row in the field words it and a button that leads there. Saving or publishing while an
  upload into the form runs says which files the record was stored without, and then where they are once they arrived.
  The block tree marks a block in which an upload runs. A file that arrives while a dialog is open that replaces the
  values is kept, or said to be left out where the field holds another file by then; a row that is removed or changed
  meanwhile no longer passes its upload to another row. Before a new record is saved, the question says that the upload
  is lost. New texts: `field.media.uploadFailedIn`, `field.media.uploadFailedIn.go`, `field.media.uploadBlockGone_one`,
  `field.media.uploadBlockGone_other`, `field.media.uploadRowGone_one`, `field.media.uploadRowGone_other`,
  `field.media.uploadReplaced_one`, `field.media.uploadReplaced_other`, `field.media.uploadReplaced.fix`,
  `field.media.uploadRefused_one`, `field.media.uploadRefused_other`, `field.media.uploadRefused.types`,
  `field.media.uploadRefused.type`, `field.media.uploadRefused.size`,
  `ask.upload.writeText`, `toast.savedWithout_one`, `toast.savedWithout_other`, `toast.savedWithout.fix`,
  `toast.publishedWithout_one`, `toast.publishedWithout_other`, `toast.publishedWithout.fix`,
  `toast.publishedWithout.fixPublish`, `toast.othersKept`, `toast.nowInField_one`, `toast.nowInField_other` and
  `blocks.uploading`.
- Admin: a changed search text or filter clears the selection of a collection list and says so to screen readers. Entries
  that were no longer listed stayed selected before.
- A project with the feature `transfer` and a collection whose name has an underscore, such as `case_studies`, no longer fails at the start.
  The import and export pipelines of such a collection are named without it (`importCreateCaseStudies`,
  `exportCaseStudies`), as the transfer module demands. Two collections whose names are then the same (`top_10` and
  `top10`), or a collection `media_items`, are refused with `preset/derived-name-taken`; rename one of the two.
- Admin: search, bell and account stay on the title line when a title has a second line; a long media path is cut
  short in the bar (the tooltip gives the full path) and no longer makes the bar grow; the message about a missing date
  or time no longer widens its fields; identifiers in the System and Insights tables break between their words; the
  menu with undo and redo is disabled on a phone, as on a wide screen, while there is nothing to choose.
- Admin: the account menu is built like every other menu, with the mark of the chosen language at the end. The classes
  `admin-account__item`, `admin-account__item--danger`, `admin-account__item-icon`, `admin-account__check` and
  `admin-account__sep` are replaced by `ui-menu__item`, `ui-menu__item--danger`, `ui-menu__tick` and `ui-menu__sep`.
- Admin texts: one form of the ellipsis (German with a no-break space, English without a space) and "z. B." with a
  no-break space. A test or override that compares these strings has to follow.
- Admin: in tabular figures comma, point, colon and semicolon have their own width instead of that of a digit, so a
  value such as "1.6 s" no longer looks spaced out. The digits stay equally wide. The two Latin font files of the layer
  changed for this.
- Admin: no address, path, key or id gets a hyphen that is not in it, also in table cards on a phone and in dialog
  titles. The configuration cards of a phone show every key whole.
- Admin: every row menu draws the icons of its actions; a placeholder has one colour, muted in a field that is off;
  a status pill keeps its edge on a selected row; the bar of the selected navigation entry is straight. The options of
  a link are as wide as the link field, every configuration value that opens can be copied, and the preview says that
  it is loading when it takes long and no longer leaves a grey strip beside the page.
- Admin: on a phone the room below a notification has the colour of the page, the automatic redirects are not cut
  into a scroll box of their own, and notices, cards and header lines sit on the lines of their neighbours.
- A tooltip whose text goes away while it is open closes, instead of leaving an empty box, for example under a save
  button that becomes active.
- A message in the corner no longer moves up for a bar that an open dialog covers, so on a phone it stays off the fields
  of the dialog.
- Insights: the notifications and the account stay at the end of the header when the module list did not load or is
  not available. The configuration table and the trigger tables say that they scroll sideways when they do, and the
  header counts and the values of the configuration break between words, not inside them.
- System: user names are shown whole and break after a separator; redirect addresses, and addresses in the titles of
  repeater rows, break after a slash. The automatic redirects stack on a phone and their empty list shows the box of the other lists, the
  "Entry" columns of the two reference tables are equally wide, the list of restore points has no empty space below
  it, and the titles of empty boxes end without a period. The row menu of a user says "Delete" like the other lists.
- Admin: the live preview does not flash white while its page loads, in the dark theme neither, and a reload keeps the
  shown page until the new one is ready. A preview page that never reports ready shows a moment after it has loaded.
  The first size of the preview is not animated.
- A save, a publish, a workflow step or a restore refused because a language would go online without its translated texts
  or without an address says so in the admin's words, with the languages and what to do, where it showed that the address
  cannot be used. Publishing several entries names the empty required places of each entry.
- The report of an import says the same of an entry that would put such a language online: which language, and what to do.
  It said that the server does not accept the value of the address.
- A published page whose languages share address and status can be restored from the trash. The server refused every
  restore of one with a translation, because the other languages would have been online without their texts, and the page
  was lost when its time in the trash was over. It comes back as a draft with its translations; publish it again. The
  restore pipelines of `pages` and of mounted collections pass `&address=slug` to `content.requireRestorable` and
  `content.complete`; add it to both in a restore pipeline of your own. A route with `requireTranslatedFields: false`
  goes without it, and its pages come back live.
- The question before a restore says for each entry whether it comes back live or as a draft, as the server answers it,
  and why: the languages share address and status, or required fields are empty. It names empty required fields with
  their language also where the server foretells no other state. The message after the restore names the
  reason an entry is offline and what to do, and stays until it is closed. New admin strings: `trash.draft.*`,
  `trash.restoreDialog.warnOffline*`, `trash.restoreDialog.warnMixed*`, `trash.restoreDialog.publishFix`,
  `trash.restoreDialog.fillFix` and `trash.restoredOfflineAll`. Changed defaults: `trash.restoredOffline*`.
- A translation that is not ready to go online with an entry that is published says so when it is restored from the trash,
  with what to do: take the entry offline, then restore the translation.
- Admin: the columns of the version list no longer shift with the time of day, the footer of the conflict dialog
  matches the other dialogs, the list of active sessions keeps its distances, "Used in" of a file delete stands on a
  line of its own, the name field and save button of a version match the rest, and the pager of the media picker
  lines up with its tiles.
- Admin: every message box shows a failed load or request the same way: what failed, what to do about it and the error
  id on lines of their own, with a button that copies the id. The dashboard alerts, the warnings of the media picker
  and the delete dialog, the notice of a translation source that did not load and the sign-in page do so too. The
  buttons of a message box sit below its text. A list, tree or panel that did not load offers to try again, in its box
  or, where its head has a reload button, with that one; the failed loads of the dashboard look like its other failures.
- Admin: the boxes that only said that something did not load, in a media field, at the filter by use, at the use of
  a file, at the next steps of a workflow, at the second-factor state and at the search of a list, name the cause or
  the error id too. The sign-in page says that the backend is not reachable only when the server did not answer, and
  otherwise that the session could not be checked. The media picker shows a selection it could not check as a failure
  and says what to press, and a translation source that did not load is a warning instead of a note.
- Admin: the English text of an answer the admin has no wording for, and of an error of the page itself, is no longer
  part of the sentence. Accounts that may manage the system get it behind "Server message", everybody else reads what
  failed and that an administrator can check it. A refusal that names fields reads in the admin's words, by field: a
  schema complaint, a taken address, a reference to a deleted entry; what has no words is treated as above. The page
  that says the start failed and the boot warnings under Insights follow the same rule: without the right to manage the
  system the warnings show only their number. A toast that holds a server message stays until it is closed.
- A toast that says what to do ("Fix: …") stays until it is closed; it left after four seconds, often before it was read.
  One that says the same as an open one takes its place. The toasts about a deletion whose follow-up
  failed and about a crop with missing variants stay as well. Later toasts no longer put out one that stays; a stack
  higher than the screen scrolls.
- Admin: a value the server refuses without a known reason reads "The server does not accept this value." at its field,
  block or row; the notice of the form holds the server's text or whom to ask. An answer the admin has no words for
  keeps its error id, also as a refusal, and shows as an error instead of a warning. A problem of a field the form does
  not have counts as one without words, and a refused restore of a version or from the trash names fields by their
  label and blocks by their name, never by a path.
- Admin: the messages of kestrel's own input check read in the admin's language, so an empty required field says that
  it is required. A refused restore lists what is wrong one thing per line, then what to do, then the server's text and
  the error id. The import report gives accounts that may manage the system the server's text of a field it has no
  words for. The dialog of a refused bulk publish says its summary once.
- Admin: a value a field refuses reads once, at the field, without the validator's second "must be null". A refused
  restore of a version says how to take its content over by hand, and its dialog then only closes. The media trash
  marks a file as failed only where others went through, and says that no file was deleted where none did. A new
  message is announced also while the server's text of the one before is open.
- Admin: a refused restore of a version with an answer the admin has no words for reads as a sentence, a failed delete
  of a file says that deleting failed, and a page that cannot be deleted for its subpages and its assigned collection
  names both.
- Admin: a media text that is too long or carries control characters is refused in the admin's words, with the limit,
  not with the English message of the server.
- Admin: System, "Broken references", the media viewer, the media field, the media picker and the editor's load of a
  working copy name the cause of a failed request where the server gives one, not only what failed.
- Admin: a failed upload has a red icon and neutral words on its tile, as in its row below.
- Admin: the focus ring of a use in the media viewer and in the file details of a phone is shown whole, without a
  sideways scroll. The rows of the list reach 4 px past their text instead of 6 px; the texts stand where they stood.
- Admin: the list of a collection without a `title` field starts with a column that names the entry as the head of its
  editor does, by the first text field, under the label of that field and sortable by it. It showed status and date
  only. The name in every list links to the editor, as in the page tree. The trash names an entry by the same field
  before its slug, a record picker of a relation without `labelField` does too, and says "Untitled" instead of showing
  the id, and the editor of a missing translation names the entry in the primary language. `list-table__untitled` and
  `collection-tree__label--untitled` are now `record-name--untitled`.
- Admin: the page tree and every list have rows and heads of one build. A table head is 33 px high with a checkbox in it
  or without, the actions of a row stand 2 px apart at the right edge in the tree too, names are set in medium weight,
  and paths, folders and times are muted. On a phone the path and state of the tree have the size they have in the
  list, and its actions stand on the line of the name. The new class `ui-table__cell--meta` of `KestrelUiTable` mutes a
  cell and `--ui-table-head` holds the height of the head.
- Admin: the list view of the media library shows its marks beside each other: below 48rem of room it leaves out the
  type column, as it did below 40rem, and the folder of a match stands under the name, so that the name has the width.
- Admin: a long word, path or file name no longer pushes the state and the actions of the rows out of view. Names break
  at a syllable, paths after a slash first, and file names after a separator, in the media trash too; dates, periods and
  dimensions stay on one line. A narrow row has its checkbox, icon and actions on the first line of the name. New in the
  kit: `folds="container"` of `KestrelUiTable` folds by the room of the table instead of the window, the class
  `ui-table__col--name` keeps 8rem for the names until the table folds, and `file` of `KestrelRecordName` breaks a name
  as a file name.
- Admin: where a list has less than 48rem of room, as beside the open menu of a small window, the path of an entry, the
  day it was deleted in the trash and the folder of a file in the media trash stand under the name, so that the list
  does not scroll sideways, and checkbox and actions stand on the first line of the name. `KestrelUiTableScroll` is the
  size container `table-scroll`.
- Admin: the selection bar under a list keeps its padding and gaps at every width. Where its actions do not fit, more of
  them go into the "More actions" menu, the destructive one last, instead of standing closer together; the first action
  stays in the bar, and a bar with one action keeps it.
- Admin: the media library says "Delete" where the lists of entries do: in the selection bar, the menus, the file details
  and the large view. The dialog and the notice go on saying that the files go to the trash; the button of the dialog
  reads "Delete" too, so `media.remove.confirm.trash` takes no `{what}` any more.
- Admin: both trashes have one bar over the table, with their text at the left and "Empty trash" at the right end; it
  stays in place, without the button, while the trash is empty. The new component is `KestrelTrashBar`;
  `KestrelUiHeadingHelp` without its `help` slot shows no help button.
- Admin: a search or filter of the media library without a match looks as in the lists of entries: icon, "No matching
  files" and the words that were looked for, 8 px below the bar. `media.searchEmpty` and `media.typeSearchEmpty.*` take
  them as `{query}`. An empty folder shows its message with a folder icon. The box of an empty list starts at the edge of
  the bar above it.
- Admin: the actions of a file in the media library have the padding and the gap of the toolbar of a block, and
  "Delete" keeps its word in a narrower column.
- Admin: the lines of a wrapped bar stand 8 px apart in the media library, the page preview and the graph of the
  insights, as in the lists. The fields of the sign-in form stand 8 px apart as in the dialogs.
- Admin: an import that is still being planned says that it is being prepared instead of showing no progress. An entry
  whose run ended without a result says that it may have been imported, also in the view of a cancelled import, or,
  when the run completed its links, that those may be missing. An import view that cannot read the state asks less and
  less often, up to every 30 s, and offers to try again.
- Admin: a restore counts the files whose delete has begun in one short warning; their rows say what to do, which is
  to upload them again, not to delete them for good. Files skipped for another reason are named, up to three, in a
  warning that stays until it is dismissed. The report of a cancelled import counts the cancelled entries.
- With reduced motion the admin no longer leaves the tint of a selection behind in the middle cells of a table row:
  an element without a transition of its own gets none, where before it got one of 0.01 ms over every property and
  Chromium kept the old cell ground painted.
- Admin: errors and warnings say what failed and what to do, and only who manages the system reads settings and server
  texts. A refused import or export names the limit that was hit, and the area and line of an entry that is too large.
- Admin: a file whose delete was begun and not finished says so and offers only to delete it, and a bulk restore says
  how many it left out. A purge or a reconcile that stopped early says which files were not tried, where the server says it.
- Admin: the boot warnings of the insights page show their hint as what to do about them, marked as English text.
- Admin: a block field that has a `default` and nothing stored shows the default, as the site does, instead of nothing. This
  also decides which fields a `condition` shows, and a reader without write access sees the default too. Opening the block
  stores nothing.
- A required block prop with a `default` may be missing in a stored page. The block schema and the admin refused it, so
  every page with the block failed to save and to import once the block got such a prop, although the block renders with
  the default. A stored `null` is still refused, the admin marks the field as required as before, and a field in a row
  of a repeater has to be stored. A default that is empty, or a date range without both ends, does not count. The
  conditions of required props read the default of a prop that is not stored, as the editor does. A reader of the
  content API can get a block without a required prop: the default is not in the answer.
- Admin: the block structure, the conflict dialog, the source text beside a translation and the text of unsaved changes
  show the default of a block field that is not stored; the conflict dialog called it empty.
- Admin: a block field with a `default` that was emptied on purpose stays empty when a save is merged with a change stored
  meanwhile. The merge took "empty" and "not stored" for the same, so the default came back unnoticed when the field
  was not stored before; now it is a change like any other, and the conflict dialog asks when both sides changed the
  block. The version history tells the two apart as well: it lists the emptied field and writes "(not stored)" where a
  version does not store it, because the default may have been another one then. The text or the entries of the version
  that does store the field are shown in full beside it.
- Admin: a field of an entry that was emptied stays empty when the entry is opened again. The form filled in the field's
  `default`, the first choice of a required choice, "No" or the `empty` value of the site's own field type, and the next
  save of a single entry or of a working copy stored it. These now fill only a new entry and a new translation. The API
  answers `null` for a field that was added to the content type later as well, so such a field opens empty in existing
  entries, as the site gets it. A version loaded into the editor no longer replaces a field the version does not have.
- Admin: a required field that is stored empty no longer keeps a draft or a working copy from being saved, also where the
  editor emptied it or added a translation; after the save the field says "Required for publishing.". A save that publishes the entry
  or changes a published one is refused and leads to the field (see "Breaking" for the fields this is new for), and so is
  applying a working copy, which went through without a check when the form held no changes. A field component of your own
  gets the text as `gap`.
- Admin: a field with a warning has an amber frame in every field type whose frame turns red on an error, now also a
  slug, a sorted choice, a date, a date range, a time zone, a relation, an internal link, media, a rich text and an
  empty repeater. `KestrelUiRichtext` takes `warning` for it like the other controls.
- Admin: the frame of a slug field with an error or a warning runs around the path prefix and the input; it was drawn
  around a part of the input only.
- Admin: a select without a value shows "Choose…" in grey, also where the field is optional; it showed "—" like a chosen
  value. The choice of a related entry, such as the parent page, shows its placeholder in grey as well, and a time zone
  without a value shows the same text; the text key `field.zone.choose` is gone. `KestrelUiSelect` shows its
  `placeholder` while the option with the empty value is chosen, and that option's label without one.
- Admin: applying a working copy leads to the field that refuses the save before it, such as a text that is too long. The
  save was refused, but the focus stayed on the button.
- Admin: a refused "Publish" from the "More" menu, where it always is on a phone, leads to the field that needs a value.
  The menu took the focus back to its button when it closed; it does so now only when the chosen action did not move it.
- Admin: the version history lists the block aliases only when an alias changed, and names each block with its old and its
  new alias. It listed "Block Aliases" also when one of the versions had stored an empty list, and showed "Changed
  content" for both. A block of another language is named with its language, where the version holds a block with that
  id. The field has a name in the admin language now, unless the site gives it one with `fieldLabels`; the text of unsaved
  changes uses the same name and lists the aliases by block instead of by id.
- Admin: the version history and its differences dialog name the fields a version does not have in a line of their own,
  "Not in this version". They were listed as changed, although a restore or loading the version leaves them as they are.
- Admin: a click on the chosen "Yes" or "No" of a boolean field no longer takes the highlight away while the value stays.
- Admin: after a partial publish the list announced the number beside the dialog that said the same; it now reports
  the total once the dialog closes.
- Admin: publishing or withdrawing a single entry that already has the wanted status reported it as changed and
  moved its date. Nothing is sent now, and a dialog says why.
- Admin: an entry deleted while the list's dialog was open keeps its name and is reported as deleted.
- Admin: when selected entries could not take a workflow step, drafts among them were reported as "already published".
  The note names the entries by their own state.
- Admin: the check of an import said "could not be imported" for entries before anything was imported.
- Preset: the check of event subscriptions knows `delivery.dataStale`, which delivery-static raises for its data
  files. It knows `workflow.missed` too.
- Admin: the dialogs about the session (sign in again, the idle warning and another account signed in) lie above every
  other dialog, menu and notification and take the focus. Over the crop editor, the replace, new folder and upload
  dialogs they opened behind, where nothing could be clicked and a key press could act on the hidden dialog; the idle
  warning was hidden the same way, so a session could end unnoticed and take unsaved input with it.
- Admin: the calendar of a date field in a dialog, such as the one for scheduling, opens in front of the dialog instead
  of behind it.
- A failed first read of the running imports and exports no longer hides them until the next navigation: the admin
  asks again with a growing delay, stops after 401 or 403 and asks nothing while the tab is hidden. A job that three
  reads in a row could not confirm is no longer shown as running, and the notice has a row of its own below the page
  instead of lying over controls. While a selection bar is up, the notice neither appears nor disappears by itself.
- The calendar of a date field opens above a dialog that holds the field, such as the one that plans a publication,
  instead of behind it.
- A failed render or withdrawal names in the editor's status what visitors see and what to do, and the status follows
  one outside change once. A withdrawal or deletion whose failure the server reports says that the page is still online
  only where the page was online before; a delete the file store refuses is not reported.
- An answer that arrives late no longer overwrites newer state: a transfer import that was discarded or replaced by
  another one does not come back, and insights of the previous account are not shown after a change of account.
- A transfer upload that was left or discarded is no longer followed, and one started after it is. A check started
  just before leaving the page is followed on return.
- A late status of a cancelled export no longer replaces the export started after it.
- The messages and the unread count of the previous account are cleared on sign-out and on a change of account.
- A schema load or refresh started for the previous account no longer answers for the next one.
- When another account signs in in the same browser, the admin writes nothing more from a page of the first one:
  every request that changes something, uploads included, is refused without being sent, and so is one for which the
  server cannot say who is signed in. A dialog names the new account and says that a reload loses whatever is not saved
  on the page; it lists the local backup that was kept, what would be lost or aborted, with readable text to copy, and
  replaces an older backup only on request. The page is loaded again only when the person asks for it.
- Admin: every request of a signed-in page names the account the page was loaded for in the header
  `x-kestrel-account`. A backend that finds another account in the session answers 409 with the reason `otherAccount`
  instead of running the request, so a tab that never heard of the other sign-in writes and reads nothing under it and
  its background checks no longer extend that session. The admin shows the dialog of another account, and beside it only
  what of a run over several entries went through. A refusal that the server's own answer does not explain sends the
  request once more. A backend without this check behaves as before. A proxy in front of the backend has to pass the header.
- Copied blocks, the last media folder and the followed transfer import are kept per account. Toasts, the search, the
  notifications and the failed-event count of the previous account are emptied.
- In the media library, a folder opened by keyboard before the first file list and failing to load leaves the focus in
  the library.
- Moving or removing an entry no longer leaves the focus on a delete button, where the next press of Enter removed an
  entry without a warning. A move arrow at the end of its list stays focusable as `aria-disabled` instead of `disabled`
  (repeater rows, chips of a multiple choice, the block inspector); a repeater announces "Row {n} is the last"
  (`field.repeater.first_row`, `field.repeater.last_row`). After a removal the focus goes to the header of the next
  entry, or the one before it, or the add button.
- A value that changes while an entry of a sortable list or a block in the structure is lifted or dragged, as by undo,
  ends the move. Dropping it moved another entry, and an entry the change had brought back stayed hidden until the
  drop.
- Adding, inserting, duplicating, moving, deleting and restoring a repeater row are each an undo step of their own.
  Done right after typing, the action and the typed text were one step: undoing a duplicate also removed the text, and
  redo after a delete did not bring it back.
- Undo and redo keep the keyboard focus in the repeater: a moved row keeps it on the same control, and after a row
  disappears it goes to the row in its place.
- The conflict dialog shows an apostrophe stored as `&#39;` in rich text as an apostrophe.
- When a dropped empty folder cannot be created, the other dropped folders and files are still added and the message
  names the folder that failed, instead of the whole drop being given up.
- Under System, Images, the failed variants stack into one card each on a phone instead of a table that scrolls
  sideways and hides the file and the time.
- In the media library, the error id of a failed move, rename, new folder, or of a failed save of texts, provenance or
  framing has a copy button.
- The sentence that a request did not reach the server ends with a full stop when its error id stands apart from it,
  as on an upload tile and in the upload panel.
- A role that may only read sees JSON values as focusable, copyable read-only text instead of a disabled box; links offer to open their target and show link text and anchor; a single file and every file of a list can be focused and are named after their field, a list also showing size and dimensions; a date and time is one value instead of parts to step through, and no calendar or time-list button is shown. A read-only text field whose value does not fit ends it with an ellipsis and offers the whole value on hover and focus. The parts of a date field are named in the language of the admin. A required time zone that is missing shows as empty without asking to choose one, and a number is written as it is entered. `docs/field-types.md` shows how a field type of your own uses `useViewOnly()`.
- A build of an app that extends the layer no longer warns `[unimport] failed to resolve …#kestrel-core…, skip scanning`; the generated types and auto-imports are unchanged.
- The admin's delete dialog decides from what the server says it would refuse, instead of blocking every referenced
  entry: a collection whose delete runs no guard keeps its delete button and warns of the links that will break, a
  page with child pages or a mounted collection is told why it cannot be deleted before anything is sent, also when the
  navigation links the mount page, and each blocked entry of a selection is listed with its own reasons. A selection is
  deleted without the blocked entries, in the order of what each entry waits for. Files of the media library follow the
  same answer, and their delete cannot be confirmed while their use is still being checked. The dialog names the pages by title and asks for up to 200 entries in one request.
- Deleting many nested entries sends the deletes in the order the reference check gives instead of trying until they go through; an incomplete check promises no number; refusing to delete one translation because entries are published below it is worded as a warning instead of showing the server text; rich text titles show as words in the slug hints.
- A dialog that shrank after one of its buttons was pressed centres again once the button is released, and resizing the window during a press no longer moves the button away.
- A title field written as rich text is read as words in the list, the tree, the search, the trash and wherever a record is named, and stays the record's title.
- Deleting entries of a collection together with entries that refer to them works in any order of selection: the referring ones are deleted first, and the preview counts only what will really be deleted. The translation dialog of a record limits its refusal to deleting all languages, disables that button, and speaks of an entry in every collection.
- The footer buttons of a dialog stay where they were pressed when an error or a further step appears in it; a centred dialog grows and shrinks upwards from then on.
- Focus on a record header action moves to the More menu when the window shrinks to the phone header, instead of falling to the page.
- A title field written as rich text no longer shows its HTML tags in the SEO preview, the meta title placeholder or the public page title.
- In a narrow list row, such as in the delete dialogs on a phone, a detail like a file count stays beside the name while it fits, and the thumbnail or folder icon lines up with the name.
- Emptying a collection trash that holds one entry speaks of it in the singular instead of announcing "All 1 entries".
- The delete dialog of a collection states what happens: with some of the selected entries still referenced it counts only the others, and an unchecked reference lookup no longer announces broken links for entries the server refuses to delete.
- A routed collection without a workflow definition whose `collectionsUi` declares another live state than `published`
  was not delivered at all, in neither state: `presetModuleConfig()` left delivery at `published`, which the site route
  held back. Delivery now takes the declared state, and the entries in it appear with the first start of the new build.
- `presetModuleConfig()` no longer throws for collections with different status fields when
  `overrides["@michaelthielemann/kestrel-revisions-default"]` sets both `statusField` and `liveStatuses`, as its error
  message recommends. With only one of the two set, the message names the missing one.
- With working copies, the record editor follows the entry's status without a reload. Taking an entry offline saves
  unsaved input into the working copy, writes the status alone and keeps the copy; a draft offers to load or discard
  it, and only a save of a loaded copy takes it up. A change another person made switches the kind of saving once the
  editor reads it, and deleting or confirming a translation is no longer refused while a copy exists.
- The System bar no longer draws its actions over the section tabs, which looked like an ellipsis beside "Other
  sections". It reserves the width the actions can take with the strings of the admin language, so the same sections
  stay in the row in every section, save state and with a colleague present. The name of a selected section in the menu
  is no longer cut off while the bar has room for it, also on narrow windows where no section fits in the row, and
  its underline sits on the line of the other sections. A System bar too narrow for the title, the menu and the actions
  in one row takes separate rows, as on a phone.
- The editor header of a new entry no longer says it is saved after the first save was refused; it stays on unsaved.
  Admin string `editorStatus.detail.neverSaved`.
- The warning toast of a save that was refused, such as a body that is too large, no longer stays next to the field messages of
  the next save that is stopped at a field; like the error toast of a failed save, it goes down when the next save starts.
- A refused save whose answer names a field only in `details.problems` (`$.title`, `/title`), as the schema check of the content
  module answers an update that sets a required field to `null`, marks that field in the form with the field's message, as it does
  for `details.fields`. The schema message `matches none of the n anyOf schemas` reads as an invalid format. A problem on `$.title.<locale>` marks the field when it
  is on the locale being edited; one on another locale is named with its field and language in the notice above the form.
- The keyboard focus ring of a filled primary or danger button sits on a two-pixel gap in the surface colour, so the ring
  contrasts with the page and the gap contrasts with the fill, in the light and the dark theme.
- The text area of a localized JSON field carries the `lang` of the edited locale, like the other text inputs; a field shared by
  all locales has none.
- System → Events: retrying a failed delivery whose abandoned run is still going shows a warning that the run has not ended yet,
  instead of a failure with an error id. The refusal comes from `events-queue` (`RUN_ALIVE`, 409); the admin does not repeat
  the check.
- Saving an entry that was published or taken back elsewhere since it was opened no longer carries the new status
  over unasked: the conflict dialog says it was published ("saving puts your changes live at once") or taken back
  meanwhile, and names what each status does after saving (stays live, takes the entry offline, goes live, stays
  offline). A publish whose entry was saved elsewhere meanwhile in the same language lists the fields stored
  meanwhile that would go live with it and asks the same way, instead of publishing changes the person has not
  seen; keeping on editing from that dialog puts the previous status back. After "Keep editing" in any conflict
  dialog the header no longer reads "Saved": it reads "Older version", and the notice above the form offers to
  load the stored version. `planRebase` returns a `status` (`StatusConflict`) with an overlap, the editor exposes
  `behind`, and `KestrelEditorStatus` and `KestrelRecordHeaderActions` take a `behind` prop. New admin component
  `KestrelEditorConflictStatus` and strings `editor.conflictStatusPublishedBody`,
  `editor.conflictStatusUnpublishedBody`, `editor.conflictStatusChangedBody`, `editor.conflictPublishUnseenBody`,
  `editor.conflictUnseenBlocks`, `editor.conflictStatusStored`, `editor.conflictStatusLoaded`,
  `editor.conflictStatusChoose`, `editor.conflictStatusStaysLive`, `editor.conflictStatusGoesLive`,
  `editor.conflictStatusGoesOffline`, `editor.conflictStatusStaysOffline`, `editor.storedChangeOlder`,
  `editorStatus.word.behind` and `editorStatus.detail.behind`.
- After a save that the events queue delivers later, the header shows the delivery as waiting until the delivery
  entry of the edited language was written after that save. It used to stop waiting as soon as the entry differed
  from the one loaded when the editor opened, so a delivery started elsewhere meanwhile (such as a publish that
  came with a conflict) left a stale "Live" next to a page just taken offline. `EditFormPort.trackDelivery` takes
  the `updatedAt` of the save instead of the earlier entry, and `EditFormPort.deliveryEntry` is removed. The header
  no longer reads "Unknown" for the delivery: a page without a delivery entry yet reads "Delivery pending" in a
  neutral lamp when its stored status is live and as not live otherwise, a delivery status that could not be loaded
  shows no lamp, and a failed reload keeps the entries known before. A save that answers no `updatedAt` is followed
  without any entry counting as written after it, so the lamp stays waiting until the follow gives up;
  `trackDelivery` takes `null` for it. New string `editorStatus.delivery.firstPending`;
  `editorStatus.word.unknown` is removed.
- A publish or unpublish in the editor that fails (a field the save refuses, a server that does not answer) puts
  the status back in the form. Until now the form kept the new status as an unsaved change while the header showed
  the old one, so the next "Save" published or took the entry offline unasked. The notice above the form now leads
  with what failed and whether the entry is still live ("Not taken back – the entry is still live."), followed by
  the reason and its error id, and no toast repeats it. A status change no longer
  leaves an undo entry, so undo and redo cannot stage it again. The admin client API gains the optional `writeField` on `EditFormPort` and `previousStatus` on the input
  of `setStatus`, the step `form.restoreStatus`, and the strings `editor.publishFailedLead`,
  `editor.unpublishFailedLead` and `editor.statusFailedLead`.
- A working copy that could not be published says why, as a refused publish of the entry does: empty required fields
  are named and marked, a missing right is named, and without an answer from the server the result is called unknown.
  A copy that was published or discarded meanwhile is called gone, and the editor shows the current state. A working
  copy that could not be discarded says so in its dialog; without an answer the result is called unknown and discarding
  again is safe, and with an expired session the editor shows the sign-in notice.
- After publishing or discarding a working copy the editor shows the new state even when the entry cannot be read
  again. Where it cannot, such as after a refusal of a copy changed meanwhile, the notice says that the view is old and
  offers "Reload page" until a later read succeeds. Discarding also takes input that is no value yet off the screen.
- A publish or save the form refuses says what did not happen and names the fields. The way out of a failed publish or
  discard stands on its own "Solution:" line.
- The head of the record editor no longer cuts a record's title short while it still has actions to fold away: the
  title keeps up to 16rem, and the note naming the source of a translation gives way before it. A page whose first
  delivery is still owed reads "Delivery pending".
- Admin texts, for a project that overrides them: `editor.notSaved`, `editor.invalidFields_one` / `_other`,
  `editor.invalidFields.fix`, `editor.reloadPage` and the `workingCopy.*` keys of these notices are new.
- An unexpected error while retrying failed events under System → Events, or while saving the framing of an
  image, is reported like every other admin action: retrying one event toasts "Retry failed. Unexpected error.",
  and retrying all of them shows the failure, unexpected or not, inside the confirmation instead of a toast. The
  report names an error id the browser console logs the error under, instead of pointing to the console:
  `runAction` adds `errorId` to the `meta` of an unexpected throw, `toastUnexpected` takes an optional lead that
  names the action, and the new `unexpectedText` returns the same text for a dialog to show. Toasts stand above
  the pagination row and the bulk bar of a list at the bottom of the screen, at every width, and on a narrow screen
  above the footer of a dialog too, measured again when a dialog opens or closes, instead of covering their buttons. Retrying all failed events is confirmed with a primary button, not a
  destructive one.
- The boot check of the public reads takes a workflow filter given twice in a step argument by its last entry, as
  `content-default` and `site-default` filter on it. A read such as `content.list:news?status=published&status=draft`
  that serves drafts is now reported; the reverse order still passes.
- The block extractor reads `<script setup>` with the Vue SFC parser instead of a regular expression. A comment or
  string that contains a script tag and several script blocks no longer mislead it, parse errors report line and
  column within the whole file, and a malformed script block (two `<script setup>` blocks, an unclosed one, `<script
  setup src>`) or any other SFC syntax error now fails with the parser's message, as the Vue build already does. A
  block file with an unclosed `<script setup>` that the old extractor accepted is now rejected.
- A required repeater without rows that failed a save shows the same field error as every other field (icon, small text),
  draws its empty box in the error colour and sets its label and required star in the shared label style. A request
  that is too large to save shows as a warning in the notice and the toast, since the editor can fix it. The admin
  words the bare answer `required` of the content store in the admin language, and a file name in a toast moves to
  the next line as a whole instead of breaking at its own hyphen. The "add media" button of an invalid media field uses
  the shared invalid frame and shows the focus ring on every focus.
- The scrolling tab list shows the selected tab completely: it scrolls into view when the tab changes and on load
  (without animation under `prefers-reduced-motion`), and the neighbouring tabs fade out beside the scroll buttons
  instead of being cut off.
- An entry without a title reads "Untitled" ("Ohne Titel") in the page tree, the list, the SEO preview, the editor
  heading and the reference lists; the tree no longer shows the entry's id.
- The list footer counts the search hits while a search is active ("Page 1 of 1 · 2 matches") instead of the
  entries of the whole collection.
- The status column of the page tree is headed "Live" when it shows whether a page is published and with the list's
  workflow word when it shows the workflow state.
- Counts in admin messages use a singular and a plural form in German and English ("1 Datei gelöscht", "3 Dateien
  gelöscht") instead of endings in brackets such as "file(s)".
- A loading plain or icon button dims text placed directly in its slot, and the focus ring of a loading filled button
  is drawn inside the button, so a dialog footer cannot cut it off.
- The block preview keeps the selection and focus frames of a block at their full width when the preview scales the
  page down, so the two states stay apart at any zoom.
- The block picker's details popover names the content areas of a block and the type of each field in plain words,
  in German and English, and no longer shows the source file of the block.
- A save the editor refuses because of a field or a block is reported once above the form and once at the field or
  block, without a toast beside them: the toast covered fields on a phone. A failure with no field to blame (a server
  error with its error id, a body too large, a lost connection) keeps the toast that points to the notice. After the
  refusal the editor scrolls to the field only when it is not in view, so the notice stays readable on a phone. The
  "Jump to the first block with problems" button shows only while it would move to another block. The parent path in
  front of a slug is cut at its start with an ellipsis when it does not fit, so the segment next to the page stays
  readable, and shows the whole path in a tooltip. A slug note (an address that is not reachable, or that uses the part
  of an unpublished page) takes the whole row instead of the slug's share of it. The notice of a server error offers its
  error id to copy, and a required media field refused by a save shows its button in the error colour, with the focus
  ring when the editor moves the focus there.
- Relation and internal link fields share the record list of a collection: all fields that list the same collection
  in the same content locale use one running load, or one that finished less than 30 seconds ago, instead of each
  paging through up to 2000 records of their own. The shared list keeps only each record's id, label field and workflow
  status field. Every change the admin sends (any request other than `GET`, except background requests such as the
  presence touches) and every change of the signed-in user discards the shared lists, so a field opened after a record was created, renamed or deleted shows the current state.
  A system page with eight internal links to one collection loads its list once per locale instead of eight times.
- A public page no longer prefetches the admin. The admin layer's build marks every client chunk and stylesheet that
  no public entry point reaches with `prefetch: false` in the build manifest: the admin pages, the project's own pages
  under `/admin` included, the admin layout and middleware, a field component a project registers, and the shared
  chunks only these load. Prefetch between public chunks stays. A published page of the playground prefetches nothing
  instead of 23 files (about 350 KB, 106 KB gzip), in server-rendered and statically exported HTML alike; the admin
  loads its chunks when it is opened, as before.
- A field component registered with `registerFieldComponent()` from a Nuxt plugin no longer pulls the admin into the
  public site. `utils/field-registry.ts` imports no component; the built-in field components are imported only by the
  admin's field renderer (`utils/field-components/builtin.ts`), which takes a registered component before the built-in
  one, so replacing a built-in type keeps working. With a registered type, the playground's public entry shrinks from
  986 KB / 325 KB gzip to 250 KB / 95 KB gzip of JavaScript, loads no admin stylesheet, and its server entry renders no
  admin component and no reka-ui.
- The admin words a refused path from the codes kestrel sends instead of from the English text of its answer, so a
  page above that has no slug in the language no longer shows the server sentence at the parent field. The codes
  `taken`, `reserved`, `locale`, `parentWithoutSlug` and `parentMissing` of a path field error and of the path
  preview's `reasonDetail` have a sentence each (a page above is never named, since it may be any ancestor); a code the
  admin does not know reads as a general sentence and never as the server text. Only the slug and parent fields are
  read. An error of the parent field without a reason reads "This parent page cannot be chosen here." The slug note
  stays quiet about a page above once the parent field shows a sentence from a code.
- A single-choice field in a field row gets room for its longest choice, at most half the row, in the editor and in
  view-only alike, so a status such as "Veröffentlicht" is no longer cut short next to the slug. A longer label ends
  in an ellipsis and the select carries the full label as its title. A single choice in view-only now shows as a chip,
  as a multiple choice does, instead of a read-only text box.
- At phone width the page editor no longer starts loading the preview frame before it knows the viewport is a phone,
  so a closed preview causes no aborted `_preview` request.
- Sites that resolve dompurify 3.5 type-check again: the browser sanitizer handles a missing fragment, which
  the newer typings allow, by returning an empty string.
- The amber dot of the editor status (unsaved, saving, waiting for delivery) uses the warning text colour, so it
  keeps a contrast of 3:1 against the light page background.
- After a focus or crop of an image on the edited page is saved, the page editor's preview reloads once the image's
  variants are rendered, so it no longer shows the old crop until a manual reload. Nothing reloads while variants are
  still pending, and saving the framing of an image the page does not use leaves the preview alone.

- The page editor no longer slows down with every editor visit: the language cookie of the admin leaked a listener and a
  watcher per call outside a component (route middleware, schema and auth composables), which added up over a
  session. In a collection with block aliases, typing in a block now takes one undo step per burst instead of two
  full snapshots per keystroke, and typing text and deleting it again no longer marks the record as unsaved. The live
  preview updates 300 ms after the last keystroke and at least once a second while typing goes on (it was 150 ms
  after every change).

- In the page preview, a block with the keyboard focus draws a dashed inner ring apart from the solid selection outline, and only the innermost hovered block shows the hover outline.

- Highlighted entries of the kit menu and the account menu draw a keyboard focus ring, and "Change password" has its own lock icon.

- The account menu opens above the navigation rail on a phone with the rail open instead of behind it.

- A block category without a declared label shows its humanized name in the block picker instead of the raw tag, the
  collapsed and expanded sidebar carry the full collection name as a tooltip, and the `redirects` and `settings`
  collections without a UI entry are labelled in German and English instead of by their name.

- The Insights texts read "1 module", "1 boot warning", "1 variable", "1 step" and "1 error code" (German "1 Modul",
  "1 Boot-Warnung", "1 Variable", "1 Step", "1 Fehlercode") and the plural for any other number, instead of
  "module(s)" and "Modul(e)".
- Long JSON values in the Insights configuration table break only after a comma, colon, slash or dot instead of one
  character per line or in the middle of a name, and keep a minimum width so the table scrolls sideways at narrow
  screens.
- An upload that a proxy in front of the server refused, such as with a 413, no longer says "keine Antwort" in the upload row;
  it says that the request did not reach the server or was refused in front of it, since the proxy did answer.
- The content list at narrow screens shows the path, status and change date as a second line under the title instead of
  separate columns, so the table no longer scrolls sideways and the status stays whole.
- The media viewer marks the preview link of a file that is no image with the external-link icon, shows the hint under
  the alt text only for images, and scales the preview of an SVG file to the preview area.
- The footer of the media picker wraps at narrow widths: the selection count takes its own line and the confirm button
  keeps its whole label instead of being cut off.
- The admin names a content item "Entry" (German "Eintrag") everywhere, where it called it a record, a document or a
  data set, and the last part of an address "URL segment" ("Adressteil") where it said slug, and the whole address "Address" ("Adresse"); the quarantine notice speaks of the collection's
  definition instead of its schema. The block tree adds to the default slot as "Add block" instead of naming the slot,
  and the version history shows the status by its label instead of the stored value.
- The report of broken references and links names the document by its collection and title instead of its ID, a single
  document by its collection alone (no `#Singleton`), the field by the label the editor shows (down to the block and
  its field), the missing target and the problem of a link in words in place of a raw pair such as `pages/gone-1` or an
  HTTP code, and scrolls sideways on a phone. A record without a title reads as "Untitled" in every list of referring
  records, which show "Collection · Title", and a collection without a label by its spelled-out name. The system tab
  reads "Defekte Verweise" in German, like its heading.
- The editor status of a page whose re-render failed no longer quotes the stored error text in its detail, which was the
  server's English text in every admin language; it names the run or request id the error carries as the support
  reference, as a failed publish does.
- A failed delete or bulk status change in the editor and in the list names the record by its title in quotes instead of its
  ID, and shows the failure once: inline in the delete dialog when nothing was deleted (as a warning, with only "Close",
  when the server refused it with a 4xx answer), as a toast when only some records were, with how many went through.
  Failures of a bulk status change that share a reason are one toast. A record that other records refer to opens the
  refused view in the editor as it does in the list, and an unresolved refusal reads as the number of referring
  entries. Toasts have a warning tone for an expected refusal.
- An error of the admin that the server answered with a 401, 403, 404, 413, 415 or 429 and that carries no known
  reason reads as a sentence of the interface in the editor's language ("You do not have permission for this.")
  instead of the English text of the server, and a bare status phrase such as "Bad Request" is left out.
- Error texts in the admin no longer show the HTTP status. A refusal the server answered with a 4xx status reads as
  its message without an error ID; any other failure keeps the error ID as the reference for support, and a 5xx answer
  no longer adds the English text of the server to the sentence of the interface, so a media library that fails to
  load reads as "The media library could not be loaded (error ID …)". A taken file or folder name on a rename, move
  or new folder reads as a sentence of the interface and shows as a warning, and the upload row names the error ID
  once, on its copy button.

- The username fields of the admin sign-in page and of the new-user and edit-user dialogs no longer let a phone
  capitalize, autocorrect or spell-check what is typed (`autocapitalize="none"`, `autocorrect="off"`,
  `spellcheck="false"`), so a lower-case name is sent as typed.
- The public layer's `asset-404` middleware no longer answers `/__nuxt_island/…` payloads and `/.well-known/…` with an
  empty 404, and it takes the build assets from `app.baseURL` and `app.buildAssetsDir` instead of a fixed `/_nuxt`.
- The SEO tab reads the site description again each time it opens instead of keeping the first answer for the whole
  admin session, so the search preview and the description placeholder follow a changed site description. A failed
  request is no longer remembered as an empty description; the next open or locale change loads it again. While the
  description loads, the search preview keeps its height and does not claim that the page has no meta description; after
  a failed load it says that the website description could not be loaded and the preview is incomplete.
- The crop frame no longer captures keys pressed with Ctrl, Cmd or Alt: browser zoom and Alt/Cmd with an arrow key
  for history navigation work while the frame has focus, and the crop stays unchanged. Arrows, Shift with arrows, plus
  and minus without a modifier work as before.
- The filter fields on the Insights pages (modules, pipelines, configuration) carry an accessible name of their own
  instead of relying on the placeholder, and the configuration's hit counter is a status region, so a screen reader
  announces how many variables remain after a filter change.
- `upgrade`: `kestrel upgrade fix` rewrites a `package.json` script automatically when its name contains a colon, such
  as `upgrade:check`; before, such a script was left for manual editing.
- The README names Node 22.18 as the minimum, the same as `engines.node` and the deployment guide; it said 22.13.
- Documentation corrected where it contradicted the code: `GET /api/admin/schema` needs a signed-in session, which the
  admin sends as its session cookie, and the admin's upload transport authenticates the same way; `useSchema().refresh()` keeps the
  schema in use until the new answer arrives; the features of the admin schema fixture are the playground's. The
  Lockfile section of `docs/testing.md` no longer states a release-time lockfile state or a failing install.
- The public site's default layout marks the second level of the navigation: a child link carries `aria-current="page"` on
  its own page, and its parent link carries `aria-current="true"` while a child is the current page, so a visitor on a
  subpage sees and hears where they are. The stylesheet colours every `.site__nav a[aria-current]` in the accent colour
  and sets only the current page in bold. The navigation links get a vertical padding of `0.2rem` that moves nothing
  and brings their target height to at least 24 px. A project with its own layout keeps what it has.
- Links in the public site's running text were told apart from the text by colour alone, and in the dark scheme the
  accent colour reaches only 2.03:1 against the text. The layer's link reset, its hover underline and its focus ring are now `:where(.site) a…`, so every rule
  of a block wins over it regardless of the order of the stylesheets; before, the reset had the specificity of
  `.block-prose a` and of any single-class rule with a colour, which made the skip link and the hero button show the
  text colour instead of `--color-on-accent`. The skip link and the hero call to action now show `--color-on-accent`
  on the accent colour (4.55:1 light, 7.61:1 dark). `Prose.vue` in the `create-kestrel` template and the playground
  underlines its links; an existing project adds `text-decoration: underline;` to the `a` rule in its own `Prose.vue`.
  The call to action of the template `Hero.vue` rings its focus in `--color-primary`. Its old rule
  (`outline: 2px solid currentcolor`) was always overridden by the layer's ring and now wins, which would draw a white
  ring on a white page; an existing project changes `currentcolor` to `var(--color-primary)` in the
  `&__cta:focus-visible` rule of its own `Hero.vue`.
  A rule of your own that the reset used to override can now win: any single-class selector, and element selectors
  such as `p a` or `nav a` (also for header and footer links); a bare `a { … }` keeps the specificity of the reset, so
  the order of the stylesheets decides. See "Mark links in running text yourself" in the consuming guide.
- `scripts/isolation-diff.mjs` no longer reports success when it measured less than it claims: its overlay targets follow
  the current admin (user menu and dialog under System, the new-folder dialog in the media library), an overlay that does
  not open or a view that cannot be measured ends the run with exit code 1, and a sign-in that stays on the login page ends
  it with exit code 2. The invisible focus guards of the overlay library are no longer counted as unscoped elements.
- `KestrelUiButton` hands the focus back when it stops loading. A focused button that is disabled while it loads used to
  leave the focus on the page, so a keyboard or screen reader user lost their place; a focus the user moved elsewhere
  meanwhile stays where it is.
- The account menu shows one separator, not two in a row, between the theme entry and the account collections when the
  signed-in account cannot change its password.
- The insights module page shows the same notice as the other gated admin pages when the account has no insights
  capability, instead of a red load error, and sends no manifest request.
- The recovery codes shown after a sign-in no longer appear inside the admin frame with its sidebar, and leaving
  the page before "I have stored these codes" is ticked (navigation, back button, closing the tab) asks first, because
  the codes are shown only once.
- The sign-in page moves focus to the heading of the new step when it changes to the second factor, the setup, the
  enrollment code or the recovery codes, and back to the sign-in form on cancel, so screen reader and keyboard users
  notice the change.
- Duplicating a block no longer gives the copy, or its child blocks, the alias of the original, so the alias search does
  not list two blocks of the same name; a message names the aliases left out. A block pasted from the clipboard keeps its
  alias unless the page already has it, in which case the paste message names the alias that was left out. New messages:
  `blocks.aliasQuote`, `blocks.aliasNotCopied`, `blocks.aliasNotPastedTaken`, `blocks.aliasNotPastedOff` (de and en).
- Collection, block and tab labels in the admin appear as the project writes them. The admin no longer capitalizes
  every word, so `Termine und Veranstaltungen` is no longer shown as `Termine Und Veranstaltungen` and a new record
  reads `Termin anlegen`. A label that is not defined shows the humanized name (`blog_posts` reads `Blog posts`). A
  label written in lowercase stays lowercase. The dashboard tiles follow a language switch without leaving the page.
- System → References opens the document that holds a broken reference or link: an entry of any collection opens in its
  own editor (with its language when it has one), and `settings`, `redirects` and other single documents open in
  their editor or System tab, no longer the page editor. The delete dialogs for media and collections link a
  source that is a single document the same way.
- The "New folder" dialog of the media library opens without the message of an earlier failed action, such as a rename or a
  move that did not go through, and without the message of its own earlier failed attempt. A failure of the folder
  creation still shows its own message in the dialog until the name is edited. The dialog puts the focus in the name
  field when it opens, as the other single-field dialogs do.
- Enter in a text field of a form inside a `KestrelUiDialog` now submits that form. Before, the dialog blocked Enter in
  every text field, so Enter, and a password manager that presses it, did nothing in the Reauth, Change password, New
  user and Edit user dialogs. A field outside a form, and a field whose own `keydown` handler already prevented Enter,
  stay blocked as before. Enter fires the form's `submit` event, so a `@submit` handler of your own and the browser's
  validation run, and the dialog cancels the event's native default, so a form without `@submit.prevent` never
  navigates on Enter. The four dialogs ignore a second Enter while their request runs, and their footer button is a submit button bound to the form, so a password manager
  sees the form being sent.
  A taken username (New user, Edit user) and a wrong current password (Change password) or confirmation password
  (Reauth) now show in the catalogue wording on the field that caused them, without the HTTP status and error id, and
  focus moves to that field; the new key `account.password.currentWrong` carries the Change password text. The Reauth
  dialog starts with focus in the password field.
- The New user and Edit user dialogs no longer offer `admin` and `editor` as fixed roles, and Edit user has no free-text
  role field: a project with roles such as `reviewer` can assign them, and no dialog offers a role the server refuses.
  Without the role listing, Edit user shows the account's own roles and a notice, and New user shows a notice; both keep
  saving. The role group is a fieldset named "Roles", and its hint is linked to the group. `KestrelUserEditDialog` no
  longer takes the `knownRoles` prop.
- The password dialogs (New user, Edit user, Change password) count the minimum the server reports instead of a fixed 12
  and name it in the message.

- A select with a placeholder shows it while its value is `null`, not only for `""`: the collection select of the
  internal link picker (link field and rich text link panel) no longer starts as an empty box. The placeholder stays
  unselectable and drawn in the muted text colour. The German texts of the picker say "Sammlung" like the rest of the admin. A select with too little room shows an ellipsis instead of cutting the selected text, and the options
  of a combobox list use the same text size as its input.

- Bold and italic text is visible in the rich text editor again: the admin reset had made `strong` and `em` inherit
  the surrounding weight and style.

- The rich text editor no longer offers alignment buttons or the alignment keyboard shortcuts. The sanitizer removes
  the inline style an alignment is stored in, so a centred paragraph lost its alignment when the page was saved.
  An alignment already stored in a collection field is kept on loading and saving, and "Clear formatting" removes it.

- The link button of the rich text toolbar no longer removes an existing link. With the cursor in a link it opens the
  panel with the link's URL (an internal link opens the internal panel with its target), the same click closes the
  panel again, and both panels offer "Remove link" while a link is active. Opening a panel moves the focus into its
  first field, and Escape closes it and returns to the editor; with an open option list in the internal panel,
  Escape closes only the list.

- The relation field and the internal link picker offer the most recently changed records first and load every page
  of the collection, up to 2000 records per locale, instead of only the oldest 200. They send no `limit`, so a
  lowered `maxLimit` on the server no longer empties them. A chosen record outside the loaded list shows its title
  ("Loading…" while it is read, "Entry not found" if it does not exist, "Not loaded" if the read failed, in a muted tone) instead of its id. A list that fails to
  load shows "Could not load options" instead of "No results", also below the closed field.

- `create-kestrel` asks again when the answer to "Further locales" names one locale twice, as `--locales` already
  refuses it, instead of writing the locale twice to `shared/model.ts`.
- `create-kestrel` stops before its first question when the target directory given on the command line is not
  empty, and asks again when one entered at the "Project directory" prompt is not (there the message says to choose
  another directory), instead of finding out after every question and the password. `--force` still scaffolds into a
  directory that is not empty. A target that is a file or a directory it cannot read is refused with that reason,
  with `--force` as well, where it used to fail while writing.
- A disabled `KestrelUiDatePicker` is dimmed and shows the not-allowed cursor like the other disabled inputs; before,
  it looked editable.
- Dates and times in System, Insights, the collection list and the date picker, file sizes (`1,5 MB` in German) and
  Insights durations follow the admin language instead of the browser's language, and a language switch applies
  without a reload. Insights durations and uptimes use the short unit forms of the language (`1.2 sec`,
  `2 days 3 hr` in English, `1 Min. 5 Sek.` in German) and show minutes with seconds from one minute on; other
  languages are no longer shown in English units. The optional `lang` of `humanizeSize` and `formatMs`, a fourth
  optional argument of `cellDisplay` and an optional `lang()` in `ActionDeps` carry the language; calls without
  them keep their output, except that `formatMs` writes the short English unit forms.
- A project override of the admin texts under a tag such as `DE` is applied to the shipped `de` catalog instead of
  creating a second, nearly empty language. A regional tag of a shipped language (`de-DE`) starts from that
  language and the project's overrides of it, so the admin is no longer almost entirely English. Labels given per
  language and the uptime units fall back from `de-DE` to `de` before English. A stored admin language cookie
  `DE` is matched to `de` regardless of case.
- System → Replication asks for confirmation before it prepares a restore to a time typed into the date field, as it
  already did for a listed point. Cancelling sends nothing.

- The media field reports a failed lookup when a pick is confirmed: it keeps its value and shows a message with the
  HTTP status and error id above the list instead of closing the picker without a word. When the first lookup of the
  chosen items fails, the field shows a warning with a "Reload" button instead of placeholder tiles that look like
  existing files; the stored value stays, and the next change of the field or media event loads the items again.
- The media library's path bar moves focus into the path input when editing starts and back to the edit button after
  Enter, Escape or a click on a suggestion. Escape in the path input or on a suggestion no longer reaches the media
  picker, which cleared the selection or closed the dialog with it. The path input closes when focus leaves it, and the
  bar keeps its height while editing, so the search row below no longer moves.
- The media viewer asks before it drops unsaved alt, title or description texts: switching the content language asks
  when a text changed, and closing the dialog (Escape, a click outside, the title-bar close or "Close") asks when a
  text or the provenance changed. Declining keeps the language, the dialog and the typed values. A late answer or
  error for a file or language the viewer has left no longer overwrites the fields of the file opened since and no
  longer leaves the fields and the language choice locked. While another language loads, the fields are empty and
  "Save" is disabled, and when it cannot be loaded the fields stay empty and locked, so texts of one language are
  never shown or saved under another.
- The playground's image block and the image block examples in `docs/consuming-kestrel-web.md` §6 and
  `docs/architecture.md` (`KestrelImage`) bind `:alt="alt?.trim() || null"`. They bound the alt field directly, and
  since a text field stores `""` once the editor leaves it empty, every such block rendered `alt=""` and hid the
  image from screen readers instead of using its alt text from the media library.
- `checkPreset()`, `definePreset()` and `GET /admin/schema` read the defaults of `kestrel-site-default` (`maxCascade`), `kestrel-replication-sqlite` (`prefix`) and `kestrel-delivery-static` (`dependencies.render`) from the `configSchema` of those packages instead of a copy, so a backend release that changes one is followed. A config that does not parse is read as written and reported by the boot, as before; `checkPreset()` still never throws. A key an entry does not write counts as not written, as before. `docs/architecture.md` says which places find modules by step and which by package name.
- The boot messages for a `site-default` that disagrees with `shared/model` name both ways, `presetModuleConfig()` and
  the hand-written entry.
- The published source of the admin icons, `layers/admin/app/utils/icons.ts`, carries the licence notice of Lucide (ISC) and of the icons derived from Feather (MIT), and the README names the source.
- Dragging a folder from the file manager into the media library no longer fails for folder names with spaces or umlauts. Folder names are transliterated and reduced to the allowed characters on the way in (`Präsentation 2026/Fotos Sommer` arrives as `Praesentation-2026/Fotos-Sommer`, composed or decomposed), where every upload inside failed and an empty folder with such a name stopped the whole drop. Two folders that reduce to the same name share it.
- The slug an editor's page title produces spells out umlauts and `ß` (`Maßnahmen 2026` becomes `massnahmen-2026`, `Über uns` becomes `ueber-uns`) and keeps `Æ`, `Ø`, `Ł` and `Œ` as letters (`Æsir` becomes `aesir`), where they became `-` or vanished. Slugs already stored do not change. The message for an invalid folder name states the limit: only a–z, A–Z, 0–9, dot, dash and underscore, no umlauts, accents or spaces.
- `kestrel upgrade` offers the switch to `kestrel-events-queue` to a project that names a long-lived Nitro preset
  (`node-server`, `node`, `node-cluster`, `bun`, `deno-server`) in `nitro.preset`, in a `NITRO_PRESET` of a
  `package.json` script or in the `Dockerfile`. Every `nitro.preset` in `nuxt.config.ts` and every `NITRO_PRESET`
  counts, so a short-lived preset under `$production` or in a second script still blocks the offer, and so does a
  computed one (`NITRO_PRESET=$PRESET`) unless `$PRESET` or `${PRESET}` is set to a long-lived preset by a literal
  `ARG`, `ENV` or assignment in the same file or script (`ARG NITRO_PRESET=node-server` with
  `ENV NITRO_PRESET=$NITRO_PRESET` does not block). The `Dockerfile`, `Containerfile`, `docker/Dockerfile` and
  `docker/Containerfile` are read by name: a `.envrc` or another `.env*` file next to them no longer hides them, and
  no `.env*` file is read.
- `docs/consuming-kestrel-web.md`, "Personal data", lists second factors, the event queue, replica generations and
  backups with how each is removed or kept, names the `path` of the `http` line, names `forgetSecondFactor` among the
  listeners of `user.deleted`, describes a session as the SHA-256 digest of its token and says that the client address
  of an audit entry stays after anonymising until `retentionDays`. The sentence that nothing else carries a user
  reference is gone, and a paragraph says how to answer an access request.
- `renderer/nuxt` names the status and the `Location` target when a page answers with a redirect
  (`/kontakt responded 302, redirecting to /de/kontakt`) instead of only the status. The redirect itself is still not
  followed and the previous export stays.
- The warning icon of an orphaned image size in System → Images is announced as "Orphaned size" ("Verwaiste Größe")
  instead of the unfilled sentence with `{sizes}` and `{variants}` that the hint above the table uses.
- System → Events and System → Images no longer clear their load error before each poll. A lasting failure stays
  one alert instead of being removed, replaced by the last counts and inserted again every few seconds, which a screen
  reader announced anew each time. The error now disappears when a poll succeeds.
- A check that fails after `boot()` returned, the admin bootstrap routes, the status filters, the media paths or the
  delivery build check, now stops the booted instance before the boot failure is recorded. Before, its
  cron and event triggers, database connection and instance lock stayed in place behind the `failed` state, under
  `nuxt dev` until the process ended. The stop gets at most 3 s; a failing or late `stop()` is logged and does not replace the boot error. The check of the stored
  bodies starts only after the delivery build check passed. The media
  path check runs before `kestrel.start()`, so a failing one no longer starts the triggers or the HTTP listener.
- `kestrel update` plans and rehearses the content migrations of a project whose `features` cannot be read statically
  (an import or function call in `shared/model.ts` or `kestrel.config.ts`, a spread of an imported array, an element
  that is no string literal): the upgrade hook reports the ids of the files in `migrations/` for it. Before, such a
  project got no content migration in its plan and none was rehearsed. A project with readable `features` that leave
  out `migrations` is not affected. A migration directory that `kestrel.migrationsDir` in `nuxt.config.ts` names with
  anything but a string literal now makes the hook fail with the file name, when it collects the ids, instead of
  falling back to `migrations/`. A project that has migration files, unreadable `features` and no wired migrations
  module now fails `kestrel update prepare` on the local start.
- A project that `create-kestrel` scaffolds with the `migrations` feature passes the scanned `#kestrel/migrations` list
  to `presetModuleConfig()`. Before, `kestrel.config.ts` carried `migrations: { migrations: [] }`, so the migrations
  module never received a migration, whatever lay in `migrations/`. A project scaffolded earlier changes its
  `kestrel.config.ts` itself: add `import { migrations } from "#kestrel/migrations";` and write
  `migrations: { migrations },`.
- The check that `migrations/` holds files while no migration is listed (see Breaking) reads the file names from the new server-safe alias `#kestrel/migration-files` (`migrationFiles: string[]`, no imports), so the server
  bundle does not load the migration files.
- With `NUXT_KESTREL_ACCESS_TRUST_PROXY` and no `_TRUSTED_HEADER`, a probe of `/api/health` or `/api/ready` from a
  trusted proxy without `X-Forwarded-For` is judged by its peer address against the `site` list and answered with
  `{ ok }` or `{ ready }` alone, as a probe without the trusted header already is. Before, it had no client address
  and got 403 whatever the list held, so a platform health check could not reach the server. Without a `site` list
  it is answered in full as before; a probe over a Unix socket without a header, one whose `X-Forwarded-For` is
  shorter than `_PROXY_HOPS`, and every other route without the header are refused as before.
- The media library reloads after a move of several files or folders that failed part of the way, so it shows what the
  server moved, and the failure names how many files were already moved and where to. A move that failed at the first item
  reloads nothing, and renaming an empty folder reloads as before.
- The message the editor preview shows in place of a block that cannot render keeps a readable contrast in dark
  mode: the public stylesheet defines `--color-danger` for both colour schemes, and the notice falls back to a light
  red on a dark scheme without it. It has the padding and text size of the hint for an unknown block type.
- A stored block whose type is the name of an object member, such as `constructor` or `toString`, counts as an unknown
  type. Before, the page renderer looked such a type up on the object prototype and tried to render what it found.
- The editor status explains a publish the renderer refused for blocks the page left out in German and English, with
  the number of blocks and whether the previous version stays online; the renderer's own reason follows as a muted
  line. "Open page" stays while a failed publish leaves the previous version online.
- Screen readers announce each version in the page history once instead of twice. The visible row text is hidden
  from assistive technology and the row's spoken sentence stays the option's name.
- New fields of a custom field type get their own copy of the type's `empty` value. Before, every new form, block
  and repeater row started from the same array or object, so a field component that changed its value in place
  left that change in the next new field of the type. `empty` has to be a JSON value.
- Undo and redo work again for link fields, including links inside blocks. Restoring a step no longer writes the
  link back into the record as a new change, so redo stays available after an undo and the undo adds no empty step.
- The version history no longer reports "Identical to what the editor holds right now" when only block content
  differs. Changed block props, reordered blocks and swapped images now show "Block content changed", and the
  details list the blocks that were added, removed, moved or changed in the editor, with the names of the changed
  props. Empty values and props a block does not define still count as equal.
- An editor no longer loses its unsaved input when the session expires. A save or status change that meets the
  expired session keeps the editor open with its input and undo history, shows a notice with a link that opens the
  sign-in page in a new tab, and goes through on the next try once signed in there. If the other tab signed in a
  different account, the editor takes over that account's permissions after the save. Without unsaved changes, a
  request with an expired session still leads to the sign-in page. A redirect to sign-in that is cancelled no
  longer signs the editor out.
- An admin request refused because the session expired reads "Session expired — sign in again in another tab, then
  try again" while unsaved changes keep the page open, and "Session expired" after the redirect to the sign-in page,
  instead of the server message with its HTTP status and error id. The delete dialog shows the notice with its
  sign-in link instead of the reference warning and offers no delete until the session is valid again.
- System → Replication no longer fails as a whole when only the restore points cannot be loaded, for example while the
  blobstore is unreachable. The status stays visible and the points list shows its own error.
- The nginx example with a proxy cache in `docs/deployment.md` no longer stores a page whose render left something out:
  `proxy_no_cache` also names `$upstream_http_x_kestrel_render_problems`. Before, the incomplete answer took the place
  of the complete copy for the time of `proxy_cache_valid`. Add the variable to a configuration of your own.
- The nginx example for an S3 blobstore in `docs/deployment.md` §7.5 answered 404 for a media file whose name holds anything
  but ASCII letters, digits, `.`, `_` and `-`, such as `фото.jpg`. The new `map $request_uri $kestrel_file` passes the
  address to the bucket percent-encoded, as the visitor sent it, and refuses encoded slashes, dots and control characters.
- `cli/redirects-to-nginx-map.mjs` writes the target of a redirect percent-encoded, as the Node server sends it, and leaves
  out a rule whose target is no valid address. Before, a target such as `/media/<id>/фото.jpg` went into `Location` as raw
  UTF-8. Run the script again.
- The nginx examples of `docs/deployment.md` §7.5 and `docs/consuming-kestrel-web.md` §8 for a filesystem blobstore
  served `.meta.json` sidecar files and `.kestrel-tmp` temporary files below `/media/`: `^~` on `/media/` made nginx
  skip the top-level rule that answers 404 for them, and the regex location for variants, which nginx tries first,
  served the files below `variants/` even without it. Both examples now declare `location /media/` without `^~` and
  hold the rule inside it. A copy of the old example should do the same.
- Restoring a version no longer reports "no content" for every conflict. A path another page holds, or a path claimed
  at the same moment, shows its own message in the admin language, with the page that holds the path named; only a
  version without a stored snapshot says it carries no content. The confirmation no longer says that nothing is
  deleted for the record itself, only that the history keeps every version.
- A slug that still follows its source field is dimmed and selected as a whole on focus, so typing replaces it instead
  of being appended to it, and a hint below the field says that it follows its source field. The field looked up its
  state under the label instead of the field's key and never found it. The slug field shows the focus ring around its
  whole box.
- A datetime field with the option `range` renders and stores one point in time like every other datetime field. The
  range branch never completed a range with the mouse, stored `0` as a missing end and reported a required range as
  empty. A record that already holds a range object shows an empty field with the hint that the stored value cannot be
  shown, and keeps the object unchanged until a new entry replaces it. The field's list filter is offered again, and a
  stored number that is not finite is reported as an invalid date or time.
- A field's validation message, the messages of the server's JSON schema for a field, a repeater row or a block, the message of
  the JSON field and the note of a field type the admin has no component for are worded in the admin language
  instead of English. The new keys are `validation.*` and `field.unsupported`; a catalog of your own falls back to
  English for them. Numbers in a validation message follow the number format of the admin language, the item limits of a schema message pick the singular or
  the plural form. A schema message about a length or a range now reads like the field's own ("Must be at least 3 characters.").
  A save that the server refuses only for problems the form marks on fields or rows says so in one sentence, without the
  server's text and the error ID, and a refusal that only partly marks fields or rows names just the problems it could
  not place; a refusal for blocks no longer shows the HTTP status and the error ID. The note above
  the form wraps at narrow widths instead of cutting off the button that jumps to the first block with problems.
- Input in a JSON field that is not valid JSON now stops the save. The field shows its message and the save is refused
  with the note to fix the page fields; before, the save went through and wrote the last valid value, and the text
  typed since was lost. This holds for a JSON field on the top level, in a repeater row (the repeater is marked) and
  in a block, where the save is refused with the note that blocks have problems and the block names the problem.
- After a refused save the editor puts the focus on the first field it marked and scrolls it into view. The error toast
  of a failed save goes away once a later save succeeds, so it no longer stands next to "Saved". At widths up to
  1100 px the field pane of a block grows with its content instead of cutting its border off.
- A field the form marked as invalid shows the focus ring when it takes the focus, also after a click on Save, in
  addition to the error colour of its border.
- Input that is not a value yet, such as broken JSON or a half-typed time, stays when its field leaves the screen, as
  when another block is chosen: the field shows it again, a save names it, and the copy kept in the browser holds it as
  text. It is dropped with the row or block it belongs to, and when a condition hides its field.
- The notice for blocks with problems says that nothing was saved ("Not saved: 1 block has problems.").
- The inputs of localized fields carry `lang` of the translation being edited, so a screen reader pronounces and a
  spell checker checks the German admin's English text in English. This holds for text, slug and rich-text fields, for
  the text inputs of a repeater row of a localized field, the link text of a localized link field, the meta title and
  description of a localized SEO field and for the props of a block in a localized body; the rich-text toolbar, labels
  and a field whose value all locales share keep the admin language.
- `useMediaItem()` no longer hides a failed read: an answer other than `404` sets `error` (`data` stays `null`) where the
  call used to resolve without a trace. `useSiteSettings()` and `useMediaItem()` also record such a failure as a render
  problem during the server render, one error line with the item or settings and the page path in the server log, counted
  in the response header `x-kestrel-render-problems`. The page still answers `200` and renders without the image, the
  share image or the site texts, and the static export refuses it and keeps the previous files. A `404` stays quiet, including on an exported page where `useApi()` refuses reads. The reason the renderer
  gives and the editor's status now speak of "parts of the page" instead of blocks; publish errors stored with the old
  wording are still recognised.
- A block whose template or inner component throws on the server is left out whole. Its elements up to the error stayed in
  the page unclosed, so the blocks after it ended up inside them. The browser hydrates such a page without a mismatch and
  tries the block once more after the page has loaded.
- The preview tab, the preview of a stored version and the preview of a mounted collection show the error in the place of
  a block that failed to render, as the editor canvas does.
- The editor status of a publish that failed no longer prints the renderer's English reason under its translated text.
  A refusal for parts the page left out shows only the translated message; any other failure shows the translated
  general text and, when the stored error names a run or request id, that id as a support reference.
- On the live page, a click inside a block reaches listeners on `document` and `body` again. The block wrapper stopped
  the click on its way up even without the editor, so a menu that closes on a click outside stayed open and a click
  counter on `body` missed links in blocks. Only the editor preview selects blocks by click and stops it now. The
  wrapper's markup is unchanged and now described in the block authoring rules of the consuming guide.
- The error page no longer fails for a site whose default language is neither `de` nor `en`: it takes its texts from the
  page's language, then from the default language, then from English, and sets `lang` to the language of the text it
  shows. A default language other than `de` or `en` therefore gets the English texts until the site provides its own
  `app/error.vue`. The page has a `<title>` that equals its heading. The preview page falls
  back the same way for its banner and notices.
- `create-kestrel` no longer echoes the admin password. The interactive prompts for "Admin password" and "Repeat the
  password" do not show what is typed.
- `create-kestrel` without `--yes` and without input (closed or empty stdin, a pipe with no answers) stops with
  "no answer: the input ended; pass --yes to take the defaults" and exit code 1 instead of exit code 13 and a Node
  warning about an unsettled top-level await.
- `create-kestrel` treats locale codes that differ only in case (`de-DE` and `de-de`) as one locale and writes them in
  their canonical casing (`de-DE`, `pt-BR`) to `shared/model.ts`, for `--locales` and for the prompts.
- `kestrel upgrade check` reads the stored link values of a localized `json` field in a project with a region locale such
  as `de-CH` from the column `body__de_CH`. It looked for `body__de-CH`, which the store refuses, so the rule
  `data/link-target` could not check such a project.
- The delete button of the media viewer and the Trash link of the path bar stay on one line at 390 px width in German.
- Saving in the media viewer shows the loading state on the Save button, and the viewer stays open until the request ends: the close button, Escape and a click outside no longer close it meanwhile. After a save the viewer closes and a toast says that the changes were saved.
- A dialog no longer closes through the title bar, Escape or a click outside while its action runs, such as creating a folder, renaming, deleting or restoring a record, changing a password, managing users, the media upload and the replication restore.
- A name conflict on a media upload shows a localized warning that names renaming the file or choosing another folder, without the English server sentence, the HTTP status or an error id; the file counts as skipped, and the upload summary shows the warning icon only when a file was skipped for that reason.
- A stacked table card at 390 px width keeps its first row in line with the other rows inside a flush panel, and the row
  actions sit at the end of the card, so their menu opens next to the button instead of at the left screen edge. Long
  words in table cells and dialog titles break with a hyphen instead of in the middle of a syllable. The search button
  of the admin bar uses the same icon button as the bell.
- The delete refusal that lists entries which started to use a file or page in the meantime says "Used in", as the list
  before it does.
- System → Images and Events: a failed load of the status offers a Retry button that loads it again and puts focus back
  on the view. Images keeps polling after a failed first load, so the view recovers by itself once the server answers,
  where it used to wait for a manual reload.
- Version history: at phone width the badges of a row wrap below the time, so the time stays readable when a version is
  current, published and restored at once. A version where the history branches shows a "Branch point" badge, where
  only the screen reader sentence and the line graphic told it before.
- At phone width a toast no longer covers the end of a form: while a toast shows, the admin content area ends above the
  toast area, so the last field and its message stay readable and reachable by scrolling. A toast that already stands above
  a bar kept clear, or above a dialog footer, leaves the content area as it is.
- The record editor header is one row from 1100 px up: actions that do not fit beside the title move into "More",
  measured, instead of at fixed widths, and saving no longer changes its height. It broke into two rows at common
  widths in German, and "Working copy saved" could lie under "Cancel". On a live entry "Publish working copy" shows,
  disabled, before there is a copy.
- Admin: when the browser's cookies are deleted while the admin is open, the lists show 25 entries per page again. They
  showed and remembered one entry per page, the block preview stopped with an error, and the texts turned to English.
  The six preference cookies are set only when somebody chooses the setting, and a value of no use in them reads as
  the default; a stored language without a catalog still shows the English texts. A size remembered in a list with a higher maximum stays remembered when a list serves fewer.
  `clampPerPage()` gives the default for a number below 1, and `rememberedPerPage(stored, maxLimit)` reads a stored one.
- In Insights at 641 to 860 px the version line gives way, so the title keeps clear of the sections and their names
  are not cut.
- System, "Broken references": a file that no longer exists reads "File “harbour.jpg”, no longer exists" instead of
  carrying the word "Media", which is no name of the admin.
- The content of a panel stands 8 px below its head line and 8 px above its end, in every tab of System. It was 4 and
  12, so text stuck to the line and an empty box stood higher than the same box in another tab.
- Admin: a user name left empty is reported at its field, which gets the focus, instead of above the form.
- Insights, "Module graph": on a phone the notice about the list has its icon beside its text instead of above it.
- System, "Replication": on a phone each restore point is a card, as in the other tables of System, instead of a row
  that scrolls sideways.
- The record editor is as wide as its room. It was 4 px wider, so the whole view could shift sideways, for example while
  selecting text.
- A search in the list of time zones no longer lets a name break inside the word in which the match ends.
- Admin: the text over the entries of a trash starts under the title instead of 4 px left of it.
- Admin: the plus and the three dots of a row in the block tree stand on the centre line of the row, not half a pixel
  above it.
- Admin: a sorted choice and a gallery without an entry leave no gap above their field.
- Admin: the arrow back to the list stays in place when the word beside it goes.

### Upgrading

- Run `kestrel upgrade data` before the update and look at `data/expired-used-files`: the first nightly run deletes these files for good, although
  they are in use. Restore the ones that are still needed, or set `media.trashRetentionDays` higher.
- With an S3 blobstore behind nginx: take the three `map` blocks of `docs/deployment.md` §7.5 over before the update. kestrel
  7 keeps the letters of every script in a file name, and the former
  `~^/(?:_nuxt|media)/[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+)*$  /site$uri;` answers 404 for such a file.
- Run `kestrel status --env <name>` once before the first backup or deploy. When it reports a prefix of
  `kestrel.environments.json` that contradicts the modules, remove the line it names; until then every command that writes
  ends with exit 2. When it names files in no area that another application writes into the same bucket, list their
  prefixes in `app.foreignPrefixes`, or every backup copies them.
- `kestrel check --fail-on warning` can fail where it passed: it reports the boot warnings of the preset and of the
  config helpers, among them a `robots.policy` or `NUXT_PUBLIC_SITE_URL` that is not set and a fallback key outside
  production. Set what the `hint` names in the environment the check runs in. For a secret such as
  `KESTREL_ADMIN_PASSWORD_HASH` use a well-formed throwaway hash, never the production one: a placeholder fails with
  `invalid_format`, and `.env` is not read. Scripts that read
  the server log for the former `console.warn` lines, or match the text of a preset warning, have to follow the new
  texts: the fix is in `hint`, no longer in the message.
- Check the memory of the container against the request bodies the process may hold (see Breaking): with the defaults up to
  400 MiB on top of what the application needs, when uploads and JSON use up their room at the same time. 3.x had no
  such limit. For a small container lower `NUXT_KESTREL_LIMITS_MAX_JSON_BODY_BYTES` first, then
  `NUXT_KESTREL_LIMITS_MAX_BUFFERED_BODY_BYTES`; `docs/deployment.md` §7, "Memory for request bodies", has the numbers.
- The notice "The form sent a field the server does not know" needs `kestrel` 7: the admin reads `details.unknownProperties`
  of the `VALIDATION` answer, which earlier backends do not send. Against one, the form shows the plain problem text
  without the notice.
- Only if you set `media.replaceOriginals: true`: change the `/media/` location of your static host to `Cache-Control:
  no-cache` for originals as well as variants (nginx: one `add_header Cache-Control "no-cache" always;` in
  `location /media/`, the nested `variants/` location is no longer needed; with an S3 blobstore,
  `add_header Cache-Control "no-cache";` in place of `$kestrel_media_cache`), before you turn the option on. The node
  server then answers originals `no-cache` with an `ETag`, and the host has to agree. The samples in
  `docs/consuming-kestrel-web.md` §8 and `docs/deployment.md` §7.5 show both variants; without the option nothing
  changes and originals keep `immutable` on both.
- The `trash` feature needs kestrel 7 (`content-default` with `trashRetentionDays`, `revisions-default` with
  `revisions.removeTrashed`). Add `"trash"` to `features` to turn it on; the delete dialogs of the collections then
  say that the entry moves to the trash, and the toasts after a delete say so too. Without the feature nothing changes.
  A pipeline of your own that deletes a document through `content.remove` keeps no copy; run `content.trash:<c>` in
  front of it, in its atomic group. Set `trash: { recordActor: true }` only where recording the deleter is agreed.
- Run `kestrel upgrade data` before the update and correct what it lists as `data/field-bounds`, `data/media-type` and
  `data/block-body`, in the admin or with a migration: the server refuses a write that carries a field outside its bound, the restore of such a
  version or its import, and a file of another type than its field accepts (see Breaking). Give a media `ref` field of a collection that holds
  other files `accept: "any"` in its `collectionsUi` override.
- Add the new `validate.check:<collection>.<field>` steps to your own overrides of write pipelines: run `kestrel check`, which
  names each missing one as `preset/override-drops-guard`, before you deploy (see Breaking).
- If a single collection or the settings set `editor: "blocks"`: look at what `kestrel upgrade data` lists for its
  `body` as `data/block-body` and `data/unclean-html`. The first stops the next save until it is corrected, the second is removed by
  it (see Breaking and Security).
- If you keep a `schemas/<name>.body.json`: look at what `kestrel upgrade check` lists as `preset/own-body-schema` and at what
  `kestrel upgrade data` lists for the `body` of that collection. The next save sanitizes its rich text and stops at an unsafe link
  address, also where the file has no mark (see Changed and Security). Correct a file listed there as an error before you deploy:
  the server does not start with it (see Breaking).
- Look at what `kestrel upgrade data` lists as `data/missing-reference`: fields, rows and blocks whose file or entry does not
  exist. Choose another one or remove the reference in the admin. Only a `ref` field of the entry itself stops a save, and
  only one that carries it; every save of a single collection and of the settings does.
- Allow more time for the first start on a large site, in the health check of the platform as well: it rebuilds the
  reference index, and neither `/api/ready` nor `/api/health` answers until then. A synthetic run with 80 references per
  entry took in the order of 3 s for 2,000 entries and 20 s for 10,000 on an idle desktop machine, and 17 s for 2,000 on a
  loaded one. Later starts skip it.
- Set `migrateOnRestore: false` in `definePreset()` if restoring a revision must put it back exactly as recorded; by default it
  now passes through the migrations applied since (see Breaking).
- Lower the `min` of a `repeaterField`, or add rows, where stored lists are under it; the server and the admin refuse to save them
  (see Breaking). Set `aria-disabled` on a `KestrelUiButton` only for a button that should not react (see Breaking).
- Resolve your own pipelines with `useCapabilities().hasPipeline(name)` and `pipelineRoute(name, params?)`; `has()` and
  `route()` take only preset pipeline names, and `PipelineName` is gone.
- Remove `range: true` from the options of a datetime field (and from `collectionsUi` `fieldOverrides`); it had no
  effect, and a period is a `dateRange` field. Delete an override of `field.datetime.range_start` or
  `field.datetime.range_end` in `shared/admin-i18n.ts`.
- Delete reads of `blocks.allowed` and `useEditorFormContext().blocksAllowed`; both are removed and were always
  `undefined`.
- Replace every `v-html` and `innerHTML` in `app/blocks/`, `app/layouts/` and `app/components/global/` with
  `<KestrelRichtext :html="…" />`; the build refuses them (see Breaking).
- A script, service or test of your own that writes content over HTTP (`PATCH /<collection>/:id`, `PUT /<single>`,
  `DELETE /<collection>/:id/translations/:locale`, a revision restore) sends `?expectedUpdatedAt=` with the
  `updatedAt` of the document as it read it, `0` for a single document never stored; without it the server answers
  `400 VALIDATION`. Where the last write may silently win, list the collection in `lastWriteWins` of `definePreset()`.
  An override in `overrides` writes its content step with `requirePrecondition()`. Code that runs the admin action
  `bulkSetStatus` itself passes `updatedAtOf`, the `updatedAt` of each id as listed (`null` when unknown).
- Code that runs the admin action `bulkSetStatus` itself passes `confirmed: true` once the person agreed to publish;
  without it a publish stops at `dialog.confirm`. A list screen of your own that called
  `useListBatchActions().setStatus(ids, true)` renders `CollectionPublishDialog` with `publishOpen` and
  `confirmPublish`, as `CollectionList.vue` does.
- Admin string: `tree.empty` is gone; the empty page tree reads `list.empty.title` and `list.empty.desc`, so move an
  override of it to those keys.
- Admin string: `media.remove.trashHint` now applies to exactly one file; an override of it must also set
  `media.remove.trashHintPlural` for several files or folders.
- Admin strings: `field.media.select` and `field.media.replace` are gone; delete an override of either. The media field reads `field.media.library`, `field.media.upload`, `field.media.add`,
  `field.media.replaceName`, `field.media.drop`, `field.media.dropMany`, `field.media.oneFile` and
  `field.media.uploadKept`.
- Admin strings: `blocks.moveUp`, `blocks.moveDown` and `blocks.moveHint` are gone; moving lives in the row menu
  (`blocks.menuMoveUp` / `blocks.menuMoveDown`).
- Admin string: `blocks.pickerDetailsSource` is gone; the block details no longer show the source file of a block.
- Admin string: `media.upload.finished` is gone; the finished upload panel names its outcome in one summary line
  from `media.upload.uploadedCount` or `media.upload.noneUploaded` and the counts `media.upload.countFailed`,
  `media.upload.countSkipped` and `media.upload.countCancelled`; an override of it in `shared/admin-i18n.ts` is removed.
- A record stored under 3.x with an empty required field in a block (for example a heading saved as `''`) cannot be
  published, or saved while it is live, until the field is filled; the editor leads to the block. A write through the API that
  makes such a record live or keeps it live is refused as well. A required block prop with a `condition` that the build refuses has to become
  optional or use a condition the block schema can state (see Breaking).
- Rewrite a `regexp` field condition so it is valid with the `u` flag: for example `\-` outside a character class
  becomes `-`, and `\/` stays valid. The build or the boot names every field whose pattern needs it.
- Admin strings: `images.pruneConfirm_one` / `images.pruneConfirm_other` take `{n}` and `{variants}` and no longer
  `{sizes}`; `images.pruneSizes_one` / `images.pruneSizes_other` label the list of sizes. An override of these keys in
  `shared/admin-i18n.ts` has to follow.
- Code that reads one of the admin API types listed under Breaking checks what the type no longer promises:
  `identity.claims.username` may be absent, `BrokenLink.ok` and the `checkedAt` of a broken reference or link may
  be `null`, `id`, `createdAt` and `updatedAt` of `SettingsDocument` and `RedirectsDocument` may be absent, and so may
  `RedirectsDocument.rules`, `SettingsDocument.title` and `SettingsDocument.navigation`. A
  fixture typed with one of these types adds the fields that became required. An override of
  `insights.descriptionDependsOnArgument` in `shared/admin-i18n.ts` is removed.
- Admin string: `insights.optionalSuffix` is gone; the optional chips of a module sit under the "Optional" heading.
- A stylesheet that places or styles `KestrelUiTabList` through its parent or a child selector targets
  `.ui-tabs-frame` instead of `.ui-tabs`; a `class` or `style` on the component needs no change.
- Admin strings: `dash.replicationNote` is gone; the replication notice on the dashboard uses
  `replication.noteTitle_one` / `replication.noteTitle_other` and `replication.noteAction`. `nav.systemDead` is gone, `events.dashDead` became `events.dashDead_one` / `events.dashDead_other`,
  `events.dashFailedInline` became `events.dashFailedInline_one` / `events.dashFailedInline_other`.
  `events.confirmRetryAll` is gone: the question before all failed deliveries are retried is its title
  (`events.retryAllTitle_one` / `events.retryAllTitle_other`) and its button (`events.retryAllAction_one` /
  `events.retryAllAction_other`, `{count}`).
  `images.colVariants` became the four column labels `images.colReady`, `images.colPending`, `images.colRetrying` and
  `images.colFailed`, and `images.defaultUnused` is gone (an unused size reads `images.usedNo`).
  `blocks.pageFields` is gone; a block editor names the record's own fields by the collection's singular.
  `insights.back` is gone; the Insights module page heads back through the record title's back link.
  `insights.listCount` became `insights.moduleListCount_one` / `insights.moduleListCount_other` and
  `insights.pipelineListCount_one` / `insights.pipelineListCount_other`. `field.mounts.moves` and
  `field.mounts.movesOf` became `field.mounts.moves_one` / `field.mounts.moves_other` and `field.mounts.limit`;
  `field.mounts.path` now reads "Addresses like {path}" and takes `field.mounts.pathExample` as the example address.
  `delivery.exportDone` became `delivery.exportDone_one` / `delivery.exportDone_other`. `events.seeInsights` became
  `events.seeInsightsAt`, a sentence with a `{place}` slot, and `events.insightsLive`, the link text that fills it.
  An override of an old key in `shared/admin-i18n.ts` has to move to the new ones, or `pnpm typecheck` fails on the
  unknown key.
- Admin strings, counts and labels: `list.untitled`, `editor.untitled` and `seo.untitled` are gone; one
  `common.untitled` serves the page tree, the list, the SEO preview, the editor heading and the reference lists.
  `list.col.status` became `list.col.workflow`, and the page tree's
  status column uses the new `tree.col.live` where it shows whether a page is published. `images.orphaned` became
  `images.orphanedSummary` and `images.retryFailedDone` became `images.retryFailedQueued`; both take whole phrases
  (built from `images.orphanedSizes_one` / `_other`, `images.variantFiles_one` / `_other`, `images.variantCount_one` /
  `_other` and `images.mediaCount_one` / `_other`) in their placeholders instead of numbers. These keys became
  `_one` / `_other` pairs, chosen by the caller with `pluralRule`: `refs.dashAlert`, `media.deleted`, `users.unknownRoles`, `images.pruneConfirm`, `images.registryMissing`,
  `images.registryConflict`, `images.failedCount`, `migrations.applyDone`, `migrations.confirmApply` and
  `events.retriedAll`, `list.result` (formerly `list.result` / `list.results`) and `list.searchResult` (formerly `list.searchResult` / `list.searchResults`)
  (now `_one` / `_other`; the bare key is gone). The list footer has `list.pageHits_one` / `_other` and `list.pageHitsOnPage_one` / `_other`
  for an active search. An override of any of these in `shared/admin-i18n.ts` has to move to the new keys, or
  `pnpm typecheck` fails on the unknown key; an override of `list.col.status`, `images.orphaned` or
  `images.retryFailedDone` no longer takes effect. `media.conflicts.desc`, `media.conflictItems` and `list.quarantined` (with
  `list.quarantinedOne` and `list.quarantinedCount`) are removed: delete the override. So are `editor.blocksHaveProblems`, whose
  notice is `editor.invalidFields_one` / `_other` with the list of places, and `redirects.rowReason`: a refused rule is named by its place.
- Admin strings, cause and way out: `redirects.reason.to.automaticRedirectChain`, `redirects.reason.to.redirectLoop` (each also with
  `Any`) and `redirects.reason.tooComplex` hold the cause alone; the way out moved to `redirects.reason.to.chain.fix` and
  `redirects.reason.tooComplex.fix`. An override that still names it says it twice: take it out there and set the new key.
- Admin strings, shorter wording: no key of an earlier release was renamed or removed for it, and an override in
  `shared/admin-i18n.ts` still applies, but some texts moved to a key of their own. The dialogs keep `users.edit`,
  `paths.rebuild`, `images.retryFailed` and `replication.restoreToTime`; the row menu, the two panel buttons and the
  field read `users.editShort`, `paths.rebuildShort`, `images.retryFailedShort` and `replication.restoreToTimeShort`. An
  override of one of the four that should also change the short place sets both keys. The accessible names of shortened
  buttons are new keys and start with the visible text: an override of `revisions.labelSave` also sets
  `revisions.labelSaveLabel`, while `blocks.pasteFromClipboardLabel` takes the button text as `{action}` and follows it.
  `insights.bootWarnings.help` holds the examples that were part of `insights.bootWarnings.hint`.
- Check every role that saves a translated collection: removing a translation now needs `<name>.delete`.
  `kestrel upgrade check` lists the roles that grant `<name>.write` without it. Grant `<name>.delete` to a role whose
  accounts should keep removing translations, knowing that it also deletes whole entries. The other way round, a
  project created with an earlier `create-kestrel` gives `editor` `pages.*`, which includes `pages.delete`; to leave
  deleting pages and their translations to `admin`, as new projects do, change it to `"pages.read", "pages.write",
  "pages.manage"`.
- Check every role that has `<name>.manage` on a single collection without `<name>.write`: it no longer reads the
  unpublished state in the admin. The other way round, `<name>.write` is now enough to read and edit it.
- Update `@michaelthielemann/kestrel` and every `@michaelthielemann/kestrel-*` package you list yourself to `^7.0.0`
  together with kestrel-web. With a hand-written `kestrel-authz-roles` entry the start stops at `login`, which a caller
  without an identity reaches, and logs `missing-permission` warnings for `changePassword` and `confirmPassword`, until its config spreads
  `...presetAuthzPipelines(features, { exclude })`, with the `exclude` you give `definePreset()`. A pipeline of your
  own goes after the derived entries. An `overrides` entry for `authz-roles` that sets either key replaces the derived
  list, so build it from `presetAuthzPipelines()` too.
- Expect two log warnings from Kestrel 7: one while a single account holds `users.manage`, which ends once a second
  account has it, and, with the `audit` feature, one while entries older than the default period exist and
  `audit: { retentionDays }` is not set to the period your site keeps.
- Mounted collections: build the `validate-jsonschema` and `references-default` entries with `presetSchemas()` and
  `referenceSchemas()`, or add `"x-kestrel-ref": "pages"` to each property of a hand-written `settings.mounts` schema, to
  clear `preset/mounts-unmarked`. The first start after the update rebuilds the reference index; allow a longer readiness
  timeout for it on a large site. With several instances, the references-default of the previous release empties the
  index before it refills it, so a delete guard on an instance still running that release can miss references until
  the rebuild has finished; roll the instances over one after another and wait for each to be ready.

- Set `runtimeConfig.public.kestrelTimeZone` in `nuxt.config.ts` to the zone your editors enter dates in, such as
  `"Europe/Berlin"`, and render date fields with `formatFieldDate`. With date fields and without the zone the server does not
  start (see Breaking). Setting it changes how stored values are shown and saved back: a date-only value an editor entered in
  another zone can move by a day. Check such values after setting the zone; nothing converts them for you.
- An image block copied from the playground or the docs passes its alt field to `<KestrelImage>` as `:alt="alt"`.
  Change it to `:alt="alt?.trim() || null"`, so that an empty field renders the image's alt text from the media
  library; stored blocks need no migration. To keep one use of an image decorative, see the `decorative` field in
  `docs/architecture.md` (`KestrelImage`).
- A project created with an earlier `create-kestrel` has a `Prose.vue` block that renders its sanitized HTML with
  `v-html`, which the build refuses (see Breaking). Replace its `<div class="block-prose" v-html="html" />` with
  `<KestrelRichtext class="block-prose" :html="raw" />` and drop the `useSanitizedHtml()` call; the page renders the
  same. Any other block, layout or collection view the build names should do the same.
- With the `migrations` feature and `references`, every apply now rebuilds the reference index automatically. The
  rebuild keeps the index in place, so the delete
  guards see every referrer while it runs.
- A project that already defines its own pipeline named `rebuildIndexesAfterMigrations` must rename or remove it:
  boot refuses a pipeline defined twice (`[pipelines/rebuildIndexesAfterMigrations] defined twice`). A rebuild of its
  own on `migrations.applied` keeps booting but now runs next to the preset's, so remove it.
- If your `kestrel.config.ts` sets `dependencies` on `kestrel-delivery-static`, run `kestrel upgrade fix`: that
  object replaces the one `presetModuleConfig()` builds, so it has no `maxAgeSeconds` unless you wrote one. The fix
  adds `maxAgeSeconds: 86400` (every live page is re-rendered once a day in the background), or write
  `maxAgeSeconds: null` yourself to keep the safety net off. An object in the `overrides` of `presetModuleConfig()`
  is reported and has to be edited by hand.
- `docs/consuming-kestrel-web.md`: every finding of `kestrel upgrade check` now links to a section that exists. The
  new "Upgrade rule reference" at the end of "Upgrading" has one subsection per rule, and a test fails when a rule
  links to an anchor the guide does not have.
- Admin string `events.inlineNote`: an override has to drop the sentence "A failed delivery is not retried", which the admin now prints on its own line as `events.inlineLoss`.
- Page sizes: `PER_PAGE_OPTIONS`, `MAX_PER_PAGE` and `MAX_BULK_IDS` no longer exist; use `perPageOptionsFor(maxLimit)` for
  the sizes to offer, `clampPerPage(n, maxLimit)` for a size read from a URL and `rememberedPerPage(stored, maxLimit)` for
  a stored one.

## 3.0.1 – 2026-11-18

### Added

- With the `references` feature, `definePreset()` warns with `preset/references-needs-schemas` when the
  `references-default` entry lacks a schema it needs from `validate-jsonschema`: every `<collection>.body`
  schema of a `json` body field (the block schema) and every other `json` field schema given inline that
  carries `x-kestrel-ref`. The warning names the missing keys and the fix, `schemas: referenceSchemas(…)` on
  the entry. The server logs it at start and still starts; `kestrel check` reports it as a warning, and
  `checkPreset()` returns it in `warnings`. A hand-written module list whose `references-default` entry has
  `targets` alone, as the 3.0.0 example in the consuming guide shows, gets the warning until the entry gets
  its schemas (see Upgrading). A list built by `presetModuleConfig()` passes. The next major version turns the
  warning into an error that stops `definePreset()`.
- `referenceSchemas({ features, collections, collectionsUi, fieldTypes, schemas? })` from `#kestrel/pipelines`
  answers the `schemas` of a `references-default` entry: the schemas of the `json` fields among what
  `presetSchemas()` returns for the same options (or among `schemas`), the block schema of `pages.body`
  included, under the same keys and paths. `presetModuleConfig()` derives the entry's schemas through it.

### Changed

- The media upload panel keeps showing the image variants after the upload, per file and in its header.
  Each image row shows one status at a time: "Uploading…" with the percentage on its bar, then "Generating variants…" while the server
  answers, then "Generating variants (3 of 8)" while sizes are still pending, then
  "Done" with a check that stays until "Close". Failed sizes show "2 of 8 variants failed" with a warning
  icon and where to retry them, a stall shows "Variants delayed". Files that are not images have no
  variant phase. The header reads "Generating variants (1 of 3 files)" with a spinner and "3 of 3 uploaded" beside it
  until every image is through, then "Done: 3 of 3", with a warning and a detail line ("Variants failed for 1 of 3 files") when some
  failed. Each row's bar and the header bar follow the phase: they fill while the files upload, stand full
  once the upload is done and no size has started yet, run striped (indeterminate) while variants are
  generated, and end full in the outcome's tone: green when everything is done, warning when variants
  failed, danger when the upload failed, muted when it was cancelled (at the share sent) or delayed. The counts are read from the existing variant poll; with inline event delivery the variants are
  generated within the upload request, so no counts appear. "Close" stays available and aborts nothing.
  The panel's live region announces the phase and the batched results, never the per-file counts, and
  keeps them in separate nodes, so a new result or its removal does not repeat the header.
- A failed upload's row reads "Upload failed" instead of "Failed".
- `KestrelUiProgressRow` takes a `warning` tone for its status.
- `KestrelUiProgress` takes `warning` and `muted` tones.
- The German admin texts say „erzeugt“ for image variants throughout.

### Fixed

- Page builder: on a collection whose fields have no `blockAliases`, saving a block edit leaves the editor
  clean again. The editor wrote an alias map into the form on every block change although the field did not
  exist, so the value was never sent and the status stayed on unsaved until a reload. Block aliases now
  follow the served schema: without the field the fields panel shows no alias input, the block picker
  lists no alias matches and no request carries `blockAliases`. `presetModuleConfig()` still derives the
  field for every `editor: "blocks"` collection with a `body`; with a hand-written module list, declare
  `blockAliases: { type: "json" }` in the content type to turn aliases on, and leave it out of
  `roles.anonymousFields`.
- Admin editor: writing a form value for a name the collection does not serve (other than the reserved
  `layout` field) throws instead of keeping a value that is never saved.
- With `delivery` and without `revisions`, the instance no longer starts with the boot warning
  `unemitted-event` for `publishPage` on `page.restored` (and for `publish<Name>` on `<event>.restored` of each
  mounted collection), which `/admin/insights` listed. The preset composes a publish pipeline's
  `<event>.restored` trigger only when a composed pipeline emits that event, which `restore<Singular>Revision`
  of the `revisions` feature does, after `exclude` and `overrides` are applied. With `revisions` nothing
  changes. If a pipeline of your own emits `page.restored`, declare the trigger
  `{ event: "page.restored", pipeline: "publishPage" }` yourself. The `created`, `updated`, `deleted` and
  `translationRemoved` triggers of the publish pipelines are composed as before.
- With a hand-written module list, a media file or page used only inside a content block could still be
  deleted: the 3.0.0 fix handed the block schema to `references-default` only through `presetModuleConfig()`,
  so a `references-default` entry written by hand with `targets` alone indexed no block field, the delete
  guard let the delete through and the media library named no page before deleting. The same held for a
  single delete, a bulk delete and a folder delete.
- `presetModuleConfig()` takes the `references-default` schemas from the `schemas` of an override on
  `validate-jsonschema` when one is given, so a `json` field schema added there is indexed as well.

### Upgrading

- A hand-written module list with the `references` feature gives its `references-default` entry the schemas,
  with the options its `validate-jsonschema` entry passes to `presetSchemas()`:

  ```ts
  { use: "@michaelthielemann/kestrel-references-default", config: {
    targets: { pages: { content: "pages" }, media: { media: true } },
    schemas: referenceSchemas({ features, collections: contentTypes, collectionsUi }),
    watch: process.env.NODE_ENV !== "production",
  } },
  ```

  A list kept on 3.0.0 can carry the body schema by hand instead, under the key and path the validator has
  it: `schemas: { "pages.body": validated["pages.body"] }` with `validated` the result of the
  `presetSchemas()` call of the `validate-jsonschema` entry. The index rebuilds at the next boot, so files and
  pages that blocks already use are guarded from then on.

## 3.0.0 – 2026-11-16

### Added

- With `delivery`, the Node server answers `GET` and `HEAD` on `/sitemap.xml`, `/robots.txt`, `/llms.txt` and
  `/llms-full.txt` with the bytes the last export wrote under `site/`, so `nuxt dev` and a local
  `node .output/server/index.mjs` serve what the static host serves: the content type the export writes
  (`application/xml; charset=utf-8` for `sitemap.xml`, `text/plain; charset=utf-8` for the others), inline,
  with the file's SHA-256 as `ETag` and `Cache-Control: no-cache`, 404 for a file the export has not written
  and 503 while the blob store cannot be reached, always with the full body. The site allowlist applies to the
  exported files; a file of the same name in the app's `public/` directory is answered first, before the
  allowlist. The files are answered only while `app.baseURL` is `/`. The preset composes `serveSitemapXml`,
  `serveRobotsTxt`, `serveLlmsTxt` and `serveLlmsFullTxt` (`delivery.readIndexFile:<file>`, then
  `authz.fields:indexFile?shape=file`) at `GET /<file>`, and `presetModuleConfig()` grants anonymous callers the
  headers `etag` and `cache-control` of `indexFile`; a hand-written `authz-roles` entry needs
  `indexFile: ["headers.cache-control", "headers.etag"]` in `anonymousFields`. A host that serves the export
  at the root answers these paths first, with the same bytes.
- Under `nuxt dev`, an empty `NUXT_PUBLIC_SITE_URL` stands for the dev server's own origin: the protocol, host
  and port it listens on, with `app.baseURL` (`http://localhost:3000`, `https://…` with `--https`, `localhost`
  for a server bound to every interface, a bracketed IPv6 address). The pages' canonical link and `og:url`, the
  admin's preview links and delivery-static's site URL take it, and the dev log names it once. A value you set
  always wins; a production build never derives one.
- The upgrade plugin answers kestrel's `ops` hook (plugin API 6). `kestrel update prepare` and `kestrel update
  bundle` read from it the readiness route `/api/ready`; the environment of a local start of a copy: on
  `127.0.0.1`, on the filesystem store, with `NODE_ENV=production`, storage migrations checked, content migrations
  applied, `KESTREL_ROBOTS_POLICY=disallow` and the public development stand-ins for the admin password hash and
  the second-factor key; `llms.txt` as the file every render of the export writes, for a project whose `features`
  in `shared/model.ts` or `kestrel.config.ts` spell out `delivery`, and no export check for one without; the
  variables whose values are secrets (`KESTREL_ADMIN_PASSWORD_HASH`, `KESTREL_MFA_KEY`, `KESTREL_DEVICE_KEY`, `KESTREL_S3_ACCESS_KEY_ID`,
  `KESTREL_S3_SECRET_ACCESS_KEY`); and the migration switches `KESTREL_STORAGE_MIGRATIONS` (storage) and, only for
  a project whose `kestrel.config.ts` reads it, `KESTREL_MIGRATIONS` (content): the preset passes no content
  migrations mode of its own, so in a project that does not wire the variable, such as one from the starter
  template, pending content migrations run at every start. The hook also answers the blob store and the database file a deployed
  environment's variables select (`KESTREL_BLOBSTORE`, `KESTREL_S3_*`, `KESTREL_BLOBS_DIR`, `KESTREL_DATABASE_FILE`,
  `KESTREL_DATA_DIR`, `KESTREL_APP_ROOT`), read from the map it is given, never from `process.env`, with relative
  paths resolved against the project root. `kestrel status`, `backup` and `restore` take the storage, prefixes and
  target of an environment from `kestrel.environments.json`, not from the hook. For a project whose `features`
  include `migrations`, the hook lists the ids of the migration files (`migrations/*.ts`, or the directory
  `kestrel.migrationsDir` of `nuxt.config.ts` names) as the release's content migrations, which an update plans
  and rehearses on a copy of the database; a migration whose `id` is not a string literal in its default export
  is refused with the file's name. The `kestrel` field of `package.json` declares `pluginApi: 6`.
- `KESTREL_DATABASE_FILE` names the SQLite file `presetModuleConfig()` opens for persistence-sqlite and
  replication-sqlite in place of `kestrel.db` in the data directory, and `KESTREL_BLOBS_DIR` the root of the
  filesystem blob store `envBlobstore()` builds in place of `<dataDir>/blobs`; relative values resolve against the
  process cwd, empty ones are ignored. A local start of a copy that runs content migrations for `kestrel update`
  opens the database copy and blob directory the tooling prepares through
  `update.localBoot.env`: `{ "KESTREL_DATABASE_FILE": "{database}", "KESTREL_BLOBS_DIR": "{blobs}", "PORT": "{port}", "NITRO_PORT": "{port}", "NUXT_APP_BUILD_ID": "{build}" }`.
  `NUXT_APP_BUILD_ID` gives that start a build id of its own, so the production start of the release sees a new
  build and renders every page again from the migrated content.
- `KESTREL_STORAGE_MIGRATIONS` sets `storageMigrations` of media-default and images-default in
  `presetModuleConfig()`: `check` (unset or empty, in production and outside it) refuses to start on media or
  image data in an older storage shape and names the migration, `apply` runs the migrations that write no blobs
  at start-up. Any other value stops the config from loading. `KESTREL_MIGRATIONS` does not change it. A module
  entry in `overrides` wins over the variable. `envStorageMigrations()` in `#kestrel/config` reads it.
- `#kestrel/config`: `envBlobstore(dataDir, env)`, `requiredEnv(name, env)`, `kestrelDataDir(env, base)` and
  `envStorageMigrations(env)` read a given environment map instead of `process.env` (the default), and
  `kestrelDataDir` resolves `KESTREL_APP_ROOT` and its fallback against `base` (default the process cwd). The
  map's type is exported as `EnvMap`.
- After a database restore that replication-sqlite or backup-blobstore reports, the first start whose
  `deliveryBuildCheck` handles it runs `syncPublicMedia` (`media.syncPublic`, with `images` also
  `images.syncPublic`) before the instance answers ready, so the public copies of the media originals and image
  variants match the restored rows. A later start whose check succeeds and which `delivery.checkBuild` tells no
  new restore does not run it. A check that fails before `delivery.checkBuild` stored the restore leaves it to
  the next start, which handles the same restore again. A check that fails at a later step, such as
  `delivery.requestIndexes`, cannot tell whether it stored a restore, so it runs the sync whether a restore was
  reported or not, at every start that fails this way, and logs `delivery: the index files could not be exported
  at start`. A failed sync is logged and does not stop the start; the nightly `syncPublicMedia`
  repeats it.
- `envStepLog()` in `#kestrel/config` reads `KESTREL_STEP_LOG` (`all`, `errors` or `off`; unset or empty means `all`,
  any other value throws) for defineConfig's `stepLog` option. `all` writes a log line for every step, `errors` for
  every step whose result is not ok, `off` for none. The playground passes it as `stepLog: envStepLog()`.
- `app/image-sizes.ts` takes an optional `label` per size, a `Localized` that says what the size is used for.
  The labels are a new export of `#kestrel/blocks`, `imageSizeLabels`; `imageSizes`, `#kestrel/image-sizes` and
  `.nuxt/kestrel/image-sizes.json` keep their entries as they are. When two layers label a size differently the
  first label is used and the build warns. A `label` on a size in `defineBlock({ imageSizes })` fails the build.
- Admin: each tile of the crop editor names below its ratio what the sizes of that ratio are used for, the labels
  of the blocks that declare them and the labels of `app/image-sizes.ts`, else the size names ("Hero, Teaser
  card" under "3:2"); the side column of the chosen ratio repeats them in full under "Ratio 3:2". The focus tile
  heads the list as "Focus, All ratios". A tile whose ratio the focus misses says why in words next to a warning
  triangle ("Focus too tall", "Focus too wide", "Crop hides the focus"), and the focus tile says how many ratios
  it misses ("Misses 2 of 7"). The tiles are a vertical tab list that scrolls on its own and keeps the chosen
  tile in view, and a horizontally scrolling strip below 48rem.
- Admin: the crop frame snaps while dragging, pinching and zooming with the wheel. Within 8 screen pixels the
  middle of the image snaps to the middle of the frame, and the centre of the focus to the middle and the thirds
  of the frame, with the guide highlighted and labelled with what snapped (image centre, focus centre, focus on a
  third); an axis that leaves the crop at most two pixels of room does not snap. A gesture that ends snapped is
  announced once, politely, and the message is cleared a few seconds later. Alt held during the gesture places
  the crop freely; the arrow keys, the slider and the number fields stay exact. A "Snap to guides" switch in the
  side column turns it off, remembered per browser.
- Admin kit: `KestrelUiSwitch` (an on/off switch, `role="switch"`, bound to a boolean) and `KestrelUiCropGuides`,
  which labels each lit guide; `KestrelUiCropFrame` takes `snap` (default `true`). The `move` and `pinch`
  handlers of `usePointerDrag()` receive the pointer event as their last argument.
- Images can carry a focus and a manual crop per aspect ratio (kestrel's images-default "Focus and crop"). With
  `images`, the preset composes `setMediaFraming` behind `PUT /media/:id/framing` (`media.write`): it stores the
  framing, renders the `cover` variants whose cut changed within the request and answers the item like
  `getMedia`, ending with the same `authz.fields:media?shape=item` cut, with or without `eventsQueue`. The admin schema lists it as a capability. The preset refuses an
  override that drops `images.generate` after `images.setFraming`, and one that emits `images.planned` from any
  pipeline but `planImageVariants`.
- With `images`, the derived anonymous `media` grant carries `focus`, `variants[].crop`, `framing.width` and
  `framing.height` (the original's dimensions after its orientation), and `toPublicMedia()` keeps them (`focus`
  is `null` for an answer without one; `crop` and `framing` are left out when the answer has none). `MediaItem` gains `focus` and `framing`, and `MediaVariant` gains `crop`, the part of the oriented
  original its bytes show, or `null` for the whole image or the centred cut of its ratio; in
  `PublicMediaVariant` it is optional. `MediaRect`, `MediaFraming` and `MediaFramingRatio` are exported from the
  API types. `kestrel upgrade check` reports a narrowed `roles.anonymousFields.media` that keeps the variants but
  not `focus`, the item's `width` and `height`, `framing.width` and `framing.height`, or every variant member
  `KestrelImage` reads (`size`, `path`, `width`, `height`, `crop`), and names the fields to add (`preset/media-focus-grant`).
- `KestrelImage` sets `object-position` from the centre of the item's `focus` on the original and on a variant
  of every size, so the original that stands in for a variant while it renders keeps the focus in view;
  `focusObjectPosition()` answers that value. `pickImageSources` passes a variant path with its `?v=` query
  through unchanged, in `src` and `srcset`, and builds a `srcset` from the variants with the reference's aspect
  ratio and an equal `crop`, so a `cover` variant whose cut stays centred keeps the `inside` widths of its ratio
  and one cut differently gets a `srcset` of its own. The original as the reference takes `framing.width` and
  `framing.height` as its box; without them the item's `width` and `height`, turned when the uncut variants of the
  declared `inside` sizes show the swapped aspect, and the declared `cover` sizes stay out when none tells the
  orientation of an original that is not nearly square. It takes the declared sizes as a fourth argument, by default the build's
  (`#kestrel/image-sizes`), and groups by their `cover` ratio keys when the variants carry no `crop`. A width
  tie keeps the named variant (`cut` in its answer says whether `src` links a declared `cover` size).
  `KestrelImage` and `pickImageSources` take an item without `focus` (`ImageMedia`).
- Admin kit: `KestrelUiSlider` (a labelled range input), `KestrelUiRectSelect` (draw, move and resize a
  rectangle on an image, or set a point) and `KestrelUiCropFrame` (a frame in an aspect ratio over an image that
  pans and zooms, showing the cut images-default renders). Both work with the pointer, touch and the keyboard
  alone and take their values as numbers too; `KestrelUiCropFrame` applies a typed number on Enter or when the
  field is left. Both draw a stage and a side column with their fields, take the slots `aside-start`,
  `aside-end` and `help-intro` and `v-model:help`, keep their help behind an info button and describe their keys
  to assistive technology. `KestrelUiCropFrame` outlines the focus over the crop; its wheel zooms finely, with
  Shift in large steps, and with Ctrl, which is how Chrome and Firefox report a trackpad pinch, at the pinch
  speed; a trackpad pinch that Safari reports as gesture events zooms it as well. `KestrelUiTabList` takes
  `orientation` (`vertical` moves with the up and down keys too), `variant: 'tiles'` and a `tab` slot, and its
  item type `TabListItem` is still exported from the component; `KestrelUiInfoToggle` is a new info button that
  shows and hides a help panel. `usePointerDrag()` takes a `threshold` in pixels. The admin may import
  `@michaelthielemann/kestrel-images-default/framing`; `kestrel/no-backend-in-ui-layers` keeps refusing the
  package's other entry points.
- Admin: a crop editor for images. The media viewer offers "Adjust crop" for an image to a role that may write
  media and run `setMediaFraming`, and a media field offers it as an icon button on each chosen image that is in
  the library, not in the trash. The editor is one view: a focus tile and one tile per ratio of the `cover`
  sizes on the left, the image in the middle, and the fields of the chosen tile in a column on the right. The
  focus tile marks the focus on the whole image while every tile previews its crop live; a ratio tile adjusts the
  crop of that ratio, manual or automatic, with the focus outlined over it. When the focus does not fit a ratio,
  the tile shows a warning and the side column says why and what to do (draw the focus flatter or narrower, or
  move, zoom out or reset a manual crop that hides it, with the reset right after the advice); a crop smaller
  than a size kestrel renders, whose variant is then delivered smaller, is pointed out too. Warnings never move
  the image, and the status block with the advice and the reset stays in view at the end of the side column,
  also while the help is open. The help sits behind an info button and stays open or closed per browser. Below
  48rem the columns stack, with a stage low enough to show the side column under it. A media field in a block
  opens the editor on the ratio of the first image size the block declares that has one. An original browsers
  cannot display, or a WebP original whose orientation tag browsers ignore, is shown from its largest finished
  variant without a `crop` that has the oriented original's aspect, and is not offered for editing before that
  variant is finished; the media viewer and a media field show the button once the item's variants have all
  finished rendering. Without a `cover` size it edits the focus only and says why. Its description names how
  many records use the image; it asks before Escape or Cancel drops unsaved changes and saves the focus and every
  crop in one `PUT /media/:id/framing`.
- Static delivery keeps `sitemap.xml`, `robots.txt`, `llms.txt` and `llms-full.txt` current. Every pipeline that
  changes what they list asks for an export instead of writing it in the request: `publishPage`,
  `unpublishPage` and the publish pipelines of every mounted collection, `settingsDependents`, `publishAllPages`
  and each `publishAll<Name>`, `retryStalePages`, `deliveryBuildCheck` (so every start exports them once) and,
  with `migrations`, `rebuildPathsAfterMigrations`, which also marks every delivered page for a re-render. With
  `eventsQueue`, `refreshIndexes` (`delivery.exportIndexes` on `delivery.indexesStale`) runs in a lane of its own,
  `indexes`, and `refreshLlms` runs `delivery.exportLlmsFull`; the queue holds them back 1000 ms and 3000 ms
  (`delaysFor(features)`), so one export follows a burst of saves and llms-full.txt trails the re-renders it
  reads. Without the queue, delivery-static's loop exports the index files one second after the first request
  (`dependencies.indexesDelayMs: 1000`). Neither delay is an option of `presetModuleConfig()`, and the preset
  refuses a `delayMs` or `indexesDelayMs` that holds another value, from `overrides` or a hand-written entry
  (`preset/index-export-delays`), and names every index export a `delayMs` leaves out; a `delayMs` that also
  holds back pipelines of the site's own spreads them in: `{ ...delaysFor(features), digest: 60000 }`. A
  hand-written queue entry without `delayMs` gets a warning from `kestrel upgrade check`. The Node server
  answers the four files from the export (below), and a host in front may serve them from the export's
  `site/` prefix itself (`docs/deployment.md` §7, "Index files").
- With `delivery`, `presetModuleConfig()` passes `NUXT_PUBLIC_SITE_URL`, normalised the way
  `@michaelthielemann/kestrel-delivery-static/site-url` does it, to delivery-static as its top-level `siteUrl`;
  the variable is the one source of the site URL for the index files and the pages alike. It takes `sitemap`
  and `robots` (`{ policy?: "allow" | "disallow", extra?: string[] }` or `false`) as well. With `delivery` and
  no site URL it warns once.
- `deliveryBuildCheck` runs the `checkRestored` step of replication-sqlite (or else backup-blobstore) when that
  module restores persistence-sqlite's database file, directly before `delivery.checkBuild`, so a restored
  database re-renders every page even with an unchanged build.
- The server passes `<buildId>|<siteUrl>` to `deliveryBuildCheck`, with the normalised `public.siteUrl` the
  pages are rendered with, so a changed `NUXT_PUBLIC_SITE_URL` re-renders every page and its absolute URLs. It
  warns at start when delivery-static's `siteUrl` (a hand-written entry, or an override) differs from it.
- Every site page's canonical link and `og:url` (see Breaking) are built with `normalizeSiteUrl` and
  `pageUrl` from `@michaelthielemann/kestrel-delivery-static/site-url` exactly like the sitemap's `<loc>` (the
  home page ends in `/`, every other page has no trailing slash, a base path is kept); `og:site_name` is the
  site settings title. `og:image` uses the normalised site URL too.
  `canonicalUrl()` and `absoluteUrl()` live in `layers/core/app/utils/canonical.ts`; the UI layers may import
  that delivery-static subpath, which imports nothing.
- System → Delivery lists the last export of `sitemap.xml`, `robots.txt` and `llms.txt` (naming only the files the
  site writes) and, while delivery-static's `llms.full` is on, the last export of `llms-full.txt`: when, with how
  many entries, or when and with which error it failed, or that it was skipped because published pages had no
  rendered output yet. After Publish all or Retry the panel keeps loading until both exports show their new
  outcome, for at most a minute. Once a backlog drains it keeps loading until the llms-full.txt export that
  follows the re-renders is shown, for at most a minute from the drain, or, without `llms.full`, for a few
  seconds until the index export a last re-render that moved a page asks for. It reads out to screen readers
  the first outcome of each export after Publish all, Retry or a drained backlog that failed or was skipped,
  even when it repeats the error shown before, and any later one only when the export starts to fail or to be
  skipped or fails with another error.
  `GET /api/admin/schema` carries `llmsFull: true` while `llms.full` is on, `robots: true`
  unless `robots` is `false`, and `sitemap: true` while a sitemap is written (a site URL, `sitemap` not `false`).
- `KESTREL_ROBOTS_POLICY` (`allow` or `disallow`) sets the `robots.txt` policy when `presetModuleConfig()`'s
  `robots` option has none; unset, the production-build default applies. Any other value stops the config from
  loading, even when `robots.policy` or `robots: false` decides; a valid value they override is ignored with a
  warning at boot. `envRobots()` in `#kestrel/config` reads the variable as a `robots` option. create-kestrel's
  `kestrel.config.ts` passes `robots: envRobots()`, its `.env.example` lists the variable and its README
  describes `NUXT_PUBLIC_SITE_URL` and `KESTREL_ROBOTS_POLICY`.

- Media library and picker: visible multi-selection. Every grid tile has a checkbox beside it and the table a
  checkbox column with a header checkbox for the page; while anything is selected, a selection bar takes the
  toolbar's place with the count, "Select all n on this page", "Move to trash" ("Delete" without the trash;
  only for roles that may delete) and "Clear selection"; the bar lies over the toolbar, so the listing keeps its place. The listing is one tab
  stop: arrow keys move through it (up and down by the tile on screen, past upload tiles), Shift+arrow
  selects from the anchor to the focus, Space toggles, Ctrl/Cmd+A selects the page, Escape clears it (in
  the picker, a second Escape closes the dialog), Delete and Backspace delete the selection while focus is on
  an entry that can be selected or its checkbox (the focused item only while nothing is selected); in the
  bar, Ctrl/Cmd+A, Escape and Delete work too.
  Switching between the library and the trash view keeps focus: on the trash heading, or on the library on
  the way back. A status region that stays mounted announces the count and a cleared
  selection. Search, sorting, paging and refreshes keep the visible part of the selection instead of
  clearing it; in a multi-pick, clearing drops only the listed picks, and the bar counts them as "selected
  here". Focus moves to the next item after a removal and to the restored item after an undo, also when it
  had fallen to the picker's dialog or left with a toast. A selected table row shows its tint and edge on
  every cell, the sticky checkbox cell included.
- Media trash in the admin: deleting in the media library or the picker moves the items to the trash with an
  "Undo" toast (8 seconds, held while hovered or focused; only for roles with `media.write`), which brings
  back only what the move put in the trash; in the picker the undo shows inside the dialog instead, where
  focus and screen readers reach it, and when a move ends in a dialog that lists items left behind, that
  dialog carries the undo and the toast follows once it closes. The toast's live region says that an undo
  is available. An empty folder is named as deleted, not as moved. An item already gone counts as removed and is
  never listed as kept. When a run ends in an open dialog, focus moves to its "Undo" or "Close" and the
  outcome is announced. "Use selected" waits while a removal runs, and the media field refuses a pick that
  is no longer in the library. The viewer's delete button says "Move to trash" while the trash is on. A dialog comes
  first only when a page uses one of the files, a file inside a selected folder included, or when the use
  could not be checked; it names the pages per file. "Trash (n)" beside the folder path opens the trash view
  (`/admin/media?trash=1`): restore, delete permanently and empty, with each item's folder and the date it is
  deleted for good, or "In use – stays" for an item a page still uses; files still in use are kept and named
  by file name, also when they are off the page shown. Removal runs in requests of at most 200 ids and
  reports every item that was not removed, which stays selected; "Stop" ends the run after the request under
  way, in the trash and in the final delete without it, and is offered only while another request is left
  to send. A single pick gives each file a "…" menu with its
  delete entry. A media field names an item that lies in the trash and says so, also right after it was
  trashed from its own picker. With the trash on, the admin offers the delete to roles that may reach
  `trashMedia` (and `trashMediaFolder` for folders) and never falls back to the final delete for a role that
  may not; `GET /api/admin/schema` carries `mediaTrash: true` while the trash pipelines are composed.
- Admin kit: `KestrelUiBulkBar`, the toolbar the collection list and the media library share for a selection
  (its count is plain text; announce it through a status region that stays mounted, such as the new
  `KestrelUiLiveStatus`); toasts take an optional action (`push(type, message, { timeout, action: { label,
  run } })`), pause while hovered or focused, and hand focus back to where it came from when their action
  or close button dismisses them; `KestrelUiDialog` re-emits `openAutoFocus` and
  `escapeKeyDown`, wraps a long title, and stays open when a toast is pressed; `KestrelUiCheckbox` takes
  `standalone` for a 24 × 24 px click target.
- Media trash: the preset composes `trashMedia` (`POST /api/media/trash`), `trashMediaFolder`
  (`POST /api/media/trash/folders/*path`), `restoreMedia` (`POST /api/media/trash/restore`), `listMediaTrash`
  (`GET /api/media/trash`), `purgeMedia` (`POST /api/media/trash/purge`), `emptyMediaTrash`
  (`POST /api/media/trash/empty`) and the nightly `purgeExpiredMedia` (cron `0 4 * * *`). Moving to the trash
  and deleting for good need `media.delete`, listing and restoring need `media.write`. With `images`, a
  trashed item's variants are hidden until it is restored; with `references`, a purge leaves referenced items
  in the trash and reports them as skipped; with `delivery`, `media.trashed` and `media.restored` re-render
  the pages that show the item. `presetModuleConfig()` takes `media.trashRetentionDays` (default 30; `0`
  composes none of these pipelines). `DELETE /api/media/:id` and `DELETE /api/media/folders/*path` stay final
  deletes.
- Request log: the API handler and the `/media/…` handler pass the process logger to kestrel, so every
  request kestrel answers writes one `http` JSON line (`runId`, `requestId`, method, path, pipeline, status,
  time, client address), and a request refused before its pipeline ran (no route, a body too large or not
  readable, an unsupported content type) writes one with its `reason`. `docs/deployment.md` §11 describes
  the line, how to find the one behind an error in the admin, and an nginx `log_format` that records the
  same request id next to `$upstream_status`, the answer's `X-Kestrel-Run-Id`, `$upstream_header_time` and
  `$request_time`.
- Admin: every API request and every upload carries a fresh `X-Request-Id`. The message of every failed
  request names the HTTP status and that id as the error id (`… (HTTP 409 · error ID 3f9a2c7b1e04)`):
  error toasts, the inline errors of forms and dialogs (save, rename, users, media details, folders,
  versions, maintenance tasks, the sign-in form), the load errors of lists, the media library, the page
  tree, the dashboard and the System tabs, a failed upload's row and tile, and the media trash: a move to
  the trash, a restore, a delete for good, an empty, the reference check before a removal and the trash
  view's load. A failed upload and an item a removal dialog lists as failed offer to copy the id, and a toast that names an id stays until it is dismissed. A request no server answered, or
  one answered by a page a proxy or gateway wrote in its place, keeps what failed and adds "The request did
  not reach the server or was refused in front of it (HTTP 502 · error ID …)" instead of the proxy's page or
  a bare "Request failed"; after a timeout or a 504 it says that the server may still have processed the
  request, and after a 408 that the server or a proxy in front of it stopped waiting for the request body.
  An answer counts as the server's when it carries `X-Kestrel-Run-Id`, or when its body is a kestrel error
  (string `error` and `code`) or a Nitro or h3 error (number `statusCode` with `error: true`, or with a
  string `statusMessage` and no `error`), for uploads as for every other request; any other JSON body, such
  as a gateway's `{ statusCode, message }`, counts as written in front of the server, and so does a 2xx
  answer that is not JSON or arrived after a redirect, such as an auth proxy's sign-in page: an API request
  fails with the note instead of taking the page as its result, as an upload already did
  (`refuseAnswerFromFront()`, the `onResponse` interceptor of both admin clients). A host server error
  carries no message of its own, so the admin shows its translated text with the status and the id instead
  of the fetch library's `[METHOD] "url": status` line. Every message names what failed in the admin's
  language and puts the server's detail after it without kestrel's module prefix ("Changing the password
  failed — current password is wrong (HTTP 400 · error ID …)" instead of "authn/multi: current password is
  wrong"); a failed delete or status change in a list names the document it failed for. Save errors in the
  editor name the status and the id also for a refused validation, a taken path, a body too large and an
  unsupported content type. A status the admin translates (no role, wrong password, the own account, a
  vanished user) is read as kestrel's verdict only when kestrel or the host server answered. `ApiError`
  carries `requestId` and `reached`; `failureText()` composes such a message, `answeredMessage(t, err,
  lead)` puts the translated lead in front of the server's detail, `serverDetail()` drops the module prefix,
  and `apiErrorText(t, e, lead)` gives the text an inline error display shows.
- Page builder: a block instance can carry an optional alias, set in its fields panel. The preset derives a
  `blockAliases` field, and its editor-owned grant, automatically for every collection whose editor is
  `"blocks"` and which has a `body` field; with `presetModuleConfig()` a consumer never declares it. The field itself is not localized
  (a localized field's name would otherwise still show up in `_locales`' per-field origin map for anonymous
  callers); instead it holds one alias map per locale (`{ [locale]: { [blockId]: alias } }`), since block ids
  differ per locale body, and the editor merges only the current locale's map into it on save, leaving every
  other locale's aliases untouched. It is editor-only by the same field grants that already keep other fields
  from anonymous callers, so it never reaches an anonymous visitor on any pipeline that answers a page, in the
  public site's SSR data or in the static export, and never on the block itself. The block picker's search
  also matches an existing block's alias and jumps straight to it instead of adding a new block.
- Media picker: reopening it starts in the folder the user last browsed, remembered per browser via
  `localStorage`; a field that already holds an item keeps opening in that item's folder every time, and
  only an empty field falls back to the remembered one.
- Media library and picker: a type filter (Images / Videos / Other files), matched server-side against
  each item's canonical content type (requires `@michaelthielemann/kestrel-media-default` with the `type`
  query on `media.list`), narrows the listing with correct paging and combines with the text search; a
  field whose `accept` is fixed to images only offers that one option.
- The `audit` feature records account changes through the new `auditUsers` pipeline (`user.created`,
  `user.updated`, `user.deactivated`, `user.activated`, `user.passwordSet`, `user.passwordChanged`; the
  last three are new events of `activateUser`, `setPassword` and `changePassword`), and every entry now
  carries the client address. `audit-persistence` adds failed sign-ins and password checks, 403 and 429
  answers on its own. create-kestrel selects `audit` by default and keeps entries for 90 days
  (`audit: { retentionDays: 90 }`).
- The `ratelimit` feature limits failed sign-ins per account as well as all sign-ins per address
  (`loginAccount`, keyed by the field `session.identifier` names, cleared by a successful sign-in, with a
  growing block capped at `maxBlockSeconds`), counts an IPv6 address by its /64, and limits failed password
  checks in `changePassword` and `confirmPassword` per signed-in user (`passwordCheck`). `presetModuleConfig()`'s
  `ratelimit` option takes `loginAccount` and `passwordCheck` next to `login`. A hand-written
  `kestrel-ratelimit-memory` entry without them boots with their defaults, and `kestrel upgrade`'s
  `preset/ratelimit-buckets` writes them into it. create-kestrel selects `ratelimit` by default.
- Known devices: after a successful sign-in the `ratelimit` feature hands the browser a signed device cookie
  (`__Host-kestrel_device`, `HttpOnly`, `Secure`, `SameSite=Strict`, 30 days, bound to the exact name of the account that signed in). Sign-ins
  carrying it count against that device's own budget (`ratelimit.knownDevice`, default 10 failures per 5
  minutes, blocked up to 15 minutes) instead of `loginAccount`, so someone who blocks an account with wrong
  passwords, or with wrong codes after a leaked password, no longer locks its owner out on a browser that
  signed in before. `presetModuleConfig()`'s `ratelimit` option takes `knownDevice` and
  `deviceCookies: { secretKey?, previousSecretKeys?, maxAgeSeconds? }`, the keys defaulting to `deviceKeys()`
  from `#kestrel/config`: `KESTREL_DEVICE_KEY` when set, else the `mfa` feature's keys (the module derives a
  key of its own from them), else a random key per process. `login` gains
  `ratelimit.rememberDevice:loginAccount` before `events.emit:auth.loggedIn`. create-kestrel writes a fresh
  `KESTREL_DEVICE_KEY` to `.env` with the `ratelimit` feature.
- Feature `mfa`: a second sign-in factor through the new `@michaelthielemann/kestrel-mfa-totp` module. Every
  account sets up an authenticator app at its next sign-in (QR code or key, then a code; ten recovery codes shown
  once) and enters a code at each sign-in after that. `presetModuleConfig()` takes
  `mfa: { secretKey?, previousSecretKeys?, issuer?, enforce? }`, the key defaulting to `mfaKey()` from `#kestrel/config`, which reads
  `KESTREL_MFA_KEY`. New routes `POST /login/second-factor`, `GET /users/second-factor` and
  `DELETE /users/:id/second-factor`; the user list shows who
  has a factor, and an administrator resets one (which ends that account's sessions, emits
  `user.secondFactorReset`, is audited and shows a one-time enrollment code that the owner enters before
  setting up the new factor). create-kestrel offers `mfa` (not preselected) and writes a fresh
  `KESTREL_MFA_KEY` to `.env`. The feature needs `ratelimit` (create-kestrel adds it). The layer depends on
  `@michaelthielemann/kestrel-mfa-totp` and `uqr` (pinned to 0.1.3).
- The record pickers (the internal link picker, including the one in the richtext toolbar, and the relation
  field) show the status name of a record that is not live, such as "Draft" or "Finished", as a small muted
  badge behind its label, in the options and next to the chosen record. A record without a status counts as a
  draft. The name is the status field's own choice label in the admin language; the search still matches the
  label only, and collections without a workflow show nothing. A screen reader hears the option as "Label,
  Status". `FieldOption` gains the optional `hint`, which `KestrelUiCombobox` renders the same way.
- `KestrelUiBadge`, a small label for the admin kit with a `muted` variant for a state next to a name and a
  `counter` variant for a number.
- With `eventsQueue`, the System link in the admin rail shows a counter badge with the number of dead-letter events
  (`events.readDeliveryStatus`, `scope: "store"`), so a background job that gave up shows without opening System →
  Events. It refreshes every 30 seconds while the tab is visible and right after a retry in System → Events, and is
  hidden at 0, without the delivery status capability and for the process-only count of the default inline
  delivery. The link's accessible name carries the count (`nav.systemDead`); the catalogues gain that key.
- `KestrelImage` takes an optional `art` list of `{ media, size, sizes? }` entries for art direction, such as a
  landscape cut on wide screens and a portrait cut on narrow ones. It renders a `<picture>` with one `<source media>`
  per entry, each with the `srcset`, `width` and `height` of its own size, so a `srcset` never mixes aspect ratios;
  `size` stays the fallback `<img>`. `class` and the other attributes go to the `<img>`, and so do the scope
  attributes of the parent and of every ancestor whose root the image is, so `<style scoped>` rules of the
  component that uses it keep applying. A rule in the page head holds the box at the aspect ratio of the selected
  source, so a variant that is still being rendered does not change it; it also sets `display: block`, so the
  `<picture>` is as high as the image, and has no specificity, so your own `aspect-ratio` or `display` wins.
  Without a list the component renders a single `<img>` as before. `pickArtSources()` (returning `ArtSource`
  entries), `artBoxCss()` and the `ImageArtEntry` type are exported for components that build their own markup.
  The docs gain a section on planning image sizes, with the number of variants and the storage they cost, and
  describe that registering a changed set of sizes starts the sync job by itself.
- Admin: System → Replication shows a hint next to "Restore to time" for callers who may restore. On a host with
  an ephemeral disk, such as a container platform, a restore staged from the admin is lost when the instance is
  replaced; the hint names `kestrel restore` as the way to restore there. The text is static and the staging
  mechanism is unchanged. New admin messages `replication.restoreHint` and `replication.restoreHintCommand`.
- When another process already holds the database, the boot-failure banner names that process:
  for `instance-locked` it prints `another process is running on this database: host "<host>", pid <pid>` and
  how to run several processes on one database on purpose (`allowConcurrentProcesses: true`), instead of the
  hint to fix `kestrel.config.ts`. A lock file the module could not read gets a general hint without host and
  PID. A lock that could not be taken because another process is changing it or holds its takeover marker asks
  to retry (naming the process when it is known) and offers no opt-out. A lock from another PID namespace on the
  same host, such as one left by a container restarted on the same volume, cannot be checked for a living process:
  the hint says to stop that process if it still runs, or to delete the lock file or wait for the takeover time if
  nothing uses the database. In `nuxt dev` the hint also says that a restart can overlap the process it replaces
  and to restart once more. Every lock hint names the restart, because `nuxt dev`
  keeps the failed boot until it is restarted.
  A production server still exits with code 1 after the banner; `nuxt dev` keeps running and answers 503.
  An instance whose lock was taken over by another process reports `degraded` on `/api/ready` and 503 on
  `/api/health`, naming the module.
- Media upload panel. In the media library and in the media picker, uploads show in a panel below the
  listing. Its header counts the files ("3 of 5 uploaded, 1 failed, 1 skipped"), shows an overall bar and
  offers "Retry failed uploads". One button reads "Cancel" while files wait or run and "Close" once the
  run is over. A finished run reads "Done" with a check when every file sent was uploaded, and "Finished"
  with a failure icon otherwise; the panel never closes by itself. Each file has a row with a preview or
  type icon, its size and its state: waiting, uploading with a percentage, processing, done, failed with
  the reason and a retry button, cancelled, or skipped with the reason. A row shows a thin bar only while
  its file uploads or is processed. The grid tiles of the open folder show the same states. The upload
  dialog marks a file over the upload limit as skipped, "Too large (size, limit)", before anything is
  sent, and its description and its button count only the files that will be sent. Adding files to an idle
  panel drops the finished files of the last run and keeps the failed ones that can still be retried.
- `useMediaUpload()` gains `retry(id)`, `retryFailed()`, `cancel()`, `canRetry(item)`, `clearFinished()`
  and a `summary` of counts and bytes, and its `onSettled` receives `{ stopped }`. `cancel()` drops the
  waiting files and aborts the running request; a file whose body is already sent finishes processing.
- Admin UI kit: `Progress` takes `size` (`sm`, `md`) and `tone` (`default`, `success`, `danger`). The new
  `Spinner` is the busy ring that `Button` shows while loading; it stands still under
  `prefers-reduced-motion`. The new `ProgressRow` is one row of a progress list: a leading slot, a title,
  meta text, a thin bar, the status as icon and text, a message line and an actions slot. In a narrow row
  the title wraps; in a wide row a title cut off with an ellipsis takes keyboard focus to show its full
  text in a tooltip. The icon set gains `circle-check`, `circle-x` and `rotate-ccw`.
- `presetModuleConfig()` now puts every value it derives into each module entry's `defaults`
  (`{ from: "preset", values }`) instead of `config`, and only the consumer's own values into `config`:
  a value passed to one of the builder's options as the module takes it (`audit.retentionDays`,
  `mfa.enforce`, `session.minPasswordLength`, `ratelimit.login`, `sitemap`, `homeSlug`, …) and the
  `overrides`, which merge into it. `/admin/insights` shows a preset-derived value as "Default · Preset"
  (blue) instead of "set"; a builder option the consumer gave, a value set directly, or an override of a
  preset value, still shows "set" (green). Secrets redact the same way in both layers. `overrides` keeps
  its 2.x replace semantics: a top-level key it names replaces the preset's whole value at that path,
  including a nested object or record (an override that drops a derived role or lane, say), and setting
  a key to `undefined` resets it to the module's own schema default instead of the preset's — none of
  this changes the effective config of an instance with no `overrides`.
- Automatic redirects and re-renders on every public path change: `site.pathsMoved` feeds
  `pathsMovedRedirects` (feature `redirects`: `redirects.recordMoves`, `redirects.export`) and
  `pathsMovedDelivery` (feature `delivery`: `delivery.markMoved`). New pipelines and routes:
  `previewPagePath` (`POST /admin/pages/path-preview`), `rebuildPaths` (`POST /admin/paths/rebuild`,
  `system.manage`), the `resumePaths` cron (every minute), `listAutoRedirects`
  (`GET /admin/redirects/auto`), `removeAutoRedirect` (`DELETE /admin/redirects/auto/*path`) and, with the
  `migrations` feature, `rebuildPathsAfterMigrations` on `migrations.applied`. The collection verb
  `previewPath` names a routed collection's preview pipeline.
- Admin: the slug field previews the page's full public path and names a page that already holds it, a
  path conflict lands on the field that caused it, the pages list shows each page's path, the redirects
  screen lists the automatic redirects with a remove action, and System → Paths rebuilds the path index
  and reports its conflicts.
- The public language switcher links each locale through the page's `_paths`, without a request per
  locale; the untranslated-page redirect uses the default locale's `_paths` entry.
- Subpages ([`docs/paths.md`](docs/paths.md#subpages)): a `pages` collection with `parent: { type: "ref",
  to: "pages" }` routes its pages through `site-default`'s `parentField`, so a page's path starts with its
  parent's. New pipeline `pageTree` (`GET /admin/pages/tree`, `pages.manage`) and collection verb `tree`;
  the parent field is never granted to anonymous callers. The playground, the `create-kestrel` template and
  the preset's default collections give pages a parent field. The admin shows pages as an ARIA tree next to
  the flat list, and the parent picker leaves out the page and its subpages.
- Every mounted collection gets its own publish-all, `publishAll<Name>` on `POST /admin/publish-all/<c>`
  (collection verb `publishAll`). The admin's "Re-render all pages and collections" runs `publishAllPages` and
  each of them and reports the combined count.
- Admin: the pages tree is a treegrid with each page's live state, path and the list's edit and delete
  actions; the mount picker leaves out the home page and names the `maxCascade` limit (reported in the
  admin schema as `maxCascade`); removing an automatic redirect asks first; a path conflict names the
  holder's title only to callers who can read its collection. The editor preview renders a mounted
  collection's document with its own component.
- `kestrel upgrade`: `model/parent-offer` asks whether pages should get a parent field, and
  `model/page-like-mount` offers `mount: true` (with the anonymous `<collection>.read`) for a 2.x collection
  carrying `slug`, `status` and `body`, which is no longer exported otherwise; `preset/site-model-options` passes
  `homeSlug` and `prefixPrimary` from `shared/model` to `presetModuleConfig()` and `homeSlug` to `definePreset()`.
- Mounted collections ([`docs/paths.md`](docs/paths.md#mounted-collections)): `mount: true` on a multi
  collection gives it public paths under the page `settings.mounts` assigns to it, or at the top level. The
  preset composes `resolve<Name>` (`GET /routes/<c>/*path`), `preview<Name>Path`, per-collection delivery
  (`publish<Name>`, `unpublish<Name>`, `<name>PublishStatus`), referrers and the reference and link index,
  adds the reserved `settings.mounts` field with `site.indexMounts` in `setSettings`, and runs
  `site.route:pages` in `resolvePage`. The admin's settings assign each mounted collection to a page; the
  public layer follows the route hint and renders the document with the page template or a global
  component named after the collection. The playground mounts a `blog`.
- `kestrel upgrade`: `preset/override-path-steps` (fix) and `consumer/slug-url` (info). The path event
  pipelines count as safe to deliver twice for `offer/event-queue`.

- `docs/deployment.md` and `docs/consuming-kestrel-web.md` §8/§9 document how redirects are served on a
  static host: the `examples/nginx-njs` edge handler as the default, a generated nginx `map` and HTML
  stubs as fallbacks without njs, and their tradeoffs.
- System › Static delivery shows how many pages wait to be re-rendered, how many failed and how many were
  rendered before changes were tracked, with the progress of "Re-render all pages" and "Retry failed
  re-renders". The page editor shows when a page waits for or failed its re-render; the dashboard warns about
  failed re-renders. New pipelines: `pageDependents`, `settingsDependents`, `mediaDependents`, one
  `<name>Dependents` per collection, `republishOutput` and `refreshLlms` (with `eventsQueue`),
  `resumeStalePages` (every five minutes, a recovery net), `deliveryBuildCheck` (run at start),
  `retryStalePages` (`POST /admin/publish-stale/pages/retry`) and `pagesStaleStatus`
  (`GET /admin/publish-status/pages`).
- `#kestrel/pipelines` exports `lanesFor(features)`, the queue lanes `presetModuleConfig()` sets.
- `StaleStatus` and `RetryStaleReport` (`layers/core/app/types/api.ts`); `PublishStatusEntry` carries
  `stale`, `staleSince`, `staleFailed`, `staleError` and `dependencies`.

- `#kestrel/pipelines` exports `relayPipelinesFor(features)` and `RELAY_CANDIDATE_PIPELINES`, the helper
  and the candidate list `presetModuleConfig()` uses to derive the `eventsQueue` module's relay selection;
  call it yourself for a hand-written module list.
- `EventDeliveryStatus` (`layers/core/app/types/api.ts`), the type of `GET /admin/events/delivery`'s
  response.
- `InsightsBootWarning`, and `InsightsManifest.warnings` (see the new base pipeline above).
- `definePreset()` gains an error for a queue relay selection that names a pipeline from the preset's own
  vocabulary (a static, feature or generic-collection pipeline name) that this configuration does not
  currently compose — because its feature is off, its collection is absent, or `exclude`/`overrides`
  dropped it: `preset: module "@michaelthielemann/kestrel-events-queue" is configured to relay pipeline
  "<name>", which the preset does not compose – …`. A name outside that vocabulary passes through; the
  `eventsQueue` module's own boot check still rejects an unknown pipeline once every pipeline is resolved.
- The media library grid shows a progress tile for a file while it uploads (queued, uploading, and while
  the response is outstanding), then the file itself with a small chip noting that its image variants are
  still being generated or that some could not be generated; the chip clears on its own, without a reload,
  once every variant has finished. Table view shows the same upload states (queued, uploading, processing,
  failed) in the existing upload row list, without the chip. Grid thumbnails now load the smallest ready
  image variant instead of always fetching the original. Reads `images.attach`'s `variantCounts` field; the
  admin never checks which delivery mode generated the variants. New reusable `KestrelUiProgress` component
  replaces the upload queue's own progress bar.
- `layers/admin/app/utils/capabilities.ts`: `ApiRoute`, `RouteParams`, `PipelineName`, `fillPath`,
  `routeFrom`, `apiUrl`, `MissingCapabilityError`, `CapabilityResolver`, `capabilityResolver`.
- `composables/useCapabilities.ts`, `useAdminApi.ts`, `useActionDeps.ts`, `useMediaCapabilities.ts`.
- `layers/core/fixed-routes.ts`: `ADMIN_BOOTSTRAP_ROUTES`, `LAYER_ROUTES`.
- `layers/core/pipelines`: `collectionVerbs`, `MULTI_VERBS`, `SINGLE_VERBS` and the `CollectionVerb`,
  `MultiVerb`, `SingleVerb` types, re-exported from `#kestrel/pipelines`.
- `layers/core/app/types/kestrel.ts`: `HttpMethod`, `Capability`, `CollectionCapabilities`,
  `AdminCollection`.
- `useAuth().refreshAccess()`: re-checks the session and refetches the schema; called after the
  signed-in user edits their own roles.
- The `kestrel/admin-api-routes` ESLint rule (see Breaking above).
- `isStaticDelivery()` (auto-imported from `layers/core/app/utils/static-delivery.ts`): whether the page in
  this browser tab was exported for a static host. For event handlers and `onMounted` only; markup must not
  depend on it.
- `sitePath()` and `toPublicMedia()`/`PublicMediaItem` (`layers/public/app/utils/`), and the
  `@michaelthielemann/kestrel-renderer-nuxt/static-marker` subpath with the attribute names
  (`DELIVERY_ATTRIBUTE`, `STATIC_DELIVERY`, `BUILD_ATTRIBUTE`), which UI code may import.
- The layer's upgrade rules for `kestrel upgrade` (`@michaelthielemann/kestrel-cli`): `check`, `fix` and
  `data` list and, where mechanical, fix the layer-specific breaks of the 6.0.0 major (module lists, preset
  overrides, the underscore-field rename, the event-queue offer) next to kestrel's own rules. See
  `docs/consuming-kestrel-web.md` §11.
- `kestrel check`, `kestrel explain <pipeline>` and `kestrel manifest` load a project built on the layer
  through the layer's own loader: its aliases, `nuxt prepare` in a scratch copy, the bundled schemas. `check`
  also reports what the layer's server refuses to start with beyond kestrel's own boot checks: a preset
  composition problem, `site-default` disagreeing with `shared/model`, the admin's login, logout and me
  routes bound elsewhere, a public read that does not filter on the declared workflow, media routes this
  server cannot answer, and the fix for a field grant no pipeline cuts. See
  `docs/consuming-kestrel-web.md` §7.
- `scripts/host-binary` (`kestrel upgrade`) rewrites `kestrel-web-upgrade` in `package.json` scripts to
  `kestrel upgrade`, also behind `pnpm`, `pnpm exec`, `yarn`, `cross-env` or `VAR=` prefixes, and drops a
  runner that could fetch an unrelated registry package of that name (`npx`/`pnpx` and `npm exec`/`npm x`
  without `--no`, `pnpm dlx`, `yarn dlx`, `bunx`, with any flags; a `-p`/`--package` form is reported
  without an edit), reporting that as an error; it warns with file and line about the name in
  Dockerfiles, shell scripts, CI files and the project's other command files, and reports a fetching runner
  there and in Markdown as an error.
- A scaffolded project's README names the `kestrel` command through the chosen package manager
  (`pnpm exec kestrel`, `npm exec --no -- kestrel`, `yarn kestrel`, `bun run kestrel`), never through `npx`.
- `#kestrel/pipelines` exports `checkPreset(options)`, which composes a preset like `definePreset()` but
  collects every problem instead of throwing at the first.
- `kestrel upgrade` also checks the consumer's own `app/` code against the static-export contract
  (§8): the old, unscoped `"site:settings"` key, a fetch key built from `useId()` or watching `useSiteLocale()`,
  an `isr`/`cache`/`swr` route rule on a page route, and a read of a media item's private fields
  (`folder`, `createdAt`, `updatedAt`, `variantCounts`, a variant's `state`); and notes that the first start
  of the upgraded build re-renders every published page in the background.
- `kestrel upgrade` carries a project to background re-rendering: it gives `kestrel-delivery-static` the
  `dependencies` of the event delivery (on a hand-written entry, or through `presetModuleConfig({ overrides
  })`) and a hand-written `kestrel-events-queue` entry its `lanes`, forward-ports a 2.x `setSettings` or
  `set<Name>` override with its group, emit and relay, gives a switch to the queue its lanes, queue
  renders and each forward-ported emit inside the write's group, lists in the docs what stays manual, and notes a `setSettings` override exporting `llms.txt`, own triggers on media events (which can
  carry `id: null` and `ids`), code reading `_llms` or the old Publish all counts, and server caches near
  `/api` reads.
- `GET /admin/events/status`'s response gains `lanes`: per configured named lane, `pending`, `running` and
  `oldestPendingAt`, alongside the existing per-state totals.
- `anonymousFieldGrants(model, features, anonymous, changes?)` and `fieldCutSteps(collections)` in
  `#kestrel/pipelines`: the grants `presetModuleConfig()` derives and the `authz.fields` step that ends each
  public read. The type `PresetPipelineChanges<C>` holds the `exclude` and `overrides` both preset
  functions take.
  `toPublicPage()` and `toPublicSiteResponse()` in the public layer.
- `kestrel upgrade`:
  - `pipelines/public-override-field-step` notes an override of a public read without its field step, worded
    by whether anonymous callers reach it, or with a field step for another resource.
  - `preset/field-grants` prints the grants `presetModuleConfig()` would derive for a hand-written
    `authz-roles` entry, or, once, the grants a project's visitors keep. Before boot it reports a derived
    grant no pipeline cuts and an own public pipeline whose resource no grant names.
  - Override edits also find overrides in a pipeline changes object a `definePreset()` call spreads.
  - `site/private-fields` also reports a page's timestamps read off `useSitePage()`, a `site:` data key or a
    value typed `PageDocument`.
  - `site/media-url-from-id` reports a hand-built media URL (`` `/api/media/${id}/file` ``, `"/api/media/" +
    id`), in a script or a `<template>` binding alike: production has no `/api` route, so the file 404s once
    the page is exported. Read the item's own public `path` instead.
  - `site/media-paths` runs the publicPath/publicCopy/reservedPaths part of the layer's own boot-time media
    check against the configured module list, so a config `check` accepted but the real boot refuses (a
    `publicPath: "/api/media"` suggestion, say) is now caught before it boots.
  - The plugin now implements `idempotentPipelines`/`mediaWiring`: `offer/event-queue` skips its
    `idempotent:<pipeline>` question for every event pipeline this preset's own modules already guarantee
    safe to run twice (the dependents pipelines, `publishPage`/`unpublishPage`, `generateImageVariants`,
    `republishOutput`, `refreshLlms`, `auditAuth`, `anonymizeAuditUser`), and `modules/delivery-media` gets
    this layer's exact wiring (`publicPath: "/media"`, `publicCopy: { prefix: "site/" }`,
    `reservedPaths: ["/api", "/admin", "/media"]`) instead of a generic guess.
- Admin: the redirects editor words a rejected rule in the admin language instead of the server's English text.
  The reason of the answer (`details.reason` with `row`, `field` and `path`, which a current `redirects-default` sends)
  selects a text of `redirects.reason.*` in the English and German catalogs. It stands under the field of the
  row, in the save-failed banner as "Row 2: …" and in the toast, with the reserved prefix, the target of an
  automatic redirect or the target that closes a redirect loop (`redirect-loop`) filled in; a rejected list as a
  whole, also one too complex to check for loops (`too-complex`), is named in the banner. An unknown reason, a reason
  that does not belong to its field, an answer without a reason and every other error keep the server's text.
  `ApiErrorDetails` has the optional members `row`, `field`, `reason` and `path`, and `api.ts` exports
  `RedirectRuleReason`.

### Upgrading

- With `images`, `MediaItem` has the members `focus` and `framing`, each `MediaVariant` has `crop`, and
  `PublicMediaItem` has `focus`, all required: a literal of these types (a test mock, a fixture) needs them to
  pass `nuxt typecheck`.
  `KestrelImage`'s `media` prop and `pickImageSources` accept an item without `focus`.
- An image whose variants were rendered before the upgrade has no oriented dimensions in `framing` until
  kestrel plans it again (a size of it added, its spec or format changed) or a framing is saved for it. The
  crop editor measures such an original in the browser when browsers display its type; a WebP, TIFF or HEIC
  original uploaded earlier gets no "Adjust crop" until then.
- `llms.siteUrl` of `presetModuleConfig()` is gone: set `NUXT_PUBLIC_SITE_URL` to its value wherever the server
  runs. The old key fails with a message naming the variable; `kestrel upgrade fix --write` removes it
  (`preset/llms-site-url`, which runs while the project does not load yet) and the finding names the value. A hand-written `kestrel-events-queue` entry needs `indexes: ["refreshIndexes"]` in
  its `lanes` (the preset refuses it otherwise, `preset/index-exports-lane`) and gets
  `delayMs: { refreshIndexes: 1000, refreshLlms: 3000 }`; `kestrel upgrade fix --write` adds both
  (`preset/queue-lanes`). `delayMs` naming a preset pipeline that is not composed is refused
  (`preset/delay-pipeline-unknown`), and so is one that holds `refreshIndexes` or `refreshLlms` for another
  time, or leaves one of them out (`preset/index-export-delays`). `delivery.exportLlms` is not a step any more: an override of `setSettings`
  that keeps its emit loses it (`preset/settings-llms`), and an override or own pipeline whose event reaches
  `publishPage` drops it with the inline publish (`preset/override-delivery`, `preset/own-pipeline-delivery`).

- With `presetModuleConfig()` the media trash is on (`media.trashRetentionDays` defaults to 30). A delete in the
  admin then no longer calls `DELETE /api/media/:id` or `DELETE /api/media/folders/*path`: it runs `trashMedia`
  or `trashMediaFolder` and raises `media.trashed`, and `media.deleted` follows only when the item is deleted
  for good from the trash (Delete permanently, Empty trash, or the nightly `purgeExpiredMedia` at least
  `trashRetentionDays` later), never while a page still uses it. A trigger of your own on `media.deleted`, for
  example one that clears a CDN or a mirror, also needs one on `media.trashed` (and on `media.restored` to
  undo its work); an override of `deleteMedia` or `deleteMediaFolder` does not run for deletes in the admin, so
  move its steps into the trash and purge pipelines, or set `media.trashRetentionDays: 0`. An `exclude` of
  `deleteMedia` or `deleteMediaFolder` does not turn the trash off: `trashMedia`, `purgeMedia`,
  `emptyMediaTrash` and the nightly `purgeExpiredMedia` still move and delete media, so exclude them as well or
  set `media.trashRetentionDays: 0`. Restore or empty the trash before setting `0`: items left in it cannot be
  listed, restored or purged while the trash is off. `kestrel upgrade check` reports all three as
  `runtime/media-trash-deletes`.
- Admin strings: `media.selected`, `media.deleteSummary`, `media.file`, `media.files`, `media.folder` and
  `media.folders` are gone. Their texts live in `media.selection.*` (the selection count), `media.remove.*`
  (the removal dialog's titles, counts such as `media.remove.files`/`filesPlural`/`folders`/`foldersPlural`,
  and buttons) and `media.trash.*`; an override of the old keys in `shared/admin-i18n.ts` has to move to the
  new ones, or `pnpm typecheck` fails on the unknown key.
- Known devices need no new setting with the `mfa` feature: the device cookies are signed with a key derived
  from `KESTREL_MFA_KEY` and follow its rotation. Without `mfa`, set `KESTREL_DEVICE_KEY` (64 hex digits,
  `openssl rand -hex 32`) in production; without it the layer signs with a random key per process and warns
  once, so sign-ins still work but every restart, and every other instance, forgets the known devices until
  their next successful sign-in. A hand-written `kestrel-ratelimit-memory` entry boots with the known-device
  budget added to its `loginAccount` bucket, with `field` set to the login's `identifier` where it is missing,
  and with `deviceCookies` from `deviceKeys()`; `preset/ratelimit-buckets` writes `knownDevices` along with a
  missing `loginAccount`. `kestrel upgrade check` reports a project that would sign with a random key as
  `ops/device-key`.
- A hand-written module list passes `collectionsUi` (the default export of `shared/collections-ui`) to
  `presetSchemas()` as well as to `definePreset()`. Without it on `presetSchemas()`, a field the collection UI
  shows as a link has no schema and the boot fails with `no schema configured for "<collection>.<field>"`;
  without it on `definePreset()`, the server refuses to start because that field is written unchecked.
  `kestrel upgrade check` reports both as `preset/schemas-collections-ui`, and `fix --write` passes
  `collectionsUi` to both calls in `kestrel.config.ts`, importing it when needed.

### Breaking

- zod 4: `@michaelthielemann/kestrel-renderer-nuxt` depends on `zod` ^4.6.6 (was ^3.23.8) and builds its
  `configSchema` with zod 4, as Kestrel 6 requires of every module. A module of your own in
  `kestrel.modules.ts` needs `zod` ^4.6.6 as well, so one copy resolves; a `configSchema` with a node built by
  zod 3 or by a zod release older than 4.6.6 fails boot with `invalid-config-schema` and the path of the node.
  `kestrel upgrade fix --write` raises the range (`deps/zod-range`, in every `package.json` of the project,
  also where zod serves only app code; a project without modules of its own can keep zod 3 there) and rewrites
  the zod 3 forms it knows (`zod/record-key`, `zod/object-default`, `zod/describe-order`); Kestrel's CHANGELOG
  and its upgrade guide ("zod 4 schemas") list the rest. renderer/nuxt needs Kestrel 6: it imports
  `@michaelthielemann/kestrel-contracts/helpers/renderer`, which Kestrel 5's contracts do not ship, and fails to
  load against Kestrel 5. With Kestrel 6, renderer/nuxt's config keeps
  its JSON Schema, variables and default (`assets: true`); a config it refuses reports zod 4's texts
  (`Unrecognized key: "extra"`, `Invalid input: expected boolean, received string`).
- Static delivery writes `robots.txt` (and `sitemap.xml` with a site URL) under its prefix, next to the pages.
  Without `robots.policy`, `presetModuleConfig()` passes the policy `KESTREL_ROBOTS_POLICY` names, and without
  that `allow` in a production build and `disallow` under `nuxt dev`, and warns once. A production build is one
  whatever `NODE_ENV` the started process has: `nuxt build` fixes it inside the server bundle, so
  `node .output/server/index.mjs` without it allows crawlers. A staging server that runs a production build needs
  `disallow` (`KESTREL_ROBOTS_POLICY=disallow`). The Node server answers `/robots.txt` with the exported file
  (`docs/deployment.md` §7, "Index files"), but a `public/robots.txt` of your own comes first and is the one
  crawlers get from it, so remove that file to let the policy decide. A host that serves the export answers
  with the exported file, and a `robots.txt` of your own served by the web server competes with it. The first
  start overwrites a `robots.txt` or `sitemap.xml` it finds
  under the prefix: set `robots: false` (and `sitemap: false` for a sitemap of your own) before that start to
  keep yours. Once overwritten, `robots: false` leaves the exported `<prefix>robots.txt` in place; delete it by
  hand.
- Every site page sets `<link rel="canonical">` and `og:url` (with a site URL) and `og:site_name`, each with
  `tagPriority: "high"`. They replace tags of the same key from `app.vue`, a layout, a block or `app.head`, such
  as a canonical link of your own. To keep yours, give it the critical priority:
  `useHead({ link: [{ rel: "canonical", href, tagPriority: "critical" }] })`.
- On a database from 2.x, the first runs of `resumeStalePages` (cron `*/5`, once `deliveryBuildCheck` ran)
  remove once every page file (`index.<ext>`) under `site/` at a path no page owns, logging each file: the
  files an older version left behind after a failed render followed by a slug change, but also pages placed
  there by hand, such as an uploaded microsite or an older export. Paths under delivery-static's
  `reservedPaths` stay; the preset reserves `/api`, `/admin` and `/media`, and an override of `reservedPaths`
  replaces those three, so list them with your own:
  `overrides: { "@michaelthielemann/kestrel-delivery-static": { reservedPaths: ["/api", "/admin", "/media", "/microsite"] } }`.
- With `prefixPrimary = true` in `shared/model`, static delivery exports every default-locale page under its
  prefix (`/de/about`, the home page at `/de`), where its canonical link, `og:url` and `_paths` point, and the
  public reads resolve internal links in that form: `presetModuleConfig()` passes `prefixPrimary` to
  delivery-static, and `definePreset()` adds `prefixPrimary=true` to the `site.resolveLinks` rules when
  site-default has it. Nothing is exported at `/` any more: the first render of each page after the switch
  writes it under the prefix and removes the files at its old path, the root page `site/index.html` among
  them. A static host needs redirects from `/` to the default locale's home page and from the old unprefixed
  paths to the prefixed ones. An override of a public read (`resolvePage`,
  `getSettings`, `resolve<Name>`) keeps the `site.resolveLinks` rules it names: add `&prefixPrimary=true` to
  them, or its pages and navigation keep linking to unprefixed paths, which the export no longer writes. The
  server refuses to boot when a hand-written delivery-static entry's `prefixPrimary` differs from
  `shared/model`'s.
- `presetModuleConfig({ llms: { siteUrl } })` throws: the site URL comes only from `NUXT_PUBLIC_SITE_URL`.
  With `delivery`, `NUXT_PUBLIC_SITE_URL` must be an absolute `http` or `https` URL without credentials, a
  query or a fragment, or the config does not load (`presetModuleConfig: NUXT_PUBLIC_SITE_URL "…" is not a
  site URL`); a preview-link URL such as `https://user:pass@staging.example.org` that 2.x accepted stops the
  server. Without `delivery` the variable is not checked. `delivery.exportLlms` is no longer a step and stops the boot as an unknown step;
  a hand-written `kestrel-events-queue` entry without the `indexes` lane is refused
  (`preset/index-exports-lane`). "Upgrading" above lists the upgrade rules that fix each.
- `definePreset` refuses a collection named after something the preset owns, with the collection and the
  reason, so the server does not start: every permission prefix its own pipelines require (`system`,
  `images`, `insights`, `migrations`, `users`, `media`), the first segment of its own routes and the
  segment after `/admin/` (`events`, `links`, `paths`, `references`, `replication`, …) and the admin's own
  pages. Rename such a collection before upgrading; `kestrel upgrade check` reports it as
  `preset/collection-name-reserved`. The new `reservedCollectionNames()` answers the list with the reasons.
- A slug belongs to its locale: a page or mounted document is reachable in a locale only through a slug of
  its own there. A translation without one answers 404 (also with `untranslatedPages: "redirect"`, which now
  applies only to a translation that has its own slug but inherits other fields), gets no `_paths` entry,
  static page or automatic redirect, and a link to it in that locale is broken; saving it as published
  answers `400` on the slug field, through the admin and the API. Every path segment comes from a slug of
  the path's own locale: a subpage or mounted document can be published in a locale only when every page
  above it has a slug there (`400` on the parent field, the slug field for a mounted document, naming the
  page), and clearing a page's slug, removing its translation or moving a mounted collection while
  documents below are published in that locale answers `400` naming them. `kestrel upgrade data` reports
  stored translations published without a slug and documents published below a page without a slug in
  their locale as `data/translation-slug`, naming the default-locale slug to copy only where that locale is
  published.
- `GET /api/<collection>` and `GET /api/admin/<collection>` without `limit` answer at most 200 items
  (`content-default`'s `defaultLimit`, which defaults to its `maxLimit`) with the full `total`, instead of
  every match; read further pages with `offset`. The admin's lists and pickers already page.
- Rich text keeps an element's `id` only when it starts with an ASCII letter, holds at most 64 ASCII letters,
  digits, `-` and `_`, and is not `teleports`, `site-main` or an id starting with `nuxt`. The backend drops
  an id outside the pattern when it saves; `useSanitizedHtml()` drops those and the three reserved ones
  when it renders, and in the browser also sanitizes a value taken from the server's payload again. Stored
  content needs no migration: an id outside the rule stops rendering at once, and one outside the pattern
  is removed on the next save.
- A `single` collection with a workflow (a `status` enum, or one declared in `collectionsUi`) reads through
  `?status=<live>` on `get<Name>`: `GET /<name>` answers `404` while the stored document is not live. The
  admin reads and edits it through the new `getAny<Name>` (`GET /admin/<name>`, `<name>.manage`), so a role
  that edits such a single needs `<name>.manage` too. The boot check that a public read keeps its status
  filter now covers `single` collections, so an override of `get<Name>` without the filter stops the server
  with the collection and pipeline named.
- A `link` field, a collection `json` field shown as a link through `collectionsUi.fieldOverrides`, and an
  external `settings.navigation` link accept only `http:`, `https:`, `mailto:` and
  `tel:` targets or a site-relative one (`/…`, `#…`, `?…`); a save with any other target, `javascript:` and
  `data:` included, answers `400`, and a link value may no longer carry members its type does not store.
  `useLinkHref()`/`linkHrefOf()` return `null` for such a target and for an internal link whose path is not a
  site path, so the starter template's and playground's hero render no link for it. `kestrel upgrade data`
  reports stored values outside the rule as `data/link-target`. The server does not start while a field the
  collection UI shows as a link lacks `validate.check:<collection>.<field>` in its write pipelines.
- **The layer ships no binary; `kestrel` from `@michaelthielemann/kestrel-cli` checks and upgrades a
  project built on it.** Add `@michaelthielemann/kestrel-cli` to `devDependencies` at the same range as
  `@michaelthielemann/kestrel` (`kestrel upgrade fix` adds it) and run `kestrel upgrade check|fix|data`
  and `kestrel check`. The layer registers its plugin through a `kestrel` field in its `package.json`
  (`plugin`, `pluginApi`, `engine`); the CLI finds it among the project's direct dependencies. Install
  this release of the layer before running the 6.x CLI: with a 2.x layer installed, the CLI reports
  `deps/host-outdated` and `fix --write` and `data` stop before writing. `scripts/host-binary` rewrites
  scripts that still call `kestrel-web-upgrade`.

- **A module entry `presetModuleConfig()` builds no longer carries its derived config in `config`.**
  It moved to `defaults` (`{ from, values }`); `config` on that entry is `undefined` unless an
  `overrides` key names it. Code that read `presetModuleConfig(...)[i].config` directly — a build
  step, a custom module list, a test — now sees nothing there for a module the preset built. Read
  `effectiveModuleConfig(entry)` from `@michaelthielemann/kestrel` instead; it returns the same
  merged config either way.
- **Events modules are now two modules.** `kestrel-events-inmemory` is the `events@1` bus and nothing
  else; delivering event-trigger pipelines is the job of exactly one delivery module. Add
  `@michaelthielemann/kestrel-events-direct` to your module list directly after
  `@michaelthielemann/kestrel-events-inmemory`. With the `eventsQueue` feature, add
  `@michaelthielemann/kestrel-events-queue` there instead and keep the bus — `events-queue` no longer
  provides `events@1`. `presetModuleConfig()` does all of this for you, and the order inside the list no
  longer matters for events.

  Three behaviour changes: a programmatic `events.on` handler that throws now fails the run that emitted
  the event with 500 `INTERNAL` instead of being logged and ignored; with `events-queue` a programmatic
  bus subscriber no longer sees events emitted by pipeline steps, only events raised through `events@1`
  by a module; and no ordering is guaranteed between the pipelines subscribed to one event.

  **Every event a pipeline receives now carries `eventId`, `event` and `at`**, including events a module
  raises through `events@1` — `migrations.applied` gains those three fields and keeps its own unchanged.
  Use `eventId` as the dedup key. Programmatic bus subscribers still see the raw data.

  The dead-letter list now has one entry per event **and** pipeline, and each entry names its
  `pipeline`. Queue counters grow accordingly. Stored events from a previous major are delivered to
  every pipeline subscribed at the first worker tick after the upgrade; drain the queue first if that is
  not what you want — this matters in particular when several worker processes share one queue, since
  each of them fans out on its own next tick. A dead-letter row written before the upgrade names no
  pipeline; `events.listDead` reports it as `""` and the admin's System → Events tab shows an empty
  Pipeline cell for it.

  If you author your own module (not one of kestrel's) that raises an event through `events@1` from
  inside its own `setup()`, declare that event in the module's `emits`. Without it, `sortModules` has no
  reason to set your module up after the delivery module, and with `events-queue` an event raised before
  the queue exists is lost — there is nobody subscribed yet to store it.

  A `Deps` object built by hand — in a module's own tests, or when embedding the core outside
  `boot()` — now needs an `eventTriggers` property (the configured event triggers, in configuration
  order); `Kestrel["contracts"]` itself is unaffected.

- `DeadEvent` (the dead-letter list item type) gains a required `pipeline` field, naming the pipeline a
  dead-letter row belongs to; a row stored before this change reports `pipeline: ""`.

- **A preset write pipeline now has an atomic group.** `createPage`, `updatePage`, `deletePage` and
  their equivalents for every collection wrap the reference check, the content write, the revision and
  the reference/link index in `{ atomic: [...] }`: either all of them are stored or none is, closing the
  window where a step after a failed write left the database with a stored document but no revision, no
  reference index and no link index. `overrides` takes the same shape (`readonly PresetEntry[]`, a step
  name or `{ atomic: [...] }`, `PresetEntry` exported from `#kestrel/pipelines`) and an override that
  drops the group around the pipeline's `content.*` write, or around `deleteUser`'s `authn.deleteUser`,
  is rejected when the preset composes, naming the pipeline — wrap the write steps in `{ atomic: [...]
  }` or `exclude` the pipeline and define your own. Switching the grouped write to a different
  `content.*` operation on the same collection (for example `content.set` instead of `content.create`)
  still counts as keeping the group. `PresetOptions["overrides"]`, `FeatureModule["pipelines"]` and the
  collection/base pipeline builders change shape accordingly. With the `eventsQueue` feature, a
  pipeline's trailing `events.emit:` step joins the end of its group instead of running after it
  (`deleteUser` gets a group only in this mode, for its `user.deleted` subscribers) — nothing else moves
  into the group, so a step like `revisions.reportRestore` keeps merging its output after
  `delivery.publish`'s; every other single-write pipeline keeps no group in both delivery modes, since
  none has a shipped event subscriber whose loss needs undoing.

  The golden fixtures (`playground.json`, `synthetic.json`, `without-images.json`) reflect the new
  nesting; a fourth fixture, `queued-events.json`, pins the `eventsQueue` variant.

  `layers/admin`'s insights step chips render a pipeline's atomic group as one bracketed, labelled
  (`role="group"`, `aria-label`) unit, and `InsightsModule`/`InsightsPipelineStep`
  (`layers/core/app/types/api.ts`) gain `atomicScope` and `atomic` to carry it.

- **`GET /api/ready` and `GET /api/health` now read the booted instance's `health()`** instead of
  `/api/ready` probing a `count()` call and `/api/health` never failing. `health()` aggregates every
  module's own synchronous, I/O-free `health(instance)` hook (`persistence-sqlite` reports its store
  unusable, with `restartRequired: true`, only after a failed atomic-scope rollback — never lock
  contention), so neither probe can flap under write load the way probing a call's outcome could.
  `/api/ready` answers `503 { ready: false, state: "degraded", error: "<module>: <reason>", code:
  "degraded" }` whenever `health().ok` is false; `/api/health` stays `200` through booting and a
  recoverable boot failure and answers `503 { ok: false, error: "<module>: <reason>", uptimeSeconds }`
  once `health().restartRequired` is true. A restart policy already pointed at `/api/health` now has
  something to act on. `layers/core/server/utils/readiness.ts` exports `readinessFromHealth` and
  `livenessFromHealth` in place of the removed `probePersistence`.

- **Publishing is an event pipeline; the write response no longer wraps the document.**
  `createPage`, `updatePage`, `deletePage`, `deletePageTranslation` and `restorePageRevision` no longer
  contain `delivery.publish:pages`, `delivery.unpublish:pages` or `delivery.exportLlms`. Two new
  pipelines do that work instead — `publishPage` (triggered by `page.created`, `page.updated`,
  `page.restored` and, when the model is translatable, `page.translationRemoved`) and `unpublishPage`
  (triggered by `page.deleted`) — registered by the `delivery` feature alongside its existing
  `pagePublishStatus`/`publishAllPages`. A publishing error therefore no longer fails a save: the
  content, its revision and its indexes are stored, and the request answers 200 regardless of whether
  the page was actually published.

  **The page is still published before the response, in both delivery modes.** Every preset pipeline
  that ends in an `events.emit:` step now additionally runs `events.relay` right after it — not
  necessarily as the pipeline's very last step; `restorePageRevision` still ends `…, revisions.reportRestore`
  after the relay, since that step reads the group's result outside the group — which reports, and with
  `kestrel-events-queue` performs, that run's delivery. The response of a page write is the saved
  document plus `_events: { status, pipelines: [{ event, pipeline, status, attempts, dead, error }] }`
  (both `status` fields `"done" | "error" | "pending" | "queued"`, see below); it used to be
  `{ document, delivery, llms }`. `DELETE` answers
  `{ _events }`. Read the publish status per locale from `GET /admin/publish-status/pages/:id` as
  before — the write response no longer carries it. `SaveResponse<T>` is gone from the exported API
  types; `RevisionRestoreResponse` is the document plus `restore?` and `_events?`.

  **Only publishing keeps its head start with the queue.** `presetModuleConfig()` derives the
  events-queue module's `relayPipelines` as `publishPage`/`unpublishPage` when `delivery` is on, `[]`
  otherwise — the queue's relay claims only those rows, bounded by the new `eventsQueue.relayMs` config key (default
  5000), so a page publish or unpublish still completes before the response goes out. Every other
  event-triggered pipeline — `anonymizeAuditUser` and `reassignRevisionAuthor` on `user.deleted`,
  `auditAuth` on `login`/`logout`, `generateImageVariants` on `uploadMedia` — is left to the worker from
  the moment the request returns; `_events` reports it as `"queued"` instead of `"done"`/`"error"`. Pass
  `overrides` naming the `kestrel-events-queue` module to relay a wider or narrower set, or `"all"` for
  the previous behaviour of every subscriber running inline, bounded by the same budget.

  **A content field name must not start with `_`.** That namespace belongs to the members the system
  merges onto a document — `_locale`, `_links` and `_translations` already, `_delivery` and `_events`
  now. A
  model with such a field fails at boot, naming the type and the field.

  If you deliver a second collection yourself, add the two pipelines and their triggers the same way;
  the preset wires `pages` only, as it always has.

  In the admin: `layers/admin/app/actions/steps/api.ts`'s `isSaveResponse`/`apiWrite` special case is
  gone — `apiWrite` reads the response's `_events` member directly. `deliveryRemember` is replaced by
  `deliveryRefresh` (refetches `/admin/publish-status` after a page save, so the live lamp reads the
  authoritative endpoint in both delivery modes) and `deliveryToast` (a toast when `_events.status` is
  `"error"` or `"pending"`, naming the retry route for the active delivery mode); the delete action
  toasts the same way when unpublishing a deleted page failed. The events tab's dead-letter table gains
  a Run column next to the Pipeline column the previous release added.

- A new base pipeline `eventsDeliveryStatus` answers `GET /admin/events/delivery` (permission
  `system.manage`), the deliveries the active event-delivery module gave up on; it collides with a
  consumer pipeline or route of that name. `InsightsManifest` gains a required `warnings`,
  `UserDeleteResponse` a required `_events`.

- `EventRelayStatus`'s `status` and `pipelines[].status` gain a fourth value, `"queued"`, for a
  subscriber the queue's relay selection leaves to the worker (see relay selection above). An
  exhaustive `switch` over either union needs a case for it.

- `MediaItem` (`layers/core/app/types/api.ts`, generated from the backend's OpenAPI document) gains a
  required `variantCounts: { done, pending, error, failed }`. Code that builds a `MediaItem` by hand
  now needs the field.

- **The admin resolves every route from the booted schema's capabilities instead of a hard-coded path
  or role table.** `GET /api/admin/schema` now names, per collection and by verb, and for every other
  pipeline reachable over HTTP, the `{ method, path }` the caller may use — a pipeline removed by
  `exclude`, dropped from a consumer's trigger list, moved to another path, or gated by an
  `authz.require` permission the caller's role does not have, is left out; the corresponding control is
  hidden instead of failing on click. The schema is caller-specific and must not be cached: the admin
  refetches it on login, on logout, after the signed-in user's own role changes, and on a 403 from any
  kestrel route other than the schema route itself.

  `useAuth()` loses `can`, `isAdmin`, `roles` and the module-level `canWithRoles`; use
  `useCapabilities().has(pipeline)` or `.hasVerb(collection, verb)` instead. `ActionDeps` gains a
  required `capabilities` field (a `CapabilityResolver`); build it with `useActionDeps()` instead of
  constructing `{ api, t, toast }` by hand. `ApiClient`, `ApiCall` and `UploadTransport` now take an
  `ApiRoute` (`{ method, path }`) from `useCapabilities()` instead of a path string; `useApi()` itself
  is unchanged and still takes a path. Admin code calls it only through `useAdminApi()` (routes) or,
  for `useAuth()`/`useSchema()` themselves, directly — the two composables `useAdminApi()`'s own reauth
  interceptor is built from, so they cannot call `useAdminApi()` without a circular import. `mediaFileUrl` moves off `useApi()` onto
  `useCapabilities().mediaFileUrl(id)`, returning `null` when the caller cannot download media (a
  placeholder icon renders in its place). `AdminSchema` gains a top-level `capabilities` map and each
  collection gains its own `capabilities` object; anything constructing an `AdminSchema` by hand (tests,
  fakes) needs both. A preset override of `adminSchemaModel` that drops `authz.describePipelineAccess`
  now fails at boot. The server also refuses to start unless `login`, `logout` and `me` are reachable at
  their fixed routes (`POST /login`, `POST /logout`, `GET /me`; an alias next to the fixed route is
  fine) — the admin calls them before it has read its capabilities. Requires
  `@michaelthielemann/kestrel-authz-roles` with `authz.describePipelineAccess`.

  Visible behaviour: a collection whose list pipeline the caller may not run no longer appears in the
  rail; before, it appeared and failed on open. Every control gated on a verb the schema does not grant
  is hidden the same way — a collection's own update/delete/translation-delete, the bulk bar's
  publish/unpublish/delete, the singleton form's save (the form is read-only without `set`), every media
  write control (upload, new folder, rename, move, delete) and the media viewer's save/delete, and the
  `/admin/media` and `/admin/insights` pages themselves — instead of rendering an enabled control that
  fails on click with a generic error. The images tab now appears with `images.read` instead of
  `images.manage`, with its manage buttons hidden rather than disabled; the redirects tab follows
  `redirects.read` instead of the `admin` role; the users, replication, migrations and events tabs
  follow their own `*.manage` permission instead of the role name `admin`.

  A new `layers/admin/app/**/*.{ts,vue}` lint rule (`kestrel/admin-api-routes`) bans a path literal
  passed to the admin API client, a hand-built `{ method, path }` route object, a raw `/api` URL outside
  `apiUrl()`, and any admin call to `useApi()` outside `useAdminApi()`/`useAuth()`/`useSchema()`; admin
  page routes (`navigateTo`, `NuxtLink`) are unaffected.

- **Breaking (admin client): the reauth interceptor no longer patches the global `$fetch`.**
  `installAdminClient()` used to replace `globalThis.$fetch` with a wrapped instance carrying the 403
  refetch/401 redirect logic; `useAdminApi()` now builds its own `$fetch.create()` with that interceptor
  attached directly, and never touches the global. Consequences: a public-layer or consumer `$fetch`
  call made in the same browser tab after visiting the admin is never intercepted by admin logic — even
  by coincidence, even if it answers 401 or 403; every `useAdminApi()` call carries the interceptor
  regardless of whether `layouts/admin.vue` (and therefore `installAdminClient()`) has run yet, since
  the interceptor no longer depends on install order at all; and a dev server module reload cannot wrap
  the global fetch a second time, since nothing wraps it. `installAdminClient()` now only installs the
  dev style guard. `useApi()` itself reads the plain, unpatched `$fetch` again.

- `referencesPrecheck`'s `allowed`/`target` options are replaced by a single `capability: (ctx) =>
  Capability | undefined`, taken directly from the schema instead of resolved separately; the same
  change applies to `PreviewDeleteInput.allowed` and `PreviewMediaDeleteInput.allowed`, both now
  `capability`. `PrecheckReport` and `BatchDeleteReport` gain a required `verifiable: boolean`, true
  once a reference check was actually attempted (as opposed to skipped because the collection has no
  reference route at all) — anything constructing either type by hand needs it.

- `useSchema()`'s state gains a required `generation: number`, bumped only by `clear()` (logout, login,
  an identity change), used to discard an answer that arrives after a newer `clear()` superseded it;
  `refresh()` no longer clears the schema first — it keeps serving the current one until the new answer
  replaces it in one assignment, so a 403-triggered refresh cannot blank a still-valid schema mid-flight
  or unmount an open editor. `SCHEMA_PATH`, previously an auto-imported global in
  `composables/useSchema.ts`, is gone; `utils/reauth.ts` builds its own local schema-route path from
  `LAYER_ROUTES.schema` instead.

- `RedirectHit` (`layers/core/app/types/api.ts`) is now derived from the generated 200 response of
  `GET /site/{path}` instead of hand-written; its `status` narrows to `301 | 302 | 307 | 308` instead of
  `number`.

- **Media have one URL on every host: `/media/<id>/<name>`.** Media items carry it as `path`, next to
  `variants[].path`, plus `available` (whether the item may be put into content yet), and no longer carry
  `key`, `checksum` or `status` (the `MediaStatus` type is removed). `presetModuleConfig()` sets
  `publicPath: "/media"` on `media-default` and `images-default` (`images-default` used `/api/media`);
  with the `delivery` feature both modules also keep public copies under `site/media/`, so the static
  export holds every media file an anonymous visitor may read, at the same URL as the live site. The
  server answers `/media/**` itself, next to the `/api` mount; the API under `/api/media` is unchanged.

  - Build no media URL from an id. `pickImageSources` returns `item.path` for an item with no matching
    variant and otherwise links the named variant's `path` and planned dimensions whatever its state —
    it used to build `/api/media/<id>/file` and link only a `done` variant. An item can be inserted into
    content only once its variant paths exist, so a page never needs a republish for a variant to appear.
    `KestrelImage` sets `aspect-ratio`/`object-fit: cover` on a linked variant. A page's `og:image` now
    comes from its share image's `path` (`useMediaItem`, a stable `media:<id>:<locale>` key, a 404
    resolving quietly to no image). The admin's `useCapabilities().mediaFileUrl` and `useApi().mediaVariantUrl`
    are removed, and `KestrelMediaThumb` takes `path` instead of `id`. Code that built
    `/api/media/<id>/file` itself must read `path` from the item instead.
  - Listing media or its folders (`GET /api/media` without `ids`, `GET /api/media/folders`) now requires
    a signed-in caller and answers `401` to a public request; reading one item by id stays anonymous.
  - The media picker and the media field refuse to add an item whose `available` is `false`
    (`isInsertable`, `layers/admin/app/utils/media-insert.ts`); the picker shows it as not selectable and
    keeps polling until it settles, without reopening the dialog, and the upload tile shows "Processing…"
    until then. "Use selected" checks the newly picked items once more and, if one turned unavailable,
    names it and adds nothing. Ids a field already holds are never gated: the field keeps a stored id
    that is unavailable (with a hint), the picker lets it stay selected or be deselected, and it never
    blocks adding other items.
  - With `eventsQueue`, placing an upload's variant paths (`planImageVariants`, main lane) and rendering
    them (`generateImageVariants`) are two pipelines connected by the new event `images.planned`;
    `generateImageVariants` runs in the queue's own `variants` lane (`events-queue`'s `lanes` config), so
    a render never blocks placing the next upload and a batch of uploads becomes insertable file by file
    without waiting for the renders behind it. Without `eventsQueue`, `generateImageVariants` still runs
    inline in the upload request. Deleting a medium removes the file before its image variants
    (`deleteMedia`, `deleteMediaFolder`); an override of either pipeline must keep that order.
  - `deleteMediaFolder` now ends by raising `media.deleted` with the ids of the removed items (`id` is
    `null`); a pipeline of yours triggered by `media.deleted` now also runs for a folder deletion.
  - `listMediaFolders` now requires a signed-in caller (`authn.requireUser`, was `authn.identifyUser`).
  - With `delivery`, anonymous visitors must be granted `media.read` (the playground config and the
    project template already do) or the server refuses to start.
  - Page slugs `api`, `admin` and `media`, and locales of those names, are rejected.
  - The Node boot check that used to log a mismatched `images-default.publicPath` now fails the boot
    outright (`assertMediaPaths`), and checks more: both media modules answer on `/media`, the trigger
    table can reach `media.serve`/`images.serve` there, and, with `delivery-static`, both modules have a
    `publicCopy` under its export prefix and its `reservedPaths` contains `/api`, `/admin` and `/media`.
    For a hand-written module list: set `publicPath: "/media"` on both media modules, add
    `publicCopy: { prefix: "site/" }` to both and `reservedPaths: ["/api", "/admin", "/media"]` to
    `delivery-static`, and remove its `media` option, which the module no longer accepts.
  - System → Delivery gains "Repair public media copies" next to "Re-render all pages", backed by the new
    `repairPublicMedia` pipeline; the copies are also checked by a nightly cron, `syncPublicMedia`.
  - Static hosting: route `/media/` to the site export like the pages, with the security headers and the
    cache rules `docs/consuming-kestrel-web.md` §8 spells out (an original is cached for a year, a variant
    path revalidates on every request until its render replaces the placeholder there).
  - `presetModuleConfig()` refuses to build when `media-default` ends up with `publicCopy` set (the
    `delivery` feature sets it) and allows `image/svg+xml` without the `sanitizeSvg` feature enabled: an
    unsanitized SVG is public at the same origin as the admin. The check reads the configuration after
    `overrides` are applied and matches types exactly as `media-default`'s own boot check does
    (`mediaTypeAllowed` from `@michaelthielemann/kestrel-contracts/helpers/mediaType`: case and parameters are
    ignored, `*` and `*/*` match every type, `image/*` every image type, and a malformed pattern nothing).
    Add `sanitizeSvg` to `features` or deny the type in `media.deniedTypes`.
    `create-kestrel` preselects `sanitizeSvg` and adds it whenever `delivery` is chosen.

- **A statically delivered site no longer calls `/api` after it loads.** The exported HTML carries
  `data-kestrel-delivery="static"` on `<html>`. On such a page, following a link fetches the target page's HTML
  from the static host and takes the page's data from it instead of calling `/api/site/…`; when that page is
  missing, redirected, or from another build, the browser loads the target page as a document instead. Every
  public page now carries `data-kestrel-build` on `<html>` for that check. Run **Publish all** after upgrading.
  The live site is unaffected.

- On a statically delivered page, `useApi()` no longer sends GET or HEAD requests. It rejects with an `ApiError`
  (status 404, code `STATIC_DELIVERY`) and logs a warning naming the path. Data a page needs must come from
  `useAsyncData`/`useFetch` with a key that does not change between server and browser — never `useId()` — and
  that contains the locale when the data depends on it. Following a link carries over those results only;
  `useState` values are computed again in the browser. Code that needs live data after load calls `$fetch`
  against a route your static host forwards. Other methods are sent as before. The rules are listed in
  `docs/consuming-kestrel-web.md` §8.

- `useSiteSettings()` stores its data per locale under `site:settings:<locale>`. Replace
  `refreshNuxtData('site:settings')` and similar calls with the locale key. The page's own data is keyed by its
  site path (`site:/about` whether the browser opened `/about` or `/about/`), and its
  language links by page id and locale (`site:locales:<id>:<locale>`).

- A media item the public layer loads for display keeps its public fields only (`id`, `path`, `filename`,
  `contentType`, `size`, `width`, `height`, `alt`, `title`, `description`, `provenance`, and per variant `size`,
  `width`, `height`, `format`, `path`). `useMediaItem()` returns that shape (`PublicMediaItem`), and
  `KestrelImage` and `pickImageSources` accept it. Everything a page's data holds is published with the page, on
  the live site and in the static export, so keep your own `useAsyncData` results to what visitors may see.

- `renderer-nuxt` refuses to publish a page whose payload is not embedded in the HTML (a route with an `isr` or
  `cache` rule) or that is not rendered on the server, with `RENDER_FAILED` naming the cause. Such pages could not
  hydrate on a static host.

- **Pages are re-rendered as soon as content they show changes.** With `delivery`, saving the settings, an
  entry of any collection, a page or a media item marks every published page whose last render read it, and
  a media item whose image variants changed does the same; marked pages are rendered right away — with
  `eventsQueue` by the queue's worker, one job per page and language, otherwise by a background loop in the
  same process. A save never waits for them; the saved page itself is still published before the response.
  - `setSettings` and every single collection's `set<Name>` write inside an atomic group and emit
    `settings.updated` / `<name>.updated`, with or without `delivery`; an override must keep the group.
  - `llms.txt` is rewritten in the background after the pages it summarizes: `PUT /settings` and page saves
    answer without `_llms`, and neither the save nor the queue's main work waits for the export.
  - **Re-render all pages** (`POST /admin/publish-all/pages`) queues every page and answers at once with
    `{ marked }` instead of `{ documents, live, errors }`; System › Static delivery shows the progress.
    `PublishAllReport` is `{ marked }`. It no longer repairs media copies; use **Repair media copies**, which
    the nightly job also runs.
  - After every deploy, the first start re-renders every page in the background; "Publish all" after a
    deploy is no longer needed.
  - What a page reads during server rendering through `/api` is what it depends on; data from other servers
    or from a cache kept across requests is not tracked.
  - A hand-written module list needs `dependencies: { render, rendererReadsDocument: true }` on
    `kestrel-delivery-static` (`render: "events"` with `kestrel-events-queue`, `"background"` otherwise);
    `definePreset()` refuses a mismatch, naming the key. With the queue it also needs the `lanes` of
    `lanesFor(features)` on `kestrel-events-queue` (`pages` for page renders and `llms.txt`, `variants` for
    image variants), so re-renders never delay uploads, publishing or the login audit; `definePreset()`
    refuses a queue entry without `lanes`, a lanes config that keeps page renders or image variants out of a
    lane of their own and one that names a pipeline it does not compose. `presetModuleConfig()` sets both.
  - With `delivery`, `definePreset()` refuses an override that drops an `events.emit:` step a dependents
    pipeline listens to (`settings.updated`, `<name>.updated`, a page or media event), naming the pipeline.
  - A save response's `_events` also lists the dependents pipeline it started (`queued` with the queue, so
    `_events.status` becomes `"pending"`); read a page's own publishing from its `publishPage` or
    `unpublishPage` entry.

- `presetModuleConfig()` derives the references target of a `ref` field with `to: "media"` as
  `{ media: true }`, the files `media-default` serves through `media@1`, instead of
  `{ collection: "media_items" }`.

- **Visitors without a session receive only the fields `anonymousFields` grants**, and a public page keeps
  that shape in its data for every viewer, signed in or not: a page carries no `createdAt` or `updatedAt`
  (`useSitePage()`, the page's `site:` data). The preset grants, for the content types and media
  `roles.anonymous` may read, every model field and the public media fields and file headers, and the
  redirect rules; a media item's `folder`, timestamps, `available` and `variantCounts`, a variant's `bytes`
  and `state` and every other file header are cut. `presetModuleConfig()` takes the `exclude` and
  `overrides` you give `definePreset()` as its new `pipelines` option and derives no grant for a resource
  whose every preset read they exclude or override without its field step; pass one
  `PresetPipelineChanges` object to both, as the template now does, or the server does not start when you
  exclude every read of an anonymously readable resource. Set `roles.anonymousFields` in
  `presetModuleConfig()` to grant a resource differently, field by field (an empty list removes it);
  `roles.fields` gives a role its own grants. Show a date on a page through a field of your content model.
  - A hand-written module list adds `anonymousFields` to its `authz-roles` entry, or the server does not
    start; `presetModuleConfig()` sets it.
  - A pipeline override of a public read (`resolvePage`, `readPage`, `listPages`, `getSettings`,
    `getMedia`, `listMedia`, the media file routes, `renderRedirects`, `getRedirects`, a collection's
    `list`/`read`/`get`) that anonymous callers reach must end with the preset's
    `authz.fields:<resource>?shape=<shape>` step; otherwise the server does not start and names the
    pipeline. So must a pipeline of your own that anonymous callers reach, with a grant for its resource.
  - `MediaItem` is the signed-in media answer; `PublicMediaItem` and the new `PublicPageDocument` are the
    API's anonymous answers. The generated 200 of a public read is a union of both answers; read one through
    `FullOf<'getMedia'>` or `AnonymousOf<'getMedia'>` (only an operation with an anonymous answer). `previewPageDocument()` takes the preview document
    alone and returns a page without timestamps; a preview snapshot no longer carries `updatedAt`.
  - A step that throws answers `unexpected <ErrorName>` instead of its message, and a step that ends a run
    with `ctx.done()` needs `terminalOutput` (kestrel 6).

- The admin schema's `SerializedCollection` no longer carries `pageLike` (derived from `"slug" in
  fields`). It now carries `routed`, `published` and `hasSlug`, decided in one place instead of from the
  collection's field shape: `routed` comes from `isRoutedCollection`, which names the collections the
  preset routes into the public `resolvePage` route — by collection name, only `"pages"` today, the same
  check `collectionVerbs` already used; `published` is true when the collection's `publishStatus`
  pipeline both exists and actually booted (has an HTTP trigger), independent of the calling user's
  access; `hasSlug` is the plain field check the slug column used to key off. A collection that carries a
  `slug` field but no delivery pipelines (for example a plain `news` collection) no longer loads a
  publish status or shows delivery toasts in the editor; only `pages` wires that way today.
  `validateReservedFields` now requires `title` and `status` on a collection that is `routed` or
  `published`, not on one that merely has a `slug` field. `serializeCollection`/`serializeCollections`
  take this routing information as a required parameter (moved before the existing `customTypes`
  parameter) instead of defaulting it, so a caller must decide it rather than silently skipping the
  reserved-field check.
- **A page's public path is unique, not its slug, and `site-default` owns it** ([`docs/paths.md`](docs/paths.md)).
  `presetModuleConfig()` configures `site-default` with `routes.pages` (the home slug, and the pages
  workflow's live status as `liveWhen`), `prefixPrimary` and the server's reserved paths, and gains the
  options `homeSlug`, `prefixPrimary` and `paths.maxCascade`. Every page write ends its atomic group with
  `site.indexPath:pages` and runs `site.announcePaths` right after it; a save that takes a held path
  answers `409 CONFLICT` naming the path, its locale and the page holding it. The public page list and
  read end with `site.attachPaths:pages?reachable` before their field cut, the admin ones with
  `site.attachPaths:pages`, and every page answer carries `_paths` (granted to anonymous callers).
  `pages.slug` must not be `unique`; the playground and the `create-kestrel` template drop the flag, and
  the reserved-segment value schema on page slugs is gone (a reserved path is a slug field error from
  `site-default`, now on the full path). An override of a page write, list or read that lacks these steps
  fails to boot; `kestrel upgrade fix` inserts them (`preset/override-path-steps`). A hand-written
  module list must configure `site-default`'s `routes` the same way.
- The server refuses to boot when `site-default`'s `prefixPrimary` or home slug differs from `shared/model`'s
  `prefixPrimary`/`homeSlug`: pass both to `presetModuleConfig()` (and `homeSlug` to `definePreset()`, checked
  as `preset/home-slug`), as the playground and the `create-kestrel` template do.
- With a mounted collection, `settings.mounts` is required: a `PUT /api/settings` without it answers 400
  instead of resetting the assignment for every locale.
- `isRoutedCollection(name, model)` (from `#kestrel/pipelines`) takes the collection's model: `pages` and
  every multi collection declaring `mount: true` are routed. `delivery-static` delivers the routed collections
  only; a collection that merely carries `slug`, `status` and `body` is no longer exported. The admin's
  `buildAdminSchema()` takes the preset's model as `collections` to read the mount flag. `routes` is a
  reserved collection name. With a mounted collection, `resolvePage` can answer `{ route: { type } }` and
  `PublicSiteResponse` gains `RouteHint`.
- The preset's default `session.minPasswordLength` is 12, as in `kestrel-authn-multi`. It applies when a
  password is set: an existing shorter password still logs in. The admin's password fields ask for at
  least 12 characters.
- `envBlobstore()` passes `allowInsecureEndpoint: true` to the S3 blobstore when
  `KESTREL_S3_ALLOW_INSECURE_ENDPOINT=true`; without it, a plain `http://` `KESTREL_S3_ENDPOINT` outside
  loopback stops the boot (a `kestrel-blobstore-s3` rule). The documented `/api/` forwarding from a static
  host proxies over TLS with certificate verification and passes the forwarding headers.
- `definePreset()` refuses a `kestrel-replication-sqlite` prefix or a `kestrel-backup-blobstore` key that
  overlaps a public prefix (`site/`, or the `prefix`/`publicCopy.prefix` of `delivery-static`,
  `redirects-default`, `media-default`, `images-default`), with `preset/private-prefix-public` from
  `checkPreset()`. `docs/deployment.md` lists which blobstore keys may be public and gives a bucket policy
  that serves `site/*` only.
- `create-kestrel` preselects the `ratelimit` feature, so a scaffolded project limits failed logins per
  client address (five per minute), also with `--yes`. It asks for an admin password of at least 12
  characters and refuses a short list of well-known passwords.
- The admin no longer reads or writes the session cookie: the login response sets it as
  `__Host-kestrel_token` (`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`), logout removes it, a cookie
  named `kestrel_token` is no longer read (everyone signs in once more), and every admin request relies on the browser sending it.
  `useApiToken()` and `TOKEN_COOKIE` are removed from the admin composables, and `sessionStateFor()` answers
  the session state alone. A `POST`, `PUT`, `PATCH` or `DELETE` to `/api` authenticated by the cookie must
  come from the same origin, and a non-JSON request body is answered 415. The site is served over HTTPS in
  production (see the deployment guide's reverse-proxy section); `session.secureCookie: false` in
  `presetModuleConfig()` is for a plain-HTTP development host only.
- Creating, changing, deactivating, activating and deleting users, setting a password, anonymising a user's
  audit entries and restoring a replication point need a password check from the last five minutes: those pipelines run
  `authn.requireRecentAuth:300` and answer `403 REAUTH_REQUIRED` otherwise. The new `confirmPassword`
  pipeline (`POST /me/confirm-password`, rate-limited with the `ratelimit` feature) renews the check, and the
  admin asks for the password in a dialog and repeats the action. `setPassword` refuses the caller's own
  account.
- A signed-in account without a configured role may only sign out and read its own identity: the preset runs
  `authz.requireRole` after `authn.requireUser` in every pipeline but `me` and `logout`, consumer overrides
  included, so `GET /api/admin/schema` and every other route behind a login answer it 403, and the admin shows
  it a notice with the sign-out instead of the navigation. Listing the media library and its folders needs
  `media.list`; `presetModuleConfig()` adds it to every role that grants `media.read`, and the admin shows the
  library only to a caller who may list its folders. The
  schema composable's `SchemaOutcome` gains `'forbidden'` and its state a `forbidden` flag.

- **Forwarding headers count only from a trusted proxy.** The new `NUXT_KESTREL_ACCESS_TRUSTED_PROXIES`
  (`kestrel.access.trustedProxies`, addresses or CIDR ranges, default loopback) lists the peers whose
  `_TRUSTED_HEADER` or `X-Forwarded-For` is read, for the IP allowlists, `ctx.ip` and rate limits alike; any
  other peer is judged by its own address. A proxy that does not connect over loopback (a container
  setup, a proxy on another host) must be listed. A request from a trusted proxy without the configured
  trusted header is refused with 403 even when no allowlist is set, and with `_TRUST_PROXY` a trusted
  proxy's request without `X-Forwarded-For` has no client address instead of the proxy's; only
  `GET /api/health` and `GET /api/ready` still answer without the trusted header, judged by the peer
  address against the `site` list and with `{ ok }` or `{ ready }` alone. A request from an untrusted
  peer that carries the forwarding header is logged once per peer and hour, and `check`'s new info rule
  `ops/trusted-proxies` names each project file that sets `_TRUSTED_HEADER` or `_TRUST_PROXY` without
  `_TRUSTED_PROXIES`. **Upgrading:** find the address your proxy and your platform's health check
  connect from and list it in `NUXT_KESTREL_ACCESS_TRUSTED_PROXIES` unless it is loopback. The server
  utility `clientAddress` is replaced by the core's `clientIpResolver`.
- `UploadTransport` takes an options object as its third argument, `{ onProgress?, signal?, timeoutMs? }`,
  instead of a bare progress callback. A transport that replaces `useUploadTransport()` reads the callback
  from `options.onProgress`, aborts the request when `options.signal` aborts and gives up after
  `options.timeoutMs`. `UploadStatus` gains `'cancelled'` and `'skipped'`, and a file over the upload
  limit is `skipped` rather than `failed`. `useMediaUpload()` calls `onError` for every failed file, a 401
  included, and never for a skipped one.
- The media library's upload list is replaced. `MediaUploadQueue` is removed; `MediaUploadPanel` and
  `MediaUploadRow` take its place. `MediaToolbar` has no `status` prop, since the panel is the only live
  region for uploads, and gains `quietCount`, which turns off the live region of its file count.
  `useMediaLibraryUploads()` takes `root`, the library element, and `listedIds`, the ids of the listed
  files, instead of `onError`, and returns `followUp`, the image-variant line, in place of `status`.
  Neither it nor `useUploadTiles()` returns `queueRows`; `useUploadTiles()` takes `listedIds` too.
  `uploadStatusLine` and `UploadStatusInputs` are removed from `useMediaUpload`. An app that overrides one
  of these components or reads one of these fields moves to the panel.
- The admin translation keys `media.uploading`, `media.uploadUploaded`, `media.uploadFailed`,
  `media.uploadSkipped`, `media.uploadError`, `media.tile.announceUploaded`, `media.tile.announceReady`,
  `media.tile.announceFailed`, `media.upload.desc` and `upload.tooLarge` are removed, so an override of
  one of them is reported as an unknown key. The upload dialog's description uses `media.upload.descOne`,
  `media.upload.descCount`, `media.upload.skippedOne` and `media.upload.skippedCount`, and finished image
  variants are announced with `media.upload.variantsReady` and `media.upload.variantsFailed`.
  `media.uploadTooLarge` and `media.uploadUnsupported` receive only the file size or the content type as
  `{detail}`, and `media.upload.dismiss` reads "Dismiss {name}", since it also dismisses a cancelled or
  skipped file.
- `updateUser`, `deactivateUser` and `deleteUser` run `authn.updateUser`, `authn.deactivateUser` and
  `authn.deleteUser` in an atomic group, with and without the `eventsQueue` feature, so two admins who
  demote, deactivate or delete each other at the same time leave one admin and the other request answers
  `409 LAST_ADMIN`. An `overrides` entry for one of the three pipelines that runs the step outside a group
  is refused like a content write that loses its group (`preset/override-drops-atomic-group`); wrap the step
  in `{ atomic: [...] }`.
- The boot check of the workflow status filter covers every `site.resolve:<collection>` and
  `site.resolveLinks:<collection>` step of a collection with a workflow: a step that does not carry
  `<field>=<live>` fails the boot, unless it runs after `authn.requireUser` as a signed-in preview.
  kestrel's site-default refuses the same override against the `liveWhen` `presetModuleConfig()` derives.
- `roles.anonymous` takes read permissions only (`<collection>.read`, `media.read`): kestrel's authz-roles
  refuses `*`, `<collection>.*` and every other permission there when the server starts. Replace a wildcard
  with the reads it stood for.
- The preset hands kestrel's redirects-default the paths the server answers itself or Nuxt's tooling reserves as
  `reservedPaths`: `/api`, `/admin`, `/media`, the build assets path, `/__nuxt_island`, `/__nuxt_error`, `/_ipx`
  and `/_preview`. The build assets path is `/_nuxt` unless the site moves it: `presetModuleConfig()` takes it
  from the new option `buildAssetsPath`, by default from `NUXT_APP_BASE_URL` and `NUXT_APP_BUILD_ASSETS_DIR` as
  they are set when the server starts. A site that moves the build assets at build time, in `nuxt.config.ts` or
  through those variables, sets `buildAssetsPath` to the joined path, such as `/assets`, or sets the same variables
  at start too. System → Redirects refuses a source that equals, lies below or, through a wildcard, can match one
  of them (`/admin/x`, `/*/login`) with the row's message. A rule already stored under one is neither applied by
  the Node origin nor exported to `redirects.json`; the server logs each skipped row. Check the rules under
  System → Redirects against the list before upgrading. A wildcard in the first segment (`/*/old-page`) always can match a reserved
  path: write the rule once per prefix (`/de/old-page`, `/en/old-page`). `/administration`
  stays allowed. `overrides` for redirects-default can replace the list.
- `POST /admin/users/:id/revisions/reassign` (`retryReassignRevisionAuthor`) and
  `POST /admin/users/:id/audit/anonymize` (`retryAnonymizeAuditUser`) answer 409 while `:id` still names a
  user, active or not, and 400 when it is not a UUID. Both run `authn.requireAbsentUser` first (the audit route
  after its check of a recent password), and both raise `user.revisionsReassignRetried` or
  `user.auditAnonymizeRetried`, which the new pipeline `auditUserRepairs` records with `audit.recordActor`: the
  audit log shows who ran the repair without naming the deleted user. The responses carry `_events` now.


### Changed

- The layer's `@michaelthielemann/kestrel*` dependencies are `^6.0.0`. `create-kestrel` 6.0.0 asks for this
  release of the layer and for Kestrel 6.
- The `ratelimit` feature's default `login` bucket allows 20 requests per client address and minute instead of
  five. It counts every request to `POST /api/login` and `POST /api/login/second-factor`, successful ones
  included, and a sign-in with a second factor takes two of them, setting one up three; several people signing in
  from one office address no longer lock each other out for the rest of the minute. A `login` bucket set through
  `presetModuleConfig()`'s `ratelimit` option or written into a `kestrel-ratelimit-memory` entry keeps its own
  limit.
- The `create-kestrel` starter labels its pages collection, fields, status choices and the Hero and Prose block
  fields in English and German, so a German admin interface shows German labels.
- `useSanitizedHtml()` applies one allowlist on the server, during server rendering and in the browser; the lists
  and the attribute rules come from `@michaelthielemann/kestrel-contracts/helpers/html-allowlist`, the helper
  the backend's `format: html` sanitizer uses. A link whose `target` is anything but `_self`, in any letter case,
  gets `rel="noopener noreferrer"` and loses `opener`. A `data:` link and a link or image source that starts with
  two slashes or backslashes are dropped (`data:` stays allowed for `img[src]`). The server trims the spaces
  around an attribute value, as the browser does, so both produce the same markup. In the browser, `data-*` and
  `aria-*` attributes and attributes the tag does not carry no longer survive, as they did not on the server;
  `data-kestrel-broken` stays on links on both sides.
- The `nuxt` peer range and the `@nuxt/kit` dependency are ^4.6.4 (were ^4.5.2): Nuxt 4.5.x and 4.6.0 to 4.6.3
  carry published advisories in `nuxt`, `@nuxt/nitro-server`, `@nuxt/schema` and `@nuxt/vite-builder`. A site on
  an older Nuxt 4 raises its own `nuxt` to ^4.6.4; `create-kestrel` writes that range into a new project.
- Dependency ranges: `dompurify` ^3.4.17 (was ^3.4.14), `sanitize-html` ^2.18.1 (was ^2.17.7) and `devalue`
  ^5.9.3 (was ^5.9.1); each floor is the first release without a published advisory. `sanitize-html` 2.18
  declares `engines.node` >=22.12.0, inside the layer's own >=22.18.0.
- `create-kestrel` writes `overrides` into a new project's `pnpm-workspace.yaml` that resolve `glob@13` as
  ^14.0.2 and `minimatch@10` as ^11.0.1: Nuxt's Nitro server reaches both through `@vercel/nft` and `archiver`,
  and every release of glob 13 and minimatch 10 carries a published advisory. A site on pnpm adds the same
  entries to its own `pnpm-workspace.yaml` for a `pnpm audit` without these findings. A site that lints with
  `@nuxt/eslint` and whose lockfile pins `eslint-plugin-import-x` below 4.18.0, the first release that loads
  against minimatch 11, runs `pnpm update --depth Infinity eslint-plugin-import-x` (with `-r` in a workspace) or
  resolves its lockfile from scratch: `pnpm install` keeps the pinned release. `docs/consuming-kestrel-web.md`
  (§11, "Entries a new project has in pnpm-workspace.yaml") lists the lines an updated project copies.
- The `pnpm-workspace.yaml` that `create-kestrel` writes ignores one advisory through `auditConfig.ignoreGhsas`:
  GHSA-gcqx-w48m-w2h4 in `deepmerge`, reached only through Nuxt's development toolchain (`nitropack` >
  `@rollup/plugin-node-resolve`) and absent from a production build. `nuxt` is a dependency, so
  `pnpm audit --prod` reaches it too. `ignoreGhsas` has no expiry date: remove the entry once a fixed `deepmerge`
  release resolves or Nuxt no longer pulls `deepmerge`, and review it no later than 2027-02-13.
- Media library and picker: "Delete" moves files and folders to the media trash instead of deleting them, so
  their files keep using storage until the nightly purge, 30 days later by default
  (`media.trashRetentionDays`; `0` keeps the final delete behind a dialog). A page that shows a trashed item
  is published without it, and the item comes back with its URL on restore; when the page is re-rendered
  between the two depends on `delivery`. Without the trash, the final delete now tries every selected item,
  reports each failure and reloads once at the end instead of stopping at the first failure.
- Redirects: `redirectRules` grants `from` next to `pattern`, `target` and `status`, so `GET
  /redirects.json` and `PublicRedirectRule` carry each rule's wildcard path; the `redirects.rules` schema
  refuses a `from` longer than 512 characters and more than 1000 rules. The Node origin matches `from` in time proportional to
  the path; "Redirects at the edge" describes the same for the njs handler and the cost of the `map`
  variant.
- Media: an upload declared as an image type or PDF whose bytes are another type is treated as that
  type (so SVG or HTML markup sent as `image/png` is refused by the default `deniedTypes`), and image
  variants are rendered only from originals whose bytes match their stored type.
- The editor's save and delete messages report only the publishing of the page itself, not other background
  work started by the same save.
- The dashboard shows how many event deliveries failed for good and links to System → Events: the
  queue's dead letters, or with inline delivery the failed deliveries of the process that served the
  page. `/api/ready` and `/api/health` answer as before.
- System → Events is available with inline delivery too; it shows the failed deliveries of this process,
  since when, and a pointer to Insights → Live.
- The insights page lists the boot warnings of the instance above its tabs, each with every context
  field it carries.
- Deleting a user reports a failed follow-up task (revision reassignment, audit anonymisation) instead
  of a success message. Otherwise the toast names the outcome, the user the writing now belongs to or the
  anonymised author reference, and says that follow-up tasks carry it out in the background while the
  events queue still holds one (new admin messages `users.deletedAnonymizedQueued` and
  `users.deletedReassignedQueued`).
- The `eventsQueue` feature now boots with no event trigger in the manifest at all — an idle queue is a
  valid configuration, not an error; `presetModuleConfig()` + `definePreset()` no longer throw for it.
- `create-kestrel`: new projects enable `eventsQueue` by default, so an upload answers as soon as the
  file is stored and its image variants render in the background worker; existing projects keep their
  mode.
- `presetModuleConfig()` no longer sets `persistence-sqlite.acquireTimeoutMs` to a fixed `15000`; left
  unset, the module derives it as `busyTimeoutMs` plus a 10 second margin (`15000` with every default in
  place), so raising `busyTimeoutMs` through `overrides` no longer risks a value at or below the fixed
  `acquireTimeoutMs`, which would have failed to boot.

- `deleteMediaFolder` now calls `media.listFolderItems` instead of the deprecated `media.folderItems`;
  behaviour is unchanged.

- `layers/core/app/types/api.ts`: `MediaItem`, `ReplicationStatus` and `ReplicationSnapshotResult` are
  now plain aliases of the generated OpenAPI response types instead of widening a subset of fields to
  required — the backend now declares those fields required itself, so the widening is redundant. The
  published field optionality is unchanged for `ReplicationStatus` and `ReplicationSnapshotResult`;
  `MediaItem` gains the new required `variantCounts` field described under Breaking.

- `layers/core/app/types/api.ts` no longer imports types from a backend package's `impl` subpath; the
  types it used to take from there (media, images status, delivery status, replication) are now aliases
  of `layers/core/app/types/openapi.generated.ts`, generated from the preset's OpenAPI document with
  `pnpm generate:api-types`. `pnpm test` fails if the generated file is stale. The exported field
  optionality of `ReplicationStatus` and `ReplicationSnapshotResult` is unchanged from the previous
  release; `MediaItem` gains the new required `variantCounts` field described under Breaking.
  `scripts/generate-api-types.ts` now boots the same content model as `playground/`
  instead of a near-duplicate of it, so the collection names behind the generated types (for example
  `pages`, which decides `PublishStatusEntry`) have one source; this drops the script's unused `news`
  scaffold collection and has no effect on any exported type.
- Admin: the origin label ("AI-generated", "Partly AI-generated", "Origin unknown") no longer sits on the tiles
  of the media field, where it covered the remove and crop buttons, nor in the media picker. The media library
  shows it as a `KestrelUiBadge` on the grid thumbnail's top right corner, clear of the checkbox and the menu
  button, and beside the filename in the table.
- Admin kit: `KestrelUiButton` gives every styled variant and `icon` a dedicated disabled state instead of a flat
  opacity. The new tokens `--color-disabled-bg`, `--color-disabled-text`, `--color-disabled-border` and
  `--color-disabled-icon` (base, light and dark; the label stays at 3:1 or better) make a disabled `ghost`,
  `danger-ghost` or `icon` button clearly weaker than an active one; a disabled `danger-ghost` label takes
  `--color-disabled-icon`, which is lighter (light theme) or darker (dark theme) than `--color-danger` and at least
  1.4:1 away from it in both themes. The unstyled `bare` variant keeps
  the look of its call site and only gets the `not-allowed` cursor. A disabled button, or a link with `disabled`,
  never shows a hover state and has the `not-allowed` cursor; a raw element with a kit class and the `disabled`
  attribute gets the same look. A disabled link renders without a destination, always carries `aria-disabled="true"`,
  `tabindex="-1"` and `role="link"`, and neither navigates nor runs an `onClick` listener of the caller (`@click` and
  its `.once`, `.passive` and `.capture` forms; `@click.right` and `@click.middle` compile to `contextmenu` and
  `mouseup` and still run). A button that is `loading` is never styled as disabled, even
  with `disabled` set, in every variant; it is dimmed to 60 % opacity with a progress cursor.
- The admin layer sends `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: same-origin`,
  `X-Content-Type-Options: nosniff` and a `Permissions-Policy` that turns off camera, microphone, geolocation,
  payment and USB on every route under `/admin`, as a route rule of `layers/admin/nuxt.config.ts`. The public
  site and `/api` are unchanged, and no Content Security Policy is set. A page on another origin can no longer
  embed `/admin` in a frame; the editor's preview frames the public site from the same origin and keeps
  working.
- `create-kestrel` writes `.env` readable and writable by its owner only (mode `0600`), also when `--force`
  replaces an existing file. The help and the README say that `--admin-password` is visible in the process list
  while the command runs and recommend `KESTREL_ADMIN_PASSWORD` instead.
- With `--pm pnpm`, `create-kestrel` pins `packageManager` in the new `package.json` to the pnpm release this
  repository runs, and its `pnpm-workspace.yaml` sets `minimumReleaseAge` (three days), `trustPolicy: no-downgrade`
  (not applied to releases older than 90 days, `trustPolicyIgnoreAfter`) and `blockExoticSubdeps: true`. `@michaelthielemann/*` is listed in `minimumReleaseAgeExclude`, so a freshly
  published `kestrel` or `kestrel-web` installs at once. With `npm`, `yarn` or `bun` the project has no
  `packageManager` field.

### Fixed

- System → Users: the row menu of an account without a set-up second factor offers **Issue enrollment code**, so an
  enrollment code that was lost or mistyped after a reset can be replaced; the earlier code stops working. The
  account is signed out everywhere, as with a reset. New i18n keys: `users.issueEnrollmentCode`,
  `users.issueEnrollmentCodeTitle`, `users.issueEnrollmentCodeConfirm`, `users.issueEnrollmentCodeDone` and
  `users.issueEnrollmentCodeFailed`.
- System → Users: when kestrel refuses to reset the caller's own second factor or issue them an enrollment code,
  the dialog says so in the admin language (new i18n key `users.cannotResetOwnFactor`) instead of showing the
  backend's message.
- Admin sign-in: the code fields of the second-factor step and of setting up a factor send the code without blanks
  and hyphens, so a time-based code typed the way authenticator apps show it (`123 456`) is read as its six digits
  and not counted as a wrong code.
- Media library: the "Variants failed" chip on a tile wraps instead of being cut off on a narrow tile, and its tooltip
  and screen-reader text point to System → Images, where the failed variants are retried. Users who cannot open that
  tab or retry variants are told that an administrator can retry them. The i18n keys `media.tile.variantsFailed` and
  `media.tile.variantsFailedHint` are replaced by `media.tile.variantsFailedRetry` and `media.tile.variantsFailedAsk`.
- Media library: the table and the viewer show the dimensions of an image after its EXIF rotation, matching the
  crop editor, the variants and the site, instead of the stored width and height of the file.
- Media picker: opened a second time on the same page, it starts in the folder last browsed instead of the top
  level, and no longer overwrites the remembered folder with the top level.
- Media library: opening a file with a double click leaves its selection as it was, also when the file is already
  selected alone or inside a multi-selection. The second click of the double click no longer toggles the selection,
  and a click that deselected the file is undone when the double click opens it.
- Crop editor: a number field in which the value already shown is typed again no longer stays on that value while
  the crop moves; leaving a field applies what was typed, and the editor no longer counts an unchanged value as an
  unapplied edit.
- Media library: after several selected items are deleted, focus lands on the first remaining item after the
  focused one; it no longer skips ahead by the number of items removed before it.
- Redirects editor: a rule whose "To" points at an address that is already redirected automatically is described
  as a chain of two redirects, with the advice to point at the final address, instead of as a loop.
- Admin slug field: a site whose `homeSlug` is not `"home"` shows its start page with an empty slug and saves an
  empty slug as that `homeSlug`, as it does for `"home"`. `GET /api/admin/schema` returns `homeSlug`.
- Page slug: a top-level slug that is a language code of the site (`en`, `de`) is flagged under the field while
  it is typed, as a reserved segment already is. The refusal of such a slug and the `409` of a path another page
  holds show in the admin language, in the field and in the form error, instead of the server's English text.
- Public media: `HEAD` on `/media/<id>/<name>`, on a variant and on `/api/media/<id>/file` answers 200 with the
  `Content-Type`, `Content-Length` and `Cache-Control` of the `GET` instead of 404. The API answers `HEAD` on
  every route it answers `GET` on.
- Admin page tree: in a language a page has no path in, the row reads "no path" instead of showing the path of
  another language.
- Insights module page: the "event hook" and "atomic scope" badges are as wide as their text instead of
  spanning the whole header.
- System → Images: on a tall window the sections below the image sizes follow the table directly instead
  of leaving the free height as a gap above them.
- `/api/health` and `/api/ready` report `uptimeSeconds` as the whole seconds since the server process started,
  the same value on both, not the time since the first request to each route.
- Users: a save or create that carries a role the backend is not configured with shows "Unknown role(s): …" with
  the rejected names (new admin message `users.unknownRoles`) instead of the backend's
  `authz.validateRoles:roles: unknown role name(s)`. The hint under the roles of the edit dialog
  (`users.rolesHint`) says that only configured roles are accepted. `ApiErrorDetails` carries the rejected
  names as `unknown`, and the failure `apiRequest` hands to `onError` carries the failing `step`.
- System → Replication: "Restore to this point" on a row of the restore points restores the database to that
  row's time. It sends the row's `at` together with its generation; the newest state of the generation is no
  longer what the next start comes up with.
- Slug field: a path problem the path preview names shows as one note in the admin language (a first segment
  that is a language code, a path under one the server uses, a page above without a slug in the language, a
  taken path, otherwise "the address is not valid") instead of the server's English text, and no note shows
  while the field already shows its own hint for a reserved or language-code slug. New admin messages
  `field.slug.reason.locale`, `.reserved`, `.parentWithoutSlug`, `.taken` and `.invalid`.
- `/api/health` and `/api/ready` answer `HEAD` with the status of the `GET` and no body instead of 404.
- Media library: the "Variants failed" chip shows on the tile of a file whose variants failed also after a reload
  or in another session, from the variant counts of its list entry, not only in the session that uploaded it.
- System → Images: the confirmation of "Retry failed variants" names the failed variants in total and says that
  a variant whose original cannot be decoded stays failed, instead of promising to put all of them back to
  pending.
- Admin page tree: in a language other than the primary one, each row shows the page's title in that language,
  sorted by it; a page without a title there shows the primary language's title marked with its code, as in the
  list view, instead of every row showing the primary language's title.
- Admin layout: at 320 CSS px no admin page scrolls sideways or cuts off a control (WCAG 1.4.10 Reflow). The
  main area contains its visually hidden labels; the head of the settings and redirects tabs, the section heads
  of the images tab, the collection list bar and the media toolbar wrap; `KestrelUiButtonGroup` no longer shrinks
  below its widest option; the facts of the inline events tab wrap their labels. On a short viewport the editor
  of the settings and redirects tabs keeps at least 16rem and the tab scrolls to the automatic redirects below it.
- Admin layout: the rail brand link and the account menu trigger are named after the text they show, so their
  accessible name satisfies WCAG 2.5.3 (Label in Name), expanded and collapsed.
- Media picker: a file deleted while the picker is open no longer reaches the field on "Use selected"; a pick
  that is gone when the selection is checked is named, dropped and not inserted. In a multi-pick the context
  menu acts on the picks instead of a second, hidden selection.
- Media uploads: a failed file no longer holds up or affects the others, and no file stays waiting for
  good. Every request settles once, as done, failed or cancelled. A request without an answer fails as a
  timeout after two minutes plus the time to send the file at 32 KiB/s. A callback that throws no longer
  ends the run, and files added during a run join it. An expired session stops the run: that file and the
  ones still waiting say "Session expired", and the panel asks once to sign in again in another tab, with
  a link that opens the sign-in page there. Until the next upload succeeds, the library neither refreshes
  nor polls image variants, so no request sends the page to the sign-in form and the files stay to be
  retried. A refused file names the reason in the admin's language with only the useful detail, such as
  "File type not allowed (application/octet-stream)" or "Too large (6.0 MB, limit 5.0 MB)", never the
  server's module prefix. A failure without an error answer from kestrel names its cause (no connection,
  timeout, server unavailable, refused as too large) together with the HTTP status. A 2xx answer that is
  not a JSON object, or that arrived through a redirect to another address such as a proxy's sign-in page,
  fails instead of counting as uploaded. The toolbar's file count includes the files uploaded since the
  last refresh. Closing the media picker aborts the running upload and drops the waiting ones. No toast is
  raised per failed file. After a retry from a grid tile, keyboard focus moves to the uploaded file once
  the library lists it.
- The layer's `kestrel` CLI plugin and the model reader behind `kestrel upgrade data` compile TypeScript in
  memory only; they no longer keep a transpile cache under the system temp directory, where another local
  account could have placed files that the next `kestrel check`, `explain`, `manifest`, `openapi` or
  `upgrade` would load.
- The admin's `<html>` element carries a `lang` attribute with the admin language, so screen readers
  pronounce the admin in the right language (WCAG 3.1.1).

- A media file or page used only inside a content block could be deleted: the delete guard saw
  top-level `ref` fields such as `shareImage` but not a block's `media` or `relation` field, in a
  `multiple` field, a repeater or a nested block. The generated block schema marks those fields with
  `"x-kestrel-ref"`, and `presetModuleConfig` hands the `json` field schemas to `references-default`
  (with `watch` outside production; a production build hands it the bundled schemas, as the validator
  gets them), so such a delete answers 409 and the media library names the page
  before deleting. `media` and every multi collection are always reference targets. Existing content
  needs no manual step: `references-default` rebuilds its index at the first boot after the upgrade and
  whenever targets, fields or the block schema change.
- The `references` feature wires every generic multi collection, not only mounted ones: its writes are
  checked and indexed, its deletes guarded (409 while a page or block still points at the document) and
  unindexed, and it gets `<name>Referrers(Many)`, which the admin's delete dialog reads. `setSettings`,
  `setRedirects` and every generic single re-index after their write, so an internal link there guards
  its target page and never outlives an edit.

- The editor preview iframe now loads the public site's layout CSS in a production build. Its route
  is rendered client-side only, so a stylesheet reachable exclusively through the lazily loaded
  default layout was never part of the initial page load; it is now registered as global app CSS.

- The media library upload tile no longer announces "uploaded" to screen readers when a session
  expires mid-upload. `useMediaUpload` now fires its `onReady` callback only once an item's status
  reaches `done`; a failed upload (including the swallowed 401) shows its failed state without a
  false success announcement.

- The `[...slug]` page now loads site settings and the share-image media item in parallel instead
  of one after the other, cutting one round trip off every public page render.

- `useReferrerLabels` now logs a lookup failure instead of silently falling back to the raw reference
  key the same way it does when the caller simply has no `readAny` capability for that collection. The
  fallback text is unchanged; only a genuine failure is now visible in the console.

- The editor's delivery-retry toast now names the Events or Delivery tab from the save or delete
  answer's own relay status (`pending`/`queued` only ever come from the events queue) instead of a
  separate `useFeatures().has('eventsQueue')` check. A delivery that fails outright still names the
  Delivery tab, since the answer alone cannot tell a queue failure from a direct one.

- `MediaVariantChip`'s "stalled" wording is no longer a distinct chip state alongside the backend's
  `pending`/`failed` — kestrel reports neither a "stalled" variant status, and the timeout that decides
  it is a client-side observation (`useVariantWatch`'s ten-minute limit), not something the backend owns.
  It is now a `stalled` flag on the `pending` state instead of a third value of `state` itself.

- The status-filter check that boot runs against every workflow-bearing collection now runs before
  `kestrel.start()` instead of after. A failure used to leave crons and, with the `eventsQueue` feature,
  the queue worker running while `/api/*` answered 503; it now stops the process from starting them at
  all.

- `kestrel upgrade`:
  - A `checkPreset()` problem code (already prefixed `preset/` at the source) no longer gets a second
    `preset/` prepended onto its finding id and rule when no more specific rule owns it (`preset/preset/…`).
  - `addModuleEntryConfigProperty` no longer doubles a comma when the object it inserts into already ends
    in a trailing one (`llms: {…},` followed by the new property landed as `llms: {…},\n  , newProperty`).
  - `static/unstable-key` also catches a `watch` on a variable bound to `useSiteLocale()`'s own result
    (`const locale = useSiteLocale(); …; watch: [locale]`), not only an inline `watch: [useSiteLocale()]`
    call; its message now names a project-relative path instead of the scratch directory's absolute one
    (`responses/delivery-async` and `static/server-cache` had the same leak and are fixed the same way).
  - `ops/publish-all` no longer depends on the layer's package.json range: it used to go silent the moment
    that range was bumped to `^3.0.0`, which the docs' own upgrade steps do before the rest of the
    migration is done, hiding the note exactly while it still mattered. It now fires whenever `delivery`
    is on, regardless of any package.json range.
  - `site/media-paths` no longer reports a missing `publicPath` on `media-default`/`images-default`: both
    modules default it to `/media` themselves, which the real boot already accepted, so the finding was a
    false positive against the raw, unparsed config. It also says nothing at all while `delivery-static`
    still has its old `media` option set — `modules/delivery-media` already reports (and, with the layer's
    `mediaWiring`, often fixes) that same wiring, so a project in that state no longer sees the same
    problem reported twice, with two different suggestions.
  - A multi-line module or preset-override config keeps its own indentation and comma style when an edit
    adds a property to it, instead of collapsing onto the object's closing line or leaving a stray comma.

- `sanitizedHtmlKey` is no longer auto-imported into consumer server or app code — it moved out of
  `layers/public/app/composables` into a plain module `useSanitizedHtml` imports, since nothing but its
  own test called it as a global.

- Documented the `server/utils` exports that Nitro auto-imports into consumer server code and were
  missing from this file: `adminBootstrapProblem`, `assertAdminBootstrapRoutes`,
  `bootWithAdminBootstrapCheck`, `buildCapabilities` and its types, and `schemaFromRun`.
  `AdminSchemaSources.triggers` and `.access` are required, not optional — building an `AdminSchema`
  needs the caller's pipeline access to compute capabilities.

- A preset `overrides` entry that keeps `events.relay` but places it before the pipeline's own
  `events.emit:` step is now rejected the same way an entry that drops the atomic group already is.
  Previously the guard only checked that `events.relay` was present somewhere in the list.

- `DeadEvent`, `UserDeleteResponse`, `InsightsModule`, `InsightsPipelineStep` and `InsightsBootWarning` are
  now derived from the generated OpenAPI types instead of hand-written duplicates, so they can no longer
  drift from what the API actually returns. `InsightsModule` gains the `emits` field the API always sent.

- The admin schema builder no longer imports `PipelineVerdict` from `kestrel-authz-roles`'s internal
  `/impl` subpath. It is now a local type derived from the same list its type guard checks, exported
  from `admin-capabilities`.

- The insights configuration table no longer collapses into a one-character-wide path column with
  overlapping header labels at phone width. It sizes its columns to their content and scrolls
  horizontally instead of shrinking; a long value or default now wraps within a bounded width rather than
  forcing every column to nearly nothing.

- The public site resolver replaces the current history entry when it follows a redirect hit, so the
  browser's Back button no longer returns to the redirecting path. A response that is neither a redirect
  hit nor a page is now rendered as an error instead of as an empty page, and a page whose content model
  has a field literally named `redirect` is no longer mistaken for a redirect hit.

- The insights graph and the admin sidebar now work at phone width: the sidebar collapses to icons
  below 640px and expands as a dismissible overlay instead of covering the page, and the interactive
  graph is replaced by a readable list of modules and connections instead of an empty pane.

- The record editor's header action row no longer clips invisibly at narrow or dense widths. It now
  wraps instead of overflowing, and below 640px the less-frequent actions (version history, undo, redo,
  and the publish/unpublish toggle) collapse into an overflow menu; Save, Cancel, Delete and both status
  lamps stay directly visible and operable. The action row moved into a new `RecordHeaderActions`
  component.

- The blocks editor's stacked layout (tree/preview/fields, below 1100px) no longer lets its columns
  grow past the available width: the single grid track is now floored at `0` instead of sizing to its
  widest pane, so the live preview scales down correctly and the page-fields panel — and its inputs —
  stay fully visible instead of running off the right edge with no scrollbar to reach them.

- `/admin` no longer keeps the browser's default 8px body margin. The admin layout marks `<body>` with
  an `admin-body` class only while it is mounted, and the admin stylesheet zeroes the margin under that
  class; the public site is unaffected.

- The block editor's live preview no longer flickers its zoom level when the preview pane's own
  vertical scrollbar toggles on and off. The preview's stage now reserves scrollbar-gutter space
  unconditionally, so the width it measures for the auto-fit zoom calculation stays the same whether
  or not a scrollbar is actually shown, removing the feedback loop between the two.

- `POST /admin/users/:id/revisions/reassign` and the `reassignRevisionAuthor` listener on `user.deleted`
  now verify the reassignment target through `authn-multi` before touching any revision: an id naming no
  user or an inactive user is rejected (404 or 400) instead of being written straight into the author
  field. A caller-supplied `name` is ignored; the canonical username is looked up fresh at the moment of
  reassignment, closing the gap where a target valid at delete time could have been deactivated or
  removed by the time a retry or a queued listener runs.

- `createUser` and `updateUser` now reject an unknown role name in `roles` with 400 `VALIDATION` and
  `details.unknown` before writing anything, instead of silently creating or updating a user with a role
  that grants no permission.

- Deleting a record of a collection with no references route (anything other than pages) no longer
  shows "References could not be verified" on every delete; the precheck now runs only for a collection
  that actually has one, and reports a genuine lookup failure separately from "not applicable here". A
  caller without the reference-check capability on a collection that does have one (for example a role
  missing `pages.manage`) now sees no warning either, since the check cannot run for them — the server's
  own `references.guard:pages` step still refuses the delete regardless of what the dialog showed.

- `useSanitizedHtml()` now keys its `useAsyncData` call by a hash of the input instead of `useId()`, so
  the server and client compute the same key regardless of how many other components ran first, and the
  client reuses the server-rendered sanitized HTML instead of recomputing it against live data on a
  static export.

- A block field of type `media` or `relation` with `multiple`/`many` set now validates and saves an array
  of ids, matching the `choice` field's existing behaviour, instead of always requiring a single string
  and rejecting every save of the field.

- After switching the language, the header shows the site title and navigation of the new language, and the
  language switch marks the new language as the current one.

- A statically delivered page opened with a trailing slash (`/about/`) no longer requests `/api` while it
  hydrates.

- The public site no longer leaves the browser's 8px body margin around the page, which showed as a light
  frame in dark mode. The default layout, and the error page for any path outside `/admin`, mark `<body>`
  with a `site-body` class while they are mounted (`useSiteBodyClass()`), and `site.css` zeroes the margin
  and paints the body with `--site-bg` and `--site-fg` under that class; the admin is unaffected. The
  `--site-*` variables and the other site tokens are now defined on `body.site-body`, which `.site`
  inherits from, so setting them on `.site-body` re-themes the page and the body alike.
- The IP allowlists judge the path the API routes: dot segments, literal or `%2e`-encoded, are resolved
  before the admin/site scope is decided, so `/api/x/../users` counts as `/api/users`, and the API answers
  400 to such a path.
- The IP allowlists are enforced for a server listening on a Unix socket (`NITRO_UNIX_SOCKET`): such a
  connection counts as loopback and the trusted header decides. Only Nitro's in-process requests during SSR,
  publishing and static delivery pass unchecked. Without `_TRUSTED_HEADER` or `_TRUST_PROXY` the server
  warns at start, since no request there has a client address.
- A path preview is redacted by the pipeline the request was routed to rather than by its path, so a
  trailing slash or a percent-encoded character in the path no longer returns the titles of documents the
  caller cannot manage.
- Admin: System → Replication scrolls when its content does not fit, so the restore point table keeps a minimum
  height and stays reachable on small screens while the staged-restore and restore-result notices are shown. The
  generation wraps at narrow widths instead of being cut off, the tab never scrolls sideways, and after a
  restore the restore result notice takes focus, so it is in view and announced.

## 2.0.1 – 2026-09-21

### Changed

- Documentation and changelog wording. No behaviour change.
- `create-kestrel` 5.0.1 asks for this release of the layer.

## 2.0.0 – 2026-09-20

### Breaking

- `definePreset` now validates collection names against `^[a-z][a-z0-9_]*$`, the pattern
  `kestrel-content-default` and `kestrel-validate-jsonschema` require, instead of
  `^[a-z][a-zA-Z0-9]*$`. A camelCase name such as `blogPosts` used to pass config-time validation and
  then fail the boot with `content/default: invalid type name "blogPosts"`; it is now rejected where
  it is written, with a message that says why. Rename such a collection to `blog_posts` — the change
  is a rename of the content type, so existing records need a data migration. Underscores, which the
  backend has always accepted, are now accepted here too.

- The preset moves user deactivation from `DELETE /users/:id` to `POST /users/:id/deactivate`, the
  counterpart of `POST /users/:id/activate`, and gives `DELETE /users/:id` the new `deleteUser`
  pipeline, which removes the user for good. A consumer with its own `triggers`, `overrides` or
  `exclude` list that named `deactivateUser` behind `DELETE` keeps its own mapping and has to move it
  itself; a consumer on the preset gets the new routes with the next build. Needs
  `@michaelthielemann/kestrel-authn-multi` 5.5.0 or newer for the `authn.updateUser` and
  `authn.deleteUser` steps.

### Added

- Deleting a user now decides what happens to what they wrote. `DELETE /users/:id` takes an optional
  `{ reassignTo }` — the id of another active user — and answers
  `{ ok: true, reassignTo: { id, name } | null }`; `deleteUser` emits `user.deleted` with
  `?with=result`, so the listeners see the target. The `revisions` feature adds
  `reassignRevisionAuthor` on that event plus `retryReassignRevisionAuthor`
  (`POST /admin/users/:id/revisions/reassign`), the `audit` feature adds `anonymizeAuditUser` plus
  `retryAnonymizeAuditUser` (`POST /admin/users/:id/audit/anonymize`), both behind `users.manage` and
  both idempotent, so a failure seen in Insights → Live can be repeated. Needs
  `@michaelthielemann/kestrel-revisions-default` and `@michaelthielemann/kestrel-audit-persistence`
  5.8.0 or newer.
- The delete dialog in System → Users asks what happens to the author reference: anonymise it (the
  default) or transfer it to another active user, picked from a list that leaves out the account
  being deleted and every inactive one. Content and version history stay either way, which the dialog
  says; an unusable (400) or unknown (404) target is shown as a localized message and the user
  survives it. The history dialog names an anonymised author "Deleted user".
- `presetModuleConfig({ audit: { retentionDays } })` passes the retention to `audit-persistence` and
  is what adds the `pruneAudit` cron (`45 3 * * *`, rescheduled through `schedules`); without it
  there is nothing to prune and the cron stays out.
- Field types of your own, declared once and usable on a collection field *and* on a block prop. An
  optional `shared/field-types.ts` exports `defineFieldTypes({ color: { storage: "text", schema: { … },
  empty: "#2266cc" } })` (from `#kestrel/collections-ui`) as its default export and is reachable as
  `#kestrel/field-types`. Pass it to `presetModuleConfig` and `definePreset` as `fieldTypes`:
  `presetModuleConfig` maps each declared type onto its `kestrel-content-default` storage type before
  the model reaches the content module (an undeclared type name now throws naming
  `collection.field`), `presetSchemas` emits the JSON-schema fragment inline as `"<collection>.<field>"`,
  and the preset inserts `validate.check:<collection>.<field>` before `content.create`/`update`/`set`,
  so an invalid value answers `400 VALIDATION` with `details.fields` and the admin shows it on the
  field. `block-schema.ts` uses the same fragment for `field("color")` props instead of the open `{}`
  default branch. `GET /api/admin/schema` reports the declared type name plus the storage type, the
  admin's component and empty-value registries are reactive, `empty` is registered for you, and a
  field whose type has no component yet renders the storage type's component with a note rather than
  an inert placeholder. `playground/` carries a worked colour field; `docs/field-types.md` is the
  reference.
- The admin's own strings are a consumer extension point: an optional `shared/admin-i18n.ts` exporting
  `defineAdminI18n({ en: { … }, fr: { … } })` as default (`#kestrel-admin/i18n/define`) is merged into
  the shipped catalogs at startup, key by key. A shipped language keeps every key the file does not
  name, any other tag adds a language to the account menu's language switch, and a key it leaves out
  falls back to English at lookup time. A key no catalog defines fails the typecheck, and the dev
  server warns about one that only appears at runtime. `de.ts` is now typed against the keys of `en.ts`,
  so a missing or stray translation fails `pnpm typecheck` and `parity.test.ts` names it. With no
  stored choice the admin starts in the first of `navigator.languages` that has a catalog (`de-AT`
  matches `de`); the cookie still wins once set. The switch shows each language's own name with a
  `lang` attribute. `{count}` interpolation is unchanged and there are still no plural forms.
- New package `create-kestrel` (`packages/create-kestrel`, 5.0.0):
  `pnpm create kestrel my-site` scaffolds a consumer of this layer — locales, features, blobstore and
  a bootstrap admin whose password is stored only as a scrypt hash in `.env`. It has no runtime
  dependencies, runs from `.mjs` without a build, and pins the generated `package.json` to the layer
  and engine versions this repository uses (`packages/create-kestrel/versions.json`, derived by
  `scripts/create-kestrel-versions.mjs` and guarded by a test and by `prepack`). `--yes`, `--name`,
  `--pm`, `--locales`, `--features`, `--blobstore`, `--admin-user` and `--admin-password` (or
  `KESTREL_ADMIN_PASSWORD`) make it non-interactive. The release workflow publishes it alongside the
  layer; it keeps its own version number.
- New feature `revisions` on `@michaelthielemann/kestrel-revisions-default` (`revisions@1`): every save
  of a `multi` collection records a full snapshot with author, locale and status. The preset inserts
  `revisions.record:<c>` directly after `content.create:<c>`/`content.update:<c>` and the matching
  `remove`/`removeTranslation` steps after their content step, adds `<c>Revisions`, `<c>Revision`,
  `label<C>Revision` and `restore<C>Revision` under `/admin/<c>/:id/revisions…` (read needs
  `<c>.manage`, label and restore `<c>.write`), and `pruneRevisions` on cron `15 3 * * *`. The restore
  pipeline is derived from the collection's own `update` pipeline, so a restore is an ordinary save and
  republishes exactly when the restored state is live. `presetModuleConfig` gains a `revisions` option
  (`keep`, `maxSnapshotBytes`, `pruneOnWrite`, `maxLimit`) and a `collectionsUi` option, from which it
  derives the module's `statusField`/`liveStatuses` so "never prune a state that was live" follows a
  custom workflow.
- The record editor gains a version-history button left of Undo (feature on, record saved,
  `<c>.manage`). It opens the page's versions as a git-like tree: `layoutRevisions` turns the parent
  pointers into lanes, branch colours, head and live markers, rendered as a keyboard-operable listbox
  (Arrow/Home/End/Enter, roving tabindex) that names every marker in words as well as colour and
  collapses to indentation at phone width, with paged loading. The details pane shows time, author,
  origin, status, size, a field and block diff against the current editor state, the version name
  editor and "Restore this version" behind a confirmation that warns about unsaved changes. A version
  older than a model change is restored anyway: the fields the model no longer has are named as "left
  out" and the ones it gained since as "not covered", before the restore, in the confirmation and in
  the toast, and a validation failure on the restored body lists the validator's own problems.
- Insights gains a first tab, "Config" (`InsightsConfig.vue`, `?tab=config`): every config variable of
  every module, grouped by module, with path, type, required flag, effective value, default and
  set/default/missing status, a filter over module name, path and visible value, and a link from each
  group heading to the module page. The value comes from `ConfigVariable.value` of
  `@michaelthielemann/kestrel` 5.6.0 or newer; a variable the backend marks `redacted` — or that an
  older backend only marks `secret` — shows a lock icon and the word "redacted" instead of a value, in
  the Value and the Default column, and is left out of the filter. Long values ellipsize with the full
  text in `title` and get a copy button from 24 characters on. `value` and `redacted` are optional in
  `InsightsConfigVariable`, so an older backend renders an em dash instead of failing. Modules without
  a config variable sit behind a collapsed disclosure. The module page's config table
  (`InsightsConfigVariables.vue`) is the same component and therefore gained the Value column too.
  A bare `/admin/insights` lands on the first tab of the strip (`DEFAULT_TAB` is `TAB_IDS[0]`), which
  is now `Config`; `?tab=` deep links are unchanged.
- System → Images lists the variants that gave up (`SystemImagesFailures.vue`): the total plus the most
  recent ones with media item, size, attempts, error and time (relative, absolute in `title`), from
  `readStatus`'s new `failed: { variants, recent }` of `@michaelthielemann/kestrel-images-default` 5.6.0
  or newer. `ImagesStatus.failed` is optional, so an older backend renders the empty state. The
  "Retry failed variants" button confirms, then runs the `imagesRetryFailed` action against
  `POST /admin/images/retry-failed`, toasts how many variants across how many media items were queued
  again, reloads the status and restarts the job polling.
- The preset pipeline `retryFailedImages` (`POST /admin/images/retry-failed`, `authn.requireUser`,
  `authz.require:images.manage`, `images.retryFailed`) in the `images` feature and in
  `staticPipelineNames`. A consumer that wants the images module's new `renderTimeoutMs` sets it through
  `presetModuleConfig`'s `overrides`, which is the only images config surface the preset exposes.
- `KestrelUiTabList` (`components/ui/TabList.vue`): the roving-tabindex `role="tablist"` strip the system
  and insights pages built by hand. It owns the `ui-tabs`/`ui-tabs__item` classes and the active-tab
  styling; both pages now render it instead of hard-coding `ui-btngroup__item` on a `KestrelUiButton`
  without rendering `ButtonGroup`, which also removes the duplicated arrow/Home/End key handling and the
  `data-state="active"` value that never matched the kit's `[data-state='on']` rule.
- Insights → Live shows a "Recent failures" table (`InsightsFailures.vue`) above the pipeline counters:
  time, pipeline, trigger, status, code, step, message and run id of the last failed runs, newest
  first, from `stats().recentFailures` of `@michaelthielemann/kestrel-insights` 5.5.0 or newer. The
  message wraps, every other long value ellipsizes with the full text in `title`, and an empty state
  covers both "nothing failed yet" and a backend that answers without the field —
  `InsightsStats.recentFailures` is optional in `#kestrel-admin/types/api`.
- The preset pipelines `updateUser` (`PATCH /users/:id`, `authn.requireUser`,
  `authz.require:users.manage`, `authn.updateUser`, `events.emit:user.updated`) and `deleteUser`
  (`DELETE /users/:id`, the same guard, `authn.deleteUser`, `events.emit:user.deleted`), both in
  `staticPipelineNames`. `authn-multi` guards the last active holder of `users.manage` itself
  (409 `LAST_ADMIN`) once an `authz@1` module is configured, which `presetModuleConfig` always does.
- Admin, System → Users: the row cogwheel gives way to an actions menu (`KestrelUiActionMenu`) with
  Edit, Activate/Deactivate and Delete. `UserEditDialog.vue` renames a user, sets their roles
  (a checkbox group over every role in use, extendable with a free role name), switches the account
  active and optionally sets a new password with confirmation — each part only sends its own request
  when it changed. `UserDeleteDialog.vue` is the delete confirmation. Both refuse the signed-in
  user's own account up front, and the backend's `LAST_ADMIN`, `CONFLICT` and self-protection
  answers appear as localized messages (`utils/user-errors.ts`).

- `GET /api/admin/schema` (consumer-visible): the content model, collection UI, workflow and features in
  one answer, `{ locales: { all, primary, prefixPrimary }, collections: SerializedCollection[], features:
  Feature[] }`, typed as `AdminSchema` in `#kestrel-admin/types/api`. The route runs the new preset
  pipeline `adminSchemaModel` (`authn.requireUser`, `content.describeModel`, no trigger — the Nitro route
  starts it) with the request headers and the client IP, resolved by Kestrel's own `clientIp()` under the
  same trust-proxy policy the h3 adapter uses, so the session and the rate limits are checked by the
  backend; a run status of 400 or above is passed through with the backend's own error body, and while
  Kestrel is booting or failed the route answers the same 503 `{ state, error? }` the `/api/**` handler
  answers. The 200 carries `cache-control: no-store`, `x-content-type-options: nosniff` and
  `x-kestrel-run-id` like every other backend answer. `buildAdminSchema` in
  `layers/core/server/utils/admin-schema.ts` is the pure assembly, frozen against
  `layers/core/server/__fixtures__/admin-schema.json`. Needs
  `@michaelthielemann/kestrel-content-default` 5.3.0 or newer.
- `CollectionUi.workflow` (`{ field, live, draft, done? }`, consumer-visible): the field and values behind
  the status light, the publish button and the public-site filter. `defineCollectionsUi(map, collections)`
  checks a declared workflow against the model — the field must exist and be `type: "enum"`, and
  `live`/`draft`/`done` must be among its `options`, with collection and field named in the error; a
  workflow declared without the content types throws and asks for `defineCollectionsUi(map, contentTypes)`.
  A declared workflow also replaces the reserved `draft`/`finished`/`published` check on a `status` field,
  so `workflow: { field: "status", live: "live", draft: "entwurf" }` works.
  `resolveWorkflow(name, model, ui)` (`#kestrel/collections-ui`) derives
  `{ field: "status", live: "published", draft: "draft", done: "finished" }` from a reserved `status` enum
  when no workflow is declared, so existing behaviour is unchanged.
- `definePreset({ collectionsUi })` (consumer-visible): the public `list`/`read` pipelines of a `multi`
  collection filter on `?status=<workflow.live>` (URL-encoded) instead of the hardcoded
  `?status=published`; a collection that resolves to no workflow gets no filter at all. A boot guard in
  `layers/core/server` (pure check in `server/utils/status-filter.ts`, run before Kestrel is reported
  ready) fails the boot when a collection declares a workflow that never reached `definePreset`, naming
  the collection, the expected filter and the fix — otherwise that collection would serve every status
  anonymously. Pipelines a consumer overrode or excluded are left alone.
- `SerializedCollection` gains `workflow` and `editorOwned`, so a client no longer needs the collection
  UI map next to the serialized collections.

- Admin kit: `KestrelUiButton` variants `icon` (square, icon-only, `size` sm/md/lg, caller supplies
  `aria-label`) and `bare` (native button semantics without styling, for cards, tiles and tree rows);
  both keep their rules in `:where()` so call-site classes win, with the focus ring outside it;
  `focus()` works on both branches. `KestrelUiFileInput` (`multiple`, `accept`, `open()`, `select`
  emitting `File[]`). `KestrelUiTable` `plain` for tables inlined in a card.
- `docs/consuming-kestrel-web.md`: "Switching an existing `kestrel.config.ts` to the builder", five
  steps from a hand-written module list to `presetModuleConfig()`.
- `#kestrel/pipelines` exports `presetModuleConfig({ dataDir, blobstore, model, features, roles,
  bootstrap, media?, ratelimit?, llms?, migrations?, session?, overrides? })`: the `modules` list with
  exactly the modules the features imply, in the canonical order, with media locales, references
  targets, delivery types, both `publicPath` values and the validate-jsonschema schemas derived;
  `blobstore`, `roles` and `bootstrap` have no default and throw when missing; `overrides` shallow-merges
  per-module settings the builder does not expose and rejects a module that is not enabled. A
  consumer's `kestrel.config.ts` is about 25 lines.
- `#kestrel/config`: `kestrelDataDir()`, `requiredEnv(name)`, `adminPasswordHash()` and
  `envBlobstore(dataDir)`; a production run without `KESTREL_ADMIN_PASSWORD_HASH` or an S3 store
  without its variables throws while the config loads, naming the variable.
- Admin: block tree rows with a validation error show red text, a labelled error icon and
  `aria-invalid`; ancestors of a nested error get a dot with accessible text; the save-error banner
  gets a button that focuses the first erroneous block. Blocks reorder by dragging a per-row handle with
  a drop indicator, through the same path as the arrow buttons; a live region announces the new
  position.
- Admin: media uploads show per-file progress (`useUploadTransport`, XHR with the same token and error
  mapping as `useApi`), a "generating variants" state after 100 %, a `role="status"` summary that
  disappears when nothing is left, and failed items that stay until dismissed.
- Admin: every password dialog (own account, set password, create user) requires a confirmation;
  a mismatch is rejected inline before any request.
- Admin: the insights config table shows `set`, `default` and `missing` (backend `status`, with a
  fallback to the boolean `set` for backends without it).
- `defineBlock({ fieldLayout })` lays out a block's own fields with the same `LayoutNode[]` grammar as
  a collection's `fieldLayout` and a repeater's `options.fieldLayout`; the block extraction validates
  it at build time (unknown field, duplicate field, `tracks` and `fields` length, groups recursively)
  and the block editor renders the rows. The key is optional; without it every field keeps its own row.
- A third vitest project, `components` (`environment: "nuxt"` via `@nuxt/test-utils`, jsdom), renders
  `*.dom.test.ts` specs with `mountSuspended` against the playground app: keyboard, ARIA and emit
  behaviour of `field/Repeater.vue` and `BlockTree.vue`, the save path of `CollectionEditor.vue`
  (dirty keys only, success toast, 400 field error mapped onto the field) and `sanitizeInBrowser`
  (script, inline handlers, `javascript:` links and iframes removed; safe formatting kept).
- `eventsQueue` preset feature: wires `@michaelthielemann/kestrel-events-queue` (alternative to
  `kestrel-events-inmemory`) with `eventsQueueStatus`, `eventsDead`, `eventsRetryDead`,
  `eventsRetryOne` (`GET /admin/events/status`, `GET /admin/events/dead`, `POST /admin/events/retry`,
  `POST /admin/events/dead/:id/retry`, all `system.manage`) and `purgeEvents` (nightly cron). The
  admin System page gets an "Events" tab (`SystemEvents.vue`) with queue/worker stats, a dead-letter
  table and retry actions. `definePreset` throws when both events modules are configured, and when
  `eventsQueue` is enabled without any event trigger in the final trigger list. `presetModuleConfig()`
  emits `events-queue` instead of `events-inmemory` when the feature is on and takes its config from
  the new `eventsQueue` option.
- `#kestrel/pipelines` exports `definePipeline`, typed against `PresetStep`, so a misspelled step in
  a consumer's own `pipelines/index.ts` fails `nuxt typecheck`; `pipelineDefiner` is documented for
  consumers with modules of their own. `#kestrel/consumer-pipelines` and `#kestrel/consumer-modules`
  carry ambient types (`layers/core/types/consumer-entries.d.ts`).
- `featureOrder` and `staticPipelineNames` are runtime values of `#kestrel/pipelines`; invariant
  tests tie them to the `Feature` union, to the pipeline names `definePreset` generates and to the
  features table in `docs/consuming-kestrel-web.md`. The module registry is tested against the
  `@michaelthielemann/kestrel-*` dependencies in `package.json`.
- `layers/core/server/boot.test.ts` boots the playground config through the real `boot()` and
  `kestrel.run()` in CI: pipeline resolution, the login → `auth.loggedIn` → `auditAuth` chain, the
  upload limit and inline types derived from the booted registry, and a mistyped step failing boot
  with a `KestrelBootError`.
- Admin: UI step names are a typed union (`uiStepNames`, `defineUiStep`) with a registry test;
  `runAction` rethrows unexpected step errors in development and flags them `meta.unexpected` in
  production, where the editor, list and upload composables show a dedicated toast.
- Admin: a failed backend boot shows a full-page notice instead of the login page (`GET /api/ready`
  with `state: "failed"`); the server also prints a multi-line banner with module and reason.
- Public site: the block marker of the preview is keyboard-operable (`role="button"`, Enter and
  Space on the focused marker, visible focus ring).
- Tests for `sanitizeIconSvg`, the server-side HTML sanitizer, `collections.ts` and the block
  marker attributes.

### Changed

- The admin string `users.deleted` is gone; the delete toast now names the outcome through
  `users.deletedAnonymized` or `users.deletedReassigned`. A consumer overriding the old key through
  `shared/admin-i18n.ts` has to move the override.

- The page builder's left pane reads top to bottom as page entry, the "Block structure" label, then the
  blocks, and the keyboard walks it in that order. The label's icon shares the column of the drag
  handles and the page entry's icon, and all three labels share one text inset, so nothing in the pane
  hangs out to the left any more.

- Admin CSS isolation, verified on the packed layer (`pnpm pack` installed into a consumer app, every
  admin view diffed against the playground in both themes for ~90 computed properties per element):
  - `_base.scss` pins the whole inherited set on the admin root, not just font and colour — weight,
    style, variant, letter and word spacing, text align/indent/transform/shadow, white space, word break,
    hyphens, tab size, list style, cursor, caret colour, accent colour, visibility — so a consumer's
    `body` rule no longer reaches in. `_reset.scss` re-inherits the same set for unclassed elements.
  - `_reset.scss` gains blanket `inherit` rules at (0,1,0) for `letter-spacing` (excluding the six kit
    classes that set tracking on purpose) and for `caret-color`, `word-spacing`, `text-indent`,
    `text-shadow`, `hyphens`, `font-variant` and `visibility`, which beat a consumer's element selectors
    on classed admin elements too.
  - the admin declares its own `::selection`, `::placeholder` and `::marker`, resets `outline-offset` and
    `text-decoration-thickness`, and resets `content` on `::before`/`::after` for unclassed elements.
  - `:root[data-theme=light|dark]` carries `scroll-behavior: auto` next to `color-scheme`, so a
    consumer's `html { scroll-behavior: smooth }` no longer applies on admin routes.
  - the theme is set on the `.admin` element as well as on `:root` and the token blocks match both, so a
    consumer's `useHead` cannot strip the admin palette by clobbering the root attribute.
  - `layers/admin/nuxt.config.ts` registers the kit with `priority: 10`: an app component named
    `KestrelUiButton.vue` no longer replaces the kit's button (which previously removed the login form's
    submit control entirely).
  - `scripts/isolation-diff.mjs` is the repeatable proof: it drives the playground and a consumer app
    with playwright-core and diffs every admin view in both themes, per element and per property (see
    `docs/architecture.md#admin-css-isolation`).
  - `scope.test.ts` grew guards for all of it — the pinned inherited set, the pseudo-element scoping, the
    document-root allow list, and a scan that fails when a kit component declares one of the
    blanket-inherit properties.

- **Breaking (admin client):** the admin reads its schema from `GET /api/admin/schema` instead of
  importing consumer TypeScript. `grep -rn "~~/shared" layers/admin` is empty; `#kestrel/blocks` and
  `#kestrel/consumer-block-tags` stay. `useSchema()` (`useState('kestrel-schema')`) requests the answer
  once per admin session — loaded by the `admin-auth` middleware after a successful session check and by
  the login page after a successful login, cleared by `useAuth().reset()` (logout, the 401 interceptor).
  Concurrent calls share one in-flight request. A 401 is left to the `$fetch` reauth interceptor, which
  already resets the session and navigates to the login page; every other failure keeps its message and
  the admin layout shows `BootFailure` instead of the page, with no fallback schema.
  `shared/model.ts` and `shared/collections-ui.ts` are unchanged for consumers — they stay backend
  configuration and are now read server-side by the route.
- **Breaking (admin client API):** the static exports of `layers/admin/app/utils/collections.ts` became
  functions over the schema — `collections(schema)`, `findCollection(schema, name)`,
  `editorOwnedFields(schema, name)`, `contentLocales(schema)`. `useFeatures().features` is a `ComputedRef`
  rather than an array, and `useContentLocales()` answers `{ locales, primary, prefixPrimary }` as
  `ComputedRef`s rather than a snapshot taken at setup time. `EditFormPort`/`EditorExpose` carry `workflow: Workflow | undefined` in place of
  `hasStatus: boolean`, and `bulkSetStatus` takes `{ workflow, live }` in place of
  `status: 'published' | 'draft'`. Only code that imported these admin internals is affected.
- Publish state comes from the collection's `workflow` everywhere in the client: the status light
  (`EditorStatus.vue`), publish/unpublish, the bulk bar, the list's status cell and the public site's
  locale-link filter (`layers/public/app/pages/[...slug].vue`, via `resolveWorkflow` over the consumer's
  `shared/model.ts` and `shared/collections-ui.ts`). A collection without a workflow now gets no status
  light, no publish button and no bulk status actions instead of writing a value its model does not know.
  A consumer that renames the values — `workflow: { field: 'status', live: 'live', draft: 'entwurf' }` —
  gets them in all of those places.
- The collection serializer moved from `layers/admin/app/utils/collections-serialize.ts` to
  `layers/core/collections-ui/serialize.ts` and is exported through `#kestrel/collections-ui`
  (`serializeCollection`, `serializeCollections`, `SEO_FIELD`, `LAYOUT_FIELD`, `TITLE_FIELD`,
  `STATUS_FIELD`, `BODY_FIELD`, `SLUG_FIELD`, `STATUS_VALUES`), together with its golden fixtures, so the
  admin and the `GET /api/admin/schema` route share one implementation. Consumer-visible only for code
  that imported the admin path directly.

- Admin: "UI kit first" is enforced. The `kestrel/ui-kit-first` lint block makes a raw `table`,
  `button`, `input`, `select`, `textarea` or `dialog` in `layers/admin/app/**/*.vue` an error naming
  the kit component, and closes the ways around it: template `eslint-disable` comments do not apply,
  `role="button"`, `href="#"`, kit classes on foreign elements, mixed-case raw controls, a literal
  `<component :is="'button'">`, a bound `:role="'button'"` and `v-html` are errors, and inline ESLint
  comments in template or script have no effect there; `components/ui/**` is exempt. The 32 existing raw controls in 18 files moved to the kit
  with unchanged classes, ARIA names, keyboard paths and `data-*` hooks.
- Admin styles: `assets/scss/_reset.scss` is wrapped in `@layer reset` and the `body`/`a` defaults of
  `_base.scss` in `@layer base`, so kit `:where()` rules win over both element selectors while call-site
  classes keep winning over everything.
- Admin: `BlockTree.vue` and `field/Repeater.vue` hand their row markup to `BlockTreeRow.vue` and
  `field/RepeaterRow.vue` (typed props and emits); no DOM, class, ARIA or behaviour change.
- `ui/Dialog.vue` teleports overlay and content to the body (`DialogPortal`); the media picker fills the
  viewport with an even margin, capped at 1600px, full screen below 640px, with a scrolling body; nested
  dialogs (upload provenance, new folder, rename, delete) render above it on their own layer.
- The preview toolbar keeps one open button (live preview); the link to the public page sits next to
  the publish status once the page is live.
- The `/api` mount path is a shared constant (`layers/core/mount-path.ts`) used by the Nitro plugin and
  `presetModuleConfig`.
- `no-unsafe-type-assertion` applies wherever the other type-aware rules do (every layer,
  `packages/renderer-nuxt`, `playground`, `.vue` included, tests included); 199 assertions became
  discriminated-union guards (`fieldIs`), `boundaryCast` at real JSON, AST, DOM or host boundaries,
  generic overloads or small literal-union guards; nine directives remain for TypeScript and
  standard-library gaps, each with its reason.
- Admin: every `runAction` call site outside `pages/admin/system.vue` shows the unexpected-error
  toast on `meta.unexpected` (29 sites).
- `layers/core/nuxt.config.ts` enables `typescript.shim`, so `.vue` imports from `.ts` files need no
  component cast; the insights canvas virtual module carries an ambient declaration.
- vitest 4 (root and `packages/renderer-nuxt`; a stale nested vitest 3 had silently dropped the
  three renderer contract tests); jsdom is the DOM environment of the `components` project.
- Module-config lookups (upload limit, inline SVG types, readiness probe, images `publicPath`
  check) resolve the owning module through the booted `kestrel.steps.owner()` instead of calling
  each module's `steps()`; a module can no longer borrow another module's config by accident.
- Type-aware ESLint rules (`no-floating-promises`, `no-misused-promises`, `await-thenable`,
  `no-unsafe-*`, `require-await`, `restrict-template-expressions`,
  `no-unnecessary-type-assertion`) apply to every layer, `packages/renderer-nuxt` and `playground`,
  including `.vue` script blocks; `no-unsafe-type-assertion` is an error in
  `layers/admin/app/actions`. `playground/app/**` is covered by the backend-import ban.
- `featureOrder` derives from `featureFactories`; `StaticPipelineName` derives from
  `staticPipelineNames`.
- The type stubs for the optional `@vue-flow/core` and `@dagrejs/dagre` peers contain no `any`.

### Fixed

- Insights and System could not be scrolled once a tab's content was taller than the viewport: the
  scroll container class of the full-height panes was declared inside `CollectionList.vue`'s component
  stylesheet, which the bundler only loads together with that component. Every other view — all six
  Insights tabs, the module detail page, the System tabs — applied the class without the rule, so the
  container stayed `overflow: visible` and the pane's `overflow: hidden` cut the content off. The rule
  moved to `assets/scss/_base.scss` as the `u-scroll` utility next to `u-stack`/`u-measure`, and
  `scope.test.ts` now fails on a `u-*` class a template uses that the global stylesheet does not
  declare, or on a `u-*` rule declared inside a component.
- The version-history tree gave two different side branches the same number and colour whenever the
  second one reused a freed lane. `layoutRevisions` now numbers branches, not lanes: a new number is
  handed out when a row claims a free lane, it travels with the chain, and the colour follows the
  branch, so lane reuse stays invisible in the names and colours. `merges` and `through` carry
  `{ lane, colour }` instead of a bare lane index.
- The merge arms of the history tree approached a node from above and ended behind it. They now run
  down their lane, turn once and arrive horizontally at the node's vertical centre.
- The selected row of the version history drew its accent as an inset box shadow of another width than
  the selected block row's border. Both now use the shared `selected-accent` mixin — same token, width,
  squared leading corners and background.
- Saving an unchanged record did nothing but write a new revision. Save is disabled and every submit
  path is a no-op while a stored record is unchanged, for collection records and singletons, with
  `title`/`aria-describedby` "No changes to save". A record that does not exist yet and a locale whose
  translation is still missing stay saveable; publishing and unpublishing are unaffected.
- `UserEditDialog.vue`: the "Add role" button sat in a row next to the whole role-name field, so the
  field's label pushed it below the input it belongs to. It now sits inside the field's control row
  and is centred against the input.

- Everything the kit teleports — dialogs, dropdown and context menus, the account menu, popovers,
  tooltips, combobox lists, the date pickers and the toasts — landed directly on `<body>`, outside
  `.admin`, and therefore outside the scoped stylesheet: unstyled text, no tokens, no theme, no
  z-index tiers. The admin layout now renders `KestrelUiPortalHost`, one
  `<div id="kestrel-admin-portal" class="admin-portal" :data-theme>` teleported to the body, and every
  reka portal targets it through `useAdminPortal()` (`:to="portalTarget"`, `:portal="{ to: portalTarget }"`
  for the pickers that portal internally). The density tokens that `.admin` declared inline moved to
  `_tokens.scss` so both roots share them. `components/portal-target.test.ts` fails when a kit component
  renders a reka `*Portal` without the shared target or teleports straight to the body, and
  `components/ui/PortalHost.dom.test.ts` asserts that a dialog's overlay and content, an open dropdown
  menu and the toast region all sit inside the portal root.
- Insights tables: `.insights-chip-cell` set `display: flex` on `<td>`, which took the cell out of the
  table layout — rules ran through cells, chips dropped onto their own lines and the remaining columns
  shifted (Requires showed the step count, Optional the config summary). The chips now wrap in an inner
  `.insights-chips`, the cell stays a table cell with exactly one bottom rule per row, and
  `.insights-table` centres short and numeric cells vertically against multi-line chip cells. Applies to
  Modules, Pipelines, Triggers, Live, the recent-failures table, the config variables and the module
  detail page.
- Media viewer: the details panel scrolls only vertically — it is wider (22rem), clips horizontally and
  its children may shrink — and the dialog title ellipsizes instead of pushing the close button out.
- The media toolbar's search field kept its class on the `<input>` (`inheritAttrs: false`) instead of the
  flex item, so the scoped width rule never matched and the field spanned the whole row. It now sits in
  its own container, and the upload status ("Uploading… n uploaded", "Generating variants…") moved from
  the bottom of the library to that row, right-aligned, as one `aria-live="polite"` region.
- `scripts/isolation-diff.mjs` opens overlays (account menu, user row menu, new-user dialog, media
  upload dialog) as extra views and reports any UI element under `<body>` that is outside `.admin` and
  `.admin-portal`, which is what missed the teleported overlays before.
- Admin isolation residue: the `sr-only` mixin pins its own text metrics and colour, the hidden file
  input is declared outside `:where()` so a consumer's class rule cannot reveal it, and the password
  reveal button and `option` elements declare their padding so a consumer's `* { padding: 0 }` cannot
  change it.

- Media viewer: the dialog body now fixes the header and footer and scrolls only the details panel, so
  the image stays in view while editing metadata; a `Delete` action was added that runs through the same
  `MediaDeleteDialog` (reference precheck, recursive-folder handling) as the context menu, closes the
  viewer and refreshes the list on success, and returns focus to the library.
- `KestrelUiDialog`: the fixed-header/scrolling-body/fixed-footer layout used by `size="screen"` now
  applies to every size, capped by each size's own `max-height`, instead of being tied to the `screen`
  variant alone.
- Media library drag-and-drop: hovering an SVG folder icon (e.g. the folder-up icon's stroke) dropped the
  drop-target highlight because the hit test only accepted `HTMLElement`; it now accepts any `Element`.
- Block picker: a single favourite no longer stretches across the full width of the "Large" view (the
  grid used `auto-fit`, collapsing empty tracks; it now uses `auto-fill`, matching the default grid view).
- Dark and light theme meet WCAG 2.2 AA (consumer-visible): `--color-primary-text` is the new accent
  colour for text and links (the fill `--color-primary` stays), the dark primary fill is a touch darker
  so a white label clears 4.5:1 on it and on hover, the light neutrals (`--color-text-muted`,
  `--color-text-subtle`, `--color-control-border`), `--color-danger` and `--color-success` were darkened
  to clear their thresholds against the page, and the dark `--color-border` was raised to stay visible.
  `--color-focus-on-fill` gives the focus ring of a filled primary or danger button its own colour — it
  was drawn in the button's own colour before. New tokens `--color-overlay`, `--color-on-overlay`,
  `--color-overlay-edge`, `--color-canvas` and `--color-on-canvas` replace the last hard-coded colours
  in `layers/admin` (`field/Media.vue`'s overlay buttons, `BlockPreview.vue`'s preview surface,
  `SeoFields.vue`'s and `field/Slug.vue`'s literal fallbacks). `scripts/token-contrast.ts` measures
  every token pair in both themes and runs as a test.
- The site description reaches the public page (consumer-visible): the `description` field of the
  `settings` singleton is part of `SettingsDocument` and `SiteSettings` again, and `[...slug].vue` and
  the preview page render `<meta name="description">` and `og:description` from the page's SEO
  description with the site description of the current locale as the fallback. A blank value counts as
  unset, so an empty page and an empty site description render no meta tag. The admin shows the
  inherited site description as the placeholder of the SEO description field and in its SERP preview.
- The consumer's global CSS no longer reaches `/admin` (consumer-visible): the admin styles dropped their
  cascade layers, which lose to every unlayered consumer rule, and bind every rule to the admin roots
  `.admin` and `.admin-portal` instead — design tokens included, so a consumer's `:root` tokens and the
  admin's no longer overwrite each other in either direction. A consumer's `body { font-family; color }`,
  its element selectors and its own reset leave the admin's fonts, colours, headings, links, lists,
  buttons and form controls unchanged; the kit's `:where(…)` variant rules keep losing to call-site
  classes. `BootFailure.vue` and the teleported toast host carry `.admin-portal` so they get the same
  base outside the layout root. Consumers are advised, but not required, to put their own reset in a
  named `@layer`.
- Media upload counter stuck at "0 uploaded": the queue mutated a non-reactive object.
- Redirects could not be saved: `locale` is sent only for collections with a localized field; an
  `additionalProperties` violation gets a plain-language prefix.
- Block picker: favourite and info buttons no longer change background on hover; the block info popover
  renders above the picker in every view.
- Insights tables keep numbers, routes and cron expressions on one line; the steps column wraps.
- `playground/kestrel.config.ts` gave `delivery-static` no `media.publicPath`; the builder sets
  `/api/media` on both modules.
- `sanitizeInBrowser` throws instead of returning the unsanitized input when DOMPurify reports
  the environment as unsupported.
- `collections-serialize.ts`: a `relation` override applies only on top of an existing base
  relation instead of producing an incomplete `{ collection, many }` object.
- Media viewer: a failed metadata request no longer leaves an unhandled rejection; the dialog shows
  a translated inline error.
- Upload limit: a failed `GET /limits` no longer disables the size guard for the session; the
  check is retried and the error shown.
- Logout and session check: a failed `/logout` is logged and toasted; only a 401 from `/me` ends the
  session, any other failure keeps the token and shows a "backend not reachable" notice with a
  retry button on the login page.
- Dashboard tiles show a per-tile load error instead of a silent dash.
- `GET /api/ready` non-200 bodies carry `code` (mirrors `state`).
- Two no-op `boundaryCast` calls removed; `layers/core/types/schemas.d.ts` is an ambient
  declaration again (a trailing `export {}` had turned it into an augmentation that failed
  silently under type-aware linting).
- `docs/architecture.md`: the UI runner is described without the non-existent
  `PipelineFailure`/`PipelineDone` analogy, the actions runner import path and the `cast.ts`
  statement are correct; `docs/consuming-kestrel-web.md` links the backend pipeline docs instead of
  a missing `docs/PIPELINES.md`.
- Insights trigger chips no longer wrap between the HTTP method and the path: `.insights-chip` is
  `white-space: nowrap` and ellipsizes past `16rem` instead, with the full value in `title`; the
  trigger cell wraps between chips like the steps cell already did (shared `.insights-chip-cell`),
  and the same cell class now covers the module table's provides/requires/optional columns.
- Insights graph: the module node's "N errors" is the count of distinct error codes the module's
  steps declare, not runtime errors, so it no longer renders in the danger colour next to the
  neutral step and config counts; the label reads "N error codes" and a tooltip explains the
  source.
