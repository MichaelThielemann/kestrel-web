import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, reactive } from 'vue'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import MediaViewer from './MediaViewer.vue'
import { collectLeaveItems } from '../utils/account-state'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { currentQuestion } from '../composables/useConfirmQuestion'
import { leaveAndStay, tabCloseWarns } from '../utils/__fixtures__/leave-page'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'

const { schema, api } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en', 'de'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: { getMedia: { method: 'GET', path: '/media/:id' } },
  }
  const api = {
    calls: [] as { path: string; locale: unknown }[],
    answer: (_route: { method: string; path: string }, _opts?: { query?: Record<string, unknown> }): Promise<unknown> =>
      Promise.resolve(null),
  }
  return { schema, api }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport(
  'useAdminApi',
  () => () => (route: { method: string; path: string }, opts?: { query?: Record<string, unknown> }) => {
    api.calls.push({ path: route.path, locale: opts?.query?.locale })
    return api.answer(route, opts)
  },
)

function file(id: string, over: Partial<MediaItem> = {}): MediaItem {
  return {
    id,
    filename: `${id}.pdf`,
    folder: '',
    contentType: 'application/pdf',
    size: 1024,
    path: `/media/${id}/${id}.pdf`,
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: null,
    height: null,
    alt: `${id} alt`,
    title: `${id} title`,
    description: `${id} description`,
    variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
    focus: null,
    framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
    variants: [],
    ...over,
  }
}

const q = <T extends Element = HTMLElement>(selector: string) => document.body.querySelector<T>(selector)
const qa = <T extends Element = HTMLElement>(selector: string) =>
  Array.from(document.body.querySelectorAll<T>(selector))
const altInput = () => q<HTMLTextAreaElement>('#media-viewer-alt') ?? undefined
const titleInput = () => q<HTMLInputElement>('#media-viewer-title') ?? undefined
const toolInput = () => qa<HTMLInputElement>('.media-viewer__provenance input')[0]
const localeButton = (label: string) =>
  qa<HTMLButtonElement>('.media-viewer__meta-head button').find((b) => b.textContent?.trim() === label)
const closeButton = () =>
  qa<HTMLButtonElement>('.ui-dialog__footer button').find((b) => b.textContent?.trim() === en['common.close'])
const saveButton = () => qa<HTMLButtonElement>('.ui-dialog__footer .ui-save-button__button')[0]

async function type(input: HTMLInputElement | HTMLTextAreaElement | undefined, value: string) {
  if (!input) throw new Error('input not found')
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
}

