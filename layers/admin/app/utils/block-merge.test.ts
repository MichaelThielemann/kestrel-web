import { describe, expect, it } from 'vitest'
import type { BlockNode } from '#kestrel-admin/types/api'
import { mergeBlockTrees, type BlockMergePlan } from './block-merge'

const prose = (id: string, body: string, extra: Partial<BlockNode> = {}): BlockNode => ({
  id,
  type: 'prose',
  props: { body },
  ...extra,
})

function merged(plan: BlockMergePlan): BlockNode[] {
  if (plan.kind !== 'merged') throw new Error(`expected a merge, got ${plan.kind}`)
  return plan.result.blocks
}

function choose(plan: BlockMergePlan) {
  if (plan.kind !== 'choose') throw new Error(`expected a choice, got ${plan.kind}`)
  return plan
}

const BASE = [prose('a', 'A'), prose('b', 'B'), prose('c', 'C')]

describe('mergeBlockTrees', () => {
  it('merges edits of different blocks from both sides without a question', () => {
    const plan = mergeBlockTrees(
      { blocks: BASE },
      { blocks: [prose('a', 'A mine'), prose('b', 'B'), prose('c', 'C')] },
      { blocks: [prose('a', 'A'), prose('b', 'B'), prose('c', 'C theirs')] },
    )
    expect(merged(plan)).toEqual([prose('a', 'A mine'), prose('b', 'B'), prose('c', 'C theirs')])
  })

  it('takes a block both sides changed alike without a question', () => {
    const same = [prose('a', 'A new'), prose('b', 'B'), prose('c', 'C')]
    expect(merged(mergeBlockTrees({ blocks: BASE }, { blocks: same }, { blocks: same }))).toEqual(same)
  })

  it('asks for the whole block when both sides changed the same block, and never mixes props of the two', () => {
    const plan = choose(
      mergeBlockTrees(
        { blocks: [{ id: 'a', type: 'hero', props: { title: 'T', text: 'X' } }] },
        { blocks: [{ id: 'a', type: 'hero', props: { title: 'T mine', text: 'X' } }] },
        { blocks: [{ id: 'a', type: 'hero', props: { title: 'T', text: 'X theirs' } }] },
      ),
    )
    expect(plan.conflicts).toEqual([
      expect.objectContaining({
        id: 'a',
        type: 'hero',
        position: 1,
        props: ['text', 'title'],
        hiddenDiffers: false,
        aliasDiffers: false,
      }),
    ])
    expect(plan.kept).toEqual([])
    expect(plan.resolve(new Set(['a'])).blocks).toEqual([
      { id: 'a', type: 'hero', props: { title: 'T mine', text: 'X' } },
    ])
    expect(plan.resolve(new Set()).blocks).toEqual([{ id: 'a', type: 'hero', props: { title: 'T', text: 'X theirs' } }])
  })

  it('merges the other blocks of both sides around a block that needs a choice', () => {
    const plan = choose(
      mergeBlockTrees(
        { blocks: BASE },
        { blocks: [prose('a', 'A mine'), prose('b', 'B mine'), prose('c', 'C')] },
        { blocks: [prose('a', 'A'), prose('b', 'B theirs'), prose('c', 'C theirs')] },
      ),
    )
    expect(plan.conflicts.map((entry) => [entry.id, entry.position])).toEqual([['b', 2]])
    expect(plan.resolve(new Set()).blocks).toEqual([
      prose('a', 'A mine'),
      prose('b', 'B theirs'),
      prose('c', 'C theirs'),
    ])
  })

  it('keeps a block the form edited and the other side deleted, and marks it', () => {
    const plan = choose(
      mergeBlockTrees(
        { blocks: BASE },
        { blocks: [prose('a', 'A'), prose('b', 'B mine'), prose('c', 'C')] },
        { blocks: [prose('a', 'A'), prose('c', 'C')] },
      ),
    )
    expect(plan.conflicts).toEqual([])
    expect(plan.kept).toEqual([
      expect.objectContaining({
        id: 'b',
        type: 'prose',
        position: 2,
        editedBy: 'mine',
        reason: 'edited',
        node: prose('b', 'B mine'),
      }),
    ])
    expect(plan.resolve(new Set()).blocks).toEqual([prose('a', 'A'), prose('b', 'B mine'), prose('c', 'C')])
  })

  it('keeps a block the form deleted and the other side edited, and marks it', () => {
    const plan = choose(
      mergeBlockTrees(
        { blocks: BASE },
        { blocks: [prose('a', 'A'), prose('c', 'C')] },
        { blocks: [prose('a', 'A'), prose('b', 'B theirs'), prose('c', 'C')] },
      ),
    )
    expect(plan.kept).toEqual([
      expect.objectContaining({ id: 'b', type: 'prose', position: 2, editedBy: 'stored', reason: 'edited' }),
    ])
    expect(plan.resolve(new Set()).blocks).toEqual([prose('a', 'A'), prose('b', 'B theirs'), prose('c', 'C')])
  })

  it('drops a block one side deleted and the other left alone', () => {
    const plan = mergeBlockTrees(
      { blocks: BASE },
      { blocks: [prose('a', 'A mine'), prose('b', 'B'), prose('c', 'C')] },
      { blocks: [prose('a', 'A'), prose('c', 'C')] },
    )
    expect(merged(plan)).toEqual([prose('a', 'A mine'), prose('c', 'C')])
  })

  it('places blocks added on each side at their own place when the places differ', () => {
    const plan = mergeBlockTrees(
      { blocks: BASE },
      { blocks: [prose('a', 'A'), prose('m', 'M'), prose('b', 'B'), prose('c', 'C')] },
      { blocks: [prose('a', 'A'), prose('b', 'B'), prose('c', 'C'), prose('s', 'S')] },
    )
    expect(merged(plan).map((block) => block.id)).toEqual(['a', 'm', 'b', 'c', 's'])
  })

  it("keeps the order one side changed and takes the other side's edits", () => {
    const plan = mergeBlockTrees(
      { blocks: BASE },
      { blocks: [prose('c', 'C'), prose('a', 'A'), prose('b', 'B')] },
      { blocks: [prose('a', 'A theirs'), prose('b', 'B'), prose('c', 'C')] },
    )
    expect(merged(plan)).toEqual([prose('c', 'C'), prose('a', 'A theirs'), prose('b', 'B')])
  })

  it('refuses to merge when both sides changed the order differently', () => {
    const plan = mergeBlockTrees(
      { blocks: BASE },
      { blocks: [prose('b', 'B'), prose('a', 'A'), prose('c', 'C')] },
      { blocks: [prose('c', 'C'), prose('a', 'A'), prose('b', 'B')] },
    )
    expect(plan).toEqual({ kind: 'unmergeable' })
  })

  it('refuses to merge when both sides added a block at the same place', () => {
    const plan = mergeBlockTrees(
      { blocks: BASE },
      { blocks: [...BASE, prose('m', 'M')] },
      { blocks: [...BASE, prose('s', 'S')] },
    )
    expect(plan).toEqual({ kind: 'unmergeable' })
  })

  it('refuses to merge when a block has no id', () => {
    const plan = mergeBlockTrees(
      { blocks: BASE },
      { blocks: [prose('a', 'A mine'), prose('b', 'B'), prose('c', 'C')] },
      { blocks: [{ type: 'prose', props: { body: 'no id' } }, ...BASE] },
    )
    expect(plan).toEqual({ kind: 'unmergeable' })
  })

  it('refuses to merge when an id occurs twice', () => {
    const plan = mergeBlockTrees(
      { blocks: BASE },
      { blocks: [prose('a', 'A mine'), prose('a', 'A twice'), prose('b', 'B'), prose('c', 'C')] },
      { blocks: [prose('a', 'A'), prose('b', 'B'), prose('c', 'C theirs')] },
    )
    expect(plan).toEqual({ kind: 'unmergeable' })
  })

  it('refuses to merge when both sides added a block with the same id', () => {
    const plan = mergeBlockTrees(
      { blocks: BASE },
      { blocks: [prose('x', 'X mine'), ...BASE] },
      { blocks: [...BASE, prose('x', 'X theirs')] },
    )
    expect(plan).toEqual({ kind: 'unmergeable' })
  })

  it('keeps a container the other side deleted when the form edited a block inside it', () => {
    const columns = (left: BlockNode[]): BlockNode => ({ id: 'cols', type: 'columns', slots: { left } })
    const plan = choose(
      mergeBlockTrees(
        { blocks: [prose('a', 'A'), columns([prose('in', 'In')])] },
        { blocks: [prose('a', 'A'), columns([prose('in', 'In mine')])] },
        { blocks: [prose('a', 'A theirs')] },
      ),
    )
    expect(plan.kept.map((entry) => [entry.id, entry.editedBy, entry.reason])).toEqual([
      ['cols', 'mine', 'container'],
      ['in', 'mine', 'edited'],
    ])
    expect(plan.resolve(new Set()).blocks).toEqual([prose('a', 'A theirs'), columns([prose('in', 'In mine')])])
  })

  it('merges blocks inside slots like blocks at the top level', () => {
    const columns = (left: BlockNode[]): BlockNode => ({ id: 'cols', type: 'columns', slots: { left } })
    const plan = mergeBlockTrees(
      { blocks: [columns([prose('x', 'X'), prose('y', 'Y')])] },
      { blocks: [columns([prose('x', 'X mine'), prose('y', 'Y')])] },
      { blocks: [columns([prose('x', 'X'), prose('y', 'Y theirs')])] },
    )
    expect(merged(plan)).toEqual([columns([prose('x', 'X mine'), prose('y', 'Y theirs')])])
  })

  it("treats a block's alias and visibility as part of the block", () => {
    const plan = mergeBlockTrees(
      { blocks: BASE, aliases: { a: 'intro' } },
      { blocks: [prose('a', 'A'), prose('b', 'B', { hidden: true }), prose('c', 'C')], aliases: { a: 'intro' } },
      { blocks: BASE, aliases: { a: 'start' } },
    )
    if (plan.kind !== 'merged') throw new Error('expected a merge')
    expect(plan.result.aliases).toEqual({ a: 'start' })
    expect(plan.result.blocks[1]).toEqual(prose('b', 'B', { hidden: true }))

    const both = choose(
      mergeBlockTrees(
        { blocks: BASE, aliases: { a: 'intro' } },
        { blocks: BASE, aliases: { a: 'mine' } },
        { blocks: BASE, aliases: { a: 'theirs' } },
      ),
    )
    expect(both.conflicts).toEqual([
      expect.objectContaining({ id: 'a', aliasDiffers: true, storedAlias: 'theirs', mineAlias: 'mine' }),
    ])
    expect(both.resolve(new Set(['a'])).aliases).toEqual({ a: 'mine' })
  })

  it('treats empty props as absent when it compares versions', () => {
    const plan = mergeBlockTrees(
      { blocks: [{ id: 'a', type: 'prose', props: { body: 'A' } }] },
      { blocks: [{ id: 'a', type: 'prose', props: { body: 'A', note: '' } }] },
      { blocks: [{ id: 'a', type: 'prose', props: { body: 'A theirs' } }] },
    )
    expect(merged(plan)).toEqual([{ id: 'a', type: 'prose', props: { body: 'A theirs' } }])
  })
  it('refuses to merge when a block holding slots has another type in one version', () => {
    const plan = mergeBlockTrees(
      { blocks: [{ id: 'c', type: 'columns', slots: { left: [prose('x', 'X')], right: [] } }] },
      { blocks: [{ id: 'c', type: 'grid', slots: { cells: [prose('x', 'X')] } }] },
      { blocks: [{ id: 'c', type: 'columns', slots: { left: [prose('x', 'X theirs')], right: [] } }] },
    )
    expect(plan).toEqual({ kind: 'unmergeable' })
  })

  it('counts the position of a block among its siblings and names the parent of a block in a slot', () => {
    const columns = (left: BlockNode[]): BlockNode => ({
      id: 'cols',
      type: 'columns',
      props: { ratio: '1-1' },
      slots: { left },
    })
    const plan = choose(
      mergeBlockTrees(
        { blocks: [prose('a', 'A'), columns([prose('x', 'X'), prose('y', 'Y')])] },
        { blocks: [prose('a', 'A mine'), columns([prose('x', 'X'), prose('y', 'Y mine')])] },
        { blocks: [prose('a', 'A theirs'), columns([prose('x', 'X'), prose('y', 'Y theirs')])] },
      ),
    )
    expect(
      plan.conflicts.map((entry) => [entry.id, entry.position, entry.parent?.node.id, entry.parent?.slot]),
    ).toEqual([
      ['a', 1, undefined, undefined],
      ['y', 2, 'cols', 'left'],
    ])
  })

  describe('with a container one side deleted', () => {
    const columns = (left: BlockNode[]): BlockNode => ({ id: 'cols', type: 'columns', slots: { left } })

    it('keeps a block the form moved out of the container, and marks it', () => {
      const plan = choose(
        mergeBlockTrees(
          { blocks: [prose('a', 'A'), columns([prose('x', 'X')])] },
          { blocks: [prose('a', 'A'), prose('x', 'X'), columns([])] },
          { blocks: [prose('a', 'A')] },
        ),
      )
      expect(plan.kept.map((entry) => [entry.id, entry.editedBy, entry.reason])).toEqual([['x', 'mine', 'edited']])
      expect(plan.resolve(new Set()).blocks).toEqual([prose('a', 'A'), prose('x', 'X')])
    })

    it('keeps a block the other side moved out of the container the form deleted, and marks it', () => {
      const plan = choose(
        mergeBlockTrees(
          { blocks: [prose('a', 'A'), columns([prose('x', 'X')])] },
          { blocks: [prose('a', 'A')] },
          { blocks: [prose('a', 'A'), prose('x', 'X'), columns([])] },
        ),
      )
      expect(plan.kept.map((entry) => [entry.id, entry.editedBy, entry.reason])).toEqual([['x', 'stored', 'edited']])
      expect(plan.resolve(new Set()).blocks).toEqual([prose('a', 'A'), prose('x', 'X')])
    })

    it('keeps the container when the form moved a block into it, and says why', () => {
      const plan = choose(
        mergeBlockTrees(
          { blocks: [prose('x', 'X'), columns([])] },
          { blocks: [columns([prose('x', 'X')])] },
          { blocks: [prose('x', 'X')] },
        ),
      )
      expect(plan.kept.map((entry) => [entry.id, entry.editedBy, entry.reason])).toEqual([
        ['cols', 'mine', 'container'],
      ])
      expect(plan.resolve(new Set()).blocks).toEqual([columns([prose('x', 'X')])])
    })

    it('keeps the container when the other side moved a block into the container the form deleted', () => {
      const plan = choose(
        mergeBlockTrees(
          { blocks: [prose('x', 'X'), columns([])] },
          { blocks: [prose('x', 'X')] },
          { blocks: [columns([prose('x', 'X')])] },
        ),
      )
      expect(plan.kept.map((entry) => [entry.id, entry.editedBy, entry.reason])).toEqual([
        ['cols', 'stored', 'container'],
      ])
      expect(plan.resolve(new Set()).blocks).toEqual([columns([prose('x', 'X')])])
    })

    it('names the blocks a kept container loses, and none of those it keeps', () => {
      const plan = choose(
        mergeBlockTrees(
          { blocks: [prose('a', 'A'), columns([prose('x', 'X'), prose('y', 'Y')])] },
          { blocks: [prose('a', 'A'), columns([prose('x', 'X mine'), prose('y', 'Y')])] },
          { blocks: [prose('a', 'A')] },
        ),
      )
      expect(plan.kept.map((entry) => [entry.id, entry.removed.map((child) => child.node.id)])).toEqual([
        ['cols', ['y']],
        ['x', []],
      ])
    })

    it('keeps the container when the form added a new block inside it', () => {
      const plan = choose(
        mergeBlockTrees(
          { blocks: [prose('a', 'A'), columns([prose('x', 'X')])] },
          { blocks: [prose('a', 'A'), columns([prose('x', 'X'), prose('n', 'New')])] },
          { blocks: [prose('a', 'A')] },
        ),
      )
      expect(plan.kept.map((entry) => [entry.id, entry.editedBy, entry.reason])).toEqual([
        ['cols', 'mine', 'container'],
      ])
      expect(plan.resolve(new Set()).blocks).toEqual([prose('a', 'A'), columns([prose('n', 'New')])])
    })

    it('drops the container without a question when the form only reordered the blocks inside it, as reordering changes no content', () => {
      const plan = mergeBlockTrees(
        { blocks: [prose('a', 'A'), columns([prose('x', 'X'), prose('y', 'Y')])] },
        { blocks: [prose('a', 'A'), columns([prose('y', 'Y'), prose('x', 'X')])] },
        { blocks: [prose('a', 'A theirs')] },
      )
      expect(merged(plan)).toEqual([prose('a', 'A theirs')])
    })
  })

  it('leaves out an empty slot only the other version of a container names', () => {
    const plan = mergeBlockTrees(
      { blocks: [prose('a', 'A'), { id: 'c', type: 'columns', slots: { left: [prose('x', 'X')] } }] },
      { blocks: [prose('a', 'A'), { id: 'c', type: 'columns', slots: { main: [prose('x', 'X')] } }] },
      { blocks: [prose('a', 'A theirs'), { id: 'c', type: 'columns', slots: { left: [prose('x', 'X')] } }] },
    )
    expect(merged(plan)).toEqual([
      prose('a', 'A theirs'),
      { id: 'c', type: 'columns', slots: { main: [prose('x', 'X')] } },
    ])
  })

  it('keeps an empty slot the chosen version of a container names itself', () => {
    const plan = mergeBlockTrees(
      { blocks: [{ id: 'c', type: 'columns', slots: { left: [prose('x', 'X')], right: [] } }] },
      { blocks: [{ id: 'c', type: 'columns', slots: { left: [prose('x', 'X mine')], right: [] } }] },
      { blocks: [{ id: 'c', type: 'columns', slots: { left: [prose('x', 'X')], right: [] } }] },
    )
    expect(merged(plan)).toEqual([{ id: 'c', type: 'columns', slots: { left: [prose('x', 'X mine')], right: [] } }])
  })

  it('names the type of each version when both sides changed the type of a block differently', () => {
    const plan = choose(
      mergeBlockTrees(
        { blocks: [prose('a', 'A')] },
        { blocks: [{ id: 'a', type: 'quote', props: { body: 'A' } }] },
        { blocks: [{ id: 'a', type: 'callout', props: { body: 'A' } }] },
      ),
    )
    expect(
      plan.conflicts.map((entry) => [entry.id, entry.type, entry.storedType, entry.typeDiffers, entry.props]),
    ).toEqual([['a', 'quote', 'callout', true, []]])
  })
})

