import { describe, expect, it } from 'vitest'
import { correctTypedFileName, typedText } from './typed-names'

describe('correctTypedFileName', () => {
  it.each([
    ['a name that stays', 'hafen.jpg', { value: 'hafen.jpg', changes: [] }],
    ['the name the file has, also one no rename stores', 'alt name.jpg', { value: 'alt name.jpg', changes: [] }],
    ['spaces around it', ' hafen.jpg ', { value: 'hafen.jpg', changes: ['edge-white-space'] }],
    ['spaces around the name the file has', ' alt name.jpg', { value: 'alt name.jpg', changes: ['edge-white-space'] }],
    ['characters no file name has', 'Mein Foto.jpg', { value: 'Mein-Foto.jpg', changes: ['address-form'] }],
    ['only spaces', '   ', { value: '', changes: ['edge-white-space'] }],
  ])('stores %s', (_case, typed, corrected) => {
    expect(correctTypedFileName(typed, 'alt name.jpg')).toEqual(corrected)
  })

  it('leaves a name that is too long to be refused, and shortens one that a file name has no room for', () => {
    expect(correctTypedFileName(`${'n'.repeat(252)}.jpg`, 'a.jpg').changes).toEqual([])
    const cut = correctTypedFileName(`${'n'.repeat(230)}.jpg`, 'a.jpg')
    expect(cut.changes).toContain('shortened')
    expect(cut.value).toMatch(/^n+\.jpg$/)
  })
})

describe('typedText', () => {
  it.each([
    ['spaces and line breaks', ' a \t\n b ', { value: ' a \t\n b ', changes: [] }],
    ['a null character', 'a\u0000b', { value: 'ab', changes: ['control-characters'], removed: ['U+0000'] }],
    ['half of a surrogate pair', 'a\ud800', { value: 'a', changes: ['control-characters'], removed: ['U+D800'] }],
  ])('keeps all but the characters no database holds: %s', (_case, typed, corrected) => {
    expect(typedText.correct(typed)).toEqual(corrected)
  })
})
