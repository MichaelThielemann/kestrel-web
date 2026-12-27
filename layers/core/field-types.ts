import { boundaryCast } from './app/utils/cast'
import { declaredFieldSchema, marksHtml } from './declared-schema'
import { ADMIN_FIELD_TYPES, BUILTIN_FIELD_TYPE_NAMES, TIME_OF_DAY_PATTERN } from './field-type-names'
import type { FieldType, SerializedBlock, SerializedField } from './app/types/kestrel'

export { BUILTIN_FIELD_TYPE_NAMES, TIME_OF_DAY_PATTERN }

export const STORAGE_FIELD_TYPES = [
  'text',
  'richtext',
  'number',
  'boolean',
  'date',
  'slug',
  'json',
  'enum',
  'ref',
] as const

export type StorageFieldType = (typeof STORAGE_FIELD_TYPES)[number]

export interface FieldTypeDefinition {
  storage: StorageFieldType
  schema: Record<string, unknown>
  empty?: unknown
}

export type FieldTypes = Record<string, FieldTypeDefinition>

export interface FieldTypesModel {
  kind: 'single' | 'multi'
  fields: Record<string, unknown>
}

export type CustomFieldTypes = Record<string, Record<string, string>>

const FIELD_TYPE_NAME_PATTERN = /^[a-z][a-zA-Z0-9]*$/

/** The names of the field types kestrel-web builds in on top of the storage types. */
export type BuiltinFieldType = (typeof BUILTIN_FIELD_TYPE_NAMES)[number]

/** What a `dateRange` field holds: points in time with or without the time of day, or times of day without a date. */
export type DateRangeMode = 'datetime' | 'date' | 'time'

/** The mode of a `dateRange` field from its options; anything but `date` and `time` is `datetime`. */
export function dateRangeMode(options: unknown): DateRangeMode {
  const mode: unknown = isFieldObject(options) ? options.mode : undefined
  return mode === 'date' || mode === 'time' ? mode : 'datetime'
}

/**
 * The JSON Schema of a `dateRange` value: numbers for `datetime` and `date`, `HH:mm` texts for `time`; `required`
 * asks for both ends in live content (`x-kestrel-filled`), either may be `null` in a draft. `x-kestrel-ascending`
 * lets a `kestrel-validate-jsonschema` that knows the keyword refuse a `to` before `from`; one that does not ignores it.
 */
export function dateRangeSchema(required = false, mode: DateRangeMode = 'datetime'): Record<string, unknown> {
  const value = mode === 'time' ? { type: 'string', pattern: TIME_OF_DAY_PATTERN } : { type: 'number' }
  const end = { anyOf: [value, { type: 'null' }] }
  return {
    type: 'object',
    properties: { from: end, to: end },
    required: ['from', 'to'],
    additionalProperties: false,
    'x-kestrel-ascending': ['from', 'to'],
    ...(required ? { 'x-kestrel-filled': ['from', 'to'] } : {}),
  }
}

/** What the build and the boot say about a date field with the removed precision `time`. */
export const TIME_PRECISION_REMOVED =
  'the precision "time" of a date field was removed; declare a timeField() block prop, or a "time" field in the model, for a time of day without a date'

/** The name of the string format `kestrel-validate-jsonschema` checks against the IANA time zone names of the running Node. */
export const TIME_ZONE_FORMAT = 'timezone'

/** The JSON Schema of a `timeField` value: an `HH:mm` text, or `null`. */
export function timeSchema(): Record<string, unknown> {
  return { type: ['string', 'null'], pattern: TIME_OF_DAY_PATTERN }
}

/** The JSON Schema of a `timeZoneField` value: an IANA time zone name, or `null` for the site time zone. */
export function timeZoneSchema(): Record<string, unknown> {
  return { type: ['string', 'null'], format: TIME_ZONE_FORMAT }
}

/** The definition of each built-in field type, its storage type, schema and empty value. */
export const BUILTIN_FIELD_TYPES: Record<BuiltinFieldType, FieldTypeDefinition> = {
  dateRange: { storage: 'json', schema: dateRangeSchema(), empty: { from: null, to: null } },
  time: { storage: 'text', schema: timeSchema(), empty: null },
  timeZone: { storage: 'text', schema: timeZoneSchema(), empty: null },
}

