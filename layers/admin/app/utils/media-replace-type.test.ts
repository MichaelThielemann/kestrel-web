import { describe, expect, it } from 'vitest'
import { certainlyOtherType } from './media-replace-type'

describe('certainlyOtherType', () => {
  it.each([
    ['image/png', 'image/jpeg'],
    ['application/pdf', 'image/png'],
    ['image/jpeg', 'application/pdf'],
  ])('reports %s replaced by %s', (stored, chosen) => {
    expect(certainlyOtherType(stored, chosen)).toBe(true)
  })

  it.each([
    ['image/jpeg', 'image/jpeg'],
    ['image/jpeg', 'image/jpg'],
    ['image/jpeg', 'IMAGE/JPEG; charset=binary'],
    ['application/pdf', 'application/x-pdf'],
  ])('lets %s through for %s', (stored, chosen) => {
    expect(certainlyOtherType(stored, chosen)).toBe(false)
  })

  it('does not decide for a file the browser cannot type', () => {
    expect(certainlyOtherType('application/pdf', '')).toBe(false)
    expect(certainlyOtherType('application/pdf', 'application/octet-stream')).toBe(false)
  })
})
