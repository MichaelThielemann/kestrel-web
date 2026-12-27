import { describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { unreadText } from './unread-text'

const t = catalogTranslate('en')

describe('unreadText', () => {
  it('gives the way to the text from the field, with the characters a pointer escapes', () => {
    expect(unreadText(t, { reason: 'frames-too-complex', path: '/rows/2/a~1b~0c', locale: 'de' })).toEqual({
      reason: 'frames-too-complex',
      field: 'rows',
      segments: ['2', 'a/b~c'],
      pointer: '/rows/2/a~1b~0c',
      locale: 'de',
      cause: en['reason.markup.frames-too-complex'],
      fix: en['reason.markup.frames-too-complex.fix'],
    })
  })

  it('has cause and fix without a place where the answer names none, and nothing for another refusal', () => {
    expect(unreadText(t, { reason: 'markup-too-deep' })).toEqual({
      reason: 'markup-too-deep',
      field: '',
      segments: [],
      pointer: '',
      cause: en['reason.markup.markup-too-deep'],
      fix: en['reason.markup.markup-too-deep.fix'],
    })
    expect(unreadText(t, { reason: 'incomplete', path: '/title' })).toBeUndefined()
    expect(unreadText(t, undefined)).toBeUndefined()
  })
})
