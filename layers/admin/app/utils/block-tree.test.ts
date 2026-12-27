import { describe, expect, it } from 'vitest'
import {
  aliasMapOf,
  ancestorIds,
  blockDisplayName,
  blockExcerpt,
  duplicateById,
  collectAliasedBlocks,
  findInTree,
  hasChildBlocks,
  moveToIndex,
  richtextWords,
  setHiddenById,
  stripAliases,
  updateAliasById,
  withAliasMap,
  withLocaleAliasMap,
} from './block-tree'
import type { BlockRow } from './block-tree'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'

function block(id: string): BlockRow {
  return { id, type: 'hero', props: {} }
}

describe('moveToIndex', () => {
  it('moves a top-level block to the given index', () => {
    const blocks = [block('a'), block('b'), block('c')]
    expect(moveToIndex(blocks, 'a', 2).map((b) => b.id)).toEqual(['b', 'c', 'a'])
  })

  it('moves a nested block within its own slot, leaving other levels untouched', () => {
    const parent: BlockRow = {
      id: 'p',
      type: 'container',
      props: {},
      slots: { items: [block('c1'), block('c2'), block('c3')] },
    }
    const result = moveToIndex([parent, block('sibling')], 'c1', 2)
    const siblings = findInTree(result, 'c1')?.siblings ?? []
    expect(siblings.map((b) => b.id)).toEqual(['c2', 'c3', 'c1'])
    expect(result.map((b) => b.id)).toEqual(['p', 'sibling'])
  })

  it('clamps an out-of-range target index to the last position', () => {
    const blocks = [block('a'), block('b')]
    expect(moveToIndex(blocks, 'a', 99).map((b) => b.id)).toEqual(['b', 'a'])
  })

  it('clamps a negative target index to the first position', () => {
    const blocks = [block('a'), block('b')]
    expect(moveToIndex(blocks, 'b', -5).map((b) => b.id)).toEqual(['b', 'a'])
  })

  it('returns the tree unchanged for an unknown id', () => {
    const blocks = [block('a'), block('b')]
    expect(moveToIndex(blocks, 'missing', 1)).toEqual(blocks)
  })
})

describe('updateAliasById', () => {
  it('sets the alias on the matching block as it was typed', () => {
    const blocks = [block('a')]
    expect(findInTree(updateAliasById(blocks, 'a', '  Intro teaser  '), 'a')?.block.alias).toBe('  Intro teaser  ')
  })

  it('removes the alias when set to an empty string', () => {
    const blocks = [{ ...block('a'), alias: 'Intro teaser' }]
    expect(findInTree(updateAliasById(blocks, 'a', ''), 'a')?.block.alias).toBeUndefined()
  })

  it('sets the alias on a block nested in a slot', () => {
    const parent: BlockRow = { id: 'p', type: 'container', props: {}, slots: { items: [block('c1')] } }
    const result = updateAliasById([parent], 'c1', 'Nested block')
    expect(findInTree(result, 'c1')?.block.alias).toBe('Nested block')
  })
})

describe('collectAliasedBlocks', () => {
  it('collects only blocks that carry an alias', () => {
    const blocks = [{ ...block('a'), alias: 'Hero teaser' }, block('b')]
    expect(collectAliasedBlocks(blocks)).toEqual([{ id: 'a', alias: 'Hero teaser', type: 'hero' }])
  })

  it('walks into slots to find aliased descendants', () => {
    const parent: BlockRow = {
      id: 'p',
      type: 'container',
      props: {},
      slots: { items: [{ ...block('c1'), alias: 'Nested' }] },
    }
    expect(collectAliasedBlocks([parent])).toEqual([{ id: 'c1', alias: 'Nested', type: 'hero' }])
  })

  it('returns an empty array when no block has an alias', () => {
    expect(collectAliasedBlocks([block('a'), block('b')])).toEqual([])
  })
})

describe('a member of a block the editor does not know', () => {
  const held = { ...block('a'), width: 'wide' }

  it('stays through a changed alias, a removed alias and a copy', () => {
    expect(updateAliasById([held], 'a', 'Teaser')[0]).toEqual({ ...held, alias: 'Teaser' })
    expect(stripAliases([{ ...held, alias: 'Teaser' }])).toEqual([held])
    expect(duplicateById([held], 'a', () => 'b').tree[1]).toEqual({ ...held, id: 'b' })
  })
})

