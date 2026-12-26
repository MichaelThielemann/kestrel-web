# Admin language and labels

Two independent things are localized in `/admin`, and they are resolved from different sources:

| | what it covers | source |
|---|---|---|
| **the admin language** | the UI's own chrome — buttons, tabs, dialogs, error text | `layers/admin/app/i18n/{en,de}.ts` plus your `shared/admin-i18n.ts`, picked by a cookie |
| **`Localized` labels** | collection, field, enum-choice, block, block-tag and image-size labels | your `shared/collections-ui.ts`, `shared/model.ts`, `defineBlock`, `app/image-sizes.ts` |

The content locales of `shared/model.ts` are a third, unrelated thing: they decide which translations
of a *document* exist, not what language the UI is in. An editor can edit the German translation of a
page in an English admin.

Every input of a localized field (text, slug, rich text, the link text, the SEO meta title and description, and the text
inputs inside a localized repeater or a localized body's blocks) carries `lang` of the translation being edited, so assistive technology and the browser's
spell checker use the content language there while the labels around it stay in the admin language.

## The catalogs

`layers/admin/app/i18n/en.ts` and `de.ts` each export one flat map of dotted keys to strings:

```ts
// en.ts — the key set
export const en = {
  'common.new': 'New {label}',
  'common.save': 'Save',
  …
} satisfies Record<string, string>

// de.ts — every key of en, no more
import type { CatalogKey } from './define'

export const de: Record<CatalogKey, string> = { … }
```

Around 900 keys each, grouped by prefix: `common`, `nav`, `dash`, `list`, `collection`, `editor`,
`blocks`, `field`, `media`, `seo`, `preview`, `history`, `revisions`, `system`, `users`, `images`,
`delivery`, `replication`, `events`, `migrations`, `insights`, `login`, `toast`, `a11y` and the rest.

`en` is the key set: `CatalogKey` is `keyof typeof en`, and `de` is typed `Record<CatalogKey, string>`,
so a key missing from or added to `de` alone fails `pnpm typecheck`. `layers/admin/app/i18n/parity.test.ts`
names the offending keys as well, which is the faster of the two to read.

`layers/admin/app/composables/useT.ts` is the whole mechanism; there is no vue-i18n and no
`@nuxtjs/i18n`:

```ts
export function useT() {
  const lang = useAdminLang()
  const t = (key, params) => translate(adminCatalogs[lang.value] ?? en, en, key, params)
  return { t, lang }
}
```

- **Lookup** falls back three deep: the selected language's string, else English's, else the key
  itself. A missing German string shows the English one; a missing key shows `editor.someKey` in the
  UI.
- **Interpolation** is a `{name}` replacement over the params object. A param that is `null` or absent
  leaves the placeholder in place.
- **Plurals** come as `_one` / `_other` pairs of keys: the caller picks the form with `pluralRule` of the admin
  language (`utils/validation-text.ts`) and passes the count, for example ``t(`media.deleted_${pluralRule(lang, n)}`, { n })``.
  A text with two counts is built from one pair per count and joined in a key without a suffix, such as
  `images.orphanedSummary` and `images.retryFailedQueued`. Pairs exist for the validation limits, the editor's block
  problems and the conflict count, the failed deliveries, the Insights header, the list footer with a search, and the
  counts in toasts and confirmations (files deleted, migrations applied, events queued, orphaned sizes and variant files).
  A language with more plural forms than one and other reads every other count as `other`.

## Rejected redirect rules

A save that `redirects-default` rejects answers `400` with the English message `redirects: Row N: …` and
`details { row, field, reason, path? }`. The redirects editor words the rejection from `reason` in the admin
language: the text stands under the field of the row (`from`, `to` or `status`) and in the save-failed banner
and its toast as `Row N: …`. A reason that concerns the list as a whole (`not-a-list`, `too-many-rules`,
`too-complex`) appears in the banner only.

Every reason has one key per field under `redirects.reason.` in both catalogs, for instance
`redirects.reason.from.reservedPath` (`"From" can match the reserved path {path}, which the server answers itself.`);
`{path}` is the reserved prefix, the target of an automatic redirect or the target that closes a redirect loop
that `details.path` names, and the `…Any` key is used when the answer names no path. An answer with an unknown
reason, with a reason that does not belong to its field, or without a reason, as from a kestrel that does not send
one yet, shows the server's own text as for any other rejection. Other errors of the redirects editor are not affected.

## Rejected paths

A save that `site-default` refuses for its path marks the slug or parent field: a taken path names the page that
holds it (`field.slug.taken`), or only the path (`editor.pathTaken`) when the editor may not read that page's
collection; a locale code at the start of the path shows `field.slug.locale`, a reserved path
`field.slug.reason.reserved`. All of them name the step `field.slug.taken.fix`, a start page that is taken
`field.slug.homeTaken.fix`. The admin decides from the field error's `reason` (`taken`, `locale`, `reserved`,
`parentWithoutSlug`, `parentMissing`) with its `path`, `locale`, `segment` and `reservedPath`, and from the path
preview's `reasonDetail` (the same codes); it reads only the slug and parent fields. It never matches the English text
of an answer. A code it does not know reads as `field.slug.reason.unknown` at the slug field and as
`field.parent.reason.unknown` at the parent field, which is also the sentence for any error of the parent field
without a reason. A page above without a slug or not stored reads `field.slug.reason.parentWithoutSlug` or
`field.slug.reason.parentMissing`, without a title: the page above may be any ancestor. The slug field's note leaves
that reason to the parent field once it shows an error.

