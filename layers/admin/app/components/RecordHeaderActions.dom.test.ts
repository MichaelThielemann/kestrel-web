import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import RecordHeaderActions from './RecordHeaderActions.vue'

const workflow: Workflow = { field: 'status', live: 'live', draft: 'draft' }

const baseProps = {
  showHistory: true,
  saving: false,
  canUndo: true,
  canRedo: true,
  canSave: true,
  canWrite: true,
  canDelete: true,
  canDuplicate: false,
  duplicating: false,
  deleting: false,
  formId: 'test-form',
  workflow,
  canPublish: true,
  published: false,
  publishBlocked: false,
  dirty: false,
  status: 'draft',
  deliveryEnabled: true,
  delivery: [],
  deliveryLoading: false,
  deliveryWait: null,
  locale: 'en',
  publicUrl: '',
}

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

describe('RecordHeaderActions', () => {
  it('shows every action inline on a desktop viewport, with both status lamps and their text labels', async () => {
    stubMatchMedia(false)
    const wrapper = await mountSuspended(RecordHeaderActions, { props: baseProps, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(wrapper.find(`[aria-label="${en['revisions.open']}"]`).exists()).toBe(true)
    expect(wrapper.find(`[aria-label="${en['history.undo']}"]`).exists()).toBe(true)
    expect(wrapper.find(`[aria-label="${en['history.redo']}"]`).exists()).toBe(true)
    expect(wrapper.find(`[aria-label="${en['editor.moreActions']}"]`).exists()).toBe(false)

    expect(wrapper.text()).toContain(en['common.cancel'])
    expect(wrapper.text()).toContain(en['common.delete'])
    expect(wrapper.text()).toContain(en['common.save'])
    expect(wrapper.text()).toContain(en['common.publish'])

    const words = wrapper.findAll('.editor-status__word, .editor-status-live__word')
    expect(words).toHaveLength(2)
    for (const word of words) expect(word.text().length).toBeGreaterThan(0)
  })

  it('collapses history, undo, redo and the publish toggle into an overflow menu on a phone viewport', async () => {
    stubMatchMedia(true)
    const wrapper = await mountSuspended(RecordHeaderActions, { props: baseProps, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(wrapper.find(`[aria-label="${en['revisions.open']}"]`).exists()).toBe(false)
    expect(wrapper.find(`[aria-label="${en['history.undo']}"]`).exists()).toBe(false)
    expect(wrapper.find(`[aria-label="${en['history.redo']}"]`).exists()).toBe(false)
    expect(wrapper.text()).not.toContain(en['common.publish'])

    expect(wrapper.text()).toContain(en['common.cancel'])
    expect(wrapper.text()).toContain(en['common.delete'])
    expect(wrapper.text()).toContain(en['common.save'])

    const words = wrapper.findAll('.editor-status__word, .editor-status-live__word')
    expect(words).toHaveLength(2)
    for (const word of words) {
      expect(word.attributes('hidden')).toBeUndefined()
      expect(word.attributes('aria-hidden')).toBeUndefined()
    }

    const trigger = wrapper.find(`[aria-label="${en['editor.moreActions']}"]`)
    expect(trigger.exists()).toBe(true)
    await trigger.trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    const items = Array.from(document.querySelectorAll('.ui-menu__item')).map((el) => el.textContent)
    expect(items).toEqual([en['revisions.open'], en['history.undo'], en['history.redo'], en['common.publish']])
  })

  it('never marks the actions row itself as clipping overflow', async () => {
    stubMatchMedia(true)
    const wrapper = await mountSuspended(RecordHeaderActions, { props: baseProps, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(wrapper.classes()).not.toContain('u-overflow-hidden')
    expect(wrapper.attributes('style') ?? '').not.toContain('overflow')
  })

  it('hides save, and its "no changes" hint, without the write verb', async () => {
    stubMatchMedia(false)
    const wrapper = await mountSuspended(RecordHeaderActions, { props: { ...baseProps, canWrite: false, canSave: false }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(wrapper.find('button[type="submit"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain(en['editor.noChangesToSave'])
  })

  it('offers no undo or redo without the write verb, on a desktop viewport', async () => {
    stubMatchMedia(false)
    const wrapper = await mountSuspended(RecordHeaderActions, { props: { ...baseProps, canWrite: false, canSave: false }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(wrapper.find(`[aria-label="${en['history.undo']}"]`).exists()).toBe(false)
    expect(wrapper.find(`[aria-label="${en['history.redo']}"]`).exists()).toBe(false)
    expect(wrapper.find(`[aria-label="${en['revisions.open']}"]`).exists()).toBe(true)
  })

  it('shows the history entry directly on a phone when the menu would hold nothing else without the write verb', async () => {
    stubMatchMedia(true)
    const wrapper = await mountSuspended(RecordHeaderActions, { props: { ...baseProps, canWrite: false, canSave: false, workflow: undefined }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(wrapper.find(`[aria-label="${en['editor.moreActions']}"]`).exists()).toBe(false)
    await wrapper.get(`[aria-label="${en['revisions.open']}"]`).trigger('click')
    expect(wrapper.emitted('history')).toEqual([[]])
  })

  it('offers duplicate inline on a desktop viewport only when allowed, and asks the page to duplicate', async () => {
    stubMatchMedia(false)
    const without = await mountSuspended(RecordHeaderActions, { props: baseProps, attachTo: document.body })
    expect(without.find(`[aria-label="${en['editor.duplicate']}"]`).exists()).toBe(false)
    without.unmount()

    const wrapper = await mountSuspended(RecordHeaderActions, { props: { ...baseProps, canDuplicate: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    const button = wrapper.get(`[aria-label="${en['editor.duplicate']}"]`)
    await button.trigger('click')
    expect(wrapper.emitted('duplicate')).toEqual([[]])
  })

  it('disables duplicate while the record saves', async () => {
    stubMatchMedia(false)
    const wrapper = await mountSuspended(RecordHeaderActions, { props: { ...baseProps, canDuplicate: true, saving: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    expect(wrapper.get(`[aria-label="${en['editor.duplicate']}"]`).attributes('disabled')).toBeDefined()
  })

  it('lists duplicate in the overflow menu on a phone viewport and asks the page to duplicate', async () => {
    stubMatchMedia(true)
    const wrapper = await mountSuspended(RecordHeaderActions, { props: { ...baseProps, canDuplicate: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    await wrapper.get(`[aria-label="${en['editor.moreActions']}"]`).trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    const items = Array.from(document.querySelectorAll('.ui-menu__item'))
    expect(items.map((el) => el.textContent)).toEqual([en['revisions.open'], en['history.undo'], en['history.redo'], en['editor.duplicate'], en['common.publish']])
    items.find((el) => el.textContent === en['editor.duplicate'])!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => expect(wrapper.emitted('duplicate')).toEqual([[]]))
  })

  it('turns save into creating the record again and takes delete and publish away from a record deleted meanwhile', async () => {
    stubMatchMedia(false)
    const wrapper = await mountSuspended(RecordHeaderActions, { props: { ...baseProps, gone: true, canRecreate: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    const button = (name: string) => wrapper.findAll('button').find((el) => el.text() === name)
    expect(button(en['common.save'])).toBeUndefined()
    expect(button(en['editor.conflictRecreate'])?.attributes('type')).toBe('submit')
    expect(button(en['common.delete'])?.attributes('disabled')).toBeDefined()
    expect(button(en['common.publish'])?.attributes('disabled')).toBeDefined()
  })
})
