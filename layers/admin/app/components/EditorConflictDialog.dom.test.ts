import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { BlockNode } from '#kestrel-admin/types/api'
import { mergeBlockTrees } from '../utils/block-merge'
import type { BlockChoices, SaveConflict } from '../utils/save-conflict'
import EditorConflictDialog from './EditorConflictDialog.vue'

const FIELDS: Record<string, SerializedField> = {
  title: { type: 'text', label: 'Title', required: false, unique: false },
  intro: { type: 'richtext', label: 'Intro', required: false, unique: false },
  featured: { type: 'boolean', label: 'Featured', required: false, unique: false },
}

const STORED = {
  row: { id: 'p1', createdAt: 1, updatedAt: 9 },
  values: { title: 'Their title', intro: '<p>Their <strong>intro</strong></p>', featured: true },
  updatedAt: 9,
}
const OWN = { title: 'My title', intro: '<p>My intro</p>', featured: false }

function dialog(): Element {
  const content = document.body.querySelector('.ui-dialog__content')
  if (!content) throw new Error('expected the conflict dialog to render')
  return content
}

function button(name: string): HTMLButtonElement {
  const found = [...dialog().querySelectorAll('button')].find((el) => el.textContent?.trim() === name)
  if (!(found instanceof HTMLButtonElement)) throw new Error(`expected a button named ${name}`)
  return found
}

function groupButton(field: string, name: string): HTMLButtonElement {
  const group = dialog().querySelector(`[aria-label="${en['editor.conflictChoose'].replace('{field}', field)}"]`)
  const found = [...(group?.querySelectorAll('button') ?? [])].find((el) => el.textContent?.trim() === name)
  if (!(found instanceof HTMLButtonElement)) throw new Error(`expected the choice ${name} for ${field}`)
  return found
}

function prose(id: string, body: string): BlockNode {
  return { id, type: 'prose', props: { body } }
}

function choices(base: BlockNode[], mine: BlockNode[], stored: BlockNode[]): BlockChoices {
  const plan = mergeBlockTrees({ blocks: base }, { blocks: mine }, { blocks: stored })
  if (plan.kind !== 'choose') throw new Error(`expected blocks to choose, got ${plan.kind}`)
  return plan
}

