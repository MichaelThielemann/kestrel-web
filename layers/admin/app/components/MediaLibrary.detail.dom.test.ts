import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { VueWrapper } from '@vue/test-utils'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import MediaLibrary from './MediaLibrary.vue'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { answerQuestion, askQuestion, currentQuestion } from '../composables/useConfirmQuestion'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'
import { tabCloseWarns } from '../utils/__fixtures__/leave-page'
import { useSchema } from '#kestrel-admin/composables/useSchema'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {},
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

function media(id: string, filename: string, over: Partial<MediaItem> = {}): MediaItem {
  return {
    id,
    filename,
    folder: '',
    contentType: 'image/jpeg',
    size: 2048,
    path: `/media/${id}/${filename}`,
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: 800,
    height: 600,
    alt: null,
    title: null,
    description: null,
    variants: [],
    variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
    focus: null,
    framing: { focus: null, crops: {}, width: 800, height: 600, ratios: [] },
    ...over,
  }
}

let viewportWide = true
const viewportListeners = new Set<EventListenerOrEventListenerObject>()

function stubWide(wide: boolean) {
  viewportWide = wide
  window.matchMedia = (media: string): MediaQueryList => ({
    get matches() {
      return viewportWide
    },
    media,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: (_type: string, listener: EventListenerOrEventListenerObject | null) => {
      if (listener) viewportListeners.add(listener)
    },
    removeEventListener: (_type: string, listener: EventListenerOrEventListenerObject | null) => {
      if (listener) viewportListeners.delete(listener)
    },
    dispatchEvent: () => false,
  })
}

function flipViewport(wide: boolean) {
  viewportWide = wide
  for (const listener of viewportListeners) if (typeof listener === 'function') listener(new Event('change'))
}

const unregisterAll: (() => void)[] = []
const patches: Record<string, unknown>[] = []
let files: MediaItem[] = []
let nameTaken = false

beforeEach(async () => {
  patches.length = 0
  nameTaken = false
  stubWide(true)
  files = [
    media('f1', 'a.jpg', { alt: 'A red door' }),
    media('f2', 'b.jpg'),
    media('f3', 'c.pdf', { contentType: 'application/pdf', width: null, height: null }),
  ]
  schema.capabilities = {
    listMediaFolders: { method: 'GET', path: '/media/folders' },
    listMedia: { method: 'GET', path: '/media' },
    updateMedia: { method: 'PATCH', path: '/media/:id' },
    deleteMedia: { method: 'DELETE', path: '/media/:id' },
  }
  unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
  unregisterAll.push(registerEndpoint('/api/media/folders', { method: 'GET', handler: () => [] }))
  unregisterAll.push(
    registerEndpoint('/api/media', {
      method: 'GET',
      handler: (event) => {
        const ids = getQuery(event).ids
        const items = typeof ids === 'string' ? files.filter((f) => ids.split(',').includes(f.id)) : files
        return { items, total: items.length }
      },
    }),
  )
  for (const f of files) {
    unregisterAll.push(
      registerEndpoint(`/api/media/${f.id}`, {
        method: 'PATCH',
        handler: async (event) => {
          const body = await readBody<Record<string, unknown>>(event)
          if (nameTaken && typeof body.filename === 'string') {
            setResponseStatus(event, 409)
            return { error: 'media/default: b.jpg already exists', code: 'CONFLICT', details: { field: 'location' } }
          }
          patches.push(body)
          const index = files.findIndex((x) => x.id === f.id)
          files[index] = {
            ...files[index]!,
            ...(typeof body.alt === 'string' || body.alt === null ? { alt: body.alt } : {}),
          }
          return files[index]
        },
      }),
    )
  }
  await useSchema().load()
})

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

async function mountLibrary() {
  const wrapper = await mountSuspended(MediaLibrary, { props: { title: 'Media' }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.find('[data-test="file-f3"]').exists()).toBe(true))
  return wrapper
}

const column = (wrapper: VueWrapper) => wrapper.find('.media-detail-column')
const nameField = (wrapper: VueWrapper) => wrapper.get<HTMLInputElement>('.media-detail input')
const altField = (wrapper: VueWrapper) => wrapper.get<HTMLTextAreaElement>('.media-detail textarea')

