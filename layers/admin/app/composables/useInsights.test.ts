import { describe, expect, it, vi } from 'vitest'
import { availabilityOf } from './useInsights'

vi.mock('#kestrel/consumer-admin-i18n', () => ({ default: {} }))
vi.mock('#kestrel/field-types', () => ({ default: {} }))

describe('availabilityOf', () => {
  it('maps a 404 status to notFound', () => {
    expect(availabilityOf(404, 'SOMETHING')).toBe('notFound')
  })

  it('maps a NOT_FOUND code to notFound', () => {
    expect(availabilityOf(500, 'NOT_FOUND')).toBe('notFound')
  })

  it('maps a 403 status to forbidden', () => {
    expect(availabilityOf(403, 'SOMETHING')).toBe('forbidden')
  })

  it('maps a FORBIDDEN code to forbidden', () => {
    expect(availabilityOf(500, 'FORBIDDEN')).toBe('forbidden')
  })

  it('maps anything else to error', () => {
    expect(availabilityOf(500, 'INTERNAL')).toBe('error')
  })
})
