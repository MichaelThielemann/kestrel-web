import { readonly, shallowRef } from 'vue'
import { formUsesPatterns, formUsesRegexpConditions } from '#kestrel-core/pattern-use'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { ruleMatcher } from '../utils/rule-matcher'

export type PatternEngineState = 'loading' | 'ready' | 'failed'

/** The pattern engine as a part of the bundle of its own: `load` asks for it once, `state` says where that stands. */
export function createPatternEngine(load: () => Promise<unknown>) {
  const state = shallowRef<PatternEngineState>('loading')
  let pending: Promise<void> | undefined
  const ensure = (): Promise<void> => {
    pending ??= load().then(
      () => {
        state.value = 'ready'
      },
      (error: unknown) => {
        console.error('[kestrel] the pattern engine could not be loaded', error)
        state.value = 'failed'
      },
    )
    return pending
  }
  return { state: readonly(state), ensure }
}

const engine = createPatternEngine(() =>
  import('#kestrel-core/condition-engine').then((loaded) => {
    ruleMatcher.value = loaded.matchesPattern
  }),
)

/**
 * Loads the pattern engine where these fields and blocks judge a pattern; `null` where nothing has to wait for it. A
 * `regexp` condition is waited for: the promise resolves with `true` where the engine failed to load, and a form must
 * not be shown or saved then. A pattern rule alone only starts the load; see {@link patternRulesReady}.
 */
export function preparePatterns(
  fields: Record<string, SerializedField>,
  blocks: readonly SerializedBlock[],
  shared: ReturnType<typeof createPatternEngine> = engine,
): Promise<boolean> | null {
  if (!formUsesPatterns(fields, blocks)) return null
  const loading = shared.ensure()
  if (!formUsesRegexpConditions(fields, blocks)) return null
  return loading.then(() => shared.state.value === 'failed')
}

/**
 * Resolves once the engine is there or has failed to load, for a form with a pattern; `null` where there is nothing to
 * wait for. A save waits for it, so that no rule goes unjudged only because the save was fast.
 */
export function patternRulesReady(
  fields: Record<string, SerializedField>,
  blocks: readonly SerializedBlock[],
  shared: ReturnType<typeof createPatternEngine> = engine,
): Promise<void> | null {
  return shared.state.value === 'loading' && formUsesPatterns(fields, blocks) ? shared.ensure() : null
}
