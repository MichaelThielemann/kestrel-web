import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'

const SENTENCE_BREAK = /[^.!?…\s][.!?…]["“”'»)]?\s+["„“'(«]?[A-ZÄÖÜ]/
const CLOSED = /(?:[.!?…:]["“”'»)]?|: \{\w+\})$/
const ABBREVIATION = /\b(?:z\.\s?B\.|e\.g\.|Max\.)/g
const LEADS_INTO_CODE = new Set(['gallery.lede.before'])

describe.each([['de', de], ['en', en]] as const)('%s catalog punctuation', (_, catalog) => {
  const texts = Object.entries(catalog)

  it('uses the half-length dash between words', () => {
    expect(texts.filter(([, text]) => /\s\u2014|\u2014\s/.test(text)).map(([key]) => key)).toEqual([])
  })

  it('closes the last of several sentences', () => {
    const open = texts.filter(([key, text]) => !LEADS_INTO_CODE.has(key) && SENTENCE_BREAK.test(text.replace(ABBREVIATION, '')) && !CLOSED.test(text.trim()))
    expect(open.map(([key]) => key)).toEqual([])
  })
})
