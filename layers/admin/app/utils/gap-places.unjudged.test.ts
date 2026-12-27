import { describe, expect, it } from 'vitest'
import { placeName } from './gap-places'
import type { SerializedField } from '#kestrel-admin/types/kestrel'

const code: SerializedField = { type: 'text', label: 'Code', required: false, unique: false }
const note: SerializedField = {
  type: 'text',
  label: 'Note',
  required: false,
  unique: false,
  condition: { field: 'code', op: { regexp: '^AB' } },
}

describe('a place of a form whose conditions nothing judges yet', () => {
  it('is named without saying that a condition hides it', () => {
    expect(placeName('/note', { code: 'x' }, { fields: { code, note }, blocks: [] }, 'en', (key) => key)).toBe('Note')
  })
})
