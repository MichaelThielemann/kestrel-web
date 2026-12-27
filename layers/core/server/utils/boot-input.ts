import {
  consoleLogger,
  type BootInput,
  type HostWarningInput,
  type KestrelConfigInput,
  type Logger,
} from '@michaelthielemann/kestrel'
import { withLayerBuckets } from '../../pipelines/ratelimit-buckets'
import { withBulkPipelines, type LeftBulkRoute } from '../../pipelines/bulk'
import { withTransferPipelines } from '../../pipelines/transfer'
import { declaredStepDescriptions } from '../../pipelines/step-descriptions'
import { listedModules } from './modules'
import { isKnownTimeZone } from '../../time-zone'
import {
  applyBundledSchemas,
  withDeclaredBounds,
  withMarkedBodies,
  type ModuleEntry,
  type SchemaBundle,
} from './bundled-schemas'
import { withLayerMigrations, type LayerMigrations } from './layer-migrations'

export interface LayerBootInputSource {
  config: KestrelConfigInput
  modules: BootInput['modules']
  pipelines: BootInput['pipelines']
  bundledSchemas: SchemaBundle
  /** The bounds the project declares for the fields whose schema is a file, as `shippedFieldBounds()` gives them; each is checked beside that schema. Default none. */
  declaredBounds?: Readonly<Record<string, Record<string, unknown>>>
  /** Whether a key of the validator's `schemas` names a body that holds blocks, as `isCheckedBody()` says; asked only where the project brings a schema of its own, in which the server then protects the blocks like those of the generated one. Default none does. */
  isBlockBody?: (key: string) => boolean
  /** Check every step's `result` against its declared `output` after the step ran; a mismatch fails the request with `INTERNAL`. Default `false`. */
  validateOutput?: boolean
  /** The content migrations of the layer and the mode they run in when the project has no migrations entry of its own. */
  layerMigrations?: LayerMigrations
  /** Where the boot, the request handlers and a failed boot write to. Default `consoleLogger`. */
  logger?: Logger
  /** The site time zone. The cron triggers are read in it unless the config names a zone itself. */
  timeZone?: string
  /** What the preset, the config helpers and the layer's checks found before the boot. Default none. */
  warnings?: readonly HostWarningInput[]
}

/** Whether the server checks step results against their declared output: under `nuxt dev` unless `KESTREL_VALIDATE_OUTPUT` is `"0"`, never in a production build. */
export function validateOutputSetting(dev: boolean, env: Record<string, string | undefined>): boolean {
  return dev && env.KESTREL_VALIDATE_OUTPUT !== '0'
}

const LOGGER_METHODS = ['step', 'info', 'warn', 'error'] as const

function checkedLogger(logger: Logger | undefined): Logger {
  if (logger === undefined) return consoleLogger
  const candidate: unknown = logger
  const record = typeof candidate === 'object' && candidate !== null ? candidate : undefined
  const missing = LOGGER_METHODS.filter((method) => {
    const value: unknown = record === undefined ? undefined : Reflect.get(record, method)
    return method === 'warn' ? value !== undefined && typeof value !== 'function' : typeof value !== 'function'
  })
  if (missing.length > 0)
    throw new Error(
      `kestrel.logger.ts: the default export must be a Logger with the functions step, info and error (and warn, when present); ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} missing or not a function`,
    )
  return logger
}

function cronSettings(
  cron: KestrelConfigInput['cron'],
  siteZone: string | undefined,
): Pick<KestrelConfigInput, 'cron'> {
  if (cron?.timezone !== undefined || siteZone === undefined || !isKnownTimeZone(siteZone)) return {}
  return { cron: { timezone: siteZone } }
}

function withLeftRoutes(found: readonly HostWarningInput[], left: readonly LeftBulkRoute[]): HostWarningInput[] {
  const added = left.map(({ code: check, ...warning }): HostWarningInput => ({ check, ...warning }))
  return [
    ...found,
    ...added.filter(
      (warning) => !found.some((known) => known.check === warning.check && known.pipeline === warning.pipeline),
    ),
  ]
}

function withLayerSchemas<T extends ModuleEntry>(
  entries: readonly T[],
  { bundledSchemas, declaredBounds = {}, isBlockBody = () => false }: LayerBootInputSource,
): T[] {
  return withMarkedBodies(
    withDeclaredBounds(applyBundledSchemas(entries, bundledSchemas), declaredBounds),
    bundledSchemas,
    isBlockBody,
  )
}

/** The `BootInput` a layer project boots with: its config with every schema the build bundled in place of the file it names, with the bounds the project declares for them and the protection of the blocks in its own body schemas, the layer's default for every rate-limit bucket its pipelines check but the config leaves out, the layer's content migrations, the pipelines a `transfer-default` and a `bulk-default` entry derive from the final pipeline list with their event triggers, whether step results are validated against their declared output, the logger, the site time zone for the cron triggers and the warnings found so far, with one for each action the `bulk` feature leaves to the browser. */
export function layerBootInput(source: LayerBootInputSource): Pick<
  BootInput,
  'config' | 'modules' | 'pipelines' | 'validateOutput' | 'logger'
> & {
  warnings: HostWarningInput[]
} {
  const triggers = source.config.triggers ?? []
  const migrated = withLayerMigrations(
    { modules: source.config.modules, definitions: source.modules, pipelines: source.pipelines },
    source.layerMigrations,
  )
  const definitions = listedModules(migrated.definitions, migrated.modules)
  const transfer = withTransferPipelines(
    { modules: migrated.modules, triggers, pipelines: migrated.pipelines },
    definitions,
  )
  const bulk = withBulkPipelines(transfer, declaredStepDescriptions(definitions))
  return {
    config: {
      ...source.config,
      ...cronSettings(source.config.cron, source.timeZone),
      modules: withLayerBuckets(withLayerSchemas(bulk.modules, source), bulk.pipelines),
      ...(bulk.triggers === triggers ? {} : { triggers: [...bulk.triggers] }),
    },
    modules: migrated.definitions,
    pipelines: bulk.pipelines,
    validateOutput: source.validateOutput === true,
    logger: checkedLogger(source.logger),
    warnings: withLeftRoutes(source.warnings ?? [], bulk.left),
  }
}
