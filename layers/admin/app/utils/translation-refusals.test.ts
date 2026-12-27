import { describe, expect, it } from 'vitest'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import type { TranslationRefusal } from '../types/api'
import { plainText } from './display-text'
import { publishedBelowRefs, translationRefusalTexts } from './translation-refusals'

const translator =
  (catalog: Record<string, string>) =>
  (key: string, params: Record<string, unknown> = {}) =>
    (catalog[key] ?? key).replace(/\{(\w+)\}/g, (all, name: string) => String(params[name] ?? all))

const refusal = (reason: string, over: Partial<TranslationRefusal> = {}): TranslationRefusal => ({
  reason,
  step: 's',
  type: 'pages',
  locale: 'de',
  ...over,
})
const below = (count: number, ids: string[]) => refusal('publishedBelowLosePath', { count, ids })

const REASONS = [
  'lastTranslation',
  'live',
  'publishedBelowLosePath',
  'ownSlugMissing',
  'translationIncomplete',
  'ownParent',
  'parentMissing',
  'homeHasNoChildren',
  'homeHasNoParent',
  'cycle',
  'tooDeep',
  'taken',
  'reserved',
  'locale',
]

describe.each([
  ['de', de],
  ['en', en],
] as const)('why a translation cannot be removed, in %s', (_lang, catalog) => {
  const t = translator(catalog)

  it('says one sentence of its own for every reason, without an id or a code', () => {
    const texts = REASONS.map((reason) =>
      translationRefusalTexts(t, [refusal(reason, { id: 'a1', count: 1, ids: ['a1'] })], 'de', () => null)
        .map(plainText)
        .join(' '),
    )
    for (const text of texts) {
      expect(text).not.toContain('translationRefusal.')
      expect(text).not.toContain('a1')
      expect(text).not.toContain('{')
    }
    expect(new Set(texts).size).toBeGreaterThanOrEqual(REASONS.length - 2)
  })

  it('says the entry is published in all languages when the language to remove is the one that could not stay', () => {
    for (const reason of ['ownSlugMissing', 'translationIncomplete']) {
      expect(translationRefusalTexts(t, [refusal(reason, { locale: 'de' })], 'de', () => null)).toEqual([
        { message: t('translationRefusal.publishedInAll'), fix: t('translationRefusal.publishedInAll.fix') },
      ])
      expect(translationRefusalTexts(t, [refusal(reason, { locale: 'en' })], 'de', () => null)).toEqual([
        {
          message: t(`translationRefusal.${reason}`, { locale: 'EN', removed: 'DE' }),
          fix: t(`translationRefusal.${reason}.fix`, { locale: 'EN', removed: 'DE' }),
        },
      ])
    }
  })

  it('words a reason it does not know as a general sentence', () => {
    expect(translationRefusalTexts(t, [refusal('somethingNew')], 'de', () => null)).toEqual([
      t('translationRefusal.other', { locale: 'DE' }),
    ])
  })
})

describe('the pages that would lose their address', () => {
  const t = translator(de)
  const titles: Record<string, string> = { a: 'Team', b: 'Kontakt', c: 'Presse', d: 'Jobs', e: 'Partner', f: 'Sechste' }
  const text = (refusals: TranslationRefusal[], titleOf: (id: string) => string | null = (id) => titles[id] ?? null) =>
    translationRefusalTexts(t, refusals, 'de', (ref) => titleOf(ref.id)).map(plainText)

  it('names one page', () => {
    expect(text([below(1, ['a'])])).toEqual([
      '„Team“ würde in DE die Adresse verlieren. Diese Seite zuerst zurückziehen.',
    ])
  })

  it('names two pages', () => {
    expect(text([below(2, ['a', 'b'])])).toEqual([
      '„Team“ und „Kontakt“ würden in DE ihre Adresse verlieren. Diese Seiten zuerst zurückziehen.',
    ])
  })

  it('names at most five and counts the rest', () => {
    expect(text([below(17, ['a', 'b', 'c', 'd', 'e'])])).toEqual([
      '„Team“, „Kontakt“, „Presse“, „Jobs“, „Partner“ und 12 weitere würden in DE ihre Adresse verlieren. Diese Seiten zuerst zurückziehen.',
    ])
  })

  it('counts a page the reader may not read towards the number only', () => {
    expect(text([below(3, ['a', 'x', 'b'])])).toEqual([
      '„Team“, „Kontakt“ und eine weitere Seite würden in DE ihre Adresse verlieren. Diese Seiten zuerst zurückziehen.',
    ])
  })

  it('only counts when no page may be named', () => {
    expect(text([below(1, ['x'])])).toEqual([
      'Eine Seite darunter würde in DE die Adresse verlieren. Diese Seite zuerst zurückziehen.',
    ])
    expect(text([below(4, ['x'])])).toEqual([
      '4 Seiten darunter würden in DE ihre Adresse verlieren. Diese Seiten zuerst zurückziehen.',
    ])
  })

  it('adds up the counts of several types', () => {
    expect(text([below(1, ['a']), { ...below(2, ['y', 'z']), type: 'blog' }])[0]).toContain('„Team“ und 2 weitere')
  })

  it('lists the records to read the titles of, at most five', () => {
    expect(
      publishedBelowRefs([below(7, ['a', 'b', 'c', 'd', 'e']), { ...below(2, ['y']), type: 'blog' }]).map(
        (ref) => ref.id,
      ),
    ).toEqual(['a', 'b', 'c', 'd', 'e'])
  })
})
