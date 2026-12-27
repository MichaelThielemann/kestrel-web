import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema, TransferJob } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { setResponseStatus, type H3Event } from 'h3'
import { defineComponent, h } from 'vue'
import { en } from '../i18n/en'
import { interpolate } from '../i18n/translate'
import { ADMIN_DATE_TIME } from '../utils/date-format'
import { humanizeSize } from '../utils/library'
import { useSchema } from '../composables/useSchema'
import { useTransferTracker } from '../composables/useTransferTracker'
import type { UploadRequestOptions } from '../composables/useUploadTransport'
import ConfirmQuestionDialog from './ConfirmQuestionDialog.vue'
import TransferImport from './TransferImport.vue'

const { transport } = vi.hoisted(() => {
  const transport: { sent: string[]; options: UploadRequestOptions | null; store: ((job: unknown) => void) | null } = {
    sent: [],
    options: null,
    store: null,
  }
  return { transport }
})
mockNuxtImport(
  'useUploadTransport',
  () => () => (_route: { path: string }, body: FormData, options: UploadRequestOptions) => {
    transport.sent.push(String(body.get('part')))
    transport.options = options
    return new Promise((resolve, reject) => {
      transport.store = resolve
      options.signal?.addEventListener('abort', () => reject(new ApiError(0, 'Upload aborted', 'ABORTED', false)))
    })
  },
)

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    createTransferUpload: { method: 'POST', path: '/admin/transfer/uploads' },
    uploadTransferPart: { method: 'POST', path: '/admin/transfer/uploads/:id/parts' },
    readTransferJob: { method: 'GET', path: '/admin/transfer/jobs/:id' },
    cancelTransferJob: { method: 'POST', path: '/admin/transfer/jobs/:id/cancel' },
    checkTransferJob: { method: 'POST', path: '/admin/transfer/jobs/:id/check' },
    confirmTransferJob: { method: 'POST', path: '/admin/transfer/jobs/:id/confirm' },
  },
}

const UNTIL = Date.now() + 86_400_000
const opened: TransferJob = {
  id: 'job-1',
  kind: 'import',
  phase: 'uploading',
  size: 4,
  received: 0,
  parts: 0,
  failure: null,
  createdAt: 1,
  expiresAt: UNTIL,
  manifest: null,
  notChecked: [],
  counts: null,
  mode: null,
  conflictMode: null,
  includeBroken: false,
  removeHiddenBlocks: false,
  removeUndeclared: false,
  undeclared: null,
  omitHiddenBlocks: false,
  hiddenBlocks: null,
  wave: null,
  step: null,
  summary: null,
  overwrite: null,
  broken: null,
  omittableBlockFields: null,
  blocking: null,
  stopBlocked: null,
  finishedAt: null,
  incomplete: null,
}

const until = interpolate(en['transfer.upload.kept'], {
  until: new Intl.DateTimeFormat('en', ADMIN_DATE_TIME).format(new Date(UNTIL)),
})
const openNamed = (name: string, received: number) =>
  interpolate(en['transfer.upload.openNamed'], {
    name,
    sent: humanizeSize(received, 'en'),
    size: humanizeSize(opened.size, 'en'),
  })

const unregister: (() => void)[] = []
afterEach(() => {
  unregister.splice(0).forEach((stop) => stop())
  useTransferTracker().track(null)
  useSchema().clear()
  document.body.innerHTML = ''
})

type Wrapper = Awaited<ReturnType<typeof mountImport>>
const button = (wrapper: Wrapper, label: string) => wrapper.findAll('button').find((found) => found.text() === label)

async function mountImport(
  open: (event: H3Event) => unknown = () => opened,
  stored: TransferJob | ((event: H3Event) => unknown) = opened,
) {
  transport.sent = []
  transport.options = null
  unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregister.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
  unregister.push(registerEndpoint('/api/admin/transfer/uploads', { method: 'POST', handler: open }))
  unregister.push(
    registerEndpoint('/api/admin/transfer/jobs/job-1', {
      method: 'GET',
      handler: typeof stored === 'function' ? stored : () => stored,
    }),
  )
  await useSchema().load()
  const Page = defineComponent({ render: () => [h(TransferImport), h(ConfirmQuestionDialog)] })
  const wrapper = await mountSuspended(Page, { attachTo: document.body })
  return wrapper
}

