import { describe, it, expect } from 'vitest'
import { resolveLocalized } from './localized'

describe('resolveLocalized', () => {
  it('returns a plain string as it is', () => {
    expect(resolveLocalized('Status', 'de')).toBe('Status')
  })

  it('returns nothing for a missing value', () => {
    expect(resolveLocalized(undefined, 'de')).toBeUndefined()
  })

  it('takes the admin language when the label has it', () => {
    expect(resolveLocalized({ en: 'Page', de: 'Seite', 'de-DE': 'Seite (DE)' }, 'de-DE')).toBe('Seite (DE)')
  })

  it('falls back from a regional tag to its base language before English', () => {
    expect(resolveLocalized({ en: 'Page', de: 'Seite' }, 'de-DE')).toBe('Seite')
  })

  it('reads the base language of a tag in any case', () => {
    expect(resolveLocalized({ en: 'Page', de: 'Seite' }, 'DE-ch')).toBe('Seite')
  })

  it('falls back to English, then to the first entry', () => {
    expect(resolveLocalized({ en: 'Page', de: 'Seite' }, 'fr')).toBe('Page')
    expect(resolveLocalized({ de: 'Seite' }, 'fr-CA')).toBe('Seite')
  })
})
