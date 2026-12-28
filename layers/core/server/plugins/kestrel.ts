import { localStartRequested, writeBootReport, type HostWarningInput, type Kestrel } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { setNuxtRenderer } from '@michaelthielemann/kestrel-renderer-nuxt'
import buildAssets from '#kestrel/build-assets'
import bundledSchemas from '#kestrel/schemas'
import { pipelines } from '#kestrel/consumer-pipelines'
import { imageSizes } from '#kestrel/image-sizes'
import modules from '#kestrel/consumer-modules'
import logger from '#kestrel/consumer-logger'
import { migrationFiles } from '#kestrel/migration-files'
import config from '~~/kestrel.config'
import fieldTypes from '#kestrel/field-types'
import collectionData from '#kestrel/consumer-data'
import collectionsUi from '~~/shared/collections-ui'
import { contentTypes, homeSlug, locales, prefixPrimary } from '~~/shared/model'
import { isCheckedBody } from '../../body-schema'
import { collectionImageSizeProblems } from '../../collection-image-sizes'
import { collectionLayoutProblems } from '../../collections-ui'
import { shippedFieldBounds } from '../../field-bounds'
import { collectionZoneFieldProblems } from '../../field-types'
import { collectedHostWarnings } from '../../config/host-warnings'
import { unjudgedPipelineWarnings } from '../../pipelines/live-writes'
import { bootedPageFallbackProblems } from '../../pipelines/page-fallback'
import { siteDataOf, siteDataProblem } from '../utils/site-data'
import { siteModelProblem } from '../utils/site-model'
import { inlineTypesFor } from '../utils/inline-types'
import { assertBufferedBodyRoom, bodyLimits, type BodyLimits } from '../utils/body-limits'
import { uploadLimits } from '../utils/limits'
import { layerBootInput, validateOutputSetting } from '../utils/boot-input'
import { assertMediaPaths } from '../utils/media-paths'
import { kestrelHandlers, type KestrelHandlers } from '../utils/kestrel-handlers'
import { projectStatusFilter } from '../utils/status-filter'
import { projectLinkCheckFailure } from '../utils/link-checks'
import { dateRangeSchemaFailure } from '../utils/date-range-checks'
import { bootWithAdminBootstrapCheck } from '../utils/admin-bootstrap'
import { withFieldGrantHint } from '../utils/field-grant-hint'
import { withPipelineEntryHint } from '../utils/pipeline-entry-hint'
import { reportBootFailure, stopAfterFailedBoot, type KestrelState, type KestrelStatus } from '../utils/boot-failure'
import { endsAnswer, markPageRenders, reportPageFailure } from '../utils/page-failure'
import { rendererTarget } from '../utils/renderer-target'
import { checkDeliveryBuild, siteUrlMismatch } from '../utils/build-check'
import { migrationsNotWired } from '../utils/migrations-wiring'
import { layerMigrationsMode, withLayerMigrationHint } from '../utils/layer-migrations'
import { layerMigrationPlan, layerMigrations } from '../../layer-migrations'
import { isKnownTimeZone, timeZoneSetting } from '../../time-zone'
import { warnAboutStoredBodies } from '../utils/stored-bodies'
import { storedPositions } from '../utils/stored-positions'
import type { ProbeDetailsAccess } from '../utils/probe-details'
import { accessLists, probeDetailsSetting } from './access'

const PAGES_BODY_SCHEMA = 'pages.body'
const IMAGES_REGISTER_PIPELINE = 'registerImageSizesBoot'
const CONTENT_LIST_STEP = 'content.list'

export type { KestrelState, KestrelStatus }

function assertPipelineReads(kestrel: Kestrel): void {
  const httpPipelines = kestrel.describe().triggers.http.map((trigger) => trigger.pipeline)
  const { failure, warning } = projectStatusFilter(
    modules,
    config.modules,
    kestrel.steps.owner(CONTENT_LIST_STEP),
    collectionsUi,
    pipelines,
    httpPipelines,
  )
  if (failure !== undefined) throw new Error(failure)
  if (warning !== undefined) logger.warn?.(warning)
  const fallbacks = bootedPageFallbackProblems(pipelines, httpPipelines, contentTypes)
  if (fallbacks.length > 0)
    throw new Error(fallbacks.map(({ code, message, hint }) => `${code}: ${message}; fix: ${hint}`).join('\n'))
  const links = projectLinkCheckFailure(
    modules,
    config.modules,
    kestrel.steps.owner(CONTENT_LIST_STEP),
    collectionsUi,
    pipelines,
  )
  if (links !== undefined) throw new Error(links)
  const dateRanges = dateRangeSchemaFailure(config.modules, () => contentTypes, fieldTypes, collectionsUi)
  if (dateRanges !== undefined) throw new Error(dateRanges)
}