async function chooseAndStart(wrapper: Wrapper, name = 'site.zip') {
  const input = wrapper.get<HTMLInputElement>('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [new File(['site'], name)], configurable: true })
  await input.trigger('change')
  const start = button(wrapper, en['transfer.upload.start'])
  start?.element.focus()
  await start?.trigger('click')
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
    await vi.waitFor(() =>
      expect(wrapper.get('[data-test="upload-busy"]').text()).toContain(en['media.upload.uploading']),
    )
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
    observer.observe(
      wrapper.findAll('[role="status"]').find((status) => status.text() === en['upload.busy.notice'])!.element,
      { childList: true, characterData: true, subtree: true },
    )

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
    expect(wrapper.get('[data-test="upload-kept"]').text()).toContain(`${openNamed('site.zip', 0)} ${until}`)
    expect(document.activeElement?.textContent?.trim()).toBe(en['transfer.upload.start'])
    expect(transport.options?.signal?.aborted).toBe(true)

    wrapper
      .findAll('button')
      .find((found) => found.text() === en['transfer.upload.start'])
      ?.element.click()
    await vi.waitFor(() => expect(transport.sent).toEqual(['0', '0']))
    expect(wrapper.text()).not.toContain(en['transfer.upload.stopped'])
    wrapper.unmount()
  })

  it('says after a reload which file is still open, how much of it has arrived and until when the server keeps it', async () => {
    useTransferTracker().track('job-1', { name: 'site.zip', sha256: 'a'.repeat(64) })
    const wrapper = await mountImport(undefined, { ...opened, received: 3, parts: 1 })
    await vi.waitFor(() =>
      expect(wrapper.get('[data-test="upload-kept"]').text()).toBe(`${openNamed('site.zip', 3)} ${until}`),
    )
    expect(wrapper.text()).not.toContain(en['transfer.upload.stopped'])
    wrapper.unmount()
  })

  it('names no file when this browser does not know it', async () => {
    useTransferTracker().track('job-1')
    const wrapper = await mountImport()
    const open = interpolate(en['transfer.upload.open'], {
      sent: humanizeSize(0, 'en'),
      size: humanizeSize(opened.size, 'en'),
    })
    await vi.waitFor(() => expect(wrapper.get('[data-test="upload-kept"]').text()).toBe(`${open} ${until}`))
    wrapper.unmount()
  })

  it('asks in a dialog that names both files before another one discards what has arrived', async () => {
    useTransferTracker().track('job-1', { name: 'site.zip', sha256: 'a'.repeat(64) })
    const wrapper = await mountImport(undefined, { ...opened, size: 9, received: 3, parts: 1 })
    await vi.waitFor(() => expect(wrapper.find('[data-test="upload-kept"]').exists()).toBe(true))
    await chooseAndStart(wrapper, 'other.zip')
    const dialog = await vi.waitFor(() => {
      const found = document.body.querySelector('[role="dialog"]')
      if (!found) throw new Error('no dialog')
      return found
    })
    expect(dialog.textContent).toContain(en['transfer.replaceUpload.title'])
    expect(dialog.textContent).toContain('site.zip')
    expect(dialog.textContent).toContain('other.zip')
    expect(transport.sent).toEqual([])

    const keep = dialog.querySelector<HTMLButtonElement>('[data-test="question-keep"]')
    expect(keep?.textContent?.trim()).toBe(en['transfer.replaceUpload.keep'])
    expect(dialog.querySelector('[data-test="question-confirm"]')?.textContent?.trim()).toBe(
      en['transfer.replaceUpload.confirm'],
    )
    await vi.waitFor(() => expect(document.activeElement).toBe(keep))
    keep?.click()
    await vi.waitFor(() => expect(document.body.querySelector('[role="dialog"]')).toBeNull())
    expect(wrapper.find('[data-test="upload-kept"]').exists()).toBe(true)
    await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe(en['transfer.upload.start']))
    wrapper.unmount()
  })
})

