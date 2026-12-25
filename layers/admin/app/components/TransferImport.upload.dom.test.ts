import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema, TransferJob } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { en } from '../i18n/en'
import { useSchema } from '../composables/useSchema'
import { useTransferTracker } from '../composables/useTransferTracker'
import type { UploadRequestOptions } from '../composables/useUploadTransport'
import TransferImport from './TransferImport.vue'

const { transport } = vi.hoisted(() => {
  const transport: { sent: string[], options: UploadRequestOptions | null } = { sent: [], options: null }
  return { transport }
})
mockNuxtImport('useUploadTransport', () => () => (_route: { path: string }, body: FormData, options: UploadRequestOptions) => {
  transport.sent.push(String(body.get('part')))
  transport.options = options
  return new Promise((_resolve, reject) => {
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
  },
}

const opened: TransferJob = {
  id: 'job-1', kind: 'import', phase: 'uploading', size: 4, received: 0, parts: 0, failure: null, createdAt: 1, expiresAt: 2, manifest: null, notChecked: [],
  counts: null, mode: null, conflictMode: null, includeBroken: false, removeHiddenBlocks: false, omitHiddenBlocks: false, hiddenBlocks: null, wave: null, step: null,
  summary: null, overwrite: null, broken: null, omittableBlockFields: null, blocking: null, stopBlocked: null, finishedAt: null, incomplete: null,
}

const unregister: (() => void)[] = []
afterEach(() => {
  unregister.splice(0).forEach((stop) => stop())
  useTransferTracker().track(null)
  useSchema().clear()
  document.body.innerHTML = ''
})

async function startUpload() {
  transport.sent = []
  transport.options = null
  unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregister.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
  unregister.push(registerEndpoint('/api/admin/transfer/uploads', { method: 'POST', handler: () => opened }))
  unregister.push(registerEndpoint('/api/admin/transfer/jobs/job-1', { method: 'GET', handler: () => opened }))
  await useSchema().load()
  const wrapper = await mountSuspended(TransferImport, { attachTo: document.body })
  const input = wrapper.get<HTMLInputElement>('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [new File(['site'], 'site.zip')], configurable: true })
  await input.trigger('change')
  await button(en['transfer.upload.start'])?.trigger('click')
  await vi.waitFor(() => expect(transport.options).not.toBeNull())
  return wrapper

  function button(label: string) {
    return wrapper.findAll('button').find((found) => found.text() === label)
  }
}

describe('TransferImport while a file is uploaded', () => {
  it('says that the server is busy and that the upload is repeated, in text and once for screen readers', async () => {
    const wrapper = await startUpload()
    expect(wrapper.find('[data-test="upload-busy"]').exists()).toBe(false)

    transport.options?.onBusy?.({ attempt: 2, attempts: 5, waiting: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="upload-busy"]').text()).toContain(en['upload.busy.status']))
    expect(wrapper.get('[data-test="upload-busy"]').text()).toContain('attempt 2 of 5')
    expect(wrapper.findAll('[role="status"]').map((status) => status.text())).toContain(en['upload.busy.notice'])
    wrapper.unmount()
  })

  it('stops on request, keeps the file, says how it goes on and moves the focus to the button for it', async () => {
    const wrapper = await startUpload()
    transport.options?.onBusy?.({ attempt: 1, attempts: 5, waiting: true })
    const stop = wrapper.findAll('button').find((found) => found.text() === en['transfer.upload.stop'])
    await stop?.trigger('click')

    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.upload.stopped']))
    expect(wrapper.text()).toContain('site.zip')
    expect(document.activeElement?.textContent?.trim()).toBe(en['transfer.upload.start'])
    expect(transport.options?.signal?.aborted).toBe(true)

    wrapper.findAll('button').find((found) => found.text() === en['transfer.upload.start'])?.element.click()
    await vi.waitFor(() => expect(transport.sent).toEqual(['0', '0']))
    expect(wrapper.text()).not.toContain(en['transfer.upload.stopped'])
    wrapper.unmount()
  })
})
