import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import {
  clearTextSuggestionProviders,
  registerTextSuggestionProvider,
  TextSuggestionError,
  type SuggestionRequest,
  type TextSuggestionProvider,
} from '../utils/text-suggestions'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { boundaryCast } from '#kestrel/cast'
import { metaOf } from '../utils/media-meta'
import MediaReplaceDialog from './MediaReplaceDialog.vue'
import MediaViewer from './MediaViewer.vue'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'

const { schema } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en', 'de'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: { getMedia: { method: 'GET', path: '/media/:id' } },
    mediaTextOrigin: true,
  }
  return { schema }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport(
  'useAdminApi',
  () => () => (_route: { method: string; path: string }, opts?: { query?: Record<string, unknown> }) =>
    Promise.resolve({ ...file('f1'), alt: `de ${String(opts?.query?.locale)}`, title: null, description: null }),
)

function file(id: string, over: Partial<MediaItem> = {}): MediaItem {
  return {
    id,
    filename: `${id}.png`,
    folder: '',
    contentType: 'image/png',
    size: 1024,
    path: `/media/${id}/${id}.png`,
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: 10,
    height: 10,
    alt: null,
    title: null,
    description: null,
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
const descriptionInput = () => q<HTMLTextAreaElement>('#media-viewer-description')
const click = async (selector: string) => {
  q<HTMLButtonElement>(selector)?.click()
  await nextTick()
}
const saveButton = () => qa<HTMLButtonElement>('.ui-dialog__footer .ui-save-button__button')[0]
const localeButton = (label: string) =>
  qa<HTMLButtonElement>('.media-viewer__meta-head button').find((b) => b.textContent?.trim() === label)

async function type(input: HTMLInputElement | HTMLTextAreaElement | null | undefined, value: string) {
  if (!input) throw new Error('input not found')
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
}

interface Pending {
  request: SuggestionRequest
  resolve: (texts: Partial<Record<'alt' | 'title' | 'description', string>>) => void
  reject: (error: unknown) => void
}

function fakeProvider(over: Partial<TextSuggestionProvider> = {}) {
  const calls: Pending[] = []
  const provider: TextSuggestionProvider = {
    id: 'fake',
    tool: 'Fake tool',
    model: 'fake-1',
    locales: ['en'],
    contentTypes: ['image/*'],
    suggest: (request) =>
      new Promise((resolve, reject) => {
        calls.push({ request, resolve, reject })
      }),
    ...over,
  }
  registerTextSuggestionProvider(provider)
  return calls
}

const props = (f: MediaItem, over: Record<string, unknown> = {}) => ({
  open: true,
  file: f,
  canSave: true,
  canDelete: false,
  ...over,
})
const mountViewer = (f: MediaItem = file('f1')) =>
  mountSuspended(MediaViewer, { props: props(f), attachTo: document.body })
const last = (calls: Pending[]) => calls[calls.length - 1]
type Outdated = 'taken' | 'stopped' | 'offers'
const notice = () => q('[data-test="suggest-outdated"]')
function expectNotice(kind: Outdated) {
  const key = `mediaSuggest.outdated.${kind}` as const
  expect(notice()?.getAttribute('role')).toBe('alert')
  expect(notice()?.querySelector('.ui-message-lines__message')?.textContent?.trim()).toBe(en[key])
  expect(notice()?.querySelector('.fix-line')?.textContent).toContain(en[`${key}.fix`])
}

describe('MediaViewer text suggestions', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    schema.mediaTextOrigin = true
    clearTextSuggestionProviders()
  })
  afterEach(() => {
    clearTextSuggestionProviders()
    vi.restoreAllMocks()
  })

  describe('when to offer it', () => {
    it('shows nothing without a provider', async () => {
      const wrapper = await mountViewer()
      expect(q('[data-test="media-suggest"]')).toBeNull()
      wrapper.unmount()
    })

    it('shows the button for a language and file type the provider names', async () => {
      fakeProvider()
      const wrapper = await mountViewer()
      expect(q('[data-test="suggest-request"]')?.textContent?.trim()).toBe(en['mediaSuggest.request'])
      wrapper.unmount()
    })

    it('hides it for a language the provider does not write in', async () => {
      fakeProvider()
      const wrapper = await mountViewer()
      localeButton('DE')?.click()
      await vi.waitFor(() => expect(altInput()?.value).toBe('de de'))
      expect(q('[data-test="media-suggest"]')).toBeNull()
      wrapper.unmount()
    })

    it('hides it for a file type the provider does not take and for a viewer that cannot save', async () => {
      fakeProvider({ contentTypes: ['application/pdf'] })
      const wrapper = await mountViewer()
      expect(q('[data-test="media-suggest"]')).toBeNull()
      wrapper.unmount()
      clearTextSuggestionProviders()
      fakeProvider()
      const readOnly = await mountSuspended(MediaViewer, {
        props: props(file('f1'), { canSave: false }),
        attachTo: document.body,
      })
      expect(q('[data-test="media-suggest"]')).toBeNull()
      readOnly.unmount()
    })

    it('hides it when the server cannot record where a text came from', async () => {
      schema.mediaTextOrigin = false
      fakeProvider()
      const wrapper = await mountViewer()
      expect(q('[data-test="media-suggest"]')).toBeNull()
      wrapper.unmount()
    })
  })

  describe('before and while it loads', () => {
    it('shows the download size and asks before anything is requested', async () => {
      const calls = fakeProvider({ pendingDownload: () => 5 * 1024 * 1024 })
      const wrapper = await mountViewer()

      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(q('[data-test="suggest-confirm"]')).not.toBeNull())
      expect(q('[data-test="suggest-confirm"]')?.textContent).toContain('5')
      expect(calls).toHaveLength(0)
      expect(q('[data-test="suggest-request"]')).toBeNull()

      await click('[data-test="suggest-cancel"]')
      expect(q('[data-test="suggest-confirm"]')).toBeNull()
      expect(q('[data-test="suggest-request"]')).not.toBeNull()
      expect(calls).toHaveLength(0)
      wrapper.unmount()
    })

    it('starts after the editor confirms, shows the progress and aborts on cancel', async () => {
      const calls = fakeProvider({ pendingDownload: () => 1000 })
      const wrapper = await mountViewer()

      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(q('[data-test="suggest-confirm-go"]')).not.toBeNull())
      await click('[data-test="suggest-confirm-go"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      expect(calls[0]?.request).toMatchObject({
        locale: 'en',
        fields: ['alt', 'description'],
        file: { id: 'f1', contentType: 'image/png', url: '/media/f1/f1.png' },
      })

      calls[0]?.request.onProgress({ loaded: 250, total: 1000 })
      await nextTick()
      const bar = q('[data-test="suggest-loading"] [role="progressbar"]')
      expect(bar?.getAttribute('aria-valuenow')).toBe('25')

      await click('[data-test="suggest-cancel"]')
      expect(calls[0]?.request.signal.aborted).toBe(true)
      expect(q('[data-test="suggest-loading"]')).toBeNull()
      expect(q('[data-test="suggest-request"]')).not.toBeNull()
      expect(altInput()?.value).toBe('')
      wrapper.unmount()
    })

    it('does not fill a field from a request the editor cancelled', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      await click('[data-test="suggest-cancel"]')
      calls[0]?.resolve({ alt: 'Late answer' })
      await nextTick()
      expect(altInput()?.value).toBe('')
      wrapper.unmount()
    })

    it('aborts a running request when the viewer goes away', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      wrapper.unmount()
      expect(calls[0]?.request.signal.aborted).toBe(true)
    })
  })

  describe('the answer', () => {
    it('fills an empty field as an unsaved edit, marks it and says it can be wrong', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      expect(saveButton()?.getAttribute('aria-disabled') === 'true' || saveButton()?.disabled).toBe(true)

      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.resolve({ alt: 'A boat at the pier', description: 'A small boat is tied to a wooden pier.' })
      await vi.waitFor(() => expect(altInput()?.value).toBe('A boat at the pier'))

      expect(descriptionInput()?.value).toBe('A small boat is tied to a wooden pier.')
      expect(qa('[data-origin="ai"]').map((badge) => badge.textContent?.trim())).toEqual([
        en['mediaSuggest.origin.ai'],
        en['mediaSuggest.origin.ai'],
      ])
      expect(q('[data-test="suggest-note"]')?.textContent).toContain(en['mediaSuggest.note'])
      expect(q('[data-test="suggest-note"]')?.classList.contains('ui-alert--info')).toBe(true)
      expect(saveButton()?.getAttribute('aria-disabled')).toBeNull()
      wrapper.unmount()
    })

    it('saves a suggestion taken over unchanged as ai and an edited one as mixed', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.resolve({ alt: 'A boat at the pier', description: 'A small boat is tied to a wooden pier.' })
      await vi.waitFor(() => expect(altInput()?.value).toBe('A boat at the pier'))

      await type(descriptionInput(), 'A small red boat is tied to a wooden pier.')
      expect(qa('[data-origin="mixed"]').map((badge) => badge.textContent?.trim())).toEqual([
        en['mediaSuggest.origin.mixed'],
      ])
      saveButton()?.click()
      await nextTick()

      expect(wrapper.emitted('save')).toEqual([
        [
          {
            meta: {
              locale: 'en',
              fields: { alt: 'A boat at the pier', description: 'A small red boat is tied to a wooden pier.' },
              base: metaOf(file('f1')),
              origins: {
                alt: { kind: 'ai', tool: 'Fake tool', model: 'fake-1' },
                description: { kind: 'mixed', tool: 'Fake tool', model: 'fake-1' },
              },
            },
          },
        ],
      ])
      wrapper.unmount()
    })

    it('leaves a filled field alone and offers the text until the editor takes it', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer(file('f1', { alt: 'Harbour', description: null }))
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.resolve({ alt: 'A boat at the pier', description: 'A small boat.' })
      await vi.waitFor(() => expect(q('[data-test="suggest-offer"]')).not.toBeNull())

      expect(altInput()?.value).toBe('Harbour')
      expect(descriptionInput()?.value).toBe('A small boat.')
      expect(q('[data-test="suggest-offer"]')?.textContent).toContain('A boat at the pier')
      expect(q('[data-test="suggest-offer"]')?.getAttribute('aria-label')).toBe('Suggestion for Alt text')
      expect(saveButton()?.getAttribute('aria-disabled')).toBeNull()

      await click('[data-test="suggest-accept"]')
      expect(altInput()?.value).toBe('A boat at the pier')
      expect(q('[data-test="suggest-offer"]')).toBeNull()
      saveButton()?.click()
      await nextTick()
      expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({
        meta: {
          fields: { alt: 'A boat at the pier', description: 'A small boat.' },
          origins: { alt: { kind: 'ai' }, description: { kind: 'ai' } },
        },
      })
      wrapper.unmount()
    })

    it('drops an offer the editor dismisses and records no origin for the text kept', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer(file('f1', { alt: 'Harbour' }))
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.resolve({ alt: 'A boat at the pier' })
      await vi.waitFor(() => expect(q('[data-test="suggest-offer"]')).not.toBeNull())

      await click('[data-test="suggest-dismiss"]')
      expect(q('[data-test="suggest-offer"]')).toBeNull()
      expect(altInput()?.value).toBe('Harbour')
      expect(saveButton()?.getAttribute('aria-disabled') === 'true' || saveButton()?.disabled).toBe(true)
      wrapper.unmount()
    })

    it('says so when the provider has nothing usable', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.resolve({ alt: '  ' })
      await vi.waitFor(() => expect(q('[data-test="suggest-empty"]')).not.toBeNull())
      expect(q('[data-test="suggest-empty"]')?.textContent).toContain(en['mediaSuggest.empty'])
      expect(q('[data-test="suggest-request"]')).not.toBeNull()
      expect(saveButton()?.getAttribute('aria-disabled') === 'true' || saveButton()?.disabled).toBe(true)
      wrapper.unmount()
    })

    it.each([
      [
        'storage',
        new TextSuggestionError('storage'),
        `${en['mediaSuggest.failure.storage']}Fix: ${en['mediaSuggest.failure.storage.fix']}`,
      ],
      [
        'unsupported',
        new TextSuggestionError('unsupported'),
        `${en['mediaSuggest.failure.unsupported']}Fix: ${en['mediaSuggest.failure.unsupported.fix']}`,
      ],
      [
        'memory',
        new TextSuggestionError('memory'),
        `${en['mediaSuggest.failure.memory']}Fix: ${en['mediaSuggest.failure.memory.fix']}`,
      ],
    ])('shows %s as an expected refusal in a warning without an error id', async (_name, error, text) => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.reject(error)
      await vi.waitFor(() => expect(q('[data-test="suggest-refused"]')).not.toBeNull())
      expect(q('[data-test="suggest-refused"]')?.classList.contains('ui-alert--warning')).toBe(true)
      expect(q('[data-test="suggest-refused"]')?.textContent?.trim()).toBe(text)
      expect(q('[data-test="suggest-failed"]')).toBeNull()
      wrapper.unmount()
    })

    it('disables the request for a browser that cannot create suggestions and names the reason', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.reject(new TextSuggestionError('unsupported'))
      await vi.waitFor(() => expect(q('[data-test="suggest-refused"]')).not.toBeNull())
      expect(q<HTMLButtonElement>('[data-test="suggest-request"]')?.disabled).toBe(true)
      const reason = q('#media-suggest-refusal')
      expect(q('[data-test="suggest-request"]')?.getAttribute('aria-describedby')).toBe('media-suggest-refusal')
      expect(reason?.textContent).toContain(en['mediaSuggest.failure.unsupported'])
      expect(qa('[data-test="suggest-refused"]')).toHaveLength(1)
      expect(q('[data-test="suggest-request"]')?.textContent?.trim()).toBe(en['mediaSuggest.request'])
      await vi.waitFor(() => expect(document.activeElement).toBe(reason))
      wrapper.unmount()
    })

    it('tells an unknown failure in plain words and invents no error id', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {})
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.reject(new Error('boom 0x12'))
      await vi.waitFor(() => expect(q('[data-test="suggest-failed"]')).not.toBeNull())
      const alert = q('[data-test="suggest-failed"]')
      expect(alert?.classList.contains('ui-alert--error')).toBe(true)
      expect(alert?.textContent?.trim()).toBe(
        `${en['mediaSuggest.failure.unavailable']}Fix: ${en['mediaSuggest.failure.unavailable.fix']}`,
      )
      expect(alert?.textContent).not.toContain('0x12')
      expect(error).toHaveBeenCalled()
      wrapper.unmount()
    })

    it("names the error id of a failed request of the provider's route", async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.reject(new ApiError(500, 'internal', 'INTERNAL', false, 'abc123def456'))
      await vi.waitFor(() => expect(q('[data-test="suggest-failed"]')).not.toBeNull())
      const text = q('[data-test="suggest-failed"]')?.textContent ?? ''
      expect(text).toContain(en['mediaSuggest.failure.unavailable'])
      expect(text).toMatch(/ID\s+abc123def456/)
      wrapper.unmount()
    })

    it('can be asked again after a failure', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.reject(new Error('down'))
      await vi.waitFor(() => expect(q('[data-test="suggest-failed"]')).not.toBeNull())
      expect(q('[data-test="suggest-request"]')?.textContent?.trim()).toBe(en['mediaSuggest.retry'])
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(2))
      expect(q('[data-test="suggest-failed"]')).toBeNull()
      last(calls)?.resolve({ alt: 'Second try' })
      await vi.waitFor(() => expect(altInput()?.value).toBe('Second try'))
      wrapper.unmount()
    })
  })

  describe('loading', () => {
    it('names the download with its percent and size, then the writing, and shows no percent without a total', async () => {
      const calls = fakeProvider({ pendingDownload: () => 1024 * 1024 })
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(q('[data-test="suggest-confirm-go"]')).not.toBeNull())
      await click('[data-test="suggest-confirm-go"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))

      expect(q('[data-test="suggest-loading"]')?.textContent).toContain(en['mediaSuggest.loadingDownload'])
      calls[0]?.request.onProgress({ loaded: 512 * 1024, total: 1024 * 1024, stage: 'download' })
      await nextTick()
      const loading = q('[data-test="suggest-loading"]')
      expect(loading?.textContent).toContain(en['mediaSuggest.loadingDownload'])
      expect(loading?.textContent).toMatch(/512(\.0)? KB.*1(\.0)? MB/)
      expect(loading?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('50')
      expect(loading?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuetext')).toContain('50 %')

      calls[0]?.request.onProgress({ loaded: 700 * 1024, stage: 'download' })
      await nextTick()
      expect(q('[data-test="suggest-loading"] [role="progressbar"]')?.hasAttribute('aria-valuenow')).toBe(false)
      expect(
        q('[data-test="suggest-loading"] [role="progressbar"]')?.classList.contains('ui-progress--indeterminate'),
      ).toBe(true)

      calls[0]?.request.onProgress({ loaded: 0, stage: 'suggest' })
      await nextTick()
      expect(q('[data-test="suggest-loading"]')?.textContent).toContain(en['mediaSuggest.loadingSuggest'])
      expect(q('[data-test="suggest-loading"]')?.textContent).not.toContain(en['mediaSuggest.loadingDownload'])
      wrapper.unmount()
    })
  })

  describe('focus and announcements', () => {
    const active = () => (document.activeElement instanceof HTMLElement ? document.activeElement : null)

    it('moves focus along the confirm panel, the cancel button and back to the request button', async () => {
      const calls = fakeProvider({ pendingDownload: () => 1000 })
      const wrapper = await mountViewer()
      q<HTMLButtonElement>('[data-test="suggest-request"]')?.focus()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(active()?.getAttribute('data-test')).toBe('suggest-confirm-go'))

      await click('[data-test="suggest-cancel"]')
      await vi.waitFor(() => expect(active()?.getAttribute('data-test')).toBe('suggest-request'))

      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(active()?.getAttribute('data-test')).toBe('suggest-confirm-go'))
      await click('[data-test="suggest-confirm-go"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      await vi.waitFor(() => expect(active()?.getAttribute('data-test')).toBe('suggest-cancel'))
      await click('[data-test="suggest-cancel"]')
      await vi.waitFor(() => expect(active()?.getAttribute('data-test')).toBe('suggest-request'))
      wrapper.unmount()
    })

    it('moves focus to the filled field when the answer arrives, but not out of a field the editor is in', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.resolve({ alt: 'A boat' })
      await vi.waitFor(() => expect(active()?.id).toBe('media-viewer-alt'))

      await type(altInput(), '')
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(2))
      descriptionInput()?.focus()
      calls[1]?.resolve({ alt: 'Again' })
      await vi.waitFor(() => expect(altInput()?.value).toBe('Again'))
      expect(active()).toBe(descriptionInput())
      wrapper.unmount()
    })

    it('moves focus to the field after an offer is accepted or dismissed and announces the accepted one', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer(file('f1', { alt: 'Harbour', description: 'Old' }))
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.resolve({ alt: 'A boat', description: 'A small boat.' })
      await vi.waitFor(() => expect(qa('[data-test="suggest-offer"]')).toHaveLength(2))
      expect(q('[role="status"]')?.textContent).toContain(en['mediaSuggest.announce.offered'])

      q<HTMLButtonElement>('[data-test="suggest-offer"] [data-test="suggest-dismiss"]')?.focus()
      await click('[data-test="suggest-offer"] [data-test="suggest-dismiss"]')
      await vi.waitFor(() => expect(active()?.id).toBe('media-viewer-alt'))
      expect(altInput()?.value).toBe('Harbour')

      await click('[data-test="suggest-accept"]')
      await vi.waitFor(() => expect(active()?.tagName).toBe('TEXTAREA'))
      await vi.waitFor(() =>
        expect(
          qa('[role="status"]')
            .map((e) => e.textContent)
            .join(' '),
        ).toContain(en['mediaSuggest.announce.accepted']),
      )
      wrapper.unmount()
    })

    it('announces a filled field politely', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.resolve({ alt: 'A boat' })
      await vi.waitFor(() =>
        expect(
          qa('.ui-live-status')
            .map((e) => e.textContent)
            .join(' '),
        ).toContain(en['mediaSuggest.announce.filled']),
      )
      expect(q('.ui-live-status')?.getAttribute('aria-live')).toBe('polite')
      wrapper.unmount()
    })
  })

  describe('with the unsaved-changes guard', () => {
    it('asks before closing over a suggestion that filled a field', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.resolve({ alt: 'A boat at the pier' })
      await vi.waitFor(() => expect(altInput()?.value).toBe('A boat at the pier'))

      q<HTMLButtonElement>('[data-test="dialog-close"]')?.click()
      expect((await replyToQuestion(false)).title).toContain('.png')
      expect(wrapper.emitted('update:open')).toBeUndefined()
      wrapper.unmount()
    })

    it('forgets the suggestion marks when the content language changes', async () => {
      const calls = fakeProvider({ locales: ['en', 'de'] })
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.resolve({ alt: 'A boat at the pier' })
      await vi.waitFor(() => expect(qa('[data-origin="ai"]')).toHaveLength(1))

      localeButton('DE')?.click()
      await replyToQuestion(true)
      await vi.waitFor(() => expect(altInput()?.value).toBe('de de'))
      expect(qa('[data-origin]')).toHaveLength(0)
      expect(q('[data-test="suggest-note"]')).toBeNull()
      wrapper.unmount()
    })
  })

  describe('when the item is read again', () => {
    const reread = async (wrapper: Awaited<ReturnType<typeof mountViewer>>, over: Partial<MediaItem> = {}) => {
      await wrapper.setProps({ file: file('f1', over) })
      await nextTick()
    }
    const rendered: Partial<MediaItem> = { variantCounts: { done: 1, pending: 0, error: 0, failed: 0 }, updatedAt: 2 }

    it('keeps the mark of a suggestion for the same picture and saves it as ai', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.resolve({ alt: 'A boat at the pier' })
      await vi.waitFor(() => expect(altInput()?.value).toBe('A boat at the pier'))

      await reread(wrapper, rendered)

      expect(qa('[data-origin="ai"]')).toHaveLength(1)
      expect(q('[data-test="suggest-outdated"]')).toBeNull()
      saveButton()?.click()
      await nextTick()
      expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({
        meta: { origins: { alt: { kind: 'ai', tool: 'Fake tool', model: 'fake-1' } } },
      })
      wrapper.unmount()
    })

    it('lets a running request for the same picture finish', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))

      await reread(wrapper, rendered)

      expect(calls[0]?.request.signal.aborted).toBe(false)
      calls[0]?.resolve({ alt: 'A boat at the pier' })
      await vi.waitFor(() => expect(altInput()?.value).toBe('A boat at the pier'))
      wrapper.unmount()
    })

    it('keeps a taken text marked as ai after a replacement and says it describes the previous file', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.resolve({ alt: 'A boat at the pier' })
      await vi.waitFor(() => expect(altInput()?.value).toBe('A boat at the pier'))

      await reread(wrapper, { size: 2048, updatedAt: 2 })

      expect(altInput()?.value).toBe('A boat at the pier')
      expect(qa('[data-origin="ai"]')).toHaveLength(1)
      expectNotice('taken')
      expect(q('[data-test="suggest-note"]')).toBeNull()
      saveButton()?.click()
      await nextTick()
      expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({ meta: { origins: { alt: { kind: 'ai' } } } })
      wrapper.unmount()
    })

    it('drops an offer for the previous file after a replacement and says so', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await type(altInput(), 'My own words')
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0]?.resolve({ alt: 'A boat at the pier' })
      await vi.waitFor(() => expect(q('[data-test="suggest-offer"]')).not.toBeNull())

      await reread(wrapper, { size: 2048 })

      expect(q('[data-test="suggest-offer"]')).toBeNull()
      expect(altInput()?.value).toBe('My own words')
      expectNotice('offers')
      wrapper.unmount()
    })

    it('stops a running request for the previous file, says so and clears that on the next request', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(1))

      await reread(wrapper, { size: 2048 })

      expect(calls[0]?.request.signal.aborted).toBe(true)
      calls[0]?.resolve({ alt: 'A boat at the pier' })
      await nextTick()
      expect(altInput()?.value).toBe('')
      expect(q('[data-test="suggest-outdated"]')).not.toBeNull()

      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(2))
      expect(q('[data-test="suggest-outdated"]')).toBeNull()
      wrapper.unmount()
    })

    it('says nothing after a replacement when no suggestion was involved', async () => {
      fakeProvider()
      const wrapper = await mountViewer()

      await reread(wrapper, { size: 2048 })

      expect(q('[data-test="suggest-outdated"]')).toBeNull()
      wrapper.unmount()
    })
  })

  describe('when the editor replaces the file', () => {
    beforeEach(() => {
      schema.capabilities = {
        getMedia: { method: 'GET', path: '/media/:id' },
        replaceMedia: { method: 'POST', path: '/media/:id/replace' },
      }
    })
    afterEach(() => {
      schema.capabilities = { getMedia: { method: 'GET', path: '/media/:id' } }
    })

    const fromDialog = async (
      wrapper: Awaited<ReturnType<typeof mountViewer>>,
      event: 'replaced' | 'changed',
      over: Partial<MediaItem> = {},
    ) => {
      boundaryCast<{ $emit: (name: string, item: MediaItem) => void }>(
        wrapper.findComponent(MediaReplaceDialog).vm,
        'host',
      ).$emit(event, file('f1', { updatedAt: 2, ...over }))
      await nextTick()
    }
    const ask = async (calls: Pending[]) => {
      const before = calls.length
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(before + 1))
    }
    const hiddenSize = (): MediaItem => {
      const item = file('f1')
      Reflect.deleteProperty(item, 'size')
      return item
    }

    it.each([
      ['of the same size', () => file('f1')],
      ['whose size the role may not see', hiddenSize],
    ])('stops a running request for a file %s and says so', async (_label, item) => {
      const calls = fakeProvider()
      const wrapper = await mountViewer(item())
      await ask(calls)

      await fromDialog(wrapper, 'replaced')

      expect(calls[0]?.request.signal.aborted).toBe(true)
      expect(q('[data-test="suggest-loading"]')).toBeNull()
      expectNotice('stopped')
      calls[0]?.resolve({ alt: 'The previous boat' })
      await nextTick()
      expect(altInput()?.value).toBe('')
      expect(wrapper.emitted('replaced')).toHaveLength(1)
      wrapper.unmount()
    })

    it('keeps its sentence when the viewer then reads the file with another size', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await ask(calls)
      await fromDialog(wrapper, 'replaced', { size: 2048 })

      await wrapper.setProps({ file: file('f1', { size: 2048, updatedAt: 2 }) })
      await nextTick()

      expectNotice('stopped')
      wrapper.unmount()
    })

    const replaceAskAndRead = async (before: 'a suggestion' | 'nothing') => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      if (before === 'a suggestion') {
        await ask(calls)
        calls[0]?.resolve({ alt: 'A boat at the pier' })
        await vi.waitFor(() => expect(altInput()?.value).toBe('A boat at the pier'))
      }
      await fromDialog(wrapper, 'replaced', { size: 2048 })
      await ask(calls)
      const read = async () => {
        await wrapper.setProps({ file: file('f1', { size: 2048, updatedAt: 2 }) })
        await nextTick()
      }
      return { calls, wrapper, read }
    }

    it.each(['a suggestion', 'nothing'] as const)(
      'lets the request for the new file run when the viewer reads it, with %s before the replacement',
      async (before) => {
        const { calls, wrapper, read } = await replaceAskAndRead(before)

        await read()

        expect(last(calls)?.request.signal.aborted).toBe(false)
        expect(q('[data-test="suggest-loading"]') === null).toBe(false)
        expect(notice() === null).toBe(true)
        wrapper.unmount()
      },
    )

    it('lets a request in another language run when the viewer reads the new file', async () => {
      const calls = fakeProvider({ locales: ['en', 'de'] })
      const wrapper = await mountViewer()
      await fromDialog(wrapper, 'replaced', { size: 2048 })
      localeButton('DE')?.click()
      await vi.waitFor(() => expect(altInput()?.value).toBe('de de'))
      await ask(calls)

      await wrapper.setProps({ file: file('f1', { size: 2048, updatedAt: 2 }) })
      await nextTick()

      expect(last(calls)?.request.locale).toBe('de')
      expect(last(calls)?.request.signal.aborted).toBe(false)
      expect(notice() === null).toBe(true)
      wrapper.unmount()
    })

    it.each(['a suggestion', 'nothing'] as const)(
      'calls an answer for the new file current when the viewer reads it, with %s before the replacement',
      async (before) => {
        const { calls, wrapper, read } = await replaceAskAndRead(before)
        last(calls)?.resolve({ alt: 'A red boat', title: 'A boat' })
        await vi.waitFor(() => expect(q('[data-test="suggest-loading"]') === null).toBe(true))

        await read()

        expect(notice() === null).toBe(true)
        wrapper.unmount()
      },
    )

    it('still notices a replacement by somebody else after its own', async () => {
      const { calls, wrapper, read } = await replaceAskAndRead('nothing')
      await read()

      await wrapper.setProps({ file: file('f1', { size: 4096, updatedAt: 3 }) })
      await nextTick()
      expect(last(calls)?.request.signal.aborted).toBe(true)
      expectNotice('stopped')

      await ask(calls)
      await wrapper.setProps({ file: file('f1', { size: 2048, updatedAt: 4 }) })
      await nextTick()
      expect(last(calls)?.request.signal.aborted).toBe(true)
      wrapper.unmount()
    })

    it('says that a taken text describes the previous file, also when a request is stopped with it', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await ask(calls)
      calls[0]?.resolve({ alt: 'A boat at the pier' })
      await vi.waitFor(() => expect(altInput()?.value).toBe('A boat at the pier'))
      await ask(calls)

      await fromDialog(wrapper, 'replaced')

      expect(calls[1]?.request.signal.aborted).toBe(true)
      expectNotice('taken')
      wrapper.unmount()
    })

    it('lets a request run when somebody else changed only the texts during a refused upload', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await ask(calls)

      await fromDialog(wrapper, 'changed')

      expect(calls[0]?.request.signal.aborted).toBe(false)
      expect(notice()).toBeNull()
      expect(wrapper.emitted('replaced')).toHaveLength(1)
      wrapper.unmount()
    })

    it.each([
      ['suggest-empty', (call: Pending | undefined) => call?.resolve({})],
      ['suggest-failed', (call: Pending | undefined) => call?.reject(new Error('the provider failed'))],
    ])('takes the %s message about the previous file away', async (test, answer) => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await ask(calls)
      answer(calls[0])
      await vi.waitFor(() => expect(q(`[data-test="${test}"]`)).not.toBeNull())

      await fromDialog(wrapper, 'replaced')

      expect(q(`[data-test="${test}"]`)).toBeNull()
      expect(q('[data-test="suggest-request"]')?.textContent?.trim()).toBe(en['mediaSuggest.request'])
      expect(notice()).toBeNull()
      wrapper.unmount()
    })

    it('hides the notice while the confirmed download runs and shows it again after an empty answer', async () => {
      let bytes = 0
      const calls = fakeProvider({ pendingDownload: () => bytes })
      const wrapper = await mountViewer()
      await ask(calls)
      calls[0]?.resolve({ alt: 'A boat at the pier' })
      await vi.waitFor(() => expect(altInput()?.value).toBe('A boat at the pier'))
      bytes = 1024
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(q('[data-test="suggest-confirm"]')).not.toBeNull())

      await fromDialog(wrapper, 'replaced')
      expectNotice('taken')
      await click('[data-test="suggest-confirm-go"]')

      expect(notice()).toBeNull()
      await vi.waitFor(() => expect(calls).toHaveLength(2))
      calls[1]?.resolve({})
      await vi.waitFor(() => expectNotice('taken'))
      wrapper.unmount()
    })
  })

  describe('while a text of the previous file is still there', () => {
    const replaced = async (wrapper: Awaited<ReturnType<typeof mountViewer>>) => {
      await wrapper.setProps({ file: file('f1', { size: 2048 }) })
      await nextTick()
    }
    const ask = async (calls: Pending[]) => {
      const before = calls.length
      await click('[data-test="suggest-request"]')
      await vi.waitFor(() => expect(calls).toHaveLength(before + 1))
    }
    const afterReplacement = async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await ask(calls)
      calls[0]?.resolve({ alt: 'A boat at the pier', description: 'Boats in a harbour' })
      await vi.waitFor(() => expect(altInput()?.value).toBe('A boat at the pier'))
      await replaced(wrapper)
      return { calls, wrapper }
    }
    const fixLine = () => notice()?.querySelector('.fix-line')?.textContent

    it.each([
      ['a request without a usable answer', (call: Pending | undefined) => call?.resolve({}), 'suggest-empty'],
      [
        'a failed request',
        (call: Pending | undefined) => call?.reject(new Error('the provider failed')),
        'suggest-failed',
      ],
      ['a cancelled request', () => click('[data-test="suggest-cancel"]'), 'suggest-request'],
    ])('hides the notice while a request runs and keeps it through %s', async (_label, end, shown) => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const { calls, wrapper } = await afterReplacement()
      await ask(calls)
      expect(notice()).toBeNull()

      await end(calls[1])

      await vi.waitFor(() => expectNotice('taken'))
      expect(q(`[data-test="${shown}"]`)).not.toBeNull()
      wrapper.unmount()
    })

    it.each([
      ['fills an empty field', { title: 'A boat' }],
      ['offers a text', { alt: 'A red boat' }],
    ])('drops the notice when a new request %s', async (_label, answer) => {
      const { calls, wrapper } = await afterReplacement()
      await ask(calls)

      calls[1]?.resolve(answer)

      await vi.waitFor(() => expect(q('[data-test="suggest-loading"]')).toBeNull())
      expect(notice()).toBeNull()
      wrapper.unmount()
    })

    it('drops the notice once no text taken for the previous file is left', async () => {
      const { wrapper } = await afterReplacement()

      await type(altInput(), '')
      expectNotice('taken')
      await type(descriptionInput(), '')

      expect(notice()).toBeNull()
      wrapper.unmount()
    })

    it('says that the suggestion is the current text, which confirms it for the new file', async () => {
      const { calls, wrapper } = await afterReplacement()
      await ask(calls)

      calls[1]?.resolve({ alt: 'A boat at the pier', description: 'Boats in a harbour' })

      await vi.waitFor(() => expect(q('[data-test="suggest-same"]')).not.toBeNull())
      expect(q('[data-test="suggest-same"]')?.textContent).toContain(en['mediaSuggest.same'])
      expect(q('[data-test="suggest-empty"]')).toBeNull()
      expect(q('[data-test="suggest-request"]')).not.toBeNull()
      expect(notice()).toBeNull()
      wrapper.unmount()
    })

    it('keeps the notice while another field was not confirmed by the same suggestion', async () => {
      const { calls, wrapper } = await afterReplacement()
      await ask(calls)

      calls[1]?.resolve({ alt: 'A boat at the pier' })

      await vi.waitFor(() => expect(q('[data-test="suggest-same"]')).not.toBeNull())
      expectNotice('taken')
      wrapper.unmount()
    })

    it('names no new suggestion beside a refusal, for a taken text', async () => {
      const { calls, wrapper } = await afterReplacement()
      await ask(calls)

      calls[1]?.reject(new TextSuggestionError('unsupported'))

      await vi.waitFor(() => expect(q('[data-test="suggest-refused"]')).not.toBeNull())
      expect(fixLine()).toContain(en['mediaSuggest.outdated.taken.fixUnsupported'])
      expect(fixLine()).not.toContain(en['mediaSuggest.outdated.taken.fix'])
      wrapper.unmount()
    })

    it('names no new suggestion beside a refusal, for a removed offer', async () => {
      const calls = fakeProvider()
      const wrapper = await mountViewer()
      await type(altInput(), 'My own words')
      await ask(calls)
      calls[0]?.resolve({ alt: 'A boat at the pier' })
      await vi.waitFor(() => expect(q('[data-test="suggest-offer"]')).not.toBeNull())
      await ask(calls)
      calls[1]?.reject(new TextSuggestionError('unsupported'))
      await vi.waitFor(() => expect(q('[data-test="suggest-refused"]')).not.toBeNull())

      await replaced(wrapper)

      expect(fixLine()).toContain(en['mediaSuggest.outdated.offers.fixUnsupported'])
      expect(fixLine()).not.toContain(en['mediaSuggest.outdated.offers.fix'])
      wrapper.unmount()
    })
  })

  describe('a text the server already marks', () => {
    const marked = () =>
      file('f1', {
        alt: 'A boat',
        textOrigin: { alt: { kind: 'ai', tool: 'Earlier tool', model: 'earlier-1' }, description: null, title: null },
      })

    it('shows the mark without any provider and sends nothing for an unchanged text', async () => {
      const wrapper = await mountViewer(marked())
      expect(qa('[data-origin="ai"]')).toHaveLength(1)
      await type(descriptionInput(), 'Written by hand')
      saveButton()?.click()
      await nextTick()
      expect(wrapper.emitted('save')?.[0]?.[0]).toEqual({
        meta: { locale: 'en', fields: { description: 'Written by hand' }, base: metaOf(marked()) },
      })
      wrapper.unmount()
    })

    it('shows the mark in a viewer that cannot save', async () => {
      const readOnly = await mountSuspended(MediaViewer, {
        props: props(marked(), { canSave: false }),
        attachTo: document.body,
      })
      expect(qa('[data-origin="ai"]').map((badge) => badge.textContent?.trim())).toEqual([en['mediaSuggest.origin.ai']])
      expect(q('[data-test="media-suggest"]')).toBeNull()
      readOnly.unmount()
    })

    it('reads an item without textOrigin as unmarked', async () => {
      const plain = file('f1', { alt: 'A boat' })
      Reflect.deleteProperty(plain, 'textOrigin')
      const wrapper = await mountViewer(plain)
      expect(qa('[data-origin]')).toHaveLength(0)
      await type(altInput(), 'A boat at sunrise')
      saveButton()?.click()
      await nextTick()
      expect(wrapper.emitted('save')?.[0]?.[0]).toEqual({
        meta: { locale: 'en', fields: { alt: 'A boat at sunrise' }, base: metaOf(plain) },
      })
      wrapper.unmount()
    })

    it('keeps the origin as mixed when an editor changes the text, and sends none when the server cannot take it', async () => {
      const wrapper = await mountViewer(marked())
      await type(altInput(), 'A boat at sunrise')
      expect(qa('[data-origin="mixed"]')).toHaveLength(1)
      saveButton()?.click()
      await nextTick()
      expect(wrapper.emitted('save')?.[0]?.[0]).toEqual({
        meta: {
          locale: 'en',
          fields: { alt: 'A boat at sunrise' },
          base: metaOf(marked()),
          origins: { alt: { kind: 'mixed', tool: 'Earlier tool', model: 'earlier-1' } },
        },
      })
      wrapper.unmount()

      schema.mediaTextOrigin = false
      const old = await mountViewer(marked())
      await type(altInput(), 'A boat at sunrise')
      saveButton()?.click()
      await nextTick()
      expect(old.emitted('save')?.[0]?.[0]).toEqual({
        meta: { locale: 'en', fields: { alt: 'A boat at sunrise' }, base: metaOf(marked()) },
      })
      old.unmount()
    })
  })
})
