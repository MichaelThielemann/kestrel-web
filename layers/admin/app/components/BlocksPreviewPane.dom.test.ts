import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished } from 'vitest'
import { nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import { PAGE_PREVIEW_KEY, usePagePreviewPreference } from '../composables/usePagePreviewPreference'
import BlocksPreviewPane from './BlocksPreviewPane.vue'

function stubMatchMedia(matches: boolean) {
  const base: MediaQueryList = {
    matches,
    media: '',
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }
  window.matchMedia = (media: string) => ({ ...base, media })
}

async function mountPane(phone: boolean) {
  stubMatchMedia(phone)
  const added: Element[] = []
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node instanceof Element)
          added.push(...(node.matches('.block-preview') ? [node] : node.querySelectorAll('.block-preview')))
      }
    }
  })
  observer.observe(document.body, { childList: true, subtree: true })
  onTestFinished(() => observer.disconnect())
  const wrapper = await mountSuspended(BlocksPreviewPane, { props: { content: [] }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await nextTick()
  return Object.assign(wrapper, { mountedPreviews: () => added.length })
}

describe('BlocksPreviewPane', () => {
  afterEach(() => {
    usePagePreviewPreference().value = false
    localStorage.removeItem(PAGE_PREVIEW_KEY)
  })

  it('shows the preview without a toggle on a wide viewport', async () => {
    const wrapper = await mountPane(false)

    expect(wrapper.find('.block-preview').exists()).toBe(true)
    expect(wrapper.find('.editor3__preview-toggle').exists()).toBe(false)
    expect(wrapper.classes()).not.toContain('editor3__preview--phone')
  })

  it('mounts the preview on a wide viewport', async () => {
    const wrapper = await mountPane(false)
    await new Promise((resolve) => setTimeout(resolve))

    expect(wrapper.mountedPreviews()).toBeGreaterThan(0)
  })

  it('never mounts the preview on a phone while the preview is closed', async () => {
    const wrapper = await mountPane(true)
    await new Promise((resolve) => setTimeout(resolve))

    expect(wrapper.mountedPreviews()).toBe(0)
  })

  it('starts collapsed behind a toggle on a phone, with the state in aria-expanded', async () => {
    const wrapper = await mountPane(true)

    const toggle = wrapper.get('.editor3__preview-toggle')
    expect(toggle.text()).toBe(en['preview.show'])
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.attributes('aria-controls')).toBeUndefined()
    expect(wrapper.find('.block-preview').exists()).toBe(false)
    expect(wrapper.classes()).toContain('editor3__preview--phone')
  })

  it('opens and closes the preview from the toggle and remembers the choice in this browser', async () => {
    const wrapper = await mountPane(true)
    const toggle = wrapper.get('.editor3__preview-toggle')

    await toggle.trigger('click')
    expect(toggle.text()).toBe(en['preview.hide'])
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(toggle.attributes('aria-controls')).toBe('editor3-preview')
    expect(wrapper.get('.block-preview').attributes('id')).toBe('editor3-preview')
    expect(localStorage.getItem(PAGE_PREVIEW_KEY)).toBe('on')

    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.attributes('aria-controls')).toBeUndefined()
    expect(wrapper.find('.block-preview').exists()).toBe(false)
    expect(localStorage.getItem(PAGE_PREVIEW_KEY)).toBe('off')
  })

  it('starts open on a phone when the browser remembers an open preview, the toggle before the preview', async () => {
    usePagePreviewPreference().value = true
    const wrapper = await mountPane(true)
    const children = wrapper.findAll(':scope > *').map((child) => child.classes())

    expect(wrapper.get('.editor3__preview-toggle').attributes('aria-expanded')).toBe('true')
    expect(children[0]).toContain('editor3__preview-toggle')
    expect(children[1]).toContain('block-preview')
  })
})
