import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { customFieldTypes } from '../field-types'
import type { FieldTypes } from '../field-types'
import type { CollectionModel } from './collections'
import { bodySchemaSource } from './hidden-blocks'
import { schemasOf } from './reference-schemas'

const VALIDATE_JSONSCHEMA_MODULE = '@michaelthielemann/kestrel-validate-jsonschema'
const BODY_FIELD = 'body'

/** The schema an entry of a `kestrel-validate-jsonschema` module gives: itself, or the content of the file it names, read from the app root. `undefined` for a file that cannot be read. */
export function loadedSchema(schema: unknown): unknown {
  if (typeof schema !== 'string') return schema
  try {
    const parsed: unknown = JSON.parse(
      readFileSync(resolve(process.env.KESTREL_APP_ROOT ?? process.cwd(), schema), 'utf8'),
    )
    return parsed
  } catch {
    return undefined
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function acceptsEmptyText(schema: Record<string, unknown>): boolean {
  if (typeof schema.minLength === 'number' && schema.minLength > 0) return false
  if (typeof schema.format === 'string') return false
  if (typeof schema.pattern !== 'string') return true
  try {
    return new RegExp(schema.pattern, 'u').test('')
  } catch {
    return true
  }
}

function referenced(root: unknown, ref: unknown): unknown {
  if (typeof ref !== 'string' || !ref.startsWith('#/')) return undefined
  return ref
    .slice(2)
    .split('/')
    .reduce<unknown>((node, part) => {
      const name = part.replaceAll('~1', '/').replaceAll('~0', '~')
      return isObject(node) && Object.hasOwn(node, name) ? node[name] : undefined
    }, root)
}

function canBeEmpty(schema: unknown, root: unknown, seen: ReadonlySet<string> = new Set()): boolean {
  if (!isObject(schema)) return schema !== false
  if (typeof schema.$ref === 'string') {
    const target = referenced(root, schema.$ref)
    if (target === undefined || seen.has(schema.$ref)) return true
    const { $ref, ...beside } = schema
    return canBeEmpty(target, root, new Set([...seen, $ref])) && canBeEmpty(beside, root, seen)
  }
  if (Object.hasOwn(schema, 'const')) return schema.const === null || schema.const === ''
  if (Array.isArray(schema.enum)) return schema.enum.includes(null) || schema.enum.includes('')
  const branches = schema.anyOf ?? schema.oneOf
  if (Array.isArray(branches)) return branches.some((branch) => canBeEmpty(branch, root, seen))
  if (schema.type === undefined) return true
  const types: unknown[] = Array.isArray(schema.type) ? schema.type : [schema.type]
  if (types.includes('null')) return true
  if (types.includes('string') && acceptsEmptyText(schema)) return true
  return types.includes('array') && !(typeof schema.minItems === 'number' && schema.minItems > 0)
}

function leavesRequiredOpen(schema: unknown, root: unknown = schema): boolean {
  if (Array.isArray(schema)) return schema.some((entry) => leavesRequiredOpen(entry, root))
  if (!isObject(schema)) return false
  const filled: unknown[] = Array.isArray(schema['x-kestrel-filled']) ? schema['x-kestrel-filled'] : []
  const properties = isObject(schema.properties) ? schema.properties : {}
  const required: unknown[] = Array.isArray(schema.required) ? schema.required : []
  if (required.some((name) => typeof name === 'string' && !filled.includes(name) && canBeEmpty(properties[name], root)))
    return true
  return Object.entries(schema).some(([key, value]) => key !== 'if' && key !== 'not' && leavesRequiredOpen(value, root))
}

/**
 * The fields, as `<collection>.<field>`, that a `kestrel-validate-jsonschema` entry of `modules` checks with a schema
 * written by hand (a collection's own body schema, or the schema of a declared field type) with a `required` member
 * that can hold nothing and that no `x-kestrel-filled` names: it is not held back from going live.
 */
export function requiredNotJudged(
  modules: readonly { use: string; config?: unknown }[],
  collections: Record<string, CollectionModel>,
  collectionsUi: Record<string, unknown> | undefined,
  fieldTypes: FieldTypes,
): string[] {
  const declared = Object.entries(customFieldTypes(collections, fieldTypes)).flatMap(([collection, fields]) =>
    Object.entries(fields)
      .filter(([, type]) => Object.hasOwn(fieldTypes, type))
      .map(([field]) => `${collection}.${field}`),
  )
  const ownBodies = Object.entries(collections)
    .filter(([name, model]) => bodySchemaSource(name, model, collectionsUi?.[name]) === 'own')
    .map(([name]) => `${name}.${BODY_FIELD}`)
  const handWritten = new Set([...declared, ...ownBodies])
  const configured = modules
    .filter((entry) => entry.use === VALIDATE_JSONSCHEMA_MODULE)
    .flatMap((entry) => Object.entries(schemasOf(effectiveModuleConfig(entry)) ?? {}))
  return configured.flatMap(([key, value]) => {
    if (!handWritten.has(key)) return []
    const schema = loadedSchema(value)
    return leavesRequiredOpen(schema) ? [key] : []
  })
}
