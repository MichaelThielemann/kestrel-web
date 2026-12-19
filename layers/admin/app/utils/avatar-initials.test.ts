import { describe, expect, it } from 'vitest'
import { avatarInitials } from './avatar-initials'

describe('avatar initials', () => {
  it('takes the first two letters of an ASCII name in upper case', () => {
    expect(avatarInitials('michael')).toBe('MI')
  })

  it('keeps an umlaut whole and upper-cases it', () => {
    expect(avatarInitials('ürsula')).toBe('ÜR')
  })

  it('does not split a surrogate pair', () => {
    expect(avatarInitials('😀bob')).toBe('😀B')
    expect(avatarInitials('a😀')).toBe('A😀')
  })

  it('keeps a combined emoji and a decomposed accent whole', () => {
    expect(avatarInitials('👨‍👩‍👧x')).toBe('👨‍👩‍👧X')
    expect(avatarInitials('e\u0301a')).toBe('E\u0301A')
  })

  it('upper-cases before it takes two letters, so a letter that grows cannot exceed two', () => {
    expect(avatarInitials('ßa')).toBe('SS')
  })

  it('returns one character for a one-character name', () => {
    expect(avatarInitials('x')).toBe('X')
    expect(avatarInitials('😀')).toBe('😀')
  })

  it('falls back to a generic pair for an empty or blank name', () => {
    expect(avatarInitials('')).toBe('AD')
    expect(avatarInitials('   ')).toBe('AD')
  })
})