describe('stripAliases', () => {
  it('removes alias from every block, including nested slots', () => {
    const blocks: BlockRow[] = [
      { ...block('a'), alias: 'Hero teaser' },
      { id: 'p', type: 'container', props: {}, slots: { items: [{ ...block('c1'), alias: 'Nested' }] } },
    ]
    expect(stripAliases(blocks)).toEqual([
      block('a'),
      { id: 'p', type: 'container', props: {}, slots: { items: [block('c1')] } },
    ])
  })

  it('leaves a tree without any alias unchanged in shape', () => {
    const blocks = [block('a'), block('b')]
    expect(stripAliases(blocks)).toEqual(blocks)
  })

  it('gives an unchanged block back as the same object when it remembers earlier calls', () => {
    const known = new WeakMap<BlockRow, BlockRow>()
    const a = { ...block('a'), alias: 'Teaser' }
    const first = stripAliases([a, block('b')], known)
    const changedB = block('b')
    const second = stripAliases([a, changedB], known)

    expect(second[0]).toBe(first[0])
    expect(second[1]).not.toBe(first[1])
    expect(second).toEqual([block('a'), block('b')])
  })
})

describe('aliasMapOf', () => {
  it('builds an id-to-alias map from the tree, including nested slots', () => {
    const blocks: BlockRow[] = [
      { ...block('a'), alias: 'Hero teaser' },
      { id: 'p', type: 'container', props: {}, slots: { items: [{ ...block('c1'), alias: 'Nested' }] } },
    ]
    expect(aliasMapOf(blocks)).toEqual({ a: 'Hero teaser', c1: 'Nested' })
  })

  it('returns an empty map when no block has an alias', () => {
    expect(aliasMapOf([block('a'), block('b')])).toEqual({})
  })
})

describe('withAliasMap', () => {
  it('applies each alias in the map to its matching block', () => {
    const blocks = [block('a'), block('b')]
    const result = withAliasMap(blocks, { a: 'Hero teaser', b: 'Second' })
    expect(findInTree(result, 'a')?.block.alias).toBe('Hero teaser')
    expect(findInTree(result, 'b')?.block.alias).toBe('Second')
  })

  it('ignores an id in the map that no block has', () => {
    const blocks = [block('a')]
    expect(withAliasMap(blocks, { missing: 'x' })).toEqual(blocks)
  })
})

describe('withLocaleAliasMap', () => {
  it('sets a locale absent from an undefined field', () => {
    expect(withLocaleAliasMap(undefined, 'de', { b1: 'Startseiten-Teaser' })).toEqual({
      de: { b1: 'Startseiten-Teaser' },
    })
  })

  it('saving de then en keeps both locales, since block ids differ per locale body', () => {
    const afterDe = withLocaleAliasMap(undefined, 'de', { b1: 'Startseiten-Teaser' })
    const afterEn = withLocaleAliasMap(afterDe, 'en', { b2: 'Homepage teaser' })
    expect(afterEn).toEqual({ de: { b1: 'Startseiten-Teaser' }, en: { b2: 'Homepage teaser' } })
  })

  it('replaces only the given locale, leaving every other locale untouched', () => {
    const current = { de: { b1: 'Alt' }, en: { b2: 'Old' } }
    expect(withLocaleAliasMap(current, 'de', { b1: 'Neu' })).toEqual({ de: { b1: 'Neu' }, en: { b2: 'Old' } })
  })
})

