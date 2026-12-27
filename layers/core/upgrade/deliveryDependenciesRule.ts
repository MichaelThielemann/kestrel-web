import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import type { Finding, Rule } from '@michaelthielemann/kestrel-upgrade/plugin'
import {
  DELIVERY_MAX_AGE_SECONDS,
  QUEUE_DEFAULT_BACKOFF_SECONDS,
  QUEUE_DEFAULT_MAX_ATTEMPTS,
} from '../pipelines/config'
import { addDependenciesMaxAge } from './edits'
import { docsAnchor, presetOptionsCast } from './ruleHelpers'

const DELIVERY_STATIC_MODULE = '@michaelthielemann/kestrel-delivery-static'
const RENDERER_NUXT_MODULE = '@michaelthielemann/kestrel-renderer-nuxt'
const RULE = 'preset/delivery-dependencies'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function configOf(
  entry: { config?: unknown; defaults?: { from: string; values: Record<string, unknown> } } | undefined,
): Record<string, unknown> | undefined {
  const effective = entry === undefined ? undefined : effectiveModuleConfig(entry)
  return isRecord(effective) ? effective : undefined
}

/**
 * A `dependencies` object on `kestrel-delivery-static` without `maxAgeSeconds`. `presetModuleConfig()` sets that
 * key, and an object of the project's own replaces the preset's as a whole, so the pages whose render read
 * something that was not tracked are not re-rendered until they are saved again or the next deploy. An explicit
 * value, `null` included, is the project's choice. The fix adds the key to a literal entry in `kestrel.config.ts`;
 * an entry `presetModuleConfig()` builds through `overrides` is manual.
 */
export const deliveryDependenciesRule: Rule = {
  id: RULE,
  since: '4.0.0',
  check(ctx) {
    const cast = presetOptionsCast(ctx)
    if (cast === undefined) return []
    const modules = cast.modules ?? []
    const entry = modules.find((m) => m.use === DELIVERY_STATIC_MODULE)
    if (entry === undefined || !modules.some((m) => m.use === RENDERER_NUXT_MODULE)) return []
    const dependencies = configOf(entry)?.dependencies
    if (!isRecord(dependencies) || Array.isArray(dependencies) || 'maxAgeSeconds' in dependencies) return []
    const where = { module: DELIVERY_STATIC_MODULE, file: ctx.project.configFile }
    const message = `${DELIVERY_STATIC_MODULE} sets dependencies without maxAgeSeconds, so a page whose render read something that was not tracked is not re-rendered until it is saved again or the next deploy`
    const source = ctx.readFile(ctx.project.configFile)
    const edit =
      source === undefined
        ? undefined
        : addDependenciesMaxAge(ctx.project.configFile, source, DELIVERY_STATIC_MODULE, DELIVERY_MAX_AGE_SECONDS)
    const base = {
      id: RULE,
      rule: RULE,
      severity: 'warning',
      tier: 'source',
      where,
      message,
      docs: docsAnchor('preset-delivery-dependencies'),
    } as const
    const finding: Finding =
      edit === undefined
        ? {
            ...base,
            suggestion: `add maxAgeSeconds: ${DELIVERY_MAX_AGE_SECONDS} to your dependencies object of ${DELIVERY_STATIC_MODULE}, in the overrides of presetModuleConfig() when that call builds the entry; maxAgeSeconds: null keeps the safety net off`,
            fix: { kind: 'manual' },
          }
        : {
            ...base,
            suggestion: `adds maxAgeSeconds: ${DELIVERY_MAX_AGE_SECONDS} to the dependencies of ${DELIVERY_STATIC_MODULE}, so each live page is re-rendered once a day; set maxAgeSeconds: null instead to keep it off`,
            fix: { kind: 'auto', edits: [edit] },
          }
    return [finding]
  },
}

/**
 * The `dependencies` property `presetModuleConfig()` gives `kestrel-delivery-static` for `render`: with
 * `"events"`, also the queue's own `maxAttempts` and `backoffSeconds` (its defaults when `queueConfig` names
 * none), so a failed re-render is retried on the schedule the queue reports.
 */
export function renderDependenciesText(render: 'events' | 'background', queueConfig?: Record<string, unknown>): string {
  if (render === 'background')
    return `dependencies: { render: "background", rendererReadsDocument: true, maxAgeSeconds: ${DELIVERY_MAX_AGE_SECONDS} }`
  const maxAttempts =
    typeof queueConfig?.maxAttempts === 'number' ? queueConfig.maxAttempts : QUEUE_DEFAULT_MAX_ATTEMPTS
  const backoff = Array.isArray(queueConfig?.backoffSeconds)
    ? queueConfig.backoffSeconds
    : QUEUE_DEFAULT_BACKOFF_SECONDS
  return `dependencies: { render: "events", rendererReadsDocument: true, maxAgeSeconds: ${DELIVERY_MAX_AGE_SECONDS}, maxAttempts: ${maxAttempts}, backoffSeconds: [${backoff.map(String).join(', ')}] }`
}
