import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { correctionText } from './corrections'

const cleaned = {
  changes: ['disallowed-markup' as const],
  markup: {
    removed: [
      { element: 'p', attribute: 'style', count: 1 },
      { element: 'script', count: 1 },
    ],
    total: 2,
  },
}

describe('correctionText of a text that was sent', () => {
  it('uses the words that were said before the save', () => {
    const given = '<p style="text-align: center">Quay</p><script>open()</script>'
    expect(correctionText(catalogTranslate('de'), 'de', cleaned, { given })).toBe(
      'Ausrichtung, 1\u00a0Skript gelöscht.',
    )
    expect(correctionText(catalogTranslate('en'), 'en', cleaned, { given })).toBe('Deleted: alignment, 1\u00a0script.')
  })

  it('takes the words from the report where the text shows nothing to remove', () => {
    expect(correctionText(catalogTranslate('de'), 'de', cleaned, { given: '<p>Quay</p>' })).toBe(
      'Formatierung (Gestaltung), 1\u00a0Skript entfernt.',
    )
  })
})
