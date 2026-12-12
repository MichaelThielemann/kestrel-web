import { describe, expect, it } from 'vitest'
import type { BlockNode } from '#kestrel-admin/types/api'
import { visibilityChanges } from './revision-block-diff'

const text = (id: string, hidden = false): BlockNode => ({ id, type: 'text', props: { body: id }, ...(hidden ? { hidden: true as const } : {}) })
const section = (id: string, children: BlockNode[], hidden = false): BlockNode => ({ id, type: 'section', slots: { default: children }, ...(hidden ? { hidden: true as const } : {}) })
const ids = (nodes: BlockNode[]) => nodes.map((node) => node.id)

describe('visibilityChanges', () => {
  it('names the blocks that turn hidden and those that turn visible, in the order of the new tree', () => {
    const turned = visibilityChanges([text('A'), text('B', true), text('C')], [text('C', true), text('B'), text('A', true)])
    expect(ids(turned.hidden)).toEqual(['C', 'A'])
    expect(ids(turned.shown)).toEqual(['B'])
  })

  it('names only the outer block of a subtree that turns with it', () => {
    const turned = visibilityChanges([section('S', [text('A'), text('B', true)])], [section('S', [text('A'), text('B', true)], true)])
    expect(ids(turned.hidden)).toEqual(['S'])
    expect(turned.shown).toEqual([])
  })

  it('names a child that turns on its own inside a parent that stays', () => {
    const turned = visibilityChanges([section('S', [text('A')])], [section('S', [text('A', true)])])
    expect(ids(turned.hidden)).toEqual(['A'])
  })

  it('counts no change for a child whose own flag changes inside a hidden parent, or for a block in one tree only', () => {
    const turned = visibilityChanges([section('S', [text('A')], true), text('gone')], [section('S', [text('A', true)], true), text('new', true)])
    expect(turned).toEqual({ hidden: [], shown: [] })
  })

  it('counts no change for an id that holds another block type', () => {
    expect(visibilityChanges([text('A', true)], [{ id: 'A', type: 'image', props: {} }])).toEqual({ hidden: [], shown: [] })
  })
})
