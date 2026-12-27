import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import SingletonActions from './SingletonActions.vue'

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

describe('SingletonActions status of a form that is not stored', () => {
  it('does not say that all is saved for a form never stored', async () => {
    const wrapper = await mountSuspended(SingletonActions, {
      props: {
        editor: {
          dirty: false,
          canSave: true,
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
          notStored: true,
        },
      },
    })
    expect(wrapper.get('.editor-status-sr').text()).toBe(en['editorStatus.detail.neverSaved'])
    wrapper.unmount()
  })
})
