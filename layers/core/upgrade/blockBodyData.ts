import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createJiti } from 'jiti'
import { pointerTo } from '@michaelthielemann/kestrel-contracts/helpers/corrections'
import { nestsTooDeep } from '@michaelthielemann/kestrel-contracts/helpers/json-depth'
import { schemaWalk } from '@michaelthielemann/kestrel-contracts/helpers/schema-walk'
import type { Persistence } from '@michaelthielemann/kestrel-contracts/persistence2'
import type { Validation } from '@michaelthielemann/kestrel-contracts/validate'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { createValidator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import type { Finding } from '@michaelthielemann/kestrel-upgrade/plugin'
import { withBlockMarks } from '../block-marks'
import { blockSchema } from '../block-schema'
import { bodySchemaSourceOf, storesJson } from '../body-schema'
import { timeOfDayProps } from '../block-time-props'
import { blockTimeMigrationId } from '../layer-migrations'
import { matchesPattern } from '../schema-pattern'
import { stampBlockFieldTypes, type FieldTypes } from '../field-types'
import type { SerializedBlock } from '../app/types/kestrel'
import { loadFieldTypes } from '../modules/consumer-entries/field-types-entry'
import { nuxtLayerRoots } from './layerRoots'
import { collectBlockSfcs, extractBlocks } from '../modules/blocks/scan'
import { kestrelAliases } from './aliases'
import { bodyColumnsOf, checkStoredBodies, keysOf, type BodyCheck, type BodyViolation } from './blockBodies'
import { docsAnchor } from './ruleHelpers'
import { modelTypes } from './storedColumns'

const RULE = 'data/block-body'
const SHOWN = 10
/** Where a content migration takes `omit`, `renameProp` and `renameBlock` from. */
export const HELPERS = '@michaelthielemann/kestrel-migrations-default/helpers'
const DOCS = docsAnchor('the-generated-page-body-schema')
const DROPPED =
  'the admin names the value, asks before a save removes it, and the server refuses every other write that carries it'
const LIMITS = { maxDepth: 32, maxNodes: 20_000 }
const ADDRESSES = 'blocks.addresses'

function finding(key: string, message: string, suggestion: string, path: string): Finding {
  return {
    id: `${RULE}:${key}`,
    rule: RULE,
    severity: 'warning',
    tier: 'data',
    where: { path },
    message,
    suggestion,
    fix: { kind: 'manual' },
    docs: DOCS,
  }
}

function notChecked(reason: string): Finding {
  return finding(
    'not-checked',
    `the stored page bodies were not checked against the block schema: ${reason}`,
    'fix the cause (app/blocks/*.vue or shared/field-types.ts) and run kestrel upgrade data again',
    'pages.body',
  )
}

const collectionOf = (key: string): string => key.split('.')[0] ?? ''

function reasonOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function listed(where: readonly string[]): string {
  return `${where.slice(0, SHOWN).join(', ')}${where.length > SHOWN ? `, and ${where.length - SHOWN} more` : ''}`
}

function located(violation: BodyViolation): string {
  return violation.locale === null ? violation.id : `${violation.id} (${violation.locale})`
}

function propPath(violation: BodyViolation): string | undefined {
  const match = /^\/props\/(.+)$/.exec(violation.at)
  return match === null || violation.type === undefined
    ? undefined
    : `${violation.type}:${match[1]!
        .split('/')
        .filter((part) => !/^\d+$/.test(part))
        .join('.')}`
}

function isStoredMilliseconds(violation: BodyViolation, timeProps: ReadonlySet<string>): boolean {
  const path = propPath(violation)
  return violation.kind === 'other' && violation.stored !== undefined && path !== undefined && timeProps.has(path)
}

function groupKey(violation: BodyViolation, timeProps: ReadonlySet<string>, own: ReadonlySet<string>): string {
  const field = `${violation.collection}.body`
  if (own.has(violation.collection)) return `${field}:mismatch:${violation.at}:${violation.message}`
  if (isStoredMilliseconds(violation, timeProps)) return `${field}:time-of-day:${propPath(violation)}`
  if (violation.kind === 'unknown-type') return `${field}:unknown-type:${violation.type ?? ''}`
  if (violation.kind !== 'other') return `${field}:${violation.kind}:${violation.type ?? ''}.${violation.prop ?? ''}`
  return `${field}:mismatch:${violation.type ?? ''}${violation.at}:${violation.message}`
}

const CORRECT =
  'open each document in the admin and correct the value; the server refuses to save the document until then'

function groupFinding(
  key: string,
  first: BodyViolation,
  where: readonly string[],
  timeProps: ReadonlySet<string>,
  own: ReadonlySet<string>,
): Finding {
  const field = `${first.collection}.body`
  const type = JSON.stringify(first.type ?? '')
  const documents = `${where.length} stored document(s)`
  if (own.has(first.collection))
    return finding(
      key,
      `${documents} do not match schemas/${field}.json in "${field}" at ${first.at} (${first.message}): ${listed(where)}`,
      CORRECT,
      field,
    )
  if (isStoredMilliseconds(first, timeProps)) {
    const prop = (propPath(first) ?? '').split(':')[1] ?? ''
    const migration = blockTimeMigrationId(first.collection)
    return {
      ...finding(
        key,
        `${documents} hold a number in the time prop "${prop}" of blocks of type ${type} in "${field}", the milliseconds of a date field with the removed precision "time", where a time of day as HH:mm is stored now: ${listed(where)}`,
        `no change needed: the migration ${migration} of this layer converts the numbers in the site time zone (public.kestrelTimeZone), \`kestrel update\` applies it to the copy of the database, or start once with KESTREL_MIGRATIONS=apply`,
        field,
      ),
      severity: 'info',
      fix: { kind: 'none' },
    }
  }
  if (first.kind === 'unknown-type') {
    return finding(
      key,
      `${documents} hold blocks of type ${type} in "${field}", which no app/blocks/*.vue declares: ${listed(where)}`,
      `rename the type in a migration with renameBlock(document, ${type}, "<new type>") from ${HELPERS}, or bring the block back; until then the public site leaves these blocks out and the documents cannot be saved`,
      field,
    )
  }
  if (first.kind === 'unexpected-prop') {
    const prop = JSON.stringify(first.prop ?? '')
    return finding(
      key,
      `${documents} keep the prop ${prop} on blocks of type ${type} in "${field}", which the block no longer declares: ${listed(where)}`,
      `move the value with renameProp(block, ${prop}, "<new prop>") or drop it with omit() from ${HELPERS} in a migration; ${DROPPED}`,
      field,
    )
  }
  if (first.kind === 'unexpected-row-prop' || first.kind === 'unexpected-slot' || first.kind === 'unexpected-part') {
    const name = JSON.stringify(first.prop ?? '')
    const what = {
      'unexpected-slot': `the slot ${name} on`,
      'unexpected-row-prop': `the field ${name} in rows of`,
      'unexpected-part': `the value ${name} in`,
    }[first.kind]
    return finding(
      key,
      `${documents} keep ${what} blocks of type ${type} in "${field}", which the block no longer declares: ${listed(where)}`,
      `move the value to one the block declares, or drop it with omit() from ${HELPERS}, in a migration; ${DROPPED}`,
      field,
    )
  }
  const inside = first.type === undefined ? '' : ` on blocks of type ${type}`
  return finding(
    key,
    `${documents} do not match the block schema in "${field}"${inside} at ${first.at} (${first.message}): ${listed(where)}`,
    CORRECT,
    field,
  )
}

/** Groups violations into one `data/block-body` warning per field, kind, block type and prop or mismatch, naming the documents and locales; `own` names the collections checked against a body schema of the project. */
export function blockBodyViolationFindings(
  violations: readonly BodyViolation[],
  timeProps: ReadonlySet<string> = new Set(),
  own: ReadonlySet<string> = new Set(),
): Finding[] {
  const groups = new Map<string, { first: BodyViolation; where: string[] }>()
  for (const violation of violations) {
    const key = groupKey(violation, timeProps, own)
    const group = groups.get(key) ?? { first: violation, where: [] }
    const where = located(violation)
    if (!group.where.includes(where)) group.where.push(where)
    groups.set(key, group)
  }
  return [...groups].map(([key, { first, where }]) => groupFinding(key, first, where, timeProps, own))
}

/** The field types of `shared/field-types.ts` at `root`, loaded in place; empty without the file. */
export async function projectFieldTypes(root: string): Promise<FieldTypes> {
  const jiti = createJiti(join(root, 'shared', 'field-types.ts'), {
    alias: kestrelAliases(root, join(root, '.nuxt')),
    moduleCache: false,
    fsCache: false,
    interopDefault: true,
  })
  return loadFieldTypes(root, (href) => jiti.import<unknown>(href))
}

/** The blocks of every Nuxt layer the project at `root` extends and its own `app/blocks/*.vue`, with the field types of `shared/field-types.ts` stamped on, the way the blocks module reads them at build time. */
export async function projectBlocks(root: string): Promise<{ blocks: SerializedBlock[]; fieldTypes: FieldTypes }> {
  const fieldTypes = await projectFieldTypes(root)
  return {
    blocks: stampBlockFieldTypes(
      extractBlocks(
        collectBlockSfcs(await nuxtLayerRoots(root)),
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        () => undefined,
      ),
      fieldTypes,
    ),
    fieldTypes,
  }
}

/** The page-body schema the project at `root` builds from the `app/blocks/*.vue` of every Nuxt layer it extends and its `shared/field-types.ts`, the way the blocks module does at build time; a `fieldLayout` gap, which `kestrel check` reports as `block-layout`, does not stop it, a Nuxt config that does not load does. */
export async function projectBlockSchema(root: string): Promise<Record<string, unknown>> {
  const { blocks, fieldTypes } = await projectBlocks(root)
  return blockSchema(blocks, fieldTypes)
}

/** The schema per `<collection>.body` the server checks the body of a collection of `types` against: `blocks`, the block schema, or the path of the `schemas/<name>.body.json` below `root`. A body without a schema is left out. */
export function bodySchemas<T>(
  root: string,
  types: ReturnType<typeof modelTypes>,
  collectionsUi: Readonly<Record<string, unknown>> | undefined,
  blocks: T,
): Record<string, T | string> {
  const ownPath = (collection: string): string => join(root, 'schemas', `${collection}.body.json`)
  return Object.fromEntries(
    Object.entries(types).flatMap(([name, type]): [string, T | string][] => {
      const source = bodySchemaSourceOf(name, type, collectionsUi?.[name], (collection) =>
        existsSync(ownPath(collection)),
      )
      if (source === 'own') return existsSync(ownPath(name)) ? [[`${name}.body`, ownPath(name)]] : []
      return source === 'blocks' ? [[`${name}.body`, blocks]] : []
    }),
  )
}

/** The bodies stored as `json` that the server checks against a file of the project (`bodySchemas()`): the collection and the path of the file. */
export function ownBodySchemas(
  root: string,
  types: ReturnType<typeof modelTypes>,
  collectionsUi: Readonly<Record<string, unknown>> | undefined,
): { collection: string; file: string }[] {
  return Object.entries(bodySchemas(root, types, collectionsUi, null)).flatMap(([key, file]) => {
    const collection = collectionOf(key)
    return file !== null && storesJson(types[collection]?.fields.body) ? [{ collection, file }] : []
  })
}

function blockCheck(
  schema: Record<string, unknown>,
  check: (body: unknown) => Validation,
): (body: unknown) => BodyCheck {
  const walk = schemaWalk(schema, matchesPattern)
  return (body) => {
    if (nestsTooDeep(body)) return check(body)
    const { rest, places, placeOf } = walk.declaredRest(body)
    const judged = check(rest)
    return {
      ok: judged.ok && places.length === 0,
      problems: judged.problems.map((problem) => ({
        ...problem,
        path: pointerTo(...placeOf(keysOf(rest, problem.path))),
      })),
      undeclared: places,
    }
  }
}

/**
 * The `data/block-body` warnings for a project's stored content: the body of `pages`, and of every mounted collection
 * and every single one edited with `editor: "blocks"` without its own `schemas/<name>.body.json`, in every locale,
 * validated against the block schema built from the project's own blocks, and the body of a single one with the block
 * editor and such a file against that file. In every body with such a file the link addresses of the blocks are checked
 * as well, since the server refuses an unsafe one there too. When a schema cannot be built or the check fails, a single
 * `not-checked` warning names the reason; this never throws.
 */
export async function blockBodyFindings(
  db: Persistence,
  root: string,
  model: unknown,
  collectionsUi: Record<string, unknown> | undefined,
): Promise<Finding[]> {
  let validator: Awaited<ReturnType<typeof createValidator>>
  let timeProps: Set<string>
  const types = modelTypes(model)
  let schemas: Record<string, string | Record<string, unknown>>
  let blocks: Record<string, unknown>
  const withOwn = ownBodySchemas(root, types, collectionsUi).map(({ collection }) => collection)
  try {
    const schema = await projectBlockSchema(root)
    blocks = schema
    timeProps = timeOfDayProps(schema)
    schemas = Object.fromEntries(
      Object.entries(bodySchemas(root, types, collectionsUi, schema)).filter(
        ([key, source]) => typeof source !== 'string' || types[collectionOf(key)]?.kind === 'single',
      ),
    )
    validator = await createValidator(
      { schemas: { ...schemas, [ADDRESSES]: withBlockMarks({}, schema) }, ...LIMITS },
      root,
      silentLogger,
    )
  } catch (err) {
    return [notChecked(reasonOf(err))]
  }
  try {
    const violationsIn = async (
      collections: readonly string[],
      targetOf: (collection: string) => string,
    ): Promise<BodyViolation[]> => {
      const checks = new Map(
        collections.map((collection) => {
          const check = (body: unknown): Validation => validator.check(targetOf(collection), body)
          return [collection, typeof schemas[targetOf(collection)] === 'object' ? blockCheck(blocks, check) : check]
        }),
      )
      return (
        await checkStoredBodies(
          db,
          collections.flatMap((collection) => bodyColumnsOf(model, collection)),
          (collection, body) => checks.get(collection)?.(body) ?? { ok: true, problems: [] },
          { ensure: true },
        )
      ).violations
    }
    const violations = await violationsIn(Object.keys(schemas).map(collectionOf), (collection) => `${collection}.body`)
    return [
      ...blockBodyViolationFindings(violations, timeProps, new Set(withOwn)),
      ...blockBodyViolationFindings(await violationsIn(withOwn, () => ADDRESSES), timeProps),
    ]
  } catch (err) {
    return [notChecked(reasonOf(err))]
  } finally {
    validator.close()
  }
}
