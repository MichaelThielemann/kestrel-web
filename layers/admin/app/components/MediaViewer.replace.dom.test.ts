import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import { useToast } from '../composables/useToast'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '../i18n/translate'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import MediaViewer from './MediaViewer.vue'
import { collectLeaveItems } from '../utils/account-state'
import type { BusyRetry } from '../utils/busy-retry'
import { leaveAndStay, tabCloseWarns } from '../utils/__fixtures__/leave-page'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'

function stubMatchMedia() {
  const base: MediaQueryList = {
    matches: false,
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

const { schema, transport, reread } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: {
      replaceMedia: { method: 'PUT', path: '/media/:id/file' },
      getMedia: { method: 'GET', path: '/media/:id' },
    },
  }
  const reread: { item: () => unknown } = { item: () => ({}) }
  const transport: {
    sent: Array<{ method: string; path: string; name: string }>
    answer: (
      signal?: AbortSignal,
      onBusy?: (retry: BusyRetry) => void,
      beforeRepeat?: (refusal: unknown) => Promise<void>,
    ) => Promise<unknown>
  } = { sent: [], answer: () => Promise.resolve({}) }
  return { schema, transport, reread }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
mockNuxtImport(
  'useAdminApi',
  () => () => (route: { path: string }) => Promise.resolve(route.path.startsWith('/media/') ? reread.item() : []),
)
mockNuxtImport(
  'useUploadTransport',
  () =>
    () =>
    (
      route: { method: string; path: string },
      body: FormData,
      options?: {
        signal?: AbortSignal
        onBusy?: (retry: BusyRetry) => void
        beforeRepeat?: (refusal: unknown) => Promise<void>
      },
    ) => {
      const file = body.get('file')
      transport.sent.push({ method: route.method, path: route.path, name: file instanceof File ? file.name : '' })
      return transport.answer(options?.signal, options?.onBusy, options?.beforeRepeat)
    },
)

function photo(over: Partial<MediaItem> = {}): MediaItem {
  return {
    id: 'm1',
    filename: 'harbour.png',
    folder: '',
    contentType: 'image/png',
    size: 1,
    path: '/media/m1/harbour.png',
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: 1200,
    height: 800,
    alt: null,
    title: null,
    description: null,
    variants: [],
    variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
    focus: null,
    framing: { focus: null, crops: {}, width: 1200, height: 800, ratios: [] },
    ...over,
  }
}

const buttons = () => Array.from(document.body.querySelectorAll('button'))
const byText = (label: string) => buttons().find((b) => b.textContent?.trim() === label)
const dialogs = () => document.body.querySelectorAll('[role="dialog"]')
const confirmButton = () => document.body.querySelector<HTMLButtonElement>('[data-test="media-replace-confirm"]')!
const openReplace = () => byText(en['mediaReplace.open'])?.click()

async function choose(name: string, type = 'image/png') {
  const input = document.body.querySelector<HTMLInputElement>('input[type="file"].ui-file-input')
  if (!input) throw new Error('no file input')
  const file = new File(['new'], name, { type })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  input.dispatchEvent(new Event('change', { bubbles: true }))
  await nextTick()
}

describe('MediaViewer replace entry', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    stubMatchMedia()
    transport.sent = []
    transport.answer = () => Promise.resolve({})
    schema.capabilities = {
      replaceMedia: { method: 'PUT', path: '/media/:id/file' },
      getMedia: { method: 'GET', path: '/media/:id' },
    }
    reread.item = () => photo()
  })

  it('offers the button only to a role that may save and a site that composes the pipeline', async () => {
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    expect(byText(en['mediaReplace.open'])).toBeTruthy()
    await wrapper.setProps({ canSave: false })
    expect(byText(en['mediaReplace.open'])).toBeUndefined()
    wrapper.unmount()

    document.body.innerHTML = ''
    schema.capabilities = {}
    const bare = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    expect(byText(en['mediaReplace.open'])).toBeUndefined()
    bare.unmount()
  })

  it('warns what happens to the old file, the variants and the references before anything is sent', async () => {
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })

    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))

    const text = document.body.textContent ?? ''
    expect(text).toContain('overwritten for good')
    expect(text).toContain(en['mediaReplace.effectReferences'])
    expect(text).toContain(en['mediaReplace.effectVariants'])
    expect(text).toContain(en['mediaReplace.effectType'].replace('{type}', 'PNG'))
    expect(confirmButton().disabled).toBe(true)
    expect(transport.sent).toEqual([])
    wrapper.unmount()
  })

  it('counts a chosen file that was not sent yet as unsaved input', async () => {
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))
    await expect(collectLeaveItems()).resolves.toEqual([])

    await choose('new.png')

    await expect(collectLeaveItems()).resolves.toEqual([{ kind: 'lost', what: 'new.png' }])
    wrapper.unmount()
  })

  it('leaves out the variants line for a file that is not an image', async () => {
    const wrapper = await mountSuspended(MediaViewer, {
      props: {
        open: true,
        file: photo({ contentType: 'application/pdf', filename: 'a.pdf', path: '/media/m1/a.pdf' }),
        canSave: true,
        canDelete: false,
      },
      attachTo: document.body,
    })

    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))

    expect(document.body.textContent).not.toContain(en['mediaReplace.effectVariants'])
    wrapper.unmount()
  })

  it('sends the chosen file with PUT, then closes the dialog and hands the item on', async () => {
    transport.answer = () => Promise.resolve(photo({ size: 9 }))
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))

    await choose('new.png')
    expect(document.body.textContent).toContain('new.png')
    confirmButton().click()

    await vi.waitFor(() => expect(wrapper.emitted('replaced')).toHaveLength(1))
    expect(transport.sent).toEqual([{ method: 'PUT', path: '/media/m1/file', name: 'new.png' }])
    await vi.waitFor(() => expect(dialogs()).toHaveLength(1))
    wrapper.unmount()
  })

  it('names the crops the new picture limited or removed, and what to do', async () => {
    transport.answer = () =>
      Promise.resolve({ ...photo({ updatedAt: 2 }), framingRefit: { limited: ['1:1', '16:9'], removed: ['3:2'] } })
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    openReplace()
    await nextTick()
    await choose('new.png')
    confirmButton().click()
    const items = () => useToast().items
    await vi.waitFor(() => expect(items().some((toast) => toast.type === 'warning')).toBe(true))
    const warning = items().find((toast) => toast.type === 'warning')
    const text = JSON.stringify(warning?.message)
    expect(text).toContain(en['mediaReplace.refitLimited_other'].replace('{keys}', '1:1, 16:9'))
    expect(text).toContain(en['mediaReplace.refitRemoved_one'].replace('{keys}', '3:2'))
    expect(text).toContain(en['mediaReplace.refitFix'])
    wrapper.unmount()
  })

  it.each([
    ['success', {}],
    ['warning', { framingRefit: { limited: ['1:1'], removed: [] } }],
  ])('says what was corrected in the name in the same toast (%s)', async (type, over) => {
    transport.answer = () =>
      Promise.resolve({
        ...photo({ updatedAt: 2 }),
        ...over,
        _corrected: {
          corrections: [{ path: '/filename', written: 'new.png', changes: ['edge-white-space'] }],
          total: 1,
        },
      })
    const { items, dismiss } = useToast()
    for (const { id } of [...items]) dismiss(id)
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    openReplace()
    await nextTick()
    await choose('new.png ')
    confirmButton().click()
    await vi.waitFor(() => expect(items.map((toast) => toast.type)).toEqual([type]))
    const said = JSON.stringify(items[0]?.message)
    expect(said).toContain(en['corrections.alongLead'])
    expect(said).toContain(en['corrections.edgeWhiteSpace'])
    wrapper.unmount()
  })

  it('keeps the dialog open and names the stored type when the new file is of another type', async () => {
    transport.answer = () =>
      Promise.reject(new ApiError(415, 'type', 'UNSUPPORTED', false, undefined, undefined, { reason: 'type-mismatch' }))
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))

    await choose('new.png')
    confirmButton().click()

    await vi.waitFor(() =>
      expect(document.body.querySelector('[data-test="media-replace-error"]')?.textContent).toContain(
        en['mediaReplace.typeMismatch'].replace('{type}', 'PNG'),
      ),
    )
    expect(dialogs()).toHaveLength(2)
    expect(wrapper.emitted('replaced')).toBeUndefined()
    wrapper.unmount()
  })
  it('hints as soon as a file of another type is chosen, and leaves the refusal to the server', async () => {
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))

    await choose('new.jpg', 'image/jpeg')
    const hint = document.body.querySelector('[data-test="media-replace-error"]')
    expect(hint?.textContent).toContain(en['mediaReplace.typeHint'].replace('{type}', 'PNG'))
    expect(hint?.closest('.ui-alert')?.classList.contains('ui-alert--info')).toBe(true)
    expect(confirmButton().disabled).toBe(false)
    expect(transport.sent).toEqual([])

    await choose('new.png')
    expect(document.body.querySelector('[data-test="media-replace-error"]')).toBeNull()
    expect(confirmButton().disabled).toBe(false)
    wrapper.unmount()
  })

  it('keeps the button off after the server refused the file as too large, until another file is chosen', async () => {
    transport.answer = () => Promise.reject(new ApiError(413, 'file exceeds 1024 bytes', 'PAYLOAD_TOO_LARGE', false))
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))

    await choose('big.png')
    confirmButton().click()
    await vi.waitFor(() => expect(document.body.querySelector('[data-test="media-replace-error"]')).not.toBeNull())
    expect(
      document.body
        .querySelector('[data-test="media-replace-error"]')
        ?.closest('.ui-alert')
        ?.classList.contains('ui-alert--warning'),
    ).toBe(true)
    expect(confirmButton().disabled).toBe(true)

    await choose('small.png')
    expect(confirmButton().disabled).toBe(false)
    wrapper.unmount()
  })

  it('shows the progress as text next to the bar and says so when the sending is stopped', async () => {
    transport.answer = (signal) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new ApiError(0, 'Upload aborted', 'ABORTED', false)))
      })
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))

    await choose('new.png')
    confirmButton().click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('.media-replace__muted')?.textContent).toContain(
        en['mediaReplace.progress'].replace('{percent}', '0'),
      ),
    )
    byText(en['mediaReplace.stop'])?.click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('[data-test="media-replace-error"]')?.textContent).toContain(
        en['mediaReplace.stoppedKept'],
      ),
    )
    expect(dialogs()).toHaveLength(2)
    expect(confirmButton().disabled).toBe(false)
    wrapper.unmount()
  })

  it('says that the server is busy while the file waits for its repeat, and still stops', async () => {
    transport.answer = (signal, onBusy) =>
      new Promise((_resolve, reject) => {
        onBusy?.({ attempt: 1, attempts: 5, waiting: true })
        signal?.addEventListener('abort', () => reject(new ApiError(0, 'Upload aborted', 'ABORTED', false)))
      })
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))

    await choose('new.png')
    confirmButton().click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('[data-test="upload-busy"]')?.textContent).toContain(
        interpolate(en['upload.busy.repeat'], { n: 1, total: 5 }),
      ),
    )
    expect(Array.from(document.body.querySelectorAll('[role="status"]')).map((el) => el.textContent)).toContain(
      en['upload.busy.notice'],
    )
    byText(en['mediaReplace.stop'])?.click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('[data-test="media-replace-error"]')?.textContent).toContain(
        en['mediaReplace.stoppedKept'],
      ),
    )
    expect(document.body.querySelector('[data-test="upload-busy"]')).toBeNull()
    wrapper.unmount()
  })

  it('brings the note about the busy server into view when the upload is refused', async () => {
    let refuse: (retry: BusyRetry) => void = () => {}
    transport.answer = (_signal, onBusy) =>
      new Promise(() => {
        refuse = (retry) => onBusy?.(retry)
      })
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))
    await choose('new.png')
    confirmButton().click()
    await vi.waitFor(() => expect(transport.sent).toHaveLength(1))
    await nextTick()

    const shown: string[] = []
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element) {
        shown.push(this.textContent ?? '')
      },
    })
    refuse({ attempt: 1, attempts: 5, waiting: true })
    await vi.waitFor(() => expect(shown.join(' ')).toContain(en['upload.busy.status']))
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    wrapper.unmount()
  })

  it('does not overwrite a file somebody else changed while it waited, and shows the version that is stored now', async () => {
    transport.answer = async (_signal, onBusy, beforeRepeat) => {
      onBusy?.({ attempt: 1, attempts: 5, waiting: true })
      await beforeRepeat?.(new Error('busy'))
      return photo({ size: 9 })
    }
    reread.item = () => photo({ size: 77, updatedAt: 9 })
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))

    await choose('new.png')
    confirmButton().click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('[data-test="media-replace-error"]')?.textContent).toContain(
        en['mediaReplace.changed'],
      ),
    )
    expect(document.body.querySelector('[data-test="media-replace-error"]')?.textContent).toContain(
      en['mediaReplace.changed.fix'],
    )
    expect(dialogs()).toHaveLength(2)
    expect(confirmButton().disabled).toBe(true)
    expect(wrapper.emitted('replaced')).toEqual([[photo({ size: 77, updatedAt: 9 })]])
    wrapper.unmount()
  })

  it('says the file was replaced when the stopped upload had already arrived', async () => {
    transport.answer = (signal) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new ApiError(0, 'Upload aborted', 'ABORTED', false)))
      })
    reread.item = () => photo({ size: 99, updatedAt: 5 })
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))

    await choose('new.png')
    confirmButton().click()
    await vi.waitFor(() => expect(byText(en['mediaReplace.stop'])).toBeTruthy())
    byText(en['mediaReplace.stop'])?.click()
    await vi.waitFor(() => expect(wrapper.emitted('replaced')).toHaveLength(1))
    expect(document.body.querySelector('[data-test="media-replace-error"]')).toBeNull()
    wrapper.unmount()
  })

  it('names the content of a file the server finds is not of the stored type', async () => {
    transport.answer = () =>
      Promise.reject(new ApiError(415, 'type', 'UNSUPPORTED', false, undefined, undefined, { reason: 'type-mismatch' }))
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))

    await choose('fake.png')
    confirmButton().click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('[data-test="media-replace-error"]')?.textContent).toContain(
        en['mediaReplace.notOfType'].replace('{name}', 'fake.png').replace('{type}', 'PNG'),
      ),
    )
    expect(confirmButton().disabled).toBe(true)
    wrapper.unmount()
  })

  it('keeps the button off with the help to sign in again after the session ended', async () => {
    transport.answer = () => Promise.reject(new ApiError(401, 'login', 'UNAUTHENTICATED', false))
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))

    await choose('new.png')
    confirmButton().click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('[data-test="media-replace-session"]')?.textContent).toContain(
        en['error.sessionExpired.fix'],
      ),
    )
    expect(confirmButton().disabled).toBe(true)
    expect(document.body.querySelector('[data-test="media-replace-error"]')).toBeNull()
    await choose('again.png')
    expect(confirmButton().disabled).toBe(true)
    wrapper.unmount()
  })

  it('offers only to close once the file has vanished, keeps that across file choices and tells the library', async () => {
    transport.answer = () => Promise.reject(new ApiError(404, 'gone', 'NOT_FOUND', false))
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))

    await choose('again.png')
    confirmButton().click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('[data-test="media-replace-error"]')?.textContent).toContain(
        en['mediaReplace.gone'],
      ),
    )
    expect(
      document.body
        .querySelector('[data-test="media-replace-error"]')
        ?.closest('.ui-alert')
        ?.classList.contains('ui-alert--warning'),
    ).toBe(true)
    expect(wrapper.emitted('gone')).toHaveLength(1)
    expect(document.body.querySelector('[data-test="media-replace-confirm"]')).toBeNull()
    expect(document.body.querySelector<HTMLButtonElement>('[data-test="media-replace-choose"]')?.disabled).toBe(true)
    expect(byText(en['common.close'])).toBeTruthy()
    expect(document.body.querySelector('[data-test="media-replace-cancel"]')?.classList).toContain(
      'ui-button--secondary',
    )
    await choose('other.png')
    expect(document.body.querySelector('[data-test="media-replace-error"]')?.textContent).toContain(
      en['mediaReplace.gone'],
    )

    document.body.querySelector<HTMLButtonElement>('[data-test="media-replace-cancel"]')?.click()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(1))
    expect(document.body.querySelector('[data-test="viewer-gone"]')?.textContent).toContain(en['mediaReplace.gone'])
    expect(document.body.querySelector('[data-test="viewer-replace"]')).toBeNull()
    expect(document.body.querySelector('#media-viewer-alt')?.hasAttribute('disabled')).toBe(false)
    expect(document.body.querySelector('#media-viewer-alt')?.hasAttribute('readonly')).toBe(true)
    expect(byText(en['common.save'])).toBeFalsy()
    expect(byText(en['common.close'])).toBeTruthy()
    wrapper.unmount()
  })

  it('shows the time of the last change once the file was changed after its upload', async () => {
    const same = await mountSuspended(MediaViewer, {
      props: { open: true, file: photo(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    expect(document.body.querySelector('[data-test="viewer-updated"]')).toBeNull()
    same.unmount()

    document.body.innerHTML = ''
    const changed = await mountSuspended(MediaViewer, {
      props: {
        open: true,
        file: photo({ createdAt: 1_700_000_000_000, updatedAt: 1_700_086_400_000 }),
        canSave: true,
        canDelete: false,
      },
      attachTo: document.body,
    })
    expect(document.body.querySelector('[data-test="viewer-updated"]')?.textContent).toContain(
      en['mediaViewer.updated'],
    )
    changed.unmount()

    document.body.innerHTML = ''
    const sameSecond = await mountSuspended(MediaViewer, {
      props: {
        open: true,
        file: photo({ createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_400 }),
        canSave: true,
        canDelete: false,
      },
      attachTo: document.body,
    })
    expect(document.body.querySelector('[data-test="viewer-updated"]')).toBeNull()
    sameSecond.unmount()
  })
})

describe('MediaViewer while a replacement is sent', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    stubMatchMedia()
    schema.capabilities = {
      replaceMedia: { method: 'PUT', path: '/media/:id/file' },
      getMedia: { method: 'GET', path: '/media/:id' },
    }
    reread.item = () => photo()
  })

  it('asks before a navigation stops it', async () => {
    transport.answer = () => new Promise(() => {})
    const wrapper = await mountOnPage(MediaViewer, { open: true, file: photo(), canSave: true, canDelete: false })
    await vi.waitFor(() => expect(byText(en['mediaReplace.open'])).toBeDefined())
    openReplace()
    await vi.waitFor(() => expect(dialogs()).toHaveLength(2))
    await choose('new.png')
    expect(tabCloseWarns()).toBe(false)
    confirmButton().click()
    await nextTick()

    expect(tabCloseWarns()).toBe(true)
    expect(await leaveAndStay(wrapper.vm.$router)).toMatchObject({
      title: en['ask.replace.title'],
      text: en['ask.replace.text'],
      confirm: en['ask.upload.confirm'],
    })
  })
})
