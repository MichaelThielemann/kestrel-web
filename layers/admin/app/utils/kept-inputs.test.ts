import { describe, expect, it, vi } from 'vitest'
import { keptInputs } from './kept-inputs'
import type { EditorFormContext } from './editor-form-context'

function setup() {
  const shown = new Set(['blocks:b2/data'])
  const markInvalid = vi.fn<EditorFormContext['markInvalid']>()
  return { shown, markInvalid, inputs: keptInputs({ markInvalid, shown: (_key, path) => shown.has(path) }) }
}

const broken = {
  key: 'blocks:b2',
  label: 'Data',
  message: 'not JSON',
  draft: '{ "a": ',
  text: '{ "a": ',
  stamp: 'null',
}

describe('keptInputs', () => {
  it('counts a kept input as held until its field takes it back, which works once', () => {
    const { markInvalid, inputs } = setup()
    inputs.keep('blocks:b2/data', broken)
    const [key, token, invalid, label, message] = markInvalid.mock.calls[0] ?? []
    expect([key, invalid, label, message]).toEqual(['blocks:b2', true, 'Data', 'not JSON'])
    expect(inputs.texts()).toEqual([{ label: 'Data', text: '{ "a": ' }])

    expect(inputs.take('blocks:b2/data', 'null')).toBe('{ "a": ')
    expect(markInvalid).toHaveBeenLastCalledWith('blocks:b2', token, false)
    expect(inputs.texts()).toEqual([])
    expect(inputs.take('blocks:b2/data', 'null')).toBeUndefined()
  })

  it('gives nothing back to a field whose value was replaced meanwhile', () => {
    const { inputs } = setup()
    inputs.keep('blocks:b2/data', broken)

    expect(inputs.take('blocks:b2/data', '{"a":2}')).toBeUndefined()
    expect(inputs.texts()).toEqual([])
  })

  it.each([
    [
      'its field is no longer part of the entry',
      (shown: Set<string>, _inputs: ReturnType<typeof keptInputs>) => {
        shown.clear()
        _inputs.prune()
      },
    ],
    ['the changes are discarded', (_shown: Set<string>, inputs: ReturnType<typeof keptInputs>) => inputs.clear()],
  ])('drops the input once %s', (_case, drop) => {
    const { shown, markInvalid, inputs } = setup()
    inputs.keep('blocks:b2/data', broken)
    inputs.prune()
    expect(inputs.texts()).toHaveLength(1)

    drop(shown, inputs)

    expect(inputs.texts()).toEqual([])
    expect(markInvalid).toHaveBeenLastCalledWith('blocks:b2', expect.any(Symbol), false)
  })

  it('names what the fields on screen hold, as long as they hold it', () => {
    const { inputs } = setup()
    const token = Symbol('field')
    let typed = '25:'
    inputs.note(token, { label: 'Doors', text: () => typed })
    typed = '25:99'
    expect(inputs.texts()).toEqual([{ label: 'Doors', text: '25:99' }])

    inputs.note(token, null)
    expect(inputs.texts()).toEqual([])
  })
})

describe('kept input a save goes through with', () => {
  it('is kept and handed back without refusing the save', () => {
    const { markInvalid, inputs } = setup()
    inputs.keep('blocks:b2/data', { ...broken, passes: true })
    expect(markInvalid.mock.calls.filter(([, , invalid]) => invalid)).toEqual([])
    expect(inputs.texts()).toEqual([{ label: 'Data', text: '{ "a": ' }])
    expect(inputs.take('blocks:b2/data', 'null')).toBe('{ "a": ')
  })
})
