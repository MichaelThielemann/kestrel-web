import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { SingletonActionsEditor } from '../utils/editor-expose'
import SingletonActions from './SingletonActions.vue'

function editor(overrides: Partial<SingletonActionsEditor>): SingletonActionsEditor {
  return {
    dirty: false,
    canSave: false,
    canWrite: true,
    saving: false,
    canUndo: false,
    canRedo: false,
    undo: () => {},
    redo: () => {},
    workflow: undefined,
    savedStatus: '',
    gone: false,
    canRecreate: false,
    formId: 'settings-form',
    ...overrides,
  }
}

describe('SingletonActions', () => {
  const phone = { on: false }
  beforeEach(() => {
    phone.on = false
    window.matchMedia = (media: string) => ({
      matches: phone.on && media === '(max-width: 640px)',
      media,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })
  })

  it('submits the form the editor names', async () => {
    const wrapper = await mountSuspended(SingletonActions, { props: { editor: editor({ canSave: true }) } })
    expect(wrapper.get('button[type="submit"]').attributes('form')).toBe('settings-form')
  })

  it('shows nothing to a reader who may not write', async () => {
    const wrapper = await mountSuspended(SingletonActions, { props: { editor: editor({ canWrite: false }) } })
    expect(wrapper.text()).toBe('')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('puts the more-actions menu last on a phone, after save', async () => {
    phone.on = true
    const wrapper = await mountSuspended(SingletonActions, { props: { editor: editor({ canSave: true }) } })
    const labels = wrapper.findAll('button').map((button) => button.attributes('aria-label') ?? button.text())
    expect(labels.at(-1)).toBe(en['editor.moreActions'])
    expect(labels.slice(-3, -1)).toEqual([en['common.save'], en['editorStatus.details']])
  })

  it('keeps the more-actions menu of a phone disabled while there is nothing to undo or redo', async () => {
    phone.on = true
    const wrapper = await mountSuspended(SingletonActions, { props: { editor: editor({ canSave: true }) } })
    expect(wrapper.get(`button[aria-label="${en['editor.moreActions']}"]`).attributes('disabled')).toBeDefined()
  })

  it('enables the more-actions menu of a phone once there is something to undo', async () => {
    phone.on = true
    const wrapper = await mountSuspended(SingletonActions, {
      props: { editor: editor({ canSave: true, canUndo: true }) },
    })
    expect(wrapper.get(`button[aria-label="${en['editor.moreActions']}"]`).attributes('disabled')).toBeUndefined()
  })

  it('comes with save first in the document where the page head puts the primary button first', async () => {
    const wrapper = await mountSuspended(SingletonActions, {
      props: { editor: editor({ canSave: true, canUndo: true }), primaryFirst: true },
    })
    const labels = wrapper.findAll('button').map((button) => button.attributes('aria-label') ?? button.text())
    expect(labels[0]).toBe(en['common.save'])
  })
})

describe('SingletonActions save button', () => {
  it('says saved without changes, and no word stands beside it', async () => {
    const wrapper = await mountSuspended(SingletonActions, {
      props: { editor: editor({ expectedUpdatedAt: Date.now() - 60_000 }) },
    })
    const button = wrapper.get('button[type="submit"]')

    expect(button.text()).toBe(en['editorStatus.word.saved'])
    expect(button.attributes('aria-disabled')).toBe('true')
    expect(button.attributes('disabled')).toBeUndefined()
    expect(wrapper.find('.editor-status__word').exists()).toBe(false)
  })

  it('offers to save changes', async () => {
    const wrapper = await mountSuspended(SingletonActions, {
      props: { editor: editor({ dirty: true, canSave: true }) },
    })

    expect(wrapper.get('button[type="submit"]').text()).toBe(en['common.save'])
    expect(wrapper.get('button[type="submit"]').attributes('aria-disabled')).toBeUndefined()
  })
})
