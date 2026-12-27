import { describe, expect, it } from 'vitest'
import { diffBlockAliases } from './revision-aliases'

const block = (id: string, type = 'hero') => ({ id, type })
const tree = [block('a'), { id: 'b', type: 'columns', slots: { default: [block('c', 'text')] } }]

function diff(before: unknown, after: unknown, blocks: { before?: unknown; after?: unknown } = {}) {
  return diffBlockAliases(before, after, {
    locale: 'de',
    blocksBefore: blocks.before ?? tree,
    blocksAfter: blocks.after ?? tree,
  })
}

describe('diffBlockAliases', () => {
  it('finds no change between the ways to store no alias', () => {
    for (const none of [null, {}, { de: {} }, { de: {}, en: {} }, { de: { a: '' } }]) {
      expect(diff(none, null)).toEqual([])
      expect(diff({}, none)).toEqual([])
    }
  })

  it('finds no change between equal aliases, whatever their order', () => {
    expect(
      diff({ en: { x: 'Lead' }, de: { a: 'Intro', c: 'Note' } }, { de: { c: 'Note', a: 'Intro' }, en: { x: 'Lead' } }),
    ).toEqual([])
  })

  it('lists each block whose alias was set, changed or removed, in the order of the blocks', () => {
    expect(diff({ de: { c: 'Note', b: 'Row' } }, { de: { c: 'Remark', a: 'Intro' } })).toEqual([
      { locale: 'de', id: 'a', before: '', after: 'Intro', block: { type: 'hero', position: 1 } },
      { locale: 'de', id: 'b', before: 'Row', after: '', block: { type: 'columns', position: 2 } },
      { locale: 'de', id: 'c', before: 'Note', after: 'Remark', block: { type: 'text', position: 3 } },
    ])
  })

  it('leaves out the alias that came or went with its block, and one of a block neither version has', () => {
    expect(
      diff({ de: { a: 'Intro', gone: 'Old' } }, { de: { c: 'Note' } }, { after: [tree[1]], before: [tree[0]] }),
    ).toEqual([])
    expect(diff({ de: { a: 'Intro' } }, { de: { a: 'Lead' } }, { after: [block('a', 'text')] })).toEqual([])
  })

  it('lists the changes of another language after those of the compared one, with the block where a tree holds its id', () => {
    expect(diff({ en: { a: 'Lead', x: 'Team' } }, { en: { a: 'Opening' }, de: { a: 'Intro' } })).toEqual([
      { locale: 'de', id: 'a', before: '', after: 'Intro', block: { type: 'hero', position: 1 } },
      { locale: 'en', id: 'a', before: 'Lead', after: 'Opening', block: { type: 'hero', position: 1 } },
      { locale: 'en', id: 'x', before: 'Team', after: '', block: null },
    ])
    expect(diff({ en: { c: 'Lead' } }, null, { after: [block('a')] })).toEqual([
      { locale: 'en', id: 'c', before: 'Lead', after: '', block: { type: 'text', position: 3 } },
    ])
  })

  it('lists the changes without a block when the blocks of a version cannot be told apart', () => {
    expect(diff({ de: { a: 'Intro' } }, { de: { a: 'Lead' } }, { before: [block('a'), block('a')] })).toEqual([
      { locale: 'de', id: 'a', before: 'Intro', after: 'Lead', block: null },
    ])
  })

  it('finds no change where a version does not have the field', () => {
    expect(diff(undefined, { de: { a: 'Intro' } })).toEqual([])
    expect(diff({ de: { a: 'Intro' } }, undefined)).toEqual([])
  })
})
