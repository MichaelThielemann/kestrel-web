import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'

describe('the wording of a selection', () => {
  it.each([
    ['de', de],
    ['en', en],
  ])('counts and clears it the same way in every list (%s)', (_lang, messages) => {
    expect(messages['selection.count']).toBe(messages['selection.countPlural'].replace('{n}', '1'))
    expect(messages['media.selection.clear']).toBe(messages['list.clearSelection'])
  })

  it.each([
    ['de', de, '1 hier ausgewählt', '{n} hier ausgewählt'],
    ['en', en, '1 selected here', '{n} selected here'],
  ])('counts the picks of one folder in the same words (%s)', (_lang, messages, one, many) => {
    expect(messages['selection.countHere']).toBe(one)
    expect(messages['selection.countHerePlural']).toBe(many)
  })

  it.each([
    ['de', de],
    ['en', en],
  ])('words a number of chosen items under one key family (%s)', (_lang, messages) => {
    const counting = /^(\{n\}|\{count\}|1)( \p{L}+)? (ausgewählt|selected)( here)?$/u
    const keys = Object.entries(messages)
      .filter(([, text]) => counting.test(text))
      .map(([key]) => key)
      .sort()
    expect(keys).toEqual([
      'selection.count',
      'selection.countHere',
      'selection.countHerePlural',
      'selection.countPlural',
    ])
  })
})
