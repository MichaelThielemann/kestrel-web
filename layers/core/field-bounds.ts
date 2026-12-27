import { ACCEPT_KEYWORD, REF_KEYWORD } from '@michaelthielemann/kestrel-references-default/impl'
import { mediaAcceptPatterns } from './app/utils/media-accept'
import type { SerializedField } from './app/types/kestrel'
import { hasBodySchema } from './body-schema'
import { BODY_FIELD, SEO_FIELD } from './collections-ui/serialize'
import { choiceSchema, fieldBounds, fieldsSchema, isMediaAccept, requiredKeywords } from './block-schema'
import { linkValueSchema, serializedFields } from './block-shape'
import {
  declaredPart,
  declaredSchema,
  holdsProtected,
  HTML_TEXT,
  marksHtml,
  marksReferences,
  orNull,
  shownSchema,
  declaredFieldSchema,
} from './declared-schema'
import { itemsBounds, numberBounds, rulesKeyword, textBounds, withBoundsOn } from './bound-keywords'
import {
  adminTypeForStorage,
  fieldTypeSchemas,
  STORAGE_FIELD_TYPES,
  type FieldTypeDefinition,
  type FieldTypes,
  type FieldTypesModel,
  type StorageFieldType,
} from './field-types'

type Schema = Record<string, unknown>

const MEDIA_TARGET = 'media'

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function fieldTypeName(field: unknown): string | undefined {
  if (typeof field === 'string') return field
  return isObject(field) && typeof field.type === 'string' ? field.type : undefined
}

function overrideOf(
  collectionsUi: Record<string, unknown> | undefined,
  collection: string,
  field: string,
): Record<string, unknown> | undefined {
  const ui = collectionsUi?.[collection]
  const overrides: unknown = isObject(ui) ? ui.fieldOverrides : undefined
  const override: unknown = isObject(overrides) ? overrides[field] : undefined
  return isObject(override) ? override : undefined
}

function isStorageType(type: string | undefined): type is StorageFieldType {
  return type !== undefined && (STORAGE_FIELD_TYPES as readonly string[]).includes(type)
}

interface Shown {
  stored: StorageFieldType
  type: string
  options: unknown
}

function shownAs(raw: unknown, override: Record<string, unknown> | undefined): Shown | undefined {
  const stored = fieldTypeName(raw)
  if (!isStorageType(stored)) return undefined
  const overridden = override?.type
  return {
    stored,
    type: typeof overridden === 'string' ? overridden : adminTypeForStorage(stored),
    options: override?.options,
  }
}

const SHIPPED_SCHEMAS = new Set(['settings.navigation', 'redirects.rules'])

/** Whether the layer ships the schema of `key`, `<collection>.<field>`, or the project replaces it with a file: the server adds the bounds of `collectionsUi` to it. */
export function hasShippedSchema(key: string): boolean {
  return SHIPPED_SCHEMAS.has(key)
}

const SEO_SCHEMA: Schema = {
  type: ['object', 'null'],
  properties: {
    title: { type: ['string', 'null'] },
    description: { type: ['string', 'null'] },
    noindex: { type: ['boolean', 'null'] },
  },
}

/** Whether `key`, `<collection>.<field>`, is the field with the texts for search engines, whose schema a project may replace with one of its own. */
export function isSeoField(key: string): boolean {
  return key.split('.')[1] === SEO_FIELD
}

const isStated = (schema: Schema): boolean => Object.keys(schema).length > 0

function listLimits(options: unknown, isRequiredStated = false): Schema {
  const rows = rowLimits(serializedFields(isObject(options) ? options.fields : undefined), isRequiredStated)
  return { ...itemsBounds(options), ...(isStated(rows) ? { items: rows } : {}) }
}

function limitsOf(field: SerializedField, isRequiredStated: boolean): Schema {
  if (field.type === 'number') return numberSchema(field.options) ?? {}
  if (field.type === 'repeater') return listLimits(field.options, isRequiredStated)
  const isWholeRange = isRequiredStated && field.type === 'dateRange' && field.required && field.condition === undefined
  return { ...fieldBounds(field), ...(isWholeRange ? { 'x-kestrel-filled': ['from', 'to'] } : {}) }
}

function rowLimits(fields: Record<string, SerializedField>, isRequiredStated: boolean): Schema {
  const properties = Object.fromEntries(
    Object.entries(fields)
      .map(([name, field]): [string, Schema] => [name, limitsOf(field, isRequiredStated)])
      .filter(([, limits]) => isStated(limits)),
  )
  return { ...(isStated(properties) ? { properties } : {}), ...(isRequiredStated ? requiredKeywords(fields) : {}) }
}