describe('TransferImport with too many open uploads', () => {
  const refused = (event: H3Event) => {
    setResponseStatus(event, 409)
    return {
      error: 'too many',
      code: 'CONFLICT',
      runId: 'r1',
      details: {
        reason: 'too-many-uploads',
        limit: 'maxOpenUploads',
        uploads: [
          { id: 'job-8', size: 4096, received: 1024, createdAt: 1_700_000_000_000, expiresAt: UNTIL },
          { id: 'job-9', size: 2048, received: 0, createdAt: 1_700_000_100_000, expiresAt: UNTIL },
        ],
      },
    }
  }

  it('warns, lists them and says what discarding does, then keeps the others and says that one was discarded', async () => {
    const wrapper = await mountImport(refused)
    const cancelled: string[] = []
    unregister.push(
      registerEndpoint('/api/admin/transfer/jobs/job-9/cancel', {
        method: 'POST',
        handler: () => {
          cancelled.push('job-9')
          return { ...opened, id: 'job-9', phase: 'cancelled' }
        },
      }),
    )
    unregister.push(
      registerEndpoint('/api/admin/transfer/jobs/job-9', {
        method: 'GET',
        handler: () => ({ ...opened, id: 'job-9' }),
      }),
    )
    await chooseAndStart(wrapper)

    const list = await vi.waitFor(() => wrapper.get('[data-test="open-uploads"]'))
    expect(wrapper.get('.ui-alert--warning').text()).toContain(en['reason.transfer.too-many-uploads'])
    expect(wrapper.find('.ui-alert--error').exists()).toBe(false)
    expect(list.text()).toContain(en['transfer.openUploads.note'])
    const rows = list.findAll('li')
    expect(rows).toHaveLength(2)
    expect(rows[0]?.text()).toContain(
      interpolate(en['transfer.upload.progressText'], {
        sent: humanizeSize(1024, 'en'),
        size: humanizeSize(4096, 'en'),
      }),
    )
    const names = list.findAll('button').map((found) => found.attributes('aria-label'))
    expect(new Set(names).size).toBe(2)

    await list.findAll('button')[1]?.trigger('click')
    await vi.waitFor(() => expect(wrapper.get('[data-test="open-uploads"]').findAll('li')).toHaveLength(1))
    expect(wrapper.get('[data-test="open-uploads"]').text()).toContain(humanizeSize(4096, 'en'))
    expect(cancelled).toEqual(['job-9'])
    expect(wrapper.get('[data-test="upload-discarded"]').text()).toBe(en['transfer.openUploads.discarded'])
    expect(wrapper.find('.ui-alert--warning').exists()).toBe(false)
    expect(spoken(wrapper)).toContain(en['transfer.openUploads.discarded'])
    await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe(en['transfer.upload.start']))
    expect(wrapper.text()).toContain('site.zip')
    wrapper.unmount()
  })
})

describe('TransferImport whose prepared files are gone', () => {
  const ended = {
    ...opened,
    phase: 'failed' as const,
    failure: { reason: 'file-missing', message: 'the staged files are missing' },
  }
  const down = (event: H3Event) => {
    setResponseStatus(event, 503)
    return { error: 'down', code: 'TRANSIENT', retryable: true }
  }

  it.each([
    ['check', 'the import is read again', 'staged', en['transfer.staged.check'], () => ended],
    ['confirm', 'the import is read again', 'checked', en['transfer.checked.import'], () => ended],
    ['check', 'reading the import again fails', 'staged', en['transfer.staged.check'], down],
    ['confirm', 'reading the import again fails', 'checked', en['transfer.checked.import'], down],
  ] as const)(
    'shows the failed import with a way to a new one after the %s when %s, and moves the focus to the title',
    async (step, _read, phase, label, read) => {
      unregister.push(
        registerEndpoint(`/api/admin/transfer/jobs/job-1/${step}`, {
          method: 'POST',
          handler: (event) => {
            setResponseStatus(event, 409)
            return {
              error: 'transfer/default: the staged files are missing',
              code: 'CONFLICT',
              retryable: false,
              details: { reason: 'file-missing' },
            }
          },
        }),
      )
      unregister.push(
        registerEndpoint('/api/admin/transfer/jobs/job-1/report', {
          method: 'GET',
          handler: () => ({ items: [], total: 0 }),
        }),
      )
      useTransferTracker().track('job-1')
      useTransferTracker().job.value = { ...opened, phase }
      const wrapper = await mountImport(undefined, read)

      const start = button(wrapper, label)
      start?.element.focus()
      await start?.trigger('click')
      if (step === 'confirm') {
        await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).not.toBeNull())
        const buttons = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
        buttons.at(-1)?.click()
      }

      await vi.waitFor(() => expect(button(wrapper, en['transfer.import.again'])).toBeDefined())
      expect(wrapper.text()).toContain(en['transfer.import.failed.file-missing'])
      expect(wrapper.text()).not.toContain(en['transfer.import.failed'])
      expect(wrapper.text()).toContain(en['transfer.refused.file-missing'])
      expect(wrapper.text()).toContain(en['transfer.refused.file-missing.fix'])
      expect(wrapper.find('.ui-alert--error').exists()).toBe(false)
      expect(button(wrapper, label)).toBeUndefined()
      await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull())
      await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe(en['transfer.import.title']))
      wrapper.unmount()
    },
  )
})