function fieldOverride(
  collectionsUi: Record<string, unknown> | undefined,
  collection: string,
  field: string,
): Record<string, unknown> | undefined {
  const ui = collectionsUi?.[collection]
  const overrides: unknown = isFieldObject(ui) ? ui.fieldOverrides : undefined
  const override: unknown = isFieldObject(overrides) ? overrides[field] : undefined
  return isFieldObject(override) ? override : undefined
}

function fieldOptions(collectionsUi: Record<string, unknown> | undefined, collection: string, field: string): unknown {
  return fieldOverride(collectionsUi, collection, field)?.options
}

function withBuiltins(fieldTypes: FieldTypes): FieldTypes {
  return { ...BUILTIN_FIELD_TYPES, ...fieldTypes }
}

const RESERVED_FIELD_TYPE_NAMES = new Set<string>([...STORAGE_FIELD_TYPES, ...ADMIN_FIELD_TYPES])

const ADMIN_TYPE_FOR_STORAGE: Record<StorageFieldType, FieldType> = {
  text: 'text',
  richtext: 'richtext',
  number: 'number',
  boolean: 'boolean',
  date: 'datetime',
  slug: 'slug',
  json: 'json',
  enum: 'choice',
  ref: 'relation',
}

export function adminTypeForStorage(storage: StorageFieldType): FieldType {
  return ADMIN_TYPE_FOR_STORAGE[storage]
}

function isFieldObject(field: unknown): field is Record<string, unknown> {
  return typeof field === 'object' && field !== null && !Array.isArray(field)
}

function fieldTypeName(field: unknown): string | undefined {
  if (typeof field === 'string') return field
  if (!isFieldObject(field)) return undefined
  return typeof field.type === 'string' ? field.type : undefined
}

/** A model field as the object it stands for: the string shorthand `"json"` is `{ type: "json" }`. */
export function fieldDefinitionOf(raw: unknown): unknown {
  return typeof raw === 'string' ? { type: raw } : raw
}

/** The storage type behind a model field or its string shorthand; a name nothing declares is returned as it is. */
export function storageTypeOf(field: unknown, declared: FieldTypes): string | undefined {
  const type = fieldTypeName(field)
  return type === undefined ? undefined : (withBuiltins(declared)[type]?.storage ?? type)
}

export function defineFieldTypes<T extends FieldTypes>(map: T): T {
  for (const [name, definition] of Object.entries(map)) {
    if (!FIELD_TYPE_NAME_PATTERN.test(name)) {
      throw new Error(
        `field-types: "${name}" must match ${FIELD_TYPE_NAME_PATTERN} (start with a lowercase letter, letters and digits only)`,
      )
    }
    if (RESERVED_FIELD_TYPE_NAMES.has(name)) {
      throw new Error(`field-types: "${name}" is a built-in field type and cannot be redeclared`)
    }
    if (!isFieldObject(definition)) {
      throw new Error(`field-types: "${name}" must be an object with "storage" and "schema"`)
    }
    if (!(STORAGE_FIELD_TYPES as readonly string[]).includes(definition.storage)) {
      throw new Error(
        `field-types: "${name}" has storage "${String(definition.storage)}" – use one of ${STORAGE_FIELD_TYPES.join(', ')}`,
      )
    }
    if (!isFieldObject(definition.schema)) {
      throw new Error(`field-types: "${name}" needs a JSON-schema fragment object as "schema"`)
    }
  }
  return map
}

export function customFieldTypes(types: Record<string, FieldTypesModel>, declared: FieldTypes): CustomFieldTypes {
  const fieldTypes = withBuiltins(declared)
  const custom: CustomFieldTypes = {}
  for (const [collection, model] of Object.entries(types)) {
    const fields: Record<string, string> = {}
    for (const [field, raw] of Object.entries(model.fields)) {
      const type = fieldTypeName(raw)
      if (type !== undefined && type in fieldTypes) fields[field] = type
    }
    if (Object.keys(fields).length > 0) custom[collection] = fields
  }
  return custom
}

/** The fields of one collection whose stored value carries HTML that the preset sanitizes on every write, a `body` with content blocks aside. */
export interface HtmlFields {
  /** Fields stored as `richtext`, whatever type the admin shows: the whole value is sanitized. */
  whole: string[]
  /** Fields stored as another type whose schema marks a position `format: "html"`: those positions are sanitized. */
  bySchema: string[]
}