async function registerImageSizes(kestrel: Kestrel): Promise<void> {
  if (imageSizes.length === 0) return
  if (!pipelines.some((pipeline) => pipeline.name === IMAGES_REGISTER_PIPELINE)) return
  const run = await kestrel.run(IMAGES_REGISTER_PIPELINE, {
    trigger: { kind: 'event', name: 'boot' },
    payload: { sizes: imageSizes },
  })
  if (run.status >= 400)
    logger.error('images: the declared sizes could not be registered', { status: run.status, reason: run.error ?? '' })
}

function siteZoneForMigrations(): string {
  const name = timeZoneSetting(useRuntimeConfig().public.kestrelTimeZone)
  if (isKnownTimeZone(name)) return name
  throw new Error(
    'migration of the stored times of day: public.kestrelTimeZone (NUXT_PUBLIC_KESTREL_TIME_ZONE) must name the site time zone, an IANA name such as "Europe/Berlin", the zone the numbers stored in the time props were entered in',
  )
}

function projectLayerMigrations(): {
  migrations: ReturnType<typeof layerMigrations>
  mode: ReturnType<typeof layerMigrationsMode>
} {
  const schemas = bundledSchemas.schemas
  const plan = layerMigrationPlan(
    { types: contentTypes, locales },
    collectionsUi,
    schemas[PAGES_BODY_SCHEMA],
    (collection) => collection !== 'pages' && `${collection}.body` in schemas,
  )
  return {
    migrations: layerMigrations(plan, siteZoneForMigrations),
    mode: layerMigrationsMode(process.env, import.meta.dev),
  }
}

function foundBeforeBoot(): HostWarningInput[] {
  const siteData = siteDataProblem(config.modules, siteDataOf(collectionData)).warning
  const mismatch = siteUrlMismatch(config.modules, runningSiteUrl)
  return [
    ...collectedHostWarnings(),
    ...(siteData === undefined ? [] : [{ check: 'site-data', ...siteData }]),
    ...unjudgedPipelineWarnings(pipelines, { collections: contentTypes, collectionsUi, modules: config.modules }).map(
      ({ code: check, ...warning }) => ({ check, ...warning }),
    ),
    ...(mismatch === undefined ? [] : [{ check: 'site-url-mismatch', ...mismatch }]),
  ]
}

function foundByFailedStart(): HostWarningInput[] {
  try {
    return foundBeforeBoot()
  } catch {
    return collectedHostWarnings()
  }
}

let instance: Promise<Kestrel> | undefined
let runningBuild: string | undefined
let runningSiteUrl: string | undefined
let runningBodyLimits: BodyLimits = {}
let state: KestrelState = 'booting'
let bootError: string | undefined

export function getKestrelState(): KestrelStatus {
  return bootError === undefined ? { state } : { state, error: bootError }
}

function recordBootFailure(err: unknown): void {
  state = 'failed'
  bootError = reportBootFailure(err, { logger, dev: import.meta.dev, exit: (code) => process.exit(code) })
}

/** What `/api/health` and `/api/ready` decide the details of their answers by. */
export function probeDetailsAccess(): ProbeDetailsAccess {
  const lists = accessLists()
  return {
    details: probeDetailsSetting(),
    admin: lists.admin,
    resolve: lists.resolve,
    kestrel: () => (state === 'ready' ? getKestrel() : Promise.resolve(undefined)),
  }
}

