import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import {
  CLIPBOARD_MARKER,
  CLIPBOARD_VERSION,
  countBlocks,
  normalizeClipboardBlocks,
  parseClipboardPayload,
  serializeClipboardPayload,
  type ClipboardBlockNode,
} from './block-clipboard'
import { collectAliasedBlocks, type BlockRow } from './block-tree'

const textField: SerializedField = { type: 'text', required: false, unique: false }

const schemas: Record<string, SerializedBlock> = {
  hero: { name: 'hero', slots: ['default'], fields: { heading: textField, cta: textField } },
  quote: { name: 'quote', fields: { text: textField } },
}

function genId(): () => string {
  let n = 0
  return () => `id-${++n}`
}

describe('normalizeClipboardBlocks slots', () => {
  it('keeps a slot the current schema no longer declares while it holds a block', () => {
    const withSlots: Record<string, SerializedBlock> = {
      ...schemas,
      columns: { name: 'columns', slots: ['left'], fields: {} },
    }
    const nodes: ClipboardBlockNode[] = [
      {
        type: 'columns',
        slots: { left: [{ type: 'quote', props: { text: 'q' } }], gone: [{ type: 'quote', props: {} }], empty: [] },
      },
    ]
    const out = normalizeClipboardBlocks(nodes, withSlots, genId())
    expect(out.blocks).toEqual([
      {
        id: 'id-1',
        type: 'columns',
        props: {},
        slots: {
          left: [{ id: 'id-2', type: 'quote', props: { text: 'q' } }],
          gone: [{ id: 'id-3', type: 'quote', props: {} }],
        },
      },
    ])
  })
})

describe('serializeClipboardPayload / parseClipboardPayload', () => {
  it('round-trips a block tree through the marker envelope', () => {
    const blocks: BlockRow[] = [{ id: 'a', type: 'hero', props: { heading: 'x' } }]
    const text = serializeClipboardPayload(blocks)
    expect(JSON.parse(text)).toEqual({ kestrel: 'blocks', version: 1, blocks })
    expect(parseClipboardPayload(text)).toEqual(blocks)
  })

  it('rejects invalid JSON', () => {
    expect(parseClipboardPayload('not json')).toBeNull()
  })

  it('rejects null, empty and non-object input', () => {
    expect(parseClipboardPayload(null)).toBeNull()
    expect(parseClipboardPayload('')).toBeNull()
    expect(parseClipboardPayload('42')).toBeNull()
  })

  it('rejects a payload with the wrong marker', () => {
    expect(parseClipboardPayload(JSON.stringify({ kestrel: 'other', version: 1, blocks: [] }))).toBeNull()
  })

  it('rejects a payload with the wrong version', () => {
    expect(parseClipboardPayload(JSON.stringify({ kestrel: CLIPBOARD_MARKER, version: 2, blocks: [] }))).toBeNull()
  })

  it('rejects a payload whose blocks field is not an array', () => {
    expect(
      parseClipboardPayload(JSON.stringify({ kestrel: CLIPBOARD_MARKER, version: CLIPBOARD_VERSION, blocks: {} })),
    ).toBeNull()
  })
})

describe('countBlocks', () => {
  it('counts a flat list', () => {
    expect(countBlocks([{}, {}])).toBe(2)
  })

  it('counts nested slot children recursively', () => {
    const nodes = [{ slots: { default: [{}, { slots: { aside: [{}] } }] } }]
    expect(countBlocks(nodes)).toBe(4)
  })
})