describe('mergeBlockTrees and the default of a prop', () => {
  const FIELDS = {
    notice: {
      heading: { default: 'News' },
      dated: { default: true },
      period: { default: { from: '2030-01-01', to: '2030-01-02' } },
      tags: { default: [] },
      note: {},
    },
    section: {},
  }
  const notice = (id: string, props: Record<string, unknown>): BlockNode => ({ id, type: 'notice', props })
  const section = (children: BlockNode[]): BlockNode => ({ id: 'box', type: 'section', slots: { items: children } })
  const merge = (base: BlockNode[], mine: BlockNode[], stored: BlockNode[]) =>
    mergeBlockTrees({ blocks: base }, { blocks: mine }, { blocks: stored }, FIELDS)
  const OTHER = notice('b', { note: 'x' })
  const OTHER_CHANGED = notice('b', { note: 'theirs' })

  it.each([
    ['a text', { heading: '' }],
    ['a value taken out', { heading: null }],
    ['a switch', { dated: null }],
    ['both ends of a date range', { period: { from: null, to: null } }],
  ])('keeps the emptied value of a prop that was not stored: %s', (_, emptied) => {
    const base = notice('a', { note: 'x' })
    const mine = notice('a', { note: 'x', ...emptied })
    expect(merged(merge([base, OTHER], [mine, OTHER], [base, OTHER_CHANGED]))).toEqual([mine, OTHER_CHANGED])
    expect(merged(merge([base, OTHER], [base, OTHER_CHANGED], [mine, OTHER]))).toEqual([mine, OTHER_CHANGED])
  })

  it('keeps the emptied value of a block in a slot', () => {
    const base = notice('a', { note: 'x' })
    const mine = notice('a', { note: 'x', heading: '' })
    expect(merged(merge([section([base]), OTHER], [section([mine]), OTHER], [section([base]), OTHER_CHANGED]))).toEqual(
      [section([mine]), OTHER_CHANGED],
    )
  })

  it('keeps a stored value that was removed, so the default applies again', () => {
    const base = notice('a', { heading: '', note: 'x' })
    const mine = notice('a', { note: 'x' })
    expect(merged(merge([base, OTHER], [mine, OTHER], [base, OTHER_CHANGED]))).toEqual([mine, OTHER_CHANGED])
  })

  it('asks when one side emptied the prop and the other gave it a value, in a slot too', () => {
    const base = notice('a', { note: 'x' })
    const mine = notice('a', { note: 'x', heading: '' })
    const stored = notice('a', { note: 'x', heading: 'Changed' })
    expect(choose(merge([base], [mine], [stored])).conflicts.map((entry) => [entry.id, entry.props])).toEqual([
      ['a', ['heading']],
    ])
    expect(
      choose(merge([section([base])], [section([mine])], [section([stored])])).conflicts.map((entry) => [
        entry.id,
        entry.props,
      ]),
    ).toEqual([['a', ['heading']]])
  })

  it('names the emptied prop beside the one the other side changed in the same block', () => {
    const plan = choose(
      merge(
        [notice('a', { note: 'x' })],
        [notice('a', { note: 'x', heading: null })],
        [notice('a', { note: 'theirs' })],
      ),
    )
    expect(plan.conflicts.map((entry) => entry.props)).toEqual([['heading', 'note']])
    expect(plan.resolve(new Set(['a'])).blocks).toEqual([notice('a', { note: 'x', heading: null })])
  })

  it('does not ask when both sides emptied the prop or both show its default', () => {
    const base = notice('a', { heading: 'Old' })
    expect(merged(merge([base], [notice('a', { heading: '' })], [notice('a', { heading: null })]))).toEqual([
      notice('a', { heading: '' }),
    ])
    expect(merged(merge([base], [notice('a', { heading: 'News' })], [notice('a', {})]))).toEqual([
      notice('a', { heading: 'News' }),
    ])
  })

  it('keeps a block whose only edit emptied a prop when the other side deleted it', () => {
    const plan = choose(
      merge([notice('a', { note: 'x' }), OTHER], [notice('a', { note: 'x', heading: '' }), OTHER], [OTHER]),
    )
    expect(plan.kept.map((entry) => [entry.id, entry.editedBy, entry.reason])).toEqual([['a', 'mine', 'edited']])
  })

  it('counts an empty prop as not stored when it has no default or an empty one', () => {
    const base = notice('a', { note: 'x' })
    const mine = notice('a', { note: 'x', tags: null, extra: '' })
    expect(merged(merge([base, OTHER], [mine, OTHER], [base, OTHER_CHANGED]))).toEqual([base, OTHER_CHANGED])
    expect(merged(merge([notice('a', {})], [notice('a', { note: '' })], [notice('a', { heading: 'Theirs' })]))).toEqual(
      [notice('a', { heading: 'Theirs' })],
    )
  })
})
