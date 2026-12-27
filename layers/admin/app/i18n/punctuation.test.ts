import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'

const SENTENCE_BREAK = /[^.!?…\s][.!?…]["“”'»)]?\s+["„“'(«]?[A-ZÄÖÜ]/
const CLOSED = /(?:[.!?…:]["“”'»)]?|: \{\w+\})$/
const ABBREVIATION = /\b(?:z\.\s?B\.|e\.g\.|Max\.)/g
const GERMAN_IMPERATIVE =
  /(?<!\p{L})(?!(?:[Ww]enn|[Ww]ährend|[Dd]en|[Dd]enen|[Dd]eren|[Dd]enn|[Vv]on|[Ii]n|[Kk]önnen|[Ww]erden|[Ww]urden|[Mm]üssen|[Dd]ürfen|[Hh]aben|[Ss]ollen|[Ww]ollen|[Mm]öchten|[Ww]aren)(?!\p{L}))\p{L}+(?:en|ern|eln) Sie(?!\p{L})[^?]*(?:$|[.!])/u

describe.each([
  ['de', de],
  ['en', en],
] as const)('%s catalog punctuation', (_, catalog) => {
  const texts = Object.entries(catalog)

  it('uses the half-length dash between words', () => {
    expect(texts.filter(([, text]) => /\s\u2014|\u2014\s/.test(text)).map(([key]) => key)).toEqual([])
  })

  it('closes the last of several sentences', () => {
    const open = texts.filter(
      ([, text]) => SENTENCE_BREAK.test(text.replace(ABBREVIATION, '')) && !CLOSED.test(text.trim()),
    )
    expect(open.map(([key]) => key)).toEqual([])
  })
})

describe('catalog wording', () => {
  it('asks in the infinitive instead of addressing the reader in German', () => {
    expect(
      Object.entries(de)
        .filter(([, text]) => GERMAN_IMPERATIVE.test(text))
        .map(([key]) => key),
    ).toEqual([])
  })

  it('leaves "bitte" out in German', () => {
    expect(
      Object.entries(de)
        .filter(([, text]) => /\bbitte\b/i.test(text))
        .map(([key]) => key),
    ).toEqual([])
  })

  it.each([
    ['de', de],
    ['en', en],
  ] as const)('names no support desk in %s', (_, catalog) => {
    expect(
      Object.entries(catalog)
        .filter(([, text]) => /\bSupport\b|\b[Ss]upport reference\b/.test(text))
        .map(([key]) => key),
    ).toEqual([])
  })
})