/**
 * Per collection with at least one such field, the fields that hold HTML: a field declared `richtext` or of a custom type
 * stored as `richtext` goes to `whole`; any other field whose schema carries `format: "html"` anywhere, that of its custom
 * type or its entry `<collection>.<field>` in `schemas`, goes to `bySchema`, other than the `body` of a multi collection.
 */
export function htmlFieldsOf(
  types: Record<string, FieldTypesModel>,
  fieldTypes: FieldTypes,
  schemas: Readonly<Record<string, unknown>>,
): Record<string, HtmlFields> {
  const result: Record<string, HtmlFields> = {}
  for (const [collection, model] of Object.entries(types)) {
    const fields: HtmlFields = { whole: [], bySchema: [] }
    for (const [field, raw] of Object.entries(model.fields)) {
      const type = fieldTypeName(raw)
      const definition = type === undefined ? undefined : fieldTypes[type]
      if ((definition?.storage ?? type) === 'richtext') fields.whole.push(field)
      else if (field === 'body' && model.kind === 'multi') continue
      else if (marksHtml(definition?.schema) || marksHtml(schemas[`${collection}.${field}`]))
        fields.bySchema.push(field)
    }
    if (fields.whole.length + fields.bySchema.length > 0)
      result[collection] = { whole: fields.whole.sort(), bySchema: fields.bySchema.sort() }
  }
  return result
}

export function resolveStorageTypes(
  types: Record<string, FieldTypesModel>,
  declared: FieldTypes,
  where: string,
): Record<string, FieldTypesModel> {
  const fieldTypes = withBuiltins(declared)
  const resolved: Record<string, FieldTypesModel> = {}
  for (const [collection, model] of Object.entries(types)) {
    const fields: Record<string, unknown> = {}
    for (const [field, raw] of Object.entries(model.fields)) {
      const type = fieldTypeName(raw)
      const definition = type === undefined ? undefined : fieldTypes[type]
      if (definition !== undefined) {
        fields[field] = isFieldObject(raw) ? { ...raw, type: definition.storage } : definition.storage
        continue
      }
      if (type !== undefined && !(STORAGE_FIELD_TYPES as readonly string[]).includes(type)) {
        throw new Error(
          `${where}: collection field "${collection}.${field}" has unknown field type "${type}" – declare it with defineFieldTypes() and pass it as "fieldTypes"`,
        )
      }
      fields[field] = raw
    }
    resolved[collection] = { ...model, fields }
  }
  return resolved
}

function isRequired(field: unknown): boolean {
  return isFieldObject(field) && field.required === true
}

/**
 * One schema per collection field of a declared or built-in type, keyed `<collection>.<field>`. That of a type stored as
 * `richtext` takes nothing but a text, which is HTML as a whole. A `dateRange` field takes its mode from `collectionsUi.<collection>.fieldOverrides.<field>.options.mode`.
 */
export function fieldTypeSchemas(
  types: Record<string, FieldTypesModel>,
  declared: FieldTypes,
  collectionsUi?: Record<string, unknown>,
): Record<string, Record<string, unknown>> {
  const fieldTypes = withBuiltins(declared)
  const schemas: Record<string, Record<string, unknown>> = {}
  for (const [collection, fields] of Object.entries(customFieldTypes(types, declared))) {
    for (const [field, type] of Object.entries(fields)) {
      const definition = fieldTypes[type]
      if (definition === undefined) continue
      schemas[`${collection}.${field}`] =
        type === 'dateRange'
          ? dateRangeSchema(
              isRequired(types[collection]?.fields[field]),
              dateRangeMode(fieldOptions(collectionsUi, collection, field)),
            )
          : declaredFieldSchema(definition)
    }
  }
  return schemas
}

function nestedFields(field: SerializedField): Record<string, SerializedField> | undefined {
  const fields = field.options?.fields
  return isFieldObject(fields) ? boundaryCast<Record<string, SerializedField>>(fields, 'ast') : undefined
}

function stampField(field: SerializedField, fieldTypes: FieldTypes): SerializedField {
  const nested = nestedFields(field)
  const withNested =
    nested === undefined ? field : { ...field, options: { ...field.options, fields: stampFields(nested, fieldTypes) } }
  const definition = fieldTypes[field.type]
  return definition === undefined ? withNested : { ...withNested, storageType: adminTypeForStorage(definition.storage) }
}

export function stampFields(
  fields: Record<string, SerializedField>,
  fieldTypes: FieldTypes,
): Record<string, SerializedField> {
  const stamped: Record<string, SerializedField> = {}
  for (const [name, field] of Object.entries(fields)) stamped[name] = stampField(field, fieldTypes)
  return stamped
}

