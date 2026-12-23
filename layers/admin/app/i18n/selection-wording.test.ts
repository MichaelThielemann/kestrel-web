import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'

describe('the wording of a selection', () => {
  it.each([['de', de], ['en', en]])('counts and clears it the same way in every list (%s)', (_lang, messages) => {
    expect(messages['media.selection.countPlural']).toBe(messages['list.selected'])
    expect(messages['media.selection.count']).toBe(messages['list.selected'].replace('{n}', '1'))
    expect(messages['media.selection.clear']).toBe(messages['list.clearSelection'])
  })

  it.each([
    ['de', de, '1 hier ausgewählt', '{n} hier ausgewählt'],
    ['en', en, '1 selected here', '{n} selected here'],
  ])('counts the picks of one folder in the same words (%s)', (_lang, messages, one, many) => {
    expect(messages['media.selection.countHere']).toBe(one)
    expect(messages['media.selection.countHerePlural']).toBe(many)
  })
})