function repeaterSchema(options: unknown, fieldTypes: FieldTypes, where: string): Schema | undefined {
  if (SHIPPED_SCHEMAS.has(where)) return withNull('array', listLimits(options))
  const rows = fieldsSchema(
    serializedFields(isObject(options) ? options.fields : undefined),
    fieldTypes,
    where,
    'collection rows',
  )
  return { type: ['array', 'null'], ...itemsBounds(options), items: rows }
}

const isMultiple = (options: unknown): options is Record<string, unknown> =>
  isObject(options) && options.multiple === true

function shownAsDeclared(
  stored: StorageFieldType,
  type: string,
  definition: FieldTypeDefinition,
  where: string,
): Schema | undefined {
  if (stored !== 'json' && !marksHtml(declaredSchema(definition))) return undefined
  const part = declaredPart(type, definition, where, 'field')
  return isStated(part) ? part : undefined
}

const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])

const isChoice = ({ stored, type, options }: Shown): boolean =>
  type === 'choice' && (stored === 'json' || (stored === 'text' && !isMultiple(options)))

function shownChoiceSchema(options: unknown): Schema {
  const choice = choiceSchema(isObject(options) ? options : undefined)
  if (isMultiple(options)) return { ...choice, type: ['array', 'null'] }
  return { ...choice, type: ['string', 'null'], enum: [...new Set<unknown>([...listOf(choice.enum), null])] }
}

function boundsOf(shown: Shown, fieldTypes: FieldTypes, where: string): Schema | undefined {
  const { stored, type, options } = shown
  const definition = Object.hasOwn(fieldTypes, type) ? fieldTypes[type] : undefined
  const declared = definition === undefined ? undefined : shownAsDeclared(stored, type, definition, where)
  if (stored === 'richtext') return htmlSchema(shown, declared)
  if (type === 'richtext') return { ...HTML_TEXT, ...rulesKeyword(options) }
  if (definition !== undefined) return declared
  if (isChoice(shown)) return shownChoiceSchema(options)
  if ((stored === 'text' || stored === 'slug') && type === 'text') return withNull('string', textBounds(options))
  if ((stored === 'json' || stored === 'enum' || stored === 'date') && type === 'text') return statedBounds(shown)
  if (stored === 'number' && type === 'number') return numberSchema(options)
  if (stored !== 'json') return undefined
  if (type === 'media') return mediaSchema(options)
  if (type === 'repeater') return repeaterSchema(options, fieldTypes, where)
  return type === 'json' && isSeoField(where) ? SEO_SCHEMA : undefined
}

const UNBOUNDED_STORAGE: ReadonlySet<StorageFieldType> = new Set(['boolean', 'ref'])

function statedBounds({ stored, type, options }: Shown): Schema | undefined {
  if (UNBOUNDED_STORAGE.has(stored) || (stored === 'richtext' && type !== 'text')) return undefined
  if (type === 'number') return numberSchema(options)
  const bounds =
    type === 'text' ? textBounds(options) : type === 'repeater' ? listLimits(options, stored === 'json') : {}
  return isStated(bounds) ? bounds : undefined
}

function htmlSchema(shown: Shown, declared: Schema | undefined): Schema {
  const bounds = shown.type === 'text' ? statedBounds(shown) : undefined
  const parts = [declared, bounds].filter((part) => part !== undefined)
  const html = shown.type === 'richtext' ? { ...HTML_TEXT, ...rulesKeyword(shown.options) } : HTML_TEXT
  return parts.length > 0 ? { ...html, allOf: parts } : html
}

function overriddenSchema(
  raw: unknown,
  override: Record<string, unknown> | undefined,
  fieldTypes: FieldTypes,
  where: string,
): Schema | undefined {
  const name = fieldTypeName(raw)
  const definition = name !== undefined && Object.hasOwn(fieldTypes, name) ? fieldTypes[name] : undefined
  const type = override?.type
  if (name === undefined || definition === undefined || typeof type !== 'string' || type === name) return undefined
  const as: Shown = { stored: definition.storage, type, options: override?.options }
  const shown = type === 'link' ? orNull(linkValueSchema()) : boundsOf(as, fieldTypes, where)
  const isText = as.stored === 'richtext' && type === 'text'
  if (shown !== undefined && !isText && (isChoice(as) || holdsProtected(shown))) {
    const isStatedByType = definition.storage === 'richtext' && shown === HTML_TEXT
    return isStatedByType ? undefined : shownSchema(name, definition, shown, where)
  }
  const bounds = statedBounds(as)
  if (bounds === undefined) return undefined
  return withBoundsOn(declaredFieldSchema(definition), bounds)
}

