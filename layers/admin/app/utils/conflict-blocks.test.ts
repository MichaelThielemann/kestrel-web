import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import type { BlockNode } from '#kestrel-admin/types/api'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { mergeBlockTrees, type BlockVersion } from './block-merge'
import { blockConflictRows } from './conflict-blocks'

const t = catalogTranslate('en')

const DEFS: Record<string, SerializedBlock> = {
  quote: {
    name: 'quote',
    label: 'Quote',
    fields: { body: { type: 'text', label: 'Quotation', required: false, unique: false } },
  },
  callout: {
    name: 'callout',
    label: 'Callout',
    fields: { body: { type: 'text', label: 'Message', required: false, unique: false } },
  },
  notice: {
    name: 'notice',
    label: 'Notice',
    fields: {
      heading: { type: 'text', label: 'Heading', required: true, unique: false, default: 'News' },
      dated: { type: 'boolean', label: 'Show the date', required: false, unique: false, default: true },
      note: { type: 'text', label: 'Note', required: false, unique: false },
    },
  },
  prose: {
    name: 'prose',
    label: 'Text',
    fields: { body: { type: 'richtext', label: 'Body', required: false, unique: false } },
  },
}

function rows(base: BlockVersion, mine: BlockVersion, stored: BlockVersion) {
  const plan = mergeBlockTrees(base, mine, stored)
  if (plan.kind !== 'choose') throw new Error(`expected a choice, got ${plan.kind}`)
  return blockConflictRows(t, 'en', plan, DEFS, true)
}

const block = (type: string, body: string, extra: Partial<BlockNode> = {}): BlockNode => ({
  id: 'a',
  type,
  props: { body },
  ...extra,
})

describe('blockConflictRows', () => {
  it('names the type of each version when both sides changed it, also when the props are equal', () => {
    const [row] = rows(
      { blocks: [block('prose', 'Hi')] },
      { blocks: [block('quote', 'Hi')] },
      { blocks: [block('callout', 'Hi')] },
    ).choose
    expect(row?.stored).toBe('Type: Callout')
    expect(row?.mine).toBe('Type: Quote')
  })

  it('names both types in the heading of a block whose type changed on both sides', () => {
    const [row] = rows(
      { blocks: [block('prose', 'Hi')] },
      { blocks: [block('quote', 'Hi')] },
      { blocks: [block('callout', 'Hi')] },
    ).choose
    expect(row?.label).toBe('Callout or Quote – Hi (position 1)')
  })

  it("labels the props of each version with the fields of that version's own type", () => {
    const [row] = rows(
      { blocks: [block('prose', 'Hi')] },
      { blocks: [block('quote', 'Mine')] },
      { blocks: [block('callout', 'Theirs')] },
    ).choose
    expect(row?.stored).toBe('Type: Callout\nMessage: Theirs')
    expect(row?.mine).toBe('Type: Quote\nQuotation: Mine')
  })

  it('shows the default of a prop a version does not store, but an emptied one as empty', () => {
    const notice = (props: Record<string, unknown>) => ({ blocks: [{ id: 'a', type: 'notice', props }] })
    const [row] = rows(notice({}), notice({ dated: false }), notice({ heading: 'Theirs' })).choose
    expect(row).toMatchObject({
      label: 'Notice – News (position 1)',
      stored: 'Show the date: Yes\nHeading: Theirs',
      mine: 'Show the date: No\nHeading: News',
    })
    const [emptied] = rows(notice({}), notice({ dated: false, heading: null }), notice({ heading: 'Theirs' })).choose
    expect(emptied?.mine).toBe('Show the date: No\nHeading: (empty)')
  })

  it('leaves out what the block has no field for, which the dialog names on its own', () => {
    const [row] = rows(
      { blocks: [block('quote', 'Hi')] },
      { blocks: [block('quote', 'Mine')] },
      { blocks: [{ ...block('quote', 'Theirs'), props: { body: 'Theirs', badge: 'New' } }] },
    ).choose
    expect([row?.stored, row?.mine]).toEqual(['Quotation: Theirs', 'Quotation: Mine'])
  })

  it('writes the visibility of a block with its label, like the other differences', () => {
    const [row] = rows(
      { blocks: [block('prose', 'Hi')] },
      { blocks: [block('prose', 'Hi mine', { hidden: true })] },
      { blocks: [block('prose', 'Hi theirs')] },
    ).choose
    expect(row?.stored).toBe('Body: Hi theirs\nVisibility: visible')
    expect(row?.mine).toBe('Body: Hi mine\nVisibility: hidden')
  })

  it('quotes the blocks a kept container loses without the sentence end of their excerpt', () => {
    const columns = (left: BlockNode[]): BlockNode => ({ id: 'cols', type: 'columns', slots: { left } })
    const plan = mergeBlockTrees(
      {
        blocks: [
          block('prose', 'Start'),
          columns([
            { id: 'x', type: 'prose', props: { body: 'X' } },
            { id: 'y', type: 'prose', props: { body: 'Opening hours.' } },
          ]),
        ],
      },
      {
        blocks: [
          block('prose', 'Start'),
          columns([
            { id: 'x', type: 'prose', props: { body: 'X mine' } },
            { id: 'y', type: 'prose', props: { body: 'Opening hours.' } },
          ]),
        ],
      },
      { blocks: [block('prose', 'Start')] },
    )
    if (plan.kind !== 'choose') throw new Error(`expected a choice, got ${plan.kind}`)
    const [container] = blockConflictRows(t, 'en', plan, DEFS, true).kept
    expect(container?.note).toContain(
      'Deleted as in the saved version: “Text – Opening hours”. Earlier versions still hold them.',
    )
    expect(container?.loss).toBeUndefined()
    expect(blockConflictRows(t, 'en', plan, DEFS, false).kept[0]?.loss).toBe(t('editor.conflictBlockRemovedNoHistory'))
  })

  it('shortens a long excerpt in the block name with an ellipsis character, as the block tree does', () => {
    const long = 'A sentence long enough to be shortened in the name of the block where the dialog lists it'
    const [row] = rows(
      { blocks: [block('prose', long)] },
      { blocks: [block('prose', `${long} mine`)] },
      { blocks: [block('prose', `${long} theirs`)] },
    ).choose
    expect(row?.label).toMatch(/…/)
    expect(row?.label).not.toContain('...')
  })
})

