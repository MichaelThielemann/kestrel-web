import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import type { TriggerConfig } from '@michaelthielemann/kestrel/defineConfig'
import type { PresetStep } from '../../module-registry'
import { customFieldChecks, DEFAULT_COLLECTIONS, htmlSanitizeSteps } from '../collections'
import type { PresetContext, PresetModuleEntry } from '../base'
import { ATOMIC_END } from '../compose'
import type { PresetEntry } from '../compose'
import type { FeatureModule } from '../index'
import { mountedCollections, pageRules, PATH_PIPELINES, PATHS_MOVED_EVENT } from '../paths'

export const REDIRECTS_PIPELINES = { get: 'getRedirects', set: 'setRedirects' } as const
/** The pipeline that answers which editor rule redirects a path, for the rules as the editor holds them. */
export const REDIRECTS_MATCH_PIPELINE = 'matchRedirects'
/** Emitted after `setRedirects` saved the rules, when the `audit` feature records changes or the `delivery` feature is enabled. */
export const REDIRECTS_UPDATED_EVENT = 'redirects.updated'
/** Emitted after `removeAutoRedirect` removed an automatic redirect, when the `audit` feature records changes or the `delivery` feature is enabled. */
export const REDIRECTS_AUTO_REMOVED_EVENT = 'redirects.autoRemoved'
/** Raised by `redirects-default` when `pathsMovedRedirects` asks for an export of redirects.json; `refreshRedirects` listens. */
export const REDIRECTS_STALE_EVENT = 'redirects.stale'
/**
 * Emitted by `refreshRedirects` when the automatic redirects changed, when the `delivery` feature is enabled, and
 * before the export: a run that ends in between raises it again, while after the export nothing would.
 */
export const REDIRECTS_AUTO_RECORDED_EVENT = 'redirects.autoRecorded'
/**
 * Composed with the `delivery` feature: after a change of the redirects it marks every page an editor rule now covers,
 * and every page withheld as redirected, for a re-render. Only events of pipelines that change redirects may trigger
 * it: an event a render or an index export raises would make it run for ever.
 */
export const REDIRECTS_REQUEUE_PIPELINE = 'requeueRedirectCoverage'

/** Raised by `delivery-static` once renders changed at which address a page is delivered; `refreshRedirects` listens while the redirects wait for the delivery. */
export const DELIVERED_PATHS_EVENT = 'delivery.pathsChanged'

const REDIRECTS_MODULE = '@michaelthielemann/kestrel-redirects-default'

/** Whether `redirects-default` in a module list publishes an automatic redirect only once its page is delivered: its `waitForDelivery`, off by default. */
export function redirectsWait(modules: readonly PresetModuleEntry[] | undefined): boolean {
  const entry = modules?.find((candidate) => candidate.use === REDIRECTS_MODULE)
  const config = entry === undefined ? undefined : effectiveModuleConfig(entry)
  return typeof config === 'object' && config !== null && Reflect.get(config, 'waitForDelivery') === true
}

function automaticRedirects(
  routed: boolean,
  audited: boolean,
  delivered: boolean,
  asking: readonly PresetStep[],
): { pipelines: Record<string, PresetEntry<PresetStep>[]>; triggers: TriggerConfig[] } {
  if (!routed) return { pipelines: {}, triggers: [] }
  return {
    pipelines: {
      [PATH_PIPELINES.movedRedirects]: ['redirects.recordMoves', 'redirects.requestRefresh'],
      [PATH_PIPELINES.refreshRedirects]: [
        ...asking,
        'redirects.skipCurrent',
        ...(delivered ? [`events.emit:${REDIRECTS_AUTO_RECORDED_EVENT}` as const] : []),
        'redirects.export',
      ],
      [PATH_PIPELINES.listAutoRedirects]: [
        'authn.requireUser',
        'authz.require:redirects.read',
        ...asking,
        'redirects.listAuto',
      ],
      [PATH_PIPELINES.removeAutoRedirect]: [
        'authn.requireUser',
        'authz.require:redirects.write',
        'redirects.removeAuto',
        ...asking,
        'redirects.export',
        ...(audited || delivered ? [`events.emit:${REDIRECTS_AUTO_REMOVED_EVENT}` as const] : []),
      ],
    },
    triggers: [
      { http: 'GET /admin/redirects/auto', pipeline: PATH_PIPELINES.listAutoRedirects },
      { http: 'DELETE /admin/redirects/auto/*path', pipeline: PATH_PIPELINES.removeAutoRedirect },
      { event: PATHS_MOVED_EVENT, pipeline: PATH_PIPELINES.movedRedirects },
      { event: REDIRECTS_STALE_EVENT, pipeline: PATH_PIPELINES.refreshRedirects },
      ...(asking.length === 0 ? [] : [{ event: DELIVERED_PATHS_EVENT, pipeline: PATH_PIPELINES.refreshRedirects }]),
    ],
  }
}