/** The fields of one block or repeater row, or the model fields of one collection, as far as the zone checks read them. */
export interface ZoneCheckField {
  type: string
  storageType?: string
  required?: boolean
  localized?: boolean
  options?: Record<string, unknown>
}

/** The code of a `zoneField` problem: the named field does not exist, is not a `timeZone` field, differs in `localized`, or sits on a date range in mode `time`. */
export type ZoneFieldCode =
  'zone-field-missing' | 'zone-field-type' | 'zone-field-localized-mismatch' | 'zone-field-mode'

/** One `zoneField` option that names no usable field. */
export interface ZoneFieldProblem {
  code: ZoneFieldCode
  /** The field that carries the option, as `<block>.<field>` or `<collection>.<field>`. */
  field: string
  message: string
}

function isDatetimeLike(field: ZoneCheckField): boolean {
  return field.type === 'datetime' || field.type === 'date' || field.storageType === 'datetime'
}

/** The `zoneField` option of a `datetime` or `dateRange` field; `undefined` when it names none. */
export function zoneFieldOf(field: ZoneCheckField): string | undefined {
  if (!isDatetimeLike(field) && field.type !== 'dateRange') return undefined
  const name: unknown = field.options?.zoneField
  return typeof name === 'string' && name !== '' ? name : undefined
}

function ownerOf(where: string): string {
  if (where.startsWith('collection ')) return 'collection'
  return /^Block "[^"]*"$/.test(where) ? 'block' : 'row'
}

/**
 * The `zoneField` options of `fields` that name no usable sibling: the named field is missing, is not of type
 * `timeZone`, differs from the date field in `localized`, or belongs to a `dateRange` in mode `time`, which has no zone.
 * `where` is the owner of the fields in the messages, `Block "event"` or `collection "events"`; any other one is a
 * row of a repeater.
 */
export function zoneFieldProblems(
  fields: Record<string, ZoneCheckField>,
  where: string,
  prefix: string,
): ZoneFieldProblem[] {
  const problems: ZoneFieldProblem[] = []
  for (const [name, field] of Object.entries(fields)) {
    const zone = zoneFieldOf(field)
    if (zone === undefined) continue
    const at = `${prefix}${name}`
    const sibling = fields[zone]
    const problem = (code: ZoneFieldCode, reason: string): void => {
      problems.push({
        code,
        field: at,
        message: `${where}: the field "${name}" takes its time zone from zoneField "${zone}", but ${reason}`,
      })
    }
    if (field.type === 'dateRange' && dateRangeMode(field.options) === 'time')
      problem(
        'zone-field-mode',
        'a date range in mode "time" holds no point in time and has no time zone; drop zoneField',
      )
    else if (sibling === undefined)
      problem('zone-field-missing', `the same ${ownerOf(where)} declares no field "${zone}"`)
    else if (sibling.type !== 'timeZone')
      problem('zone-field-type', `"${zone}" is a "${sibling.type}" field; declare it as a timeZone field`)
    else if (!!sibling.localized !== !!field.localized)
      problem(
        'zone-field-localized-mismatch',
        `"${zone}" and "${name}" differ in \`localized\`; both must be localized or neither`,
      )
  }
  return problems
}

function coveredByZone(field: ZoneCheckField, siblings: Record<string, ZoneCheckField>): boolean {
  const zone = zoneFieldOf(field)
  const sibling = zone === undefined ? undefined : siblings[zone]
  return sibling !== undefined && sibling.type === 'timeZone' && sibling.required === true
}

function readsInSiteZone(field: SerializedField, siblings: Record<string, SerializedField>): boolean {
  if (field.type === 'datetime' || field.storageType === 'datetime') return !coveredByZone(field, siblings)
  if (field.type === 'dateRange') return dateRangeMode(field.options) !== 'time' && !coveredByZone(field, siblings)
  const nested = nestedFields(field)
  return nested !== undefined && Object.values(nested).some((inner) => readsInSiteZone(inner, nested))
}

/**
 * The block fields, as `<block>.<field>`, that read and write dates in the site time zone: a `datetimeField`, a field
 * of a declared type stored as `date`, a `dateRangeField` outside mode `time`, or a repeater that holds one of these.
 * A date field whose `zoneField` names a required `timeZoneField` of the same block or repeater row is not counted: a
 * zone is always chosen for it. `blocks` are stamped with `stampBlockFieldTypes`.
 */
