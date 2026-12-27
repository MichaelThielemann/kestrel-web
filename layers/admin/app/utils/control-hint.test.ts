import { describe, expect, it } from 'vitest'
import { de } from '#kestrel-admin/i18n/de'
import { en } from '#kestrel-admin/i18n/en'
import type { Translate } from '../actions/types'
import { controlHintText, withoutHinted } from './control-hint'

const translator =
  (catalog: Record<string, string>): Translate =>
  (key, params) =>
    Object.entries(params ?? {}).reduce(
      (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
      catalog[key] ?? key,
    )
const t = translator(en)

const single = (where: string, name: string) => ({
  message: `The text contains a control character (${name})${where}. On the website it can appear as a box.`,
  fix: 'Remove the character.',
})

describe('the hint for a control character stored as typed', () => {
  it('names the character and where it stands, counted as characters', () => {
    expect(controlHintText(t, 'en', 'ab\u0007', { multiline: false, counted: true })).toEqual(
      single(' at position 3', 'U+0007'),
    )
    expect(controlHintText(t, 'en', '\u{1F600}\u0007', { multiline: false, counted: true })).toEqual(
      single(' at position 2', 'U+0007'),
    )
    expect(controlHintText(translator(de), 'de', 'ab\u0007c', { multiline: false, counted: true })).toEqual({
      message:
        'Der Text enthält an Position 3 ein Steuerzeichen (U+0007). Auf der Website kann es als Kästchen erscheinen.',
      fix: 'Das Zeichen entfernen.',
    })
  })

  it('names line and character in a text of several lines, whose line breaks are none', () => {
    expect(controlHintText(t, 'en', 'a\tb\r\nsecond\n\u0085x', { multiline: true, counted: true })).toEqual(
      single(' in line 3, character 1', 'U+0085'),
    )
    expect(controlHintText(t, 'en', 'a\tb\r\nc\n', { multiline: true, counted: true })).toBeNull()
  })

  it('says how many there are and names the first', () => {
    expect(controlHintText(translator(de), 'de', '\u0001\u0002\u0003', { multiline: false, counted: true })).toEqual({
      message:
        'Der Text enthält Steuerzeichen an 3 Stellen: U+0001 an Position 1 und 2 weitere. Auf der Website können sie als Kästchen erscheinen.',
      fix: 'Die Zeichen entfernen.',
    })
    expect(controlHintText(t, 'en', '\u0001\u0002', { multiline: true, counted: false })).toEqual({
      message:
        'The text contains control characters in 2 places: U+0001 and 1 more. On the website they can appear as boxes.',
      fix: 'Remove the characters.',
    })
  })

  it('names no place in rich text, which has none to count', () => {
    expect(controlHintText(t, 'en', '<p>a\u001b</p>', { multiline: true, counted: false })).toEqual(
      single('', 'U+001B'),
    )
  })

  it('says nothing about a text without one, or about no text', () => {
    expect(controlHintText(t, 'en', 'Grüße \u200b', { multiline: false, counted: true })).toBeNull()
    expect(controlHintText(t, 'en', null, { multiline: false, counted: true })).toBeNull()
  })

  it('takes a tab for none, in a field of one line or of several, and takes out only the ones it names', () => {
    expect(controlHintText(t, 'en', 'a\tc', { multiline: false, counted: true })).toBeNull()
    expect(controlHintText(t, 'en', 'a\tc', { multiline: true, counted: true })).toBeNull()
    expect(withoutHinted('a\u0007\n\tb\u0085')).toBe('a\n\tb')
  })
})
