import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { createPatternEngine, usePatternEngine } from './usePatternEngine'

const settled = async (): Promise<void> => {
  await Promise.resolve()
  await Promise.resolve()
  await nextTick()
}

describe('usePatternEngine', () => {
  it('asks for nothing while the form has no pattern, and is ready', () => {
    const load = vi.fn(() => Promise.resolve())
    const scope = effectScope()
    const state = scope.run(() => usePatternEngine(() => false, createPatternEngine(load)))

    expect(state?.value).toBe('ready')
    expect(load).not.toHaveBeenCalled()
    scope.stop()
  })

  it('loads once a form has a pattern and is ready only then, for every form', async () => {
    const load = vi.fn(() => Promise.resolve())
    const shared = createPatternEngine(load)
    const needed = ref(false)
    const scope = effectScope()
    const states = scope.run(() => [usePatternEngine(() => needed.value, shared), usePatternEngine(() => true, shared)])

    expect(states?.map((state) => state.value)).toEqual(['ready', 'loading'])
    needed.value = true
    await settled()
    expect(states?.map((state) => state.value)).toEqual(['ready', 'ready'])
    expect(load).toHaveBeenCalledTimes(1)
    scope.stop()
  })

  it('says that the engine failed to load and does not become ready', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const scope = effectScope()
    const state = scope.run(() => usePatternEngine(() => true, createPatternEngine(() => Promise.reject(new Error('offline')))))

    await settled()
    expect(state?.value).toBe('failed')
    expect(error).toHaveBeenCalled()
    error.mockRestore()
    scope.stop()
  })
})
