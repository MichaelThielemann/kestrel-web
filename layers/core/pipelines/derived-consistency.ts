import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { DEFAULT_LIMIT_INPUT_PIXELS } from '@michaelthielemann/kestrel-images-default/impl'
import { isRecord } from './module-config'
import type { PresetSink } from './checkPreset'

type ModuleList = readonly { use: string; config?: unknown }[]

const MEDIA_MODULE = '@michaelthielemann/kestrel-media-default'
const IMAGES_MODULE = '@michaelthielemann/kestrel-images-default'
const CONTENT_MODULE = '@michaelthielemann/kestrel-content-default'
const SITE_MODULE = '@michaelthielemann/kestrel-site-default'
const REPLICATION_MODULE = '@michaelthielemann/kestrel-replication-sqlite'
const REPORT_MODULES = [
  '@michaelthielemann/kestrel-links-default',
  '@michaelthielemann/kestrel-references-default',
] as const

function configOf(modules: ModuleList, use: string): Record<string, unknown> | undefined {
  const entry = modules.find((candidate) => candidate.use === use)
  if (entry === undefined) return undefined
  const config = effectiveModuleConfig(entry)
  return isRecord(config) ? config : {}
}

/**
 * Reports a media-default `maxPixels` above images-default's `limitInputPixels`: an image between the two is stored and then
 * gets no variants. Warns when images-default runs and `maxPixels` is not set at all, which lets such an image through.
 */
export function validatePixelLimits(modules: ModuleList, sink: PresetSink): void {
  const media = configOf(modules, MEDIA_MODULE)
  const images = configOf(modules, IMAGES_MODULE)
  if (media === undefined || images === undefined) return
  const written = images.limitInputPixels
  const limit = typeof written === 'number' ? written : DEFAULT_LIMIT_INPUT_PIXELS
  const maxPixels = media.maxPixels
  if (typeof maxPixels !== 'number') {
    sink.warn({
      code: 'preset/pixel-limit-unset',
      message: `preset: media-default has no maxPixels while images-default decodes up to ${limit} pixels, so an image above that is stored and then gets no variants`,
      hint: `set maxPixels to ${limit}, as presetModuleConfig() does`,
    })
  } else if (maxPixels > limit) {
    sink.report({
      code: 'preset/pixel-limit-differs',
      message: `preset: media-default accepts images up to maxPixels ${maxPixels}, but images-default decodes only up to limitInputPixels ${limit} – an image in between is stored without variants; set maxPixels to at most ${limit} or raise limitInputPixels`,
    })
  }
}

/**
 * Reports a replication-sqlite entry without `siteId`: a replica needs the name of the site it belongs to, or the
 * module refuses to start, and there is no default and no derivation from the site URL or the storage credentials.
 */
export function validateReplicaSiteId(modules: ModuleList, sink: PresetSink): void {
  const config = configOf(modules, REPLICATION_MODULE)
  if (config === undefined || (typeof config.siteId === 'string' && config.siteId !== '')) return
  sink.report({
    code: 'preset/replica-site-id-unset',
    message: `preset: module "${REPLICATION_MODULE}" has no siteId, and the replica refuses to start without the name of the site it belongs to – set replication.siteId, one value per environment (KESTREL_REPLICA_SITE_ID with envReplication())`,
  })
}

/**
 * Warns about a links-default or references-default entry without `reportVerb`: its report lists broken links and
 * references of every collection to a caller who may only manage some of them.
 */
export function validateReportVerb(modules: ModuleList, sink: PresetSink): void {
  for (const use of REPORT_MODULES) {
    const config = configOf(modules, use)
    if (config === undefined || typeof config.reportVerb === 'string') continue
    sink.warn({
      code: 'preset/report-verb-unset',
      message: `preset: module "${use}" has no reportVerb, so its report lists the rows of every collection to anyone who may manage pages`,
      hint: 'set reportVerb: "manage", as presetModuleConfig() does',
    })
  }
}

function conditionsOf(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {}
}

function scalarText(value: unknown): string | undefined {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : undefined
}

export function normalised(condition: unknown): string {
  const scalar = scalarText(condition)
  if (scalar !== undefined) return JSON.stringify({ eq: scalar })
  if (!isRecord(condition) || Object.keys(condition).length !== 1) return JSON.stringify(condition)
  const [operator, operand] = Object.entries(condition)[0] ?? []
  const single = scalarText(operand)
  if ((operator === 'eq' || operator === 'ne') && single !== undefined) return JSON.stringify({ [operator]: single })
  if (operator === 'in' && Array.isArray(operand)) {
    const values = [...new Set(operand.map((value) => scalarText(value) ?? JSON.stringify(value)))].sort()
    return JSON.stringify(values.length === 1 ? { eq: values[0] } : { in: values })
  }
  return JSON.stringify(condition)
}

function sameConditions(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...keys].every((key) => normalised(a[key]) === normalised(b[key]))
}

/**
 * Reports a type whose live condition differs between content-default's `liveWhen` and the `liveWhen` of its site-default
 * route, and warns when site-default has a condition for a type that content-default has none for.
 */
export function validateLiveWhen(modules: ModuleList, sink: PresetSink): void {
  const content = configOf(modules, CONTENT_MODULE)
  const site = configOf(modules, SITE_MODULE)
  const routes = site === undefined ? undefined : site.routes
  if (content === undefined || !isRecord(routes)) return
  const contentLive = conditionsOf(content.liveWhen)
  for (const [type, route] of Object.entries(routes)) {
    const siteConditions = conditionsOf(isRecord(route) ? route.liveWhen : undefined)
    if (Object.keys(siteConditions).length === 0) continue
    const contentConditions = contentLive[type]
    if (contentConditions === undefined) {
      sink.warn({
        code: 'preset/live-when-unset',
        message: `preset: site-default routes "${type}" with liveWhen ${JSON.stringify(siteConditions)}, but content-default has no liveWhen for "${type}", so its reads are not checked against it`,
        hint: `set liveWhen.${type} of content-default to the same condition, as presetModuleConfig() does`,
      })
    } else if (!sameConditions(conditionsOf(contentConditions), siteConditions)) {
      sink.report({
        code: 'preset/live-when-differs',
        message: `preset: content-default liveWhen.${type} ${JSON.stringify(contentConditions)} differs from the liveWhen ${JSON.stringify(siteConditions)} of the site-default route "${type}" – both state when a "${type}" document is live; make them the same`,
      })
    }
  }
}
