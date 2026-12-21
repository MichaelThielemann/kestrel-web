import { describe, expect, it } from 'vitest'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { entryLimits, limitState } from './entry-limits'

const field = (type: string, options: Record<string, unknown>) => boundaryCast<FieldDef>({ type, required: false, unique: false, options }, 'json')

describe('entryLimits', () => {
  it('reads the minimum and the maximum of a repeater', () => {
    expect(entryLimits(field('repeater', { fields: {}, min: 1, max: 4 }))).toEqual({ min: 1, max: 4 })
  })

  it('reads the maximum of a media field that takes several files, and nothing for a single file', () => {
    expect(entryLimits(field('media', { multiple: true, max: 3 }))).toEqual({ max: 3 })
    expect(entryLimits(field('media', { max: 3 }))).toEqual({})
  })

  it('reads the maximum of a choice field that takes several choices, and nothing for a single choice', () => {
    expect(entryLimits(field('choice', { choices: [], multiple: true, max: 2 }))).toEqual({ max: 2 })
    expect(entryLimits(field('choice', { choices: [], max: 2 }))).toEqual({})
  })

  it('ignores a value that is no positive whole number', () => {
    expect(entryLimits(field('repeater', { fields: {}, min: 0, max: -1 }))).toEqual({ min: undefined, max: undefined })
    expect(entryLimits(field('media', { multiple: true, max: 2.5 }))).toEqual({ max: undefined })
  })

  it('knows no limit for other field types', () => {
    expect(entryLimits(field('text', { max: 3 }))).toEqual({})
  })
})

describe('limitState', () => {
  it('tells a full list from one above its limit', () => {
    expect(limitState(2, 3)).toEqual({ full: false, over: false })
    expect(limitState(3, 3)).toEqual({ full: true, over: false })
    expect(limitState(4, 3)).toEqual({ full: false, over: true })
    expect(limitState(9, undefined)).toEqual({ full: false, over: false })
  })
})
