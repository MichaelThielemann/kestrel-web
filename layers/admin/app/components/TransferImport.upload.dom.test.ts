import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema, TransferJob } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { setResponseStatus, type H3Event } from 'h3'
import { en } from '../i18n/en'
import { interpolate } from '../i18n/translate'
import { ADMIN_DATE_TIME } from '../utils/date-format'
import { humanizeSize } from '../utils/library'
import { useSchema } from '../composables/useSchema'
import { useTransferTracker } from '../composables/useTransferTracker'
import type { UploadRequestOptions } from '../composables/useUploadTransport'
import TransferImport from './TransferImport.vue'

const { transport } = vi.hoisted(() => {
  const transport: { sent: string[], options: UploadRequestOptions | null, store: ((job: unknown) => void) | null } = { sent: [], options: null, store: null }
  return { transport }
})
mockNuxtImport('useUploadTransport', () => () => (_route: { path: string }, body: FormData, options: UploadRequestOptions) => {
  transport.sent.push(String(body.get('part')))
  transport.options = options
  return new Promise((resolve, reject) => {
    transport.store = resolve
    options.signal?.addEventListener('abort', () => reject(new ApiError(0, 'Upload aborted', 'ABORTED', false)))
  })
})

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    createTransferUpload: { method: 'POST', path: '/admin/transfer/uploads' },
    uploadTransferPart: { method: 'POST', path: '/admin/transfer/uploads/:id/parts' },
    readTransferJob: { method: 'GET', path: '/admin/transfer/jobs/:id' },
    cancelTransferJob: { method: 'POST', path: '/admin/transfer/jobs/:id/cancel' },
  },
}

const UNTIL = Date.now() + 86_400_000
const opened: TransferJob = {
  id: 'job-1', kind: 'import', phase: 'uploading', size: 4, received: 0, parts: 0, failure: null, createdAt: 1, expiresAt: UNTIL, manifest: null, notChecked: [],
  counts: null, mode: null, conflictMode: null, includeBroken: false, removeHiddenBlocks: false, omitHiddenBlocks: false, hiddenBlocks: null, wave: null, step: null,
  summary: null, overwrite: null, broken: null, omittableBlockFields: null, blocking: null, stopBlocked: null, finishedAt: null, incomplete: null,
}

const kept = interpolate(en['transfer.upload.kept'], { size: humanizeSize(opened.size, 'en'), until: new Intl.DateTimeFormat('en', ADMIN_DATE_TIME).format(new Date(UNTIL)) })

const unregister: (() => void)[] = []
afterEach(() => {
  unregister.splice(0).forEach((stop) => stop())
  useTransferTracker().track(null)
  useSchema().clear()
  document.body.innerHTML = ''
})

type Wrapper = Awaited<ReturnType<typeof mountImport>>
const button = (wrapper: Wrapper, label: string) => wrapper.findAll('button').find((found) => found.text() === label)

async function mountImport(open: (event: H3Event) => unknown = () => opened) {
  transport.sent = []
  transport.options = null
  unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregister.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
  unregister.push(registerEndpoint('/api/admin/transfer/uploads', { method: 'POST', handler: open }))
  unregister.push(registerEndpoint('/api/admin/transfer/jobs/job-1', { method: 'GET', handler: () => opened }))
  await useSchema().load()
  const wrapper = await mountSuspended(TransferImport, { attachTo: document.body })
  return wrapper
}