describe('the file detail column of the media library', () => {
  it('asks for a file while none is selected and shows the details of the one selected file', async () => {
    const wrapper = await mountLibrary()
    expect(column(wrapper).text()).toBe(en['mediaDetail.empty'])

    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))

    expect(column(wrapper).attributes('aria-label')).toBe(en['mediaDetail.label'])
    expect(wrapper.get('.media-detail__name').text()).toBe('a.jpg')
    expect(nameField(wrapper).element.value).toBe('a.jpg')
    expect(altField(wrapper).element.value).toBe('A red door')
    expect(column(wrapper).text()).toContain('800\u00a0×\u00a0600')
    expect(column(wrapper).text()).not.toContain('Replace file')
  })

  it('shows their count instead of details for two selected files', async () => {
    const wrapper = await mountLibrary()
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await wrapper.get('input[aria-label="Select b.jpg"]').setValue(true)
    await vi.waitFor(() => expect(column(wrapper).text()).toBe('2 selected'))
  })

  it('warns about a missing alt text of an image and not of another file', async () => {
    const wrapper = await mountLibrary()
    await wrapper.get('[data-test="file-f2"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    expect(wrapper.get('.media-detail .ui-field__warning').text()).toContain(en['media.altMissing'])

    await wrapper.get('[data-test="file-f3"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.get('.media-detail__name').text()).toBe('c.pdf'))
    expect(wrapper.find('.media-detail .ui-field__warning').exists()).toBe(false)
  })

  it('saves only the changed alt text in the default language, as it was typed', async () => {
    const wrapper = await mountLibrary()
    await wrapper.get('[data-test="file-f2"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    const save = () => wrapper.get<HTMLButtonElement>('[data-test="media-detail-save"]')
    expect(save().element.disabled).toBe(true)

    await altField(wrapper).setValue('  A blue door  ')
    expect(save().element.disabled).toBe(false)
    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() => expect(patches).toEqual([{ locale: 'en', alt: '  A blue door  ' }]))
    await vi.waitFor(() => expect(altField(wrapper).element.value).toBe('  A blue door  '))
    await vi.waitFor(() => expect(save().element.disabled).toBe(true))
  })

  it('keeps showing the file with unsaved input when another file is selected, and follows the selection once the input is discarded', async () => {
    const wrapper = await mountLibrary()
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    await altField(wrapper).setValue('Something else')

    await wrapper.get('[data-test="file-f2"]').trigger('click')
    await nextTick()
    expect(wrapper.get('.media-detail__name').text()).toBe('a.jpg')
    expect(altField(wrapper).element.value).toBe('Something else')
    expect(wrapper.get('[data-test="media-detail-unsaved"]').text()).toBe(en['mediaDetail.unsaved'])

    await wrapper.get('[data-test="media-detail-discard"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.get('.media-detail__name').text()).toBe('b.jpg'))
    expect(wrapper.find('[data-test="media-detail-unsaved"]').exists()).toBe(false)
    expect(patches).toEqual([])
  })

  it('shows a rename that fails inside the column', async () => {
    const wrapper = await mountLibrary()
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    await nameField(wrapper).setValue('')
    expect(wrapper.get('.media-detail .ui-field__error').text()).toContain(en['mediaDetail.nameEmpty'])
    await wrapper.get('[data-test="media-detail-save"]').trigger('click')
    await wrapper.get('.media-detail__form').trigger('submit')
    expect(patches).toEqual([])
  })

  it('opens the viewer from all details and offers the delete of the shown file', async () => {
    const wrapper = await mountLibrary()
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    expect(wrapper.find('[data-test="media-detail-delete"]').exists()).toBe(true)
    expect(wrapper.get('[data-test="media-detail-download"]').attributes('download')).toBe('a.jpg')

    await wrapper.get('[data-test="media-detail-all"]').trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('.media-viewer')).toBeTruthy())
  })

  it('gives the head the number of files without a size', async () => {
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.get('.admin-bar__context').text()).toBe('3 files'))
    expect(wrapper.get('[data-test="media-count"]').text()).not.toContain('in total')
  })
})

