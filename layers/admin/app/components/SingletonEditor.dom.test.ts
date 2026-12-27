import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { EditorExpose } from '../utils/editor-expose'
import SingletonActions from './SingletonActions.vue'
import SingletonEditor from './SingletonEditor.vue'

const stubs = { KestrelCollectionEditor: true, KestrelRedirectsAuto: true, KestrelEditorStatus: true }

const calls: string[] = []
const WritableEditor = defineComponent({
  emits: ['saved'],
  setup(_props, { expose }) {
    expose({
      values: {},
      canWrite: true,
      canUndo: true,
      canRedo: false,
      saving: false,
      canSave: false,
      dirty: false,
      undo: () => calls.push('undo'),
      redo: () => calls.push('redo'),
    })
    return () => h('div')
  },
})

function stubMatchMedia(matches: boolean) {
  window.matchMedia = (media: string) => ({
    matches,
    media,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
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
  return mountSuspended(SingletonEditor, {
    props: { collection, title: collection },
    global: { stubs: { ...stubs, KestrelCollectionEditor: WritableEditor } },
  })
}

describe('SingletonEditor', () => {
  it('keeps the redirects editor at its content height above the automatic redirects', async () => {
    const wrapper = await mountFor('redirects')
    expect(wrapper.get('.singleton').classes()).toContain('singleton--stacked')
    wrapper.unmount()
  })

  it('tells the automatic redirects of every save of the rules, which decide what of them is published', async () => {
    const wrapper = await mountFor('redirects')
    onTestFinished(() => wrapper.unmount())
    const list = () => wrapper.getComponent({ name: 'KestrelRedirectsAuto' })
    const before = Number(list().attributes('rule-saves') ?? list().attributes('rulesaves'))
    wrapper.getComponent(WritableEditor).vm.$emit('saved', {})
    await nextTick()
    expect(Number(list().attributes('rule-saves') ?? list().attributes('rulesaves'))).toBe(before + 1)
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

  it('drops its untitled bar for a reader, who has nothing to act on there', async () => {
    stubMatchMedia(false)
    const ReadOnlyEditor = defineComponent({
      setup(_props, { expose }) {
        expose({
          canWrite: false,
          canUndo: false,
          canRedo: false,
          saving: false,
          canSave: false,
          dirty: false,
          undo: () => {},
          redo: () => {},
        })
        return () => h('div')
      },
    })
    const mountAs = (heading: boolean) =>
      mountSuspended(SingletonEditor, {
        props: { collection: 'settings', title: 'Settings', heading },
        global: { stubs: { ...stubs, KestrelCollectionEditor: ReadOnlyEditor } },
      })
    const untitled = await mountAs(false)
    await nextTick()
    expect(untitled.find('.singleton__bar').exists()).toBe(false)
    untitled.unmount()
    const titled = await mountAs(true)
    await nextTick()
    expect(titled.get('.singleton__bar').text()).toContain('Settings')
    expect(titled.findAll('.admin-bar__actions button')).toHaveLength(0)
    titled.unmount()
  })

  it('leaves the bar to the page when asked, and exposes its editor for the page to render the actions', async () => {
    stubMatchMedia(false)
    const Page = defineComponent({
      setup() {
        const singleton = ref<{ editor: EditorExpose | null } | null>(null)
        return () =>
          h('div', [
            h(SingletonActions, { editor: singleton.value?.editor ?? null }),
            h(SingletonEditor, { ref: singleton, collection: 'settings', title: 'Settings', bar: false }),
          ])
      },
    })
    const wrapper = await mountSuspended(Page, {
      global: { stubs: { ...stubs, KestrelCollectionEditor: WritableEditor } },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.find('.singleton__bar').exists()).toBe(false)
    await vi.waitFor(() =>
      expect(wrapper.find(`.singleton-actions [aria-label="${en['history.undo']}"]`).exists()).toBe(true),
    )
  })
})