describe('normalizeClipboardBlocks', () => {
  it('assigns new ids for every node, recursively', () => {
    const nodes: ClipboardBlockNode[] = [
      {
        id: 'old-a',
        type: 'hero',
        props: { heading: 'x' },
        slots: { default: [{ id: 'old-b', type: 'quote', props: { text: 't' } }] },
      },
    ]
    const { blocks, skippedTypes } = normalizeClipboardBlocks(nodes, schemas, genId())
    expect(skippedTypes).toEqual([])
    expect(blocks).toEqual([
      {
        id: 'id-1',
        type: 'hero',
        props: { heading: 'x' },
        slots: { default: [{ id: 'id-2', type: 'quote', props: { text: 't' } }] },
      },
    ])
  })

  it('keeps an alias that is free in the target, nested ones included, as it stands there', () => {
    const nodes: ClipboardBlockNode[] = [
      {
        type: 'hero',
        alias: 'Intro Teaser',
        props: {},
        slots: {
          default: [
            { type: 'quote', alias: ' Pull quote ', props: {} },
            { type: 'quote', props: {} },
          ],
        },
      },
      { type: 'quote', alias: '  ', props: {} },
    ]
    const { blocks, droppedAliases } = normalizeClipboardBlocks(nodes, schemas, genId())
    expect(droppedAliases).toEqual([])
    expect(collectAliasedBlocks(blocks).map((entry) => entry.alias)).toEqual(['Intro Teaser', ' Pull quote ', '  '])
  })

  it('drops and reports an alias the target already carries or an earlier pasted block took', () => {
    const nodes: ClipboardBlockNode[] = [
      { type: 'quote', alias: 'Taken', props: {} },
      { type: 'quote', alias: 'Fresh', props: {} },
      { type: 'quote', alias: 'Fresh', props: {} },
    ]
    const { blocks, droppedAliases } = normalizeClipboardBlocks(nodes, schemas, genId(), new Set(['Taken']))
    expect(droppedAliases).toEqual(['Taken', 'Fresh'])
    expect(blocks.map((b) => b.alias)).toEqual([undefined, 'Fresh', undefined])
  })

  it('does not report the alias of a block it skips', () => {
    const { blocks, droppedAliases } = normalizeClipboardBlocks(
      [{ type: 'nope', alias: 'Gone', props: {} }],
      schemas,
      genId(),
      new Set(['Gone']),
    )
    expect(blocks).toEqual([])
    expect(droppedAliases).toEqual([])
  })

  it('skips unknown block types and reports them without throwing', () => {
    const nodes: ClipboardBlockNode[] = [
      { type: 'hero', props: { heading: 'x' } },
      { type: 'unknown-block', props: { any: 1 } },
    ]
    const { blocks, skippedTypes } = normalizeClipboardBlocks(nodes, schemas, genId())
    expect(blocks).toEqual([{ id: 'id-1', type: 'hero', props: { heading: 'x' } }])
    expect(skippedTypes).toEqual(['unknown-block'])
  })

  it('skips an unknown type nested in a slot without dropping its valid siblings', () => {
    const nodes: ClipboardBlockNode[] = [
      {
        type: 'hero',
        props: {},
        slots: {
          default: [
            { type: 'quote', props: { text: 't' } },
            { type: 'legacy', props: {} },
          ],
        },
      },
    ]
    const { blocks, skippedTypes } = normalizeClipboardBlocks(nodes, schemas, genId())
    expect(blocks).toEqual([
      {
        id: 'id-1',
        type: 'hero',
        props: {},
        slots: { default: [{ id: 'id-2', type: 'quote', props: { text: 't' } }] },
      },
    ])
    expect(skippedTypes).toEqual(['legacy'])
  })

  it('keeps the values without a field and leaves missing ones absent', () => {
    const nodes = [{ type: 'hero', width: 'wide', props: { heading: 'x', stale: 1 } }]
    const { blocks } = normalizeClipboardBlocks(nodes, schemas, genId())
    expect(blocks).toEqual([{ id: 'id-1', type: 'hero', width: 'wide', props: { heading: 'x', stale: 1 } }])
    expect('cta' in blocks[0]!.props).toBe(false)
  })

  it('treats a block with no props as an empty props object', () => {
    const nodes: ClipboardBlockNode[] = [{ type: 'quote' }]
    const { blocks } = normalizeClipboardBlocks(nodes, schemas, genId())
    expect(blocks).toEqual([{ id: 'id-1', type: 'quote', props: {} }])
  })

  it('ignores malformed entries in the node list', () => {
    const nodes = boundaryCast<ClipboardBlockNode[]>([null, 'x', 42, { type: 'hero', props: {} }], 'json')
    const { blocks } = normalizeClipboardBlocks(nodes, schemas, genId())
    expect(blocks).toEqual([{ id: 'id-1', type: 'hero', props: {} }])
  })
})

describe('hidden blocks on the clipboard', () => {
  it('copies the flag and pastes the blocks hidden, nested ones included', () => {
    const copied: BlockRow[] = [
      {
        id: 'a',
        type: 'hero',
        hidden: true,
        props: { heading: 'Hi' },
        slots: { default: [{ id: 'b', type: 'quote', hidden: true, props: { text: 'q' } }] },
      },
    ]
    const parsed = parseClipboardPayload(serializeClipboardPayload(copied))
    const { blocks } = normalizeClipboardBlocks(parsed ?? [], schemas, genId())
    expect(blocks[0]?.hidden).toBe(true)
    expect(boundaryCast<BlockRow[]>(blocks[0]?.slots?.default, 'json')[0]?.hidden).toBe(true)
  })

  it('pastes a block without the flag, or with any other value than true, visible', () => {
    const nodes = boundaryCast<ClipboardBlockNode[]>(
      [
        { type: 'quote', props: {} },
        { type: 'quote', hidden: 'true', props: {} },
        { type: 'quote', hidden: false, props: {} },
      ],
      'json',
    )
    const { blocks } = normalizeClipboardBlocks(nodes, schemas, genId())
    expect(blocks.map((row) => 'hidden' in row)).toEqual([false, false, false])
  })
})

describe('a prop with a default on the clipboard', () => {
  it('pastes an emptied prop empty and leaves one that is not stored absent, nested ones included', () => {
    const withDefault: Record<string, SerializedBlock> = {
      hero: {
        name: 'hero',
        slots: ['default'],
        fields: { heading: { ...textField, default: 'News' }, cta: { ...textField, default: 'More' } },
      },
    }
    const copied: BlockRow[] = [
      {
        id: 'a',
        type: 'hero',
        props: { heading: '' },
        slots: { default: [{ id: 'b', type: 'hero', props: { cta: null } }] },
      },
    ]
    const { blocks } = normalizeClipboardBlocks(
      parseClipboardPayload(serializeClipboardPayload(copied)) ?? [],
      withDefault,
      genId(),
    )
    expect(blocks).toEqual([
      {
        id: 'id-1',
        type: 'hero',
        props: { heading: '' },
        slots: { default: [{ id: 'id-2', type: 'hero', props: { cta: null } }] },
      },
    ])
  })
})