describe('the draft of the detail column', () => {
  it('survives the screen crossing 64 rem in both directions', async () => {
    const wrapper = await mountLibrary()
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    await altField(wrapper).setValue('Something else')

    flipViewport(false)
    await vi.waitFor(() => expect(wrapper.find('.media-detail-column').exists()).toBe(false))
    await vi.waitFor(() => expect(document.body.querySelector('[role="dialog"] .media-detail textarea')).toBeTruthy())
    expect(document.body.querySelector<HTMLTextAreaElement>('[role="dialog"] .media-detail textarea')?.value).toBe(
      'Something else',
    )

    flipViewport(true)
    await vi.waitFor(() => expect(wrapper.find('.media-detail-column').exists()).toBe(true))
    expect(altField(wrapper).element.value).toBe('Something else')
    expect(wrapper.get<HTMLButtonElement>('[data-test="media-detail-save"]').element.disabled).toBe(false)
  })

  it('keeps the draft without a question while another folder is opened, and asks only when the library goes away', async () => {
    schema.capabilities = { ...schema.capabilities, listMediaTrash: { method: 'GET', path: '/media/trash' } }
    const wrapper = await mountOnPage(MediaLibrary, { title: 'Media' }, '/admin/media')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    const router = wrapper.vm.$router
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    await altField(wrapper).setValue('Something else')

    await router.push({ query: { folder: 'team' } })
    expect(currentQuestion()).toBeNull()
    expect(router.currentRoute.value.query.folder).toBe('team')
    expect(altField(wrapper).element.value).toBe('Something else')

    const moved = router.push({ query: { trash: '1' } })
    expect((await replyToQuestion(false)).title).toBe(en['ask.changes.titleNamed'].replace('{name}', 'a.jpg'))
    await moved
    expect(router.currentRoute.value.query.trash).toBeUndefined()
    expect(altField(wrapper).element.value).toBe('Something else')
  })

  it('asks once for each of two drafts before the library is left, and then leaves', async () => {
    const wrapper = await mountOnPage(MediaLibrary, { title: 'Media' })
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    await altField(wrapper).setValue('Draft in the column')
    await wrapper.get('[data-test="media-detail-all"]').trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('.media-viewer__meta input')).not.toBeNull())
    const alt = document.body.querySelector<HTMLInputElement>('.media-viewer__meta input')!
    alt.value = 'Draft in the viewer'
    alt.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()

    const router = wrapper.vm.$router
    const moved = router.push('/elsewhere')
    await replyToQuestion(true)
    await replyToQuestion(true)
    await moved

    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/elsewhere'))
    expect(currentQuestion()).toBeNull()
  })

  it('makes the browser ask before the page unloads while input is unsaved, and stops once it is not', async () => {
    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    const wrapper = await mountLibrary()
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    expect(unload()).toBe(false)

    await altField(wrapper).setValue('Something else')
    expect(unload()).toBe(true)
    await wrapper.get('[data-test="media-detail-discard"]').trigger('click')
    expect(unload()).toBe(false)

    await altField(wrapper).setValue('Again')
    expect(unload()).toBe(true)
    wrapper.unmount()
    expect(unload()).toBe(false)
  })

  it('shows a name that is taken as a warning, not as an error', async () => {
    nameTaken = true
    const wrapper = await mountLibrary()
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    await nameField(wrapper).setValue('b.jpg')
    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() => expect(wrapper.find('.media-detail .ui-alert').exists()).toBe(true))
    const alert = wrapper.get('.media-detail .ui-alert')
    expect(alert.classes()).toContain('ui-alert--warning')
    expect(alert.text()).toContain(en['media.fileConflict'])
    expect(nameField(wrapper).element.value).toBe('b.jpg')
  })

  it('offers no delete while it shows a file other than the selected one, and takes the delete into the tool row', async () => {
    const wrapper = await mountLibrary()
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    const remove = wrapper.get('.media-detail__actions [data-test="media-detail-delete"]')
    expect(remove.classes()).toContain('ui-button--danger')
    expect(remove.text()).toBe(en['common.delete'])

    await altField(wrapper).setValue('Something else')
    await wrapper.get('[data-test="file-f2"]').trigger('click')
    await nextTick()
    expect(wrapper.get('.media-detail__name').text()).toBe('a.jpg')
    expect(wrapper.find('[data-test="media-detail-delete"]').exists()).toBe(false)
  })
})