describe('blockExcerpt', () => {
  const def: SerializedBlock = {
    name: 'text',
    fields: {
      image: { type: 'media', required: false, unique: false },
      heading: { type: 'text', required: false, unique: false },
      body: { type: 'richtext', required: false, unique: false },
    },
  }
  const row = (props: Record<string, unknown>, alias?: string): BlockRow => ({
    id: 'x',
    type: 'text',
    props,
    ...(alias ? { alias } : {}),
  })

  it('prefers the alias over any prop', () => {
    expect(blockExcerpt(row({ heading: 'Heading' }, ' Intro '), def)).toBe('Intro')
  })

  it('takes the first non-empty text or richtext prop in the order the definition declares', () => {
    expect(blockExcerpt(row({ image: 'm1', heading: '  ', body: '<p>Hello</p>' }), def)).toBe('Hello')
    expect(blockExcerpt(row({ heading: 'Heading', body: 'Body' }), def)).toBe('Heading')
  })

  it('strips tags, decodes common entities and collapses whitespace', () => {
    expect(blockExcerpt(row({ body: '<p>Tom &amp;\n  Jerry</p><p>&lt;3&nbsp;you</p>' }), def)).toBe(
      'Tom & Jerry <3 you',
    )
  })

  it('does not execute or keep markup', () => {
    expect(blockExcerpt(row({ body: '<img src=x onerror=alert(1)>Plain' }), def)).toBe('Plain')
  })

  it('shortens at the last word boundary before about 40 characters', () => {
    const long = 'The quick brown fox jumps over the lazy dog again and again'
    const excerpt = blockExcerpt(row({ heading: long }), def)
    expect(excerpt).toBe('The quick brown fox jumps over the lazy…')
    expect(blockExcerpt(row({ heading: 'x'.repeat(60) }), def)).toBe(`${'x'.repeat(40)}…`)
  })

  it('keeps a word whole where a part of it is formatted, and parts the paragraphs', () => {
    expect(
      richtextWords(
        '<p>Die <strong>zweite Halle</strong>.</p><p>Hafen<em class="x">rund</em>fahrt &amp; mehr<br>am <a href="/x">Kai</a></p>',
      ),
    ).toBe('Die zweite Halle. Hafenrundfahrt & mehr am Kai')
  })

  it('reads no words out of a script or a style, also of one without an end', () => {
    expect(
      richtextWords(
        '<p>Quay</p><script type="module">track("a")</script><STYLE>p { color: red }</STYLE ><p>Gate</p><scripted>Pier</scripted><script>open()',
      ),
    ).toBe('Quay Gate Pier')
  })

  it('returns the whole text when asked for the full excerpt', () => {
    const long = 'The quick brown fox jumps over the lazy dog again and again'
    expect(blockExcerpt(row({ heading: long }), def, true)).toBe(long)
  })

  it('reads the default of a prop that is not stored, as the site shows it, but not of an emptied one', () => {
    const { heading, ...others } = def.fields
    const defaulted = { ...def, fields: { ...others, heading: { ...heading!, default: 'News' } } }
    expect(blockExcerpt(row({}), defaulted)).toBe('News')
    expect(blockExcerpt(row({ heading: null }), defaulted)).toBe('')
  })

  it('is empty without text content, a definition or a string prop', () => {
    expect(blockExcerpt(row({ image: 'm1', heading: 3 }), def)).toBe('')
    expect(blockExcerpt(row({ heading: 'Hello' }), undefined)).toBe('')
  })
})

describe('duplicateById', () => {
  const ids = (): (() => string) => {
    let n = 0
    return () => `new-${++n}`
  }
  const original = (): BlockRow[] => [
    {
      id: 'p',
      type: 'container',
      alias: 'Intro Teaser',
      props: {},
      slots: { items: [{ id: 'c', type: 'hero', alias: 'Child', props: {} }] },
    },
  ]

  it('copies the block and its children without their aliases and reports them', () => {
    const { tree, newId, droppedAliases } = duplicateById(original(), 'p', ids())
    const copy = tree[1]!
    expect(newId).toBe(copy.id)
    expect(copy.alias).toBeUndefined()
    expect(Object.values(copy.slots ?? {}).flat()).toHaveLength(1)
    expect(collectAliasedBlocks(tree).map((entry) => entry.id)).toEqual(['p', 'c'])
    expect(droppedAliases).toEqual(['Intro Teaser', 'Child'])
  })

  it('keeps the aliases of the original, so the map holds only its ids', () => {
    const { tree } = duplicateById(original(), 'p', ids())
    expect(tree[0]!.alias).toBe('Intro Teaser')
    expect(aliasMapOf(tree)).toEqual({ p: 'Intro Teaser', c: 'Child' })
  })

  it('copies emptied props as they are stored and adds none that are not, on the children too', () => {
    const { tree } = duplicateById(
      [
        {
          id: 'p',
          type: 'container',
          props: { heading: '' },
          slots: { items: [{ id: 'c', type: 'hero', props: { accent: null } }] },
        },
      ],
      'p',
      ids(),
    )
    expect(tree[1]).toEqual({
      id: 'new-1',
      type: 'container',
      props: { heading: '' },
      slots: { items: [{ id: 'new-2', type: 'hero', props: { accent: null } }] },
    })
  })

  it('reports nothing for a block without aliases', () => {
    const { droppedAliases } = duplicateById([block('a')], 'a', ids())
    expect(droppedAliases).toEqual([])
  })
})

