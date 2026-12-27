import { describe, expect, it } from 'vitest'
import { transliterate } from '@michaelthielemann/kestrel-media-default/transliterate'
import { slugify } from './slugify'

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

const RECORDED: ReadonlyArray<readonly [input: string, transliterated: string, slug: string]> = [
  ['Gesch\u00e4ftsbericht', 'Geschaeftsbericht', 'geschaeftsbericht'],
  ['\u00dcber Gr\u00f6\u00dfe \u00d6l \u00c4pfel', 'Ueber Groesse Oel Aepfel', 'ueber-groesse-oel-aepfel'],
  ['\u1e9e', 'SS', 'ss'],
  ['Stra\u00dfe', 'Strasse', 'strasse'],
  ['STRASSE', 'STRASSE', 'strasse'],
  ['B\u00fcrgerb\u00fcro', 'Buergerbuero', 'buergerbuero'],
  [
    '\u00c6sir \u00e6 \u00d8re \u00f8 \u0141\u00f3d\u017a \u0142 \u0152uvre \u0153',
    'Aesir ae Ore o Lodz l Oeuvre oe',
    'aesir-ae-ore-o-lodz-l-oeuvre-oe',
  ],
  ['Caf\u00e9 Se\u00f1or Cr\u00e8me', 'Cafe Senor Creme', 'cafe-senor-creme'],
  ['na\u00efve fa\u00e7ade', 'naive facade', 'naive-facade'],
  ['\u00c5ngstr\u00f6m', 'Angstroem', 'angstroem'],
  ['Dvo\u0159\u00e1k \u010capek', 'Dvorak Capek', 'dvorak-capek'],
  ['\u0130stanbul \u0131\u015f\u0131k', 'Istanbul \u0131s\u0131k', 'istanbul-s-k'],
  ['Gescha\u0308ft', 'Geschaeft', 'geschaeft'],
  ['U\u0308ber', 'Ueber', 'ueber'],
  ['Cre\u0300me', 'Creme', 'creme'],
  ['e\u0301\u0302', 'e', 'e'],
  ['a\u0308\u0308', 'ae', 'ae'],
  [
    '\u041f\u0440\u0438\u0432\u0435\u0442 \u0419\u043e\u0434',
    '\u041f\u0440\u0438\u0432\u0435\u0442 \u0419\u043e\u0434',
    '',
  ],
  ['\u0418\u0306\u043e\u0434', '\u0419\u043e\u0434', ''],
  [
    '\u65e5\u672c\u8a9e\u306e\u30d5\u30a1\u30a4\u30eb.jpg',
    '\u65e5\u672c\u8a9e\u306e\u30d5\u30a1\u30a4\u30eb.jpg',
    'jpg',
  ],
  ['\ud55c\uae00', '\ud55c\uae00', ''],
  ['\u0627\u0644\u0639\u0631\u0628\u064a\u0629', '\u0627\u0644\u0639\u0631\u0628\u064a\u0629', ''],
  ['\u03b5\u03bb\u03bb\u03b7\u03bd\u03b9\u03ba\u03ac', '\u03b5\u03bb\u03bb\u03b7\u03bd\u03b9\u03ba\u03ac', ''],
  ['\u0939\u093f\u0928\u094d\u0926\u0940', '\u0939\u093f\u0928\u094d\u0926\u0940', ''],
  ['\u{1f642} smile', '\u{1f642} smile', 'smile'],
  ['file \u{1f680} name', 'file \u{1f680} name', 'file-name'],
  ['family \u{1f468}\u200d\u{1f469}\u200d\u{1f467}', 'family \u{1f468}\u200d\u{1f469}\u200d\u{1f467}', 'family'],
  ['flag \u{1f1e9}\u{1f1ea}', 'flag \u{1f1e9}\u{1f1ea}', 'flag'],
  ['\u{1f3f3}\ufe0f\u200d\u{1f308}', '\u{1f3f3}\ufe0f\u200d\u{1f308}', ''],
  ['mixed \u65e5\u672c Gr\u00f6\u00dfe \u{1f642}', 'mixed \u65e5\u672c Groesse \u{1f642}', 'mixed-groesse'],
  ['\uff11\uff12\uff13\uff21\uff22\uff23', '\uff11\uff12\uff13\uff21\uff22\uff23', '123abc'],
  ['\ufb01nal \ufb02ow', '\ufb01nal \ufb02ow', 'final-flow'],
  ['\u00bd x\u00b2 \u2122 \u00a9', '\u00bd x\u00b2 \u2122 \u00a9', '1-2-x2-tm'],
  ['\u01c4 \u01c5 \u01c6', '\u01c4 \u01c5 \u01c6', 'dz-dz-dz'],
  ['\u01d6', 'u', 'u'],
  ['\u0301', '\u0301', ''],
  ['a\u0301\u0301b', 'ab', 'ab'],
  ['  Hello,  World! ', '  Hello,  World! ', 'hello-world'],
  ['Photo 1.JPG', 'Photo 1.JPG', 'photo-1-jpg'],
  ['', '', ''],
  ['-', '-', ''],
  ['---a---', '---a---', 'a'],
  ['a/b\\c', 'a/b\\c', 'a-b-c'],
  ['tab\there', 'tab\there', 'tab-here'],
  ['line\nbreak', 'line\nbreak', 'line-break'],
]

describe('recorded output', () => {
  it.each(RECORDED)('gives the recorded transliteration and slug for %j', (input, transliterated, slug) => {
    expect(transliterate(input)).toBe(transliterated)
    expect(slugify(input)).toBe(slug)
  })
})
