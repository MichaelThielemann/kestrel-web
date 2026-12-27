import { KestrelBootError } from '@michaelthielemann/kestrel'
import migrationsDefault from '@michaelthielemann/kestrel-migrations-default'
import { pipelineSteps, type PipelineDefinition, type PipelineEntry } from '@michaelthielemann/kestrel/definePipeline'
import type { Migration } from '@michaelthielemann/kestrel-contracts/migrations'
import type { ModuleDefinition } from '@michaelthielemann/kestrel/defineModule'
import { LAYER_MIGRATION_PREFIX } from '../../layer-migrations'
import { revisionPipelineNames } from '../../pipelines/features/revisions'
import type { ModuleEntry } from './bundled-schemas'

const MIGRATIONS_MODULE = '@michaelthielemann/kestrel-migrations-default'
const SWITCH = 'KESTREL_MIGRATIONS'

export type MigrationsMode = 'apply' | 'check' | 'off'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isMode(value: string): value is MigrationsMode {
  return value === 'apply' || value === 'check' || value === 'off'
}

/**
 * The mode of the migrations module the layer adds for its own migrations when the project has no migrations entry:
 * `KESTREL_MIGRATIONS` when set, else `check` in a production build and `apply` under `nuxt dev`.
 */
export function layerMigrationsMode(env: Record<string, string | undefined>, dev: boolean): MigrationsMode {
  const value = env[SWITCH]
  if (value === undefined || value === '') return dev ? 'apply' : 'check'
  if (isMode(value)) return value
  throw new Error(`kestrel.config: ${SWITCH} must be "apply", "check" or "off", not ${JSON.stringify(value)}`)
}

function holdsMigrations(source: unknown): source is { migrations: unknown[] } {
  return isRecord(source) && Array.isArray(source.migrations)
}

function withListed<E extends ModuleEntry>(entry: E, migrations: readonly Migration[]): E {
  const listed = (own: unknown[]): unknown[] => [
    ...own,
    ...migrations.filter((migration) => !own.some((candidate) => isRecord(candidate) && candidate.id === migration.id)),
  ]
  if (holdsMigrations(entry.config))
    return { ...entry, config: { ...entry.config, migrations: listed(entry.config.migrations) } }
  const defaults = entry.defaults
  if (defaults !== undefined && holdsMigrations(defaults.values))
    return {
      ...entry,
      defaults: { ...defaults, values: { ...defaults.values, migrations: listed(defaults.values.migrations) } },
    }
  return { ...entry, config: { ...(isRecord(entry.config) ? entry.config : {}), migrations: listed([]) } }
}

function restoreStep(collection: string): string {
  return `revisions.restore:${collection}`
}

function withUpgradeStep(pipeline: PipelineDefinition, collection: string): PipelineDefinition {
  const upgrade = `migrations.upgrade:${collection}`
  const restore = restoreStep(collection)
  if (pipelineSteps(pipeline.steps).includes(upgrade)) return pipeline
  const after = (steps: readonly string[]): string[] =>
    steps.flatMap((step) => (step === restore ? [step, upgrade] : [step]))
  const steps = pipeline.steps.flatMap((entry): PipelineEntry[] =>
    typeof entry === 'string' ? after([entry]) : [{ ...entry, atomic: after(entry.atomic) }],
  )
  return { ...pipeline, steps }
}

/** The content migrations of the layer and the mode of the migrations module the layer adds when the project has no entry of its own. */
export interface LayerMigrations {
  migrations: readonly Migration[]
  mode: MigrationsMode
}

export interface LayerMigrationWiring<E> {
  modules: readonly E[]
  /** The module implementations, keyed by the `use` of the entry that names them. */
  definitions: Readonly<Record<string, ModuleDefinition>>
  pipelines: readonly PipelineDefinition[]
}

interface NewMigrationsEntry {
  use: string
  config: { migrations: Migration[]; mode: MigrationsMode }
}

function listedMigrationIds(entry: ModuleEntry): string[] {
  const source = holdsMigrations(entry.config)
    ? entry.config
    : entry.defaults !== undefined && holdsMigrations(entry.defaults.values)
      ? entry.defaults.values
      : undefined
  return (source?.migrations ?? []).flatMap((candidate) =>
    isRecord(candidate) && typeof candidate.id === 'string' ? [candidate.id] : [],
  )
}

function assertNoReservedIds(modules: readonly ModuleEntry[], own: readonly Migration[]): void {
  const ours = new Set(own.map((migration) => migration.id))
  for (const entry of modules) {
    if (entry.use !== MIGRATIONS_MODULE) continue
    const reserved = listedMigrationIds(entry).find((id) => id.startsWith(LAYER_MIGRATION_PREFIX) && !ours.has(id))
    if (reserved !== undefined)
      throw new Error(
        `kestrel.config: the migration "${reserved}" uses the id prefix "${LAYER_MIGRATION_PREFIX}", which the layer keeps for its own migrations; give it an id of your own`,
      )
  }
}

/**
 * Adds the layer's content migrations to the migrations module: to the project's own entry, which keeps its mode, or
 * as an entry of its own in `mode` when the project has none. Where a migration is wired, the restore pipeline of its
 * collection runs `migrations.upgrade:<collection>` after `revisions.restore:<collection>`, so a restored old revision
 * is converted as well, with or without the `migrations` feature. Without migrations everything is returned as given.
 */
export function withLayerMigrations<E extends ModuleEntry>(
  wiring: LayerMigrationWiring<E>,
  layer: LayerMigrations | undefined,
): LayerMigrationWiring<E | NewMigrationsEntry> {
  const { migrations = [], mode = 'check' } = layer ?? {}
  assertNoReservedIds(wiring.modules, migrations)
  if (migrations.length === 0) return wiring
  const present = wiring.modules.some((entry) => entry.use === MIGRATIONS_MODULE)
  const modules = present
    ? wiring.modules.map((entry) => (entry.use === MIGRATIONS_MODULE ? withListed(entry, migrations) : entry))
    : [...wiring.modules, { use: MIGRATIONS_MODULE, config: { migrations: [...migrations], mode } }]
  const definitions = present ? wiring.definitions : { ...wiring.definitions, [MIGRATIONS_MODULE]: migrationsDefault }
  const restore = new Map(
    migrations.map((migration) => [revisionPipelineNames(migration.collection).restoreRevision, migration.collection]),
  )
  const pipelines = wiring.pipelines.map((pipeline) => {
    const collection = restore.get(pipeline.name)
    return collection === undefined ? pipeline : withUpgradeStep(pipeline, collection)
  })
  return { modules, definitions, pipelines }
}

const HINT =
  'this release converts stored content; `kestrel update` applies it to a copy of the database first, or start once with KESTREL_MIGRATIONS=apply to apply it here (a project with the `migrations` feature sets the mode of its migrations module instead)'

/** The fix for a start that refuses to run because a content migration is pending while the layer brings its own, `undefined` for any other boot problem. */
export function layerMigrationHint(err: KestrelBootError, layer: LayerMigrations | undefined): string | undefined {
  return err.code === 'pending-migrations' && (layer?.migrations.length ?? 0) > 0 ? HINT : undefined
}

/** The boot error with `layerMigrationHint()` appended when it has one, any other error unchanged. */
export function withLayerMigrationHint(err: unknown, layer: LayerMigrations | undefined): unknown {
  if (!(err instanceof KestrelBootError)) return err
  const hint = layerMigrationHint(err, layer)
  return hint === undefined ? err : new KestrelBootError(err.module, `${err.reason}\n${hint}`, err.code)
}
