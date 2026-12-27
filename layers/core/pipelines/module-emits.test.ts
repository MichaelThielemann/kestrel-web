import { describe, expect, it } from 'vitest'
import { moduleRegistry } from '../module-registry'
import { MODULE_EMITS } from './checkPreset'

describe('the events the preset check takes modules to raise', () => {
  it('are the ones the standard modules declare in their emits', () => {
    const declared = Object.fromEntries(
      Object.entries(moduleRegistry).flatMap(([use, module]) => {
        const emits = 'emits' in module ? module.emits : undefined
        return emits === undefined || emits.length === 0 ? [] : [[use, [...emits].sort()]]
      }),
    )
    expect(Object.fromEntries(Object.entries(MODULE_EMITS).map(([use, events]) => [use, [...events].sort()]))).toEqual(
      declared,
    )
  })
})