export function getKestrel(): Promise<Kestrel> {
  instance ??= (async () => {
    let kestrel: Kestrel | undefined
    let booted = false
    let layer: ReturnType<typeof projectLayerMigrations> | undefined
    try {
      const siteProblem = siteModelProblem(config.modules, { prefixPrimary, homeSlug })
      if (siteProblem !== undefined) throw new Error(siteProblem)
      const siteData = siteDataProblem(config.modules, siteDataOf(collectionData))
      if (siteData.failure !== undefined) throw new Error(siteData.failure)
      const unwired = migrationsNotWired(config.modules, migrationFiles)
      if (unwired !== undefined) throw new Error(unwired)
      const layoutProblems = collectionLayoutProblems(contentTypes, collectionsUi)
      if (layoutProblems.length > 0) throw new Error(layoutProblems.join('\n'))
      const zoneProblems = collectionZoneFieldProblems(contentTypes, fieldTypes, collectionsUi)
      if (zoneProblems.length > 0)
        throw new Error(zoneProblems.map((problem) => `${problem.code}: ${problem.message}`).join('\n'))
      const sizeProblems = collectionImageSizeProblems(collectionsUi, new Set(imageSizes.map((size) => size.name)))
      if (sizeProblems.length > 0) throw new Error(sizeProblems.join('\n'))
      layer = projectLayerMigrations()
      const input = {
        ...layerBootInput({
          config,
          modules,
          pipelines,
          bundledSchemas,
          declaredBounds: shippedFieldBounds(contentTypes, collectionsUi),
          isBlockBody: (key) => isCheckedBody(key, contentTypes, collectionsUi),
          validateOutput: validateOutputSetting(import.meta.dev, process.env),
          layerMigrations: layer,
          logger,
          timeZone: timeZoneSetting(useRuntimeConfig().public.kestrelTimeZone),
          warnings: foundBeforeBoot(),
        }),
        localStart: localStartRequested(),
      }
      booted = true
      kestrel = await bootWithAdminBootstrapCheck(input)
      writeBootReport(kestrel)
      assertPipelineReads(kestrel)
      assertMediaPaths(kestrel, modules, config.modules)
      assertBufferedBodyRoom(runningBodyLimits, uploadLimits(kestrel, modules, config.modules).maxBodyBytes)
      await kestrel.start()
      await registerImageSizes(kestrel)
      await checkDeliveryBuild(kestrel, {
        build: runningBuild,
        siteUrl: runningSiteUrl,
        dev: import.meta.dev,
        pipelines,
        logger,
      })
      void warnAboutStoredBodies(kestrel, { types: contentTypes, locales, logger })
      state = 'ready'
      return kestrel
    } catch (err) {
      const hinted = withLayerMigrationHint(withPipelineEntryHint(withFieldGrantHint(err)), layer)
      if (kestrel !== undefined) await stopAfterFailedBoot(kestrel, logger)
      if (!booted) for (const { message, ...context } of foundByFailedStart()) logger.warn?.(message, context)
      recordBootFailure(hinted)
      throw hinted
    }
  })()
  return instance
}

const NITRO_DEFAULT_SHUTDOWN_TIMEOUT_MS = 30000

function stopOptions(): { timeoutMs: number } | undefined {
  if (config.shutdownTimeoutMs !== undefined) return undefined
  const parsed = Number.parseInt(process.env.NITRO_SHUTDOWN_TIMEOUT || '', 10)
  const nitroWindow = parsed > 0 ? parsed : NITRO_DEFAULT_SHUTDOWN_TIMEOUT_MS
  return { timeoutMs: Math.floor(nitroWindow / 2) }
}

export default defineNitroPlugin((nitro) => {
  const runtime = useRuntimeConfig()
  const app = runtime.app
  runningBodyLimits = bodyLimits(runtime.kestrel.limits)
  runningBuild = app.buildId
  runningSiteUrl = runtime.public.siteUrl
  setNuxtRenderer(
    rendererTarget(nitro, app, buildAssets, import.meta.dev, async (document, ids) =>
      storedPositions(await getKestrel(), { types: contentTypes, locales }, document, ids),
    ),
  )
  if (!import.meta.dev) markPageRenders(nitro.hooks)
  nitro.hooks.hook('error', (error, { event, tags }) => {
    if (event !== undefined && endsAnswer(tags)) reportPageFailure(error, event)
  })

  const handlers = kestrelHandlers(getKestrel(), {
    logger,
    policy: () => accessLists().policy,
    baseURL: () => useRuntimeConfig().app.baseURL,
    inlineTypes: (kestrel) => inlineTypesFor(kestrel, modules),
    maxBodyBytes: (kestrel) => uploadLimits(kestrel, modules, config.modules).maxBodyBytes,
    bodyLimits: () => runningBodyLimits,
    onBootFailure: (err) => {
      if (getKestrelState().state !== 'failed') recordBootFailure(err)
    },
    status: getKestrelState,
    details: probeDetailsSetting,
  })
  Object.assign(boundaryCast<KestrelHandlers>(nitro, 'host'), handlers)

  nitro.hooks.hook('close', async () => {
    if (getKestrelState().state === 'failed') return
    try {
      await (await getKestrel()).stop(stopOptions())
    } catch (err) {
      logger.error('kestrel failed to stop', { reason: err instanceof Error ? err.message : String(err) })
    }
  })
})