Block and repeater-row problems of a JSON-schema check are read from `details.problems` when the answer's `step` is
the check of that field; the message is never read for them. The step names the repeater and the path its row and
field, so the mark and the link in the notice stand there also on a form with several repeaters; a path into the value
of a field, such as `/0/link/url`, marks that field, in the rows of a block too. The notice (`editor.invalidFields_one` /
`_other`) lists the places in the order of the form: its fields as arranged, each with its rows, then the blocks. Each is a
link followed by what is wrong there. It names the first three, or all four, and counts the others (`gaps.rest`); a refused save
takes the focus to the first one that has a link. The notice of a write refused for empty required fields
(`gaps.emptyList_one` / `gaps.emptyList`) lists its places the same way; without a text of their own they stand side by side.

Where the form has no field for a path, nothing is marked. The notice (`editor.refusedPlace_one` / `_other`) then names the way
to it as far as the form has labels for it (`editor.refusedPlace.beyond`, `editor.refusedPlace.unknown`); the path itself stands
in the server message, for accounts that may manage the system, and `editor.refusedPlace.adminFix` tells them what to do with
it. A message that only counts rows (`pages: Row 2: …`) marks the repeater its step or `details.fields` names, or
the repeater of a form that has one and no blocks, as long as that has such a row; on any other form the notice says that the server does not name the list
(`editor.refusedRow_one` / `_other`) and names up to three lists that have such a row. A place without a cause in the admin's
words reads `validation.refused`, a row `validation.rowRefused`, and a row beyond the end of its list `editor.refusedPlace.rowGone`.

A rejected redirect rule carries its reason in `details.reason`, worded by `redirects.reason.*`, and its place in
`details.fields[0]` (`{ field: "rules", path: "/rules/1/from" }`); `details.path` is the address the reason is about. The mark, the
link and the notice follow from that place, whatever the list is called.

## Validation messages

The editor's own checks and the messages of the server's JSON schema are worded from the catalog:

| keys | used for |
|---|---|
| `validation.required`, `validation.minLength`, `validation.overLength`, `validation.number`, `validation.integer`, `validation.decimals_one` / `_other`, `validation.min`, `validation.max`, `validation.under<what>_one` / `_other` and `validation.over<what>` for `Items` (rows), `Files`, `Choices` and `Entries`, `validation.linkAddress`, `validation.invalidDateTime`, `validation.selectAtLeastOne`, `validation.invalidSelection` (a single choice), `validation.invalidSelections` (several), `validation.invalidJson` | what a field reports before the save, in the field and in a block's field list |
| `validation.maxLength`, `validation.minEntries_one` / `_other`, `validation.maxEntries_one` / `_other`, `validation.invalidFormat`, `validation.allowedValue` (a fixed value), `validation.unexpected` | schema messages of the server for a repeater row or a block, together with the keys above |