function mediaSchema(options: unknown): Schema {
  const declared: unknown = isObject(options) ? options.accept : undefined
  const patterns = mediaAcceptPatterns(isMediaAccept(declared) ? declared : undefined)
  const file: Schema = { [REF_KEYWORD]: MEDIA_TARGET, ...(patterns === null ? {} : { [ACCEPT_KEYWORD]: patterns }) }
  return isMultiple(options)
    ? { type: ['array', 'null'], items: { type: 'string', ...file }, ...itemsBounds(options) }
    : { type: ['string', 'null'], ...file }
}

function numberSchema(options: unknown): Schema | undefined {
  const { type, ...bounds } = numberBounds(options)
  return type === 'integer' ? { type: [type, 'null'], ...bounds } : withNull(type, bounds)
}

function withNull(type: string, bounds: Schema): Schema | undefined {
  return isStated(bounds) ? { type: [type, 'null'], ...bounds } : undefined
}

/** A collection field that holds files or entries, as the admin shows it, with the type its column stores. */
export interface ReferenceField {
  stored: StorageFieldType
  /** Whether the reference index reads the column: it reads `ref` and `json` columns only. */
  indexed: boolean
  field: SerializedField
}

function referenceField(
  raw: unknown,
  override: Record<string, unknown> | undefined,
  fieldTypes: FieldTypes,
): ReferenceField | undefined {
  const name = fieldTypeName(raw)
  const declared = name !== undefined && Object.hasOwn(fieldTypes, name) ? fieldTypes[name] : undefined
  const stored = declared === undefined ? name : declared.storage
  if (name === undefined || !isStorageType(stored)) return undefined
  const options = isObject(override?.options) ? { options: override.options } : {}
  const base = { required: false, unique: false }
  const indexed = stored === 'ref' || stored === 'json'
  if (stored === 'ref' && isObject(raw) && typeof raw.to === 'string') {
    if (raw.to !== MEDIA_TARGET)
      return {
        stored,
        indexed,
        field: { ...base, type: 'relation', single: true, relation: { collection: raw.to, many: false } },
      }
    return {
      stored,
      indexed,
      field: { ...base, type: 'media', single: true, options: { accept: 'image', ...options.options } },
    }
  }
  const type = typeof override?.type === 'string' ? override.type : name
  const listed = type === 'media' || (stored === 'json' && type === 'repeater')
  const marked = Object.hasOwn(fieldTypes, type) && marksReferences(fieldTypes[type]?.schema)
  return listed || marked ? { stored, indexed, field: { ...base, type, ...options } } : undefined
}

/**
 * The collection fields that hold files or entries, keyed `<collection>.<field>`: a `ref` field, a field shown as a media
 * field, a `json` field shown as a repeater, and a field of a type in `fieldTypes` whose schema marks references, or shown
 * as one. A field whose schema the layer ships has no entry.
 */
export function referenceFields(
  types: Record<string, FieldTypesModel>,
  collectionsUi?: Record<string, unknown>,
  fieldTypes: FieldTypes = {},
): Record<string, ReferenceField> {
  const found: Record<string, ReferenceField> = {}
  for (const [collection, model] of Object.entries(types)) {
    for (const [name, raw] of Object.entries(model.fields)) {
      const key = `${collection}.${name}`
      const field = SHIPPED_SCHEMAS.has(key)
        ? undefined
        : referenceField(raw, overrideOf(collectionsUi, collection, name), fieldTypes)
      if (field !== undefined) found[key] = field
    }
  }
  return found
}

/**
 * One schema per collection field, keyed `<collection>.<field>`, that states for the server what the field declares in
 * `collectionsUi.<collection>.fieldOverrides.<field>`: `minLength` and `maxLength` of a field shown as `text`, which for rich text count the HTML, `min`, `max` and
 * the decimal places of a number field, the `choices` of a `text` or `json` field shown as a choice, and `min` and
 * `max` of a list a `json` field is shown as (a repeater, a media field or a choice with `multiple`). A number field takes whole numbers only, unless it declares `integer: false` or
 * `decimals`. The lower bound of a text or a list spares an empty one. A `json` field shown as a media field states the
 * id of its file, with `multiple` of each file, as a reference to the media target with its `accept`. A row of a
 * repeater is judged like a row in a block, at any depth: the values of its fields, their bounds, references and
 * required fields, and no member but the fields. A `richtext` field takes nothing but a text, which is HTML as a whole,
 * whatever the admin shows it as; not so the `body` of a multi collection. A text or `json` field shown as `richtext` or as a type in
 * `fieldTypes` that holds HTML, and a `json` field shown as one that marks references, states that value with the
 * positions the server sanitizes (`format: "html"`) and those it guards. For a field whose schema the layer ships, the entry
 * holds the bounds alone. A `json` field named `seo` states the title, the description and the `noindex` the layer writes
 * into the head of a page, each of them or `null`, and takes any other member. A field the model declares with a type of `fieldTypes` has an entry only where the admin
 * shows it as a choice, as a type that bounds its values or as one that holds a link, HTML, files or entries: the schema of that type together with its own. A
 * field with nothing to state has none. Throws for a required row field whose condition the schema cannot state, for a
 * `zoneField` in a row that names no usable field, for a type in `fieldTypes` whose schema holds a `$ref`, in a row or,
 * where it marks HTML or references, shown for such a field, and for a field of a declared type with a `$ref` that is
 * shown as a choice or as another type that holds a link, HTML, files or entries.
 */
