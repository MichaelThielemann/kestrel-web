import type { Migration } from '@michaelthielemann/kestrel-contracts/migrations'
import { mapBlocks, type Block } from '@michaelthielemann/kestrel-migrations-default/helpers'
import { timeOfDayProps } from './block-time-props'
import { blockBodyColumns } from './upgrade/blockBodies'

/** The prefix of the id of every content migration this layer ships; a project's own migration ids must not start with it. */
export const LAYER_MIGRATION_PREFIX = 'kestrel-web.'

const BLOCKS_FIELD = 'body'

/** The id of the migration that converts the milliseconds in the `time` props of the blocks of `collection`. */
export function blockTimeMigrationId(collection: string): string {
  return `${LAYER_MIGRATION_PREFIX}block-time-of-day-${collection}`
}

/** What the layer's content migrations act on: the collections whose block body holds a `time` prop, and those props as `<block type>:<prop>`. */
export interface LayerMigrationPlan {
  collections: string[]
  timeProps: ReadonlySet<string>
}

/**
 * The plan for a project: the `time` props of the block schema, and the collections that validate their body against
 * it, by the rule the preset's schemas use (`ownSchema(name)` answers whether a collection brings its own body
 * schema). A project without a `time` prop in a block has no plan, so no migration and no ledger entry.
 */
export function layerMigrationPlan(
  model: unknown,
  collectionsUi: Readonly<Record<string, unknown>> | undefined,
  blockSchema: unknown,
  ownSchema: (collection: string) => boolean,
): LayerMigrationPlan {
  const timeProps =
    typeof blockSchema === 'object' && blockSchema !== null && !Array.isArray(blockSchema)
      ? timeOfDayProps(Object.fromEntries(Object.entries(blockSchema)))
      : new Set<string>()
  if (timeProps.size === 0) return { collections: [], timeProps }
  const collections = [...new Set(blockBodyColumns(model, collectionsUi, ownSchema).map((column) => column.collection))]
  return { collections, timeProps }
}

/** The ids of the migrations of `plan`, in the order they run. */
export function layerMigrationIds(plan: LayerMigrationPlan): string[] {
  return plan.collections.map(blockTimeMigrationId)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function propPaths(timeProps: ReadonlySet<string>): Map<string, string[][]> {
  const byType = new Map<string, string[][]>()
  for (const entry of timeProps) {
    const split = entry.indexOf(':')
    const type = entry.slice(0, split)
    byType.set(type, [...(byType.get(type) ?? []), entry.slice(split + 1).split('.')])
  }
  return byType
}

function clockTime(milliseconds: number, zone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(milliseconds)
}

function convertAt(value: unknown, path: readonly string[], zone: () => string): unknown {
  const [name, ...rest] = path
  if (name === undefined || !isRecord(value)) return value
  const inner = value[name]
  if (rest.length === 0) return typeof inner === 'number' ? { ...value, [name]: clockTime(inner, zone()) } : value
  if (!Array.isArray(inner)) return value
  return { ...value, [name]: inner.map((row: unknown) => convertAt(row, rest, zone)) }
}

function convertBlock(block: Block, paths: readonly (readonly string[])[], zone: () => string): Block {
  let props: unknown = block.props
  for (const path of paths) props = convertAt(props, path, zone)
  return isRecord(props) ? { ...block, props } : block
}

/**
 * One migration per collection of `plan` that rewrites the numbers in `time` props of its blocks, the milliseconds of
 * the removed date precision `"time"`, to `HH:mm` in the time zone `zone()` names. A value that is a string stays, so
 * running it twice changes nothing. `zone()` is called only when a number is found and throws when no zone is set.
 */
export function layerMigrations(plan: LayerMigrationPlan, zone: () => string): Migration[] {
  const byType = propPaths(plan.timeProps)
  return plan.collections.map((collection): Migration => ({
    id: blockTimeMigrationId(collection),
    collection,
    up({ document }) {
      let next: Record<string, unknown> = { ...document }
      for (const [type, paths] of byType)
        next = mapBlocks(next, type, (block) => convertBlock(block, paths, zone), BLOCKS_FIELD)
      return next
    },
  }))
}
