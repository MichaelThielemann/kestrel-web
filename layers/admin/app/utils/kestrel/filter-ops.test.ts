import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { fieldFilterKind } from './filter-ops'

const datetime = (options?: Record<string, unknown>) =>
  boundaryCast<SerializedField>({ type: 'datetime', required: false, unique: false, options }, 'json')

describe('fieldFilterKind for a datetime field', () => {
  it('offers the datetime filter', () => {
    expect(fieldFilterKind(datetime({ precision: 'date' }))).toBe('datetime')
  })

  it('offers it also for a field that carries the range option', () => {
    expect(fieldFilterKind(datetime({ range: true }))).toBe('datetime')
  })
})
