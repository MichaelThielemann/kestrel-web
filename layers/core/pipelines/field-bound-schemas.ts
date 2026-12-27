import { isDeepStrictEqual } from 'node:util'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import {
  collectionFieldSchemas,
  fieldBoundSchemas,
  hasShippedSchema,
  isSeoField,
  referenceAccept,
} from '../field-bounds'
import { customFieldTypes, type FieldTypes, type FieldTypesModel } from '../field-types'
import { BODY_FIELD } from '../collections-ui/serialize'
import { bodySchemaSource } from './hidden-blocks'
import { REFERENCES_MODULE, schemasOf } from './reference-schemas'
import { loadedSchema } from './required-schemas'

const VALIDATE_JSONSCHEMA_MODULE = '@michaelthielemann/kestrel-validate-jsonschema'

/** What a hand-written `kestrel-validate-jsonschema` entry holds for the fields the preset derives a schema for with `fieldBoundSchemas()`. */
export interface FieldBoundSchemaMismatches {
  /** The fields, as `<collection>.<field>` the checked `body` of a single collection among them, whose schema the entry lacks, so a pipeline's `validate.check` step fails the boot. */
  missing: string[]
  /**
   * The fields whose schema, inline or read from the file the entry names, is not the derived one, those of a declared
   * field type included. A `$schema` or an `$id` of the whole makes no difference. Not compared are the fields the server
   * adds the bounds to (`settings.navigation`, `redirects.rules`), the texts for search engines (`seo`), and the file of
   * a collection's body.
   */
  different: string[]
}

function isNamedByThePreset(
  key: string,
  collections: Record<string, FieldTypesModel>,
  collectionsUi: Record<string, unknown> | undefined,
): boolean {
  const [collection = '', field = ''] = key.split('.')
  const model = collections[collection]
  return (
    field === BODY_FIELD &&
    model !== undefined &&
    bodySchemaSource(collection, model, collectionsUi?.[collection]) !== undefined
  )
}

function withoutName(schema: unknown): unknown {
  if (typeof schema !== 'object' || schema === null || Array.isArray(schema)) return schema
  return Object.fromEntries(Object.entries(schema).filter(([key]) => key !== '$schema' && key !== '$id'))
}

function declaredFields(collections: Record<string, FieldTypesModel>, fieldTypes: FieldTypes): string[] {
  return Object.entries(customFieldTypes(collections, fieldTypes)).flatMap(([collection, fields]) =>
    Object.entries(fields)
      .filter(([, type]) => Object.hasOwn(fieldTypes, type))
      .map(([field]) => `${collection}.${field}`),
  )
}

/** The collection fields whose schema in `modules` is missing or differs from the one the preset derives from the model and `collectionsUi`. */
export function fieldBoundSchemaMismatches(
  modules: readonly { use: string; config?: unknown }[],
  collections: Record<string, FieldTypesModel>,
  collectionsUi: Record<string, unknown> | undefined,
  fieldTypes: FieldTypes = {},
): FieldBoundSchemaMismatches {
  const bounds = fieldBoundSchemas(collections, collectionsUi, fieldTypes)
  const bodies = Object.entries(collections)
    .filter(
      ([name, model]) => model.kind === 'single' && bodySchemaSource(name, model, collectionsUi?.[name]) !== undefined,
    )
    .map(([name]) => `${name}.${BODY_FIELD}`)
  const derived = collectionFieldSchemas(collections, collectionsUi, fieldTypes)
  const configured = modules
    .filter((entry) => entry.use === VALIDATE_JSONSCHEMA_MODULE)
    .map((entry) => schemasOf(effectiveModuleConfig(entry)) ?? {})
  const missing: string[] = []
  const different: string[] = []
  for (const key of new Set([...Object.keys(bounds), ...bodies, ...declaredFields(collections, fieldTypes)])) {
    for (const schemas of configured) {
      const own = schemas[key]
      if (own === undefined && (key in bounds || bodies.includes(key))) missing.push(key)
      if (
        own === undefined ||
        hasShippedSchema(key) ||
        isSeoField(key) ||
        (typeof own === 'string' && isNamedByThePreset(key, collections, collectionsUi))
      )
        continue
      const read = loadedSchema(own)
      if (read !== undefined && !isDeepStrictEqual(withoutName(read), withoutName(derived[key]))) different.push(key)
    }
  }
  return { missing: [...new Set(missing)], different: [...new Set(different)] }
}

/** The fields, as `<collection>.<field>`, whose media types the preset derives for the server but a `kestrel-references-default` entry of `modules` lists differently or not at all. */
export function referenceAcceptMismatches(
  modules: readonly { use: string; config?: unknown }[],
  collections: Record<string, FieldTypesModel>,
  collectionsUi: Record<string, unknown> | undefined,
): string[] {
  const expected = referenceAccept(collections, collectionsUi)
  const configured = modules
    .filter((entry) => entry.use === REFERENCES_MODULE)
    .map((entry) => acceptOf(effectiveModuleConfig(entry)))
  const stale = new Set<string>()
  for (const [key, patterns] of Object.entries(expected)) {
    for (const accept of configured) if (!isDeepStrictEqual(accept[key], patterns)) stale.add(key)
  }
  return [...stale]
}

function acceptOf(config: unknown): Record<string, unknown> {
  const accept: unknown = typeof config === 'object' && config !== null ? Reflect.get(config, 'accept') : undefined
  return typeof accept === 'object' && accept !== null ? { ...accept } : {}
}