export function fieldBoundSchemas(
  types: Record<string, FieldTypesModel>,
  collectionsUi?: Record<string, unknown>,
  fieldTypes: FieldTypes = {},
): Record<string, Schema> {
  const schemas: Record<string, Schema> = {}
  for (const [collection, model] of Object.entries(types)) {
    for (const [field, raw] of Object.entries(model.fields)) {
      const override = overrideOf(collectionsUi, collection, field)
      const key = `${collection}.${field}`
      const shown = shownAs(raw, override)
      if (shown?.stored === 'richtext' && field === BODY_FIELD && hasBodySchema(model, collectionsUi?.[collection]))
        continue
      const schema =
        shown === undefined ? overriddenSchema(raw, override, fieldTypes, key) : boundsOf(shown, fieldTypes, key)
      if (schema !== undefined) schemas[key] = schema
    }
  }
  return schemas
}

/** The bounds `collectionsUi` declares for the fields whose schema the layer ships or the project replaces with a file (`settings.navigation`, `redirects.rules`), keyed `<collection>.<field>`: what a server adds to that schema. */
export function shippedFieldBounds(
  types: Record<string, FieldTypesModel>,
  collectionsUi?: Record<string, unknown>,
): Record<string, Schema> {
  const bounds: Record<string, Schema> = {}
  for (const key of SHIPPED_SCHEMAS) {
    const [collection = '', field = ''] = key.split('.')
    const model = types[collection]
    if (model?.fields[field] === undefined) continue
    Object.assign(
      bounds,
      fieldBoundSchemas({ [collection]: { ...model, fields: { [field]: model.fields[field] } } }, collectionsUi),
    )
  }
  return bounds
}

/**
 * The schema the server checks each collection field with, keyed `<collection>.<field>`: that of its declared or built-in
 * type, and those of `fieldBoundSchemas`, which for a field of a declared type shown as another one hold both.
 */
export function collectionFieldSchemas(
  types: Record<string, FieldTypesModel>,
  collectionsUi: Record<string, unknown> | undefined,
  fieldTypes: FieldTypes,
): Record<string, Schema> {
  return {
    ...fieldTypeSchemas(types, fieldTypes, collectionsUi),
    ...fieldBoundSchemas(types, collectionsUi, fieldTypes),
  }
}

/** `schemas` with those of `collectionFieldSchemas`; an entry of `schemas` stays unless the field is of a declared or built-in type. */
export function withFieldSchemas<S>(
  schemas: Record<string, S>,
  types: Record<string, FieldTypesModel>,
  collectionsUi: Record<string, unknown> | undefined,
  fieldTypes: FieldTypes,
): Record<string, S | Schema> {
  const typed = fieldTypeSchemas(types, fieldTypes, collectionsUi)
  const added = Object.entries(collectionFieldSchemas(types, collectionsUi, fieldTypes)).filter(
    ([key]) => key in typed || !(key in schemas),
  )
  return { ...schemas, ...Object.fromEntries(added) }
}

/**
 * The media types a `ref` field to the media target accepts, keyed `<collection>.<field>`, as the `accept` config of
 * `references-default` takes them: the `accept` of the field's `collectionsUi` override, `"image"` without one. A
 * field that accepts every file (`"any"`, or a single string other than `"image"`) has no entry.
 */
export function referenceAccept(
  types: Record<string, FieldTypesModel>,
  collectionsUi?: Record<string, unknown>,
): Record<string, string[]> {
  const accept: Record<string, string[]> = {}
  for (const [collection, model] of Object.entries(types)) {
    for (const [field, raw] of Object.entries(model.fields)) {
      if (!isObject(raw) || raw.type !== 'ref' || raw.to !== MEDIA_TARGET) continue
      const options = overrideOf(collectionsUi, collection, field)?.options
      const declared: unknown = isObject(options) ? options.accept : undefined
      const patterns = mediaAcceptPatterns(
        declared === undefined ? 'image' : isMediaAccept(declared) ? declared : 'any',
      )
      if (patterns !== null) accept[`${collection}.${field}`] = patterns
    }
  }
  return accept
}