A text at a field that names a way out holds it apart from the cause: `causeAndFix()` joins both with a line break and
`fix.label`, `KestrelUiField` and `KestrelUiFieldset` show the way out on a line of its own, and a notice takes it off each place and
gives it once. `validation.invalidJson`, for example, has it in `validation.invalidJson.fix`; the keys with `under` have a
second one, `validation.under<what>.fixOrEmpty`, for a field that may also stay empty. A choice that holds a value it does not
offer shows the text of `validation.invalidSelection` or `validation.invalidSelections` as a warning before a save too, and
beside it that it has too few or too many.

`{min}` and `{max}` carry the limit, `{n}` what the field holds, and `{count}` the number the plural follows: the limit in `minEntries`, `maxEntries` and `decimals`, what the field holds in the keys with `under`. All are written in the number format of the admin language (`1,5` and `10.000` in German), the bounds in `validation.min` and `validation.max` without the thousands separator. Where no rule knows the schema message, the field shows `validation.refused`.
After the lead of the action, as a sentence of its own (`error.detail`), a failure shows the first of these that applies:
the catalog text of a known `details.reason` (`error.reason.scopeTimeout` for `scope-timeout`); `error.referenced` for a
409 that names the records referring to the target; the sentence `error.status.<code>` for an answer
with the status 401, 403, 404, 413, 415 or 429 (the six keys `error.status.401`, `error.status.403`,
`error.status.404`, `error.status.413`, `error.status.415`, `error.status.429`); the message of the answer for a 400, 409
or 422. A 5xx answer and a message that is only a status phrase, such as "Bad Request", leave the lead alone.

A failure kestrel marks as worth retrying reads as `editor.retryable` with the step `editor.retryable.fix`, or
`editor.retryableIn` with the wait the answer names, after what failed where the place says it, except an atomic group that ran out of time (`details.reason`
`scope-timeout`): it reads as `error.reason.scopeTimeout`, which says that the change was rolled back, and is not
retried. After a save `error.scopeTimeoutKept` follows. The step is `error.scopeTimeoutSaveFix` after a save,
`error.scopeTimeoutFix` after any other action, each with a `…NoId` variant for an answer without an error id. A technical line below names the pipeline (`error.scopeTimeoutPipeline`),
the step that ran (`error.scopeTimeoutStep`) and the error id (`error.idSegment`), each kept whole on a line; every
inline error, toast and progress row shows it with `KestrelUiMessageLines`, which also offers to copy the error id. The
editor's notice of a failed save, an upload row and the password dialog always put the error id there, as `error.idSegment`, never in
brackets after the message; elsewhere a failure other than a timed-out atomic group names it in brackets as
`error.id`.

## Choosing the language

`useAdminLang()` gives the language in the cookie `kestrel-admin-lang`, and the cookie wins whenever it is set.

With no cookie, also when it is deleted while the admin is open, `initialLang()` runs
`pickLang(adminLangs, navigator.languages)`: the first entry of
`navigator.languages` that has a catalog, matched case-insensitively and by primary subtag as well, so
`de-AT` reaches `de`. It is guarded by `import.meta.client` and answers `en` on the server; the admin
is client-rendered, so the guard only matters for a server-rendered page that reads the cookie. There
is no `Accept-Language` negotiation. Picking a language in the UI stores the cookie, and from then on
the browser's own list is ignored. A cookie value with no catalog silently renders English.

The switch is in the account menu behind the avatar at the end of the top bar (`AdminAccount.vue`), a radio group over
`ADMIN_LANGS` — `['en', 'de']` plus the languages your `shared/admin-i18n.ts` adds, in that order.
Each entry carries `lang="…"` and its own endonym from `Intl.DisplayNames` (`English`, `Deutsch`,
`français`), so a screen reader pronounces it in the right language.

