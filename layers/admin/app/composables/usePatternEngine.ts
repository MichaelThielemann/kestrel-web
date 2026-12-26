import { computed, readonly, shallowRef, watchEffect } from 'vue'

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

const engine = createPatternEngine(() => import('#kestrel-core/condition-engine'))

/**
 * Whether the fields of a form can be judged: `ready` at once where `needed` says the form has no pattern, and
 * otherwise only once the engine is there. A form shows its fields and saves at `ready` alone.
 */
export function usePatternEngine(needed: () => boolean, shared: ReturnType<typeof createPatternEngine> = engine) {
  watchEffect(() => {
    if (needed()) void shared.ensure()
  })
  return computed<PatternEngineState>(() => (needed() ? shared.state.value : 'ready'))
}
