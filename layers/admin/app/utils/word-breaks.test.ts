import { describe, expect, it } from 'vitest'
import { wordBreakParts } from './word-breaks'

describe('wordBreakParts', () => {
  it('breaks at camelCase boundaries and after separators, keeping every character', () => {
    expect(wordBreakParts('recordAttemptedUsername')).toEqual(['record', 'Attempted', 'Username'])
    expect(wordBreakParts('bootstrap.passwordHash')).toEqual(['bootstrap.', 'password', 'Hash'])
    expect(wordBreakParts('audit/persistence')).toEqual(['audit/', 'persistence'])
    expect(wordBreakParts('URL')).toEqual(['URL'])
    expect(wordBreakParts('')).toEqual([])
  })
})
