import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { findSourceBlock, insertMissingBlocks, sourceOnlyBlocks } from './block-source'

const t = (key: string) => (en as Record<string, string>)[key] ?? key
const byName = boundaryCast<Record<string, SerializedBlock>>(
  {
    text: {
      name: 'text',
      label: 'Text',
      fields: {
        body: { type: 'richtext', required: false, unique: false },
        title: { type: 'text', required: false, unique: false },
      },
    },
    group: { name: 'group', label: 'Group', fields: {} },
  },
  'json',
)

const source = [
  { id: 'a', type: 'text', props: { title: 'Intro', body: '<p>Hello</p>' } },
  { id: 'g', type: 'group', props: {}, slots: { items: [{ id: 'c', type: 'text', props: { title: 'Nested' } }] } },
  { id: 'b', type: 'text', props: { title: 'Outro' } },
]

describe('findSourceBlock', () => {
  it('finds a block by its id at any depth', () => {
    expect(findSourceBlock(source, 'c')?.props).toEqual({ title: 'Nested' })
    expect(findSourceBlock(source, 'missing')).toBeUndefined()
  })
})

describe('sourceOnlyBlocks', () => {
  it('lists every source block of a translation that shares no block id, in source order and with its whole text', () => {
    const own = [{ id: 'x1', type: 'text', props: { title: 'Einleitung' } }]
    const rows = sourceOnlyBlocks(t, 'en', source, own, byName)
    expect(rows.map((row) => row.id)).toEqual(['a', 'g', 'c', 'b'])
    expect(rows[0]).toMatchObject({ name: 'Text', excerpt: 'Hello', text: 'Hello\nIntro' })
  })

  it('leaves out the blocks a copied translation shares by id, nested ones included', () => {
    const own = [
      { id: 'a', type: 'text', props: {} },
      { id: 'g', type: 'group', props: {}, slots: { items: [{ id: 'c', type: 'text', props: {} }] } },
    ]
    expect(sourceOnlyBlocks(t, 'en', source, own, byName).map((row) => row.id)).toEqual(['b'])
  })

  it('gives the default of a prop the source does not store, as its page shows it', () => {
    const defaulted = {
      notice: {
        name: 'notice',
        label: 'Notice',
        fields: { heading: { type: 'text', required: false, unique: false, default: 'News' } },
      },
    } satisfies Record<string, SerializedBlock>
    const [row] = sourceOnlyBlocks(t, 'en', [{ id: 'n', type: 'notice', props: {} }], [], defaulted)
    expect(row).toMatchObject({ excerpt: 'News', text: 'News' })
  })

  it('lists nothing when the source holds no blocks', () => {
    expect(sourceOnlyBlocks(t, 'en', null, [], byName)).toEqual([])
  })
})

describe('insertMissingBlocks', () => {
  const ids = (blocks: Array<{ id?: string }>) => blocks.map((block) => block.id)

  it('adds only the source blocks the translation lacks, next to the block that precedes them in the source', () => {
    const own = [
      { id: 'a', type: 'text', props: { title: 'Einleitung' } },
      { id: 'x', type: 'text', props: { title: 'Eigener Block' } },
    ]
    const { blocks, inserted, firstId } = insertMissingBlocks(source, own)
    expect(inserted).toBe(3)
    expect(firstId).toBe('g')
    expect(ids(blocks)).toEqual(['a', 'g', 'b', 'x'])
    expect(blocks[0]?.props).toEqual({ title: 'Einleitung' })
    expect(blocks[3]?.props).toEqual({ title: 'Eigener Block' })
  })

  it('puts a missing block at the start when nothing precedes it', () => {
    const own = [
      {
        id: 'g',
        type: 'group',
        props: {},
        slots: { items: [{ id: 'c', type: 'text', props: { title: 'Verschachtelt' } }] },
      },
      { id: 'b', type: 'text', props: {} },
    ]
    const { blocks } = insertMissingBlocks(source, own)
    expect(ids(blocks)).toEqual(['a', 'g', 'b'])
  })

  it('fills a slot of a block both languages have and keeps what the translation put there', () => {
    const own = [
      { id: 'g', type: 'group', props: {}, slots: { items: [{ id: 'own', type: 'text', props: { title: 'Mein' } }] } },
    ]
    const { blocks } = insertMissingBlocks(source, own)
    const group = blocks.find((block) => block.id === 'g')
    expect(ids(group?.slots?.items ?? [])).toEqual(['c', 'own'])
  })

  it('copies a missing block with its children and leaves the source untouched', () => {
    const before = JSON.stringify(source)
    const { blocks, inserted } = insertMissingBlocks(source, [])
    expect(inserted).toBe(4)
    expect(ids(blocks)).toEqual(['a', 'g', 'b'])
    expect(ids((blocks[1]?.slots?.items ?? []) as Array<{ id?: string }>)).toEqual(['c'])
    expect(JSON.stringify(source)).toBe(before)
  })

  it('does not copy a block whose id the translation carries elsewhere', () => {
    const own = [{ id: 'g2', type: 'group', props: {}, slots: { items: [{ id: 'c', type: 'text', props: {} }] } }]
    const { blocks } = insertMissingBlocks(source, own)
    const inserted = blocks.find((block) => block.id === 'g')
    expect(ids((inserted?.slots?.items ?? []) as Array<{ id?: string }>)).toEqual([])
  })

  it('inserts nothing when the translation has every block', () => {
    expect(insertMissingBlocks(source, source)).toMatchObject({ inserted: 0, firstId: undefined })
  })
})
