import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { DEFAULT_FETCH_TIMEOUT_MS } from '@michaelthielemann/kestrel-renderer-nuxt'
import type { Rule } from '@michaelthielemann/kestrel-upgrade/plugin'
import { docsAnchor } from './ruleHelpers'

const DELIVERY_STATIC_MODULE = '@michaelthielemann/kestrel-delivery-static'
const RENDERER_NUXT_MODULE = '@michaelthielemann/kestrel-renderer-nuxt'
const RULE = 'preset/renderer-fetch-timeout'

type Entry = { use: string; config?: unknown; defaults?: { from: string; values: Record<string, unknown> } }

function valueAt(entry: Entry | undefined, ...path: string[]): unknown {
  let value: unknown = entry === undefined ? undefined : effectiveModuleConfig(entry)
  for (const key of path) value = typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined
  return value
}

/**
 * A `kestrel-delivery-static` entry whose `dependencies.renderTimeoutSeconds` reaches the default `fetchTimeoutMs`
 * of `kestrel-renderer-nuxt` while the renderer entry sets none: the renderer then gives up on a fetch the delivery
 * module still waits for, and the render ends with `TRANSIENT`.
 */
export const rendererFetchTimeoutRule: Rule = {
  id: RULE,
  since: '4.0.0',
  check(ctx) {
    const modules: readonly Entry[] = ctx.project.input.config.modules
    const renderer = modules.find((entry) => entry.use === RENDERER_NUXT_MODULE)
    if (renderer === undefined || valueAt(renderer, 'fetchTimeoutMs') !== undefined) return []
    const seconds = valueAt(
      modules.find((entry) => entry.use === DELIVERY_STATIC_MODULE),
      'dependencies',
      'renderTimeoutSeconds',
    )
    if (typeof seconds !== 'number' || seconds * 1000 < DEFAULT_FETCH_TIMEOUT_MS) return []
    const suggested = seconds * 1000 + 5000
    return [
      {
        id: RULE,
        rule: RULE,
        severity: 'warning',
        tier: 'source',
        where: { module: RENDERER_NUXT_MODULE, file: ctx.project.configFile },
        message: `${DELIVERY_STATIC_MODULE} waits ${seconds} s for a render, but ${RENDERER_NUXT_MODULE} gives up on a fetch after its default fetchTimeoutMs of ${DEFAULT_FETCH_TIMEOUT_MS} ms, so a render that takes longer ends with TRANSIENT`,
        suggestion: `set fetchTimeoutMs: ${suggested} on ${RENDERER_NUXT_MODULE}, through the overrides of presetModuleConfig() when that call builds the entry`,
        fix: { kind: 'manual' },
        docs: docsAnchor('preset-renderer-fetch-timeout'),
      },
    ]
  },
}
