# Field types

A field type is one string that travels from where a field is declared to four places: the admin's
editing component, the generated JSON Schema, the backend's storage, and the value the renderer
receives. Thirteen types are built in; a consumer declares its own once and uses it on collection
fields *and* block props. The factory list itself is in
[`consuming-kestrel-web.md`](consuming-kestrel-web.md) §5.

## Where field types come from

| declared in | shape | reaches the admin via |
|---|---|---|
| a block's `defineProps` (`app/blocks/*.vue`) | a field-factory call | `#kestrel/blocks`' `blockDefinitions` |
| a collection's fields (`shared/model.ts`) | `{ type: "text" \| "richtext" \| "number" \| "boolean" \| "date" \| "slug" \| "json" \| "enum" \| "ref" \| "dateRange" \| "time" \| "timeZone" \| <your type> }` | `GET /api/admin/schema` |
| a `repeaterField`'s `fields` | nested field-factory calls | whichever of the two carries the repeater |

The two vocabularies are not the same. A collection field is **backend** configuration and is handed
to `kestrel-content-default`, which knows nine types and nothing else; a block prop is a **build
artifact** of kestrel-web and never reaches the content module. `serializeCollections` maps the
backend's names onto the admin's (`enum → choice`, `ref(media) → media`, `ref(x) → relation`,
`date → datetime`, everything else 1:1), which is why the admin only ever sees one vocabulary.

