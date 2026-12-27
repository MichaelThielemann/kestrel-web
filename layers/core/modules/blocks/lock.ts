import { isDeepStrictEqual } from 'node:util'
import type { SerializedBlock, SerializedField } from '../../app/types/kestrel'
import { boundaryCast } from '../../app/utils/cast'
import { conditionFields } from '../../condition'
import { ConditionSchemaError, checkCondition } from '../../condition-schema'
import { defaultFillsRequired } from '../../prop-default'

/** The optional lock file of the block schema, relative to the project root. It must not end in `.body.json`, which the schema scan bundles. */
export const BLOCK_LOCK_FILE = 'schemas/pages.body.lock.json'

/** The environment variable that releases a change of the block schema: with the value `release` the lock file is rewritten and the diff printed. */
export const BLOCK_LOCK_RELEASE_VARIABLE = 'KESTREL_BLOCKS_LOCK'

/** What the lock records of one prop: the type signature of its field, whether it is required, and whether it has a default that a required field accepts. */
export interface LockedProp {
  type: string
  required: boolean
  default: boolean
  /**
   * Set for a prop that the condition of a required prop reads, with the default it has: the condition of a stored block
   * without the prop is judged by it.
   */
  inCondition?: { default?: unknown }
}

/** The block schema as the lock file holds it: every block's props, and the migration files that existed when it was written. */
export interface BlockLock {
  version: 1
  /** The name of the newest file in `migrations/` when the lock was written, `null` when there was none; only a file named after it lifts a violation. */
  lastMigration: string | null
  blocks: Record<string, Record<string, LockedProp>>
}

/** One change of the block schema against its lock that existing stored pages can break on. */
export type LockChange =
  | { kind: 'block-removed'; block: string }
  | { kind: 'prop-removed'; block: string; prop: string }
  | { kind: 'prop-type-changed'; block: string; prop: string; from: string; to: string }
  | { kind: 'prop-required'; block: string; prop: string; added: boolean }
  | { kind: 'prop-default-lost'; block: string; prop: string }
  | { kind: 'prop-default-changed'; block: string; prop: string; from: unknown; to: unknown }

function typeSignature(field: SerializedField): string {
  let signature: string = field.type
  if (field.type === 'relation' && field.relation !== undefined)
    signature += `:${field.relation.collection}${field.relation.many ? '[]' : ''}`
  if (field.storageType !== undefined) signature += `>${field.storageType}`
  return signature
}

