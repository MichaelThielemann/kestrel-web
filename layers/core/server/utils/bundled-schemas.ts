import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { withBlockMarks } from '../../block-marks'
import { withBoundsOn } from '../../bound-keywords'
import { blockSchemaPath } from '../../pipelines/hidden-blocks'
import { UnfollowedReferenceError, withPointers } from '../../schema-pointers'

export interface SchemaBundle {
  mode: string
  schemas: Record<string, unknown>
}

export interface ModuleEntry {
  use: string
  config?: unknown
  defaults?: { from: string; values: Record<string, unknown> }
}

const BLOCK_SCHEMA = 'pages.body'
const VALIDATE_MODULE = '@michaelthielemann/kestrel-validate-jsonschema'
const SCHEMA_MODULES = new Set([VALIDATE_MODULE, '@michaelthielemann/kestrel-references-default'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function schemasOf(config: unknown): Record<string, unknown> | undefined {
  if (!isRecord(config)) return undefined
  const schemas: unknown = Reflect.get(config, 'schemas')
  return isRecord(schemas) ? schemas : undefined
}

function replacedSchemas(schemas: Record<string, unknown>, bundle: SchemaBundle): Record<string, unknown> {
  const out = { ...schemas }
  const blocks: [unknown, unknown][] =
    BLOCK_SCHEMA in bundle.schemas ? [[blockSchemaPath(), bundle.schemas[BLOCK_SCHEMA]]] : []
  const bundledByPath = new Map([
    ...blocks,
    ...Object.keys(out)
      .filter((key) => key in bundle.schemas)
      .map((key): [unknown, unknown] => [out[key], bundle.schemas[key]]),
  ])
  for (const key of Object.keys(out)) {
    if (key in bundle.schemas) out[key] = bundle.schemas[key]
    else if (bundledByPath.has(out[key])) out[key] = bundledByPath.get(out[key])
  }
  return out
}

function withSchemas<T extends ModuleEntry>(
  entry: T,
  change: (schemas: Record<string, unknown>) => Record<string, unknown>,
): T {
  const configSchemas = schemasOf(entry.config)
  const config =
    configSchemas !== undefined && isRecord(entry.config)
      ? { ...entry.config, schemas: change(configSchemas) }
      : entry.config
  const defaults = entry.defaults
  const defaultsSchemas = schemasOf(defaults?.values)
  const nextDefaults =
    defaultsSchemas !== undefined && defaults !== undefined && isRecord(defaults.values)
      ? { from: defaults.from, values: { ...defaults.values, schemas: change(defaultsSchemas) } }
      : defaults
  return { ...entry, config, defaults: nextDefaults }
}

/**
 * Replaces each validate-jsonschema and references-default schema the build bundled by the bundled one: by its key, or, for a key
 * pointing at the same file as a bundled key or at the generated block schema (the body of a mounted or a single collection), by
 * that schema as the build bundled it. Rewrites whichever layer — the entry's own config, or a preset's defaults —
 * carries the schemas.
 */
export function applyBundledSchemas<T extends ModuleEntry>(entries: readonly T[], bundle: SchemaBundle): T[] {
  return entries.map((entry) =>
    SCHEMA_MODULES.has(entry.use) ? withSchemas(entry, (schemas) => replacedSchemas(schemas, bundle)) : entry,
  )
}

const inAppRoot = (path: string): string => resolve(process.env.KESTREL_APP_ROOT ?? process.cwd(), path)

function schemaAt(schema: unknown): unknown {
  if (typeof schema !== 'string') return schema
  try {
    const parsed: unknown = JSON.parse(readFileSync(inAppRoot(schema), 'utf8'))
    return parsed
  } catch {
    return schema
  }
}

function boundedSchemas(
  schemas: Record<string, unknown>,
  bounds: Readonly<Record<string, Record<string, unknown>>>,
): Record<string, unknown> {
  const bounded = Object.entries(bounds).flatMap(([key, stated]): [string, unknown][] => {
    const own = schemaAt(schemas[key])
    if (!isRecord(own)) return []
    return [[key, withBoundsOn(own, stated)]]
  })
  return { ...schemas, ...Object.fromEntries(bounded) }
}

/**
 * Adds `bounds`, one schema per key, to the validate-jsonschema schema of the same key, so that a value has to meet both;
 * a schema given as a file is read for it. A key without a schema, or with a file that cannot be read, stays as it is.
 */
export function withDeclaredBounds<T extends ModuleEntry>(
  entries: readonly T[],
  bounds: Readonly<Record<string, Record<string, unknown>>>,
): T[] {
  if (Object.keys(bounds).length === 0) return [...entries]
  return entries.map((entry) =>
    entry.use === VALIDATE_MODULE ? withSchemas(entry, (schemas) => boundedSchemas(schemas, bounds)) : entry,
  )
}

function pointed(schema: Record<string, unknown>): Record<string, unknown> {
  try {
    return withPointers(schema)
  } catch (err) {
    if (err instanceof UnfollowedReferenceError) return schema
    throw err
  }
}

/**
 * The schema the validate-jsonschema entry of `entries` checks each field with once the server booted, keyed
 * `<collection>.<field>`: as the build bundled it, given inline or read from its file. A field checked against the
 * generated block schema has no entry, nor has one whose file cannot be read. References go by a JSON Pointer
 * (`withPointers()`), unless one of them leads nowhere.
 */
export function fieldSchemasOf(
  entries: readonly ModuleEntry[],
  bundle: SchemaBundle,
): Record<string, Record<string, unknown>> {
  const validator = entries.filter((entry) => entry.use === VALIDATE_MODULE)
  const given = (list: readonly ModuleEntry[]) =>
    list.flatMap((entry) => Object.entries(schemasOf(effectiveModuleConfig(entry)) ?? {}))
  const generated = new Set(
    given(validator)
      .filter(([, schema]) => schema === blockSchemaPath())
      .map(([key]) => key),
  )
  return Object.fromEntries(
    given(applyBundledSchemas(validator, bundle))
      .filter(([key]) => !generated.has(key))
      .flatMap(([key, source]) => {
        const schema = schemaAt(source)
        return isRecord(schema) ? [[key, pointed(schema)] as const] : []
      }),
  )
}

function isSame(schema: unknown, other: unknown): boolean {
  return (
    schema === other ||
    (typeof schema === 'string' && typeof other === 'string' && inAppRoot(schema) === inAppRoot(other))
  )
}

/**
 * Gives each body `isBlockBody` knows (by a key such as `news.body`) that validate-jsonschema and references-default judge
 * by a schema of the project what the server protects in the blocks (`withBlockMarks()`). A schema given as a file is read for it, so a
 * change to that file needs a restart; a reference in it that cannot be followed is an error that names the schema. Without a readable block schema the body gets the path of that schema, so that the
 * server does not start and names the missing file.
 */
export function withMarkedBodies<T extends ModuleEntry>(
  entries: readonly T[],
  bundle: SchemaBundle,
  isBlockBody: (key: string) => boolean,
): T[] {
  const source = bundle.schemas[BLOCK_SCHEMA] ?? blockSchemaPath()
  let blocks: unknown
  const marked = (key: string, schema: unknown): unknown => {
    if (isSame(schema, source) || !isBlockBody(key)) return schema
    const own = schemaAt(schema)
    if (!isRecord(own) && own !== true) return schema
    blocks ??= schemaAt(source)
    if (!isRecord(blocks)) return source
    try {
      return withBlockMarks(own === true ? {} : own, blocks)
    } catch (err) {
      const file =
        typeof schema === 'string' ? inAppRoot(schema) : key in bundle.schemas ? `schemas/${key}.json` : undefined
      throw new Error(
        `the schema of "${key}"${file === undefined ? '' : `, ${file}`}: ${err instanceof Error ? err.message : String(err)}`,
        { cause: err },
      )
    }
  }
  const markedSchemas = (schemas: Record<string, unknown>): Record<string, unknown> =>
    Object.fromEntries(Object.entries(schemas).map(([key, schema]) => [key, marked(key, schema)]))
  return entries.map((entry) => (SCHEMA_MODULES.has(entry.use) ? withSchemas(entry, markedSchemas) : entry))
}