`dateRange`, `time` and `timeZone` are the admin types a collection field can name although the content module does not
know them: kestrel-web declares them the way a project declares a type of its own (below). `time` and `timeZone` are
stored as `text`; a schema checks a `time` against `HH:mm` and a `timeZone` against the `timezone` format of
`kestrel-validate-jsonschema`. `dateRange` is stored as `json` with a schema for
`{ from, to }` (numbers, or `HH:mm` texts in mode `time`, each end nullable), so `presetModuleConfig` hands `kestrel-content-default` a `json` field and
`definePreset` checks the value with `validate.check:<collection>.<field>`. The schema follows the field's `mode` from
`collectionsUi.<collection>.fieldOverrides.<field>.options` (a block prop's from its own options), and for a required
field it needs both ends. Its `x-kestrel-ascending: ["from", "to"]` lets a `kestrel-validate-jsonschema` that knows
the keyword (kestrel 7) refuse a `to` before `from`, so the backend checks `to >= from` as the admin does on the
field; kestrel 6 ignores the keyword.

A `datetime` value is a point in time in milliseconds since the epoch; the admin's date field enters and shows it in
the site time zone `runtimeConfig.public.kestrelTimeZone`, and `formatFieldDate` renders it in that zone. The form names
that zone once at its top, or, where it also has a field for the time zone, in the help of each date that reads the site
time zone. A field
stored as `date`, or a `dateRange` field outside mode `time`, needs that zone: without it the server refuses to start
([`consuming-kestrel-web.md`](consuming-kestrel-web.md) §5, "Dates and the site time zone"). A date field that takes
its zone from a required `timeZone` field (`zoneField`) needs no site zone.

The admin's date fields no longer have the precision `time`: a time of day without a date is the `time` type
(`timeField()`), stored as the text `HH:mm`. A collection field that set `precision: "time"` in
`fieldOverrides` needs a manual step: add a `time` field to the model, copy the stored values into it with a content
migration and drop the old field.

## Declaring a type

An optional `shared/field-types.ts` exports the map as its default export. It is reachable as
`#kestrel/field-types`, and `defineFieldTypes` comes from `#kestrel/collections-ui`:

```ts
// shared/field-types.ts
import { defineFieldTypes } from "#kestrel/collections-ui";

export default defineFieldTypes({
  color: {
    storage: "text",
    schema: { type: "string", pattern: "^#[0-9a-f]{6}$" },
    empty: "#2266cc",
  },
});
```

| key | meaning |
|---|---|
| the map key | the type name. `^[a-z][a-zA-Z0-9]*$`, and not one of the built-in backend or admin names |
| `storage` | the `kestrel-content-default` type the value is stored as: `text`, `richtext`, `number`, `boolean`, `date`, `slug`, `json`, `enum` or `ref`. `enum` still needs `options` and `ref` still needs `to` on the field that uses it |
| `schema` | a JSON-schema fragment for one value, not a document. It validates the collection field and the block prop. A position marked `format: "html"` is sanitized when the value is saved, in a row as well, and a type stored as `richtext` is sanitized as a whole (`docs/consuming-kestrel-web.md`, "Stored HTML") |
| `empty` | optional; the value a field of that type starts at in a new entry; a field stored as `null` does not get it. The admin registers it as the type's `registerFieldEmpty` at startup. Every new field gets its own copy, so `empty` must be a JSON value; a function throws, a class instance loses its prototype. The server checks it like any value, so it has to pass `schema`; without `empty` the field starts as `null`, which always passes |

A mark (`format: "html"`, `x-kestrel-address`, `x-kestrel-filled`, `x-kestrel-ref`, `x-kestrel-accept`) at a place
the server does not read, for example under `then`, stops the build. The message names the type, the place and the fix.

A string that holds a part of a link address is marked `x-kestrel-address` with `url`, `email`, `tel` or `hash`. When it
is saved, the server removes control characters and white space at its edges, and the leading `#` of an anchor, and
names the change in `_corrected`. Link values and the default navigation schema carry the mark; a string without it is
stored as it was sent.

A place without a mark is stored as it is sent: the server does not sanitize a text there and does not know the file or entry
it names. The same goes for a member or a variant of the value that only a body schema of your own
(`schemas/<name>.body.json`) takes and the `schema` of the type does not: mark it there.

`defineFieldTypes` throws at config time for a bad name, a storage type the content module does not
have, or a `schema` that is not an object.

Nothing else in the app has to change: the file is optional, and without it every alias resolves to
an empty map.

## Wiring it up

`kestrel.config.ts` passes the map to both preset builders:

```ts
import fieldTypes from "./shared/field-types";

const modules = presetModuleConfig({ …, model: contentModel, fieldTypes, pipelines: pipelineChanges });
export const preset = definePreset({ modules, features, collections: contentTypes, fieldTypes, ...pipelineChanges });
```

`presetModuleConfig` resolves every declared type to its storage type *before* the content model
reaches `kestrel-content-default`, so `{ type: "color" }` arrives there as `{ type: "text" }`. A type
name nobody declared throws naming the field:

```
presetModuleConfig: collection field "pages.accent" has unknown field type "color"
 – declare it with defineFieldTypes() and pass it as "fieldTypes"
```

`presetSchemas` adds one inline fragment per collection field of a declared type, keyed
`"<collection>.<field>"` (for a type stored as `richtext` with `type: "string"` and `format: "html"` set), next to the file-backed `settings.navigation`, `<collection>.body` and
`redirects.rules` schemas — `kestrel-validate-jsonschema` takes a path or an inline object per
target. `definePreset` puts a `validate.check:<collection>.<field>` step in front of
`content.create`/`content.update` (multi collections) and `content.set` (`settings`, `redirects` and
single collections), so an invalid value answers `400 VALIDATION` with
`details.fields: [{ field, message }]` and the admin shows it on the field. Absent and `null` pass:
the check step skips a field the payload does not carry. A localized field needs nothing extra — the
payload carries one locale's value at a time. `definePreset` only knows the field's type when it gets
`fieldTypes` too; given to `presetModuleConfig` alone, the schema would never run, so `definePreset` throws
with `preset/unchecked-field-schema`, naming the field and the pipeline.

Typing the model against the declaration keeps `shared/model.ts` honest:

```ts
import type { ContentModelType } from "#kestrel/pipelines";
import type fieldTypes from "./field-types";

export const contentTypes = {
  // …
} satisfies Record<string, ContentModelType<keyof typeof fieldTypes>>;
```

## Naming the type for editors

The block details of the block picker show each field's type by name. The admin looks the name up under the admin
string `field.type.<name>` and falls back to the type name in readable form (`colorPicker` becomes "Color Picker").
Add the strings in `shared/admin-i18n.ts` (`docs/admin-i18n.md`):

```ts
export default defineAdminI18n({
  en: { "field.type.color": "Colour" },
  de: { "field.type.color": "Farbe" },
});
```

## Collection names

`kestrel-content-default` and `kestrel-validate-jsonschema` both require `^[a-z][a-z0-9_]*$` for a
type name, so `definePreset` rejects anything else at config time rather than letting the app build
and fail at boot. `blogPosts` is not a legal collection name; `blog_posts` is.

Some names belong to the preset itself, and `definePreset` refuses them with the reason, so the server does
not start: `admin`, `events`, `health`, `images`, `insights`, `limits`, `links`, `login`, `logout`, `me`, `media`,
`migrations`, `paths`, `ready`, `references`, `replication`, `routes`, `site`, `system` and `users`. The list is not
kept by hand: it holds the prefix of every permission the preset's own pipelines require (a collection
named `system` would grant `system.*` to its editors, which also opens replication restore and event
retries), the first segment of each of the preset's own routes and the segment after `/admin/`, the routes the
layer's server answers before the collection's (`GET /ready` and `GET /limits`), and the admin's own pages.
`pages`, `settings` and `redirects` are collections the preset composes itself and stay allowed. `reservedCollectionNames()` from `#kestrel/pipelines` answers the current list with each reason.

## What a factory returns

`layers/core/app/utils/field-factories.ts` is auto-imported into every app file. Each factory builds a
`SerializedField` and wraps it in an object that is simultaneously a valid Vue prop declaration:

```ts
{
  type: String,                      // the Vue prop constructor, for the runtime component
  required: false,
  default: …,                        // objects/arrays become a () => clone(value) factory
  [Symbol.for("kestrel.field")]: {   // the schema the build reads back out
    type: "text", required: false, unique: false, label: …, default: …, condition: …, options: { … }
  }
}
```

A block that stores no value for a prop renders with the `default`, and `BlockFields.vue` shows it at the field
(`withPropDefaults()` in `utils/edit-form.ts`) and decides by it which fields a `condition` shows; it is stored once an
editor changes the field. A stored `null` stays empty in both. In a row of a repeater the default fills only a new row.

A field of a collection gets its `default`, or the value its type starts with, in a new entry and, when it is localized,
in a language the entry was never stored in (`storedValues()` in `utils/stored-values.ts`). In an existing entry a
stored `null` is empty: `''`, `[]`, a date range without ends, or `null` for a type that starts with a value (a required
choice, a boolean, a type with `empty`), so a field component has to take `null`. The API answers `null` for a field that
was added to the type after the entry was stored, too; such a field is empty in that entry, as the site gets it.
A condition reads the same values: `is: false` does not match a boolean stored as `null`, `empty` does.