function sorted<T>(entries: Iterable<[string, T]>): Record<string, T> {
  return Object.fromEntries([...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
}

function readByRequired(fields: Record<string, SerializedField>): Set<string> {
  const names = new Set<string>()
  for (const { required, condition } of Object.values(fields)) {
    if (!required || condition === undefined) continue
    try {
      checkCondition(condition)
    } catch (error) {
      if (error instanceof ConditionSchemaError) continue
      throw error
    }
    for (const name of conditionFields(condition)) names.add(name)
  }
  return names
}

function defaultAsJson(field: SerializedField): { default?: unknown } {
  return boundaryCast<{ default?: unknown }>(JSON.parse(JSON.stringify({ default: field.default })), 'json')
}

function lockedProps(fields: Record<string, SerializedField>): Record<string, LockedProp> {
  const read = readByRequired(fields)
  return sorted(
    Object.entries(fields).map(([prop, field]): [string, LockedProp] => [
      prop,
      {
        type: typeSignature(field),
        required: field.required,
        default: defaultFillsRequired(field),
        ...(read.has(prop) ? { inCondition: defaultAsJson(field) } : {}),
      },
    ]),
  )
}

/** The lock for `definitions`, recording the newest of `migrations` as the last migration file already in place. */
export function blockLockOf(definitions: readonly SerializedBlock[], migrations: readonly string[]): BlockLock {
  const blocks = sorted(
    definitions.map((definition): [string, Record<string, LockedProp>] => [
      definition.name,
      lockedProps(definition.fields),
    ]),
  )
  return { version: 1, lastMigration: [...migrations].sort().at(-1) ?? null, blocks }
}

/** The text of the lock file. */
export function renderBlockLock(lock: BlockLock): string {
  return `${JSON.stringify(lock, null, 2)}\n`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function lockedPropOf(value: unknown): LockedProp | undefined {
  if (
    !isRecord(value) ||
    typeof value.type !== 'string' ||
    typeof value.required !== 'boolean' ||
    typeof value.default !== 'boolean'
  )
    return undefined
  const prop: LockedProp = { type: value.type, required: value.required, default: value.default }
  if (value.inCondition === undefined) return prop
  return isRecord(value.inCondition) ? { ...prop, inCondition: value.inCondition } : undefined
}

/** Reads the text of a lock file; an unusable file is an `error` that names it. */
export function parseBlockLock(text: string): { lock: BlockLock } | { error: string } {
  const invalid = (reason: string): { error: string } => ({ error: `${BLOCK_LOCK_FILE} cannot be read: ${reason}` })
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return invalid('it is not JSON')
  }
  if (
    !isRecord(data) ||
    data.version !== 1 ||
    (data.lastMigration !== null && typeof data.lastMigration !== 'string') ||
    !isRecord(data.blocks)
  )
    return invalid('it is not a lock of version 1 with "lastMigration" and "blocks"')
  const blocks: Record<string, Record<string, LockedProp>> = {}
  for (const [name, props] of Object.entries(data.blocks)) {
    if (!isRecord(props)) return invalid(`block "${name}" is not an object`)
    const locked: Record<string, LockedProp> = {}
    for (const [prop, value] of Object.entries(props)) {
      const entry = lockedPropOf(value)
      if (entry === undefined) return invalid(`prop "${prop}" of block "${name}" has no type, required and default`)
      locked[prop] = entry
    }
    blocks[name] = locked
  }
  return { lock: { version: 1, lastMigration: data.lastMigration, blocks } }
}

function conditionDefaultChanged(before: LockedProp, after: LockedProp): boolean {
  return (
    before.inCondition !== undefined &&
    after.inCondition !== undefined &&
    !isDeepStrictEqual(before.inCondition, after.inCondition)
  )
}

/**
 * The changes of `current` against `locked` that can break stored pages: a block or prop that is gone, a prop whose
 * field type changed, a prop that is required without a default where the lock had none, an optional one or one with a
 * default, and another default of a prop that the condition of a required prop reads.
 * A new block, a new optional prop and a relaxed prop pass.
 */
export function compareBlockLock(locked: BlockLock, current: BlockLock): LockChange[] {
  const changes: LockChange[] = []
  for (const [block, lockedProps] of Object.entries(locked.blocks)) {
    const props = current.blocks[block]
    if (props === undefined) {
      changes.push({ kind: 'block-removed', block })
      continue
    }
    for (const [prop, before] of Object.entries(lockedProps)) {
      const after = props[prop]
      if (after === undefined) changes.push({ kind: 'prop-removed', block, prop })
      else if (after.type !== before.type)
        changes.push({ kind: 'prop-type-changed', block, prop, from: before.type, to: after.type })
      else if (after.required && !after.default && !before.required)
        changes.push({ kind: 'prop-required', block, prop, added: false })
      else if (after.required && !after.default && before.default)
        changes.push({ kind: 'prop-default-lost', block, prop })
      else if (conditionDefaultChanged(before, after))
        changes.push({
          kind: 'prop-default-changed',
          block,
          prop,
          from: before.inCondition?.default,
          to: after.inCondition?.default,
        })
    }
    for (const [prop, after] of Object.entries(props)) {
      if (lockedProps[prop] === undefined && after.required && !after.default)
        changes.push({ kind: 'prop-required', block, prop, added: true })
    }
  }
  return changes
}

/** Every difference between two locks, additions included, one line each: `-` gone, `+` new, `~` changed. */
export function lockDiffLines(before: BlockLock, after: BlockLock): string[] {
  const lines: string[] = []
  for (const block of Object.keys(before.blocks))
    if (after.blocks[block] === undefined) lines.push(`- block "${block}"`)
  for (const block of Object.keys(after.blocks))
    if (before.blocks[block] === undefined) lines.push(`+ block "${block}"`)
  for (const [block, beforeProps] of Object.entries(before.blocks)) {
    const afterProps = after.blocks[block]
    if (afterProps === undefined) continue
    for (const [prop, was] of Object.entries(beforeProps)) {
      const now = afterProps[prop]
      if (now === undefined) lines.push(`- block "${block}": prop "${prop}" (${was.type})`)
      else if (now.type !== was.type) lines.push(`~ block "${block}": prop "${prop}" ${was.type} -> ${now.type}`)
      else {
        if (requirement(now) !== requirement(was))
          lines.push(`~ block "${block}": prop "${prop}" ${requirement(was)} -> ${requirement(now)}`)
        const read = conditionDiff(was, now)
        if (read !== undefined) lines.push(`~ block "${block}": prop "${prop}" ${read}`)
      }
    }
    for (const [prop, now] of Object.entries(afterProps))
      if (beforeProps[prop] === undefined) lines.push(`+ block "${block}": prop "${prop}" (${now.type})`)
  }
  return lines
}

function requirement(prop: LockedProp): string {
  return prop.required ? (prop.default ? 'required with default' : 'required') : 'optional'
}

const MAX_SHOWN = 60

function shownValue(value: unknown): string {
  const text = value === undefined ? 'none' : JSON.stringify(value)
  return text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN - 1)}…` : text
}

function conditionDiff(was: LockedProp, now: LockedProp): string | undefined {
  if (conditionDefaultChanged(was, now))
    return `default ${shownValue(was.inCondition?.default)} -> ${shownValue(now.inCondition?.default)}`
  if (was.inCondition === undefined && now.inCondition !== undefined)
    return `now read by a condition of a required prop, default ${shownValue(now.inCondition.default)}`
  if (was.inCondition !== undefined && now.inCondition === undefined)
    return 'no longer read by a condition of a required prop'
  return undefined
}

function describeChange(change: LockChange): string {
  switch (change.kind) {
    case 'block-removed':
      return `block "${change.block}" was removed`
    case 'prop-removed':
      return `block "${change.block}": prop "${change.prop}" was removed`
    case 'prop-type-changed':
      return `block "${change.block}": prop "${change.prop}" changed its type from ${change.from} to ${change.to}`
    case 'prop-default-lost':
      return `block "${change.block}": required prop "${change.prop}" lost its default`
    case 'prop-default-changed':
      return `block "${change.block}": prop "${change.prop}" changed its default from ${shownValue(change.from)} to ${shownValue(change.to)}, which a condition of a required prop reads`
    case 'prop-required':
      return `block "${change.block}": ${change.added ? 'new' : 'now'} required prop "${change.prop}" has no default`
  }
}

function violationMessage(changes: readonly LockChange[]): string {
  return [
    `The block schema left ${BLOCK_LOCK_FILE}:`,
    ...changes.map((change) => `  - ${describeChange(change)}`),
    'Pages stored with the old schema can break on this. Add a migration file to migrations/ that rewrites them (renameBlock, renameProp, omit; see docs/migrations.md), or, if no stored page is affected, release the change, which rewrites the lock file and prints the diff:',
    `  ${BLOCK_LOCK_RELEASE_VARIABLE}=release nuxt build`,
  ].join('\n')
}

/** What the project's block schema does to its lock file. */
export type LockOutcome =
  | { status: 'absent' }
  | { status: 'unchanged' }
  | { status: 'migrated'; changes: LockChange[]; migrations: string[] }
  | { status: 'violated'; changes: LockChange[]; message: string }
  | { status: 'released'; created: boolean; diff: string[]; text: string }

export interface LockInput {
  /** The text of the lock file, `undefined` when the project has none. */
  lockText: string | undefined
  definitions: readonly SerializedBlock[]
  /** The file names in the project's migrations directory. */
  migrationFiles: readonly string[]
  /** Whether the release variable asks for the lock to be rewritten. */
  release: boolean
}

/**
 * Compares the blocks with the lock file when the project has one, and only then. A violation stands unless a
 * migration file exists that the lock does not know; a release rewrites the lock to the current blocks and
 * migration files, and creates it when there is none.
 */
export function evaluateBlockLock(input: LockInput): LockOutcome {
  const current = blockLockOf(input.definitions, input.migrationFiles)
  const parsed = input.lockText === undefined ? undefined : parseBlockLock(input.lockText)
  if (input.release) {
    const locked = parsed !== undefined && 'lock' in parsed ? parsed.lock : undefined
    const text = renderBlockLock(current)
    if (input.lockText === text) return { status: 'unchanged' }
    return {
      status: 'released',
      created: input.lockText === undefined,
      diff: lockDiffLines(locked ?? { version: 1, lastMigration: null, blocks: {} }, current),
      text,
    }
  }
  if (parsed === undefined) return { status: 'absent' }
  if ('error' in parsed) return { status: 'violated', changes: [], message: parsed.error }
  const changes = compareBlockLock(parsed.lock, current)
  if (changes.length === 0) return { status: 'unchanged' }
  const last = parsed.lock.lastMigration
  const newer = input.migrationFiles.filter((file) => last === null || file > last)
  if (newer.length > 0) return { status: 'migrated', changes, migrations: newer }
  return { status: 'violated', changes, message: violationMessage(changes) }
}
