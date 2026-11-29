import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { validateField } from './field-validate'

const link: FieldDef = { type: 'link', required: false, unique: false }

describe('validateField for a link field', () => {
  it('flags an external target the server refuses', () => {
    expect(validateField(link, { type: 'external', url: 'javascript:alert(1)' })).toMatch(/http/)
    expect(validateField(link, { type: 'external', url: 'kontakt' })).toMatch(/http/)
  })

  it('accepts web, mail, phone and site-relative targets', () => {
    for (const url of ['https://example.com', 'mailto:a@example.com', 'tel:+4930', '/kontakt', '#top']) {
      expect(validateField(link, { type: 'external', url })).toBeNull()
    }
    expect(validateField(link, { type: 'internal', collection: 'pages', id: '1' })).toBeNull()
  })
})

describe('validateField for a datetime field', () => {
  const datetime = (options: Record<string, unknown> = {}, required = false) => boundaryCast<FieldDef>({ type: 'datetime', required, unique: false, options }, 'json')

  it('accepts a stored timestamp', () => {
    expect(validateField(datetime(), 1_767_225_600_000)).toBeNull()
    expect(validateField(datetime({ precision: 'date' }), 0)).toBeNull()
  })

  it('refuses a number that is not a point in time', () => {
    expect(validateField(datetime(), Number.NaN)).toBe('Invalid date or time.')
    expect(validateField(datetime(), Number.POSITIVE_INFINITY)).toBe('Invalid date or time.')
  })

  it('reports an empty required field and nothing for an empty optional one', () => {
    expect(validateField(datetime({}, true), null)).toBe('This field is required.')
    expect(validateField(datetime(), null)).toBeNull()
  })

  it('keeps accepting a stored range object and a matching string', () => {
    expect(validateField(datetime(), { start: 1, end: 2 })).toBeNull()
    expect(validateField(datetime({ precision: 'date' }), '2026-03-04')).toBeNull()
    expect(validateField(datetime({ precision: 'date' }), '04.03.2026')).toBe('Invalid date or time.')
  })

  it('treats a range option like any other datetime field', () => {
    expect(validateField(datetime({ range: true }, true), null)).toBe('This field is required.')
    expect(validateField(datetime({ range: true }), 1_767_225_600_000)).toBeNull()
    expect(validateField(datetime({ range: true }), Number.NaN)).toBe('Invalid date or time.')
  })
})