function pressEscape() {
  q('[role="dialog"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
}

const props = (f: MediaItem, over: Record<string, unknown> = {}) => ({
  open: true,
  file: f,
  canSave: true,
  canDelete: false,
  ...over,
})

describe('MediaViewer unsaved texts', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    api.calls = []
    api.answer = (_route, opts) =>
      Promise.resolve({ ...file('f1'), alt: `de ${String(opts?.query?.locale)}`, title: null, description: null })
  })
  afterEach(() => vi.restoreAllMocks())

  it('names the typed texts under their field names before the page is left', async () => {
    const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })
    await type(altInput(), 'Hafen im Nebel')

    await expect(collectLeaveItems()).resolves.toContainEqual({
      kind: 'lost',
      what: 'f1.pdf',
      text: `${en['mediaViewer.alt']}: Hafen im Nebel`,
    })
    wrapper.unmount()
  })

  it.each([
    ['load', () => new Promise<never>(() => {})],
    ['have failed to load', () => Promise.reject(new Error('boom'))],
  ])('does not say saved while the texts %s', async (_state, answer) => {
    api.answer = answer
    const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })
    expect(saveButton()?.textContent?.trim()).toBe(en['editorStatus.word.saved'])
    localeButton('DE')?.click()
    await vi.waitFor(() => expect(api.calls.length).toBeGreaterThan(0))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(saveButton()?.textContent?.trim()).not.toBe(en['editorStatus.word.saved'])
    expect(saveButton()?.getAttribute('aria-disabled') ?? (saveButton()?.disabled ? 'true' : null)).toBe('true')
    wrapper.unmount()
  })

  describe('switching the content language', () => {
    it('asks before a typed text is dropped and keeps language, text and dialog when declined', async () => {
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })

      await type(altInput(), 'Hafen im Nebel')
      localeButton('DE')?.click()

      expect((await replyToQuestion(false)).title).toContain('f1.pdf')
      expect(api.calls).toEqual([])
      expect(altInput()?.value).toBe('Hafen im Nebel')
      expect(localeButton('EN')?.getAttribute('data-state')).toBe('on')
      expect(localeButton('DE')?.getAttribute('data-state')).toBe('off')
      expect(wrapper.emitted('update:open')).toBeUndefined()
      wrapper.unmount()
    })

    it('loads the other language when the dropped text is confirmed', async () => {
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })

      await type(altInput(), 'Hafen im Nebel')
      localeButton('DE')?.click()
      await replyToQuestion(true)

      await vi.waitFor(() => expect(altInput()?.value).toBe('de de'))
      expect(api.calls).toEqual([{ path: '/media/f1', locale: 'de' }])
      wrapper.unmount()
    })

    it('does not ask without a changed text', async () => {
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })

      localeButton('DE')?.click()

      await vi.waitFor(() => expect(altInput()?.value).toBe('de de'))
      expect(currentQuestion()).toBeNull()
      wrapper.unmount()
    })

    it('does not ask when only the provenance changed', async () => {
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })

      await type(toolInput(), 'Midjourney')
      localeButton('DE')?.click()

      await vi.waitFor(() => expect(altInput()?.value).toBe('de de'))
      expect(currentQuestion()).toBeNull()
      expect(toolInput()?.value).toBe('Midjourney')
      wrapper.unmount()
    })
  })

  describe('while another language loads', () => {
    it('clears the fields and cannot save the previous language under the new one', async () => {
      api.answer = () => new Promise(() => {})
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })

      await type(altInput(), 'Hafen im Nebel')
      await type(toolInput(), 'Midjourney')
      localeButton('DE')?.click()
      await replyToQuestion(true)
      await vi.waitFor(() => expect(altInput()?.disabled).toBe(true))

      expect(altInput()?.value).toBe('')
      expect(titleInput()?.value).toBe('')
      expect(altInput()?.placeholder).toBe('')
      expect(saveButton()?.getAttribute('aria-disabled') === 'true' || saveButton()?.disabled).toBe(true)
      toolInput()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await nextTick()
      expect(wrapper.emitted('save')).toBeUndefined()
      wrapper.unmount()
    })
  })

  describe('when the other language cannot be loaded', () => {
    it('shows no text of another language and keeps the fields locked until a language loads', async () => {
      api.answer = () => Promise.reject(new Error('unavailable'))
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })

      await type(altInput(), 'Hafen im Nebel')
      localeButton('DE')?.click()
      await replyToQuestion(true)
      await vi.waitFor(() => expect(q('.media-viewer__meta .ui-alert')).not.toBeNull())

      expect(localeButton('DE')?.getAttribute('data-state')).toBe('on')
      expect(altInput()?.value).toBe('')
      expect(altInput()?.disabled).toBe(true)
      expect(titleInput()?.disabled).toBe(true)
      expect(q<HTMLTextAreaElement>('#media-viewer-description')?.disabled).toBe(true)
      expect(saveButton()?.getAttribute('aria-disabled') === 'true' || saveButton()?.disabled).toBe(true)

      localeButton('EN')?.click()
      await vi.waitFor(() => expect(altInput()?.value).toBe('f1 alt'))
      expect(altInput()?.disabled).toBe(false)
      expect(q('.media-viewer__meta .ui-alert')).toBeNull()
      wrapper.unmount()
    })
  })

  describe('closing the dialog', () => {
    it.each([
      ['Escape', pressEscape],
      ['the Close button', () => closeButton()?.click()],
      ['the title bar close', () => q<HTMLButtonElement>('[data-test="dialog-close"]')?.click()],
    ])('asks before %s drops a typed text and stays open when declined', async (_name, close) => {
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })

      await type(titleInput(), 'Harbour')
      titleInput()?.focus()
      close()

      expect((await replyToQuestion(false)).title).toContain('f1.pdf')
      expect(wrapper.emitted('update:open')).toBeUndefined()
      expect(titleInput()?.value).toBe('Harbour')
      expect(q('[role="dialog"]')?.contains(document.activeElement)).toBe(true)

      close()
      await replyToQuestion(true)
      await vi.waitFor(() => expect(wrapper.emitted('update:open')).toEqual([[false]]))
      wrapper.unmount()
    })

    it('asks when only the provenance changed', async () => {
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })

      await type(toolInput(), 'Midjourney')
      closeButton()?.click()
      await replyToQuestion(false)

      expect(wrapper.emitted('update:open')).toBeUndefined()
      expect(currentQuestion()).toBeNull()
      wrapper.unmount()
    })

    it('closes without asking when nothing changed', async () => {
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })

      closeButton()?.click()
      await nextTick()

      expect(currentQuestion()).toBeNull()
      expect(wrapper.emitted('update:open')).toEqual([[false]])
      wrapper.unmount()
    })

    it('lets the parent close the dialog after a save without asking', async () => {
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })

      await type(titleInput(), 'Harbour')
      saveButton()?.click()
      await nextTick()
      expect(wrapper.emitted('save')).toHaveLength(1)
      await wrapper.setProps({ open: false })
      await nextTick()

      expect(currentQuestion()).toBeNull()
      expect(wrapper.emitted('update:open')).toBeUndefined()
      wrapper.unmount()
    })
  })

  describe('a late answer', () => {
    function held() {
      const pending: { resolve: (v: unknown) => void; reject: (e: unknown) => void }[] = []
      api.answer = () =>
        new Promise((resolve, reject) => {
          pending.push({ resolve, reject })
        })
      return pending
    }

    async function reopenOtherFileWhileLoading() {
      const pending = held()
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })
      localeButton('DE')?.click()
      await vi.waitFor(() => expect(pending).toHaveLength(1))
      expect(altInput()?.disabled).toBe(true)

      await wrapper.setProps({ open: false })
      await nextTick()
      await wrapper.setProps({ open: true, file: file('f2') })
      await nextTick()
      return { wrapper, pending }
    }

    it('does not overwrite the texts of the file opened since', async () => {
      const { wrapper, pending } = await reopenOtherFileWhileLoading()

      expect(altInput()?.value).toBe('f2 alt')
      pending[0]?.resolve({ ...file('f1'), alt: 'late f1 alt', title: 'late f1 title', description: null })
      await new Promise((r) => setTimeout(r, 0))
      await nextTick()

      expect(altInput()?.value).toBe('f2 alt')
      expect(titleInput()?.value).toBe('f2 title')
      expect(wrapper.text()).not.toContain(en['media.metaLoadFailed'])
      wrapper.unmount()
    })

    it('leaves the fields and the language choice usable at once after the reopen', async () => {
      const { wrapper, pending } = await reopenOtherFileWhileLoading()

      expect(altInput()?.disabled).toBe(false)
      expect(localeButton('DE')?.disabled).toBe(false)
      expect(localeButton('EN')?.getAttribute('data-state')).toBe('on')

      pending[0]?.resolve({ ...file('f1'), alt: 'late f1 alt', title: null, description: null })
      await new Promise((r) => setTimeout(r, 0))
      await nextTick()

      expect(altInput()?.disabled).toBe(false)
      expect(localeButton('DE')?.disabled).toBe(false)
      wrapper.unmount()
    })

    it('shows no error for a late failure of the file left behind', async () => {
      const { wrapper, pending } = await reopenOtherFileWhileLoading()

      pending[0]?.reject(new Error('boom'))
      await new Promise((r) => setTimeout(r, 0))
      await nextTick()

      expect(q('.ui-alert')).toBeNull()
      expect(altInput()?.value).toBe('f2 alt')
      expect(altInput()?.disabled).toBe(false)
      wrapper.unmount()
    })

    it('keeps the lock of a newer request when an older one settles', async () => {
      const pending = held()
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })
      localeButton('DE')?.click()
      await vi.waitFor(() => expect(pending).toHaveLength(1))

      await wrapper.setProps({ open: false })
      await nextTick()
      await wrapper.setProps({ open: true })
      await nextTick()
      localeButton('DE')?.click()
      await vi.waitFor(() => expect(pending).toHaveLength(2))
      expect(altInput()?.disabled).toBe(true)

      pending[0]?.resolve({ ...file('f1'), alt: 'stale de', title: null, description: null })
      await new Promise((r) => setTimeout(r, 0))
      await nextTick()
      expect(altInput()?.disabled).toBe(true)
      expect(altInput()?.value).not.toBe('stale de')

      pending[1]?.resolve({ ...file('f1'), alt: 'fresh de', title: null, description: null })
      await vi.waitFor(() => expect(altInput()?.value).toBe('fresh de'))
      expect(altInput()?.disabled).toBe(false)
      wrapper.unmount()
    })
  })
})

