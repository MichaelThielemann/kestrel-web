import { describe, expect, it } from 'vitest'
import { wordBreakParts } from './word-breaks'

describe('wordBreakParts', () => {
  it('breaks at camelCase boundaries and after separators, keeping every character', () => {
    expect(wordBreakParts('recordAttemptedUsername')).toEqual(['record', 'Attempted', 'Username'])
    expect(wordBreakParts('bootstrap.passwordHash')).toEqual(['bootstrap.', 'password', 'Hash'])
    expect(wordBreakParts('audit/persistence')).toEqual(['audit/', 'persistence'])
    expect(wordBreakParts('kestrel-persistence:createEntry')).toEqual(['kestrel-', 'persistence:', 'create', 'Entry'])
    expect(wordBreakParts('content.complete:blog?status=published&initial=draft')).toEqual(['content.', 'complete:', 'blog?', 'status=published&', 'initial=draft'])
    expect(wordBreakParts('URL')).toEqual(['URL'])
    expect(wordBreakParts('')).toEqual([])
  })
})