export function siteZoneBlockFields(blocks: readonly SerializedBlock[]): string[] {
  return blocks.flatMap((block) =>
    Object.entries(block.fields)
      .filter(([, field]) => readsInSiteZone(field, block.fields))
      .map(([name]) => `${block.name}.${name}`),
  )
}

/**
 * The collection fields, as `<collection>.<field>`, that read and write dates in the site time zone: a field stored as
 * `date`, a `dateRange` field outside mode `time` (its mode from `collectionsUi`), or a field that `collectionsUi`
 * turns into a repeater holding such a field. A date field whose `zoneField` names a required `timeZone` field of the
 * collection is not counted.
 */
export function siteZoneCollectionFields(
  types: Record<string, FieldTypesModel>,
  declared: FieldTypes,
  collectionsUi?: Record<string, unknown>,
): string[] {
  const fieldTypes = withBuiltins(declared)
  const names: string[] = []
  for (const [collection, model] of Object.entries(types)) {
    const siblings = zoneCheckFields(collection, model, fieldTypes, collectionsUi)
    for (const [field, raw] of Object.entries(model.fields)) {
      const type = fieldTypeName(raw)
      const definition = type === undefined ? undefined : fieldTypes[type]
      const override = fieldOverride(collectionsUi, collection, field)
      const checked = siblings[field]
      const covered = checked !== undefined && coveredByZone(checked, siblings)
      const zoned =
        type === 'dateRange'
          ? dateRangeMode(override?.options) !== 'time'
          : (definition?.storage ?? type) === 'date' ||
            (override !== undefined &&
              readsInSiteZone(
                boundaryCast<SerializedField>({ type: override.type ?? type, options: override.options }, 'ast'),
                {},
              ))
      if (zoned && !covered) names.push(`${collection}.${field}`)
    }
  }
  return names
}

/** The fields of a collection as the zone checks read them: the model's type name, the options and the type of a field override applied. */
export function zoneCheckFields(
  collection: string,
  model: FieldTypesModel,
  fieldTypes: FieldTypes,
  collectionsUi?: Record<string, unknown>,
): Record<string, ZoneCheckField> {
  const fields: Record<string, ZoneCheckField> = {}
  for (const [name, raw] of Object.entries(model.fields)) {
    const override = fieldOverride(collectionsUi, collection, name)
    const modelType = fieldTypeName(raw) ?? ''
    const overrideType = typeof override?.type === 'string' ? override.type : undefined
    const options: unknown = override?.options
    const field: ZoneCheckField = {
      type: overrideType ?? modelType,
      required: isRequired(raw),
      localized: isFieldObject(raw) && raw.localized === true,
    }
    if (isFieldObject(options)) field.options = options
    if (fieldTypes[modelType]?.storage === 'date') field.storageType = 'datetime'
    fields[name] = field
  }
  return fields
}

function overridesZoneField(collectionsUi: Record<string, unknown> | undefined, collection: string): boolean {
  const ui = collectionsUi?.[collection]
  const overrides: unknown = isFieldObject(ui) ? ui.fieldOverrides : undefined
  return (
    isFieldObject(overrides) &&
    Object.keys(overrides).some((name) => {
      const options = fieldOptions(collectionsUi, collection, name)
      return isFieldObject(options) && typeof options.zoneField === 'string'
    })
  )
}

/** The `zoneField` problems of every collection of `types` whose `collectionsUi` names a zone field, with the overrides applied. */
export function collectionZoneFieldProblems(
  types: Record<string, FieldTypesModel>,
  declared: FieldTypes,
  collectionsUi?: Record<string, unknown>,
): ZoneFieldProblem[] {
  const fieldTypes = withBuiltins(declared)
  return Object.entries(types)
    .filter(([collection]) => overridesZoneField(collectionsUi, collection))
    .flatMap(([collection, model]) =>
      zoneFieldProblems(
        zoneCheckFields(collection, model, fieldTypes, collectionsUi),
        `collection "${collection}"`,
        `${collection}.`,
      ),
    )
}

export function stampBlockFieldTypes(blocks: readonly SerializedBlock[], fieldTypes: FieldTypes): SerializedBlock[] {
  return blocks.map((block) => ({ ...block, fields: stampFields(block.fields, fieldTypes) }))
}
