import { describe, expect, it } from 'vitest'
import { ADMIN_FIELD_TYPES } from '#kestrel-core/field-type-names'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { translate } from '../i18n/translate'
import { fieldTypeLabel } from './field-type-label'

describe('fieldTypeLabel', () => {
  it('has a catalogue text in both languages for every built-in field type', () => {
    for (const type of ADMIN_FIELD_TYPES) {
      expect(Object.keys(en), type).toContain(`field.type.${type}`)
      expect(Object.keys(de), type).toContain(`field.type.${type}`)
    }
  })

  it('returns the catalogue text of a built-in type', () => {
    expect(fieldTypeLabel('choice', (key) => translate(de, en, key))).toBe('Auswahl')
  })

  it('writes a custom type name readably when no catalogue text exists', () => {
    expect(fieldTypeLabel('colorPicker', (key) => translate(en, en, key))).toBe('Color Picker')
  })

  it('uses a catalogue text a consumer added for a custom type', () => {
    const catalog = { ...en, 'field.type.colorPicker': 'Colour' }
    expect(fieldTypeLabel('colorPicker', (key) => translate(catalog, en, key))).toBe('Colour')
  })
})