describe('a block whose two versions read alike', () => {
  const defs: Record<string, SerializedBlock> = {
    cta: {
      name: 'cta',
      label: 'Button',
      fields: { go: { type: 'link', label: 'Goes to', required: false, unique: false } },
    },
  }
  const cta = (id: string) => ({
    blocks: [{ id: 'a', type: 'cta', props: { go: { type: 'internal', collection: 'pages', id } } }],
  })

  it('names the prop that differs, so two targets that cannot be read do not look equal', () => {
    const plan = mergeBlockTrees(cta('p0'), cta('p1'), cta('p2'))
    if (plan.kind !== 'choose') throw new Error(`expected a choice, got ${plan.kind}`)
    const [row] = blockConflictRows(t, 'en', plan, defs, true).choose
    expect(row).toMatchObject({ stored: 'Goes to: (selection)', mine: 'Goes to: (selection)', difference: 'Goes to' })
  })
})

describe('a list field of a block changed on both sides', () => {
  const defs: Record<string, SerializedBlock> = {
    gallery: {
      name: 'gallery',
      label: 'Gallery',
      fields: { images: { type: 'media', label: 'Images', required: false, unique: false } },
    },
  }
  const gallery = (images: string[]) => ({ blocks: [{ id: 'a', type: 'gallery', props: { images } }] })

  it('says how many entries differ, also beyond the five it lists', () => {
    const ids = (prefix: string) => Array.from({ length: 7 }, (_, i) => `${prefix}${i}`)
    const plan = mergeBlockTrees(gallery(ids('b')), gallery(ids('m')), gallery(ids('s')))
    if (plan.kind !== 'choose') throw new Error(`expected a choice, got ${plan.kind}`)
    const [row] = blockConflictRows(t, 'en', plan, defs, true).choose
    expect(row?.stored.split('\n')).toHaveLength(5)
    expect(row?.difference).toBe('Images: 7 of 7 entries differ')
  })
})
