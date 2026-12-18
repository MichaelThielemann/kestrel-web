import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import type { BlockNode } from '#kestrel-admin/types/api'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { mergeBlockTrees, type BlockVersion } from './block-merge'
import { blockConflictRows } from './conflict-blocks'

const t = catalogTranslate('en')

const DEFS: Record<string, SerializedBlock> = {
  quote: { name: 'quote', label: 'Quote', fields: { body: { type: 'text', label: 'Quotation', required: false, unique: false } } },
  callout: { name: 'callout', label: 'Callout', fields: { body: { type: 'text', label: 'Message', required: false, unique: false } } },
  prose: { name: 'prose', label: 'Text', fields: { body: { type: 'richtext', label: 'Body', required: false, unique: false } } },
}

function rows(base: BlockVersion, mine: BlockVersion, stored: BlockVersion) {
  const plan = mergeBlockTrees(base, mine, stored)
  if (plan.kind !== 'choose') throw new Error(`expected a choice, got ${plan.kind}`)
  return blockConflictRows(t, 'en', plan, DEFS, true)
}

const block = (type: string, body: string, extra: Partial<BlockNode> = {}): BlockNode => ({ id: 'a', type, props: { body }, ...extra })

describe('blockConflictRows', () => {
  it('names the type of each version when both sides changed it, also when the props are equal', () => {
    const [row] = rows({ blocks: [block('prose', 'Hi')] }, { blocks: [block('quote', 'Hi')] }, { blocks: [block('callout', 'Hi')] }).choose
    expect(row?.stored).toBe('Type: Callout')
    expect(row?.mine).toBe('Type: Quote')
  })

  it('names both types in the heading of a block whose type changed on both sides', () => {
    const [row] = rows({ blocks: [block('prose', 'Hi')] }, { blocks: [block('quote', 'Hi')] }, { blocks: [block('callout', 'Hi')] }).choose
    expect(row?.label).toBe('Callout or Quote – Hi (position 1)')
  })

  it('labels the props of each version with the fields of that version\'s own type', () => {
    const [row] = rows({ blocks: [block('prose', 'Hi')] }, { blocks: [block('quote', 'Mine')] }, { blocks: [block('callout', 'Theirs')] }).choose
    expect(row?.stored).toBe('Type: Callout; Message: Theirs')
    expect(row?.mine).toBe('Type: Quote; Quotation: Mine')
  })

  it('writes the visibility of a block with its label, like the other differences', () => {
    const [row] = rows(
      { blocks: [block('prose', 'Hi')] },
      { blocks: [block('prose', 'Hi mine', { hidden: true })] },
      { blocks: [block('prose', 'Hi theirs')] },
    ).choose
    expect(row?.stored).toBe('Body: Hi theirs; Visibility: visible')
    expect(row?.mine).toBe('Body: Hi mine; Visibility: hidden')
  })

  it('quotes the blocks a kept container loses without the sentence end of their excerpt', () => {
    const columns = (left: BlockNode[]): BlockNode => ({ id: 'cols', type: 'columns', slots: { left } })
    const plan = mergeBlockTrees(
      { blocks: [block('prose', 'Start'), columns([{ id: 'x', type: 'prose', props: { body: 'X' } }, { id: 'y', type: 'prose', props: { body: 'Opening hours.' } }])] },
      { blocks: [block('prose', 'Start'), columns([{ id: 'x', type: 'prose', props: { body: 'X mine' } }, { id: 'y', type: 'prose', props: { body: 'Opening hours.' } }])] },
      { blocks: [block('prose', 'Start')] },
    )
    if (plan.kind !== 'choose') throw new Error(`expected a choice, got ${plan.kind}`)
    const [container] = blockConflictRows(t, 'en', plan, DEFS, true).kept
    expect(container?.note).toContain('Deleted as in the saved version: “Text – Opening hours”. The version history still holds them.')
    expect(container?.loss).toBeUndefined()
    expect(blockConflictRows(t, 'en', plan, DEFS, false).kept[0]?.loss).toBe(t('editor.conflictBlockRemovedNoHistory'))
  })

  it('shortens a long excerpt in the block name with an ellipsis character, as the block tree does', () => {
    const long = 'A sentence long enough to be shortened in the name of the block where the dialog lists it'
    const [row] = rows({ blocks: [block('prose', long)] }, { blocks: [block('prose', `${long} mine`)] }, { blocks: [block('prose', `${long} theirs`)] }).choose
    expect(row?.label).toMatch(/…/)
    expect(row?.label).not.toContain('...')
  })
})