async function mount(
  conflict: SaveConflict,
  over: { busy?: boolean; canRecreate?: boolean; hasRevisions?: boolean; workingCopy?: 'live' | 'offline' } = {},
) {
  const props = {
    conflict,
    fields: FIELDS,
    values: OWN,
    blocksField: 'body',
    busy: false,
    canRecreate: true,
    hasRevisions: true,
    ...over,
  }
  const wrapper = await mountSuspended(EditorConflictDialog, { props, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await nextTick()
  return wrapper
}

describe('EditorConflictDialog', () => {
  it('names the page and the working copy as the two sides when a working copy is merged onto a changed page, and resolves like any overlap', async () => {
    const wrapper = await mount(
      { kind: 'overlap', stored: STORED, keep: {}, fields: ['title'], blocks: false },
      { workingCopy: 'live' },
    )
    expect(dialog().textContent).toContain(en['workingCopy.conflictTitle'])
    expect(dialog().textContent).toContain(en['workingCopy.conflictBody'])
    expect(dialog().textContent).toContain(en['workingCopy.conflictPage'])
    groupButton('Title', en['workingCopy.conflictCopy']).click()
    await nextTick()
    button(en['editor.conflictApply']).click()
    expect(wrapper.emitted('resolve')).toEqual([[['title'], []]])
  })

  it('warns that the entry went offline and that the copy is saved as the ordinary version', async () => {
    await mount({ kind: 'overlap', stored: STORED, keep: {}, fields: [], blocks: false }, { workingCopy: 'offline' })
    expect(dialog().textContent).toContain(en['workingCopy.conflictOffline'])
    expect(dialog().textContent).toContain(en['workingCopy.conflictTitleOffline'])
    expect(button(en['workingCopy.conflictSaveAsVersion'])).toBeDefined()
    expect(dialog().textContent).not.toContain(en['editor.conflictKeptBody'])
  })

  it('shows no offline warning while the entry is live', async () => {
    await mount(
      { kind: 'overlap', stored: STORED, keep: {}, fields: ['title'], blocks: false },
      { workingCopy: 'live' },
    )
    expect(dialog().textContent).not.toContain(en['workingCopy.conflictOffline'])
  })

  it('shows a list field by its differing entries, both versions of each, and not only how many entries it holds', async () => {
    const rules: SerializedField = {
      type: 'repeater',
      label: 'Rules',
      required: false,
      unique: false,
      options: {
        fields: {
          from: { type: 'text', label: 'From', required: true, unique: false },
          to: { type: 'text', label: 'To', required: true, unique: false },
        },
      },
    }
    const props = {
      conflict: {
        kind: 'overlap',
        stored: { ...STORED, values: { rules: [{ from: '/a', to: '/theirs' }] } },
        keep: {},
        fields: ['rules'],
        blocks: false,
      } satisfies SaveConflict,
      fields: { rules },
      values: { rules: [{ from: '/a', to: '/mine' }] },
      blocksField: 'body',
      busy: false,
      canRecreate: true,
      hasRevisions: true,
    }
    const wrapper = await mountSuspended(EditorConflictDialog, { props, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    const item = dialog().querySelector('.compare-items li')
    expect(item?.querySelector('.compare-items__label')?.textContent).toBe(en['editor.conflictRow'].replace('{n}', '1'))
    expect([...(item?.querySelectorAll('dd') ?? [])].map((dd) => dd.textContent)).toEqual([
      'From: /a\nTo: /theirs',
      'From: /a\nTo: /mine',
    ])
    expect(
      [...dialog().querySelectorAll('.conflict__field > .conflict__values > dt')].map((dt) => dt.textContent),
    ).toEqual([en['editor.conflictDiffersLabel']])
    expect(dialog().textContent).toContain(
      en['editor.conflictDiffersRows_one'].replace('{n}', '1').replace('{total}', '1'),
    )
  })

  it('shows both versions of every overlapping field in readable form, marks the chosen one with a check and saves only after each field got a choice', async () => {
    const wrapper = await mount({
      kind: 'overlap',
      stored: STORED,
      keep: {},
      fields: ['title', 'intro'],
      blocks: false,
    })
    const text = dialog().textContent ?? ''
    expect(text).toContain('Their title')
    expect(text).toContain('My title')
    expect(text).toContain('Their intro')
    expect(text).not.toContain('<strong>')
    const apply = button(en['editor.conflictApply'])
    expect(apply.disabled).toBe(true)
    const hint = () => document.getElementById(apply.getAttribute('aria-describedby') ?? '')?.textContent
    expect(hint()).toBe(`${en['editor.conflictChooseHint']} ${en['editor.conflictOpenCount'].replace('{n}', '2')}`)

    groupButton('Title', en['editor.conflictTakeMine']).click()
    await nextTick()
    expect(hint()).toBe(`${en['editor.conflictChooseHint']} ${en['editor.conflictOpenCount_one'].replace('{n}', '1')}`)
    expect(groupButton('Title', en['editor.conflictTakeMine']).querySelector('svg')).not.toBeNull()
    expect(groupButton('Title', en['editor.conflictTakeStored']).querySelector('svg')).toBeNull()
    expect(button(en['editor.conflictApply']).disabled).toBe(true)
    groupButton('Intro', en['editor.conflictTakeStored']).click()
    await nextTick()
    button(en['editor.conflictApply']).click()

    expect(wrapper.emitted('resolve')).toEqual([[['title'], []]])
  })

  it('lets the person choose a whole block changed on both sides next to the fields, and names the chosen blocks', async () => {
    const wrapper = await mount({
      kind: 'overlap',
      stored: STORED,
      keep: {},
      fields: ['title'],
      blocks: false,
      blockChoices: choices(
        [prose('b1', 'One'), prose('b2', 'Two')],
        [prose('b1', 'One mine'), prose('b2', 'Two')],
        [prose('b1', 'One theirs'), prose('b2', 'Two theirs')],
      ),
    })
    const text = dialog().textContent ?? ''
    expect(text).toContain(en['editor.conflictBodyBlocks'])
    expect(text).toContain('One theirs')
    expect(text).toContain('One mine')
    expect(text).not.toContain('Two theirs')
    expect(text).not.toContain(en['editor.conflictLoadStored'])
    expect(
      document.getElementById(button(en['editor.conflictApply']).getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe(`${en['editor.conflictChooseHintBlocks']} ${en['editor.conflictOpenCount'].replace('{n}', '2')}`)

    const block = [...dialog().querySelectorAll('[role="group"]')]
      .map((group) => group.getAttribute('aria-label') ?? '')
      .find((name) => name !== en['editor.conflictChoose'].replace('{field}', 'Title'))
    if (!block) throw new Error('expected a choice for the block')
    groupButton('Title', en['editor.conflictTakeStored']).click()
    const blockLabel = block.replace(en['editor.conflictChoose'].replace('{field}', ''), '')
    groupButton(blockLabel, en['editor.conflictTakeMine']).click()
    await nextTick()
    button(en['editor.conflictApply']).click()

    expect(wrapper.emitted('resolve')).toEqual([[[], ['b1']]])
  })

  it('marks a block kept against a deletion and saves without a choice when nothing else overlaps', async () => {
    const wrapper = await mount({
      kind: 'overlap',
      stored: STORED,
      keep: {},
      fields: [],
      blocks: false,
      blockChoices: choices(
        [prose('b1', 'One'), prose('b2', 'Two')],
        [prose('b1', 'One'), prose('b2', 'Two mine')],
        [prose('b1', 'One')],
      ),
    })
    const text = dialog().textContent ?? ''
    expect(text).toContain(en['editor.conflictKeptBody'])
    expect(text).toContain(en['editor.conflictKeptHeading'])
    expect(text).toContain(en['editor.conflictBlockKeptMarker'])
    expect(text).toContain(en['editor.conflictBlockKeptMine'])
    expect(dialog().querySelector('[role="group"]')).toBeNull()

    button(en['editor.conflictApply']).click()
    expect(wrapper.emitted('resolve')).toEqual([[[], []]])
  })

  it('names a block like the block tree, by its alias, with its position as an addition', async () => {
    const plan = mergeBlockTrees(
      { blocks: [prose('b1', 'One')], aliases: { b1: 'Opening' } },
      { blocks: [prose('b1', 'One mine')], aliases: { b1: 'Opening' } },
      { blocks: [prose('b1', 'One theirs')], aliases: { b1: 'Opening' } },
    )
    if (plan.kind !== 'choose') throw new Error('expected a choice')
    await mount({ kind: 'overlap', stored: STORED, keep: {}, fields: [], blocks: false, blockChoices: plan })
    const group = dialog().querySelector('[role="group"]')
    expect(group?.getAttribute('aria-label')).toMatch(/ – Opening \(position 1\)$/)
  })

  it('says that a container stays because a block kept in it sits there', async () => {
    const columns = (left: BlockNode[]): BlockNode => ({ id: 'cols', type: 'columns', slots: { left } })
    await mount({
      kind: 'overlap',
      stored: STORED,
      keep: {},
      fields: [],
      blocks: false,
      blockChoices: choices([prose('x', 'X'), columns([])], [columns([prose('x', 'X')])], [prose('x', 'X')]),
    })
    expect(dialog().textContent).toContain(en['editor.conflictBlockKeptContainerMine'])
  })

  it('names the blocks a kept container loses and says whether the version history still holds them, as a warning when it does not', async () => {
    const columns = (left: BlockNode[]): BlockNode => ({ id: 'cols', type: 'columns', slots: { left } })
    const kept = () =>
      choices(
        [prose('x', 'X'), columns([prose('y', 'Unchanged neighbour')])],
        [columns([prose('x', 'X'), prose('y', 'Unchanged neighbour')])],
        [prose('x', 'X')],
      )
    const wrapper = await mount({
      kind: 'overlap',
      stored: STORED,
      keep: {},
      fields: [],
      blocks: false,
      blockChoices: kept(),
    })
    const note = dialog().querySelector('.conflict__kept .conflict__note:last-child')?.textContent ?? ''
    expect(note).toMatch(/Deleted as in the saved version: “.*Unchanged neighbour”\./)
    expect(note).toContain(en['editor.conflictBlockRemovedHistory'])
    expect(dialog().querySelector('.conflict__kept .ui-alert')).toBeNull()
    wrapper.unmount()

    await mount(
      { kind: 'overlap', stored: STORED, keep: {}, fields: [], blocks: false, blockChoices: kept() },
      { hasRevisions: false },
    )
    expect(dialog().querySelector('.conflict__kept .ui-alert--warning')?.textContent).toContain(
      en['editor.conflictBlockRemovedNoHistory'],
    )
    expect(dialog().querySelector('.conflict__kept .conflict__note:not(.ui-alert *)')?.textContent).not.toContain(
      en['editor.conflictBlockRemovedNoHistory'],
    )
    expect(dialog().querySelector('.conflict__kept .ui-alert--warning')?.getAttribute('role')).toBe('note')
  })

  it('says in one text that blocks need a choice and others stay, and explains the kept blocks in their own section', async () => {
    await mount({
      kind: 'overlap',
      stored: STORED,
      keep: {},
      fields: [],
      blocks: false,
      blockChoices: choices(
        [prose('b1', 'One'), prose('b2', 'Two')],
        [prose('b1', 'One mine'), prose('b2', 'Two mine')],
        [prose('b1', 'One theirs')],
      ),
    })
    const text = dialog().textContent ?? ''
    expect(text).toContain(en['editor.conflictBodyMixed'])
    expect(text).not.toContain(en['editor.conflictBodyBlocks'])
    expect(text).toContain(en['editor.conflictKeptExplain'])
    expect(
      document.getElementById(button(en['editor.conflictApply']).getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe(`${en['editor.conflictChooseHintBlocks']} ${en['editor.conflictOpenCount_one'].replace('{n}', '1')}`)
    expect([...dialog().querySelectorAll('h3')].map((heading) => heading.textContent)).toEqual([
      en['editor.conflictChooseHeading'],
      en['editor.conflictKeptHeading'],
    ])
  })

  it('names the parent and slot of a block in a slot and counts its position among its siblings', async () => {
    const columns = (left: BlockNode[]): BlockNode => ({ id: 'cols', type: 'columns', slots: { left } })
    await mount({
      kind: 'overlap',
      stored: STORED,
      keep: {},
      fields: [],
      blocks: false,
      blockChoices: choices(
        [columns([prose('x', 'X'), prose('y', 'Y')])],
        [columns([prose('x', 'X'), prose('y', 'Y mine')])],
        [columns([prose('x', 'X'), prose('y', 'Y theirs')])],
      ),
    })
    const name = dialog().querySelector('[role="group"]')?.getAttribute('aria-label') ?? ''
    expect(name).toMatch(/\(position 2 in .+\)$/)
  })

  it('says so when the block deleted in the form stays because it was edited in the saved version', async () => {
    await mount({
      kind: 'overlap',
      stored: STORED,
      keep: {},
      fields: [],
      blocks: false,
      blockChoices: choices(
        [prose('b1', 'One'), prose('b2', 'Two')],
        [prose('b1', 'One')],
        [prose('b1', 'One'), prose('b2', 'Two theirs')],
      ),
    })
    expect(dialog().textContent).toContain(en['editor.conflictBlockKeptStored'])
  })

  it('offers no choice between whole block trees: it loads the stored version, or saves the own one after saying what it replaces', async () => {
    const wrapper = await mount({ kind: 'overlap', stored: STORED, keep: {}, fields: ['title'], blocks: true })
    expect(dialog().textContent).toContain(en['editor.conflictBlocksTitle'])
    expect(dialog().textContent).toContain(`${en['editor.conflictBlocks']}, Title`)
    expect(dialog().textContent).toContain(en['editor.conflictBlocksChoice'])
    expect(dialog().querySelector('[role="group"]')).toBeNull()
    expect(dialog().textContent).not.toContain(en['editor.conflictApply'])

    button(en['editor.conflictLoadStored']).click()
    button(en['editor.conflictKeepEditing']).click()
    expect(wrapper.emitted('takeStored')).toHaveLength(1)
    expect(wrapper.emitted('close')).toHaveLength(1)

    button(en['editor.conflictSaveMine']).click()
    await nextTick()
    expect(wrapper.emitted('saveMine')).toBeUndefined()
    expect(dialog().textContent).toContain(
      en['editor.conflictSaveMineConfirm'].replace('{fields}', `${en['editor.conflictBlocks']}, Title`),
    )
    expect(dialog().textContent).toContain(en['editor.conflictSaveMineRevisions'])
    button(en['editor.conflictSaveMine']).click()
    expect(wrapper.emitted('saveMine')).toHaveLength(1)
  })

  it('says that a type without a version history loses the replaced version', async () => {
    await mount({ kind: 'overlap', stored: STORED, keep: {}, fields: [], blocks: true }, { hasRevisions: false })
    button(en['editor.conflictSaveMine']).click()
    await nextTick()
    expect(dialog().textContent).toContain(en['editor.conflictSaveMineNoRevisions'])
  })

  it('stays open while it saves, whatever closes it', async () => {
    const wrapper = await mount({ kind: 'gone' }, { busy: true })

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    dialog().querySelector<HTMLButtonElement>('[data-test="dialog-close"]')?.click()
    await nextTick()

    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('is only as wide as its short text needs for a record that is gone, and wide for two versions side by side', async () => {
    const gone = await mount({ kind: 'gone' })
    expect(dialog().classList).toContain('ui-dialog__content--md')
    gone.unmount()
    await mount({ kind: 'overlap', stored: STORED, keep: {}, fields: ['title'], blocks: false })
    expect(dialog().classList).toContain('ui-dialog__content--lg')
  })

  it('draws the way out with a border where it is the only button', async () => {
    await mount({ kind: 'gone' }, { canRecreate: false })
    expect(button(en['editor.conflictKeepEditing']).classList).toContain('ui-button--secondary')
  })

  it('draws the way out without a border beside another action', async () => {
    await mount({ kind: 'gone' })
    expect(button(en['editor.conflictKeepEditing']).classList).toContain('ui-button--ghost')
  })

  it('offers no creating again to an account that may not create the record', async () => {
    await mount({ kind: 'gone' }, { canRecreate: false })
    expect(dialog().textContent).toContain(en['editor.conflictGoneBodyNoCreate'])
    expect(dialog().textContent).not.toContain(en['editor.conflictRecreate'])
  })

  it('offers to create a deleted record again from the form', async () => {
    const wrapper = await mount({ kind: 'gone' })
    expect(dialog().textContent).toContain(en['editor.conflictGoneBody'])

    button(en['editor.conflictRecreate']).click()

    expect(wrapper.emitted('recreate')).toHaveLength(1)
  })
})

describe('links and the SEO area in the conflict dialog', () => {
  it('shows their values in words, each changed SEO part on its own line', async () => {
    const fields: Record<string, SerializedField> = {
      cta: { type: 'link', label: 'Button', required: false, unique: false },
      seo: { type: 'json', label: 'SEO', required: false, unique: false },
    }
    const stored = {
      row: { id: 'p1', createdAt: 1, updatedAt: 9 },
      values: { cta: { type: 'external', url: 'https://example.org/a' }, seo: { title: 'Old', description: 'Same' } },
      updatedAt: 9,
    }
    const mine = {
      cta: { type: 'external', url: 'https://example.org/b', label: 'More' },
      seo: { title: 'New', description: 'Same', noindex: true },
    }
    const conflict: SaveConflict = { kind: 'overlap', stored, keep: {}, fields: ['cta', 'seo'], blocks: false }
    const props = {
      conflict,
      fields,
      values: mine,
      blocksField: 'body',
      busy: false,
      canRecreate: true,
      hasRevisions: true,
    }
    const wrapper = await mountSuspended(EditorConflictDialog, { props, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    const values = [...dialog().querySelectorAll('dd')].map((el) => el.textContent?.trim())
    expect(values).toEqual([
      'https://example.org/a',
      'https://example.org/b; Link text: More',
      'Meta title: Old\nHide from search engines: No',
      'Meta title: New\nHide from search engines: Yes',
    ])
  })
})

describe('the heading of the SEO area in the conflict dialog', () => {
  it('heads the SEO field as the form does', async () => {
    const fields: Record<string, SerializedField> = {
      seo: { type: 'json', label: 'SEO', required: false, unique: false },
    }
    const stored = { row: { id: 'p1', createdAt: 1, updatedAt: 9 }, values: { seo: { title: 'Old' } }, updatedAt: 9 }
    const conflict: SaveConflict = { kind: 'overlap', stored, keep: {}, fields: ['seo'], blocks: false }
    const wrapper = await mountSuspended(EditorConflictDialog, {
      props: {
        conflict,
        fields,
        values: { seo: { title: 'New' } },
        blocksField: 'body',
        busy: false,
        canRecreate: true,
        hasRevisions: true,
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    expect(dialog().querySelector('.conflict__label')?.textContent).toBe(en['seo.sectionLabel'])
  })
})