describe('hidden blocks', () => {
  const ids = (): (() => string) => {
    let n = 0
    return () => `new-${++n}`
  }
  const nested = (): BlockRow[] => [
    {
      id: 'p',
      type: 'container',
      props: {},
      hidden: true,
      slots: { items: [{ id: 'c', type: 'hero', props: { heading: 'Inside' }, hidden: true }] },
    },
  ]

  it('hides a nested block and shows it again by removing the key, never storing false', () => {
    const hidden = setHiddenById(
      [block('a'), { id: 'p', type: 'container', props: {}, slots: { items: [block('c')] } }],
      'c',
      true,
    )
    expect(findInTree(hidden, 'c')?.block).toEqual({ id: 'c', type: 'hero', props: {}, hidden: true })
    const shown = setHiddenById(hidden, 'c', false)
    expect(findInTree(shown, 'c')?.block).toEqual({ id: 'c', type: 'hero', props: {} })
    expect('hidden' in (findInTree(shown, 'c')?.block ?? {})).toBe(false)
  })

  it('returns the same tree when the block already has the asked state', () => {
    const blocks = [block('a')]
    expect(setHiddenById(blocks, 'a', false)).toBe(blocks)
  })

  it('keeps a duplicated block and its children hidden', () => {
    const { tree, newId } = duplicateById(nested(), 'p', ids())
    expect(findInTree(tree, newId)?.block).toMatchObject({
      id: 'new-1',
      hidden: true,
      slots: { items: [{ id: 'new-2', hidden: true }] },
    })
  })

  it('keeps the flag when aliases are stripped for saving or an alias is set', () => {
    const stripped = stripAliases([{ ...nested()[0]!, alias: 'top' }])
    expect(stripped[0]).not.toHaveProperty('alias')
    expect(stripped[0]).toMatchObject({ hidden: true, slots: { items: [{ id: 'c', hidden: true }] } })
    expect(updateAliasById(nested(), 'p', 'top')[0]).toMatchObject({ alias: 'top', hidden: true })
  })

  it('names a block by its type label and its excerpt', () => {
    const def: SerializedBlock = {
      name: 'hero',
      label: { en: 'Hero', de: 'Bühne' },
      fields: { heading: { type: 'text', required: false, unique: false } },
    }
    expect(blockDisplayName({ id: 'a', type: 'hero', props: { heading: 'Welcome' } }, def, 'de')).toBe(
      'Bühne – Welcome',
    )
    expect(blockDisplayName({ id: 'a', type: 'call_to_action', props: {} }, undefined, 'en')).toBe('Call to action')
  })
})

describe('ancestorIds', () => {
  const tree: BlockRow[] = [
    {
      id: 'p',
      type: 'container',
      props: {},
      slots: {
        left: [{ id: 'q', type: 'container', props: {}, slots: { items: [block('leaf')] } }],
        right: [block('r')],
      },
    },
    block('top'),
  ]

  it('lists the holders of a nested block, outermost first', () => {
    expect(ancestorIds(tree, 'leaf')).toEqual(['p', 'q'])
    expect(ancestorIds(tree, 'r')).toEqual(['p'])
  })

  it('is empty for a top-level block and for an id that is not in the tree', () => {
    expect(ancestorIds(tree, 'top')).toEqual([])
    expect(ancestorIds(tree, 'missing')).toEqual([])
  })
})

describe('hasChildBlocks', () => {
  it('is true only when a slot holds a block', () => {
    expect(hasChildBlocks({ id: 'a', type: 'container', props: {}, slots: { items: [block('c')] } })).toBe(true)
    expect(hasChildBlocks({ id: 'a', type: 'container', props: {}, slots: { items: [] } })).toBe(false)
    expect(hasChildBlocks(block('a'))).toBe(false)
  })
})
