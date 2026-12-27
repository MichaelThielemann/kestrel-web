import { describe, expect, it, vi } from 'vitest'
import { createPatternEngine, patternRulesReady, preparePatterns } from './usePatternEngine'
import type { SerializedField } from '#kestrel-admin/types/kestrel'

const plain: SerializedField = { type: 'text', required: false, unique: false }
const ruled: SerializedField = { ...plain, options: { maxLength: 4, rules: [{ pattern: 'a', description: 'a' }] } }
const conditional: SerializedField = { ...plain, condition: { field: 'a', op: { regexp: '^a' } } }

describe('preparePatterns', () => {
  it('asks for nothing while the form has no pattern', () => {
    const load = vi.fn(() => Promise.resolve())

    expect(preparePatterns({ plain }, [], createPatternEngine(load))).toBeNull()
    expect(load).not.toHaveBeenCalled()
  })

  it('loads the engine once, for every form that has a pattern, in a block too', async () => {
    const load = vi.fn(() => Promise.resolve())
    const shared = createPatternEngine(load)

    expect(preparePatterns({ ruled }, [], shared)).toBeNull()
    await patternRulesReady({ ruled }, [], shared)
    expect(patternRulesReady({ ruled }, [], shared)).toBeNull()
    expect(await preparePatterns({}, [{ name: 'hero', fields: { conditional } }], shared)).toBe(false)
    expect(shared.state.value).toBe('ready')
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('holds back a form with a regexp condition when the engine fails to load, not one with a pattern rule', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const shared = createPatternEngine(() => Promise.reject(new Error('offline')))

    expect(preparePatterns({ ruled }, [], shared)).toBeNull()
    expect(
      await preparePatterns({ rows: { ...plain, type: 'repeater', options: { fields: { conditional } } } }, [], shared),
    ).toBe(true)
    expect(shared.state.value).toBe('failed')
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })
})
