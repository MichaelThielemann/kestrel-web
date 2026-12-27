import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { addressFieldOf } from './address-field'

const fields = boundaryCast<Parameters<typeof addressFieldOf>[0]>(
  { title: { type: 'text' }, slug: { type: 'slug', condition: { field: 'own', is: true } } },
  'json',
)

describe('addressFieldOf', () => {
  it('names the address field of a form that shows it and may change it', () => {
    expect(addressFieldOf(fields, { own: true }, true)).toBe('slug')
  })

  it.each([
    ['its condition hides the field', { own: false }, true],
    ['the person may only read', { own: true }, false],
  ])('names none where %s', (_case, values, canWrite) => {
    expect(addressFieldOf(fields, values, canWrite)).toBeUndefined()
  })
})