describe('leaving the library around a save of a text somebody else changed', () => {
  async function saving() {
    schema.capabilities = { ...schema.capabilities, getMedia: { method: 'GET', path: '/media/:id' } }
    let refuse: (() => void) | undefined
    unregisterAll.push(
      registerEndpoint('/api/media/f1', {
        method: 'GET',
        handler: () => ({ ...files[0]!, alt: 'Theirs', updatedAt: 2 }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/media/f1', {
        method: 'PATCH',
        handler: async (event) => {
          await new Promise<void>((resolve) => {
            refuse = resolve
          })
          setResponseStatus(event, 409)
          return { error: 'stale', code: 'CONFLICT', details: { reason: 'stale' } }
        },
      }),
    )
    const wrapper = await mountOnPage(MediaLibrary, { title: 'Media' }, '/admin/media')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    await altField(wrapper).setValue('Mine')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(refuse).toBeDefined())
    return { wrapper, refuse: () => refuse?.() }
  }
  const comparison = () =>
    document.body.textContent?.includes(en['mediaConflict.body'].replace('{name}', 'a.jpg')) ?? false

  it('lets the page be left while the save is under way, and still warns about closing the tab', async () => {
    const { wrapper, refuse } = await saving()
    expect(tabCloseWarns()).toBe(true)

    await wrapper.vm.$router.push('/elsewhere')

    expect(currentQuestion()).toBeNull()
    expect(wrapper.vm.$router.currentRoute.value.path).toBe('/elsewhere')
    refuse()
  })

  it('asks about leaving while the comparison is open, without showing both, and shows it again after staying', async () => {
    const { wrapper, refuse } = await saving()
    refuse()
    await vi.waitFor(() => expect(comparison()).toBe(true))

    const moved = wrapper.vm.$router.push('/elsewhere')
    await vi.waitFor(() => expect(currentQuestion()).not.toBeNull())
    await vi.waitFor(() => expect(comparison()).toBe(false))
    await replyToQuestion(false)
    await moved

    await vi.waitFor(() => expect(comparison()).toBe(true))
  })
})

describe('leaving the library after the file with unsaved input was deleted elsewhere', () => {
  it('does not say that the file keeps a saved state', async () => {
    schema.capabilities = { ...schema.capabilities, getMedia: { method: 'GET', path: '/media/:id' } }
    for (const method of ['GET', 'PATCH'] as const) {
      unregisterAll.push(
        registerEndpoint('/api/media/f1', {
          method,
          handler: (event) => {
            setResponseStatus(event, 404)
            return { error: 'not found', code: 'NOT_FOUND' }
          },
        }),
      )
    }
    const wrapper = await mountOnPage(MediaLibrary, { title: 'Media' }, '/admin/media')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    await altField(wrapper).setValue('Mine')
    await wrapper.get('form').trigger('submit')
    const acknowledge = () => document.body.querySelector<HTMLButtonElement>('.ui-dialog__footer button')
    await vi.waitFor(() => expect(acknowledge()).not.toBeNull())
    acknowledge()?.click()
    await vi.waitFor(() => expect(acknowledge()).toBeNull())
    await vi.waitFor(() => expect(wrapper.get('.media-detail').text()).toContain(en['mediaConflict.gone']))

    const moved = wrapper.vm.$router.push('/elsewhere')

    expect((await replyToQuestion(false)).text).toBe(en['ask.file.goneText'])
    await moved
  })
})

describe('the message about a deleted file when the window narrows', () => {
  const dialogs = () => Array.from(document.body.querySelectorAll('[role="dialog"]'))

  async function narrowWithMessage() {
    schema.capabilities = { ...schema.capabilities, getMedia: { method: 'GET', path: '/media/:id' } }
    for (const method of ['GET', 'PATCH'] as const) {
      unregisterAll.push(
        registerEndpoint('/api/media/f1', {
          method,
          handler: (event) => {
            setResponseStatus(event, 404)
            return { error: 'not found', code: 'NOT_FOUND' }
          },
        }),
      )
    }
    const wrapper = await mountLibrary()
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    await altField(wrapper).setValue('Mine')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(dialogs()[0]?.textContent).toContain(en['mediaConflict.goneTitle']))
    flipViewport(false)
    await nextTick()
  }

  it('is not covered by the file view, which opens with the input once the message is closed', async () => {
    await narrowWithMessage()

    expect(dialogs()).toHaveLength(1)
    expect(dialogs()[0]?.textContent).toContain(en['mediaConflict.goneTitle'])

    document.body.querySelector<HTMLButtonElement>('.ui-dialog__footer button')?.click()

    await vi.waitFor(() =>
      expect(document.body.querySelector<HTMLTextAreaElement>('[role="dialog"] .media-detail textarea')?.value).toBe(
        'Mine',
      ),
    )
  })

  it('opens no file view behind a question that takes the place of the message', async () => {
    await narrowWithMessage()

    const answered = askQuestion({ title: 'Leave?', text: 'Input is lost.', confirm: 'Leave', keep: 'Stay' })
    await nextTick()
    await nextTick()

    expect(document.body.querySelector('[role="dialog"] .media-detail')).toBeNull()
    answerQuestion(false)
    await answered
    await vi.waitFor(() => expect(dialogs()[0]?.textContent).toContain(en['mediaConflict.goneTitle']))
  })
})

