import { describe, expect, it, vi } from 'vitest'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import type { ApiFieldError } from '../types/api'
import { fullAccessCapabilities } from './__fixtures__/fake-deps'
import { localizedPathProblems } from './path-problems'
import type { ActionDeps } from './types'

function deps(catalog: Record<string, string>): ActionDeps {
  return {
    api: vi.fn(),
    t: (key, params = {}) =>
      (catalog[key] ?? key).replace(/\{(\w+)\}/g, (all, name: string) => String(params[name] ?? all)),
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
    capabilities: fullAccessCapabilities,
    collectionLabel: () => 'Blog',
  }
}

const words = (catalog: Record<string, string>, field: Partial<ApiFieldError> & { field: string }) =>
  localizedPathProblems(deps(catalog), { fields: [{ message: 'server text', ...field }] }).texts

describe('the sentences for a save that would make the page tree invalid', () => {
  it.each([
    [
      { field: 'slug', reason: 'homeHasSubpages', count: 1 },
      'Diese Seite hat eine Unterseite und kann deshalb nicht die Startseite werden. Zuerst die Unterseite verschieben.',
    ],
    [
      { field: 'slug', reason: 'homeHasSubpages', count: 3 },
      'Diese Seite hat 3 Unterseiten und kann deshalb nicht die Startseite werden. Zuerst die Unterseiten verschieben.',
    ],
    [
      { field: 'parent', reason: 'tooDeep', count: 0, maxDepth: 16 },
      'Hier läge diese Seite zu tief. Erlaubt sind 16 Ebenen. Eine höhere Seite wählen.',
    ],
    [
      { field: 'slug', reason: 'cascadeTooLarge', cost: 1203, maxCascade: 1000 },
      'Diese Änderung würde 1203 Pfade verschieben (Einträge × Sprachen), erlaubt sind 1000.',
    ],
    [
      { field: 'parent', reason: 'tooDeep', count: 1, maxDepth: 1 },
      'Hier läge eine Unterseite zu tief. Erlaubt ist eine Ebene. Die übergeordnete Seite entfernen.',
    ],
    [
      { field: 'parent', reason: 'tooDeep', count: 2, maxDepth: 16 },
      'Hier lägen 2 Unterseiten zu tief. Erlaubt sind 16 Ebenen. Eine höhere Seite wählen.',
    ],
    [
      { field: 'parent', reason: 'homeHasNoChildren' },
      'Unter der Startseite dürfen keine Seiten liegen. Eine andere übergeordnete Seite wählen.',
    ],
    [
      { field: 'parent', reason: 'homeHasNoParent' },
      'Die Startseite kann keine übergeordnete Seite haben. Die übergeordnete Seite entfernen.',
    ],
    [
      { field: 'slug', reason: 'homeHoldsMount', collection: 'blog' },
      'An dieser Seite ist die Sammlung „Blog“ eingehängt, deshalb kann sie nicht die Startseite werden. Die Sammlung zuerst in den Einstellungen an eine andere Seite hängen.',
    ],
    [
      { field: 'mounts', reason: 'homeHoldsMount', collection: 'blog' },
      'Die Sammlung „Blog“ lässt sich nicht an der Startseite einhängen. Eine andere Seite wählen.',
    ],
  ])('words %o in German', (field, sentence) => {
    expect(words(de, field)).toEqual([sentence])
  })

  it('words every reason in English without a key, a brace or the server text', () => {
    for (const field of [
      { field: 'slug', reason: 'homeHasSubpages', count: 1 },
      { field: 'slug', reason: 'homeHasSubpages', count: 3 },
      { field: 'parent', reason: 'tooDeep', count: 0, maxDepth: 16 },
      { field: 'parent', reason: 'tooDeep', count: 1, maxDepth: 1 },
      { field: 'parent', reason: 'tooDeep', count: 4, maxDepth: 3 },
      { field: 'parent', reason: 'homeHasNoChildren' },
      { field: 'parent', reason: 'homeHasNoParent' },
      { field: 'slug', reason: 'homeHoldsMount', collection: 'blog' },
      { field: 'mounts', reason: 'homeHoldsMount', collection: 'blog' },
    ]) {
      const [text, ...more] = words(en, field)
      expect(more).toEqual([])
      expect(text).not.toMatch(/\{|field\.|server text/)
    }
  })

  it.each([
    [
      { field: 'parent', reason: 'homeHasNoChildren' },
      'Über uns',
      '„Über uns“ ist jetzt die Startseite, darunter dürfen keine Seiten liegen.',
    ],
    [
      { field: 'parent', reason: 'homeHasNoChildren' },
      null,
      'Die übergeordnete Seite ist jetzt die Startseite, darunter dürfen keine Seiten liegen.',
    ],
    [
      { field: 'parent', reason: 'tooDeep', count: 2, maxDepth: 16 },
      'Über uns',
      'Hier lägen 2 Unterseiten zu tief. Erlaubt sind 16 Ebenen. Zuerst „Über uns“ weiter nach oben verschieben.',
    ],
    [
      { field: 'parent', reason: 'tooDeep', count: 0, maxDepth: 1 },
      'Über uns',
      'Solange nur eine Ebene erlaubt ist, lässt sich diese Seite nicht unter einer anderen wiederherstellen.',
    ],
    [
      { field: 'parent', reason: 'homeHasNoParent' },
      'Über uns',
      'Nicht wiederherstellbar: Die Startseite darf unter keiner anderen Seite liegen.',
    ],
  ])('words %o for an entry in the trash with the parent %s', (field, parent, sentence) => {
    expect(
      localizedPathProblems(deps(de), { fields: [{ message: 'server text', ...field }] }, { parent }).texts,
    ).toEqual([sentence])
  })

  it('gives the fix of a refused cascade apart, with the setting only for who may manage the system', () => {
    const cascade = {
      fields: [{ field: 'slug', message: 'server text', reason: 'cascadeTooLarge', cost: 3, maxCascade: 2 }],
    }

    expect(localizedPathProblems(deps(de), cascade).fix).toBe('Ein Administrator kann das beheben.')
  })

  it('gives what to fill in for a language apart from the fix that helps whatever was sent', () => {
    const problems = localizedPathProblems(deps(de), {
      fields: [{ field: 'slug', message: 'server text', reason: 'ownSlugMissing', locale: 'de' }],
    })

    expect(problems.texts).toEqual(['In DE fehlt die Adresse.'])
    expect(problems.fix).toBeUndefined()
    expect(problems.languageFix).toBe('Die Adresse in DE eintragen.')
  })

  it('says a general sentence when the values are missing', () => {
    expect(words(de, { field: 'parent', reason: 'tooDeep' })).toEqual([de['field.parent.reason.unknown']])
    expect(words(de, { field: 'slug', reason: 'homeHasSubpages' })).toEqual([de['field.slug.reason.unknown']])
  })
})
