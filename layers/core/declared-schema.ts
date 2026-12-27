import { boundaryCast } from './app/utils/cast'
import { SAFE_LINK_URL_PATTERN } from './app/utils/link-url'
import type { FieldTypeDefinition } from './field-types'

type Schema = Record<string, unknown>

const REF_KEYWORD = 'x-kestrel-ref'
const NULL: Schema = { type: 'null' }

/** The schema of a collection field that holds HTML as a whole: a text, or `null`. */
export const HTML_TEXT: Readonly<Schema> = Object.freeze({ type: ['string', 'null'], format: 'html' })

const DATA_KEYWORDS = new Set(['const', 'enum', 'default', 'examples'])
const NAMED_SCHEMAS = new Set(['properties', 'patternProperties', 'dependentSchemas', '$defs', 'definitions'])

function isObject(value: unknown): value is Schema {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function holdsKeyword(schema: unknown, matches: (keyword: string, value: unknown) => boolean): boolean {
  if (Array.isArray(schema)) return schema.some((part) => holdsKeyword(part, matches))
  return (
    isObject(schema) &&
    Object.entries(schema).some(([key, value]) => matches(key, value) || holdsKeyword(value, matches))
  )
}

/** Whether `schema` marks a position as HTML (`format: "html"`), at any depth. */
export function marksHtml(schema: unknown): boolean {
  return holdsKeyword(schema, (keyword, value) => keyword === 'format' && value === 'html')
}

/** Whether `schema` marks a position as holding a reference (`x-kestrel-ref`), at any depth. */
export function marksReferences(schema: unknown): boolean {
  return holdsKeyword(schema, (keyword) => keyword === REF_KEYWORD)
}

/** Whether `schema` holds what the server protects at any depth: HTML, a reference or the address of a link. */
export function holdsProtected(schema: unknown): boolean {
  return (
    marksHtml(schema) ||
    marksReferences(schema) ||
    holdsKeyword(schema, (keyword, value) => keyword === 'pattern' && value === SAFE_LINK_URL_PATTERN)
  )
}

/** Each keyword of `schema` with its value, in which `apply` replaced every schema, and with what `apply` answered. A keyword that holds data, such as `const`, keeps its value. */
export function eachSchema<T>(schema: Schema, apply: (part: unknown) => T): [string, unknown, T[]][] {
  return Object.entries(schema).map(([key, value]) => {
    if (DATA_KEYWORDS.has(key)) return [key, value, []]
    if (!NAMED_SCHEMAS.has(key) || !isObject(value)) {
      const applied = apply(value)
      return [key, applied, [applied]]
    }
    const named = Object.entries(value).map(([name, part]): [string, T] => [name, apply(part)])
    return [key, Object.fromEntries(named), named.map(([, applied]) => applied)]
  })
}

function partRef(schema: unknown): string | undefined {
  if (Array.isArray(schema)) return schema.map(partRef).find((ref) => ref !== undefined)
  if (!isObject(schema)) return undefined
  if (typeof schema.$ref === 'string') return schema.$ref
  return eachSchema(schema, partRef)
    .flatMap(([, , refs]) => refs)
    .find((ref) => ref !== undefined)
}

function withoutIds(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(withoutIds)
  if (!isObject(schema)) return schema
  return Object.fromEntries(
    eachSchema(schema, withoutIds)
      .filter(([key]) => key !== '$id' && key !== '$anchor')
      .map(([key, value]) => [key, value]),
  )
}

/** `schema`, or `null`. */
export function orNull(schema: Schema): Schema {
  return { anyOf: [schema, NULL] }
}

/** The schema of a value of a declared field type, wherever it stands. A type stored as `richtext` holds HTML as a whole. */
export function declaredSchema({ storage, schema }: FieldTypeDefinition): Schema {
  return storage === 'richtext' && !(schema.type === 'string' && schema.format === 'html')
    ? { type: 'string', format: 'html', allOf: [schema] }
    : schema
}

/** The schema of a collection field the model declares with the type: its own, and for one stored as `richtext` for nothing but a text, which is HTML as a whole. */
export function declaredFieldSchema({ storage, schema }: FieldTypeDefinition): Schema {
  return storage === 'richtext' ? { ...schema, type: 'string', format: 'html' } : schema
}

const PART_PLACES = {
  row: {
    cannot: (type: string) => `the rows of a collection field cannot hold the field type "${type}"`,
    inside: 'a row',
    instead: () => '',
  },
  field: {
    cannot: (type: string) => `a collection field cannot be shown as the field type "${type}"`,
    inside: 'the schema of the field',
    instead: (type: string) => `, or give the field the type "${type}" in the content model`,
  },
  shown: {
    cannot: (type: string) => `a field of the declared type "${type}" cannot be shown as another type`,
    inside: 'the schema of the field',
    instead: () => ', or give the field the type "json" in the content model',
  },
}

function embedded(type: string, schema: Schema, where: string, place: keyof typeof PART_PLACES): Schema {
  const ref = partRef(schema)
  if (ref === undefined) return boundaryCast<Schema>(withoutIds(schema), 'json')
  const { cannot, inside, instead } = PART_PLACES[place]
  throw new Error(
    `${where}: ${cannot(type)}, because its schema refers to another part of itself ("$ref": ${JSON.stringify(ref)}), which cannot be found from inside ${inside}. Write that part in place of the "$ref" in shared/field-types.ts${instead(type)}.`,
  )
}

/**
 * The schema of a declared field type as a part of another one. In a row of a collection's repeater the field takes what
 * the schema of the type allows, or `null`. A collection field that `collectionsUi` shows as the type does so where the
 * type holds HTML or marks references, and states nothing for any other. Throws, naming `where`, for a schema with a
 * `$ref` that has something to state.
 */
export function declaredPart(
  type: string,
  definition: FieldTypeDefinition,
  where: string,
  place: 'row' | 'field',
): Schema {
  const schema = declaredSchema(definition)
  return place === 'field' && !marksHtml(schema) && !marksReferences(schema)
    ? {}
    : orNull(embedded(type, schema, where, place))
}

/**
 * The schema of a collection field that the content model declares with `definition` and the admin shows as another
 * type: `shown`, the schema of a field shown as that type, for values that meet the schema of the declared type as well.
 * Throws, naming `where`, for a declared schema that holds a `$ref`.
 */
export function shownSchema(type: string, definition: FieldTypeDefinition, shown: Schema, where: string): Schema {
  const own: unknown[] = Array.isArray(shown.allOf) ? shown.allOf : []
  return { ...shown, allOf: [...own, embedded(type, declaredSchema(definition), where, 'shown')] }
}
