import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import type { WorkingCopyState } from '../utils/working-copy'
import RecordHeaderActions from './RecordHeaderActions.vue'

const workflow: Workflow = { field: 'status', live: 'published', draft: 'draft' }
const idle: WorkingCopyState = {
  pending: false,
  mine: false,
  live: true,
  canApply: false,
  canDiscard: false,
  blocked: null,
  applying: false,
  discarding: false,
}
const baseProps = {
  showHistory: false,
  saving: false,
  canUndo: false,
  canRedo: false,
  canSave: true,
  canWrite: true,
  canDelete: false,
  canDuplicate: false,
  duplicating: false,
  deleting: false,
  formId: 'test-form',
  workflow,
  canPublish: true,
  published: true,
  publishBlocked: false,
  dirty: false,
  status: 'published',
  deliveryEnabled: false,
  delivery: [],
  deliveryLoading: false,
  deliveryWait: null,
  locale: 'en',
  publicUrl: '',
}

function stubMatchMedia(phone: boolean) {
  window.matchMedia = (media: string) => ({
    matches: phone && media === '(max-width: 640px)',
    media,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
}

async function mount(props: Record<string, unknown>, phone = false) {
  stubMatchMedia(phone)
  const wrapper = await mountSuspended(RecordHeaderActions, {
    props: { ...baseProps, ...props },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await nextTick()
  return wrapper
}

describe('RecordHeaderActions with a working copy', () => {
  it('shows the short labels and names both buttons after the copy, starting with the visible word', async () => {
    const wrapper = await mount({ savesCopy: true, copy: { ...idle, pending: true, canApply: true, canDiscard: true } })
    const save = wrapper.get('button[type="submit"]')
    const apply = wrapper.get('[data-test="working-copy-apply"]')
    expect(save.text()).toBe(en['common.save'])
    expect(save.attributes('aria-label')).toBe(en['workingCopy.saveName'])
    expect(apply.text()).toBe(en['common.publish'])
    expect(apply.attributes('aria-label')).toBe(en['workingCopy.applyName'])
    expect(en['workingCopy.saveName'].startsWith(en['common.save'])).toBe(true)
    expect(en['workingCopy.applyName'].startsWith(en['common.publish'])).toBe(true)
  })

  it('explains in the status details what saving a live entry does, and what the copy is once there is one', async () => {
    const wrapper = await mount({ savesCopy: true, copy: idle })
    const said = () => document.querySelector('.editor-status-details__copy')?.textContent?.trim()
    await wrapper.get('.editor-status').trigger('click')
    await vi.waitFor(() => expect(said()).toBe(en['workingCopy.info.live']))
    await wrapper.setProps({ copy: { ...idle, pending: true, mine: true }, dirty: true })
    await vi.waitFor(() => expect(said()).toBe(en['workingCopy.info.copy']))
    await wrapper.setProps({ dirty: false })
    await vi.waitFor(() => expect(said()).toBeUndefined())
    expect(document.querySelector('.editor-status-details')?.textContent).toContain(en['workingCopy.detail.saved'])
  })

  it('explains nothing of a copy on an entry that is not live', async () => {
    const wrapper = await mount({ copy: { ...idle, live: false, pending: true } })
    await wrapper.get('.editor-status').trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.editor-status-detail__text')).not.toBeNull())
    expect(document.querySelector('.editor-status-details__copy')).toBeNull()
  })

  it('says beside the button that the changes are not live, and nothing beside it for a draft with a leftover copy', async () => {
    for (const [live, words] of [
      [true, [en['workingCopy.word.saved']]],
      [false, []],
    ] as const) {
      const wrapper = await mount({ copy: { ...idle, live, pending: true }, status: live ? 'published' : 'draft' })
      expect(
        wrapper
          .findAll('.editor-status-copy:not([aria-hidden]) .editor-status-copy__badge')
          .map((badge) => badge.text()),
      ).toEqual(words)
      wrapper.unmount()
    }
  })

  it('shows the apply button of a live entry before there is a copy, disabled, for whoever may publish or not', async () => {
    for (const mayApply of [true, false]) {
      const wrapper = await mount({ savesCopy: true, copy: { ...idle, mayApply } })
      const button = wrapper.get('[data-test="working-copy-apply"]')
      expect(button.attributes('disabled')).toBeDefined()
      expect(button.text()).toBe(en['common.publish'])
      expect(button.attributes('aria-label')).toBe(en['workingCopy.applyName'])
    }
  })

  it('shows no apply button without a copy and keeps the ordinary save', async () => {
    const wrapper = await mount({ copy: idle })
    expect(wrapper.find('[data-test="working-copy-apply"]').exists()).toBe(false)
    expect(wrapper.get('button[type="submit"]').text()).toBe(en['common.save'])
  })

  it('asks the page to apply, and disables the button once the same person was refused', async () => {
    const wrapper = await mount({ copy: { ...idle, pending: true, canApply: true } })
    await wrapper.get('[data-test="working-copy-apply"]').trigger('click')
    expect(wrapper.emitted('apply')).toHaveLength(1)
    await wrapper.setProps({ copy: { ...idle, pending: true, canApply: true, blocked: 'sameActor' } })
    expect(wrapper.get('[data-test="working-copy-apply"]').attributes('disabled')).toBeDefined()
  })

  it('shows the apply button disabled with a reason when the person lacks the right to publish', async () => {
    const wrapper = await mount({ copy: { ...idle, pending: true, canApply: false, blocked: 'noRight' } })
    expect(wrapper.get('[data-test="working-copy-apply"]').attributes('disabled')).toBeDefined()
  })

  it('names the reason on the disabled menu item that publishes the copy', async () => {
    const wrapper = await mount({ copy: { ...idle, pending: true, canApply: false, blocked: 'noRight' } }, true)
    await wrapper.get(`[aria-label="${en['editor.moreActions']}"]`).trigger('keydown', { key: 'ArrowDown' })
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    const item = Array.from(document.querySelectorAll<HTMLElement>('.ui-menu__item')).find((el) =>
      el.textContent?.trim().startsWith(en['common.publish']),
    )
    expect(item?.textContent).toContain(en['workingCopy.blockedNoRight'])
    expect(item?.textContent).not.toContain(en['workingCopy.apply'])
  })

  it('puts publishing first in the phone menu when it is possible to publish', async () => {
    const wrapper = await mount(
      {
        savesCopy: true,
        showHistory: true,
        canDelete: true,
        copy: { ...idle, pending: true, canApply: true, canDiscard: true },
      },
      true,
    )
    await wrapper.get(`[aria-label="${en['editor.moreActions']}"]`).trigger('keydown', { key: 'ArrowDown' })
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    expect(document.querySelector('.ui-menu__item')?.textContent?.trim()).toBe(en['common.publish'])
  })

  it('leaves publishing in its place in the phone menu while it is not possible', async () => {
    const wrapper = await mount(
      { savesCopy: true, showHistory: true, copy: { ...idle, pending: true, canApply: false, blocked: 'noRight' } },
      true,
    )
    await wrapper.get(`[aria-label="${en['editor.moreActions']}"]`).trigger('keydown', { key: 'ArrowDown' })
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    expect(document.querySelector('.ui-menu__item')?.textContent?.trim()).toBe(en['revisions.open'])
  })

  it('offers discarding in the menu of more actions, and asks the page to open its confirmation', async () => {
    const wrapper = await mount({ copy: { ...idle, pending: true, canDiscard: true } })
    await wrapper.get(`[aria-label="${en['editor.moreActions']}"]`).trigger('keydown', { key: 'ArrowDown' })
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    const item = Array.from(document.querySelectorAll<HTMLElement>('.ui-menu__item')).find((el) =>
      el.textContent?.includes(en['workingCopy.discard']),
    )
    expect(item).toBeDefined()
    item!.click()
    await vi.waitFor(() => expect(wrapper.emitted('discard')).toHaveLength(1))
  })
})
