import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it } from 'vitest'
import type { SingletonActionsEditor } from '../utils/editor-expose'
import SingletonActions from './SingletonActions.vue'

function editor(overrides: Partial<SingletonActionsEditor>): SingletonActionsEditor {
  return {
    dirty: false, canSave: false, canWrite: true, saving: false, canUndo: false, canRedo: false,
    undo: () => {}, redo: () => {}, workflow: undefined, savedStatus: '', gone: false, canRecreate: false, formId: 'settings-form',
    ...overrides,
  }
}

describe('SingletonActions', () => {
  beforeEach(() => {
    window.matchMedia = (media: string) => ({
      matches: false,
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
})
