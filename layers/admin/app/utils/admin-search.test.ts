import { describe, expect, it } from 'vitest'
import { isSearchShortcut, matchRank, selectEntries, type SearchEntry } from './admin-search'
import { trashName } from './collection-trash'
import { recordTitle, titleKeyOf } from './record-title'

const entry = (key: string, label: string, group = 'Pages', detail?: string): SearchEntry => ({
  key,
  group,
  label,
  to: `/admin/${key}`,
  ...(detail ? { detail } : {}),
})

describe('matchRank', () => {
  it('ranks a label start before a word start before an inner match before a detail match', () => {
    expect(matchRank('ab', 'Abc')).toBe(0)
    expect(matchRank('ab', 'The Abc')).toBe(1)
    expect(matchRank('ab', 'Cabin')).toBe(2)
    expect(matchRank('ab', 'Other', '/about')).toBe(3)
    expect(matchRank('ab', 'Other', '/other')).toBe(-1)
  })

  it('ignores case and surrounding blanks, and matches everything for an empty query', () => {
    expect(matchRank('  ABC ', 'abcdef')).toBe(0)
    expect(matchRank('', 'anything')).toBe(0)
  })
})

describe('selectEntries', () => {
  it('lists the better matches first within a group and keeps the given order between equal ones', () => {
    const picked = selectEntries('new', [
      entry('a', 'Latest news'),
      entry('b', 'News'),
      entry('c', 'Renewal'),
      entry('d', 'Newsletter'),
    ])
    expect(picked.entries.map((e) => e.key)).toEqual(['b', 'd', 'a', 'c'])
    expect(picked.capped).toBe(false)
  })

  it('keeps the groups in the order they first appear and drops what does not match', () => {
    const picked = selectEntries('o', [
      entry('a', 'One', 'Pages'),
      entry('b', 'Two', 'Posts'),
      entry('c', 'Three', 'Pages'),
      entry('d', 'Other', 'Posts'),
    ])
    expect(picked.entries.map((e) => e.key)).toEqual(['a', 'd', 'b'])
  })

  it('shows a limited number of entries per group and says so', () => {
    const many = Array.from({ length: 12 }, (_, n) => entry(`p${n}`, `Page ${n}`))
    const picked = selectEntries('page', [...many, entry('q', 'Page elsewhere', 'Posts')], 5)
    expect(picked.entries.filter((e) => e.group === 'Pages')).toHaveLength(5)
    expect(picked.entries.filter((e) => e.group === 'Posts')).toHaveLength(1)
    expect(picked.capped).toBe(true)
  })

  it('finds an entry by its detail', () => {
    expect(selectEntries('about', [entry('a', 'Company', 'Pages', 'about-us')]).entries).toHaveLength(1)
  })
})

describe('isSearchShortcut', () => {
  const key = (init: Partial<Parameters<typeof isSearchShortcut>[0]>): Parameters<typeof isSearchShortcut>[0] => ({
    key: 'k',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    isComposing: false,
    ...init,
  })

  it('accepts Ctrl+K and Cmd+K in either case', () => {
    expect(isSearchShortcut(key({ ctrlKey: true }))).toBe(true)
    expect(isSearchShortcut(key({ metaKey: true, key: 'K' }))).toBe(true)
  })

  it('refuses K alone and K with another modifier', () => {
    expect(isSearchShortcut(key({}))).toBe(false)
    expect(isSearchShortcut(key({ ctrlKey: true, shiftKey: true }))).toBe(false)
    expect(isSearchShortcut(key({ ctrlKey: true, altKey: true }))).toBe(false)
    expect(isSearchShortcut(key({ ctrlKey: true, key: 'j' }))).toBe(false)
  })
})

describe('titleKeyOf', () => {
  it('prefers a text field named title, then the first text field', () => {
    expect(titleKeyOf({ name: { type: 'text' }, title: { type: 'text' } })).toBe('title')
    expect(titleKeyOf({ count: { type: 'number' }, name: { type: 'text' } })).toBe('name')
    expect(titleKeyOf({ count: { type: 'number' } })).toBeUndefined()
  })
})

describe('a title field written as rich text', () => {
  const fields = { title: { type: 'richtext' }, name: { type: 'text' } }

  it('stays the title of the record, read as words', () => {
    expect(titleKeyOf(fields)).toBe('title')
    expect(recordTitle(fields, { title: '<p>Our <em>story</em></p>', name: 'other' })).toBe('Our story')
  })

  it('names a trashed row by its words', () => {
    expect(trashName({ fields: { title: '<h1>Our story</h1>' } }, 'Untitled')).toBe('Our story')
    expect(trashName({ fields: { title: '<p></p>', slug: 'story' } }, 'Untitled')).toBe('story')
  })
})