describe('the delete dialog of a file with unsaved input', () => {
  it('says the input is lost, and says nothing for a clean file', async () => {
    const wrapper = await mountLibrary()
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    await wrapper.get('[data-test="media-detail-delete"]').trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('[data-test="remove-confirm"]')).toBeTruthy())
    expect(document.body.querySelector('[data-test="remove-unsaved"]')).toBeNull()
    document.body.querySelector<HTMLElement>('[data-test="remove-cancel"]')?.click()
    await vi.waitFor(() => expect(document.body.querySelector('[data-test="remove-confirm"]')).toBeNull())

    await altField(wrapper).setValue('Something else')
    await wrapper.get('[data-test="media-detail-delete"]').trigger('click')
    await vi.waitFor(() =>
      expect(document.body.querySelector('[data-test="remove-unsaved"]')?.textContent).toContain(
        en['mediaDetail.removeUnsaved'],
      ),
    )
  })
})

describe('the detail column for a reader who may not change files', () => {
  it('shows the name and the alt text read-only, not disabled, and offers no save', async () => {
    delete schema.capabilities.updateMedia
    const wrapper = await mountLibrary()
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    for (const field of [nameField(wrapper).element, altField(wrapper).element]) {
      expect(field.readOnly).toBe(true)
      expect(field.disabled).toBe(false)
    }
    expect(wrapper.find('[data-test="media-detail-save"]').exists()).toBe(false)
  })
})

describe('the library while the column shows the selected file', () => {
  it('keeps the filter bar and shows the selection bar only for more than the one shown file', async () => {
    const wrapper = await mountLibrary()
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.media-detail').exists()).toBe(true))
    expect(wrapper.find('[data-test="media-selection-bar"]').exists()).toBe(false)

    await wrapper.get('input[aria-label="Select b.jpg"]').setValue(true)
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-selection-bar"]').exists()).toBe(true))
    expect(wrapper.get('[data-test="media-detail-empty"]').text()).toBe('2 selected')
  })

  it('asks for a choice in the box of an empty area, as the module graph does', async () => {
    const wrapper = await mountLibrary()
    const empty = wrapper.get('[data-test="media-detail-empty"]')
    expect(empty.classes()).toContain('ui-empty')
    expect(empty.find('.ui-empty__icon').exists()).toBe(true)
    expect(empty.text()).toBe(en['mediaDetail.empty'])
  })

  it('shows no file count in the title bar below 64 rem', async () => {
    stubWide(false)
    const wrapper = await mountLibrary()
    expect(wrapper.find('.admin-bar__context').exists()).toBe(false)
    await vi.waitFor(() => expect(wrapper.get('[data-test="media-count"]').text()).toContain('3 in total'))
  })
})

describe('the file details on a narrow screen', () => {
  beforeEach(() => stubWide(false))

  it('has no column and opens the details in a dialog from the selection bar', async () => {
    const wrapper = await mountLibrary()
    expect(wrapper.find('.media-detail-column').exists()).toBe(false)
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-selection-details"]').exists()).toBe(true))
    expect(document.body.querySelector('.media-detail')).toBeNull()

    await wrapper.get('[data-test="media-selection-details"]').trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('.media-detail')).toBeTruthy())
    expect(document.body.querySelector('.media-detail')?.closest('[role="dialog"]')?.textContent).toContain('a.jpg')
  })
})

describe('the media picker', () => {
  it('has no detail column', async () => {
    const wrapper = await mountSuspended(MediaLibrary, {
      props: { pick: true, multiple: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f3"]').exists()).toBe(true))
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    expect(wrapper.find('.media-detail-column').exists()).toBe(false)
    expect(wrapper.find('.media-detail').exists()).toBe(false)
  })
})
