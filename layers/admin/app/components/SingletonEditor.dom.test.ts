import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import SingletonEditor from './SingletonEditor.vue'

const stubs = { KestrelCollectionEditor: true, KestrelRedirectsAuto: true, KestrelEditorStatus: true }

const calls: string[] = []
const WritableEditor = defineComponent({
  setup(_props, { expose }) {
    expose({ canWrite: true, canUndo: true, canRedo: false, saving: false, canSave: false, dirty: false, undo: () => calls.push('undo'), redo: () => calls.push('redo') })
    return () => h('div')
  },
})

function stubMatchMedia(matches: boolean) {
  window.matchMedia = (media: string) => ({
    matches, media, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })
}

async function mountWritable(phone: boolean) {
  stubMatchMedia(phone)
  calls.length = 0
  const wrapper = await mountSuspended(SingletonEditor, {
    props: { collection: 'settings', title: 'Settings' },
    global: { stubs: { ...stubs, KestrelCollectionEditor: WritableEditor } },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await nextTick()
  return wrapper
}

async function mountFor(collection: string) {
  stubMatchMedia(false)
  return mountSuspended(SingletonEditor, { props: { collection, title: collection }, global: { stubs } })
}

describe('SingletonEditor', () => {
  it('keeps the redirects editor at its content height above the automatic redirects', async () => {
    const wrapper = await mountFor('redirects')
    expect(wrapper.get('.singleton').classes()).toContain('singleton--stacked')
    wrapper.unmount()
  })

  it('lets the editor of any other singleton shrink to the available height', async () => {
    const wrapper = await mountFor('settings')
    expect(wrapper.get('.singleton').classes()).not.toContain('singleton--stacked')
    wrapper.unmount()
  })

  it('shows undo and redo with their shortcuts in the header on a desktop viewport', async () => {
    const wrapper = await mountWritable(false)
    expect(wrapper.get(`[aria-label="${en['history.undo']}"]`).attributes('aria-keyshortcuts')).toBe('Control+Z Meta+Z')
    expect(wrapper.get(`[aria-label="${en['history.redo']}"]`).attributes('disabled')).toBeDefined()
    expect(wrapper.find(`[aria-label="${en['editor.moreActions']}"]`).exists()).toBe(false)
  })

  it('moves undo and redo into an overflow menu on a phone viewport, as the record editor does', async () => {
    const wrapper = await mountWritable(true)
    expect(wrapper.find(`[aria-label="${en['history.undo']}"]`).exists()).toBe(false)
    await wrapper.get(`[aria-label="${en['editor.moreActions']}"]`).trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    const items = Array.from(document.querySelectorAll<HTMLElement>('.ui-menu__item'))
    expect(items.map((el) => el.textContent)).toEqual([en['history.undo'], en['history.redo']])
    expect(items[1]?.getAttribute('aria-disabled')).toBe('true')
    items[0]?.click()
    await vi.waitFor(() => expect(calls).toEqual(['undo']))
  })

  it('puts its actions into the bar of the page instead of a bar of its own when the page names one', async () => {
    stubMatchMedia(false)
    const target = document.createElement('div')
    target.id = 'page-bar-actions'
    document.body.append(target)
    onTestFinished(() => target.remove())
    const wrapper = await mountSuspended(SingletonEditor, {
      props: { collection: 'settings', title: 'Settings', actionsTo: '#page-bar-actions' },
      global: { stubs: { ...stubs, KestrelCollectionEditor: WritableEditor } },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(target.querySelector(`[aria-label="${en['history.undo']}"]`)).not.toBeNull())
    expect(wrapper.find('.singleton__bar').exists()).toBe(false)
  })
})