function requeue(): { pipelines: Record<string, PresetEntry<PresetStep>[]>; triggers: TriggerConfig[] } {
  const events = [REDIRECTS_UPDATED_EVENT, REDIRECTS_AUTO_RECORDED_EVENT, REDIRECTS_AUTO_REMOVED_EVENT]
  return {
    pipelines: {
      [REDIRECTS_REQUEUE_PIPELINE]: [
        'delivery.markWithheld:redirected',
        'delivery.servedPaths',
        'redirects.coveredPaths',
        'delivery.markPaths',
      ],
    },
    triggers: events.map((event) => ({ event, pipeline: REDIRECTS_REQUEUE_PIPELINE })),
  }
}

export default function redirects({
  homeSlug,
  customFields,
  htmlFields,
  collections,
  collectionsUi,
  auditChanges,
  deliveryEnabled,
  modules,
}: PresetContext): FeatureModule {
  const models = collections ?? DEFAULT_COLLECTIONS
  const delivered = deliveryEnabled === true
  const asking: PresetStep[] = delivered && redirectsWait(modules) ? ['delivery.deliveredPaths'] : []
  const automatic = automaticRedirects('pages' in models, auditChanges === true, delivered, asking)
  const requeued = delivered ? requeue() : { pipelines: {}, triggers: [] }
  const resolveStep = mountedCollections(models).length > 0 ? 'site.route' : 'site.resolve'
  return {
    modules: [REDIRECTS_MODULE],
    pipelines: {
      [REDIRECTS_PIPELINES.get]: ['authn.identifyUser', 'authz.require:redirects.read', 'content.get:redirects'],
      [REDIRECTS_PIPELINES.set]: [
        'authn.requireUser',
        'authz.require:redirects.write',
        'validate.check:redirects.rules',
        ...htmlSanitizeSteps(htmlFields?.redirects),
        ...customFieldChecks('redirects', customFields?.redirects, htmlFields?.redirects),
        'redirects.validate',
        { atomic: ['content.set:redirects'] },
        ...asking,
        'redirects.export',
        ...(auditChanges === true || delivered ? [`events.emit:${REDIRECTS_UPDATED_EVENT}` as const] : []),
      ],
      renderRedirects: [...asking, 'redirects.render'],
      [REDIRECTS_MATCH_PIPELINE]: ['authn.requireUser', 'authz.require:redirects.read', 'redirects.match'],
      ...automatic.pipelines,
      ...requeued.pipelines,
    },
    triggers: [
      { http: 'POST /admin/redirects/match', pipeline: REDIRECTS_MATCH_PIPELINE },
      ...automatic.triggers,
      ...requeued.triggers,
    ],
    patches: [
      {
        pipeline: REDIRECTS_PIPELINES.set,
        steps: ['references.index:redirects'],
        when: 'references',
        at: 'before',
        anchor: ATOMIC_END,
      },
      {
        pipeline: 'resolvePage',
        steps: ['redirects.lookup'],
        at: 'before',
        anchor: `${resolveStep}:pages?${pageRules(homeSlug, models, collectionsUi)}`,
      },
      { pipeline: 'publishAllPages', steps: [...asking, 'redirects.export'], when: 'delivery', at: 'end' },
    ],
  }
}
