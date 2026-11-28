import { describe, expect, it } from 'vitest'
import { slugify, transliterate } from './slugify'

describe('transliterate', () => {
  it('spells German umlauts and ß out, keeping case', () => {
    expect(transliterate('Geschäftsbericht')).toBe('Geschaeftsbericht')
    expect(transliterate('Über Größe Öl Äpfel')).toBe('Ueber Groesse Oel Aepfel')
    expect(transliterate('ẞ')).toBe('SS')
    expect(transliterate('Bürger')).toBe('Buerger')
  })

  it('maps the letters that have no decomposition', () => {
    expect(transliterate('Æsir æ Øre ø Łódź ł Œuvre œ')).toBe('Aesir ae Ore o Lodz l Oeuvre oe')
  })

  it('drops other combining marks', () => {
    expect(transliterate('Café Señor Crème')).toBe('Cafe Senor Creme')
  })

  it('treats composed and decomposed input alike', () => {
    expect(transliterate('Geschäftsbericht'.normalize('NFD'))).toBe('Geschaeftsbericht')
    expect(transliterate('Über'.normalize('NFD'))).toBe('Ueber')
  })

  it('leaves ASCII and unknown scripts alone', () => {
    expect(transliterate('Photo 1.JPG')).toBe('Photo 1.JPG')
    expect(transliterate('日本')).toBe('日本')
    expect(transliterate('Привет Йод')).toBe('Привет Йод')
    expect(transliterate('한글')).toBe('한글')
  })
})

describe('slugify', () => {
  it('spells out umlauts and ß', () => {
    expect(slugify('Maßnahmen 2026')).toBe('massnahmen-2026')
    expect(slugify('Über uns')).toBe('ueber-uns')
    expect(slugify('Straße')).toBe('strasse')
    expect(slugify('Bürgerbüro')).toBe('buergerbuero')
  })

  it('keeps letters at the edge of a word', () => {
    expect(slugify('Æsir')).toBe('aesir')
    expect(slugify('Øre')).toBe('ore')
    expect(slugify('Łódź')).toBe('lodz')
  })

  it('gives the same slug for decomposed input', () => {
    expect(slugify('Bürger'.normalize('NFD'))).toBe('buerger')
  })

  it('still reduces everything else to dashes', () => {
    expect(slugify('  Hello,  World! ')).toBe('hello-world')
    expect(slugify('')).toBe('')
  })
})
