import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { SaveConflict } from '../utils/save-conflict'
import EditorConflictDialog from './EditorConflictDialog.vue'

const FIELDS: Record<string, SerializedField> = {
  title: { type: 'text', label: 'Title', required: false, unique: false },
  intro: { type: 'richtext', label: 'Intro', required: false, unique: false },
  featured: { type: 'boolean', label: 'Featured', required: false, unique: false },
}

const STORED = { row: { id: 'p1', createdAt: 1, updatedAt: 9 }, values: { title: 'Their title', intro: '<p>Their <strong>intro</strong></p>', featured: true }, updatedAt: 9 }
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

async function mount(conflict: SaveConflict, over: { busy?: boolean, canRecreate?: boolean, hasRevisions?: boolean } = {}) {
  const props = { conflict, fields: FIELDS, values: OWN, blocksField: 'body', busy: false, canRecreate: true, hasRevisions: true, ...over }
  const wrapper = await mountSuspended(EditorConflictDialog, { props, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await nextTick()
  return wrapper
}

describe('EditorConflictDialog', () => {
  it('shows both versions of every overlapping field in readable form, marks the chosen one with a check and saves only after each field got a choice', async () => {
    const wrapper = await mount({ kind: 'overlap', stored: STORED, keep: {}, fields: ['title', 'intro'], blocks: false })
    const text = dialog().textContent ?? ''
    expect(text).toContain('Their title')
    expect(text).toContain('My title')
    expect(text).toContain('Their intro')
    expect(text).not.toContain('<strong>')
    const apply = button(en['editor.conflictApply'])
    expect(apply.disabled).toBe(true)
    expect(document.getElementById(apply.getAttribute('aria-describedby') ?? '')?.textContent).toBe(en['editor.conflictChooseHint'])

    groupButton('Title', en['editor.conflictTakeMine']).click()
    await nextTick()
    expect(groupButton('Title', en['editor.conflictTakeMine']).querySelector('svg')).not.toBeNull()
    expect(groupButton('Title', en['editor.conflictTakeStored']).querySelector('svg')).toBeNull()
    expect(button(en['editor.conflictApply']).disabled).toBe(true)
    groupButton('Intro', en['editor.conflictTakeStored']).click()
    await nextTick()
    button(en['editor.conflictApply']).click()

    expect(wrapper.emitted('resolve')).toEqual([[['title']]])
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
    expect(dialog().textContent).toContain(en['editor.conflictSaveMineConfirm'].replace('{fields}', `${en['editor.conflictBlocks']}, Title`))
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
