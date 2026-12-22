import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import MediaViewer from './MediaViewer.vue'
import UiDialog from './ui/Dialog.vue'

const { schema, api } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en', 'de'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: { getMedia: { method: 'GET', path: '/media/:id' } },
  }
  const api = {
    calls: [] as { path: string, locale: unknown }[],
    answer: (_route: { method: string, path: string }, _opts?: { query?: Record<string, unknown> }): Promise<unknown> => Promise.resolve(null),
  }
  return { schema, api }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport('useAdminApi', () => () => (route: { method: string, path: string }, opts?: { query?: Record<string, unknown> }) => {
  api.calls.push({ path: route.path, locale: opts?.query?.locale })
  return api.answer(route, opts)
})

function file(id: string, over: Partial<MediaItem> = {}): MediaItem {
  return {
    id, filename: `${id}.pdf`, folder: '', contentType: 'application/pdf', size: 1024, path: `/media/${id}/${id}.pdf`, available: true,
    createdAt: 1, updatedAt: 1, provenance: { origin: 'human' }, textOrigin: { alt: null, description: null, title: null }, width: null, height: null,
    alt: `${id} alt`, title: `${id} title`, description: `${id} description`,
    variantCounts: { done: 0, pending: 0, error: 0, failed: 0 }, focus: null, framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
    variants: [],
    ...over,
  }
}

const q = <T extends Element = HTMLElement>(selector: string) => document.body.querySelector<T>(selector)
const qa = <T extends Element = HTMLElement>(selector: string) => Array.from(document.body.querySelectorAll<T>(selector))
const titleInput = () => qa<HTMLInputElement>('.media-viewer__meta input')[1]
const toolInput = () => qa<HTMLInputElement>('.media-viewer__provenance input')[0]
const closeButton = () => qa<HTMLButtonElement>('.ui-dialog__footer button').find((b) => b.textContent?.trim() === en['common.close'])
const saveButton = () => qa<HTMLButtonElement>('.ui-dialog__footer button').find((b) => b.textContent?.trim() === en['common.save'])

async function type(input: HTMLInputElement | undefined, value: string) {
  if (!input) throw new Error('input not found')
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
}

function pressEscape() {
  q('[role="dialog"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
}

const props = (f: MediaItem, over: Record<string, unknown> = {}) => ({ open: true, file: f, canSave: true, canDelete: false, ...over })

describe('MediaViewer footer', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    api.answer = (_route, opts) => Promise.resolve({ ...file('f1'), alt: `de ${String(opts?.query?.locale)}`, title: null, description: null })
  })
  afterEach(() => vi.restoreAllMocks())

  const status = () => q('.ui-dialog__footer [role="status"]')

  describe('the unsaved status', () => {
    it('names the state in words and says what it means once a text changed', async () => {
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })
      expect(status()?.textContent?.trim()).toBe('')

      await type(titleInput(), 'Harbour')

      expect(status()?.textContent).toContain(en['editorStatus.word.unsaved'])
      expect(status()?.textContent).toContain(en['editorStatus.detail.unsaved'])
      wrapper.unmount()
    })

    it('shows it when only the origin changed and drops it again when the change is undone', async () => {
      const wrapper = await mountSuspended(MediaViewer, { props: props(file('f1')), attachTo: document.body })

      await type(toolInput(), 'Midjourney')
      expect(status()?.textContent).toContain(en['editorStatus.word.unsaved'])

      await type(toolInput(), '')
      expect(status()?.textContent?.trim()).toBe('')
      wrapper.unmount()
    })
  })
})
