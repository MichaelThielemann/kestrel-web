import { describe, expect, it } from 'vitest'
import { readFragmentTerm, writeFragmentTerm } from './search-fragment'

describe('readFragmentTerm', () => {
  it('reads the value of its part, among others', () => {
    expect(readFragmentTerm('#suche=Restm%C3%BCll%20%26%20mehr', 'suche')).toBe('Restmüll & mehr')
    expect(readFragmentTerm('#abschnitt&suche=a+b&x=1', 'suche')).toBe('a+b')
    expect(readFragmentTerm('#suche=', 'suche')).toBe('')
  })

  it('finds nothing in an anchor or an empty fragment', () => {
    for (const hash of ['', '#', '#suche', '#abschnitt', '#suchen=x'])
      expect(readFragmentTerm(hash, 'suche'), hash).toBeNull()
  })

  it('never throws on a malformed encoding', () => {
    expect(readFragmentTerm('#suche=100%', 'suche')).toBe('100%')
    expect(readFragmentTerm('#suche=%E0%A4%A', 'suche')).toBe('%E0%A4%A')
  })

  it('takes no more than 200 characters from a link', () => {
    expect(Array.from(readFragmentTerm(`#suche=${encodeURIComponent('😀'.repeat(300))}`, 'suche')!)).toHaveLength(200)
  })
})

describe('writeFragmentTerm', () => {
  it('writes its part and leaves the others where they are', () => {
    expect(writeFragmentTerm('', 'suche', 'a & b')).toBe('#suche=a%20%26%20b')
    expect(writeFragmentTerm('#abschnitt', 'suche', 'x')).toBe('#abschnitt&suche=x')
    expect(writeFragmentTerm('#a&suche=alt&b=1', 'suche', 'neu')).toBe('#a&suche=neu&b=1')
  })

  it('removes its part for an empty term, and the fragment with the last one', () => {
    expect(writeFragmentTerm('#a&suche=x', 'suche', '')).toBe('#a')
    expect(writeFragmentTerm('#suche=x', 'suche', '')).toBe('')
    expect(writeFragmentTerm('#abschnitt', 'suche', '')).toBe('#abschnitt')
  })

  it('does not throw on a lone surrogate', () => {
    expect(writeFragmentTerm('', 'suche', 'a\ud800')).toBe('#suche=a%EF%BF%BD')
  })
})