async function chooseAndStart(wrapper: Wrapper) {
  const input = wrapper.get<HTMLInputElement>('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [new File(['site'], 'site.zip')], configurable: true })
  await input.trigger('change')
  await button(wrapper, en['transfer.upload.start'])?.trigger('click')
}

async function startUpload() {
  const wrapper = await mountImport()
  await chooseAndStart(wrapper)
  await vi.waitFor(() => expect(transport.options).not.toBeNull())
  return wrapper
}

const spoken = (wrapper: Wrapper) => wrapper.findAll('[role="status"]').map((status) => status.text())

describe('TransferImport while a file is uploaded', () => {
  it('says that the server is busy and that the upload is repeated, in text and once for screen readers', async () => {
    const wrapper = await startUpload()
    expect(wrapper.find('[data-test="upload-busy"]').exists()).toBe(false)

    transport.options?.onBusy?.({ attempt: 2, attempts: 5, waiting: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="upload-busy"]').text()).toContain(en['upload.busy.status']))
    const note = interpolate(en['upload.busy.repeat'], { n: 2, total: 5 })
    expect(wrapper.get('[data-test="upload-busy"]').text()).toContain(note)
    expect(spoken(wrapper)).toContain(en['upload.busy.notice'])

    transport.options?.onBusy?.({ attempt: 2, attempts: 5, waiting: false })
    await vi.waitFor(() => expect(wrapper.get('[data-test="upload-busy"]').text()).toContain(en['media.upload.uploading']))
    expect(wrapper.get('[data-test="upload-busy"]').text()).toContain(note)
    expect(wrapper.get('[data-test="upload-busy"]').text()).not.toContain(en['upload.busy.status'])
    wrapper.unmount()
  })

  it('tells screen readers once for the whole file that the upload is repeated, not again for each part', async () => {
    const wrapper = await startUpload()
    transport.options?.onBusy?.({ attempt: 1, attempts: 5, waiting: true })
    await vi.waitFor(() => expect(spoken(wrapper)).toContain(en['upload.busy.notice']))
    const heard = vi.fn()
    const observer = new MutationObserver(heard)
    observer.observe(wrapper.findAll('[role="status"]').find((status) => status.text() === en['upload.busy.notice'])!.element, { childList: true, characterData: true, subtree: true })

    transport.store?.({ ...opened, received: 2, parts: 1 })
    await vi.waitFor(() => expect(transport.sent).toEqual(['0', '1']))
    await vi.waitFor(() => expect(wrapper.find('[data-test="upload-busy"]').exists()).toBe(false))
    transport.options?.onBusy?.({ attempt: 1, attempts: 5, waiting: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="upload-busy"]').exists()).toBe(true))
    observer.disconnect()
    expect(heard).not.toHaveBeenCalled()
    expect(spoken(wrapper)).toContain(en['upload.busy.notice'])
    wrapper.unmount()
  })

  it('stops on request, keeps the file, says how it goes on and moves the focus to the button for it', async () => {
    const wrapper = await startUpload()
    transport.options?.onBusy?.({ attempt: 1, attempts: 5, waiting: true })
    const stop = wrapper.findAll('button').find((found) => found.text() === en['transfer.upload.stop'])
    await stop?.trigger('click')

    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.upload.stopped']))
    expect(wrapper.text()).toContain('site.zip')
    expect(wrapper.get('[data-test="upload-kept"]').text()).toContain(kept)
    expect(document.activeElement?.textContent?.trim()).toBe(en['transfer.upload.start'])
    expect(transport.options?.signal?.aborted).toBe(true)

    wrapper.findAll('button').find((found) => found.text() === en['transfer.upload.start'])?.element.click()
    await vi.waitFor(() => expect(transport.sent).toEqual(['0', '0']))
    expect(wrapper.text()).not.toContain(en['transfer.upload.stopped'])
    wrapper.unmount()
  })

  it('says after a reload that an upload is still open and until when the server keeps it', async () => {
    useTransferTracker().track('job-1')
    const wrapper = await mountImport()
    await vi.waitFor(() => expect(wrapper.get('[data-test="upload-kept"]').text()).toBe(kept))
    expect(wrapper.text()).not.toContain(en['transfer.upload.stopped'])
    wrapper.unmount()
  })
})

describe('TransferImport with too many open uploads', () => {
  const refused = (event: H3Event) => {
    setResponseStatus(event, 409)
    return {
      error: 'too many', code: 'CONFLICT', runId: 'r1',
      details: { reason: 'too-many-uploads', limit: 'maxOpenUploads', uploads: [{ id: 'job-8', size: 4096, received: 1024, createdAt: 1_700_000_000_000, expiresAt: UNTIL }, { id: 'job-9', size: 2048, received: 0, createdAt: 1_700_000_100_000, expiresAt: UNTIL }] },
    }
  }

  it('lists them and says what discarding does, then goes on with the chosen file', async () => {
    const wrapper = await mountImport(refused)
    const cancelled: string[] = []
    unregister.push(registerEndpoint('/api/admin/transfer/jobs/job-9/cancel', {
      method: 'POST',
      handler: () => {
        cancelled.push('job-9')
        return { ...opened, id: 'job-9', phase: 'cancelled' }
      },
    }))
    await chooseAndStart(wrapper)

    const list = await vi.waitFor(() => wrapper.get('[data-test="open-uploads"]'))
    expect(wrapper.text()).toContain(en['reason.transfer.too-many-uploads'])
    expect(list.text()).toContain(en['transfer.openUploads.note'])
    const rows = list.findAll('li')
    expect(rows).toHaveLength(2)
    expect(rows[0]?.text()).toContain(interpolate(en['transfer.upload.progressText'], { sent: humanizeSize(1024, 'en'), size: humanizeSize(4096, 'en') }))
    const names = list.findAll('button').map((found) => found.attributes('aria-label'))
    expect(new Set(names).size).toBe(2)

    await list.findAll('button')[1]?.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-test="open-uploads"]').exists()).toBe(false))
    expect(cancelled).toEqual(['job-9'])
    expect(spoken(wrapper)).toContain(en['transfer.openUploads.discarded'])
    await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe(en['transfer.upload.start']))
    expect(wrapper.text()).toContain('site.zip')
    wrapper.unmount()
  })
})