describe('MediaViewer and leaving the page', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    api.answer = () => Promise.resolve(file('f1'))
  })

  it('asks before a navigation drops a typed text and warns before the tab is closed', async () => {
    const wrapper = await mountOnPage(MediaViewer, props(file('f1')))
    const from = wrapper.vm.$route.fullPath
    expect(tabCloseWarns()).toBe(false)

    await type(altInput(), 'Hafen im Nebel')
    expect(tabCloseWarns()).toBe(true)

    expect((await leaveAndStay(wrapper.vm.$router)).title).toBe(
      en['ask.changes.titleNamed'].replace('{name}', 'f1.pdf'),
    )
    expect(wrapper.vm.$route.fullPath).toBe(from)
    expect(altInput()?.value).toBe('Hafen im Nebel')
    expect(wrapper.findComponent(MediaViewer).emitted('update:open')).toBeUndefined()
  })

  it('lets the page be left while the typed text is being saved, and still warns about closing the tab', async () => {
    const shown = reactive({ ...props(file('f1')), busy: false })
    const wrapper = await mountOnPage(MediaViewer, shown)
    await type(altInput(), 'Hafen im Nebel')
    shown.busy = true
    await nextTick()
    expect(tabCloseWarns()).toBe(true)

    await wrapper.vm.$router.push('/elsewhere')

    expect(currentQuestion()).toBeNull()
    expect(wrapper.vm.$router.currentRoute.value.path).toBe('/elsewhere')
  })
})