A save sends a stored `null` back as `null` while the field is unchanged (`useStoredNulls.ts`); a field typed into and
emptied again counts as unchanged. An emptied text goes as `''`, any other emptied required field as `null`. Whether a
field changed is decided by what it holds (`fieldContentEqual()` in `utils/field-content.ts`): in blocks, repeater rows,
links and the texts for search engines `''`, `null` and a missing member are one content, except a block prop with a
`default`, which shows that default while it is missing. A `json` value and one of your own field types count exactly.

A required field that is empty does not refuse the save of a draft or of a working
copy, whether it was stored empty, was emptied in the form or belongs to a new translation; the save marks it as a gap.
Creating a new entry needs the collection's own required fields in every state. The props of a block and the fields of a repeater row, at any depth, are
asked for only by a save that goes live: publishing, saving a live entry, saving a single entry or an entry of a
collection without a workflow, and applying a working copy. Hidden blocks are not asked. Such a refusal marks each place,
names up to three of them in the notice, and the names lead to the field. The rules stand in `useEditFormValidation.ts`
(`emptyFields()`, `openGaps()`, `validateBlocksClientSide()`); `utils/form-gaps.ts` finds the places and is held to the
server's `completeness@1` by a test.

`textField` and `richtextField` take `rules`, a list of checks on the input, which the server enforces as well; see
[Rules on the input of a text](consuming-kestrel-web.md#rules-on-the-input-of-a-text).

`serialize()` puts `required`, `unique`, `label`, `hint`, `default` and `condition` at the top level of the
`SerializedField` and packs every other option key into `options` — so `textField({ maxLength: 80 })`
becomes `options: { maxLength: 80 }`. `hint` is a localized help text
(`textField({ hint: { en: "…", de: "…" } })`) that the admin opens from an info button in the label row, and keeps as the
field's accessible description; it is also copied into
`options.hint` until kestrel-web 5, so a field type of your own that reads `options.hint` keeps working,
but should read the `hint` prop. `mediaField`/`relationField` additionally set `single` and
`relation`; `repeaterField` unwraps its nested declarations back into plain `SerializedField`s under
`options.fields`.

`field(type, options)` is the same thing with an arbitrary type string and `[Object, Array, String,
Number, Boolean]` as the Vue prop constructor, so any JSON value passes Vue's own prop check:

```ts
export function field(type: string, opts: AnyFieldOptions = {}): FieldProp<unknown>
```

The `type` parameter is a plain `string`. `FieldType` (`layers/core/app/types/kestrel.ts`) lists the
thirteen built-ins and ends in `(string & {})`, so a declared name type-checks everywhere.

## How the build reads it

`layers/core/modules/blocks/extract-block.ts` evaluates the `defineProps` and `defineBlock` arguments
statically, with every export of `field-factories.ts` in scope, and pulls the `kestrel.field` symbol
off each resulting value. There is no allow-list of type names: whatever `field()` produced is
serialized into `#kestrel/blocks` verbatim. A factory that is referenced but not called
(`heading: textField`) fails the build naming the prop.

The blocks module loads `shared/field-types.ts` once at setup (and restarts the dev server when it
changes) and uses it twice. It stamps `storageType` onto every extracted field of a declared type —
the admin's fallback, below — and it hands the map to `layers/core/block-schema.ts`, whose
`fieldSchema()` default branch now emits the declared fragment instead of `{}`:

```json
"props": {
  "type": "object",
  "properties": {
    "heading": { "anyOf": [{ "type": "string" }, { "type": "null" }] },
    "accent": { "anyOf": [{ "type": "string", "pattern": "^#[0-9a-f]{6}$" }, { "type": "null" }] }
  },
  "additionalProperties": false
}
```

A required prop keeps the `null` branch too, so a draft with an empty one is saved. The schema names the required places
with `x-kestrel-filled`, in the `then` of a condition for a prop with a `condition`, and both ends of a required date
range; `completeness@1` reads it when content goes live. A block marked `hidden` carries `x-kestrel-filled-unless`, so
nothing inside it is judged. A type that was never declared still falls back to `{}`, and `additionalProperties: false`
still rejects props the block does not declare. In the preview of a draft a block can therefore get an empty required
prop.

`required` means: never live and empty, a draft may be. See "Required fields of live content" in
`consuming-kestrel-web.md`.

A required prop with a `default` may be missing, since the block renders with the default: a page stored before the
block got the prop stays live. A stored `null` is empty all the same, and a default that is empty itself (`null`,
`''`, `[]`, or a date range without both ends) does not count. A `condition` reads the default of a prop that is not
stored. A field in a row of a repeater has to be stored whatever its default is, because a stored row gets none.
Whoever reads the content API gets the block as it is stored: without the prop, and without the default.

The page-body schema does not ask for a required value, so a draft may hold `null`, `''` or `[]` in a required
field. What goes live is judged by `content.complete`, and by the admin before it sends such a save: no value (and no
default of a block prop), `null`, `''` and an empty list are all empty.

## How the admin picks a component

`layers/admin/app/components/field/Renderer.vue` is the single dispatch point for every field in the
record editor, the block inspector and every repeater row. It resolves the field's own type first,
the field's `storageType` second, and `Unsupported.vue` last. `GET /api/admin/schema` reports the
declared name and carries the storage type alongside it:

```json
"accent": { "type": "color", "storageType": "text", "required": false, "unique": false, "localized": false }
```

so a field whose type has no component yet is still editable — it renders the storage type's
component with a visible note underneath (`field.customType.unregistered`) instead of an inert
placeholder. A field stored as `json` also carries `schema`, the JSON Schema the server checks its value with; the
admin reads there which members of a stored value the site no longer declares.

`Renderer.vue` asks `layers/admin/app/utils/field-components/builtin.ts` for a type's component: a component
registered in `fieldComponents` (`layers/admin/app/utils/field-registry.ts`) first, the built-in one second. Only the
renderer imports the built-in components, so `field-registry.ts`, which a plugin of the project calls on the public
site as well, imports no component and keeps the admin out of the public bundle. Both registries are
`shallowReactive`, so `Renderer.vue`'s `computed` re-runs when a registration arrives after the field first rendered:

| function | file | effect |
|---|---|---|
| `registerFieldComponent(type, component)` | `utils/field-registry.ts` | maps a type name to a component |
| `registerFieldEmpty(type, make)` | `utils/field-empty.ts` | the value a new, empty field of that type starts at, copied for every new field, so it must be a JSON value (a function throws, a class instance loses its prototype); `empty` in the declaration registers this for you |

A component receives `FieldComponentProps` (`field`, `name`, `fieldKey?`, `locale`, `hint?`, `error?`, `gap?`,
`rowErrors?`, `disabled?`, `id?`) plus a `v-model`. `name` is the already-resolved label; `hint` is the already-resolved help text
of the field, which the component shows below the input and ties to it with `aria-describedby`; `fieldKey` is the
field's key in the record, set by the renderer. A component of your own receives `hint` like `fieldKey`: it is
passed whenever the field declares one, so show it and reference it from the input with `aria-describedby`. A component
whose template has several root nodes does not inherit the passed `field-key`, `hint` or `gap` attribute and Vue warns
about it in development; declare the props or set `inheritAttrs: false`.

`gap` says that a required field is stored empty and that the entry cannot go live without it. A draft or a working copy
is saved all the same, so it is no `error`: pass it to `KestrelUiField` or `KestrelUiFieldset` as `warning`, which shows
it only while there is no `error`.

A field writes only by assigning a new value to its model, never into the object or array it received. The editor
keeps the undo history and the unsaved state from these assignments, so it hands every field a read-only view of its
value. For a list, build a new array:

```ts
const model = defineModel<string[]>({ default: () => [] });

function addTag(tag: string) {
  model.value = [...model.value, tag];
}
```

`model.value.push(tag)` instead is ignored: the value and the form stay as they were, and in development Vue warns
"target is readonly". The same holds for a property of an object value: assign `{ ...model.value, key: next }`.

Ctrl+Z, Ctrl+Y and Shift+Ctrl+Z (Cmd on macOS) undo and redo the whole record while the focus is on a button or on the
page. A text input, textarea or `contenteditable` element keeps its own undo once it has fired `input`, and rich text
keeps its history keys. In a text field that has fired no `input`, the keys act on the record only when the step changes
what the open panel shows, the selected block or the page's own fields; otherwise they do nothing. A field that changes
its content by code and has an undo of its own calls `preventDefault()` on the keys it handles; otherwise the record's
undo can run as well.

### Control characters in a text

A control character is invisible and stored as typed. A text field, a rich text field, the alternative text, title and
description of a file, the title and description of the search result and the text of a link say which one they hold
and, outside rich text, where; a button takes them out of that field. A tab and a line break are none of them. A field of one line shows a stored line break as a space and says so; an edit stores the space. U+0000 and a surrogate without its partner cannot be stored: a text field removes them when it is
left and says so, and the server removes them from every text.

### The number field

A number is typed in the notation of the admin language; the decimal sign is the comma in German and the point in
English. The other of the two, a space (also a no-break or narrow space) and an apostrophe separate thousands where the
groups fit: one to three digits that do not start with `0`, then groups of exactly three, with one kind of separator.
Where a point or comma does not fit as a separator, it is the decimal sign.

| typed | German | English |
| --- | --- | --- |
| `1234,5` | 1234.5 | 1234.5 |
| `1.234` | 1234 | 1.234 |
| `1,234` | 1.234 | 1234 |
| `1.234,5` | 1234.5 | unreadable |
| `1.5` or `1,5` | 1.5 | 1.5 |
| `1 234 567`, `1'234'567` | 1234567 | 1234567 |
| `-5`, `+5`, `−5`, `1e5` | -5, 5, -5, 100000 | the same |
| `1.234.5`, `1.23.456`, `12e`, `5 px` | unreadable | unreadable |

Spaces around the number are skipped, an empty field has no value. A number above 9007199254740991 in either
direction, and one that would be stored with other digits, gets a message instead of being rounded. The entry keeps the
value from before the edit while the text gives no number, and it cannot be saved until the text is corrected, emptied
or discarded. The text stays while the value stays the same: an undo, a restored backup or another change of the value
drops it and shows the new value. The local backup holds values, not such a text. Reading a text and judging the value
are apart: `min`, `max` and `integer` apply to the number read.

A field of a site's own that uses `KestrelUiNumberInput` takes `useNumberField`. It gives the error and the note to
show, holds the save, keeps the text while the field is away and leads to the field from the notice of a refused save:

```vue
<script setup lang="ts">
import type { FieldComponentProps } from '#kestrel-admin/utils/field-component'
import { useNumberField } from '#kestrel-admin/composables/useNumberField'

const props = defineProps<FieldComponentProps>()
const model = defineModel<number | null>()
const { error, note, rejected, onReading } = useNumberField({
  fieldKey: () => props.fieldKey,
  label: () => props.name,
  value: () => model.value,
  error: () => props.error,
})
</script>

<template>
  <KestrelUiField :id="id" :label="name" :error="error" :note="note" :warning="gap">
    <template #default="f">
      <KestrelUiNumberInput v-model="model" :disabled="disabled" v-bind="f" :rejected="rejected" @reading="onReading" />
    </template>
  </KestrelUiField>
</template>
```

### The date field

Day, month and year are typed in any order and stay as typed; the order on screen follows the admin language. The second
digit of a day or a month and the fourth of a year move on to the next part, as do a point, a slash, a hyphen, a comma and a
space. Whoever enters a part anew, by focus or click, replaces it with the first digit; until then every digit stays, one too
many as well (`01.02.20281`). The arrow keys count up and down, the day within its month. A date is pasted into any part,
written as `2028-02-29` or in the order of the language (`29.02.2028`, `02/29/2028`). In a field with a time, a space or a
comma behind the year goes on to the time, and a time behind a pasted date goes there too (`29.02.2028 10:30`,
`2028-02-29T10:30`). Of any other text nothing is taken, and the field says so and names the forms that work. A date needs
day, month and a year of four digits. While one is missing or the year has more, or there is no such day (32 January,
29 February 2027, 31 April) or month (15.13.2028), the entry keeps the date from before the edit, the field names cause and fix once it is left, and the entry cannot be saved until the date is
corrected, emptied or discarded. This goes for dates with a time and for both ends of a period too, where a missing or an
unreadable time holds the entry the same way.

A field of a site's own around `KestrelUiDatePicker` or `KestrelUiDateRangePicker` listens to `incomplete` and does not use
the value while it is `true`; `field/Datetime.vue` and `useHeldDate()` show how the form holds the save.

### The date range field

`dateRange` (from `dateRangeField`, or a collection field `{ type: "dateRange" }`) shows two fields, From and To. In the
modes `datetime` and `date` each is typed like a date field and has a calendar button; with a time each end is a
date field next to a time field and a "Now" button, and in a narrow column such as the block inspector the ends stack. In mode `time` they are two time fields side by side, without a
calendar; a span across midnight is not a value of this mode. Both buttons open the same calendar, which edits the end that opened it and shows the
whole range. Picking From while To is empty moves the calendar on to To. With a time, picking a day keeps the time of the end, or puts 00:00 (From) or 23:59 (To) there when it has none; the
calendar has no time row. An end with only a date or only a time is not a value: the field names the missing part
under that end and refuses saving until the end is complete or both parts are cleared. A To before From stays as entered and the field names the
problem, so the editor decides which end is wrong. `fromLabel` and `toLabel` replace "From"/"To"; `mode: "date"` takes
whole days, `mode: "time"` times of day.

A new range starts as `{ from: null, to: null }`. That object is not empty for a condition's `empty` operator, which
tests for `undefined`, `null`, `''` and `[]` only, so a condition on a range field holds `empty` only while the field
has no value at all.

### The time and time zone fields

`time` (from `timeField`, or a collection field `{ type: "time" }`) is one input for a time of day, typed as `09:30`
(or `9.30`, `0930`) or picked from the list of times its `step` spaces out; a toggle shows or hides that list. A
text that is no time of day is named on the field and not saved. The value is the text `HH:mm`, in 24 hours whatever
the interface locale shows.

`timeZone` (from `timeZoneField`, or `{ type: "timeZone" }`) is a searchable list of the IANA zones, grouped by region,
each with its current offset (`UTC+01:00`). While the field is optional, the site time zone comes first, under the heading
"Site default"; choosing it stores nothing (`null`), and the closed field shows its name with "Default" behind it. A
required field has no such entry and starts unchosen. A stored name this browser does not
know is shown with a warning, and the editor can pick another zone.

A date field that names a `timeZone` field in `zoneField` shows that picker under the date and hides the zone field
from the form's own field list. The date field itself explains the rule: the zone changes the instant, not the time on the
clock.

### The choice field

`choice` (from `choiceField`, a collection's `enum`, or a `text` or `json` field that `collectionsUi` shows as `choice`)
stores one value or, with `multiple`, a list of values from `choices`. A single choice is a select; a multiple choice shows checkboxes, or a button group with
`display: "buttons"`. Both store the values in the order they were ticked. The server takes only values from `choices`, in
a block, a row and a collection field, and `null` for none; an empty text is no choice. A collection field of a [type of your
own](#declaring-a-type) shown as `choice` is held to the choices and to the schema of its type. A stored value that is not one of
them, such as a removed choice or a single text where `multiple` asks for a list, is shown as a chosen option with a warning triangle, and the field names cause and fix. A
save that carries it is refused until it is taken out or, in a single choice, another option is chosen. The admin does not
change such a value by itself.

The schema carries `x-kestrel-choice: true` beside the `enum` of the values. With it an entry comes back from the trash with a
value that is no option any more, in a collection field, a block or a row; the answer names the value in `_unoffered`, and
the admin then names the fields. A value of another form, such as a single text where `multiple` asks for a list, is refused
there as in a save. The result of a bulk job that restores entries leads to each entry with such a value. In the schema of [your own field type](#declaring-a-type) the keyword beside an `enum` does the same.

`sortable: true` together with `multiple: true` lets the editor put the chosen values in order:

```ts
colours: choiceField({ choices: [{ value: "red" }, { value: "green" }, { value: "blue" }], multiple: true, sortable: true }),
```

The field then lists the chosen values as numbered rows with a select below that adds one of the others at the end.
A row moves by its up and down arrows, by dragging its grip, or from the keyboard: Space on the grip lifts it, the
arrow keys move it, Space drops it and Escape puts it back; a screen reader hears each move. The stored value stays
an array of values, in the order of the rows, and the block schema is the same as without `sortable`. A stored value
that is no longer one of the `choices` keeps its row under its raw value. A read-only field
shows the values in their stored order. `sortable` takes the place of `display`: the types refuse it without
`multiple: true` or together with `display`, and so does `choiceField` at run time, which fails the block build with
the reason.

### The media field

`media` (from `mediaField`, or a collection's `ref(media)`) stores media ids, one or a list with
`multiple`. `field/Media.vue` resolves the chosen ids through `listMedia`. An empty field is a dashed drop zone with
the buttons "Library", which opens the picker over the library, and "Upload". A file dropped on the zone or chosen
with "Upload" goes through the upload dialog (origin, size and type checks), is stored in the library and enters the
field in one step; a failed upload stays below the zone with its error id and a retry. The upload button and the drop
text show only for a caller who may upload, the library button only for one who may browse. A field with a single
file refuses several dropped files. A chosen single file is one row: preview, name, size and dimensions, and icon
buttons for the crop, for replacing it by another file from the library, and for removing it; an image without
alt text gets the line "Alt text missing" below the row. Neither the buttons nor the zone appear on a read-only
field. An id whose item went to the trash keeps its row, marked as in the trash, with a hint above the list.
When the library cannot be reached while a pick is confirmed, the field keeps its value and shows a message above
the list asking to choose again, with the error id of the failed request. When the first lookup
of the chosen items fails, the field shows a warning with a "Reload" button instead of rows it cannot name; the
stored value stays, and the next change of the field or media event looks the items up again as well.

With `multiple`, the field shows the number of files in the label row and lists the chosen files as rows with a
thumbnail, the file name, up and down arrows and a remove button; the thumbnail of an image that can be framed carries a
crop mark and is the button that opens the crop editor. An image without alt text carries a warning icon of that name; "Add media" below the list opens the picker. A row moves by its arrows, by dragging its grip, or
from the keyboard: Space on the grip lifts it, the arrow keys move it, Space drops it and Escape puts it back; a
screen reader hears each move. The stored value stays an array of media ids in the order of the rows, so no option
is needed. While some files of the field cannot be loaded, a move works on the ids in the stored value, and the files
that are not shown keep their places. Confirming the picker again keeps the order of the files that stay and adds
new ones at the end. It changes only what differs from the selection the picker opened with: a file that arrived
meanwhile, such as a finished upload, stays, and picked files that no longer fit under the field's maximum are left
out with a note. A single media field and a read-only field show no arrows or grip.

#### Which files a media field takes

`accept` limits the files a media field takes. It is `"any"` (the default), `"image"`, or a list of media types
and `type/*` wildcards as in the HTML `accept` attribute:

```ts
poster: mediaField({ accept: "image" }),
clip: mediaField({ accept: ["video/*"] }),
recording: mediaField({ accept: ["video/mp4", "video/webm"] }),
```

A collection's `ref(media)` field is an `"image"` field; `fieldOverrides` sets another value:
`fieldOverrides: { recording: { options: { accept: ["video/*"] } } }`. A list entry is a lower- or upper-case
`type/subtype` or `type/*`; file extensions, `*`, `*/*`, `*+xml`-style suffix wildcards and parameters are not. An
empty list or an entry of another shape fails the block build, naming the block file and the field, and for a
collection override stops `presetModuleConfig()` and `definePreset()` at boot, naming the collection and the field.
`"image"` is the same as `["image/*"]`, except that its picker offers only the images filter. A single string other
than `"any"` and `"image"`, such as `"video"`, is taken as `"any"`; the block build and `definePreset()` log a
warning for it that names the field and suggests the list form.

The picker starts on the type filter all accepted types fall under (images, videos, other files), or on all
files when they span several, and the editor may switch filters. A file of another type stays listed but greyed
out and cannot be picked: the tile or row is `aria-disabled` and says which types the field takes ("Only videos
here", "Only MP4, WEBM here"), and that text is part of its accessible name. An id the field already holds stays
selected even when its type does not match, so the editor can remove it. Uploading from the picker offers only
matching files in the file dialog, and of picked or dropped files it uploads the matching ones and names the
others, the first five and a count of the rest, in a warning above the list; a file whose browser reports no type
counts as not matching. A dismiss button, a folder change or a filter change closes the warning.

The admin and the server enforce `accept`: `presetModuleConfig()` hands the list to `kestrel-references-default`, which refuses an id of another type in a block prop, in a collection `ref` field, in a collection `json` field shown as media or in a row of a collection's repeater with `MEDIA_TYPE_NOT_ACCEPTED`, naming the field. `"any"` and a single string other than `"image"` stay unchecked. `kestrel upgrade data` lists stored files of another type (`data/media-type`).

#### Image sizes at the field, and the hint for a small picture

A media field can name the sizes the site shows its picture in, in the form of `defineBlock({ imageSizes })`:

```ts
image: mediaField({ accept: "image", imageSizes: [{ name: "hero", width: 1920, height: 840, fit: "cover" }] }),
logo: mediaField({ accept: "image", imageSizes: [{ name: "logo", width: 320 }] }),
badge: mediaField({ accept: "image", imageSizes: ["logo"] }),
```

An entry is a size written out, or the name of a size of `app/image-sizes.ts` or of another block or field, so that a
size is declared once. Fields in repeater rows take the option as well. A field of a collection names sizes only:
`fieldOverrides: { photo: { options: { imageSizes: ["portrait"] } } }`. The build adds the sizes of the fields to the one
list the server renders, and to the sizes of their block. It fails for one name declared with other numbers in two
places, naming both, and for a name nothing declares. `shared/collections-ui.ts` is checked when the build or the
dev server starts, and again when the server starts, which refuses to boot for a name nothing declares. A file the
build cannot load is reported there with the cause.

The admin points out a chosen picture that is smaller than the site shows it: at the field, at the row of a picture
list, and in the library opened from the field, where the picture carries the mark "Too small", with the same sentence on it (at a tap on
touch screens), and stays selectable.
Nothing is refused, saving and publishing are not affected, and the hint counts in no list of problems.

- Each size is judged on its own. A `cover` size needs its width and its height. A size without `cover` that declares a
  height fits the picture into that box in its own ratio, so a picture is too small only when both sides fall short,
  and the hint names the pixels it is shown at: 300 × 600 in a box of 800 × 800 needs 400 × 800. A size without a
  height needs its width. Where several sizes ask for more, the hint names the largest width and height.
- A size counts as the size it is shown in. One declared twice as large for sharp screens therefore asks for that
  many pixels.
- A stored crop is not considered: the hint compares the whole picture. The crop window says when a crop is too small.
- A field without sizes of its own takes those of its block, when the block has exactly one field that takes pictures.
  A block with several picture fields, and a collection field, need sizes at the field.
- The picture is judged by the size it is shown in (`framing`, so a portrait photo counts as portrait). There is no
  hint for an SVG, for a picture whose shown size is not known, or without the `images` feature.
- The hint appears on content that exists already, as soon as the site runs a version with it. `sizeHint: false`
  switches it off for a field whose layout never stretches a picture: kestrel does not enlarge pictures.

A single image tile also carries a "Crop" icon button, and in the list of a `multiple` field the thumbnail is that
button, when the item is an image the server reports
oriented dimensions for (or one browsers display, whose dimensions the editor measures), that the editor
can show, and the role may run `setMediaFraming`. It opens the same crop editor as the
media viewer (see "Focus and crop" in [`consuming-kestrel-web.md`](consuming-kestrel-web.md)), nested
over the record editor. From a field that names image sizes, the ratios of those sizes stand first and the editor
starts on the first of them. Else, in a block that declares image sizes, it starts on the ratio of the first of
them, in the block's order, that has one; elsewhere it starts on the focus. The editor saves the focus and the
crops on the media item through `PUT /api/media/:id/framing`, not in the field, so the record gains no unsaved
change, the framing applies to every record that uses the image, and the button stays available on a read-only
field. The
picker dialog itself offers no crop button, and neither does a tile whose item comes without the whole
`framing` (`focus`, `crops` and `ratios` besides `width` and `height`), as it does for a role whose
`roles.fields` grant for `media` leaves it out; the media viewer offers no "Crop" for it either. The field reads a chosen item again once all its variants have
finished rendering, so on a WebP original the button appears after those renders are done.

## A colour field, end to end

The declaration above is the whole backend side. The collection field names the type:

```ts
// shared/model.ts
pages: {
  kind: "multi",
  fields: {
    …,
    accent: { type: "color" },
  },
},
```

and a block prop names the same type, with no second declaration:

```vue
<!-- app/blocks/Hero.vue -->
<script setup lang="ts">
const props = defineProps({
  heading: textField({ required: true, label: { en: 'Heading', de: 'Überschrift' } }),
  accent: field('color', { label: { en: 'Accent colour', de: 'Akzentfarbe' }, default: '#2266cc' }),
})
defineBlock({ label: 'Hero' })

const accentColor = computed(() => (typeof props.accent === 'string' ? props.accent : undefined))
</script>

<template>
  <section :style="{ '--block-hero-accent': accentColor }"><h1>{{ heading }}</h1></section>
</template>
```

`field()` is typed `FieldProp<unknown>`, so the prop arrives as `unknown` — narrow it in a `computed`
below the macro, never inside the macro's argument, which is read statically at build time.

### The admin component

It is an ordinary consumer component and lives in the consumer's own `app/components/`
(`playground/app/components/ColorField.vue` is the worked example). Two consequences:

- The **UI-kit-first ESLint rule only covers `layers/admin/app/**/*.vue`**, so it does not run on a
  consumer component — but the rule behind it still applies. Build the component from
  `layers/admin/app/components/ui` (`KestrelUiField` for the label/error/description frame,
  `KestrelUiTextInput`/`KestrelUiSelect`/… for the control) and style it with the admin's `--k-*`
  tokens (`docs/admin-tokens.md`) rather than restyling. Never read a `--color-*` name in an admin
  component: the public stylesheet declares several of them on `:root`, and the admin inherits those. A control the kit does not have yet belongs in the kit, not in a consumer
  component (`architecture.md` § UI kit first).
- The **admin CSS scope test only covers the layer's own stylesheet**, so scope the component's rules
  yourself: it only ever renders under `.admin`, so prefix its selectors with `.admin` and introduce
  no global rules.

```vue
<!-- app/components/ColorField.vue -->
<script setup lang="ts">
import { computed } from 'vue'
import type { FieldComponentProps } from '#kestrel-admin/utils/field-component'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<FieldComponentProps>()
const model = defineModel<string | null>()

const viewOnly = useViewOnly()
const required = computed(() => props.field.required === true)
const swatch = computed(() => (/^#[0-9a-f]{6}$/.test(model.value ?? '') ? model.value ?? undefined : undefined))
</script>

<template>
  <KestrelUiField :id="id" :label="name" :error="error" :warning="gap" :required="required">
    <template #default="f">
      <span class="color-field">
        <span class="color-field__swatch" :style="{ background: swatch }" aria-hidden="true" />
        <KestrelUiTextInput v-model="model" :disabled="disabled && !viewOnly" :readonly="viewOnly" placeholder="#2266cc" v-bind="f" />
      </span>
    </template>
  </KestrelUiField>
</template>
```

A person whose role may not change the entry reads it in read mode. `useViewOnly()` returns `true` there, and
`disabled` is `true` as well, so a component that only passes `disabled` on looks disabled: its value has poor
contrast and cannot be focused or copied. In read mode make the control `readonly` and not `disabled`, and leave out
everything that changes the value (buttons, pickers, keyboard shortcuts). An empty read-only `KestrelUiTextInput` or
`KestrelUiTextarea` shows "—" by itself.

`KestrelUiField` owns the label, the required marker, the error or warning line and the
`id`/`aria-describedby`/`aria-invalid` wiring, which it passes to its default slot; bind them onto the
control with `v-bind="f"` rather than setting them yourself. When your component changes what was entered, such as
spaces removed at the edges, name it in `note`: an info line under the field that a screen reader reads out once. Pass
`null` while there is nothing to say, and leave the prop out in a field that never says anything. A `hint` becomes the
info button in the label row, and the `counter` prop (or slot) puts a figure such as "17 / 60" at the end of that row;
set `counterWarning` while the `warning` is about that figure, which gives it the colour of the warning. The built-in
field components
(`layers/admin/app/components/field/Text.vue` and its siblings) are the reference for this shape.

A Nuxt plugin registers it. The registries are reactive, so a late registration is picked up, but a
plugin is still the right place — it runs once, before the first editor renders. The plugin runs on the public site
too, so load the component with `defineAsyncComponent`: a static import would put it, and the admin components it
uses, into the bundle every visitor loads:

```ts
// app/plugins/kestrel-field-types.ts
import { defineAsyncComponent } from 'vue'

export default defineNuxtPlugin(() => {
  registerFieldComponent('color', defineAsyncComponent(() => import('../components/ColorField.vue')))
})
```

`registerFieldEmpty('color', …)` is not needed here: `empty` in the declaration already did it.

### What the backend answers

```
POST /api/pages  { "slug": "farbtest", "title": "Farbtest", "status": "draft", "accent": "blau" }
400 { "code": "VALIDATION", "step": "validate.check:pages.accent",
      "details": { "fields": [{ "field": "accent", "message": "must match pattern \"^#[0-9a-f]{6}$\"" }] } }
```

and for the block prop, through the page-body schema:

```
400 { "code": "VALIDATION", "step": "validate.check:pages.body",
      "error": "pages.body: /0/props/accent must match pattern \"^#[0-9a-f]{6}$\"" }
```

## What is and is not possible today

Possible:

- **One declaration for a collection field and a block prop**, with the same validation on both.
- **An admin editing component** through `registerFieldComponent` from a Nuxt plugin, and an empty
  value through the declaration's `empty` (or `registerFieldEmpty`). The admin runs under a
  Content Security Policy (`docs/deployment.md` §7): the component must not use inline event handler
  attributes, `javascript:` URLs, `eval()` or `new Function()`; Vue's `@click` and scripts it imports are fine.
- **Editing a field whose type has no component yet** — the storage type's component takes over and
  says so.
- **Limiting the rich text editor of a field**: a `richtextField` option or a `fieldOverrides.<field>.options`
  entry (`headings`, `formats`; `docs/consuming-kestrel-web.md`, field factories).

Not possible:

- **A type without a storage type.** Every declared type maps onto one of the content module's nine;
  a shape the built-ins do not cover is `storage: "json"` plus a schema fragment.
- **Per-type validation beyond one JSON-schema fragment.** Cross-field rules belong in a pipeline
  step of your own.
- **Replacing a built-in component** is what `registerFieldComponent("text", …)` does — a registered
  component takes precedence over the built-in one. Nothing prevents it and nothing supports it: the built-in components are internal to
  `layers/admin` and their props and behaviour change with the layer. `defineFieldTypes` refuses a
  built-in *name*, so a declared type can never shadow one by accident.
- **A public renderer hook per type.** The public site receives the stored value as-is; a block
  renders it itself.