Dates, times, durations, file sizes and the decimal separator follow the admin language, also where it
differs from the browser's: a switch applies without a reload. The date picker of a `datetime` field
opens in the admin language too. The content language only picks the path shown in a list. The admin does
not set `<html lang>` and has no RTL support.

## `Localized` labels

Everything a consumer names — a collection's `label`, `fieldLabels`, an enum choice's `label`, a
`fieldLayout` group's `label`/`hint`, `defineBlock({ label })`, a block tag's label, the `label` of a size
in `app/image-sizes.ts` — is a `Localized`:

```ts
export type Localized = string | Record<string, string>
```

`resolveLocalized(value, lang)` (`layers/admin/app/utils/localized.ts`) resolves it against **the admin
language**, never the content locale: the `lang` key, else its base language (`de` for `de-DE`), else `en`, else the first entry, else nothing —
at which point the caller falls back to the name. In the navigation rail, the dashboard tiles, the
list and editor titles, the block tree and block picker, the system tabs and the references report,
that fallback is the humanized name (`blog_posts` reads `Blog posts`); elsewhere (the image size name,
for instance) it is the raw name. Labels are shown exactly as written: a lowercase label stays
lowercase, and a label such as `Termine und Veranstaltungen` keeps its small words. A plain string is returned as-is and is the right choice for a
label that is the same in every language (`"Status"`, `"SEO"`).

So `label: { en: "Page", de: "Seite" }` follows the cookie, and an editor who switches the admin to
German sees German collection names without anything in the content model changing.

## Adding or overriding strings

`shared/admin-i18n.ts` is the hook. Export a default `defineAdminI18n({ … })` and the admin merges it
into its own catalogs at startup; `#kestrel/consumer-admin-i18n` resolves to the file when it exists
and to an empty default when it does not, exactly like `shared/block-tags.ts`. Nothing is shadowed,
and no layer file is copied:

```ts
// shared/admin-i18n.ts
import { defineAdminI18n } from "#kestrel-admin/i18n/define";

export default defineAdminI18n({
  en: { "nav.dashboard": "Overview" },
  fr: {
    "nav.dashboard": "Aperçu",
    "common.save": "Enregistrer",
    "lang.label": "Langue",
  },
});
```

- **`field.type.<name>`** is an open key family: it names a field type in the block details of the block picker.
  The admin ships the built-in types (`field.type.text`, `field.type.choice` and so on); add
  `field.type.<name>` for a type you declared in `shared/field-types.ts`, in each language you offer. Without it
  the type name is shown in readable form. A `field.type.*` key is accepted for a built-in type and for a type declared in `shared/field-types.ts`; any other
  `field.type.*` key is reported like any unknown key.
- **A language the admin ships** (`en`, `de`) takes the keys you name and keeps the others (about 1,400). A tag that differs from `en` or `de` only in
  case (`DE`) is the shipped language.
- **A regional tag of a shipped language** (`de-DE`, `de-CH`) starts from that language, with its overrides, and
  adds your keys on top. It appears as its own language and is chosen for browsers that report exactly that tag.
- **Any other language tag** adds a language. It is appended to `ADMIN_LANGS`, appears in the account
  menu's language switch, and needs no completeness: every key you leave out falls back to English at
  lookup time, so the French admin above is French where you translated it, English everywhere else.
- **An unknown key is a type error**: the value per language is `Partial<Record<CatalogKey, string>>`,
  so `pnpm typecheck` names a key that no catalog defines. When the overrides are assembled at runtime
  rather than written as a literal, the dev server warns once per language instead.

Which key is which is a question for `layers/admin/app/i18n/en.ts`; the keys are the API, and a key
that disappears in a later release takes its override with it, silently.

For a single wording change, prefer a `Localized` label in your own collection UI where the string is
one you own anyway. `playground/shared/admin-i18n.ts` is the example above, running.
