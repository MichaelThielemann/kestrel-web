import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import MediaViewer from './MediaViewer.vue'
import { currentQuestion } from '../composables/useConfirmQuestion'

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
const titleInput = () => q<HTMLInputElement>('#media-viewer-title') ?? undefined
const toolInput = () => qa<HTMLInputElement>('.media-viewer__provenance input')[0]
const closeButton = () =>
  qa<HTMLButtonElement>('.ui-dialog__footer button').find((b) => b.textContent?.trim() === en['common.close'])
const saveButton = () => qa<HTMLButtonElement>('.ui-dialog__footer .ui-save-button__button')[0]

async function type(input: HTMLInputElement | undefined, value: string) {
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

describe('MediaViewer footer', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    api.answer = (_route, opts) =>
      Promise.resolve({ ...file('f1'), alt: `de ${String(opts?.query?.locale)}`, title: null, description: null })
  })
  afterEach(() => vi.restoreAllMocks())

  const status = () => q('.ui-dialog__footer [role="status"]')

  describe('the unsaved status', () => {
    it('names the state in words and says what it means once a text changed', async () => {
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })
      expect(status()?.textContent?.trim()).toBe('')

      await type(titleInput(), 'Harbour')

      expect(status()?.textContent).toContain(en['editorStatus.detail.unsaved'])
      expect(saveButton()?.getAttribute('data-state')).toBe('save')
      wrapper.unmount()
    })

    it('takes no stored text above the longest length for one that is sent', async () => {
      const wrapper = await mountSuspended(MediaViewer, {
        props: props(file('f1', { alt: 'x'.repeat(2001) })),
        attachTo: document.body,
      })
      await type(titleInput(), 'Harbour')
      expect(q('#media-viewer-alt-warning')).not.toBeNull()
      expect(q('.ui-dialog__footer')?.textContent).not.toContain(en['input.textTooLong'])
      saveButton()?.click()
      expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({ meta: { fields: { title: 'Harbour' } } })
      wrapper.unmount()
    })

    it.each(['title', 'description'])(
      'refuses to save a %s above the longest length and says why at the field and the button',
      async (field) => {
        const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })
        const input = q<HTMLInputElement>(`#media-viewer-${field}`) ?? undefined

        await type(input, 'x'.repeat(2001))

        expect(input?.value).toHaveLength(2001)
        expect(q(`#media-viewer-${field}-warning .ui-message-lines__message`)?.textContent?.trim()).toBe(
          interpolate(en['validation.overLength'], { n: '2,001', max: '2,000' }),
        )
        expect(saveButton()?.getAttribute('aria-disabled')).toBe('true')
        expect(q('.ui-dialog__footer')?.textContent).toContain(en['input.textTooLong'])
        saveButton()?.click()
        expect(wrapper.emitted('save')).toBeUndefined()

        await type(input, 'x'.repeat(2000))
        saveButton()?.click()
        expect(wrapper.emitted('save')).toHaveLength(1)
        wrapper.unmount()
      },
    )

    it('shows it when only the origin changed and drops it again when the change is undone', async () => {
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })

      await type(toolInput(), 'Midjourney')
      expect(status()?.textContent).toContain(en['editorStatus.detail.unsaved'])

      await type(toolInput(), '')
      expect(status()?.textContent?.trim()).toBe('')
      expect(saveButton()?.textContent?.trim()).toBe(en['editorStatus.word.saved'])
      wrapper.unmount()
    })
  })

  describe('the footer layout', () => {
    it('keeps the delete button first, with or without a status, and puts the status in its own element after it', async () => {
      const wrapper = await mountSuspended(MediaViewer, {
        props: props(file('f1'), { canDelete: true }),
        attachTo: document.body,
      })
      const first = () => q('.ui-dialog__footer')?.firstElementChild
      expect(first()?.classList.contains('media-viewer__delete')).toBe(true)

      await type(titleInput(), 'Harbour')

      expect(first()?.classList.contains('media-viewer__delete')).toBe(true)
      expect(first()?.nextElementSibling?.classList.contains('media-viewer__status')).toBe(true)
      wrapper.unmount()
    })
  })

  describe('while saving', () => {
    it('shows the loading state on the save button and locks every way out', async () => {
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })
      await type(titleInput(), 'Harbour')
      await wrapper.setProps({ busy: true })
      await nextTick()

      expect(status()?.textContent).toContain(en['editorStatus.detail.saving'])
      expect(status()?.textContent).not.toContain(en['editorStatus.detail.unsaved'])
      expect(saveButton()?.getAttribute('data-state')).toBe('saving')
      expect(titleInput()?.disabled).toBe(true)
      expect(toolInput()?.disabled).toBe(true)
      expect(qa<HTMLButtonElement>('.media-viewer__meta-head button').every((b) => b.disabled)).toBe(true)
      expect(saveButton()?.classList.contains('ui-button--loading')).toBe(true)
      expect(saveButton()?.getAttribute('aria-disabled') === 'true' || saveButton()?.disabled).toBe(true)
      expect(q<HTMLButtonElement>('[data-test="dialog-close"]')?.disabled).toBe(true)

      pressEscape()
      await nextTick()
      expect(wrapper.emitted('update:open')).toBeUndefined()
      expect(currentQuestion()).toBeNull()
      wrapper.unmount()
    })

    it('closes again once the save is over', async () => {
      const wrapper = await mountSuspended(MediaViewer, {
        props: props(file('f1'), { busy: true }),
        attachTo: document.body,
      })
      await wrapper.setProps({ busy: false })
      await nextTick()

      expect(q<HTMLButtonElement>('[data-test="dialog-close"]')?.disabled).toBe(false)
      closeButton()?.click()
      await nextTick()
      expect(wrapper.emitted('update:open')).toEqual([[false]])
      wrapper.unmount()
    })
  })
})
