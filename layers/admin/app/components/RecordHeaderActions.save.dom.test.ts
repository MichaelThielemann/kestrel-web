import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest'
import { nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import RecordHeaderActions from './RecordHeaderActions.vue'

const baseProps = {
  showHistory: true,
  saving: false,
  canUndo: false,
  canRedo: false,
  canSave: false,
  canWrite: true,
  canDelete: true,
  canDuplicate: false,
  duplicating: false,
  deleting: false,
  formId: 'test-form',
  workflow: { field: 'status', live: 'live', draft: 'draft' },
  canPublish: true,
  published: false,
  publishBlocked: false,
  dirty: false,
  status: 'draft',
  deliveryEnabled: false,
  delivery: null,
  deliveryLoading: false,
  deliveryWait: null,
  locale: 'en',
  publicUrl: '',
}

async function mount(props: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(RecordHeaderActions, {
    props: { ...baseProps, ...props },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await nextTick()
  return wrapper
}

const save = (wrapper: Awaited<ReturnType<typeof mount>>) => wrapper.get('button[type="submit"]')
const headWords = (wrapper: Awaited<ReturnType<typeof mount>>) =>
  wrapper
    .findAll(
      '.editor-status-behind, .editor-status-copy:not([aria-hidden]) .editor-status-copy__badge, .editor-status__word',
    )
    .map((word) => word.text())

describe('RecordHeaderActions save button', () => {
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

  it('says saved on a stored entry without changes, and no word stands beside it', async () => {
    const wrapper = await mount({ savedAt: Date.now() - 120_000 })

    expect(save(wrapper).text()).toBe(en['editorStatus.word.saved'])
    expect(save(wrapper).attributes('aria-disabled')).toBe('true')
    expect(save(wrapper).attributes('disabled')).toBeUndefined()
    expect(headWords(wrapper)).toEqual([])
  })

  it('offers to save changes, and no word stands beside it', async () => {
    const wrapper = await mount({ dirty: true, canSave: true })

    expect(save(wrapper).text()).toBe(en['common.save'])
    expect(save(wrapper).attributes('aria-disabled')).toBeUndefined()
    expect(headWords(wrapper)).toEqual([])
  })

  it('offers nothing on a new entry without input', async () => {
    const wrapper = await mount({ canSave: true, neverSaved: true })

    expect(save(wrapper).text()).toBe(en['common.save'])
    expect(save(wrapper).attributes('aria-disabled')).toBe('true')
  })

  it('says it is saving, but not while a step saves along', async () => {
    const wrapper = await mount({ dirty: true, canSave: true, saving: true })
    expect(save(wrapper).text()).toBe(en['editorStatus.word.saving'])

    await wrapper.setProps({ stepping: 'publish' })
    expect(save(wrapper).text()).toBe(en['common.save'])
    expect(save(wrapper).attributes('aria-disabled')).toBe('true')
  })

  it('offers to save again after a save failed', async () => {
    const wrapper = await mount({ dirty: true, canSave: true, saving: true })

    await wrapper.setProps({ saving: false })

    expect(save(wrapper).text()).toBe(en['common.save'])
    expect(save(wrapper).attributes('aria-disabled')).toBeUndefined()
  })

  it('shows the older version beside the button, also while the form has changes', async () => {
    const wrapper = await mount({ dirty: true, canSave: true, behind: true })

    expect(headWords(wrapper)).toEqual([en['editorStatus.word.behind']])
  })

  it('shows changes that are not live beside the button, whatever the button says', async () => {
    const wrapper = await mount({
      copy: {
        live: true,
        pending: true,
        mayApply: true,
        canApply: true,
        canDiscard: true,
        blocked: null,
        applying: false,
      },
      savesCopy: true,
    })

    expect(save(wrapper).text()).toBe(en['editorStatus.word.saved'])
    expect(headWords(wrapper)).toEqual([en['workingCopy.word.saved']])

    await wrapper.setProps({ dirty: true, canSave: true })
    expect(headWords(wrapper)).toEqual([en['workingCopy.word.saved']])
  })

  it('says before the click that saving a live entry does not go live', async () => {
    const wrapper = await mount({
      copy: {
        live: true,
        pending: false,
        mayApply: true,
        canApply: false,
        canDiscard: false,
        blocked: null,
        applying: false,
      },
      savesCopy: true,
    })
    expect(headWords(wrapper)).toEqual([])

    await wrapper.setProps({ dirty: true, canSave: true })

    expect(headWords(wrapper)).toEqual([en['workingCopy.word.saved']])
  })

  it('keeps the way to the status details as a button of its own', async () => {
    const wrapper = await mount({ savedAt: Date.now() - 120_000 })
    const details = wrapper.get('.editor-status')

    expect(details.element.tagName).toBe('BUTTON')
    expect(details.attributes('aria-label')).toBe(en['editorStatus.details'])

    await details.trigger('click')
    await nextTick()
    expect(document.querySelector('.editor-status-detail__when')?.textContent).toBe(
      en['editorStatus.word.savedAgo'].replace('{time}', '2 min. ago'),
    )
  })

  it('announces a save once, through one live region', async () => {
    const wrapper = await mount({ dirty: true, canSave: true })

    await wrapper.setProps({ dirty: false, canSave: false })

    const spoken = wrapper
      .findAll('[aria-live], [role="status"]')
      .map((region) => region.text())
      .filter((text) => text !== '')
    expect(spoken).toEqual([en['editorStatus.detail.draft']])
  })
})
