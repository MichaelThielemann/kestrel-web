import { describe, expect, it } from 'vitest'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { fieldTypeLabelKey } from './field-type-label'

describe('fieldTypeLabelKey', () => {
  it('maps every built-in type to a catalogued label in both languages', () => {
    for (const type of ['text', 'slug', 'richtext', 'number', 'boolean', 'datetime', 'choice', 'link', 'media', 'relation', 'repeater', 'json']) {
      const key = fieldTypeLabelKey(type)
      expect(key).toBe(`field.type.${type}`)
      expect(Object.keys(en)).toContain(key)
      expect(Object.keys(de)).toContain(key)
    }
  })

  it('maps a custom type to the generic label instead of its raw name', () => {
    const key = fieldTypeLabelKey('colorPicker')
    expect(key).toBe('field.type.custom')
    expect(Object.keys(en)).toContain(key)
  })
})
